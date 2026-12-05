import Foundation
import Security
import Synchronization

/**
 * Where the TV keeps its server and device credentials: the Keychain in the
 * app, memory in tests. Unpairing clears everything.
 *
 * The app keeps one store and replaces its client over it (a server check,
 * a switch of server, leaving the demo), so a client's late answer can meet
 * a store that by then belongs to another server or pairing (#1025). Every
 * write a client makes is therefore conditional, bound to the pairing it
 * belongs to (`PairingIdentity`): the server's URL and the device, and for
 * tokens the refresh token it replaces. Only the session's own writes
 * (`saveServer`, `clearAll`) and tests use the unconditional ones.
 */
public protocol CredentialStore: Sendable {
    func loadServer() -> ServerConfig?
    func saveServer(_ server: ServerConfig) throws
    func loadCredentials() -> DeviceCredentials?
    /** Unconditional: a new truth that ends any write still pending. Clients use the bound writes. */
    func saveCredentials(_ credentials: DeviceCredentials) throws
    func loadDevice() -> DeviceSummary?
    /** Unconditional; clients use `saveDevice(_:of:refreshToken:)`. */
    func saveDevice(_ device: DeviceSummary) throws
    /** Credentials and device, unconditionally; the server stays. */
    func clearCredentials()
    /** Everything, when unpairing or forgetting the server. */
    func clearAll()
    /** Server, credentials and device, read at once (with a write still pending, `replaceCredentials`). */
    func loadPairing() -> StoredPairing
    /**
     * Compare-and-set for a token rotation (#998, #1025): stores `next` only
     * when the store still holds `pairing` with the pair whose refresh token
     * is `expectedRefreshToken`. A cleared store stays cleared, another
     * server's or another pairing's credentials stay as they are.
     *
     * When the Keychain refuses the write, the store keeps the token it last
     * stored and holds `next` as a write still pending: every later access
     * retries it against that token and reads give `next`, until it is
     * written or the store no longer holds that token (#1025). Returns
     * whether `next` is now this pairing's pair (stored or pending).
     */
    func replaceCredentials(ifCurrent expectedRefreshToken: String, of pairing: PairingIdentity, with next: DeviceCredentials)
        -> Bool
    /**
     * A new pairing's credentials and device: only while the store holds
     * `server` and no credentials (the client cleared them, or never had
     * any). A Keychain failure leaves them pending, as above.
     */
    func storePairing(_ credentials: DeviceCredentials, device: DeviceSummary, on server: URL) -> Bool
    /**
     * After a revocation: clears credentials and device only while they are
     * `pairing`'s with the refresh token `expectedRefreshToken`. When none
     * are stored, there is nothing to clear: true on `pairing`'s server (its
     * device goes too), elsewhere only for a client without credentials.
     * Returns false when the store holds another server or pairing.
     */
    func clearCredentials(ifCurrent expectedRefreshToken: String?, of pairing: PairingIdentity) -> Bool
    /**
     * The device's name from the server (heartbeat): only while the store
     * holds `pairing`, that is the same device; for a pairing stored
     * without a device, while it holds the pair with `refreshToken`.
     */
    func saveDevice(_ device: DeviceSummary, of pairing: PairingIdentity, refreshToken: String) throws -> Bool
    /** The token rotations under way on this store, shared by every client of it. */
    var rotations: RotationRegistry { get }
}

/**
 * Which pairing a credential belongs to (#1025): the server that issued it
 * and the device it was issued to. A switch of server changes the URL; a new
 * pairing, even with the same server, creates a new device. A pairing stored
 * before device info was kept has no device id; its tokens still bind it.
 */
public struct PairingIdentity: Sendable, Hashable {
    public var server: URL
    public var deviceId: String?

    public init(server: URL, deviceId: String?) {
        self.server = server
        self.deviceId = deviceId
    }
}

