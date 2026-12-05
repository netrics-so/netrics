import Foundation
import Synchronization
import Testing

@testable import NetricsKit

// #1025: the app keeps one credential store and replaces its client over it,
// also when it switches servers. Whatever a client reads from it or writes
// to it is bound to its pairing (server URL and device): a token never goes
// to another server, and a late answer never writes over another server's
// or another pairing's credentials. A write the Keychain refuses is retried
// against the pair storage still holds.

private let tokenRoute = "POST /v1/device/token"
private let dashboardRoute = "GET /v1/device/dashboard"
private let meRoute = "GET /v1/device/me"
private let otherServer = ServerConfig(baseURL: URL(string: "https://other.test")!, kind: .custom)
private let deviceX = DeviceSummary(id: pairingID, name: "Lobby")
private let deviceY = DeviceSummary(id: "7f3e2d1c-0b9a-4876-9543-210fedcba987", name: "Hall")

/** Every token a transport was given: bearer tokens and refresh tokens in bodies. */
private func tokensSent(_ api: FakeAPI) -> [String] {
    api.calls.flatMap { call -> [String] in
        var tokens: [String] = []
        if let bearer = call.header("authorization") { tokens.append(bearer.replacingOccurrences(of: "Bearer ", with: "")) }
        if let refresh = call.json()?["refreshToken"] as? String { tokens.append(refresh) }
        return tokens
    }
}

/** What `DeviceSession` does on a switch: forget the server, use the other one, pair there. */
private func switchToOtherServer(_ store: InMemoryCredentialStore, pair: DeviceCredentials?) {
    store.clearAll()
    store.saveServer(otherServer)
    if let pair {
        store.saveCredentials(pair)
        store.saveDevice(deviceY)
    }
}

/** A token route that answers r1, r2, ... in turn. */
private func countingTokens(clock: ManualClock) -> Handler {
    let issued = Mutex(0)
    return { _ in
        let n = issued.withLock {
            $0 += 1
            return $0
        }
        return json(RefreshDeviceTokenResponse(credentials: credentialsFor("r\(n)", clock: clock)))
    }
}

