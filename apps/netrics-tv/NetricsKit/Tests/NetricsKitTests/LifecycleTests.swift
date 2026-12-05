import Foundation
import Synchronization
import Testing

@testable import NetricsKit

// Foreground, background and offline (#415, ADR 0021 section 3). The run
// loop tests drive `run()` on a clock 1000 times faster than real time, so a
// 60 s poll takes 60 ms; the protocol tests use the manual Harness.

/** The client's clock and sleep, 1000 times faster than real time, plus jumps (a night away). */
final class FastClock: Sendable {
    static let speedup = 1000.0
    private let origin = ContinuousClock.now
    private let jumped = Mutex<TimeInterval>(0)

    var now: Date {
        let elapsed = (ContinuousClock.now - origin) / .seconds(1)
        return T0.addingTimeInterval(elapsed * Self.speedup + jumped.withLock { $0 })
    }

    func jump(seconds: TimeInterval) {
        jumped.withLock { $0 += seconds }
    }

    @Sendable func sleep(_ duration: Duration) async throws {
        try await Task.sleep(for: duration / Self.speedup)
    }
}

func credentialsFor(_ name: String, accessExpiresIn: TimeInterval = 3600, at now: Date) -> DeviceCredentials {
    DeviceCredentials(
        accessToken: "access-\(name)",
        accessTokenExpiresAt: ISODate.format(now.addingTimeInterval(accessExpiresIn)),
        refreshToken: "refresh-\(name)",
        refreshTokenExpiresAt: ISODate.format(now.addingTimeInterval(90 * 24 * 3600))
    )
}

/**
 Polls `condition` in real time until it holds or `timeout` passes. The timeout is generous on
 purpose: CPU-heavy tests run beside these and can hold every thread for seconds on a small runner.
 */
func eventually(timeout: Duration = .seconds(30), _ condition: () async -> Bool) async -> Bool {
    let deadline = ContinuousClock.now + timeout
    while ContinuousClock.now < deadline {
        if await condition() { return true }
        try? await Task.sleep(for: .milliseconds(2))
    }
    return await condition()
}

private let dashboardRoute = "GET /v1/device/dashboard"
private let heartbeatRoute = "POST /v1/device/heartbeat"
private let tokenRoute = "POST /v1/device/token"

/** A running client (`run()`) on a fast clock with a scripted API. */
final class RunningClient {
    let clock = FastClock()
    let api: FakeAPI
    let store: InMemoryCredentialStore
    let client: DeviceClient
    private var task: Task<Void, Never>?

    init(
        accessExpiresIn: TimeInterval = 24 * 3600, cached: CachedDashboard? = nil, platform: DevicePlatform = .tvos,
        routes: (FastClock) -> [String: Handler]
    ) {
        var all: [String: Handler] = [
            heartbeatRoute: { _ in HTTPResponse(status: 204) },
            "GET /v1/device/me": { _ in
                // The dashboard the fixtures show (`dashboard(_:)`), as the server would report it.
                jsonObject(["device": ["id": pairingID, "name": "Lobby", "dashboardId": fixtureDashboardID]], status: 200)
            },
        ]
        all.merge(routes(clock)) { _, new in new }
        api = FakeAPI(clock: ManualClock(), routes: all)
        store = InMemoryCredentialStore(
            server: testServer, credentials: credentialsFor("a", accessExpiresIn: accessExpiresIn, at: clock.now))
        let clock = clock
        client = DeviceClient(
            server: testServer, transport: api, store: store, cache: InMemoryDashboardCache(cached),
            appVersion: "1.2.3", now: { clock.now }, platform: platform, sleep: clock.sleep)
    }

    func run() {
        let client = client
        task = Task { await client.run() }
    }

    /** Cancels `run()`'s task, as the app does when its scene goes away. */
    func cancelRun() {
        task?.cancel()
    }

    /** Returns when the last `run()` has returned. */
    func finished() async {
        await task?.value
    }

    deinit {
        task?.cancel()
    }

    func count(_ route: String) -> Int {
        api.callsTo(route).count
    }

    /** The calls from index `start` on, as "METHOD /path", without the server info checks. */
    func routes(from start: Int) -> [String] {
        api.calls[start...].map { "\($0.method) \($0.path)" }.filter { $0 != "GET /v1/server" }
    }
}

/** The dashboard version the scripted server has. */
final class Version: Sendable {
    private let current: Mutex<String>
    init(_ value: String) { current = Mutex(value) }
    var value: String {
        get { current.withLock { $0 } }
        set { current.withLock { $0 = newValue } }
    }
}

