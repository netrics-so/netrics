import Foundation
import Synchronization
import Testing

@testable import NetricsKit

// The same cases as apps/web/src/lib/kiosk-client.test.ts, plus what only
// the TV has (certificate block, unpair, concurrent refresh).

@Suite struct BackoffTests {
    @Test func doublesFrom5sUpTo60s() {
        let seconds = [1, 2, 3, 4, 5, 9].map { DeviceClient.backoff(failures: $0).components.seconds }
        #expect(seconds == [5, 10, 20, 40, 60, 60])
    }
}

@Suite struct AppVersionTests {
    @Test func reportsTvosAndTheVersion() {
        #expect(DeviceClient.reportedAppVersion("0.1.0") == "tvos 0.1.0")
        #expect(DeviceClient.reportedAppVersion(" 1.2.3 ") == "tvos 1.2.3")
    }

    @Test func reportsThePlatformOnIPhoneAndIPad() {
        #expect(DeviceClient.reportedAppVersion("0.1.0", platform: .ios) == "ios 0.1.0")
        #expect(DeviceClient.reportedAppVersion("0.1.0", platform: .ipados) == "ipados 0.1.0")
        #expect(DeviceClient.reportedAppVersion("", platform: .ipados) == "ipados")
    }

    @Test func fallsBackToTvosAndStaysWithin50Characters() {
        #expect(DeviceClient.reportedAppVersion("") == "tvos")
        #expect(DeviceClient.reportedAppVersion("  ") == "tvos")
        let long = DeviceClient.reportedAppVersion(String(repeating: "9", count: 80))
        #expect(long.count == 50)
        #expect(long.hasPrefix("tvos 999"))
    }
}

@Suite struct PairingTests {
    @Test func showsCodePollsUntilApprovedAndStoresCredentials() async throws {
        let approved = Mutex(false)
        let issued = Mutex<DeviceCredentials?>(nil)
        let h = Harness { clock in
            [
                "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
                "POST /v1/device/pairings/poll": { _ in
                    if approved.withLock({ $0 }) {
                        let credentials = credentialsFor("paired", clock: clock)
                        issued.withLock { $0 = credentials }
                        return json(
                            PollPairingResponse.approved(
                                device: DeviceSummary(id: pairingID, name: "Lobby"), credentials: credentials))
                    }
                    return json(PollPairingResponse.pending(expiresAt: ISODate.format(clock.now)))
                },
                "GET /v1/device/dashboard": { _ in json(dashboard("v1"), headers: ["ETag": "\"v1\""]) },
            ]
        }
        await h.start()
        await h.advance(0)
        var state = await h.state
        #expect(state.phase == .pairing)
        #expect(state.pairing?.code == "ABCD-EFGH")
        #expect(state.pairing?.pairingUrl == "https://kiosk.test/devices/approve")
        #expect(state.pairing?.approveUrl == "https://kiosk.test/devices/approve?code=ABCD-EFGH")

        // The app reports its platform (#406).
        let started = try #require(h.api.callsTo("POST /v1/device/pairings").first)
        #expect(started.header("content-type") == "application/json")
        #expect(started.json()?["platform"] as? String == "tvos")

        await h.advance(5)
        let polls = h.api.callsTo("POST /v1/device/pairings/poll")
        #expect(polls.count == 1)
        #expect(polls[0].json()?["pairingId"] as? String == pairingID)
        #expect(polls[0].json()?["pollSecret"] as? String == pollSecret)
        #expect(await h.state.phase == .pairing)

        approved.withLock { $0 = true }
        await h.advance(5)
        #expect(h.store.snapshot.credentials == issued.withLock { $0 })
        #expect(h.store.snapshot.device == DeviceSummary(id: pairingID, name: "Lobby"))
        state = await h.state
        #expect(state.phase == .paired)
        #expect(state.device?.name == "Lobby")
        #expect(state.dashboard?.version == "v1")
        let request = try #require(h.api.callsTo("GET /v1/device/dashboard").first)
        #expect(request.header("authorization") == "Bearer access-paired")
    }

    @Test func startsNewPairingWhenCodeIsGone() async {
        let codes = Mutex(0)
        let h = Harness { clock in
            [
                "POST /v1/device/pairings": { _ in
                    let n = codes.withLock { $0 += 1; return $0 }
                    return pairingResponse("CODE-000\(n)", clock: clock)
                },
                "POST /v1/device/pairings/poll": { _ in
                    jsonObject(["error": "pairing_expired"], status: 410)
                },
            ]
        }
        await h.start()
        await h.advance(0)
        #expect(await h.state.pairing?.code == "CODE-0001")
        await h.advance(5)
        #expect(await h.state.pairing?.code == "CODE-0002")
    }