@Suite struct ServerSwitchTests {
    @Test(arguments: [60.0, 3600.0])
    func anotherServersTokenIsNeverSentToTheOldServer(newPairExpiresIn: TimeInterval) async throws {
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 60, clock: $0) }) { clock in
            [
                tokenRoute: { _ in json(RefreshDeviceTokenResponse(credentials: credentialsFor("b", clock: clock))) },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ]
        }
        h.store.saveDevice(deviceX)
        await h.start()
        // The other server's pair is due (it would be rotated) or fresh (used as it is).
        switchToOtherServer(h.store, pair: credentialsFor("c", accessExpiresIn: newPairExpiresIn, clock: h.clock))

        let next = await h.client.tick()

        #expect(next == nil)
        #expect(!tokensSent(h.api).contains { $0.hasSuffix("-c") })
        #expect(h.api.calls.isEmpty)
        #expect(await !h.client.isRunning)
        #expect(h.store.snapshot.server == otherServer)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-c")
    }

    @Test func aServerSwitchDuringARotationAbandonsIt() async throws {
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 60, clock: $0) }) { clock in
            [
                tokenRoute: { _ in
                    await gate.wait()
                    return json(RefreshDeviceTokenResponse(credentials: credentialsFor("b", clock: clock)))
                },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ]
        }
        h.store.saveDevice(deviceX)
        await h.start()
        let client = h.client
        let first = Task { await client.tick() }
        #expect(await eventually { h.api.callsTo(tokenRoute).count == 1 })

        // Switched and paired with the other server while the rotation is out;
        // the new client there runs on the same store with its own transport.
        switchToOtherServer(h.store, pair: credentialsFor("c", accessExpiresIn: 60, clock: h.clock))
        let clock = h.clock
        let otherAPI = FakeAPI(
            clock: clock,
            routes: [
                tokenRoute: { _ in json(RefreshDeviceTokenResponse(credentials: credentialsFor("d", clock: clock))) },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ])
        let other = DeviceClient(
            server: otherServer, transport: otherAPI, store: h.store, cache: InMemoryDashboardCache(),
            appVersion: "1.2.3", now: { clock.now })
        await other.start()
        _ = await other.tick()
        gate.open()
        let next = await first.value

        #expect(next == nil)
        #expect(await !client.isRunning)
        // The old client neither used its late pair nor stored it.
        #expect(h.api.callsTo(dashboardRoute).isEmpty)
        #expect(tokensSent(h.api) == ["refresh-a"])
        #expect(tokensSent(otherAPI).allSatisfy { $0.hasSuffix("-c") || $0.hasSuffix("-d") })
        #expect(h.store.snapshot.server == otherServer)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-d")
        #expect(h.store.snapshot.device == deviceY)
    }

    @Test func aRevocationAfterAServerSwitchLeavesTheNewPairingAlone() async throws {
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 60, clock: $0) }) { clock in
            [
                tokenRoute: { _ in
                    await gate.wait()
                    return jsonObject(["error": "unauthorized"], status: 401)
                },
                "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
            ]
        }
        h.store.saveDevice(deviceX)
        await h.start()
        let client = h.client
        let first = Task { await client.tick() }
        #expect(await eventually { h.api.callsTo(tokenRoute).count == 1 })
        switchToOtherServer(h.store, pair: credentialsFor("c", clock: h.clock))
        gate.open()
        let next = await first.value

        #expect(next == nil)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-c")
        #expect(h.store.snapshot.device == deviceY)
        #expect(h.api.callsTo("POST /v1/device/pairings").isEmpty)
    }

    @Test func aLatePairingApprovalAfterAServerSwitchIsNotStored() async throws {
        let gate = Gate()
        let h = Harness { clock in
            [
                "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
                "POST /v1/device/pairings/poll": { _ in
                    await gate.wait()
                    return json(PollPairingResponse.approved(device: deviceX, credentials: credentialsFor("p", clock: clock)))
                },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ]
        }
        await h.start()
        let client = h.client
        _ = await client.tick()
        #expect(await h.state.pairing != nil)
        let poll = Task { await client.tick() }
        #expect(await eventually { h.api.callsTo("POST /v1/device/pairings/poll").count == 1 })
        switchToOtherServer(h.store, pair: nil)
        gate.open()
        let next = await poll.value

        #expect(next == nil)
        #expect(h.store.snapshot == InMemoryCredentialStore.Contents(server: otherServer))
        #expect(h.api.callsTo(dashboardRoute).isEmpty)
    }

    @Test func aPairingClearedByAnotherClientIsPairedAgainNotUsed() async throws {
        // Another client of this pairing was refused and cleared it; the
        // server stays. Its tokens are not sent again: this client pairs.
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { clock in
            [
                dashboardRoute: { _ in json(dashboard("v1")) },
                "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
            ]
        }
        h.store.saveDevice(deviceX)
        await h.start()
        h.store.clearCredentials()

        #expect(await h.client.tick() != nil)
        #expect(await h.client.isRunning)
        #expect(await h.state.phase == .pairing)
        #expect(h.api.callsTo(dashboardRoute).isEmpty)
        #expect(h.api.callsTo("POST /v1/device/pairings").count == 1)
        #expect(h.store.snapshot == InMemoryCredentialStore.Contents(server: testServer))
    }

    @Test func aRefusedSiblingGoesOnWithTheLineTheStoreHolds() async throws {
        // ADR 0011: a sibling refresh token can be revoked while its line
        // lives on. The store holds that line: it is this pairing's.
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 60, clock: $0) }) { clock in
            [
                tokenRoute: { _ in
                    await gate.wait()
                    return jsonObject(["error": "unauthorized"], status: 401)
                },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ]
        }
        h.store.saveDevice(deviceX)
        await h.start()
        let client = h.client
        let first = Task { await client.tick() }
        #expect(await eventually { h.api.callsTo(tokenRoute).count == 1 })
        h.store.saveCredentials(credentialsFor("c", clock: h.clock))
        gate.open()
        _ = await first.value

        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-c")
        #expect(h.store.snapshot.device == deviceX)
        #expect(await h.state.phase == .paired)
        #expect(h.api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-c"])
    }
}