/** A dashboard route that answers 304 to the current ETag and 200 with the current version otherwise. */
func versionedDashboard(_ version: @escaping @Sendable () -> String) -> Handler {
    { call in
        let current = version()
        if call.header("if-none-match") == "\"\(current)\"" {
            return HTTPResponse(status: 304, headers: ["etag": "\"\(current)\""])
        }
        return json(dashboard(current), headers: ["etag": "\"\(current)\""])
    }
}

@Suite struct LifecycleRunTests {
    @Test func pollingAndHeartbeatsStopInTheBackgroundAndResumeAtOnce() async throws {
        let version = Version("v1")
        let r = RunningClient { _ in [dashboardRoute: versionedDashboard { version.value }] }
        r.run()
        // A poll at once, the next after 60 s; the first heartbeat after 10 s.
        #expect(await eventually { r.count(dashboardRoute) >= 2 && r.count(heartbeatRoute) >= 1 })

        await r.client.enterBackground()
        #expect(await r.client.isActive == false)
        // A request already in flight may still land.
        try await Task.sleep(for: .milliseconds(30))
        let polls = r.count(dashboardRoute)
        let beats = r.count(heartbeatRoute)
        let before = r.api.calls.count
        // 600 s on the client's clock: ten polls and two heartbeats if it kept going.
        try await Task.sleep(for: .milliseconds(600))
        #expect(r.count(dashboardRoute) == polls)
        #expect(r.count(heartbeatRoute) == beats)
        #expect(await r.client.state.dashboard?.version == "v1")

        await r.client.enterForeground()
        #expect(await r.client.isActive)
        #expect(await eventually { r.count(dashboardRoute) >= polls + 2 })
        // At once: the poll with the ETag, then a heartbeat, then the next poll a minute later.
        let after = r.routes(from: before)
        #expect(Array(after.prefix(2)) == [dashboardRoute, heartbeatRoute])
        let resumed = r.api.callsTo(dashboardRoute)[polls]
        #expect(resumed.header("if-none-match") == "\"v1\"")
    }

    @Test func resumeAfterAnExpiredAccessTokenRefreshesThenPollsThenSendsAHeartbeat() async throws {
        // Eight hours of token life are 28.8 real seconds on the fast clock: enough that a stalled
        // test run cannot expire the token before the app goes to the background.
        let r = RunningClient(accessExpiresIn: 8 * 3600, platform: .ipados) { clock in
            [
                tokenRoute: { _ in
                    json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", at: clock.now)))
                },
                dashboardRoute: { _ in json(dashboard("v1"), headers: ["etag": "\"v1\""]) },
            ]
        }
        r.run()
        #expect(await eventually { r.count(dashboardRoute) >= 1 })
        await r.client.enterBackground()
        try await Task.sleep(for: .milliseconds(30))
        #expect(r.count(tokenRoute) == 0)

        // A day away: the access token expired hours ago.
        r.clock.jump(seconds: 24 * 3600)
        let before = r.api.calls.count
        await r.client.enterForeground()
        #expect(await eventually { r.count(heartbeatRoute) >= 1 && r.routes(from: before).count >= 3 })

        #expect(Array(r.routes(from: before).prefix(3)) == [tokenRoute, dashboardRoute, heartbeatRoute])
        let refresh = try #require(r.api.callsTo(tokenRoute).first)
        #expect(refresh.json()?["refreshToken"] as? String == "refresh-a")
        let poll = try #require(r.api.callsTo(dashboardRoute).last)
        #expect(poll.header("authorization") == "Bearer access-new")
        #expect(poll.header("if-none-match") == "\"v1\"")
        let beat = try #require(r.api.callsTo(heartbeatRoute).last)
        #expect(beat.header("authorization") == "Bearer access-new")
        #expect(beat.json()?["appVersion"] as? String == "ipados 1.2.3")
        #expect(beat.json()?["platform"] as? String == "ipados")
        #expect(r.store.snapshot.credentials?.refreshToken == "refresh-new")
        #expect(await r.client.state.phase == .paired)
    }

    @Test func afterALongBackgroundTheLastDashboardStaysThenTheFreshOneComesWithinOnePoll() async throws {
        let version = Version("v1")
        let r = RunningClient { _ in [dashboardRoute: versionedDashboard { version.value }] }
        r.run()
        #expect(await eventually { await r.client.state.dashboard?.version == "v1" })
        await r.client.enterBackground()
        try await Task.sleep(for: .milliseconds(30))

        version.value = "v2"
        r.clock.jump(seconds: 10 * 3600)
        let polls = r.count(dashboardRoute)
        // Still on screen after the night, not offline.
        var state = await r.client.state
        #expect(state.dashboard?.version == "v1")
        #expect(!state.offline)

        await r.client.enterForeground()
        #expect(await eventually { await r.client.state.dashboard?.version == "v2" })
        #expect(r.count(dashboardRoute) <= polls + 2)
        #expect(r.api.callsTo(dashboardRoute)[polls].header("if-none-match") == "\"v1\"")
        state = await r.client.state
        #expect(!state.offline)
    }

