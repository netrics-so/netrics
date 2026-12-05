import Foundation

// The TV's side of the device API (ADR 0010, ADR 0011): pairing, credential
// storage and rotation, the dashboard poll with ETags, heartbeats and
// backoff. It follows the browser kiosk (apps/web/src/lib/kiosk-client.ts)
// rule for rule:
//
// - a new token pair is persisted before it is used;
// - one refresh at a time; concurrent callers share its outcome;
// - refresh 2 minutes before the access token expires, and once after a 401;
// - a 401 on refresh means revoked: clear the credentials and pair again;
// - the last dashboard stays on screen (and on disk) through outages;
// - failures back off 5 s, 10 s, 20 s, 40 s, then 60 s.
//
// Schema 2 (ADR 0015, section 7): the client asks for `?schema=2` only
// when the server's info lists it (checked before the first poll and every
// few hours), and sends a cached ETag only with the schema it belongs to.
// After a schema 2 payload it downloads the images it does not have yet,
// verified by their SHA-256, with the device token.
//
// The client is driven by `tick()`, which does the next step and returns
// how long to wait before the following one. `run()` loops over it with
// real sleeps; tests call `tick()` with a manual clock.
//
// Live (#789, ADR 0031): every dashboard request asks the server to wait
// for a change (`?wait=`, at most `refreshAfterSec`, so the offline rule
// keeps its meaning). A server that grants it says so in the `netrics-wait`
// header and answers as soon as the dashboard changes; the client then asks
// again at once. Without the header (an older server, or one whose change
// feed is down) it polls every `refreshAfterSec` as before. A held request
// that fails the way a proxy cuts an idle one (a timeout, a dropped
// connection, 502 or 504) is retried at once without the wait; when that
// works the client polls plainly for `liveCooldown`; when it fails too, the
// API is away and requests go plainly until one is answered. One dashboard
// request is under way at a time: pull to refresh ends a held one and the
// same step asks again without a wait, and so does the first step after
// a return to the foreground.
//
// Lifecycle (ADR 0021, section 3): `enterBackground()` stops the loop and
// the heartbeat, with nothing sent until `enterForeground()`. On return the
// last dashboard is still on screen (an app iOS ended in the background
// starts from the cache instead), and the loop runs at once: it refreshes
// the tokens when due, polls with `If-None-Match`, then sends a heartbeat
// with the fresh token. A request in flight when the app leaves is not
// cancelled, so a token rotation the server already made is still saved;
// so is one that completes after a stop, a new start or a new client
// (#998), when the stored pair is still the one it rotated. Rotations run
// on the store's registry: a later step or a client that replaced this one
// joins the rotation under way instead of presenting its token again.
//
// Pairing identity (#1025): the app reuses one store when it switches
// servers, so everything a client reads from it or writes to it is bound to
// the pairing it belongs to, the server's URL and the device
// (`PairingIdentity`). A client takes over another pair from the store only
// when it is the same pairing's (another client rotated it); when the store
// holds another server's or another pairing's credentials, or none, the
// client abandons: it sends no token anywhere and writes nothing.

public enum DevicePhase: Sendable, Equatable {
    /** Reading the stored credentials. */
    case starting
    /** Showing a code. */
    case pairing
    /** Showing the dashboard. */
    case paired
    /** The pinned certificate changed: nothing is sent until unpaired. */
    case blocked(String)
    /** Unpaired by the user; the app returns to the server choice. */
    case unpaired
}

public struct PairingDisplay: Sendable, Equatable {
    public var code: String
    public var pairingUrl: String
    public var approveUrl: String
    public var expiresAt: String
}

public struct DeviceState: Sendable, Equatable {
    public var phase: DevicePhase = .starting
    public var pairing: PairingDisplay?
    /** The last dashboard the API returned (schema 1 or 2); kept through outages. */
    public var payload: DashboardPayload?
    /** Hashes of the payload's images that are on disk and can be shown. */
    public var storedImages: Set<String> = []
    /** When the API last confirmed the dashboard (200 or 304). */
    public var updatedAt: Date?
    /**
     * When this run started polling (#835): a dashboard from the cache with
     * an old `updatedAt` is not "offline" before this run had its chance.
     */
    public var pollingSince: Date?
    /** The latest request failed; the screen shows the last known state. */
    public var offline = false
    public var lastError: String?
    /**
     * The server waits for changes and answers them at once (#789): the
     * header says "live updates" instead of counting down to the next poll.
     */
    public var live = false
    public var device: DeviceSummary?
    /** The server's version from its info (#737, shown in the settings); nil until read. */
    public var serverVersion: String?

    public init() {}

    /** The schema 1 payload, when the server answered schema 1. */
    public var dashboard: DeviceDashboard? {
        get {
            if case .v1(let payload) = payload { return payload }
            return nil
        }
        set { payload = newValue.map { .v1($0) } }
    }

    /** The schema 2 payload, when the server answered schema 2. */
    public var dashboardV2: DeviceDashboardV2? {
        if case .v2(let payload) = payload { return payload }
        return nil
    }
}

public struct HTTPStatusError: Error, Sendable, Equatable, LocalizedError {
    public let status: Int
    public var errorDescription: String? { "HTTP \(status)" }
}

public struct UnexpectedResponseError: Error, Sendable, Equatable, LocalizedError {
    public let what: String
    public var errorDescription: String? { "Unexpected \(what) response" }
}

enum RefreshOutcome: Sendable, Equatable {
    case ok, revoked, failed
    /** The store no longer holds this client's pairing (#1025): the client stopped. */
    case abandoned
}