/** What a store holds. */
public struct StoredPairing: Sendable, Equatable {
    public var server: ServerConfig?
    public var credentials: DeviceCredentials?
    public var device: DeviceSummary?
    /**
     * False while the Keychain refused a read and the store has not read
     * every item once yet (#1025): the pairing is unknown, not absent. No
     * server is chosen and nothing is paired or cleared until it is known.
     */
    public var readable = true
    /**
     * The store's line of credentials (`CredentialState.generation`):
     * unchanged by rotations, changed by a pairing, a save or a clear.
     * Always 0 in `InMemoryCredentialStore.snapshot`.
     */
    public var generation = 0

    public init(server: ServerConfig? = nil, credentials: DeviceCredentials? = nil, device: DeviceSummary? = nil) {
        self.server = server
        self.credentials = credentials
        self.device = device
    }

    /** Whether these are `pairing`'s credentials: its server, and its device when it names one. */
    public func holds(_ pairing: PairingIdentity) -> Bool {
        guard server?.baseURL == pairing.server, credentials != nil else { return false }
        guard let id = pairing.deviceId else { return true }
        return device?.id == id
    }
}

/** What a token rotation ended with (`DeviceClient`). */
enum RotationResult: Sendable {
    /** The server issued `next` (stored only over the pair it rotated, of the same pairing). */
    case rotated(next: DeviceCredentials)
    /** 401: the refresh token is revoked. */
    case revoked
    /**
     * Nothing sent: the store no longer held the pair to rotate (#998,
     * #1025). Another client of the pairing rotated it, or the store was
     * cleared, or it belongs to another server or pairing by now.
     */
    case superseded
}

/** One rotation: a refresh token, at the server that issued it. */
struct RotationKey: Hashable, Sendable {
    var server: URL
    var refreshToken: String
}

/**
 * The token rotations under way on one store, by the server and refresh
 * token they present (#998). A client that is stopped, restarted or
 * replaced (the app makes a new `DeviceClient` over the same store) joins
 * the rotation of its pair instead of presenting the same refresh token
 * again.
 */
public final class RotationRegistry: Sendable {
    private struct Contents {
        var running: [RotationKey: Task<RotationResult, any Error>] = [:]
        var joins = 0
    }

    private let contents = Mutex(Contents())

    public init() {}

    /** How often a caller joined a rotation under way (for tests). */
    public var joins: Int { contents.withLock { $0.joins } }

    /** The rotation of `key` under way, or a new one from `start`. */
    func rotation(
        of key: RotationKey,
        start: (_ finish: @escaping @Sendable () -> Void) -> Task<RotationResult, any Error>
    ) -> Task<RotationResult, any Error> {
        contents.withLock { contents in
            if let running = contents.running[key] {
                contents.joins += 1
                return running
            }
            // The task ends itself; it waits for this lock, so it is
            // registered before it can remove itself.
            let task = start { [weak self] in
                _ = self?.contents.withLock { $0.running.removeValue(forKey: key) }
            }
            contents.running[key] = task
            return task
        }
    }
}

/**
 * A credential write the Keychain refused (#1025). Storage still holds the
 * pair with the refresh token `over` (nil: none, a new pairing), which the
 * server may have retired already; `credentials` are the pairing's current
 * pair. Kept in memory, one at most, and retried on every access while
 * storage still holds `over` for the same pairing; dropped once written, or
 * when storage holds something else (cleared, replaced).
 */
struct PendingCredentials: Sendable {
    var pairing: PairingIdentity
    var over: String?
    var credentials: DeviceCredentials
    /** Written with `credentials` when `over` is nil. */
    var device: DeviceSummary?
}

/** One of a store's items. */
public enum CredentialItem: Sendable, Hashable, CaseIterable {
    case server, credentials, device
}

/** What reading one item gave: its value (nil: there is none, or it is damaged), or a refusal. */
enum ItemRead<Value> {
    case value(Value?)
    /** The Keychain refused the read (locked, busy): nothing is known about the item. */
    case refused
}

/**
 * The items a store keeps, read and written under its lock. The Keychain
 * may refuse any read, write or deletion; a refusal is never taken for an
 * absent item (#1025).
 */