@Suite struct DeviceInfoAfterForgetTests {
    private func renamed(_ gate: Gate) -> Handler {
        { _ in
            await gate.wait()
            return jsonObject(["device": ["id": pairingID, "name": "Renamed", "dashboardId": fixtureDashboardID]], status: 200)
        }
    }

    @Test func aHeartbeatAnsweredAfterForgetServerStoresNoDevice() async throws {
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { _ in
            ["POST /v1/device/heartbeat": { _ in HTTPResponse(status: 204) }, meRoute: renamed(gate)]
        }
        h.store.saveDevice(deviceX)
        await h.start()
        let client = h.client
        let beat = Task { await client.sendHeartbeat() }
        #expect(await eventually { h.api.callsTo(meRoute).count == 1 })
        h.store.clearAll()
        gate.open()
        _ = await beat.value

        #expect(h.store.snapshot == InMemoryCredentialStore.Contents())
    }

    @Test func aHeartbeatAnsweredAfterAServerSwitchLeavesTheOtherDevice() async throws {
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { _ in
            ["POST /v1/device/heartbeat": { _ in HTTPResponse(status: 204) }, meRoute: renamed(gate)]
        }
        h.store.saveDevice(deviceX)
        await h.start()
        let client = h.client
        let beat = Task { await client.sendHeartbeat() }
        #expect(await eventually { h.api.callsTo(meRoute).count == 1 })
        switchToOtherServer(h.store, pair: credentialsFor("c", clock: h.clock))
        gate.open()
        _ = await beat.value

        #expect(h.store.snapshot.device == deviceY)
    }

    @Test func aRenamedDeviceIsStoredWhileItsPairingIs() async throws {
        let gate = Gate()
        gate.open()
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { _ in
            ["POST /v1/device/heartbeat": { _ in HTTPResponse(status: 204) }, meRoute: renamed(gate)]
        }
        await h.start()
        // Stored without a device (before device info was kept): the pair binds it.
        await h.client.sendHeartbeat()
        #expect(h.store.snapshot.device == DeviceSummary(id: pairingID, name: "Renamed"))
        #expect(await h.state.device?.name == "Renamed")
    }
}