    @Test func foregroundTwiceAndBackgroundTwiceAreNoOps() async {
        let r = RunningClient { _ in [dashboardRoute: { _ in json(dashboard("v1")) }] }
        await r.client.enterForeground()
        #expect(await r.client.isActive)
        await r.client.enterBackground()
        await r.client.enterBackground()
        #expect(await r.client.isActive == false)
    }

    @Test func unpairingInTheBackgroundEndsTheRunLoop() async throws {
        let r = RunningClient { _ in [dashboardRoute: { _ in json(dashboard("v1")) }] }
        let client = r.client
        let run = Task {
            await client.run()
            return true
        }
        #expect(await eventually { r.count(dashboardRoute) >= 1 })
        await client.enterBackground()
        await client.unpair()
        // Both loops wake and end, so `run()` returns.
        #expect(try await withTimeout(run) == true)
    }
}

/** The task's value, or nil after a second. */
private func withTimeout(_ task: Task<Bool, Never>) async throws -> Bool? {
    try await withThrowingTaskGroup(of: Bool?.self) { group in
        group.addTask { await task.value }
        group.addTask {
            try await Task.sleep(for: .seconds(1))
            return nil
        }
        let first = try await group.next() ?? nil
        group.cancelAll()
        return first
    }
}

@Suite struct LifecycleProtocolTests {
    @Test func aStartAfterTheNightShowsTheCacheBeforeAnyRequestThenTheFreshDashboard() async throws {
        let version = Version("v2")
        let cachedAt = T0.addingTimeInterval(-10 * 3600)
        let h = Harness(
            // The access token expired in the night.
            credentials: { credentialsFor("a", accessExpiresIn: -9 * 3600, clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: cachedAt)
        ) { clock in
            [
                tokenRoute: { _ in
                    json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", clock: clock)))
                },
                dashboardRoute: versionedDashboard { version.value },
            ]
        }
        await h.start()
        var state = await h.state
        #expect(state.phase == .paired)
        #expect(state.dashboard?.version == "v1")
        #expect(state.updatedAt == cachedAt)
        #expect(h.api.calls.isEmpty)

        await h.advance(0)
        #expect(h.api.callsTo(tokenRoute).count == 1)
        let poll = try #require(h.api.callsTo(dashboardRoute).first)
        #expect(poll.header("authorization") == "Bearer access-new")
        #expect(poll.header("if-none-match") == "\"v1\"")
        state = await h.state
        #expect(state.dashboard?.version == "v2")
        #expect(state.updatedAt == T0)
        #expect(!state.offline)
    }

    @Test func anAirplaneModeStartShowsTheCacheOfflineAndBacksOffUntilTheNetworkReturns() async throws {
        let online = Mutex(false)
        let cachedAt = T0.addingTimeInterval(-3600)
        let h = Harness(
            credentials: { credentialsFor("a", clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: cachedAt)
        ) { _ in
            [
                dashboardRoute: { call in
                    guard online.withLock({ $0 }) else {
                        throw TransportError.unreachable("The Internet connection appears to be offline.")
                    }
                    return call.header("if-none-match") == "\"v1\""
                        ? HTTPResponse(status: 304, headers: ["etag": "\"v1\""])
                        : json(dashboard("v1"), headers: ["etag": "\"v1\""])
                }
            ]
        }
        await h.start()
        await h.advance(0)
        var state = await h.state
        #expect(state.dashboard?.version == "v1")
        #expect(state.offline)
        // The header reads "Offline — last update" with the cached time.
        #expect(
            TVTime.offlineMarker(updatedAt: state.updatedAt, timeZone: "Europe/Berlin")
                == "Offline — last update 11:00")

        await h.advance(5 + 10)
        // The first request asked for a wait (#789): retried at once without it.
        #expect(h.api.callsTo(dashboardRoute).map(\.at) == [0, 0, 5, 15])
        online.withLock { $0 = true }
        await h.advance(20)
        state = await h.state
        #expect(!state.offline)
        #expect(state.dashboard?.version == "v1")
        #expect(state.updatedAt == T0.addingTimeInterval(35))
    }

    @Test func aDeviceUnusedForMoreThan90DaysShowsANewCode() async throws {
        let h = Harness(
            // Last opened 91 days ago: both tokens expired since.
            credentials: { credentialsFor("a", accessExpiresIn: -91 * 24 * 3600 + 3600, clock: $0) },
            cached: CachedDashboard(
                etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0.addingTimeInterval(-91 * 24 * 3600))
        ) { clock in
            [
                // The refresh token expired: the server refuses it.
                tokenRoute: { _ in jsonObject(["error": "unauthorized"], status: 401) },
                "POST /v1/device/pairings": { _ in pairingResponse("NEWC-ODE1", clock: clock) },
            ]
        }
        h.store.saveDevice(DeviceSummary(id: pairingID, name: "Lobby"))
        await h.start()
        // The last dashboard first, as after any start.
        #expect(await h.state.dashboard?.version == "v1")

        await h.advance(0)
        let state = await h.state
        #expect(state.phase == .pairing)
        #expect(state.pairing?.code == "NEWC-ODE1")
        #expect(state.payload == nil)
        #expect(h.api.callsTo(dashboardRoute).isEmpty)
        #expect(h.store.snapshot.credentials == nil)
        #expect(h.store.snapshot.device == nil)
        #expect(h.store.snapshot.server == testServer)
        #expect(h.cache.load() == nil)
    }
}

// Pull to refresh (#413): `refreshNow()` ends the poll loop's wait for one
// poll and returns once it is answered; the heartbeat keeps its schedule.

/** A dashboard route like `versionedDashboard` whose answer asks for the next poll in an hour. */
/** Counts from any task. */
final class Counter: Sendable {
    private let count = Mutex(0)
    var value: Int { count.withLock { $0 } }
    func increment() { count.withLock { $0 += 1 } }
}

/**
 * A live server's dashboard route (#789): a request with `wait` and the
 * current ETag is held for 3 s; any other is answered at once.
 */
private func heldWhenAsked() -> Handler {
    { call in
        let headers = ["etag": "\"v1\"", "netrics-wait": "25"]
        if call.header("if-none-match") != "\"v1\"" {
            return json(dashboard("v1"), headers: headers)
        }
        if call.query?.contains("wait=") == true {
            try await Task.sleep(for: .seconds(3))
        }
        return HTTPResponse(status: 304, headers: headers)
    }
}

private func hourlyDashboard(_ version: @escaping @Sendable () -> String) -> Handler {
    { call in
        let current = version()
        if call.header("if-none-match") == "\"\(current)\"" {
            return HTTPResponse(status: 304, headers: ["etag": "\"\(current)\""])
        }
        var body = dashboard(current)
        body.refreshAfterSec = 3600
        return json(body, headers: ["etag": "\"\(current)\""])
    }
}

@Suite struct RefreshNowTests {
    @Test func pollsAtOnceAndReturnsWithTheAnswer() async throws {
        let version = Version("v1")
        let r = RunningClient { _ in [dashboardRoute: hourlyDashboard { version.value }] }
        r.run()
        #expect(await eventually { r.count(dashboardRoute) == 1 && r.count(heartbeatRoute) >= 1 })
        // The next poll is an hour away (3.6 s here); a refresh does not wait for it.
        version.value = "v2"
        let started = ContinuousClock.now
        await r.client.refreshNow()
        #expect(ContinuousClock.now - started < .seconds(2))
        #expect(r.count(dashboardRoute) == 2)
        #expect(r.api.callsTo(dashboardRoute)[1].header("if-none-match") == "\"v1\"")
        #expect(await r.client.state.dashboard?.version == "v2")
        // Again: one more poll each time, a 304 now.
        let beats = r.count(heartbeatRoute)
        await r.client.refreshNow()
        #expect(r.count(dashboardRoute) == 3)
        #expect(r.count(heartbeatRoute) == beats)
        #expect(await r.client.state.dashboard?.version == "v2")
    }