protocol CredentialItems: Sendable {
    func readServer() -> ItemRead<ServerConfig>
    func readCredentials() -> ItemRead<DeviceCredentials>
    func readDevice() -> ItemRead<DeviceSummary>
    mutating func saveServer(_ server: ServerConfig) throws
    /** Returns false when there is no item and `addIfMissing` is off. */
    mutating func saveCredentials(_ credentials: DeviceCredentials, addIfMissing: Bool) throws -> Bool
    mutating func saveDevice(_ device: DeviceSummary) throws
    /** Deletes the item; an item that is not there counts as deleted. */
    mutating func delete(_ item: CredentialItem) throws
}

/** A store's items and its pending changes, behind one lock: every conditional write is atomic. */
struct CredentialState<Items: CredentialItems>: Sendable {
    var items: Items
    var pending: PendingCredentials?
    /**
     * What storage held at the last read or write of each item. A read the
     * Keychain refuses gives this instead of nothing: a transient failure
     * must not look like a cleared store (#1025). Only this store writes
     * the items.
     */
    var known = StoredPairing()
    /**
     * Whether every item was read once. Until then a refused read leaves
     * the pairing unknown (`StoredPairing.readable`): not absent.
     */
    var loaded = false
    /**
     * Deletions the Keychain refused (#1025): the store reads as without
     * these items, retries the deletion on every access, and forgets it
     * once the item is deleted or written again.
     */
    var deletions: Set<CredentialItem> = []
    /**
     * Bumped by every change that is not a rotation of the stored line: a
     * pairing, an unconditional save, a clear. A pair stored under the same
     * generation continues the line a client read (#1025).
     */
    var generation = 0

    /** Storage itself (refused deletions applied), without the pending write. */
    mutating func stored() -> StoredPairing {
        for item in deletions { remove(item) }
        var complete = true
        switch items.readServer() {
        case .value(let server): known.server = server
        case .refused: complete = false
        }
        switch items.readCredentials() {
        case .value(let credentials): known.credentials = credentials?.isComplete == true ? credentials : nil
        case .refused: complete = false
        }
        switch items.readDevice() {
        case .value(let device): known.device = device
        case .refused: complete = false
        }
        if complete { loaded = true }
        var view = known
        if deletions.contains(.server) { view.server = nil }
        if deletions.contains(.credentials) { view.credentials = nil }
        if deletions.contains(.device) { view.device = nil }
        view.readable = loaded
        view.generation = generation
        return view
    }

    /**
     * Retries the pending write, then returns what the store holds for its
     * readers: storage, with the pending pair over it while not written.
     */
    mutating func current() -> StoredPairing {
        var view = stored()
        guard view.readable, let write = pending else { return view }
        guard view.credentials?.refreshToken == write.over, view.server?.baseURL == write.pairing.server,
            write.over == nil || view.holds(write.pairing)
        else {
            // Storage moved on (cleared, another pairing): never written.
            pending = nil
            return view
        }
        do {
            if write.over == nil, let device = write.device { try writeDevice(device) }
            pending = nil
            guard try writeCredentials(write.credentials, adding: write.over == nil) else { return stored() }
            return stored()
        } catch {
            pending = write
            view.credentials = write.credentials
            if write.over == nil { view.device = write.device }
            return view
        }
    }

    mutating func replace(ifCurrent expected: String, of pairing: PairingIdentity, with next: DeviceCredentials) -> Bool {
        let view = current()
        // Unknown storage cannot be compared: no client runs before it was read once.
        guard view.readable, view.holds(pairing), view.credentials?.refreshToken == expected else { return false }
        // What storage itself holds: the pair `expected` names, or the one
        // a refused write left behind (`pending`).
        let over = pending?.over ?? expected
        let adding = pending != nil && pending?.over == nil
        do {
            if adding, let device = view.device { try writeDevice(device) }
            guard try writeCredentials(next, adding: adding) else { return false }
            pending = nil
        } catch {
            pending = PendingCredentials(pairing: pairing, over: adding ? nil : over, credentials: next, device: view.device)
        }
        return true
    }