@Suite struct KeychainRecoveryTests {
    private func harness() -> Harness {
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 60, clock: $0) }) { clock in
            [tokenRoute: countingTokens(clock: clock), dashboardRoute: { _ in json(dashboard("v1")) }]
        }
        h.store.saveDevice(deviceX)
        return h
    }

    private func presented(_ h: Harness) -> [String?] {
        h.api.callsTo(tokenRoute).map { $0.json()?["refreshToken"] as? String }
    }

    @Test func aRefusedWriteIsRetriedAgainstThePairStorageHolds() async throws {
        let h = harness()
        h.store.failWrites(.max)
        await h.start()
        _ = await h.client.tick()
        // The Keychain kept the retired pair; the store gives the new one.
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-a")
        #expect(h.store.loadCredentials()?.refreshToken == "refresh-r1")
        #expect(h.store.pendingWrites == 1)
        #expect(h.api.callsTo(dashboardRoute).last?.header("authorization") == "Bearer access-r1")

        h.store.failWrites(0)
        _ = await h.client.tick()
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-r1")
        #expect(h.store.snapshot.device == deviceX)
        #expect(h.store.pendingWrites == 0)
        #expect(presented(h) == ["refresh-a"])
    }

    @Test func rotationsWhileTheKeychainRefusesAreStoredOverThePairItHolds() async throws {
        let h = harness()
        h.store.failWrites(.max)
        await h.start()
        _ = await h.client.tick()
        h.clock.advance(seconds: 3600)
        _ = await h.client.tick()
        #expect(presented(h) == ["refresh-a", "refresh-r1"])
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-a")
        #expect(h.store.pendingWrites == 1)

        h.store.failWrites(0)
        _ = await h.client.tick()
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-r2")
        #expect(h.store.pendingWrites == 0)
    }

    @Test func aReplacementClientUsesThePendingPairNotTheRetiredOne() async throws {
        let h = harness()
        h.store.failWrites(.max)
        await h.start()
        _ = await h.client.tick()
        await h.client.stop()

        let clock = h.clock
        let replacement = DeviceClient(
            server: testServer, transport: h.api, store: h.store, cache: h.cache, appVersion: "1.2.3",
            now: { clock.now })
        await replacement.start()
        _ = await replacement.tick()
        #expect(presented(h) == ["refresh-a"])
        #expect(h.api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-r1", "Bearer access-r1"])
    }

    @Test func aRefusedWriteNeverRestoresAClearedStore() async throws {
        let h = harness()
        h.store.failWrites(.max)
        await h.start()
        _ = await h.client.tick()
        h.store.clearAll()
        h.store.failWrites(0)

        #expect(await h.client.tick() == nil)
        #expect(h.store.snapshot == InMemoryCredentialStore.Contents())
        #expect(h.store.loadCredentials() == nil)
        #expect(h.store.pendingWrites == 0)
    }

    @Test func aRefusedWriteNeverOverwritesANewPairing() async throws {
        let h = harness()
        h.store.failWrites(.max)
        await h.start()
        _ = await h.client.tick()
        // Paired again on the same server, a new device (the Keychain works again).
        h.store.failWrites(0)
        h.store.saveCredentials(credentialsFor("p", clock: h.clock))
        h.store.saveDevice(deviceY)

        #expect(await h.client.tick() == nil)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-p")
        #expect(h.store.snapshot.device == deviceY)
        #expect(h.store.pendingWrites == 0)
        #expect(!tokensSent(h.api).contains("refresh-p"))
    }

    @Test func aPairingTheKeychainRefusedIsStoredLater() async throws {
        let h = Harness { clock in
            [
                "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
                "POST /v1/device/pairings/poll": { _ in
                    json(PollPairingResponse.approved(device: deviceX, credentials: credentialsFor("p", clock: clock)))
                },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ]
        }
        await h.start()
        _ = await h.client.tick()
        h.store.failWrites(.max)
        _ = await h.client.tick()
        #expect(await h.state.phase == .paired)
        #expect(h.store.snapshot.credentials == nil)
        #expect(h.store.pendingWrites == 1)

        h.store.failWrites(0)
        _ = await h.client.tick()
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-p")
        #expect(h.store.snapshot.device == deviceX)
        #expect(h.store.pendingWrites == 0)
    }

    @Test func aKeychainThatCannotBeReadIsNotACleanedStore() async throws {
        // The client follows the store on every step: a refused read must
        // not look like "Forget server" (stop) or a revocation (pair again).
        let h = harness()
        await h.start()
        h.store.failReads(true)
        _ = await h.client.tick()
        h.clock.advance(seconds: 60)
        _ = await h.client.tick()

        #expect(await h.client.isRunning)
        #expect(await h.state.phase == .paired)
        #expect(presented(h) == ["refresh-a"])
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-r1")
        #expect(h.store.snapshot.device == deviceX)
        #expect(h.api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-r1", "Bearer access-r1"])
    }

    @Test func atMostOneWriteIsKeptHoweverManyRotationsTheKeychainRefuses() async throws {
        let h = harness()
        h.store.failWrites(.max)
        await h.start()
        for _ in 0..<50 {
            _ = await h.client.tick()
            #expect(h.store.pendingWrites == 1)
            h.clock.advance(seconds: 3600)
        }
        #expect(h.api.callsTo(tokenRoute).count == 50)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-a")

        h.store.failWrites(0)
        _ = await h.client.tick()
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-r51")
        #expect(h.store.pendingWrites == 0)
    }
}

