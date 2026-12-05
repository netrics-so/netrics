import Foundation
import Synchronization
import Testing

@testable import NetricsKit
@testable import NetricsUI

// #1025: on a cold launch the Keychain may refuse some reads. A server read
// that works beside a refused credential read must not turn into "no
// server": the app would connect to netrics cloud, and once the Keychain
// recovered, the custom server's tokens would sit next to the cloud URL.

@MainActor
@Suite struct KeychainLaunchTests {
    @Test func aRefusedCredentialReadWaitsForTheKeychainInsteadOfConnectingToCloud() async throws {
        let custom = ServerConfig(baseURL: URL(string: "https://kiosk.test")!, kind: .custom)
        let store = InMemoryCredentialStore.unread(
            server: custom,
            credentials: DeviceCredentials(
                accessToken: "access-x", accessTokenExpiresAt: ISODate.format(Date().addingTimeInterval(3600)),
                refreshToken: "refresh-x", refreshTokenExpiresAt: ISODate.format(Date().addingTimeInterval(86400))),
            device: DeviceSummary(id: "device-x", name: "Lobby"))
        store.failReads([.credentials, .device])
        let requests = Requests()
        let checker = ServerChecker(makeTransport: { _, _ in RecordingTransport(requests: requests) })
        let session = DeviceSession(
            platform: .tvos, appGroup: nil, store: store, checker: checker, storeRetryInterval: .milliseconds(1))

        session.launch()
        // Several reads refused meanwhile: still launching, nothing chosen or sent.
        try await waitUntil { store.refusedReadCount >= 6 }
        #expect(session.route == .launching)
        #expect(session.server == nil)
        #expect(requests.all.isEmpty)
        #expect(store.snapshot.server == custom)

        store.failReads([])
        try await waitUntil { requests.all.contains { $0.authorization == "Bearer access-x" } }
        #expect(session.route == .running)
        #expect(session.server == custom)
        #expect(requests.all.allSatisfy { $0.host == "kiosk.test" })
        #expect(store.snapshot.server == custom)
        #expect(store.snapshot.credentials?.refreshToken == "refresh-x")
        session.enterBackground()
    }

    @Test func aDamagedDeviceSummaryDoesNotHoldTheLaunchScreen() async throws {
        let custom = ServerConfig(baseURL: URL(string: "https://kiosk.test")!, kind: .custom)
        let store = InMemoryCredentialStore.unread(
            server: custom,
            credentials: DeviceCredentials(
                accessToken: "access-x", accessTokenExpiresAt: ISODate.format(Date().addingTimeInterval(3600)),
                refreshToken: "refresh-x", refreshTokenExpiresAt: ISODate.format(Date().addingTimeInterval(86400))),
            device: DeviceSummary(id: "device-x", name: "Lobby"))
        store.damage([.device])
        let requests = Requests()
        let checker = ServerChecker(makeTransport: { _, _ in RecordingTransport(requests: requests) })
        let session = DeviceSession(
            platform: .tvos, appGroup: nil, store: store, checker: checker, storeRetryInterval: .milliseconds(1))

        session.launch()
        #expect(session.route == .running)
        #expect(session.server == custom)
        #expect(store.snapshot.device == nil)
        session.enterBackground()
    }

    @Test func aKeychainThisBuildCannotUseIsNotWaitedFor() async throws {
        // An unsigned build (README): the Keychain answers "missing
        // entitlement" for ever. This launch keeps nothing, and goes on.
        let custom = ServerConfig(baseURL: URL(string: "https://kiosk.test")!, kind: .custom)
        let store = InMemoryCredentialStore(server: custom)
        store.makeUnavailable()
        let requests = Requests()
        let checker = ServerChecker(makeTransport: { _, _ in RecordingTransport(requests: requests) })
        let session = DeviceSession(
            platform: .tvos, appGroup: nil, store: store, checker: checker, storeRetryInterval: .milliseconds(1))

        session.launch()
        #expect(session.route == .connectingCloud)
        #expect(session.storageError != nil)
        // The cloud check runs (it answers 503 here); the Keychain is left alone.
        try await waitUntil { !requests.all.isEmpty }
        #expect(requests.all.allSatisfy { $0.host == NetricsCloud.baseURL.host() })
        #expect(store.snapshot.server == custom)
        session.startDemo()
    }

    private func waitUntil(_ condition: () -> Bool) async throws {
        for _ in 0..<1000 where !condition() {
            try await Task.sleep(for: .milliseconds(5))
        }
        #expect(condition())
    }
}

private final class Requests: Sendable {
    private let recorded = Mutex<[(host: String?, authorization: String?)]>([])
    var all: [(host: String?, authorization: String?)] { recorded.withLock { $0 } }
    func add(_ request: HTTPRequest) {
        let authorization = request.headers.first { $0.key.lowercased() == "authorization" }?.value
        recorded.withLock { $0.append((request.url.host(), authorization)) }
    }
}

/** Records every request; the server is down (503). */
private final class RecordingTransport: HTTPTransport {
    private let requests: Requests
    init(requests: Requests) { self.requests = requests }

    func send(_ request: HTTPRequest) async throws -> HTTPResponse {
        requests.add(request)
        return HTTPResponse(status: 503)
    }
}
