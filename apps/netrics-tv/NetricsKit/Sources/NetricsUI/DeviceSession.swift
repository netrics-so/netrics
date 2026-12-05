import Foundation
import NetricsKit
import Observation

/**
 * The app's state on every platform (ADR 0010, ADR 0021): which server this
 * device uses (Keychain), and the device client that pairs and polls it. A
 * new device starts pairing with netrics cloud at once; until it is paired it
 * can switch to its own server and back. Once paired, the server changes only
 * by unpairing.
 *
 * The tvOS and the iPhone and iPad apps share it and differ only in their
 * screens and in the platform they report (#406).
 */
@MainActor
@Observable
public final class DeviceSession {
    public enum Route: Equatable, Sendable {
        case launching
        /** No server yet: checking netrics cloud, retrying until it answers. */
        case connectingCloud
        /** The user's own server: address and transport setting. */
        case ownServer
        case running
    }

    public private(set) var route: Route = .launching
    public private(set) var server: ServerConfig?
    public private(set) var device = DeviceState()
    /** Shown on the server screen when the Keychain refuses to save. */
    public var storageError: String?
    /** Why netrics cloud did not answer the last check, while retrying. */
    public private(set) var cloudError: ServerCheckError?
    /** Seconds between checks of netrics cloud while it does not answer. */
    public static let cloudRetryInterval: Duration = .seconds(10)
    /** The screen in points and its scale, as the root view measures it (unrotated). */
    public private(set) var screen = StudioCanvas(width: 0, height: 0)
    public private(set) var screenScale = 1.0
    /**
     * "Try a demo" (#416): the bundled dashboard, shown instead of the route
     * while set. The route, the server and the pairing state stay as they
     * were; the pairing pauses meanwhile, so nothing is sent and nothing is
     * stored.
     */
    public private(set) var demo: DeviceState?

    /** What the device reports when it pairs and in its heartbeat (#406). */
    public let platform: DevicePlatform
    /** The Keychain store; a session-only one when this build cannot use the Keychain. */
    private var store: any CredentialStore
    private let checker: ServerChecker
    private let cache: any DashboardCache
    /** Schema 2 images by SHA-256, next to the cached payload. */
    public let images: FileImageCache

    private var client: DeviceClient?
    private var runTask: Task<Void, Never>?
    private var updatesTask: Task<Void, Never>?
    private var cloudTask: Task<Void, Never>?
    /** False while the scene is in the background (#415); a client started then starts paused. */
    public private(set) var inForeground = true
    /** The last lifecycle call to the client, so they reach it in order. */
    private var lifecycleTask: Task<Void, Never>?
    /** Reads the Keychain again while it cannot tell which server this device uses (#1025). */
    private var storeTask: Task<Void, Never>?
    /** How long to wait before reading a Keychain that refused again. */
    private let storeRetryInterval: Duration
    /**
     * Whether the current server is saved in the Keychain. When `use` could
     * not save it, the client may keep its pairing in memory (#1025).
     */
    private var serverSaved = true

    /**
     * `appGroup`: the App Group that holds the caches (Info.plist's
     * `NetricsAppGroup`); a cache from before #410 moves there once.
     */
    public init(
        platform: DevicePlatform,
        appGroup: String?,
        store: any CredentialStore = KeychainCredentialStore(),
        checker: ServerChecker = .live,
        storeRetryInterval: Duration = .seconds(2)
    ) {
        self.platform = platform
        self.store = store
        self.checker = checker
        self.storeRetryInterval = storeRetryInterval
        let folder = CacheLocation.resolve(appGroup: appGroup)
        cache = FileDashboardCache.inFolder(folder)
        images = FileImageCache.inFolder(folder)
    }