/** A client over `store`, on a manual clock. */
private func client(
    _ store: InMemoryCredentialStore, api: FakeAPI, clock: ManualClock, serverSaved: Bool = true
) -> DeviceClient {
    DeviceClient(
        server: testServer, transport: api, store: store, cache: InMemoryDashboardCache(), appVersion: "1.2.3",
        now: { clock.now }, serverSaved: serverSaved)
}

private func approvingRoutes(_ clock: ManualClock, gate: Gate? = nil) -> [String: Handler] {
    [
        "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
        "POST /v1/device/pairings/poll": { _ in
            await gate?.wait()
            return json(PollPairingResponse.approved(device: deviceY, credentials: credentialsFor("p", clock: clock)))
        },
        dashboardRoute: { _ in json(dashboard("v1")) },
    ]
}

// Review round 1 on #1034: unreadable is not absent, a pairing stored
// without a device takes over only its own line, a refused deletion stays
// pending, and only a client whose server could not be saved pairs in memory.
@Suite struct UnknownIsNotAbsentTests {
    @Test func aClientWaitsWhileTheKeychainCannotBeReadAndNeverPairsOverIt() async throws {
        let clock = ManualClock()
        let api = FakeAPI(clock: clock, routes: approvingRoutes(clock))
        let store = InMemoryCredentialStore.unread(
            server: testServer, credentials: credentialsFor("a", clock: clock), device: deviceX)
        store.failReads(true)
        let c = client(store, api: api, clock: clock)
        await c.start()

        #expect(await c.tick() == DeviceClient.backoffMin)
        #expect(await c.state.phase == .starting)
        #expect(api.calls.isEmpty)
        #expect(store.snapshot.credentials?.refreshToken == "refresh-a")

        store.failReads(false)
        #expect(await c.tick() == .zero)
        #expect(await c.state.phase == .paired)
        _ = await c.tick()
        #expect(api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-a"])
    }

    @Test func aPairingWithoutADeviceDoesNotTakeOverAnotherDevicePairedOnItsServer() async throws {
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { _ in
            [dashboardRoute: { _ in json(dashboard("v1")) }]
        }
        await h.start()
        // Cleared by another client, and a different device paired on the same server.
        h.store.clearCredentials()
        #expect(h.store.storePairing(credentialsFor("p", clock: h.clock), device: deviceY, on: testServer.baseURL))

        #expect(await h.client.tick() == nil)
        #expect(await !h.client.isRunning)
        #expect(h.api.calls.isEmpty)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-p")
        #expect(h.store.snapshot.device == deviceY)
    }

    @Test func aRefusedDeletionDoesNotBlockTheNextPairing() async throws {
        let h = Harness(credentials: { credentialsFor("a", accessExpiresIn: 60, clock: $0) }) { clock in
            var routes = approvingRoutes(clock)
            routes[tokenRoute] = { _ in jsonObject(["error": "unauthorized"], status: 401) }
            return routes
        }
        h.store.saveDevice(deviceX)
        h.store.failDeletions(true)
        await h.start()
        _ = await h.client.tick()
        // Revoked: the store reads as cleared, the deletion stays pending.
        #expect(await h.state.phase == .pairing)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-a")
        #expect(h.store.loadCredentials() == nil)
        #expect(h.store.pendingDeletions == [.credentials, .device])

        // The code is approved while the Keychain still refuses deletions.
        _ = await h.client.tick()
        #expect(await h.state.phase == .paired)
        #expect(await h.client.isRunning)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-p")
        #expect(h.store.snapshot.device == deviceY)
        #expect(h.store.pendingDeletions.isEmpty)
        #expect(h.api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-p"])
    }

    @Test func aRefusedDeletionIsRetriedOnTheNextAccess() async throws {
        let store = InMemoryCredentialStore(server: testServer, credentials: credentialsFor("a", clock: ManualClock()))
        store.failDeletions(true)
        store.clearAll()
        #expect(store.snapshot.server == testServer)
        #expect(store.loadPairing().server == nil)
        #expect(store.loadPairing().credentials == nil)

        store.failDeletions(false)
        _ = store.loadPairing()
        #expect(store.snapshot == InMemoryCredentialStore.Contents())
        #expect(store.pendingDeletions.isEmpty)
    }

