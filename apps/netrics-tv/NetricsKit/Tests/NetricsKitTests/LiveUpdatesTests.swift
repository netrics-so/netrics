import Foundation
import Synchronization
import Testing

@testable import NetricsKit

// Live screens (#789, ADR 0031): the dashboard request asks the server to
// wait for a change; a server that grants it (the `netrics-wait` header)
// is asked again at once, any other every `refreshAfterSec` as before.

@Suite struct LiveUpdatesTests {
    @Test func asksAgainAtOnceWhenTheServerGrantsAWait() async throws {
        let version = Mutex("v1")
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) }) { clock in
            [
                // Holds the request 25 s unless the dashboard changed.
                "GET /v1/device/dashboard": { call in
                    let current = version.withLock { $0 }
                    let headers = ["etag": "\"\(current)\"", "netrics-wait": "25"]
                    if call.header("if-none-match") != "\"\(current)\"" {
                        return json(dashboard(current), headers: headers)
                    }
                    clock.advance(seconds: 25)
                    return HTTPResponse(status: 304, headers: headers)
                }
            ]
        }
        await h.start()
        await h.advance(0)
        var state = await h.state
        #expect(state.dashboard?.version == "v1")
        #expect(state.live)
        let first = try #require(h.api.callsTo("GET /v1/device/dashboard").first)
        #expect(first.query == "wait=25")
        // The request may be held: the transport waits that much longer.
        #expect(first.timeout == URLSessionTransport.requestTimeout + 25)

        // Not a minute later: after the minimum cycle, with the ETag.
        await h.advance(2)
        var calls = h.api.callsTo("GET /v1/device/dashboard")
        #expect(calls.map(\.at) == [0, 2])
        #expect(calls[1].header("if-none-match") == "\"v1\"")
        // Held until 27 s, then the next one at once.
        await h.advance(25)
        calls = h.api.callsTo("GET /v1/device/dashboard")
        #expect(calls.map(\.at).prefix(3) == [0, 2, 27])
        state = await h.state
        #expect(!state.offline)
        #expect(state.live)

        version.withLock { $0 = "v2" }
        await h.advance(30)
        #expect(await h.state.dashboard?.version == "v2")
    }

    @Test func pollsEveryRefreshWhenTheServerDoesNotConfirmTheWait() async {
        // An older server: it ignores ?wait= and answers at once.
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) }) { _ in
            [
                "GET /v1/device/dashboard": { call in
                    call.header("if-none-match") == "\"v1\""
                        ? HTTPResponse(status: 304, headers: ["etag": "\"v1\""])
                        : json(dashboard("v1"), headers: ["etag": "\"v1\""])
                }
            ]
        }
        await h.start()
        await h.advance(59)
        #expect(h.api.callsTo("GET /v1/device/dashboard").count == 1)
        #expect(await !h.state.live)
        await h.advance(1)
        #expect(h.api.callsTo("GET /v1/device/dashboard").map(\.at) == [0, 60])
    }

    @Test func waitsAtMostOneRefreshAndStopsBeingLiveOnAFailure() async {
        let up = Mutex(true)
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) }) { _ in
            [
                "GET /v1/device/dashboard": { _ in
                    guard up.withLock({ $0 }) else { throw TransportError.unreachable("fetch failed") }
                    var payload = dashboard("v1")
                    payload.refreshAfterSec = 10
                    return json(payload, headers: ["etag": "\"v1\"", "netrics-wait": "10"])
                }
            ]
        }
        await h.start()
        await h.advance(0)
        #expect(await h.state.live)
        up.withLock { $0 = false }
        await h.advance(2)
        let calls = h.api.callsTo("GET /v1/device/dashboard")
        #expect(calls[1].query == "wait=10")
        #expect(calls[1].timeout == URLSessionTransport.requestTimeout + 10)
        // The held request failed: one plain request at once, which fails too.
        #expect(calls.count == 3)
        #expect(calls[2].query == nil)
        #expect(calls[2].timeout == URLSessionTransport.requestTimeout)
        let state = await h.state
        #expect(!state.live)
        #expect(state.offline)
    }

    @Test func fallsBackToPlainPollsWhenTheFirstRequestAfterARestartIsCut() async {
        // A cached current ETag: the server holds the very first request,
        // before any answer said the screen is live.
        let h = Harness(
            credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0.addingTimeInterval(-60))
        ) { clock in
            [
                "GET /v1/device/dashboard": { call in
                    guard call.query?.contains("wait=") == true else {
                        return HTTPResponse(status: 304, headers: ["etag": "\"v1\""])
                    }
                    // A proxy that cuts idle requests after 10 s.
                    clock.advance(seconds: 10)
                    throw TransportError.unreachable("connection lost")
                }
            ]
        }
        await h.start()
        await h.advance(10)
        #expect(h.api.callsTo("GET /v1/device/dashboard").map(\.query) == ["wait=25", nil])
        #expect(await !h.state.offline)
        // Plain polls from then on: never offline on an unchanged dashboard.
        await h.advance(5 * 60)
        #expect(await !h.state.offline)
    }

    @Test func aReturnToTheForegroundSkipsTheWaitOfOneRequestOnly() async {
        // Driven by `tick()` directly, without the run loop (#990).
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) }) { clock in
            [
                "GET /v1/device/dashboard": { call in
                    let headers = ["etag": "\"v1\"", "netrics-wait": "25"]
                    if call.header("if-none-match") != "\"v1\"" {
                        return json(dashboard("v1"), headers: headers)
                    }
                    if call.query?.contains("wait=") == true { clock.advance(seconds: 25) }
                    return HTTPResponse(status: 304, headers: headers)
                }
            ]
        }
        await h.start()
        await h.advance(0)
        await h.client.enterBackground()
        await h.client.enterForeground()
        await h.advance(2)
        await h.advance(30)
        let queries = h.api.callsTo("GET /v1/device/dashboard").map(\.query)
        #expect(queries.count >= 3)
        // The first answer, the return's request without a wait, then
        // waits again.
        #expect(Array(queries.prefix(3)) == ["wait=25", nil, "wait=25"])
    }

    @Test func aPlainRetryAfterA401ThatFailsIsNoProxyCut() async {
        // The first request is refused; the app returns from the background
        // during the token exchange, so the retry goes without a wait. It
        // fails with 504: an outage, not a proxy cutting a held request,
        // so live updates come back with the next answer (#990).
        final class Box: @unchecked Sendable { var client: DeviceClient? }
        let box = Box()
        let gateway = Mutex(true)
        let h = Harness(
            credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: dashboard("v1"), updatedAt: T0)
        ) { clock in
            [
                "POST /v1/device/token": { _ in
                    await box.client?.enterBackground()
                    await box.client?.enterForeground()
                    return json(RefreshDeviceTokenResponse(credentials: credentialsFor("b", clock: clock)))
                },
                "GET /v1/device/dashboard": { call in
                    if call.header("authorization") == "Bearer access-a" {
                        return jsonObject(["error": "unauthorized"], status: 401)
                    }
                    if gateway.withLock({ let first = $0; $0 = false; return first }) {
                        return jsonObject(["error": "upstream"], status: 504)
                    }
                    let headers = ["etag": "\"v1\"", "netrics-wait": "25"]
                    if call.query?.contains("wait=") == true { clock.advance(seconds: 25) }
                    return HTTPResponse(status: 304, headers: headers)
                },
            ]
        }
        box.client = h.client
        await h.start()
        await h.advance(60)
        let queries = h.api.callsTo("GET /v1/device/dashboard").map(\.query)
        // 401 (asked to wait), the plain retry (504), then plain requests
        // only until the API answers, then waits again: no 10-minute
        // fallback to plain polls.
        #expect(queries.prefix(2) == ["wait=25", nil])
        #expect(queries.dropFirst(2).contains("wait=25"))
    }

    enum Cut: CaseIterable, Sendable { case dropped, timedOut, gateway504, gateway502 }

    @Test(arguments: Cut.allCases)
    func pollsPlainlyForAWhileWhenAProxyCutsHeldRequests(_ cut: Cut) async {
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 24 * 3600, clock: $0) }) { clock in
            [
                // A proxy that ends idle requests after 10 s: every held
                // request whose dashboard did not change is cut.
                "GET /v1/device/dashboard": { call in
                    let headers = ["etag": "\"v1\"", "netrics-wait": "25"]
                    if call.header("if-none-match") != "\"v1\"" {
                        return json(dashboard("v1"), headers: headers)
                    }
                    guard call.query?.contains("wait=") == true else {
                        return HTTPResponse(status: 304, headers: ["etag": "\"v1\""])
                    }
                    clock.advance(seconds: 10)
                    switch cut {
                    case .dropped: throw TransportError.unreachable("connection lost")
                    case .timedOut: throw TransportError.timedOut
                    case .gateway504: return jsonObject(["error": "upstream"], status: 504)
                    case .gateway502: return jsonObject(["error": "upstream"], status: 502)
                    }
                }
            ]
        }
        await h.start()
        await h.advance(0)
        #expect(await h.state.live)
        await h.advance(12)
        var calls = h.api.callsTo("GET /v1/device/dashboard")
        #expect(calls.map(\.query) == ["wait=25", "wait=25", nil])
        var state = await h.state
        #expect(!state.offline)
        #expect(!state.live)
        // Plain polls every refreshAfterSec during the cooldown…
        await h.advance(9 * 60)
        calls = h.api.callsTo("GET /v1/device/dashboard")
        #expect(calls.dropFirst(3).allSatisfy { $0.query == nil })
        #expect(calls.count >= 11)
        state = await h.state
        #expect(!state.offline)
        // …then it asks for live updates again.
        await h.advance(2 * 60)
        calls = h.api.callsTo("GET /v1/device/dashboard")
        #expect(calls.dropFirst(3).contains { $0.query == "wait=25" })
    }

    @Test func saysLiveUpdatesOnlyWhileTheCountdownWouldShow() {
        let cycle = RefreshCountdown.cycle(updatedAt: T0, offline: false, refreshAfterSec: 60)
        #expect(RefreshCountdown.showsLive(live: true, cycle: cycle))
        #expect(!RefreshCountdown.showsLive(live: false, cycle: cycle))
        #expect(!RefreshCountdown.showsLive(live: true, cycle: nil))
        #expect(KitStrings.text(.liveUpdates, .en) == "live updates")
        #expect(KitStrings.text(.liveUpdates, .de) == "Live-Aktualisierung")
    }
}