    public static var appVersion: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
    }

    /** The build number (CFBundleVersion), which every upload to the App Store raises. */
    public static var appBuild: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0"
    }

    /** "0.3.1 (42)": the Apple TV settings and menu (#737), and what the menu hint is kept by. */
    public static var appVersionAndBuild: String {
        MenuHint.versionKey(version: appVersion, build: appBuild)
    }

    /** An Apple TV, for the texts that name the device ("This TV"). */
    public var isTV: Bool { platform == .tvos }

    public func launch() {
        guard route == .launching else { return }
        #if DEBUG
            if let path = DebugLaunch.payload {
                showFixture(path)
                return
            }
        #endif
        let stored = store.loadPairing()
        if stored.unavailable {
            keepNothing()
            return
        }
        guard stored.readable else {
            waitForStore()
            return
        }
        launch(with: stored)
    }

    /**
     * This build cannot use the Keychain at all (an unsigned build, see the
     * README; `KeychainItems.classify`): waiting would never end. This
     * launch keeps its server and pairing in memory, and the server screen
     * says so, as when saving the server fails.
     */
    private func keepNothing() {
        store = InMemoryCredentialStore()
        let tv = isTV
        storageError = L10n.tr(
            tv
                ? "This TV could not save the server in its Keychain (%@)."
                : "This device could not save the server in its Keychain (%@).",
            language, "Keychain unavailable")
        launch(with: StoredPairing())
    }

    private func launch(with stored: StoredPairing) {
        if let server = stored.server {
            serverSaved = true
            start(server)
        } else if DebugLaunch.server != nil {
            route = .ownServer
        } else {
            connectToCloud()
        }
        if DebugLaunch.demo { startDemo() }
    }

    /**
     * The Keychain refused a read before this device's server and pairing
     * were ever read (#1025): which server it uses is unknown, not absent.
     * The launch screen stays, nothing is chosen, saved or sent, and the
     * Keychain is read again until it answers.
     */
    private func waitForStore() {
        storeTask?.cancel()
        storeTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let interval = self?.storeRetryInterval else { return }
                try? await Task.sleep(for: interval)
                guard let self, !Task.isCancelled, self.route == .launching else { return }
                let stored = self.store.loadPairing()
                if stored.unavailable {
                    self.keepNothing()
                    return
                }
                if stored.readable {
                    self.launch(with: stored)
                    return
                }
            }
        }
    }

    #if DEBUG
        /** Debug builds: a payload file shown as if paired, with no server and nothing stored in the Keychain. */
        private func showFixture(_ path: String) {
            var state = DeviceState()
            do {
                let data = try Data(contentsOf: URL(fileURLWithPath: path))
                state.payload = try JSONDecoder().decode(DashboardPayload.self, from: data)
            } catch {
                state.phase = .blocked("Debug payload \(path): \(error)")
                device = state
                route = .running
                return
            }
            if let folder = DebugLaunch.images, case .v2(let payload) = state.payload {
                for image in payload.images {
                    let file = URL(fileURLWithPath: folder).appendingPathComponent(image.sha256)
                    guard let bytes = try? Data(contentsOf: file) else { continue }
                    images.store(bytes, sha256: image.sha256)
                    state.storedImages.insert(image.sha256)
                }
            }
            state.phase = .paired
            state.updatedAt = Date()
            device = state
            route = .running
        }
    #endif

    /** Checks netrics cloud and starts pairing; retries while it is unreachable. */
    public func connectToCloud() {
        cloudTask?.cancel()
        cloudError = nil
        route = .connectingCloud
        cloudTask = Task { [weak self, checker] in
            while !Task.isCancelled {
                let result = await checker.check(ServerConfig.cloud)
                guard let self, !Task.isCancelled, self.route == .connectingCloud else { return }
                switch result {
                case .success(let checked):
                    self.use(checked)
                    return
                case .failure(let failure):
                    self.cloudError = failure
                }
                try? await Task.sleep(for: Self.cloudRetryInterval)
            }
        }
    }

    /** Not paired yet: drop the current server and enter the user's own. */
    public func switchToOwnServer() {
        forgetServer()
        route = .ownServer
    }

    /** Not paired yet: drop the current server and pair with netrics cloud. */
    public func switchToCloud() {
        forgetServer()
        connectToCloud()
    }

    /**
     * The device's language (ADR 0016): the workspace's screen language from
     * the payload once there is one, else the system language.
     */
    public var language: ScreenLanguage {
        device.payload?.language ?? .system()
    }

    /** Before pairing: the pairing screen, or netrics cloud not answering yet (offline). */
    public var canTryDemo: Bool {
        guard demo == nil else { return false }
        switch route {
        case .connectingCloud:
            return true
        case .running:
            switch device.phase {
            case .starting, .unpaired, .pairing: return true
            case .paired, .blocked: return false
            }
        case .launching, .ownServer:
            return false
        }
    }

    /**
     * Shows the demo dashboard (ADR 0021 section 5). The pairing (or the
     * cloud check) stops first: no request goes out and no credential can
     * arrive while the demo is on screen.
     */
    public func startDemo(now: Date = Date(), timeZone: TimeZone = .current) {
        guard canTryDemo, let state = try? DemoDashboard.state(language: language, now: now, timeZone: timeZone)
        else { return }
        cloudTask?.cancel()
        cloudTask = nil
        stopClient()
        demo = state
    }

    /**
     * Back to where the demo started, with the same server: netrics cloud is
     * checked again, or pairing starts over (a new code when the old one
     * expired meanwhile).
     */
    public func leaveDemo() {
        guard demo != nil else { return }
        demo = nil
        switch route {
        case .connectingCloud:
            connectToCloud()
        case .running:
            if let server { start(server) }
        case .launching, .ownServer:
            break
        }
    }

    /** True while the device is not paired, so changing the server loses nothing. */
    public var canSwitchServer: Bool {
        route != .running || device.phase != .paired
    }

    private func forgetServer() {
        cloudTask?.cancel()
        cloudTask = nil
        stopClient()
        store.clearAll()
        cache.clear()
        images.clear()
        server = nil
        device = DeviceState()
        storageError = nil
    }

    /**
     * "Your own server": checks the address with the transport setting and
     * uses the server when it passes; else the reason, in the device's language.
     */
    public func checkOwnServer(address: String, allowInsecure: Bool) async -> ServerCheckError? {
        let result = await checker.check(address: address, kind: .custom, allowInsecure: allowInsecure)
        switch result {
        case .success(let checked):
            use(checked)
            return nil
        case .failure(let failure):
            return failure
        }
    }

    /** A server passed the check: remember it and start pairing. */
    public func use(_ result: ServerCheckResult) {
        cloudTask?.cancel()
        cloudTask = nil
        do {
            try store.saveServer(result.config)
            serverSaved = true
            storageError = nil
        } catch {
            serverSaved = false
            // Still usable until the app restarts; say why it will ask again.
            let tv = isTV
            storageError = L10n.tr(
                tv
                    ? "This TV could not save the server in its Keychain (%@)."
                    : "This device could not save the server in its Keychain (%@).",
                language, String(describing: error))
        }
        start(result.config)
    }

    private func start(_ server: ServerConfig) {
        stopClient()
        self.server = server
        // The live checker's URLSession transport with the stored pin, which it
        // never learns from (pinOnFirstUse off); a scripted one in tests.
        let transport = checker.makeTransport(server, false)
        let client = DeviceClient(
            server: server, transport: transport, store: store, cache: cache, images: images,
            appVersion: Self.appVersion,
            screen: { [weak self] in await self?.screenReport() },
            platform: platform, serverSaved: serverSaved)
        self.client = client
        device = DeviceState()
        route = .running
        updatesTask = Task { [weak self] in
            for await state in client.updates {
                self?.device = state
            }
        }
        if !inForeground {
            forward { await client.enterBackground() }
        }
        runTask = Task { await client.run() }
    }

    /**
     * The scene went to the background (ADR 0021, section 3): the client
     * stops polling and sending heartbeats. `deviceLifecycle` calls this.
     */
    public func enterBackground() {
        guard inForeground else { return }
        inForeground = false
        guard let client else { return }
        forward { await client.enterBackground() }
    }

    /**
     * The scene is in front again: the client goes on at once with the same
     * pairing (or a new code when it expired), or refreshes the tokens when
     * due, polls the dashboard and sends a heartbeat. While netrics cloud did
     * not answer, it is checked again now instead of after the retry wait.
     */
    public func enterForeground() {
        guard !inForeground else { return }
        inForeground = true
        // In the demo nothing is checked: leaving it checks again (#416).
        if route == .connectingCloud, demo == nil {
            connectToCloud()
        }
        guard let client else { return }
        forward { await client.enterForeground() }
    }

    /** Runs lifecycle calls on the client one after the other, in the order made. */
    private func forward(_ call: @escaping @Sendable () async -> Void) {
        let previous = lifecycleTask
        lifecycleTask = Task {
            await previous?.value
            await call()
        }
    }

    /** The root view measured the screen (launch, or a new display mode or window size). */
    public func measured(_ width: Double, _ height: Double, scale: Double) {
        screen = StudioCanvas(width: width, height: height)
        screenScale = scale
    }

    /**
     * What the heartbeat reports (ADR 0017, section 7). Apple TV: the size
     * after the rotation setting, the format shown and screen view. iPhone
     * and iPad: the window, its format and the mode in use, which on iPhone
     * follows the orientation (`TouchScreen`, #413).
     */
    public func screenReport() -> DeviceScreenReport? {
        switch platform {
        case .ios:
            return TouchScreen.report(window: screen, scale: screenScale, payload: device.dashboardV2, device: .phone)
        case .ipados:
            return TouchScreen.report(window: screen, scale: screenScale, payload: device.dashboardV2, device: .pad)
        default:
            return ScreenView.report(screen: screen, scale: screenScale, payload: device.dashboardV2)
        }
    }

    /**
     * Pull to refresh (#413): the client polls now instead of at the end of
     * its wait, and this returns once that poll is done, so the spinner
     * shows the request (`DeviceClient.refreshNow`). Without a client (a
     * Debug payload file) or in the background it returns at once.
     */
    public func refresh() async {
        guard let client else { return }
        await client.refreshNow()
    }

    private func stopClient() {
        runTask?.cancel()
        updatesTask?.cancel()
        runTask = nil
        updatesTask = nil
        client = nil
    }

    /** Settings → Unpair: revokes the device on the server, clears Keychain and cache, then pairs with netrics cloud again. */
    public func unpair() async {
        if let client {
            await client.unpair()
        }
        stopClient()
        store.clearAll()
        cache.clear()
        images.clear()
        server = nil
        device = DeviceState()
        connectToCloud()
    }
}