    @Test func doesNotWaitForAHeldLivePoll() async throws {
        // A live server (#789): a request with `wait` and the current ETag
        // is held until something changes (2.5 s here); one without is
        // answered at once.
        let version = Version("v1")
        let heldSent = Counter()
        /** The held requests that answered, by the order they were sent in. */
        let heldAnswered = Mutex<[Int]>([])
        let r = RunningClient { _ in
            [
                dashboardRoute: { call in
                    let current = version.value
                    let headers = ["etag": "\"\(current)\"", "netrics-wait": "25"]
                    if call.header("if-none-match") != "\"\(current)\"" {
                        return json(dashboard(current), headers: headers)
                    }
                    if call.query?.contains("wait=") == true {
                        heldSent.increment()
                        let number = heldSent.value
                        try await Task.sleep(for: .milliseconds(2500))
                        heldAnswered.withLock { $0.append(number) }
                    }
                    return HTTPResponse(status: 304, headers: headers)
                }
            ]
        }
        r.run()
        // The first answer, then a held poll under way.
        #expect(await eventually { r.count(dashboardRoute) == 2 })
        let started = ContinuousClock.now
        await r.client.refreshNow()
        #expect(ContinuousClock.now - started < .seconds(1))
        // The first three calls (the live loop may already have sent a
        // fourth under the fast clock, #988): the answer, the held poll and
        // the refresh's request without a wait.
        let calls = r.api.callsTo(dashboardRoute)
        #expect(calls.count >= 3)
        #expect(calls.prefix(3).map { $0.query == nil } == [false, false, true])
        #expect(calls[2].header("if-none-match") == "\"v1\"")
        #expect(await r.client.state.live)
        // The held request was ended, not left to answer later: one
        // dashboard request at a time, so no older answer can land last.
        try await Task.sleep(for: .milliseconds(3000))
        #expect(!heldAnswered.withLock { $0 }.contains(1))
        // And a change is on screen at once.
        version.value = "v2"
        await r.client.refreshNow()
        #expect(await r.client.state.dashboard?.version == "v2")
    }