    @Test func onlyAClientWhoseServerWasNotSavedPairsInMemory() async throws {
        // `DeviceSession.use` could not save the server: the store has none.
        let clock = ManualClock()
        let api = FakeAPI(clock: clock, routes: approvingRoutes(clock))
        let store = InMemoryCredentialStore()
        let c = client(store, api: api, clock: clock, serverSaved: false)
        await c.start()
        _ = await c.tick()
        _ = await c.tick()

        #expect(await c.state.phase == .paired)
        #expect(api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-p"])
        #expect(store.snapshot == InMemoryCredentialStore.Contents())
    }

    @Test func aClientWhoseServerWasForgottenDuringThePollAbandonsTheApproval() async throws {
        let gate = Gate()
        let h = Harness { clock in approvingRoutes(clock, gate: gate) }
        await h.start()
        let client = h.client
        _ = await client.tick()
        let poll = Task { await client.tick() }
        #expect(await eventually { h.api.callsTo("POST /v1/device/pairings/poll").count == 1 })
        // "Forget server" while the poll is out; this step's task is not cancelled.
        h.store.clearAll()
        gate.open()

        #expect(await poll.value == nil)
        #expect(await !client.isRunning)
        #expect(h.api.callsTo(dashboardRoute).isEmpty)
        #expect(h.store.snapshot == InMemoryCredentialStore.Contents())
    }
}

// Review round 2 on #1034: credentials count only beside the server that
// issued them, also after a restart; a Keychain this build can never use is
// not waited for; a clear that misses a newer pair of the same pairing
// goes on with it.
@Suite struct IssuerAndRestartTests {
    @Test func aRefusedDeletionDuringASwitchNeverHandsTheCredentialsToTheNewServerAfterARestart() async throws {
        let clock = ManualClock()
        let store = InMemoryCredentialStore(server: testServer, credentials: credentialsFor("a", clock: clock), device: deviceX)
        // "Forget server" while the Keychain refuses deletions, then another server.
        store.failDeletions(true)
        store.clearAll()
        store.saveServer(otherServer)
        #expect(store.snapshot.credentials?.refreshToken == "refresh-a")

        // A restart: what only memory knew (the pending deletion) is gone.
        let reopened = store.reopened()
        #expect(reopened.loadPairing().server == otherServer)
        #expect(reopened.loadCredentials() == nil)
        let api = FakeAPI(clock: clock, routes: ["POST /v1/device/pairings": { _ in pairingResponse(clock: clock) }])
        let client = DeviceClient(
            server: otherServer, transport: api, store: reopened, cache: InMemoryDashboardCache(), appVersion: "1.2.3",
            now: { clock.now })
        await client.start()
        _ = await client.tick()
        #expect(await client.state.phase == .pairing)
        #expect(!tokensSent(api).contains { $0.hasSuffix("-a") })
        #expect(api.callsTo(dashboardRoute).isEmpty)
    }

    @Test func anOlderBuildsPairingIsKeptUntilAnotherServerIsSaved() async throws {
        let clock = ManualClock()
        let store = InMemoryCredentialStore.olderBuild(
            server: testServer, credentials: credentialsFor("a", clock: clock), device: deviceX)
        #expect(store.loadCredentials()?.refreshToken == "refresh-a")
        // The same server checked again: the older pairing stays.
        store.saveServer(testServer)
        #expect(store.reopened().loadCredentials()?.refreshToken == "refresh-a")

        store.failDeletions(true)
        store.clearAll()
        store.saveServer(otherServer)
        #expect(store.reopened().loadCredentials() == nil)
    }

