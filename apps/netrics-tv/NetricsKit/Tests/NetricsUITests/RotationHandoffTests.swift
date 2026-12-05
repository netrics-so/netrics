import Foundation
import Synchronization
import Testing

@testable import NetricsKit
@testable import NetricsUI

// #998: the session replaces its device client (`stopClient()`, then
// `start(_:)`) over the same Keychain. A token rotation the outgoing client
// has under way is joined by the new one, not repeated: presenting the same
// refresh token twice revokes the device after the 5-minute retry window.

@MainActor
@Suite struct RotationHandoffTests {
    @Test func aReplacedClientsRotationIsJoinedNotRepeated() async throws {
        let gate = TokenGate()
        let transports = Transports(gate: gate)
        let checker = ServerChecker(makeTransport: { _, pinOnFirstUse in transports.make(forClient: !pinOnFirstUse) })
        let server = ServerConfig(baseURL: URL(string: "https://kiosk.test")!, kind: .custom)
        let store = InMemoryCredentialStore(server: server, credentials: pair("old", accessExpiresIn: 60))
        let session = DeviceSession(platform: .tvos, appGroup: nil, store: store, checker: checker)
        session.launch()
        let outgoing = try #require(transports.clients.first)
        try await waitUntil { outgoing.count("POST /v1/device/token") == 1 }

        // The server is checked and used again: the session replaces its client.
        let checked = try await checker.check(server).get()
        session.use(checked)
        #expect(transports.clients.count == 2)
        let replacement = try #require(transports.clients.last)
        try await waitUntil { store.rotations.joins == 1 }
        gate.open()
        // The replacement's own dashboard request, with the joined rotation's token.
        try await waitUntil { !replacement.authorizations("GET /v1/device/dashboard").isEmpty }

        #expect(transports.clients.map { $0.count("POST /v1/device/token") }.reduce(0, +) == 1)
        #expect(replacement.count("POST /v1/device/token") == 0)
        #expect(store.snapshot.credentials?.refreshToken == "refresh-new")
        #expect(replacement.authorizations("GET /v1/device/dashboard").allSatisfy { $0 == "Bearer access-new" })
        // Nothing more is sent after the test.
        session.enterBackground()
    }

    private func waitUntil(_ condition: () -> Bool) async throws {
        for _ in 0..<500 where !condition() {
            try await Task.sleep(for: .milliseconds(10))
        }
        #expect(condition())
    }
}

private func pair(_ name: String, accessExpiresIn: TimeInterval = 3600) -> DeviceCredentials {
    DeviceCredentials(
        accessToken: "access-\(name)",
        accessTokenExpiresAt: ISODate.format(Date().addingTimeInterval(accessExpiresIn)),
        refreshToken: "refresh-\(name)",
        refreshTokenExpiresAt: ISODate.format(Date().addingTimeInterval(90 * 24 * 3600))
    )
}

/** Holds every token request until the test opens it. */
private final class TokenGate: Sendable {
    private let state = Mutex<(open: Bool, waiting: [CheckedContinuation<Void, Never>])>((false, []))

    func wait() async {
        await withCheckedContinuation { continuation in
            let now = state.withLock { state -> Bool in
                if state.open { return true }
                state.waiting.append(continuation)
                return false
            }
            if now { continuation.resume() }
        }
    }

    func open() {
        let waiting = state.withLock { state in
            state.open = true
            defer { state.waiting = [] }
            return state.waiting
        }
        for continuation in waiting { continuation.resume() }
    }
}

/** The transports the checker made, those of device clients in order. */
private final class Transports: Sendable {
    private let gate: TokenGate
    private let made = Mutex<[ScriptedServer]>([])

    init(gate: TokenGate) { self.gate = gate }

    var clients: [ScriptedServer] { made.withLock { $0 } }

    func make(forClient: Bool) -> ScriptedServer {
        let server = ScriptedServer(gate: gate)
        if forClient { made.withLock { $0.append(server) } }
        return server
    }
}

/**
 * One client's transport, with its own record: the server info, a token
 * route held by the gate, and a dashboard that is down (503), so nothing
 * is cached on disk.
 */
private final class ScriptedServer: HTTPTransport {
    private let gate: TokenGate
    private let calls = Mutex<[(route: String, authorization: String?)]>([])

    init(gate: TokenGate) { self.gate = gate }

    func count(_ route: String) -> Int {
        calls.withLock { $0.filter { $0.route == route }.count }
    }

    func authorizations(_ route: String) -> [String?] {
        calls.withLock { $0.filter { $0.route == route }.map(\.authorization) }
    }

    func send(_ request: HTTPRequest) async throws -> HTTPResponse {
        let route = "\(request.method) \(request.url.path())"
        let authorization = request.headers.first { $0.key.lowercased() == "authorization" }?.value
        calls.withLock { $0.append((route, authorization)) }
        switch route {
        case "GET /v1/server":
            return HTTPResponse(
                status: 200, headers: [:],
                body: Data(
                    #"{"product":"netrics","deviceApiVersion":1,"version":"1.0.0","pairingUrl":"https://kiosk.test/a"}"#
                        .utf8))
        case "POST /v1/device/token":
            await gate.wait()
            return HTTPResponse(
                status: 200, headers: [:],
                body: try JSONEncoder().encode(RefreshDeviceTokenResponse(credentials: pair("new"))))
        case "POST /v1/device/heartbeat":
            return HTTPResponse(status: 204)
        default:
            return HTTPResponse(status: 503)
        }
    }
}