    mutating func storePairing(_ credentials: DeviceCredentials, device: DeviceSummary, on server: URL) -> Bool {
        let view = current()
        guard view.readable, view.server?.baseURL == server, view.credentials == nil else { return false }
        generation += 1
        do {
            // The device first: credentials without their device would be
            // a pairing bound to no device. Both overwrite whatever a
            // refused deletion left behind.
            try writeDevice(device)
            _ = try writeCredentials(credentials, adding: true)
            pending = nil
        } catch {
            pending = PendingCredentials(
                pairing: PairingIdentity(server: server, deviceId: device.id), over: nil, credentials: credentials,
                device: device)
        }
        return true
    }

    mutating func clear(ifCurrent expected: String?, of pairing: PairingIdentity) -> Bool {
        let view = current()
        guard view.readable else { return false }
        guard let stored = view.credentials else {
            // Nothing to clear: on this server the pairing ended already
            // (its device goes too); elsewhere only a client with none.
            guard view.server?.baseURL == pairing.server else { return expected == nil }
            remove(.device)
            return true
        }
        guard view.holds(pairing), stored.refreshToken == expected else { return false }
        clearCredentials()
        return true
    }

    mutating func saveDevice(_ device: DeviceSummary, of pairing: PairingIdentity, refreshToken: String) throws -> Bool {
        let view = current()
        guard view.readable, view.holds(pairing), let stored = view.credentials else { return false }
        if let id = pairing.deviceId {
            guard device.id == id else { return false }
        } else {
            // Stored without a device: the pair itself says it is this pairing.
            guard view.device == nil || view.device?.id == device.id, stored.refreshToken == refreshToken else {
                return false
            }
        }
        if pending != nil, pending?.over == nil {
            // A pairing not written yet: its device goes with it.
            pending?.device = device
            return true
        }
        try writeDevice(device)
        return true
    }

    mutating func saveServer(_ server: ServerConfig) throws {
        try items.saveServer(server)
        known.server = server
        deletions.remove(.server)
    }

    mutating func saveCredentials(_ credentials: DeviceCredentials) throws {
        pending = nil
        generation += 1
        _ = try writeCredentials(credentials, adding: true)
    }

    mutating func clearCredentials() {
        pending = nil
        generation += 1
        remove(.credentials)
        remove(.device)
    }

    mutating func clearAll() {
        clearCredentials()
        remove(.server)
    }

    mutating func writeCredentials(_ credentials: DeviceCredentials, adding: Bool) throws -> Bool {
        // A refused deletion of the item: an update replaces it, so it is never "missing".
        guard try items.saveCredentials(credentials, addIfMissing: adding || deletions.contains(.credentials)) else {
            return false
        }
        known.credentials = credentials
        deletions.remove(.credentials)
        return true
    }

    mutating func writeDevice(_ device: DeviceSummary) throws {
        try items.saveDevice(device)
        known.device = device
        deletions.remove(.device)
    }

    /** Deletes the item, or keeps the deletion pending when the Keychain refuses it. */
    private mutating func remove(_ item: CredentialItem) {
        do {
            try items.delete(item)
            deletions.remove(item)
            switch item {
            case .server: known.server = nil
            case .credentials: known.credentials = nil
            case .device: known.device = nil
            }
        } catch {
            deletions.insert(item)
        }
    }
}

/**
 * The store behind the conditional writes: one lock over the items and the
 * pending write, so a rotation's compare-and-set cannot interleave with a
 * save or a clear.
 */
protocol LockedCredentialStore: CredentialStore {
    associatedtype Items: CredentialItems
    var state: Mutex<CredentialState<Items>> { get }
}