    /**
     * iOS suspends the app: nothing is polled in the background, and back in
     * the foreground the same pairing is polled at once (#411, #415).
     */
    @Test func returningToTheForegroundPollsTheSamePairingAtOnce() async throws {
        let clock = ManualClock()
        let api = FakeAPI(
            clock: clock,
            routes: [
                "POST /v1/device/pairings": { _ in
                    json(
                        CreatePairingResponse(
                            pairingId: pairingID, code: "WAKE-CODE", pollSecret: pollSecret,
                            expiresAt: ISODate.format(Date().addingTimeInterval(600)), pollIntervalSeconds: 3600,
                            pairingUrl: "https://kiosk.test/devices/approve",
                            approveUrl: "https://kiosk.test/devices/approve?code=WAKE-CODE"))
                },
                "POST /v1/device/pairings/poll": { _ in
                    json(PollPairingResponse.pending(expiresAt: ISODate.format(Date().addingTimeInterval(600))))
                },
            ])
        let client = DeviceClient(
            server: testServer, transport: api, store: InMemoryCredentialStore(server: testServer),
            cache: InMemoryDashboardCache(), appVersion: "1.2.3", platform: .ios)
        let running = Task { await client.run() }
        defer { running.cancel() }

        func waitFor(_ condition: () async -> Bool) async throws {
            for _ in 0..<200 where !(await condition()) {
                try await Task.sleep(for: .milliseconds(10))
            }
        }
        try await waitFor { await client.state.pairing != nil }
        #expect(await client.state.pairing?.code == "WAKE-CODE")
        #expect(api.callsTo("POST /v1/device/pairings/poll").isEmpty)
        #expect(api.callsTo("POST /v1/device/pairings").first?.json()?["platform"] as? String == "ios")

        // The next poll is an hour away; returning to the foreground polls now, with the same code.
        await client.enterBackground()
        try await Task.sleep(for: .milliseconds(50))
        #expect(api.callsTo("POST /v1/device/pairings/poll").isEmpty)
        await client.enterForeground()
        try await waitFor { !api.callsTo("POST /v1/device/pairings/poll").isEmpty }
        #expect(api.callsTo("POST /v1/device/pairings/poll").count == 1)
        #expect(api.callsTo("POST /v1/device/pairings").count == 1)
        #expect(await client.state.pairing?.code == "WAKE-CODE")
    }

    @Test func startsNewPairingWhenCodeExpires() async {
        let codes = Mutex(0)
        let h = Harness { clock in
            [
                "POST /v1/device/pairings": { _ in
                    let n = codes.withLock { $0 += 1; return $0 }
                    return pairingResponse("CODE-000\(n)", clock: clock)
                },
                "POST /v1/device/pairings/poll": { _ in
                    json(PollPairingResponse.pending(expiresAt: ISODate.format(clock.now)))
                },
            ]
        }
        await h.start()
        await h.advance(0)
        #expect(await h.state.pairing?.code == "CODE-0001")
        await h.advance(600)
        #expect(await h.state.pairing?.code == "CODE-0002")
    }

    @Test func retriesWithBackoffWhileAPIUnreachable() async {
        let up = Mutex(false)
        let h = Harness { clock in
            [
                "POST /v1/device/pairings": { _ in
                    guard up.withLock({ $0 }) else { throw TransportError.unreachable("fetch failed") }
                    return pairingResponse(clock: clock)
                }
            ]
        }
        await h.start()
        await h.advance(0)
        var state = await h.state
        #expect(state.offline)
        #expect(state.pairing == nil)

        await h.advance(5)
        #expect(h.api.callsTo("POST /v1/device/pairings").count == 2)
        up.withLock { $0 = true }
        await h.advance(10)
        state = await h.state
        #expect(!state.offline)
        #expect(state.pairing?.code == "ABCD-EFGH")
    }
}