    @Test func storedItemsStayReadableAcrossBuilds() throws {
        let clock = ManualClock()
        let pair = credentialsFor("a", clock: clock)
        // An older build's items decode, without issuer and marker.
        let olderServer = try JSONDecoder().decode(ServerRecord.self, from: JSONEncoder().encode(testServer))
        #expect(olderServer == ServerRecord(config: testServer, bindsCredentials: false))
        let olderPair = try JSONDecoder().decode(CredentialRecord.self, from: JSONEncoder().encode(pair))
        #expect(olderPair == CredentialRecord(credentials: pair, issuer: nil))
        // This build's items round-trip, and an older build still reads them.
        let record = CredentialRecord(credentials: pair, issuer: testServer.baseURL)
        let data = try JSONEncoder().encode(record)
        #expect(try JSONDecoder().decode(CredentialRecord.self, from: data) == record)
        #expect(try JSONDecoder().decode(DeviceCredentials.self, from: data) == pair)
        let server = ServerRecord(config: testServer, bindsCredentials: true)
        let serverData = try JSONEncoder().encode(server)
        #expect(try JSONDecoder().decode(ServerRecord.self, from: serverData) == server)
        #expect(try JSONDecoder().decode(ServerConfig.self, from: serverData) == testServer)
    }

    @Test func keychainStatusesAreTransientOrPermanent() {
        for status in [errSecMissingEntitlement, errSecNoSuchKeychain, errSecUnimplemented, errSecParam] {
            #expect(KeychainItems.classify(status) == .permanent)
        }
        for status in [errSecInteractionNotAllowed, errSecNotAvailable, errSecIO, errSecAuthFailed] {
            #expect(KeychainItems.classify(status) == .transient)
        }
        // What a failed read gives: never a wait for an unsigned build.
        if case .unavailable = KeychainItems.failedRead(errSecMissingEntitlement) as ItemRead<ServerRecord> {
        } else {
            Issue.record("a missing entitlement is waited for")
        }
        if case .refused = KeychainItems.failedRead(errSecInteractionNotAllowed) as ItemRead<ServerRecord> {
        } else {
            Issue.record("a locked Keychain is not waited for")
        }
        if case .refused = KeychainItems.failedRead(errSecNotAvailable) as ItemRead<ServerRecord> {
        } else {
            Issue.record("a Keychain not available just now is not waited for")
        }
        if case .damaged = KeychainItems.failedRead(errSecDecode) as ItemRead<ServerRecord> {
        } else {
            Issue.record("a damaged item is not told apart")
        }
    }

    @Test func aClearThatMissesANewerPairOfTheSamePairingGoesOnWithIt() async throws {
        let gate = Gate()
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }) { clock in
            [
                tokenRoute: { _ in json(RefreshDeviceTokenResponse(credentials: credentialsFor("b", clock: clock))) },
                dashboardRoute: { call in
                    switch call.header("authorization") {
                    case "Bearer access-c":
                        return json(dashboard("v1"))
                    case "Bearer access-b":
                        // The retry is out while another client rotates b; then refused.
                        await gate.wait()
                        return jsonObject(["error": "unauthorized"], status: 401)
                    default:
                        return jsonObject(["error": "unauthorized"], status: 401)
                    }
                },
                "POST /v1/device/pairings": { _ in pairingResponse(clock: clock) },
            ]
        }
        h.store.saveDevice(deviceX)
        await h.start()
        let client = h.client
        let first = Task { await client.tick() }
        #expect(await eventually { h.api.callsTo(dashboardRoute).count == 2 })
        let rotated = h.store.replaceCredentials(
            ifCurrent: "refresh-b", of: PairingIdentity(server: testServer.baseURL, deviceId: deviceX.id),
            with: credentialsFor("c", clock: h.clock))
        #expect(rotated)
        gate.open()

        #expect(await first.value == .zero)
        #expect(await client.isRunning)
        _ = await client.tick()
        #expect(await h.state.phase == .paired)
        #expect(h.api.callsTo(dashboardRoute).last?.header("authorization") == "Bearer access-c")
        #expect(h.api.callsTo("POST /v1/device/pairings").isEmpty)
        #expect(h.store.snapshot.credentials?.refreshToken == "refresh-c")
    }
}