extension LockedCredentialStore {
    public func loadPairing() -> StoredPairing { state.withLock { $0.current() } }
    public func loadServer() -> ServerConfig? { loadPairing().server }
    public func loadCredentials() -> DeviceCredentials? { loadPairing().credentials }
    public func loadDevice() -> DeviceSummary? { loadPairing().device }
    public func saveServer(_ server: ServerConfig) throws {
        try state.withLock { try $0.saveServer(server) }
    }
    public func saveCredentials(_ credentials: DeviceCredentials) throws {
        try state.withLock { try $0.saveCredentials(credentials) }
    }
    public func saveDevice(_ device: DeviceSummary) throws {
        try state.withLock { try $0.writeDevice(device) }
    }
    public func clearCredentials() { state.withLock { $0.clearCredentials() } }
    public func clearAll() { state.withLock { $0.clearAll() } }
    public func replaceCredentials(
        ifCurrent expectedRefreshToken: String, of pairing: PairingIdentity, with next: DeviceCredentials
    ) -> Bool {
        state.withLock { $0.replace(ifCurrent: expectedRefreshToken, of: pairing, with: next) }
    }
    public func storePairing(_ credentials: DeviceCredentials, device: DeviceSummary, on server: URL) -> Bool {
        state.withLock { $0.storePairing(credentials, device: device, on: server) }
    }
    public func clearCredentials(ifCurrent expectedRefreshToken: String?, of pairing: PairingIdentity) -> Bool {
        state.withLock { $0.clear(ifCurrent: expectedRefreshToken, of: pairing) }
    }
    public func saveDevice(_ device: DeviceSummary, of pairing: PairingIdentity, refreshToken: String) throws -> Bool {
        try state.withLock { try $0.saveDevice(device, of: pairing, refreshToken: refreshToken) }
    }
}

public struct KeychainError: Error, Sendable, Equatable {
    public let status: OSStatus
}

/** Refused reads of an in-memory store, counted (tests). */
final class RefusalCount: Sendable {
    let count = Mutex(0)
}

public final class InMemoryCredentialStore: LockedCredentialStore {
    public typealias Contents = StoredPairing

    struct Items: CredentialItems {
        var contents: StoredPairing
        /** Credential and device writes to refuse, as a locked Keychain does (tests). */
        var failingWrites = 0
        /** Items whose reads are refused, as a locked Keychain does (tests). */
        var refusedReads: Set<CredentialItem> = []
        /** Whether deletions are refused (tests). */
        var refusingDeletions = false
        /** How many reads were refused (tests wait on it). */
        let refusals = RefusalCount()

        func readServer() -> ItemRead<ServerConfig> { read(.server, contents.server) }
        func readCredentials() -> ItemRead<DeviceCredentials> { read(.credentials, contents.credentials) }
        func readDevice() -> ItemRead<DeviceSummary> { read(.device, contents.device) }

        private func read<Value>(_ item: CredentialItem, _ value: Value?) -> ItemRead<Value> {
            guard refusedReads.contains(item) else { return .value(value) }
            refusals.count.withLock { $0 += 1 }
            return .refused
        }
        mutating func saveServer(_ server: ServerConfig) { contents.server = server }
        mutating func saveCredentials(_ credentials: DeviceCredentials, addIfMissing: Bool) throws -> Bool {
            try refuseIfFailing()
            guard contents.credentials != nil || addIfMissing else { return false }
            contents.credentials = credentials
            return true
        }
        mutating func saveDevice(_ device: DeviceSummary) throws {
            try refuseIfFailing()
            contents.device = device
        }
        mutating func delete(_ item: CredentialItem) throws {
            if refusingDeletions { throw KeychainError(status: errSecInteractionNotAllowed) }
            switch item {
            case .server: contents.server = nil
            case .credentials: contents.credentials = nil
            case .device: contents.device = nil
            }
        }

        private mutating func refuseIfFailing() throws {
            guard failingWrites > 0 else { return }
            failingWrites -= 1
            throw KeychainError(status: errSecInteractionNotAllowed)
        }
    }

    let state: Mutex<CredentialState<Items>>
    public let rotations = RotationRegistry()

    public init(server: ServerConfig? = nil, credentials: DeviceCredentials? = nil, device: DeviceSummary? = nil) {
        let contents = StoredPairing(server: server, credentials: credentials, device: device)
        state = Mutex(CredentialState(items: Items(contents: contents), known: contents, loaded: true))
    }

    /** What storage holds, without a write still pending (that is in `pendingWrites`). */
    public var snapshot: Contents { state.withLock { $0.items.contents } }

    /** Writes the Keychain refused that the store still retries: 0 or 1 (#1025). */
    public var pendingWrites: Int { state.withLock { $0.pending == nil ? 0 : 1 } }