@Suite struct DashboardLoopTests {
    @Test func sendsETagAndKeepsPayloadOn304() async throws {
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { _ in
            [
                "GET /v1/device/dashboard": { call in
                    call.header("if-none-match") == "\"v1\""
                        ? HTTPResponse(status: 304, headers: ["etag": "\"v1\""])
                        : json(dashboard("v1"), headers: ["etag": "\"v1\""])
                }
            ]
        }
        await h.start()
        await h.advance(0)
        let first = await h.state.dashboard
        #expect(first?.version == "v1")
        #expect(await h.state.updatedAt == T0)

        await h.advance(60)
        let requests = h.api.callsTo("GET /v1/device/dashboard")
        #expect(requests.count == 2)
        #expect(requests[1].header("if-none-match") == "\"v1\"")
        let state = await h.state
        #expect(state.dashboard == first)
        #expect(state.updatedAt == T0.addingTimeInterval(60))
        #expect(!state.offline)
        #expect(h.cache.load()?.updatedAt == T0.addingTimeInterval(60))
        #expect(h.cache.load()?.etag == "\"v1\"")
    }

    @Test func refreshesBeforeExpiryAndPersistsNewPairFirst() async throws {
        let storedWhenUsed = Mutex<DeviceCredentials?>(nil)
        let rotated = Mutex<DeviceCredentials?>(nil)
        let storeBox = Mutex<InMemoryCredentialStore?>(nil)
        let h = Harness(credentials: { credentialsFor("old", accessExpiresIn: 60, clock: $0) }) { clock in
            [
                "POST /v1/device/token": { _ in
                    let next = credentialsFor("new", clock: clock)
                    rotated.withLock { $0 = next }
                    return json(RefreshDeviceTokenResponse(credentials: next))
                },
                "GET /v1/device/dashboard": { _ in
                    storedWhenUsed.withLock { $0 = storeBox.withLock { $0 }?.loadCredentials() }
                    return json(dashboard("v1"))
                },
            ]
        }
        storeBox.withLock { $0 = h.store }
        await h.start()
        await h.advance(0)

        let refreshes = h.api.callsTo("POST /v1/device/token")
        #expect(refreshes.count == 1)
        #expect(refreshes[0].json()?["refreshToken"] as? String == "refresh-old")
        let request = try #require(h.api.callsTo("GET /v1/device/dashboard").first)
        #expect(request.header("authorization") == "Bearer access-new")
        #expect(storedWhenUsed.withLock { $0 } == rotated.withLock { $0 })
        #expect(await h.state.phase == .paired)
    }

    @Test func adoptsPairRotatedElsewhereInsteadOfRefreshing() async throws {
        let h = Harness(credentials: { credentialsFor("old", accessExpiresIn: 5 * 60, clock: $0) }) { clock in
            [
                "POST /v1/device/token": { _ in
                    json(RefreshDeviceTokenResponse(credentials: credentialsFor("x", clock: clock)))
                },
                "GET /v1/device/dashboard": { _ in json(dashboard("v1")) },
            ]
        }
        await h.start()
        await h.advance(0)
        // Another client of this pairing rotated it: a conditional write
        // over the stored pair, so the line continues (#1025).
        let rotated = h.store.replaceCredentials(
            ifCurrent: "refresh-old", of: PairingIdentity(server: testServer.baseURL, deviceId: nil),
            with: credentialsFor("other", clock: h.clock))
        #expect(rotated)

        await h.advance(4 * 60)
        #expect(h.api.callsTo("POST /v1/device/token").isEmpty)
        let last = try #require(h.api.callsTo("GET /v1/device/dashboard").last)
        #expect(last.header("authorization") == "Bearer access-other")
    }

    @Test func refreshesOnceOn401AndRetries() async {
        let h = Harness(credentials: { credentialsFor("old", clock: $0) }) { clock in
            [
                "POST /v1/device/token": { _ in
                    json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", clock: clock)))
                },
                "GET /v1/device/dashboard": { call in
                    call.header("authorization") == "Bearer access-new"
                        ? json(dashboard("v1"))
                        : jsonObject(["error": "unauthorized"], status: 401)
                },
            ]
        }
        await h.start()
        await h.advance(0)
        #expect(h.api.callsTo("POST /v1/device/token").count == 1)
        #expect(h.api.callsTo("GET /v1/device/dashboard").count == 2)
        #expect(await h.state.dashboard?.version == "v1")
    }