/**
 * Debug builds only: prefill "Your own server" from launch arguments, so a
 * simulator can be driven without a remote or a keyboard, e.g.
 * `xcrun simctl launch <udid> tv.netrics -NetricsDebugServer http://localhost:3190
 *  -NetricsDebugInsecure YES -NetricsDebugAutoConnect YES`, or show a payload
 * file as if paired (`-NetricsDebugPayload /path/payload.json`, optionally
 * `-NetricsDebugImages /path/images`), which compares renderings, or open
 * the demo (`-NetricsDebugDemo YES`).
 */
public enum DebugLaunch {
    #if DEBUG
        public static var server: String? { UserDefaults.standard.string(forKey: "NetricsDebugServer") }
        public static var allowInsecure: Bool { UserDefaults.standard.bool(forKey: "NetricsDebugInsecure") }
        public static var autoConnect: Bool { UserDefaults.standard.bool(forKey: "NetricsDebugAutoConnect") }
        public static var openSettings: Bool { UserDefaults.standard.bool(forKey: "NetricsDebugSettings") }
        /** A payload file (JSON) to show as if paired, without a server: screenshots of the rendering. */
        public static var payload: String? { UserDefaults.standard.string(forKey: "NetricsDebugPayload") }
        /** A folder of image files named by their SHA-256, stored for `payload`'s images. */
        public static var images: String? { UserDefaults.standard.string(forKey: "NetricsDebugImages") }
        /** Opens "Try a demo" right after launch. */
        public static var demo: Bool { UserDefaults.standard.bool(forKey: "NetricsDebugDemo") }
    #else
        public static let server: String? = nil
        public static let allowInsecure = false
        public static let autoConnect = false
        public static let openSettings = false
        public static let payload: String? = nil
        public static let images: String? = nil
        public static let demo = false
    #endif
}