    @Test func endsTheWaitOfTheRetryAfterA401() async throws {
        // The first request is refused (an access token rotated elsewhere);
        // its retry with the new token is held by a live server. A refresh
        // ends that wait too (#988).
        let r = RunningClient(
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0)
        ) { clock in
            [
                tokenRoute: { _ in
                    json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", at: clock.now)))
                },
                dashboardRoute: { call in
                    if call.header("authorization") == "Bearer access-a" {
                        return jsonObject(["error": "unauthorized"], status: 401)
                    }
                    return try await heldWhenAsked()(call)
                },
            ]
        }
        r.run()
        #expect(await eventually { r.count(dashboardRoute) == 2 })
        let started = ContinuousClock.now
        await r.client.refreshNow()
        #expect(ContinuousClock.now - started < .seconds(2))
        let calls = r.api.callsTo(dashboardRoute)
        #expect(calls.count >= 3)
        #expect(calls.prefix(3).map { $0.query == nil } == [false, false, true])
    }

    @Test func answersARefreshAskedDuringTheTokenExchangeAfterA401WithoutWaiting() async throws {
        // The first request is refused; while the step exchanges its token,
        // a pull comes in. The retry answers it without a wait (#990).
        let r = RunningClient(
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0)
        ) { clock in
            [
                tokenRoute: { _ in
                    try await Task.sleep(for: .milliseconds(400))
                    return json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", at: clock.now)))
                },
                dashboardRoute: { call in
                    if call.header("authorization") == "Bearer access-a" {
                        return jsonObject(["error": "unauthorized"], status: 401)
                    }
                    return try await heldWhenAsked()(call)
                },
            ]
        }
        r.run()
        #expect(await eventually { r.count(tokenRoute) == 1 })
        let started = ContinuousClock.now
        await r.client.refreshNow()
        #expect(ContinuousClock.now - started < .seconds(2))
        let calls = r.api.callsTo(dashboardRoute)
        #expect(calls.count >= 2)
        #expect(calls.dropFirst().first.map { $0.query == nil } == true)
    }

    @Test func aReturnSkipsTheWaitOnceEvenWhenTheStepSkipsItAnyway() async throws {
        // The return's own step goes without a wait; the pending return
        // must be used up by it, not leak into the next step (#990).
        let r = RunningClient { _ in [dashboardRoute: heldWhenAsked()] }
        r.run()
        #expect(await eventually { r.count(dashboardRoute) >= 2 })
        await r.client.enterBackground()
        let before = r.count(dashboardRoute)
        await r.client.enterForeground()
        #expect(await eventually(timeout: .seconds(2)) { r.count(dashboardRoute) >= before + 3 })
        let after = r.api.callsTo(dashboardRoute).dropFirst(before).prefix(3).map(\.query)
        #expect(after.contains("wait=25"))
    }

    @Test func aFailingPlainReplacementOfAHeldPollIsNoProxyCut() async throws {
        // A refresh ends the held poll; the plain request that replaces it
        // times out. That is an outage, not a proxy cutting a held request:
        // no 10-minute fallback to plain polls follows (#990).
        let plainCalls = Counter()
        let r = RunningClient { _ in
            [
                dashboardRoute: { call in
                    let headers = ["etag": "\"v1\"", "netrics-wait": "25"]
                    if call.header("if-none-match") != "\"v1\"" {
                        return json(dashboard("v1"), headers: headers)
                    }
                    if call.query?.contains("wait=") == true {
                        try await Task.sleep(for: .seconds(3))
                        return HTTPResponse(status: 304, headers: headers)
                    }
                    plainCalls.increment()
                    if plainCalls.value == 1 { throw TransportError.timedOut }
                    return HTTPResponse(status: 304, headers: headers)
                }
            ]
        }
        r.run()
        #expect(await eventually { r.count(dashboardRoute) == 2 })
        await r.client.refreshNow()
        // Live again within moments (a 5 s backoff, then a held poll), not
        // after the 10-minute fallback (0.6 s here). Anchored on the failed
        // request itself: at 1000× the backoff may be over, and the held
        // poll sent, before refreshNow() returns (#992).
        #expect(
            await eventually(timeout: .milliseconds(300)) {
                let calls = r.api.callsTo(dashboardRoute)
                guard
                    let failed = calls.firstIndex(where: {
                        $0.query == nil && $0.header("if-none-match") == "\"v1\""
                    })
                else { return false }
                return calls[(failed + 1)...].contains { $0.query == "wait=25" }
            })
    }

        @Test func pollsWithoutWaitingWhenTheReturnComesDuringTheTokenRefresh() async throws {
        // The token is due: the step refreshes it first (slowly), and the
        // app leaves and returns meanwhile. Its dashboard request answers
        // the return without a wait, and the heartbeat follows (#988).
        let r = RunningClient(
            accessExpiresIn: 60,
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0)
        ) { clock in
            [
                tokenRoute: { _ in
                    try await Task.sleep(for: .milliseconds(400))
                    return json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", at: clock.now)))
                },
                dashboardRoute: heldWhenAsked(),
            ]
        }
        r.run()
        #expect(await eventually { r.count(tokenRoute) == 1 })
        await r.client.enterBackground()
        let beats = r.count(heartbeatRoute)
        await r.client.enterForeground()
        let started = ContinuousClock.now
        // The step's poll, then the return's heartbeat, at once.
        #expect(
            await eventually(timeout: .seconds(2)) {
                r.count(dashboardRoute) >= 1 && r.count(heartbeatRoute) > beats
            })
        #expect(ContinuousClock.now - started < .seconds(2))
        #expect(r.api.callsTo(dashboardRoute).first.map { $0.query == nil } == true)
    }

    @Test func cancellingTheRunEndsAHeldPollWithoutAPlainRetry() async throws {
        let ended = Counter()
        let r = RunningClient { _ in
            [
                dashboardRoute: { call in
                    if call.header("if-none-match") != "\"v1\"" {
                        return json(dashboard("v1"), headers: ["etag": "\"v1\"", "netrics-wait": "25"])
                    }
                    if call.query?.contains("wait=") == true {
                        do {
                            try await Task.sleep(for: .seconds(3))
                        } catch {
                            ended.increment()
                            throw error
                        }
                    }
                    return HTTPResponse(status: 304, headers: ["etag": "\"v1\""])
                }
            ]
        }
        r.run()
        #expect(await eventually { r.count(dashboardRoute) == 2 })
        r.cancelRun()
        // The held request ends with the run (#988), and nothing follows it.
        #expect(await eventually(timeout: .seconds(1)) { ended.value == 1 })
        try await Task.sleep(for: .milliseconds(200))
        #expect(r.count(dashboardRoute) == 2)
        #expect(await !r.client.isRunning)
    }

    @Test func answersARefreshAskedDuringTheTokenRefreshWithoutWaiting() async throws {
        // The token is due: the step refreshes it first (slowly), and a pull
        // comes in meanwhile. The same step's dashboard request answers it
        // without a wait (#789).
        let r = RunningClient(
            accessExpiresIn: 60,
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0)
        ) { clock in
            [
                tokenRoute: { _ in
                    try await Task.sleep(for: .milliseconds(300))
                    return json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", at: clock.now)))
                },
                dashboardRoute: heldWhenAsked(),
            ]
        }
        r.run()
        #expect(await eventually { r.count(tokenRoute) == 1 })
        let started = ContinuousClock.now
        await r.client.refreshNow()
        #expect(ContinuousClock.now - started < .seconds(2))
        #expect(r.api.callsTo(dashboardRoute).first?.query == nil)
    }

    @Test func pollsWithoutWaitingOnReturnToTheForeground() async throws {
        let r = RunningClient { _ in [dashboardRoute: heldWhenAsked()] }
        r.run()
        #expect(await eventually { r.count(dashboardRoute) >= 1 && r.count(heartbeatRoute) >= 1 })
        await r.client.enterBackground()
        try await Task.sleep(for: .milliseconds(50))
        let before = r.count(dashboardRoute)
        let beats = r.count(heartbeatRoute)
        let started = ContinuousClock.now
        await r.client.enterForeground()
        // The poll and the heartbeat on return come at once, not after a held poll.
        #expect(await eventually(timeout: .seconds(2)) { r.count(heartbeatRoute) > beats })
        #expect(ContinuousClock.now - started < .seconds(2))
        #expect(r.api.callsTo(dashboardRoute).dropFirst(before).first.map { $0.query == nil } == true)
    }

    @Test func returnsAtOnceInTheBackgroundAndWithoutTheRunLoop() async throws {
        let r = RunningClient { _ in [dashboardRoute: hourlyDashboard { "v1" }] }
        // Not running: nothing to wake.
        await r.client.refreshNow()
        #expect(r.count(dashboardRoute) == 0)
        r.run()
        #expect(await eventually { r.count(dashboardRoute) == 1 })
        await r.client.enterBackground()
        await r.client.refreshNow()
        try await Task.sleep(for: .milliseconds(30))
        #expect(r.count(dashboardRoute) == 1)
    }
}

