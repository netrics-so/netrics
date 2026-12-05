import Foundation
import Security
import Synchronization

/**
 * Where the TV keeps its server and device credentials: the Keychain in the
 * app, memory in tests. Unpairing clears everything.
 */
public protocol CredentialStore: Sendable {
    func loadServer() -> ServerConfig?
    func saveServer(_ server: ServerConfig) throws
    func loadCredentials() -> DeviceCredentials?
    func saveCredentials(_ credentials: DeviceCredentials) throws
    func loadDevice() -> DeviceSummary?
    func saveDevice(_ device: DeviceSummary) throws
    /** Credentials and device, after a revocation; the server stays. */
    func clearCredentials()
    /** Everything, when unpairing. */
    func clearAll()
    /**
     * Compare-and-set for a token rotation (#998): stores `next` only when
     * the stored pair is still the one with `expectedRefreshToken`, atomic
     * with the other credential writes and clears. A cleared store stays
     * cleared. Returns whether it stored `next`.
     */
    func replaceCredentials(ifCurrent expectedRefreshToken: String, with next: DeviceCredentials) throws -> Bool
    /** The token rotations under way on this store, shared by every client of it. */
    var rotations: RotationRegistry { get }
}

/** What a token rotation ended with (`DeviceClient`). */
enum RotationResult: Sendable {
    /** The server issued `next` (stored only over the pair it rotated). */
    case rotated(next: DeviceCredentials)
    /** 401: the refresh token is revoked. */
    case revoked
    /**
     * Nothing sent: the store already held another pair (a rotation by the
     * client this one replaced, finished before this one registered).
     */
    case handedOff(stored: DeviceCredentials)
}

/**
 * The token rotations under way on one store, by the refresh token they
 * present (#998). A client that is stopped, restarted or replaced (the app
 * makes a new `DeviceClient` over the same store) joins the rotation of its
 * pair instead of presenting the same refresh token again.
 */
public final class RotationRegistry: Sendable {
    private struct Contents {
        var running: [String: Task<RotationResult, any Error>] = [:]
        var joins = 0
    }

    private let contents = Mutex(Contents())

    public init() {}

    /** How often a caller joined a rotation under way (for tests). */
    public var joins: Int { contents.withLock { $0.joins } }

    /** The rotation of `refreshToken` under way, or a new one from `start`. */
    func rotation(
        of refreshToken: String,
        start: (_ finish: @escaping @Sendable () -> Void) -> Task<RotationResult, any Error>
    ) -> Task<RotationResult, any Error> {
        contents.withLock { contents in
            if let running = contents.running[refreshToken] {
                contents.joins += 1
                return running
            }
            // The task ends itself; it waits for this lock, so it is
            // registered before it can remove itself.
            let task = start { [weak self] in
                _ = self?.contents.withLock { $0.running.removeValue(forKey: refreshToken) }
            }
            contents.running[refreshToken] = task
            return task
        }
    }
}

public final class InMemoryCredentialStore: CredentialStore {
    public struct Contents: Sendable, Equatable {
        public var server: ServerConfig?
        public var credentials: DeviceCredentials?
        public var device: DeviceSummary?
    }

    private let contents: Mutex<Contents>
    public let rotations = RotationRegistry()

    public init(server: ServerConfig? = nil, credentials: DeviceCredentials? = nil, device: DeviceSummary? = nil) {
        contents = Mutex(Contents(server: server, credentials: credentials, device: device))
    }

    public var snapshot: Contents { contents.withLock { $0 } }

    public func loadServer() -> ServerConfig? { contents.withLock { $0.server } }
    public func saveServer(_ server: ServerConfig) { contents.withLock { $0.server = server } }
    public func loadCredentials() -> DeviceCredentials? { contents.withLock { $0.credentials } }
    public func saveCredentials(_ credentials: DeviceCredentials) {
        contents.withLock { $0.credentials = credentials }
    }
    public func loadDevice() -> DeviceSummary? { contents.withLock { $0.device } }
    public func saveDevice(_ device: DeviceSummary) { contents.withLock { $0.device = device } }
    public func clearCredentials() {
        contents.withLock {
            $0.credentials = nil
            $0.device = nil
        }
    }
    public func clearAll() { contents.withLock { $0 = Contents() } }
    public func replaceCredentials(ifCurrent expectedRefreshToken: String, with next: DeviceCredentials) -> Bool {
        contents.withLock {
            guard $0.credentials?.refreshToken == expectedRefreshToken else { return false }
            $0.credentials = next
            return true
        }
    }
}

public struct KeychainError: Error, Sendable, Equatable {
    public let status: OSStatus
}

/**
 * Generic-password items in this device's Keychain, readable after the
 * first unlock (the TV runs unattended) and never synced or backed up.
 *
 * The items carry no explicit access group, so they go to the app's default
 * group: the first entry of its `keychain-access-groups` entitlement,
 * `$(AppIdentifierPrefix)tv.netrics` (#410). That is the application
 * identifier, the group every item of the tvOS app already had before the
 * entitlement existed, so paired Apple TVs keep their credentials without a
 * migration, and a later widget extension with the same entry reads them.
 */
public final class KeychainCredentialStore: CredentialStore {
    private let service: String
    /** The app keeps one store (`DeviceSession`), which every client it starts shares. */
    public let rotations = RotationRegistry()
    /**
     * Serialises the credential item's reads and writes, so a rotation's
     * compare-and-set cannot interleave with a save or a clear.
     */
    private let credentialLock = Mutex(())