    @Test func pairsAgainWhenFreshTokenIsRefused() async {
        let h = Harness(credentials: { credentialsFor("old", clock: $0) }) { clock in
            [
                "POST /v1/device/token": { _ in
                    json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", clock: clock)))
                },
                "GET /v1/device/dashboard": { _ in jsonObject(["error": "unauthorized"], status: 401) },
                "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
            ]
        }
        await h.start()
        await h.advance(0)
        #expect(h.api.callsTo("GET /v1/device/dashboard").count == 2)
        #expect(await h.state.phase == .pairing)
        #expect(h.store.snapshot.credentials == nil)
    }

    @Test func clearsCredentialsAndPairsAgainWhenRefreshIsRefused() async {
        let h = Harness(
            credentials: { credentialsFor("revoked", accessExpiresIn: 30, clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0.addingTimeInterval(-60))
        ) { clock in
            [
                "POST /v1/device/token": { _ in jsonObject(["error": "unauthorized"], status: 401) },
                "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
            ]
        }
        h.store.saveDevice(DeviceSummary(id: pairingID, name: "Lobby"))
        await h.start()
        await h.advance(0)

        #expect(h.store.snapshot.credentials == nil)
        #expect(h.store.snapshot.device == nil)
        // The server stays: it changes only by unpairing.
        #expect(h.store.snapshot.server == testServer)
        #expect(h.cache.load() == nil)
        #expect(h.api.callsTo("GET /v1/device/dashboard").isEmpty)
        let state = await h.state
        #expect(state.phase == .pairing)
        #expect(state.dashboard == nil)
        #expect(state.pairing?.code == "ABCD-EFGH")
    }

    @Test func keepsLastDashboardThroughOutageBacksOffAndRecovers() async {
        enum Mode { case up, down, error }
        let mode = Mutex(Mode.up)
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) }) { _ in
            [
                "GET /v1/device/dashboard": { _ in
                    switch mode.withLock({ $0 }) {
                    case .down: throw TransportError.unreachable("fetch failed")
                    case .error: return jsonObject(["error": "api_unreachable"], status: 502)
                    case .up: return json(dashboard("v2", value: 50), headers: ["etag": "\"v2\""])
                    }
                }
            ]
        }
        let updates = h.client.updates
        let seen = Task { await updates.first { _ in true } }
        await h.start()
        await h.advance(0)
        let before = await h.state.dashboard
        #expect(before?.version == "v2")

        mode.withLock { $0 = .down }
        await h.advance(60)
        var state = await h.state
        #expect(state.offline)
        #expect(state.dashboard == before)
        #expect(state.updatedAt == T0)
        #expect(state.lastError?.contains("fetch failed") == true)

        mode.withLock { $0 = .error }
        await h.advance(5 + 10 + 20)
        // 60 s (down, and at once its retry without the wait, #789), then
        // 5 s, 10 s and 20 s later (502s): plain requests while the API is away.
        #expect(h.api.callsTo("GET /v1/device/dashboard").map(\.at) == [0, 60, 60, 65, 75, 95])
        #expect(
            h.api.callsTo("GET /v1/device/dashboard").map(\.query) == ["wait=25", "wait=25", nil, nil, nil, nil])
        state = await h.state
        #expect(state.offline)
        #expect(state.dashboard == before)
        #expect(state.lastError == "HTTP 502")

        mode.withLock { $0 = .up }
        await h.advance(40)
        state = await h.state
        #expect(!state.offline)
        #expect(state.lastError == nil)
        #expect(state.updatedAt == T0.addingTimeInterval(135))
        #expect(await seen.value != nil)
    }

    @Test func showsCachedDashboardOnOfflineStart() async throws {
        let cachedAt = T0.addingTimeInterval(-5 * 60)
        let h = Harness(
            credentials: { credentialsFor("a", clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: cachedAt)
        ) { _ in [:] }
        await h.start()
        #expect(await h.state.dashboard?.version == "v1")

        await h.advance(0)
        let state = await h.state
        #expect(state.phase == .paired)
        #expect(state.offline)
        #expect(state.dashboard?.version == "v1")
        #expect(state.updatedAt == cachedAt)
        let request = try #require(h.api.callsTo("GET /v1/device/dashboard").first)
        #expect(request.header("if-none-match") == "\"v1\"")
    }

    @Test func sendsHeartbeatsWithVersionUptimeAndLastError() async throws {
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) }) { _ in
            [
                "GET /v1/device/dashboard": { _ in jsonObject(["error": "internal"], status: 500) },
                "POST /v1/device/heartbeat": { _ in HTTPResponse(status: 204) },
                "GET /v1/device/me": { _ in
                    jsonObject(["device": ["id": pairingID, "name": "Renamed", "dashboardId": NSNull()]], status: 200)
                },
            ]
        }
        await h.start()
        await h.advance(10)
        #expect(await h.client.sendHeartbeat())
        let first = try #require(h.api.callsTo("POST /v1/device/heartbeat").first)
        #expect(first.header("authorization") == "Bearer access-a")
        let body = try #require(first.json())
        #expect(body["appVersion"] as? String == "tvos 1.2.3")
        #expect(body["uptimeSeconds"] as? Int == 10)
        #expect(body["lastError"] as? String == "HTTP 500")
        #expect(body["platform"] as? String == "tvos")
        // A rename in the web app reaches the settings screen.
        #expect(await h.state.device?.name == "Renamed")
        #expect(h.store.snapshot.device?.name == "Renamed")
    }

    @Test func heartbeatsCarryTheMeasuredScreen() async throws {
        let h = Harness(
            credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) },
            routes: { _ in
                [
                    "GET /v1/device/dashboard": { _ in jsonObject(["error": "internal"], status: 500) },
                    "POST /v1/device/heartbeat": { _ in HTTPResponse(status: 204) },
                    "GET /v1/device/me": { _ in
                        jsonObject(
                            [
                                "device": [
                                    "id": pairingID, "name": "Lobby", "dashboardId": NSNull(),
                                    "rotation": 90, "displayMode": "screen",
                                ]
                            ], status: 200)
                    },
                ]
            },
            screen: { DeviceScreenReport.measured(width: 1920, height: 1080, scale: 1) })
        await h.start()
        await h.advance(10)
        #expect(await h.client.sendHeartbeat())
        let beat = try #require(h.api.callsTo("POST /v1/device/heartbeat").first)
        let body = try #require(beat.json())
        let screen = try #require(body["screen"] as? [String: Any])
        #expect(screen["width"] as? Int == 1920)
        #expect(screen["height"] as? Int == 1080)
        #expect(screen["scale"] as? Double == 1)
        #expect(screen["mode"] as? String == "screen")
        #expect(screen["format"] == nil)
    }

    @Test func heartbeatsWithoutAMeasureSendNoScreen() async throws {
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) }) { _ in
            [
                "GET /v1/device/dashboard": { _ in jsonObject(["error": "internal"], status: 500) },
                "POST /v1/device/heartbeat": { _ in HTTPResponse(status: 204) },
            ]
        }
        await h.start()
        await h.advance(10)
        #expect(await h.client.sendHeartbeat())
        let beat = try #require(h.api.callsTo("POST /v1/device/heartbeat").first)
        let body = try #require(beat.json())
        #expect(body.keys.contains("screen") == false)
        #expect(body.keys.contains("lastError"))
    }

    @Test func noHeartbeatWhilePairing() async {
        let h = Harness { clock in ["POST /v1/device/pairings": { _ in pairingResponse(clock: clock) }] }
        await h.start()
        await h.advance(0)
        #expect(await h.client.sendHeartbeat() == false)
        #expect(h.api.callsTo("POST /v1/device/heartbeat").isEmpty)
    }
}