/** Holds requests until the test opens it. */
final class Gate: Sendable {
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
            let waiting = state.waiting
            state.waiting = []
            return waiting
        }
        for continuation in waiting { continuation.resume() }
    }
}

/** A token route that answers with the pair "new" once the gate opens. */
private func gatedToken(_ gate: Gate, at now: @escaping @Sendable () -> Date) -> Handler {
    { _ in
        await gate.wait()
        return json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", at: now())))
    }
}

// A token rotation the server completed retires the refresh token it was
// given, whatever the client's lifecycle did meanwhile (#998): its pair is
// stored when storage still holds the rotated one, and no later step
// presents the retired token again. Only the loops are epoch-bound.
@Suite struct LateRotationTests {
    @Test func aRotationThatCompletesAfterAStopIsStoredAndTheNextRunUsesIt() async throws {
        let gate = Gate()
        let r = RunningClient(accessExpiresIn: 60) { clock in
            [
                tokenRoute: gatedToken(gate) { clock.now },
                dashboardRoute: { _ in json(dashboard("v1"), headers: ["etag": "\"v1\""]) },
            ]
        }
        r.run()
        #expect(await eventually { r.count(tokenRoute) == 1 })
        // Stopped while the server rotates the pair: the answer comes after.
        await r.client.stop()
        gate.open()
        await r.finished()
        #expect(r.store.snapshot.credentials?.refreshToken == "refresh-new")

        // The next run goes on with the new pair: no second rotation of the
        // retired token (which after the retry window revokes the device).
        r.run()
        #expect(await eventually(timeout: .seconds(5)) { r.count(dashboardRoute) >= 1 })
        #expect(r.count(tokenRoute) == 1)
        #expect(r.api.callsTo(dashboardRoute).first?.header("authorization") == "Bearer access-new")
        r.cancelRun()
        await r.finished()
    }