// Final review pass on #1034: a damaged item counts as none and is deleted
// (never a wait), and the server's answer to the stored pair repairs a
// device summary another device left.
@Suite struct DamagedAndStaleItemTests {
    private func coldStore(_ clock: ManualClock, device: DeviceSummary? = deviceX) -> InMemoryCredentialStore {
        InMemoryCredentialStore.unread(server: testServer, credentials: credentialsFor("a", clock: clock), device: device)
    }

    @Test func aDamagedDeviceSummaryIsDroppedAndThePairingGoesOn() async throws {
        let clock = ManualClock()
        let store = coldStore(clock)
        store.damage([.device])
        let api = FakeAPI(clock: clock, routes: [dashboardRoute: { _ in json(dashboard("v1")) }])
        let c = client(store, api: api, clock: clock)
        await c.start()

        #expect(await c.state.phase == .paired)
        #expect(await c.state.device == nil)
        #expect(store.snapshot.device == nil)
        #expect(store.pendingDeletions.isEmpty)
        _ = await c.tick()
        #expect(api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-a"])
    }

    @Test func aDamagedPairIsDeletedAndTheDevicePairsAgain() async throws {
        let clock = ManualClock()
        let store = coldStore(clock)
        store.damage([.credentials])
        let api = FakeAPI(clock: clock, routes: approvingRoutes(clock))
        let c = client(store, api: api, clock: clock)
        await c.start()

        #expect(await c.state.phase == .pairing)
        #expect(store.snapshot.credentials == nil)
        _ = await c.tick()
        #expect(api.callsTo("POST /v1/device/pairings").count == 1)
        #expect(!tokensSent(api).contains { $0.hasSuffix("-a") })
    }

    @Test func theServersAnswerToTheStoredPairRepairsAnotherDevicesSummary() async throws {
        // An older build's late heartbeat left another device's summary
        // beside this pairing's newer pair.
        let clock = ManualClock()
        let stale = DeviceSummary(id: "5e4d3c2b-1a09-4f8e-8d7c-6b5a49382716", name: "Old lobby")
        let store = InMemoryCredentialStore.olderBuild(
            server: testServer, credentials: credentialsFor("a", clock: clock), device: stale)
        let api = FakeAPI(
            clock: clock,
            routes: [
                "POST /v1/device/heartbeat": { _ in HTTPResponse(status: 204) },
                meRoute: { _ in
                    jsonObject(["device": ["id": pairingID, "name": "Lobby", "dashboardId": fixtureDashboardID]], status: 200)
                },
                dashboardRoute: { _ in json(dashboard("v1")) },
            ])
        let c = client(store, api: api, clock: clock)
        await c.start()
        await c.sendHeartbeat()

        #expect(store.snapshot.device == deviceX)
        #expect(await c.state.device == deviceX)
        // Still this pairing: the next step polls, it does not stop.
        _ = await c.tick()
        #expect(await c.isRunning)
        #expect(api.callsTo(dashboardRoute).map { $0.header("authorization") } == ["Bearer access-a"])
    }

    @Test func anAnswerToAPairNoLongerStoredRepairsNothing() async throws {
        let clock = ManualClock()
        let gate = Gate()
        let store = InMemoryCredentialStore(server: testServer, credentials: credentialsFor("a", clock: clock), device: deviceX)
        let api = FakeAPI(
            clock: clock,
            routes: [
                "POST /v1/device/heartbeat": { _ in HTTPResponse(status: 204) },
                meRoute: { _ in
                    await gate.wait()
                    return jsonObject(["device": ["id": deviceY.id, "name": "Hall", "dashboardId": fixtureDashboardID]], status: 200)
                },
            ])
        let c = client(store, api: api, clock: clock)
        await c.start()
        let beat = Task { await c.sendHeartbeat() }
        #expect(await eventually { api.callsTo(meRoute).count == 1 })
        // Another client rotated the pair meanwhile.
        #expect(store.replaceCredentials(
            ifCurrent: "refresh-a", of: PairingIdentity(server: testServer.baseURL, deviceId: deviceX.id),
            with: credentialsFor("b", clock: clock)))
        gate.open()
        _ = await beat.value

        #expect(store.snapshot.device == deviceX)
    }
}