    /** Refuses the next `count` credential and device writes, as a locked Keychain does (tests). */
    public func failWrites(_ count: Int) {
        state.withLock { $0.items.failingWrites = count }
    }

    /** Refuses every read while on, as a locked Keychain does (tests). */
    public func failReads(_ on: Bool) {
        failReads(on ? Set(CredentialItem.allCases) : [])
    }

    /** Refuses reads of these items (tests). */
    public func failReads(_ items: Set<CredentialItem>) {
        state.withLock { $0.items.refusedReads = items }
    }

    /** How many item reads were refused so far (tests). */
    public var refusedReadCount: Int { state.withLock { $0.items.refusals.count.withLock { $0 } } }

    /** Refuses deletions while on (tests). */
    public func failDeletions(_ on: Bool) {
        state.withLock { $0.items.refusingDeletions = on }
    }

    /** Deletions the Keychain refused that the store still retries (#1025). */
    public var pendingDeletions: Set<CredentialItem> { state.withLock { $0.deletions } }

    /** A store whose items exist but were never read: as on a cold launch (tests). */
    public static func unread(server: ServerConfig?, credentials: DeviceCredentials?, device: DeviceSummary?)
        -> InMemoryCredentialStore
    {
        let store = InMemoryCredentialStore(server: server, credentials: credentials, device: device)
        store.state.withLock {
            $0.known = StoredPairing()
            $0.loaded = false
        }
        return store
    }

    // The unconditional writes cannot fail in memory (unless `failWrites`).
    public func saveServer(_ server: ServerConfig) { try? state.withLock { try $0.saveServer(server) } }
    public func saveCredentials(_ credentials: DeviceCredentials) { try? state.withLock { try $0.saveCredentials(credentials) } }
    public func saveDevice(_ device: DeviceSummary) { try? state.withLock { try $0.writeDevice(device) } }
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
public final class KeychainCredentialStore: LockedCredentialStore {
    /** The app keeps one store (`DeviceSession`), which every client it starts shares. */
    public let rotations = RotationRegistry()
    /** The items and a write the Keychain refused, behind one lock. */
    let state: Mutex<CredentialState<KeychainItems>>

    public init(service: String = "tv.netrics.device") {
        state = Mutex(CredentialState(items: KeychainItems(service: service)))
    }
}

struct KeychainItems: CredentialItems {
    let service: String

    private enum Account: String, CaseIterable {
        case server, credentials, device

        init(_ item: CredentialItem) {
            switch item {
            case .server: self = .server
            case .credentials: self = .credentials
            case .device: self = .device
            }
        }
    }

    func readServer() -> ItemRead<ServerConfig> { read(.server) }
    func readCredentials() -> ItemRead<DeviceCredentials> { read(.credentials) }
    func readDevice() -> ItemRead<DeviceSummary> { read(.device) }

    func saveServer(_ server: ServerConfig) throws { try write(server, to: .server) }
    func saveCredentials(_ credentials: DeviceCredentials, addIfMissing: Bool) throws -> Bool {
        // Without `addIfMissing` only an update: an item deleted meanwhile is never added back.
        try write(credentials, to: .credentials, addIfMissing: addIfMissing)
    }
    func saveDevice(_ device: DeviceSummary) throws { try write(device, to: .device) }
    func delete(_ item: CredentialItem) throws {
        let status = SecItemDelete(query(Account(item)) as CFDictionary)
        // Not there is deleted; anything else (a locked Keychain) is refused.
        guard status == errSecSuccess || status == errSecItemNotFound else { throw KeychainError(status: status) }
    }

    private func query(_ account: Account) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account.rawValue,
            kSecUseDataProtectionKeychain as String: true,
        ]
    }

    private func read<Value: Decodable>(_ account: Account) -> ItemRead<Value> {
        var request = query(account)
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        switch SecItemCopyMatching(request as CFDictionary, &result) {
        case errSecSuccess:
            // A damaged item counts as none: pair again.
            guard let data = result as? Data else { return .value(nil) }
            return .value(try? JSONDecoder().decode(Value.self, from: data))
        case errSecItemNotFound:
            return .value(nil)
        default:
            return .refused
        }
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