    @Test func aRestartDuringARotationJoinsItInsteadOfRotatingAgain() async throws {
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("old", accessExpiresIn: 60, clock: $0) }) { clock in
            [
                tokenRoute: gatedToken(gate) { clock.now },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ]
        }
        await h.start()
        let client = h.client
        let first = Task { await client.tick() }
        #expect(await eventually { h.api.callsTo(tokenRoute).count == 1 })
        await client.stop()
        await client.start()
        let second = Task { await client.tick() }
        // The new step joins the rotation under way before the server answers.
        #expect(await eventually { h.store.rotations.joins == 1 })
        gate.open()
        _ = await first.value
        _ = await second.value

        #expect(h.api.callsTo(tokenRoute).count == 1)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-new")
        let polls = h.api.callsTo(dashboardRoute)
        #expect(polls.count == 1)
        #expect(polls.allSatisfy { $0.header("authorization") == "Bearer access-new" })
        #expect(await h.state.phase == .paired)
    }

    @Test func aRotationOutlastingABackgroundAndAReturnIsStoredAndNotRepeated() async throws {
        let gate = Gate()
        let r = RunningClient(accessExpiresIn: 60) { clock in
            [
                tokenRoute: gatedToken(gate) { clock.now },
                dashboardRoute: { _ in json(dashboard("v1"), headers: ["etag": "\"v1\""]) },
            ]
        }
        r.run()
        #expect(await eventually { r.count(tokenRoute) == 1 })
        await r.client.enterBackground()
        await r.client.enterForeground()
        try await Task.sleep(for: .milliseconds(30))
        gate.open()
        #expect(await eventually(timeout: .seconds(5)) { r.count(dashboardRoute) >= 1 })
        #expect(r.count(tokenRoute) == 1)
        #expect(r.store.snapshot.credentials?.refreshToken == "refresh-new")
        #expect(r.api.callsTo(dashboardRoute).allSatisfy { $0.header("authorization") == "Bearer access-new" })
        r.cancelRun()
        await r.finished()
    }

    @Test func aRotationThatCompletesAfterTheRunIsCancelledIsStored() async throws {
        let gate = Gate()
        let r = RunningClient(accessExpiresIn: 60) { clock in
            [tokenRoute: gatedToken(gate) { clock.now }]
        }
        r.run()
        #expect(await eventually { r.count(tokenRoute) == 1 })
        r.cancelRun()
        gate.open()
        await r.finished()
        #expect(r.store.snapshot.credentials?.refreshToken == "refresh-new")
        #expect(await !r.client.isRunning)
    }

    @Test func aRotationThatCompletesAfterTheStoreWasClearedDoesNotRestoreIt() async throws {
        // The app forgets the server (`DeviceSession.forgetServer`): it
        // cancels the run and clears the Keychain while the rotation is out.
        let gate = Gate()
        let r = RunningClient(accessExpiresIn: 60) { clock in
            [tokenRoute: gatedToken(gate) { clock.now }]
        }
        r.run()
        #expect(await eventually { r.count(tokenRoute) == 1 })
        r.cancelRun()
        r.store.clearAll()
        gate.open()
        await r.finished()
        #expect(r.store.snapshot.credentials == nil)
        #expect(r.store.snapshot.server == nil)
    }

    @Test func aRotationThatCompletesAfterTheStoredPairWasReplacedLeavesTheNewOne() async throws {
        let gate = Gate()
        let r = RunningClient(accessExpiresIn: 60) { clock in
            [tokenRoute: gatedToken(gate) { clock.now }]
        }
        r.run()
        #expect(await eventually { r.count(tokenRoute) == 1 })
        r.cancelRun()
        r.store.saveCredentials(credentialsFor("paired-again", at: r.clock.now))
        gate.open()
        await r.finished()
        #expect(r.store.snapshot.credentials?.refreshToken == "refresh-paired-again")
    }

    @Test func aClientThatReplacesAnotherJoinsItsRotation() async throws {
        // The app replaces its client (`DeviceSession.start`) over the same
        // store while the old one's rotation is out.
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("old", accessExpiresIn: 60, clock: $0) }) { clock in
            [
                tokenRoute: gatedToken(gate) { clock.now },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ]
        }
        await h.start()
        let outgoing = h.client
        let first = Task { await outgoing.tick() }
        #expect(await eventually { h.api.callsTo(tokenRoute).count == 1 })
        await outgoing.stop()
        let clock = h.clock
        let replacement = DeviceClient(
            server: testServer, transport: h.api, store: h.store, cache: h.cache,
            appVersion: "1.2.3", now: { clock.now })
        await replacement.start()
        let second = Task { await replacement.tick() }
        #expect(await eventually { h.store.rotations.joins == 1 })
        gate.open()
        _ = await first.value
        _ = await second.value

        #expect(h.api.callsTo(tokenRoute).count == 1)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-new")
        let polls = h.api.callsTo(dashboardRoute)
        #expect(polls.count == 1)
        #expect(polls.allSatisfy { $0.header("authorization") == "Bearer access-new" })
    }

    @Test func aReplacementThatReadTheRotatedPairNeverPresentsItAgain() async throws {
        // The replacement reads "old"; the outgoing client then stores its
        // rotation ("mid", already due) and leaves the registry before the
        // replacement registers. The replacement goes on with "mid".
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("old", accessExpiresIn: 60, clock: $0) }) { clock in
            [
                tokenRoute: { call in
                    if call.json()?["refreshToken"] as? String == "refresh-old" {
                        await gate.wait()
                        return json(
                            RefreshDeviceTokenResponse(credentials: credentialsFor("mid", accessExpiresIn: 60, clock: clock)))
                    }
                    return json(RefreshDeviceTokenResponse(credentials: credentialsFor("new", clock: clock)))
                },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ]
        }
        await h.start()
        let outgoing = h.client
        let first = Task { await outgoing.tick() }
        #expect(await eventually { h.api.callsTo(tokenRoute).count == 1 })
        let clock = h.clock
        let replacement = DeviceClient(
            server: testServer, transport: h.api, store: h.store, cache: h.cache,
            appVersion: "1.2.3", now: { clock.now })
        await replacement.start()
        await outgoing.stop()
        gate.open()
        _ = await first.value
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-mid")

        _ = await replacement.tick()
        let presented = h.api.callsTo(tokenRoute).map { $0.json()?["refreshToken"] as? String }
        #expect(presented == ["refresh-old", "refresh-mid"])
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-new")
        #expect(h.api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-new"])
    }

    @Test func aLateRotationLeavesAPairingThatReplacedItAlone() async throws {
        // Paired again meanwhile: storage no longer holds the rotated pair.
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("old", accessExpiresIn: 60, clock: $0) }) { clock in
            [tokenRoute: gatedToken(gate) { clock.now }]
        }
        await h.start()
        let client = h.client
        let first = Task { await client.tick() }
        #expect(await eventually { h.api.callsTo(tokenRoute).count == 1 })
        await client.stop()
        h.store.saveCredentials(credentialsFor("paired-again", clock: h.clock))
        gate.open()
        _ = await first.value
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-paired-again")
    }
}