@Suite struct CredentialRotationTests {
    @Test func concurrentRefreshesShareOneRequest() async throws {
        let h = Harness(credentials: { credentialsFor("old", accessExpiresIn: 30, clock: $0) }) { clock in
            [
                "POST /v1/device/token": { _ in
                    try await Task.sleep(for: .milliseconds(50))
                    return json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", clock: clock)))
                }
            ]
        }
        await h.start()
        let client = h.client
        async let a = client.refresh()
        async let b = client.refresh()
        async let c = client.refresh()
        let outcomes = try await [a, b, c]
        #expect(outcomes == [.ok, .ok, .ok])
        #expect(h.api.callsTo("POST /v1/device/token").count == 1)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-new")
    }

    @Test func aFailedRefreshKeepsTheOldPairAndBacksOff() async {
        let h = Harness(credentials: { credentialsFor("old", accessExpiresIn: 30, clock: $0) }) { _ in
            ["POST /v1/device/token": { _ in jsonObject(["error": "internal"], status: 500) }]
        }
        await h.start()
        await h.advance(0)
        let state = await h.state
        #expect(state.phase == .paired)
        #expect(state.offline)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-old")
        #expect(h.api.callsTo("GET /v1/device/dashboard").isEmpty)
    }
}

@Suite struct TVOnlyTests {
    @Test func aChangedCertificateBlocksTheClient() async {
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { _ in
            ["GET /v1/device/dashboard": { _ in throw TransportError.certificateChanged }]
        }
        await h.start()
        await h.advance(0)
        guard case .blocked = await h.state.phase else {
            Issue.record("expected blocked")
            return
        }
        await h.advance(600)
        #expect(h.api.callsTo("GET /v1/device/dashboard").count == 1)
        // Credentials stay until the user unpairs.
        #expect(h.store.snapshot.credentials != nil)
    }