    private enum Account: String, CaseIterable {
        case server, credentials, device
    }

    public init(service: String = "tv.netrics.device") {
        self.service = service
    }

    public func loadServer() -> ServerConfig? { read(.server) }
    public func saveServer(_ server: ServerConfig) throws { try write(server, to: .server) }
    public func loadCredentials() -> DeviceCredentials? {
        credentialLock.withLock { _ in storedCredentials() }
    }
    public func saveCredentials(_ credentials: DeviceCredentials) throws {
        try credentialLock.withLock { _ in try write(credentials, to: .credentials) }
    }

    public func replaceCredentials(ifCurrent expectedRefreshToken: String, with next: DeviceCredentials) throws -> Bool {
        try credentialLock.withLock { _ in
            guard storedCredentials()?.refreshToken == expectedRefreshToken else { return false }
            // Only an update: an item deleted meanwhile is never added back.
            return try write(next, to: .credentials, addIfMissing: false)
        }
    }

    private func storedCredentials() -> DeviceCredentials? {
        guard let credentials: DeviceCredentials = read(.credentials), credentials.isComplete else { return nil }
        return credentials
    }
    public func loadDevice() -> DeviceSummary? { read(.device) }
    public func saveDevice(_ device: DeviceSummary) throws { try write(device, to: .device) }

    public func clearCredentials() {
        credentialLock.withLock { _ in
            delete(.credentials)
            delete(.device)
        }
    }

    public func clearAll() {
        credentialLock.withLock { _ in
            for account in Account.allCases {
                delete(account)
            }
        }
    }

    private func query(_ account: Account) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account.rawValue,
            kSecUseDataProtectionKeychain as String: true,
        ]
    }

    private func read<Value: Decodable>(_ account: Account) -> Value? {
        var request = query(account)
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(request as CFDictionary, &result) == errSecSuccess,
            let data = result as? Data
        else {
            return nil
        }
        return try? JSONDecoder().decode(Value.self, from: data)
    }

    /** Returns false when the item is missing and `addIfMissing` is off. */
    @discardableResult
    private func write<Value: Encodable>(_ value: Value, to account: Account, addIfMissing: Bool = true) throws -> Bool {
        let data = try JSONEncoder().encode(value)
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        let status = SecItemUpdate(query(account) as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            guard addIfMissing else { return false }
            let added = SecItemAdd(query(account).merging(attributes) { _, new in new } as CFDictionary, nil)
            guard added == errSecSuccess else { throw KeychainError(status: added) }
        } else if status != errSecSuccess {
            throw KeychainError(status: status)
        }
        return true
    }

    private func delete(_ account: Account) {
        SecItemDelete(query(account) as CFDictionary)
    }
}

/**
 * The last dashboard, for an offline start: schema 1 or 2, with the ETag
 * that belongs to that schema's answer.
 */
public struct CachedDashboard: Codable, Sendable, Equatable {
    public var etag: String?
    public var payload: DashboardPayload
    public var updatedAt: Date

    public init(etag: String?, payload: DashboardPayload, updatedAt: Date) {
        self.etag = etag
        self.payload = payload
        self.updatedAt = updatedAt
    }

    public init(etag: String?, payload: DeviceDashboard, updatedAt: Date) {
        self.init(etag: etag, payload: .v1(payload), updatedAt: updatedAt)
    }
}

public protocol DashboardCache: Sendable {
    func load() -> CachedDashboard?
    func save(_ entry: CachedDashboard)
    func clear()
}

public final class InMemoryDashboardCache: DashboardCache {
    private let entry: Mutex<CachedDashboard?>

    public init(_ entry: CachedDashboard? = nil) {
        self.entry = Mutex(entry)
    }

    public func load() -> CachedDashboard? { entry.withLock { $0 } }
    public func save(_ entry: CachedDashboard) { self.entry.withLock { $0 = entry } }
    public func clear() { entry.withLock { $0 = nil } }
}

/**
 * A JSON file in the cache folder (`CacheLocation`). The system may purge it; the app
 * then waits for the network, as on a first start.
 */
public final class FileDashboardCache: DashboardCache {
    private let fileURL: URL

    public init(fileURL: URL) {
        self.fileURL = fileURL
    }

    /** `dashboard.json` in the cache folder (`CacheLocation.resolve`). */
    public static func inFolder(_ folder: URL) -> FileDashboardCache {
        FileDashboardCache(fileURL: folder.appending(path: "dashboard.json"))
    }

    public func load() -> CachedDashboard? {
        guard let data = try? Data(contentsOf: fileURL) else { return nil }
        // A damaged cache is ignored; the next fetch replaces it.
        return try? Self.decoder.decode(CachedDashboard.self, from: data)
    }

    public func save(_ entry: CachedDashboard) {
        guard let data = try? Self.encoder.encode(entry) else { return }
        try? FileManager.default.createDirectory(
            at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: fileURL, options: .atomic)
    }

    public func clear() {
        try? FileManager.default.removeItem(at: fileURL)
    }

    private static var encoder: JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .millisecondsSince1970
        return encoder
    }

    private static var decoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .millisecondsSince1970
        return decoder
    }
}