public actor DeviceClient {
    /** Refresh the access token this long before it expires. */
    public static let refreshMargin: TimeInterval = 2 * 60
    public static let heartbeatInterval: Duration = .seconds(5 * 60)
    /** The first heartbeat, once the TV has settled after pairing or launch. */
    public static let firstHeartbeat: Duration = .seconds(10)
    /** The heartbeat's appVersion field accepts at most this many characters. */
    public static let maxAppVersionLength = 50
    public static let backoffMin: Duration = .seconds(5)
    public static let backoffMax: Duration = .seconds(60)
    static let defaultRefreshAfterSeconds = 60
    /** The longest wait the server grants (`DEVICE_DASHBOARD_MAX_WAIT_SECONDS`, #789). */
    public static let maxLiveWaitSeconds = 25
    /** The response header that confirms a wait (`DEVICE_DASHBOARD_WAIT_HEADER`). */
    static let liveWaitHeader = "netrics-wait"
    /**
     * Live: the shortest time from one dashboard request to the next, so a
     * server that answers a granted wait at once is asked at most this often.
     */
    public static let liveMinCycle: TimeInterval = 2
    /**
     * Live: after a held request was cut (a proxy that closes idle requests
     * sooner than the wait) and a plain one worked, how long the client
     * polls plainly before it asks for live updates again.
     */
    public static let liveCooldown: TimeInterval = 10 * 60
    /** How often the server's dashboard schemas are checked again (an upgraded server). */
    public static let schemaRecheckInterval: TimeInterval = 6 * 60 * 60
    static let maxErrorLength = 500

    /** 5 s, 10 s, 20 s, 40 s, then 60 s for every further failure. */
    public static func backoff(failures: Int) -> Duration {
        let exponent = max(failures - 1, 0)
        let seconds = min(5.0 * pow(2.0, Double(min(exponent, 10))), 60)
        return .seconds(seconds)
    }

    public let server: ServerConfig
    private let transport: any HTTPTransport
    private let store: any CredentialStore
    private let cache: any DashboardCache
    private let images: any ImageCache
    /** The image cache budget (`ImageCacheLimits.budget`; smaller in tests). */
    private let imageBudget: Int
    private let appVersion: String
    private let now: @Sendable () -> Date
    /** Measures the screen for the heartbeat (#276); nil sends none. */
    private let screen: (@Sendable () async -> DeviceScreenReport?)?
    /** Reported at pairing and in every heartbeat (#406). */
    private let platform: DevicePlatform

    public private(set) var state = DeviceState()
    public nonisolated let updates: AsyncStream<DeviceState>
    private let continuation: AsyncStream<DeviceState>.Continuation

    private var credentials: DeviceCredentials?
    private var etag: String?
    /** The schema the server answers, from its info; nil until known. */
    private var serverSchema: Int?
    private var schemaCheckedAt: Date?
    private var pairingSecret: PollPairingRequest?
    private var pollInterval: Duration = .seconds(5)
    private var failures = 0
    private var startedAt = Date()
    private var running = false
    // Bumped on every phase change and on stop: late responses of an earlier
    // phase are dropped instead of acting on the new one.
    private var epoch = 0
    /**
     * The pairing `credentials` belong to (#1025): the server's URL and the
     * device. Every store write and every rotation is bound to it.
     */
    private var pairing: PairingIdentity?
    /**
     * The store refused this client's pairing because it holds no server
     * (the Keychain could not save it, `DeviceSession.use`): the pairing
     * lives in memory until the app restarts, as it did before #1025.
     */
    private var memoryOnly = false
    /**
     * Whether the app could save this client's server (`DeviceSession.use`).
     * Only a client whose server is not saved may keep a pairing in memory
     * (`memoryOnly`); for any other client an empty store means the server
     * was forgotten (#1025).
     */
    private let serverSaved: Bool
    /**
     * The store's line (`StoredPairing.generation`) when this client read
     * its pair. A pairing stored without a device takes over another pair
     * only from the same line: a rotation, never a new pairing (#1025).
     */
    private var generation = 0
    /** False while the app is in the background: the loops wait and nothing is sent. */
    private var active = true
    /** Bumped on every change between foreground and background. */
    private var lifecycleGeneration = 0
    private var waiters: [UUID: Waiter] = [:]
    /** The poll loop's current wait, so `refreshNow()` ends only that one (not the heartbeat's). */
    private var pollWait: UUID?
    /** `refreshNow()` callers waiting for the next step of the poll loop to finish. */
    private var refreshWaiters: [CheckedContinuation<Void, Never>] = []
    /** Whether `run()`'s poll loop is going (tests drive `tick()` by hand without it). */
    private var polling = false
    /**
     * The heartbeat saw another dashboard assigned than the one on screen
     * (#739): polls ask without `If-None-Match` until one gets an answer.
     */
    private var pollUnconditionally = false
    /**
     * Bumped by every such request: an answer clears `pollUnconditionally`
     * only when none came in while it was under way, so a conditional poll
     * already in flight cannot take back a newer request with its 304.
     */
    private var unconditionalGeneration = 0
    /**
     * ...and the next step runs at once instead of after its wait: taken by
     * one step of the poll loop, so a failure after it (a refresh that
     * fails) waits its backoff as always.
     */
    private var pollWakeRequested = false
    /** Live: the next dashboard request goes without a wait (#789). */
    private var plainRetry = false
    /** Live: no wait is asked for before this time. */
    private var liveCooldownUntil: Date?
    /** Live: the API is away (a plain request failed too); no wait until it answers. */
    private var outage = false
    /** The held dashboard request under way, which `refreshNow()` may end. */
    private var heldRequest: Task<HTTPResponse, any Error>?
    /** `refreshNow()` ended the held request: the step asks again without a wait. */
    private var heldInterrupted = false
    /**
     * Whether the last dashboard request sent asked for a wait (#990): a
     * failure is read as a proxy cutting a held request only then, also
     * when a refresh replaced the held request with a plain one that fails.
     */
    private var lastDispatchWaited = false
    /** `refreshNow()` callers the poll loop's step under way answers. */
    private var stepWaiters: [CheckedContinuation<Void, Never>] = []
    /** The step under way answers a refresh or a return to the foreground: no wait. */
    private var stepNoWait = false
    /**
     * A return to the foreground not yet answered (#988): the next
     * dashboard request goes without a wait, even when the return came
     * during the step's token refresh or schema check.
     */
    private var foregroundPending = false
    private let sleep: @Sendable (Duration) async throws -> Void

    /** A wait of the run loop that a lifecycle change or a stop cuts short. */
    private enum Waiter {
        case pending
        case waiting(CheckedContinuation<Void, Never>)
        case done
    }

    public init(
        server: ServerConfig,
        transport: any HTTPTransport,
        store: any CredentialStore,
        cache: any DashboardCache,
        images: any ImageCache = InMemoryImageCache(),
        appVersion: String,
        now: @escaping @Sendable () -> Date = { Date() },
        screen: (@Sendable () async -> DeviceScreenReport?)? = nil,
        platform: DevicePlatform = .tvos,
        imageBudget: Int = ImageCacheLimits.budget,
        serverSaved: Bool = true,
        sleep: @escaping @Sendable (Duration) async throws -> Void = { try await Task.sleep(for: $0) }
    ) {
        self.imageBudget = imageBudget
        self.serverSaved = serverSaved
        self.server = server
        self.transport = transport
        self.store = store
        self.cache = cache
        self.images = images
        self.appVersion = appVersion
        self.now = now
        self.screen = screen
        self.platform = platform
        self.sleep = sleep
        (updates, continuation) = AsyncStream.makeStream(bufferingPolicy: .bufferingNewest(16))
    }

    deinit {
        continuation.finish()
    }

    // MARK: Lifecycle

    /** Reads the stored credentials and the cached dashboard. */
    public func start() {
        guard !running else { return }
        running = true
        epoch += 1
        startedAt = now()
        _ = load()
    }

    /**
     * Reads the stored pairing; false while the Keychain cannot tell yet
     * (#1025): the client stays `starting`, and `tick()` tries again.
     */
    private func load() -> Bool {
        memoryOnly = false
        let stored = store.loadPairing()
        guard stored.readable else {
            credentials = nil
            pairing = nil
            if state.phase != .starting { update { $0.phase = .starting } }
            return false
        }
        // Only this server's credentials (#1025): another server's are never sent.
        generation = stored.generation
        if stored.server?.baseURL == server.baseURL, let found = stored.credentials {
            credentials = found
            pairing = PairingIdentity(server: server.baseURL, deviceId: stored.device?.id)
        } else {
            credentials = nil
            pairing = nil
        }
        guard credentials != nil else {
            if !enterPairing() { abandon() }
            return true
        }
        var cached = cache.load()
        // Rows past their retention deadline leave the stored copy too (ADR
        // 0022, #948), and the next poll fetches the payload in full.
        if let entry = cached {
            let kept = entry.payload.droppingExpiredRows(at: now())
            if kept != entry.payload {
                cached = CachedDashboard(etag: nil, payload: kept, updatedAt: entry.updatedAt)
                cache.save(cached!)
            }
        }
        etag = cached?.etag
        failures = 0
        var next = state
        next.phase = .paired
        next.pairing = nil
        next.payload = cached?.payload
        next.storedImages = storedImages(cached?.payload)
        next.updatedAt = cached?.updatedAt
        next.pollingSince = startedAt
        next.offline = false
        next.lastError = nil
        next.device = stored.device
        publish(next)
        return true
    }

    public func stop() {
        running = false
        epoch += 1
        wakeWaiters()
        finishRefreshes()
    }

    /** Whether the app is in the foreground, as the app last reported. */
    public var isActive: Bool { active }

    /**
     * The scene went to the background: the loop and the heartbeat stop
     * until `enterForeground()`. No background refresh (ADR 0021).
     */
    public func enterBackground() {
        guard active else { return }
        active = false
        lifecycleGeneration += 1
        wakeWaiters()
        finishRefreshes()
    }

    /**
     * Pull to refresh (#413): the poll loop's next step runs now instead of
     * at the end of its wait (a dashboard poll with `If-None-Match` once
     * paired, the pairing poll before), and this returns when that step is
     * done. A step already under way is not counted: the answer is one
     * asked for after the call. Returns at once when the client is not
     * running or the app is in the background; the heartbeat keeps its
     * schedule.
     */
    public func refreshNow() async {
        guard running, active, polling else { return }
        await withCheckedContinuation { continuation in
            if let heldRequest {
                // A live server holds the poll under way until something
                // changes (#789): end it, and the same step asks again
                // without a wait and answers this refresh.
                stepWaiters.append(continuation)
                heldInterrupted = true
                heldRequest.cancel()
            } else {
                refreshWaiters.append(continuation)
                if let pollWait { wake(pollWait) }
            }
        }
    }

    private func finishRefreshes() {
        let waiting = refreshWaiters + stepWaiters
        refreshWaiters = []
        stepWaiters = []
        for continuation in waiting { continuation.resume() }
    }

    /**
     * The scene is active again: the dashboard on screen stays, and the run
     * loop refreshes the tokens when due, polls with `If-None-Match` and
     * sends a heartbeat at once. Nothing happens when already active.
     */
    public func enterForeground() {
        guard !active else { return }
        active = true
        lifecycleGeneration += 1
        // A held poll from before the background (#789) would hold the
        // return's poll and heartbeat: end it, and its step asks again
        // without a wait.
        foregroundPending = true
        if let heldRequest {
            heldInterrupted = true
            heldRequest.cancel()
        }
        wakeWaiters()
    }

    /**
     * Settings → Unpair: ends the device on the server (ADR 0021), then
     * forgets the server and the device on this TV. The local unpair always
     * happens: when the server is unreachable, or older and answers 404, the
     * device stays in the web list until someone revokes it there.
     */
    public func unpair() async {
        var blocked = false
        if case .blocked = state.phase { blocked = true }
        running = false
        epoch += 1
        wakeWaiters()
        // A blocked client sends nothing: the certificate changed.
        if !blocked, credentials != nil {
            await revokeOnServer()
        }
        epoch += 1
        credentials = nil
        etag = nil
        pairingSecret = nil
        store.clearAll()
        cache.clear()
        images.clear()
        var next = DeviceState()
        next.phase = .unpaired
        publish(next)
    }

    /**
     * `POST /v1/device/me/revoke` with the access token, refreshed first when
     * due and once after a 401. Best effort: 204 (revoked), 401 (revoked
     * already), 404 (an older server) and every failure end the same way.
     */
    private func revokeOnServer() async {
        do {
            if needsRefresh() {
                let outcome = try await refresh()
                if outcome == .revoked || outcome == .abandoned { return }
            }
            let response = try await sendRevoke()
            if response.status == 401, try await refresh() == .ok {
                _ = try await sendRevoke()
            }
        } catch {
            // Offline or a changed certificate: unpair locally only.
        }
    }

    private func sendRevoke() async throws -> HTTPResponse {
        let authorization = ["authorization": "Bearer \(credentials?.accessToken ?? "")"]
        return try await send("POST", "/v1/device/me/revoke", headers: authorization)
    }

    /**
     * Runs the client until the task is cancelled, it is unpaired or a
     * certificate change blocks it: the main loop and the heartbeat, both
     * paused while the app is in the background.
     */
    public func run() async {
        start()
        await withTaskGroup(of: Void.self) { group in
            group.addTask { await self.pollLoop() }
            group.addTask { await self.heartbeatLoop() }
        }
        stop()
    }

    var isRunning: Bool { running }

    /** `tick()` after `tick()`; on return to the foreground at once, then a heartbeat. */
    private func pollLoop() async {
        polling = true
        defer {
            polling = false
            finishRefreshes()
        }
        var generation = lifecycleGeneration
        var heartbeatDue = false
        // Ends when stopped too, also from the background (unpair).
        while !Task.isCancelled, running {
            if generation != lifecycleGeneration {
                generation = lifecycleGeneration
                heartbeatDue = true
            }
            guard active else {
                await pause(nil)
                continue
            }
            // Pull to refresh: these callers get the answer of this step.
            stepWaiters = refreshWaiters
            refreshWaiters = []
            // A refresh, or the return to the foreground (its heartbeat
            // follows the step), is answered at once: no wait.
            stepNoWait = !stepWaiters.isEmpty || heartbeatDue
            // This step answers a wake asked for before it.
            pollWakeRequested = false
            let next = await tick()
            let answered = stepWaiters
            stepWaiters = []
            stepNoWait = false
            for continuation in answered { continuation.resume() }
            guard let delay = next else {
                finishRefreshes()
                return
            }
            if heartbeatDue {
                // After the tick, so it carries a refreshed token.
                heartbeatDue = false
                await sendHeartbeat()
            }
            // Left and came back during the tick, or a refresh asked during
            // it, or the heartbeat saw another dashboard: go again at once.
            if generation == lifecycleGeneration, refreshWaiters.isEmpty, !pollWakeRequested {
                await pause(delay, poll: true)
            }
        }
    }

    /** Every 5 minutes in the foreground; the poll loop sends the one on return. */
    private func heartbeatLoop() async {
        var generation = lifecycleGeneration
        var wait = Self.firstHeartbeat
        while !Task.isCancelled, running {
            guard active else {
                await pause(nil)
                continue
            }
            if generation != lifecycleGeneration {
                generation = lifecycleGeneration
                wait = Self.heartbeatInterval
            }
            await pause(wait)
            guard generation == lifecycleGeneration, active else { continue }
            let sent = await sendHeartbeat()
            wait = sent ? Self.heartbeatInterval : Self.firstHeartbeat
        }
    }

    /**
     * Waits for `delay` (nil: until woken), or less: a change between
     * foreground and background, a stop and cancellation end it early.
     */
    private func pause(_ delay: Duration?, poll: Bool = false) async {
        let id = UUID()
        // Registered before the first suspension, so no change is missed.
        waiters[id] = .pending
        if poll { pollWait = id }
        defer { if poll, pollWait == id { pollWait = nil } }
        let sleep = self.sleep
        await withTaskGroup(of: Void.self) { group in
            if let delay {
                group.addTask { try? await sleep(delay) }
            }
            group.addTask { await self.waitForWake(id) }
            await group.next()
            group.cancelAll()
            wake(id)
        }
        waiters[id] = nil
    }

    private func waitForWake(_ id: UUID) async {
        await withTaskCancellationHandler {
            await withCheckedContinuation { continuation in
                if case .pending = waiters[id] {
                    waiters[id] = .waiting(continuation)
                } else {
                    continuation.resume()
                }
            }
        } onCancel: {
            Task { await self.wake(id) }
        }
    }

    private func wake(_ id: UUID) {
        switch waiters[id] {
        case .waiting(let continuation):
            waiters[id] = .done
            continuation.resume()
        case .pending:
            waiters[id] = .done
        case .done, nil:
            break
        }
    }

    private func wakeWaiters() {
        for id in waiters.keys {
            wake(id)
        }
    }

    /** Does the next step; returns the wait before the next one, nil to stop. */
    public func tick() async -> Duration? {
        if !running {
            return nil
        }
        switch state.phase {
        case .starting:
            // The Keychain could not be read yet: try again shortly.
            return load() ? .zero : Self.backoffMin
        case .pairing:
            if state.pairing == nil || pairingSecret == nil {
                return await startPairing()
            }
            return await pollPairing()
        case .paired:
            return await fetchDashboard()
        case .blocked, .unpaired:
            return nil
        }
    }

    // MARK: State

    private func publish(_ next: DeviceState) {
        state = next
        continuation.yield(next)
    }

    private func update(_ change: (inout DeviceState) -> Void) {
        var next = state
        change(&next)
        publish(next)
    }

    /** After a phase change during an await: go on with the new phase, or stop. */
    private func superseded() -> Duration? {
        running ? .zero : nil
    }

    private func describe(_ error: any Error) -> String {
        let text: String
        if let error = error as? LocalizedError, let description = error.errorDescription {
            text = description
        } else {
            text = String(describing: error)
        }
        return String(text.prefix(Self.maxErrorLength))
    }

    // MARK: HTTP

    private func send(
        _ method: String, _ path: String, body: (any Encodable)? = nil, headers: [String: String] = [:],
        timeout: TimeInterval? = nil
    ) async throws -> HTTPResponse {
        let url = server.endpoint(path)
        try server.policy.validate(url)
        var allHeaders = ["accept": "application/json"]
        var data: Data?
        if let body {
            allHeaders["content-type"] = "application/json"
            data = try JSONEncoder().encode(body)
        }
        allHeaders.merge(headers) { _, new in new }
        return try await transport.send(
            HTTPRequest(url: url, method: method, headers: allHeaders, body: data, timeout: timeout))
    }

    private func decode<Value: Decodable>(_ type: Value.Type, _ response: HTTPResponse, _ what: String) throws -> Value {
        do {
            return try JSONDecoder().decode(type, from: response.body)
        } catch {
            throw UnexpectedResponseError(what: what)
        }
    }

    /**
     * Whether a step that began at `at` still speaks for this client: not
     * stopped or restarted since, and its task not cancelled (the app ends
     * a client it replaced by cancelling its run, #1025).
     */
    private func isCurrent(_ at: Int) -> Bool {
        at == epoch && !Task.isCancelled
    }

    /**
     * The store no longer holds this client's pairing (#1025): the server
     * was forgotten or switched, or another pairing replaced it. The client
     * stops, and forgets its tokens so nothing sends them again.
     */
    @discardableResult
    private func abandon() -> RefreshOutcome {
        epoch += 1
        running = false
        credentials = nil
        pairing = nil
        pairingSecret = nil
        wakeWaiters()
        finishRefreshes()
        return .abandoned
    }

    private func block() -> Duration? {
        epoch += 1
        running = false
        wakeWaiters()
        update {
            // English here; the app shows it in its language (KitStrings.translate).
            $0.phase = .blocked(KitStrings.text(.certificateChangedBlocked))
            $0.offline = true
            $0.lastError = describe(TransportError.certificateChanged)
        }
        return nil
    }

    // MARK: Pairing

    /**
     * Clears this pairing's credentials (only if the store still holds
     * them, #1025) and shows a code. False when the store holds another
     * pairing by now: then nothing is cleared, and the caller abandons.
     */
    private func enterPairing() -> Bool {
        if !memoryOnly {
            let mine = pairing ?? PairingIdentity(server: server.baseURL, deviceId: nil)
            guard store.clearCredentials(ifCurrent: credentials?.refreshToken, of: mine) else { return false }
        }
        epoch += 1
        credentials = nil
        pairing = nil
        memoryOnly = false
        etag = nil
        pairingSecret = nil
        cache.clear()
        images.clear()
        failures = 0
        update {
            $0.phase = .pairing
            $0.pairing = nil
            $0.payload = nil
            $0.storedImages = []
            $0.updatedAt = nil
            $0.offline = false
            $0.device = nil
        }
        return true
    }

    /**
     * Revoked: pair again. When the clear misses because the store holds a
     * newer pair of this same pairing (another client rotated it while this
     * request was out), go on with that pair instead; stop only when the
     * pairing itself changed (#1025).
     */
    private func pairAgain() async -> Duration? {
        if enterPairing() { return await startPairing() }
        switch followStore() {
        case .adopted:
            failures = 0
            return .zero
        case .same:
            // The store could not tell (a refused read): ask again shortly.
            return Self.backoffMin
        case .cleared:
            guard enterPairing() else { break }
            return await startPairing()
        case .other:
            break
        }
        abandon()
        return nil
    }

    private func startPairing() async -> Duration? {
        let at = epoch
        do {
            let response = try await send(
                "POST", "/v1/device/pairings", body: CreatePairingRequest(platform: platform))
            guard response.isSuccess else { throw HTTPStatusError(status: response.status) }
            let pairing = try decode(CreatePairingResponse.self, response, "pairing")
            guard isCurrent(at) else { return superseded() }
            failures = 0
            pairingSecret = PollPairingRequest(pairingId: pairing.pairingId, pollSecret: pairing.pollSecret)
            pollInterval = .seconds(max(pairing.pollIntervalSeconds, 1))
            update {
                $0.pairing = PairingDisplay(
                    code: pairing.code, pairingUrl: pairing.pairingUrl,
                    approveUrl: pairing.approveUrl, expiresAt: pairing.expiresAt)
                $0.offline = false
                $0.lastError = nil
            }
            return pollInterval
        } catch TransportError.certificateChanged {
            return block()
        } catch {
            guard at == epoch else { return superseded() }
            failures += 1
            update {
                $0.offline = true
                $0.lastError = describe(error)
            }
            return Self.backoff(failures: failures)
        }
    }

    private func pollPairing() async -> Duration? {
        let at = epoch
        guard let secret = pairingSecret, let pairing = state.pairing else {
            return await startPairing()
        }
        if let expiresAt = ISODate.parse(pairing.expiresAt), now() >= expiresAt {
            // Expired unclaimed: show a fresh code.
            update { $0.pairing = nil }
            return await startPairing()
        }
        do {
            let response = try await send("POST", "/v1/device/pairings/poll", body: secret)
            guard isCurrent(at) else { return superseded() }
            if response.status == 404 || response.status == 410 {
                update { $0.pairing = nil }
                return await startPairing()
            }
            guard response.isSuccess else { throw HTTPStatusError(status: response.status) }
            let result = try decode(PollPairingResponse.self, response, "pairing poll")
            failures = 0
            switch result {
            case .approved(let device, let credentials):
                guard enterPaired(credentials, device: device) else {
                    abandon()
                    return nil
                }
                return await fetchDashboard()
            case .pending:
                update {
                    $0.offline = false
                    $0.lastError = nil
                }
                return pollInterval
            }
        } catch TransportError.certificateChanged {
            return block()
        } catch {
            guard at == epoch else { return superseded() }
            failures += 1
            update {
                $0.offline = true
                $0.lastError = describe(error)
            }
            return max(Self.backoff(failures: failures), pollInterval)
        }
    }

    // MARK: Paired: credentials, dashboard, heartbeat

    /**
     * Stores a new pairing before its first use, only on this client's
     * server and over no other credentials (#1025). False when the store
     * belongs to another server or pairing by now: nothing is stored.
     */
    private func enterPaired(_ next: DeviceCredentials, device: DeviceSummary) -> Bool {
        if !store.storePairing(next, device: device, on: server.baseURL) {
            // The Keychain could not keep the server (`DeviceSession.use`
            // said so): go on in memory, as before. Anything else is another
            // pairing, or the server was forgotten.
            let stored = store.loadPairing()
            guard !serverSaved, !Task.isCancelled, stored.readable, stored.server == nil, stored.credentials == nil
            else { return false }
            memoryOnly = true
        }
        epoch += 1
        credentials = next
        pairing = PairingIdentity(server: server.baseURL, deviceId: device.id)
        cache.clear()
        images.clear()
        etag = nil
        pairingSecret = nil
        failures = 0
        update {
            $0.phase = .paired
            $0.pairing = nil
            $0.payload = nil
            $0.storedImages = []
            $0.updatedAt = nil
            $0.offline = false
            $0.lastError = nil
            $0.device = device
        }
        return true
    }

    /** What the store holds for this client's pairing (#1025). */
    private enum StoreCheck {
        /** The pair this client uses. */
        case same
        /** Another pair of this pairing (another client rotated it): now this client's. */
        case adopted
        /** This server, no credentials: the pairing was revoked by another client. */
        case cleared
        /** Another server, another pairing, or none at all. */
        case other
    }

    /**
     * Follows the store (#998, #1025): takes over another pair of the same
     * pairing, never one of another server or pairing. A write the Keychain
     * refused is pending in the store, so the store gives this client's own
     * newest pair, not the retired one it still holds.
     */
    private func followStore() -> StoreCheck {
        guard !memoryOnly, let current = credentials, var mine = pairing else { return .same }
        let stored = store.loadPairing()
        // Not known yet (a Keychain that was never read): nothing changes.
        guard stored.readable else { return .same }
        guard stored.server?.baseURL == mine.server else { return .other }
        guard let line = stored.credentials else { return .cleared }
        guard stored.holds(mine) else { return .other }
        if mine.deviceId == nil {
            // Stored without a device: only its own pair, or one that
            // continues its line (a rotation), is this pairing's. A device
            // paired meanwhile on the same server is not.
            guard line.refreshToken == current.refreshToken || stored.generation == generation else { return .other }
            generation = stored.generation
            if let id = stored.device?.id {
                mine.deviceId = id
                pairing = mine
            }
        }
        guard line.refreshToken != current.refreshToken else { return .same }
        credentials = line
        return .adopted
    }

    /**
     * Acts on the store after a rotation; `same` is the outcome when the
     * store holds this client's pair. A pair taken over that is due too is
     * rotated in the same step, once: a store that keeps handing out due
     * pairs waits for the next step.
     */
    private func settle(_ at: Int, same: RefreshOutcome, depth: Int) async throws -> RefreshOutcome {
        switch followStore() {
        case .same:
            return same
        case .adopted:
            guard needsRefresh() else { return .ok }
            return depth < 1 ? try await refresh(depth: depth + 1) : .failed
        case .cleared:
            return isCurrent(at) ? .revoked : .failed
        case .other:
            return abandon()
        }
    }

    /**
     * One rotation per pair; every caller with that pair shares its outcome
     * (#998). The rotation runs on the store's registry, not in this
     * client's epoch: a stop, a start, a return to the foreground or a new
     * client over the same store joins it instead of presenting the same
     * refresh token again, and a rotation that completes after any of them
     * is still stored if the store holds the pair it rotated.
     */
    func refresh(depth: Int = 0) async throws -> RefreshOutcome {
        let at = epoch
        // Another client of this store may have rotated the pair already:
        // use its tokens rather than presenting a retired refresh token.
        // Only this pairing's (#1025): never another server's.
        switch followStore() {
        case .same:
            break
        case .adopted:
            if !needsRefresh() { return .ok }
        case .cleared:
            return isCurrent(at) ? .revoked : .failed
        case .other:
            return abandon()
        }
        // The pair to rotate, taken now: the rotation never reads `credentials`.
        guard let current = credentials else {
            return .revoked
        }
        let mine = pairing ?? PairingIdentity(server: server.baseURL, deviceId: nil)
        let bound = !memoryOnly
        let key = RotationKey(server: mine.server, refreshToken: current.refreshToken)
        let task = store.rotations.rotation(of: key) { finish in
            Task { [store] in
                defer { finish() }
                return try await self.rotate(current, of: mine, bound: bound, store: store)
            }
        }
        let result = try await task.value
        // Abandoned or paired again meanwhile: nothing to follow.
        guard let held = credentials else { return .failed }
        guard held.refreshToken == current.refreshToken else {
            // Another step of this client moved on already (it shared this rotation).
            if case .rotated(let next) = result, held.refreshToken == next.refreshToken { return .ok }
            return .failed
        }
        switch result {
        case .revoked:
            // Revocation acts on the loops (pair again): only for this
            // epoch. A sibling refused while its line lives on in the store
            // (ADR 0011) is not the device: go on with that line.
            guard isCurrent(at) else { return .failed }
            return try await settle(at, same: .revoked, depth: depth)
        case .rotated(let next):
            // The server retired the presented token: memory follows the
            // rotation, then the store (compare-and-set, the same pairing).
            credentials = next
            return try await settle(at, same: .ok, depth: depth)
        case .superseded:
            // The store moved on before the token was presented.
            return try await settle(at, same: .failed, depth: depth)
        }
    }

    /**
     * `POST /v1/device/token` with `current`, to the server that issued it,
     * unless the store no longer holds that pair of that pairing; then the
     * new pair into the store, before anyone uses it, but only over
     * `current` of the same pairing (`replaceCredentials`): an unpair, a
     * forgotten or switched server or a new pairing meanwhile is never
     * undone (#998, #1025). A Keychain that refuses the write leaves it
     * pending in the store, which retries it.
     */
    private func rotate(
        _ current: DeviceCredentials, of pairing: PairingIdentity, bound: Bool, store: any CredentialStore
    ) async throws -> RotationResult {
        // A token only ever goes to the server of its pairing.
        guard pairing.server == server.baseURL else { return .superseded }
        if bound {
            // Read again once registered: a client this one replaced may have
            // stored its rotation of `current` (and left the registry)
            // between this client's read and now, or the store may belong
            // to another server by now. Never present a token it retired.
            let stored = store.loadPairing()
            guard stored.readable, stored.holds(pairing), stored.credentials?.refreshToken == current.refreshToken else {
                return .superseded
            }
        }
        let response = try await send(
            "POST", "/v1/device/token", body: RefreshDeviceTokenRequest(refreshToken: current.refreshToken))
        if response.status == 401 {
            return .revoked
        }
        guard response.isSuccess else { throw HTTPStatusError(status: response.status) }
        let body = try decode(RefreshDeviceTokenResponse.self, response, "token")
        if bound {
            _ = store.replaceCredentials(ifCurrent: current.refreshToken, of: pairing, with: body.credentials)
        }
        return .rotated(next: body.credentials)
    }

    private func needsRefresh() -> Bool {
        guard let credentials else { return false }
        guard let expiry = ISODate.parse(credentials.accessTokenExpiresAt) else { return true }
        return expiry.timeIntervalSince(now()) <= Self.refreshMargin
    }

    private func fetchDashboard() async -> Duration? {
        let at = epoch
        /** This request asked for a wait, so a live server may hold it (#789). */
        var held = false
        // The pair the store holds for this pairing, before anything is sent
        // (#1025): another client's rotation, or none any more.
        switch followStore() {
        case .same, .adopted:
            break
        case .cleared:
            return isCurrent(at) ? await pairAgain() : superseded()
        case .other:
            abandon()
            return nil
        }
        do {
            if needsRefresh() {
                let outcome = try await refresh()
                guard isCurrent(at) else { return superseded() }
                if outcome == .revoked {
                    return await pairAgain()
                }
            }
            if needsSchemaCheck() {
                try await checkServerSchema()
                guard isCurrent(at) else { return superseded() }
            }
            let schema = requestSchema()
            let started = now()
            let conditional = !pollUnconditionally
            let asked = unconditionalGeneration
            let cooling = liveCooldownUntil.map { started < $0 } ?? false
            // This step's own: set by the loop for a refresh or a return,
            // and by what came in since (never left over for later steps).
            // Consumed first, always: a pending return must not survive
            // into the next step because this one skips its wait anyway.
            let pendingNoWait = consumeNoWaitEvents()
            var noWait = stepNoWait || pendingNoWait
            let wait = noWait || plainRetry || outage || cooling ? 0 : liveWaitSeconds()
            // Whether a server may hold it: it asks for a wait, even before
            // any answer granted one (a cached ETag after a restart).
            held = wait > 0
            let sent = try await sendDashboard(schema: schema, conditional: conditional, wait: wait)
            var response = sent.response
            // Answered without the wait it asked for (a refresh ended it).
            if sent.interrupted { held = false }
            // Answered at once for a refresh or a return: says nothing
            // about live updates; the next held request does.
            var keepLive = sent.interrupted || (wait == 0 && noWait)
            guard isCurrent(at) else { return superseded() }
            if response.status == 401 {
                // Expired early or rotated elsewhere: one refresh, one retry.
                let outcome = try await refresh()
                guard isCurrent(at) else { return superseded() }
                if outcome == .revoked {
                    return await pairAgain()
                }
                // Through the same dispatch and the same decision, so a
                // refresh or a return during the token exchange is answered
                // without a wait too (#988, #990).
                let retryNoWait = consumeNoWaitEvents()
                noWait = noWait || retryNoWait
                let retryWait = sent.interrupted || noWait ? 0 : wait
                if retryWait == 0 && noWait { keepLive = true }
                // Whether a server may hold the retry: its own wait decides
                // (a plain retry that fails is no proxy cut, #990).
                held = retryWait > 0
                let retried = try await sendDashboard(
                    schema: schema, conditional: conditional, wait: retryWait)
                response = retried.response
                if retried.interrupted {
                    held = false
                    keepLive = true
                }
                guard isCurrent(at) else { return superseded() }
                if response.status == 401 {
                    // A fresh token refused: the device was revoked.
                    return await pairAgain()
                }
            }
            let confirmedAt = now()
            if response.isSuccess || response.status == 304 {
                if plainRetry {
                    // The plain request worked where the held one was cut:
                    // poll plainly for a while.
                    liveCooldownUntil = confirmedAt.addingTimeInterval(Self.liveCooldown)
                }
                plainRetry = false
                outage = false
            }
            let live = keepLive ? state.live : response.header(Self.liveWaitHeader) != nil
            // Granted a wait: ask again at once (it answers the next change).
            func next(_ payload: DashboardPayload) -> Duration {
                guard live else { return refreshAfter(payload) }
                let left = Self.liveMinCycle - confirmedAt.timeIntervalSince(started)
                return .milliseconds(Int((Swift.max(left, 0) * 1000).rounded(.up)))
            }
            if response.isSuccess || response.status == 304, unconditionalGeneration == asked {
                // Answered, and no new mismatch came in meanwhile: back to conditional polls.
                pollUnconditionally = false
            }
            if response.status == 304, let payload = state.payload, payload.schema == schema {
                failures = 0
                update {
                    $0.updatedAt = confirmedAt
                    $0.offline = false
                    $0.lastError = nil
                    $0.live = live
                }
                cache.save(CachedDashboard(etag: etag, payload: payload, updatedAt: confirmedAt))
                await syncImages(payload, epoch: at)
                return next(payload)
            }
            guard response.isSuccess else { throw HTTPStatusError(status: response.status) }
            // An older server ignores ?schema=2 and answers schema 1: read
            // whichever schema the body is.
            let payload = try decode(DashboardPayload.self, response, "dashboard")
            failures = 0
            etag = response.header("etag") ?? "\"\(payload.version)\""
            if payload.schema != schema {
                // The server answers another schema than it listed: follow it.
                serverSchema = payload.schema
            }
            cache.save(CachedDashboard(etag: etag, payload: payload, updatedAt: confirmedAt))
            let stored = storedImages(payload)
            update {
                $0.payload = payload
                $0.storedImages = stored
                $0.updatedAt = confirmedAt
                $0.offline = false
                $0.lastError = nil
                $0.live = live
            }
            await syncImages(payload, epoch: at)
            return next(payload)
        } catch TransportError.certificateChanged {
            return block()
        } catch {
            guard at == epoch else { return superseded() }
            if held, lastDispatchWaited, Self.cutByProxy(error) {
                // Perhaps a proxy that cuts idle requests: ask again at
                // once, without the wait, before calling the screen offline.
                plainRetry = true
                return .zero
            }
            // Not a proxy then: the API is away. Ask plainly until it answers.
            outage = true
            plainRetry = false
            failures += 1
            update {
                $0.offline = true
                $0.lastError = describe(error)
                $0.live = false
            }
            return Self.backoff(failures: failures)
        }
    }

    /**
     * Whether a held dashboard request failed the way a proxy cuts an idle
     * one (#789): a timeout, a dropped connection, or 502/504.
     */
    static func cutByProxy(_ error: any Error) -> Bool {
        switch error {
        case TransportError.timedOut, TransportError.unreachable:
            return true
        case let status as HTTPStatusError:
            return status.status == 502 || status.status == 504
        default:
            return false
        }
    }

    /**
     * How long the server may hold a dashboard request (#789): at most its
     * cap, and at most one refresh, so a held request never looks like a
     * stalled poll (`PollHealth`).
     */
    func liveWaitSeconds() -> Int {
        let refresh = state.payload.map { $0.refreshAfterSec > 0 ? $0.refreshAfterSec : Self.defaultRefreshAfterSeconds }
        return Swift.max(0, Swift.min(Self.maxLiveWaitSeconds, refresh ?? Self.defaultRefreshAfterSeconds))
    }

    /**
     * Whether the dashboard request about to be sent goes without a wait
     * (#988, #990): it takes over the refreshes asked for since the step
     * began (it answers them) and a return to the foreground. Called right
     * before each dispatch, the first and the retry after a 401.
     */
    private func consumeNoWaitEvents() -> Bool {
        var noWait = false
        if !refreshWaiters.isEmpty {
            stepWaiters += refreshWaiters
            refreshWaiters = []
            noWait = true
        }
        if foregroundPending {
            foregroundPending = false
            noWait = true
        }
        return noWait
    }

    /**
     * The dashboard request. One with a wait runs as `heldRequest`, which
     * `refreshNow()` may end; the request is then sent again at once
     * without the wait, so one dashboard request is under way at a time.
     */
    private func sendDashboard(schema: Int, conditional: Bool, wait: Int) async throws
        -> (response: HTTPResponse, interrupted: Bool)
    {
        guard wait > 0 else {
            lastDispatchWaited = false
            return (try await getDashboard(schema: schema, conditional: conditional, wait: 0), false)
        }
        lastDispatchWaited = true
        heldInterrupted = false
        let task = Task { try await self.getDashboard(schema: schema, conditional: conditional, wait: wait) }
        heldRequest = task
        defer { heldRequest = nil }
        do {
            // Cancelling the caller (the run loop's task) ends it too (#988).
            return (
                try await withTaskCancellationHandler {
                    try await task.value
                } onCancel: {
                    task.cancel()
                }, false
            )
        } catch {
            // Ended by a refresh or a return: ask again without the wait;
            // never while shutting down.
            guard heldInterrupted, running, !Task.isCancelled else { throw error }
            heldInterrupted = false
            lastDispatchWaited = false
            return (try await getDashboard(schema: schema, conditional: conditional, wait: 0), true)
        }
    }

    private func getDashboard(schema: Int, conditional: Bool = true, wait: Int) async throws -> HTTPResponse {
        var headers = ["authorization": "Bearer \(credentials?.accessToken ?? "")"]
        // An ETag names one schema's answer: never offer it for the other.
        if conditional, let etag, let payload = state.payload, payload.schema == schema {
            headers["if-none-match"] = etag
        }
        // `features`: what this build draws beyond its schema (#784); older
        // servers ignore it, and builds without it get those widgets simplified.
        // `wait`: live updates (#789); older servers ignore it and answer at once.
        var query = schema == 1 ? [] : ["schema=\(schema)", "features=\(Self.dashboardFeatures)"]
        if wait > 0 { query.append("wait=\(wait)") }
        let path = "/v1/device/dashboard" + (query.isEmpty ? "" : "?" + query.joined(separator: "&"))
        return try await send(
            "GET", path, headers: headers,
            timeout: URLSessionTransport.requestTimeout + TimeInterval(wait))
    }

    /**
     * Payload features this build draws: a measure value view's total with
     * its split (#784), the latest-items widget (#811), the state widget
     * (#875) and the rows widget (#948). A server without one of them sends
     * its "Update netrics TV" text widget in its place.
     */
    static let dashboardFeatures = "measure_split,items,state,rows"

    private func refreshAfter(_ payload: DashboardPayload) -> Duration {
        .seconds(payload.refreshAfterSec > 0 ? payload.refreshAfterSec : Self.defaultRefreshAfterSeconds)
    }

    // MARK: Schema negotiation

    private func needsSchemaCheck() -> Bool {
        guard let checkedAt = schemaCheckedAt, serverSchema != nil else { return true }
        return now().timeIntervalSince(checkedAt) >= Self.schemaRecheckInterval
    }

    /**
     * Reads `dashboardSchemas` from the server's info. A failed check is
     * not an outage: the poll goes on with what is known and checks again
     * on the next one. Only a changed certificate stops the client.
     */
    private func checkServerSchema() async throws {
        let response: HTTPResponse
        do {
            response = try await send("GET", "/v1/server")
        } catch TransportError.certificateChanged {
            throw TransportError.certificateChanged
        } catch {
            return
        }
        guard response.isSuccess, let info = try? JSONDecoder().decode(ServerInfo.self, from: response.body)
        else { return }
        serverSchema = info.preferredDashboardSchema
        schemaCheckedAt = now()
        if state.serverVersion != info.version {
            update { $0.serverVersion = info.version }
        }
    }

    /** The schema to ask for: the server's, else the cached payload's, else 1. */
    func requestSchema() -> Int {
        serverSchema ?? state.payload?.schema ?? 1
    }

    // MARK: Images

    private func storedImages(_ payload: DashboardPayload?) -> Set<String> {
        guard case .v2(let v2) = payload else { return [] }
        return Set(v2.images.map(\.sha256).filter { images.contains($0) })
    }

    /**
     * Downloads the payload's images that are not stored yet, then marks
     * them used and evicts unkept ones beyond the budget. Latest-items
     * images beyond what the budget leaves are not downloaded
     * (`ImageBudget`). A failed image is retried with the next poll; it
     * never fails the dashboard.
     */
    private func syncImages(_ payload: DashboardPayload, epoch at: Int) async {
        guard case .v2(let v2) = payload else { return }
        let kept = ImageBudget.kept(v2, budget: imageBudget)
        for image in v2.images where kept.contains(image.sha256) && !images.contains(image.sha256) {
            guard at == epoch, let data = await fetchImage(image) else { continue }
            images.store(data, sha256: image.sha256)
            guard at == epoch else { return }
            update { $0.storedImages.insert(image.sha256) }
        }
        guard at == epoch else { return }
        images.touch(kept, at: now())
        images.evict(keeping: kept, budget: imageBudget)
        // An item image evicted over budget shows its placeholder.
        let stored = storedImages(payload)
        if stored != state.storedImages { update { $0.storedImages = stored } }
    }

    /** The image's URL on this server; nil for anything but a device image path. */
    func imageURL(_ image: DeviceImage) -> URL? {
        // Relative to the server, and only below the device image route:
        // the bearer token must never go to another host or path.
        guard image.url.hasPrefix("/v1/device/images/"), !image.url.contains(".."),
            !image.url.contains("//"), !image.url.contains("@"), !image.url.contains("\\")
        else { return nil }
        let url = server.endpoint(image.url)
        guard url.host() == server.baseURL.host(), url.scheme == server.baseURL.scheme else { return nil }
        return url
    }

    private func fetchImage(_ image: DeviceImage) async -> Data? {
        guard let url = imageURL(image), let token = credentials?.accessToken else { return nil }
        do {
            try server.policy.validate(url)
            let response = try await transport.send(
                HTTPRequest(url: url, headers: ["authorization": "Bearer \(token)", "accept": "image/*"]))
            guard response.isSuccess, response.body.count <= ImageCacheLimits.maxImageBytes else { return nil }
            // Stored only when the bytes are the ones the payload names.
            guard ImageHash.sha256(response.body) == image.sha256 else { return nil }
            return response.body
        } catch {
            return nil
        }
    }

    /**
     * What the device reports as its app version: the platform and the
     * version, "tvos <version>" (#125), "ios <version>" or "ipados
     * <version>", the counterparts of the browser kiosk's "web <version>",
     * so the device list can tell them apart. The platform alone when the
     * bundle carries no version.
     */
    public static func reportedAppVersion(_ version: String, platform: DevicePlatform = .tvos) -> String {
        let trimmed = version.trimmingCharacters(in: .whitespacesAndNewlines)
        let reported = trimmed.isEmpty ? platform.rawValue : "\(platform.rawValue) \(trimmed)"
        return String(reported.prefix(maxAppVersionLength))
    }

    /**
     * Reports version, uptime, the last error and, when the app measures
     * it, the screen (best effort; the dashboard loop reports outages), and
     * picks up a renamed device. Returns whether the TV was paired.
     */
    @discardableResult
    public func sendHeartbeat() async -> Bool {
        guard running, state.phase == .paired, let credentials else { return false }
        let at = epoch
        let uptime = max(Int(now().timeIntervalSince(startedAt)), 0)
        let measured = await screen?()
        let body = DeviceHeartbeatRequest(
            appVersion: Self.reportedAppVersion(appVersion, platform: platform),
            uptimeSeconds: uptime,
            lastError: state.lastError,
            screen: measured,
            platform: platform
        )
        let authorization = ["authorization": "Bearer \(credentials.accessToken)"]
        _ = try? await send("POST", "/v1/device/heartbeat", body: body, headers: authorization)
        if let response = try? await send("GET", "/v1/device/me", headers: authorization),
            response.isSuccess,
            let me = try? JSONDecoder().decode(DeviceSelfResponse.self, from: response.body),
            isCurrent(at)
        {
            let device = DeviceSummary(id: me.device.id, name: me.device.name)
            if device != state.device, keepDevice(device, answering: credentials) {
                update { $0.device = device }
            }
            if me.device.reportsDashboard, let payload = state.payload,
                payload.dashboardId != me.device.dashboardId
            {
                pollNow()
            }
        }
        return true
    }

    /**
     * Stores the device's info from the server, only while the store still
     * holds this pairing (#1025): never after "Forget server", a switch of
     * server or a new pairing. A Keychain failure still shows it.
     */
    private func keepDevice(_ device: DeviceSummary, answering answered: DeviceCredentials) -> Bool {
        guard !memoryOnly else { return true }
        guard var mine = pairing else { return false }
        do {
            guard try store.saveDevice(device, of: mine, answering: answered) else { return false }
        } catch {
            return true
        }
        // The answer to this pairing's own pair names its device: also a
        // summary another device left is repaired.
        if mine.deviceId != device.id {
            mine.deviceId = device.id
            pairing = mine
        }
        return true
    }

    /**
     * Another dashboard is assigned than the one on screen (#739): whatever
     * answered the last polls (a 304 for the old ETag, or no poll at all),
     * the next one runs now and asks without `If-None-Match`.
     */
    private func pollNow() {
        pollUnconditionally = true
        unconditionalGeneration += 1
        pollWakeRequested = true
        if let pollWait { wake(pollWait) }
    }
}