    @Test func unpairClearsKeychainAndCache() async {
        let h = Harness(
            credentials: { credentialsFor("a", clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0)
        ) { _ in ["GET /v1/device/dashboard": { _ in json(dashboard("v1")) }] }
        await h.start()
        await h.advance(0)
        await h.client.unpair()
        #expect(h.store.snapshot == InMemoryCredentialStore.Contents())
        #expect(h.cache.load() == nil)
        #expect(await h.state.phase == .unpaired)
        #expect(await h.client.tick() == nil)
    }

    /** A paired client whose revoke route answers with `revoke`. */
    private func unpairHarness(extra: [String: Handler] = [:], revoke: @escaping Handler) async -> Harness {
        var routes: [String: Handler] = [
            "GET /v1/device/dashboard": { _ in json(dashboard("v1")) },
            "POST /v1/device/me/revoke": revoke,
        ]
        routes.merge(extra) { _, new in new }
        let h = Harness(
            credentials: { credentialsFor("a", clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0)
        ) { _ in routes }
        await h.start()
        return h
    }

    private func expectUnpairedLocally(_ h: Harness) async {
        #expect(h.store.snapshot == InMemoryCredentialStore.Contents())
        #expect(h.cache.load() == nil)
        #expect(await h.state.phase == .unpaired)
        #expect(await h.client.tick() == nil)
    }

    @Test func unpairRevokesTheDeviceOnTheServerFirst() async throws {
        let storedAtRevoke = Mutex<DeviceCredentials?>(nil)
        let storeBox = Mutex<InMemoryCredentialStore?>(nil)
        let h = await unpairHarness { _ in
            storedAtRevoke.withLock { $0 = storeBox.withLock { $0 }?.snapshot.credentials }
            return HTTPResponse(status: 204, headers: [:])
        }
        storeBox.withLock { $0 = h.store }
        await h.client.unpair()
        let call = try #require(h.api.callsTo("POST /v1/device/me/revoke").first)
        #expect(call.header("authorization") == "Bearer access-a")
        #expect(h.api.callsTo("POST /v1/device/me/revoke").count == 1)
        // The server was asked while the credentials were still there.
        #expect(storedAtRevoke.withLock { $0 }?.accessToken == "access-a")
        await expectUnpairedLocally(h)
    }

    @Test func unpairOnAnOlderServerStaysLocal() async {
        let h = await unpairHarness { _ in jsonObject(["error": "not_found"], status: 404) }
        await h.client.unpair()
        #expect(h.api.callsTo("POST /v1/device/me/revoke").count == 1)
        #expect(h.api.callsTo("POST /v1/device/token").isEmpty)
        await expectUnpairedLocally(h)
    }

    @Test func unpairOfflineStaysLocal() async {
        let h = await unpairHarness { _ in throw TransportError.unreachable("offline") }
        await h.client.unpair()
        #expect(h.api.callsTo("POST /v1/device/me/revoke").count == 1)
        await expectUnpairedLocally(h)
    }

    @Test func unpairRefreshesOnceAfterA401AndRetries() async throws {
        let h = await unpairHarness(
            extra: [
                "POST /v1/device/token": { _ in
                    json(RefreshDeviceTokenResponse(credentials: credentialsFor("b", clock: ManualClock())))
                }
            ]
        ) { call in
            call.header("authorization") == "Bearer access-b"
                ? HTTPResponse(status: 204, headers: [:])
                : jsonObject(["error": "unauthorized"], status: 401)
        }
        await h.client.unpair()
        let calls = h.api.callsTo("POST /v1/device/me/revoke")
        #expect(calls.map { $0.header("authorization") } == ["Bearer access-a", "Bearer access-b"])
        #expect(h.api.callsTo("POST /v1/device/token").count == 1)
        await expectUnpairedLocally(h)
    }

    @Test func unpairWhenAlreadyRevokedStaysLocal() async {
        let h = await unpairHarness(
            extra: ["POST /v1/device/token": { _ in jsonObject(["error": "unauthorized"], status: 401) }]
        ) { _ in jsonObject(["error": "unauthorized"], status: 401) }
        await h.client.unpair()
        #expect(h.api.callsTo("POST /v1/device/me/revoke").count == 1)
        #expect(h.api.callsTo("POST /v1/device/token").count == 1)
        await expectUnpairedLocally(h)
    }

    @Test func aBlockedClientUnpairsWithoutSending() async {
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { _ in
            [
                "GET /v1/device/dashboard": { _ in throw TransportError.certificateChanged },
                "POST /v1/device/me/revoke": { _ in HTTPResponse(status: 204, headers: [:]) },
            ]
        }
        await h.start()
        await h.advance(0)
        await h.client.unpair()
        #expect(h.api.callsTo("POST /v1/device/me/revoke").isEmpty)
        await expectUnpairedLocally(h)
    }

    @Test func plainHTTPToAPublicHostIsNeverSent() async {
        let clock = ManualClock()
        let api = FakeAPI(clock: clock, routes: [:])
        let server = ServerConfig(
            baseURL: URL(string: "http://netrics.example.com")!, kind: .custom,
            policy: TransportPolicy(allowInsecureConnections: true))
        let client = DeviceClient(
            server: server, transport: api, store: InMemoryCredentialStore(), cache: InMemoryDashboardCache(),
            appVersion: "1", now: { clock.now })
        await client.start()
        _ = await client.tick()
        #expect(api.calls.isEmpty)
        #expect(await client.state.lastError?.contains("not allowed") == true)
    }
}

@Suite struct ScreenReportTests {
    private func encoded(_ value: some Encodable) throws -> [String: Any] {
        let data = try JSONEncoder().encode(value)
        let object = try JSONSerialization.jsonObject(with: data)
        return try #require(object as? [String: Any])
    }

    @Test func encodesTheScreenWithTheHeartbeat() throws {
        let body = try encoded(
            DeviceHeartbeatRequest(
                appVersion: "tvos 1.0", uptimeSeconds: 5, lastError: nil,
                screen: DeviceScreenReport(width: 3840, height: 2160, scale: 1, format: "16x9")))
        let screen = try #require(body["screen"] as? [String: Any])
        #expect(screen["width"] as? Int == 3840)
        #expect(screen["height"] as? Int == 2160)
        #expect(screen["format"] as? String == "16x9")
        #expect(screen["mode"] as? String == "screen")
    }

    @Test func oldHeartbeatsKeepTheirShape() throws {
        let body = try encoded(DeviceHeartbeatRequest(appVersion: "tvos 1.0", uptimeSeconds: 5, lastError: nil))
        #expect(Set(body.keys) == ["appVersion", "uptimeSeconds", "lastError"])
    }

    @Test func measuredScreensStayInsideTheAPIBounds() {
        #expect(
            DeviceScreenReport.measured(width: 1366.4, height: 767.6, scale: 1.25)
                == DeviceScreenReport(width: 1366, height: 768, scale: 1.25))
        #expect(
            DeviceScreenReport.measured(width: 40_000, height: 0.2, scale: 12)
                == DeviceScreenReport(width: 16_384, height: 1, scale: 8))
        #expect(DeviceScreenReport.measured(width: 800, height: 600, scale: 0.25)?.scale == 0.5)
        #expect(DeviceScreenReport.measured(width: 800, height: 600, scale: .nan)?.scale == 1)
        #expect(DeviceScreenReport.measured(width: 0, height: 1080, scale: 1) == nil)
        #expect(DeviceScreenReport.measured(width: .infinity, height: 1080, scale: 1) == nil)
    }

    @Test func decodesScreenSettingsAndToleratesOlderServers() throws {
        let newer = try JSONDecoder().decode(
            DeviceSelfResponse.self,
            from: Data(#"{"device":{"id":"d","name":"TV","dashboardId":null,"rotation":270,"displayMode":"screen"}}"#.utf8))
        #expect(newer.device.rotation == 270)
        #expect(newer.device.displayMode == "screen")
        let older = try JSONDecoder().decode(
            DeviceSelfResponse.self, from: Data(#"{"device":{"id":"d","name":"TV","dashboardId":null}}"#.utf8))
        #expect(older.device.rotation == nil)
        #expect(older.device.displayMode == nil)
    }
}
