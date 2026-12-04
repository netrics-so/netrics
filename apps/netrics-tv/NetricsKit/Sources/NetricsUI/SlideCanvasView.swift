import NetricsKit
import SwiftUI

/** The theme's tokens as SwiftUI colours; the theme replaces the static palette. */
public struct StudioColors {
    public let background, surface, border, text, label, muted, accent, up, down, warning, chartLine, chartFill: Color
    public let fontScale: Double
    /** Surfaces, states and chart fills derived from the tokens (ADR 0018 section 5). */
    public let derived: DerivedSurfaces

    public init(_ tokens: ThemeTokens) {
        background = Color(token: tokens.background)
        surface = Color(token: tokens.surface)
        border = Color(token: tokens.border)
        text = Color(token: tokens.text)
        label = Color(token: tokens.label)
        muted = Color(token: tokens.muted)
        accent = Color(token: tokens.accent)
        up = Color(token: tokens.up)
        down = Color(token: tokens.down)
        warning = Color(token: tokens.warning)
        chartLine = Color(token: tokens.chartLine)
        chartFill = Color(token: tokens.chartFill)
        fontScale = tokens.fontScale
        derived = DerivedSurfaces(tokens)
    }

    public func tone(_ direction: MetricFormat.Direction) -> Color {
        switch direction {
        case .up: return up
        case .down: return down
        case .flat: return muted
        }
    }
}

/** What a widget needs besides itself: canvas unit, colours and context. */
struct WidgetEnv {
    /** Screen points per unit (the frame's unit: canvas height / 1080 at 16:9). */
    let u: CGFloat
    let colors: StudioColors
    let showHeader: Bool
    let timeZone: String
    /** The pixels per point of the screen (image decoding). */
    let displayScale: CGFloat
    /** The screen language: chrome and numbers (ADR 0016). */
    var language: ScreenLanguage = .en

    var fontScale: Double { colors.fontScale }

    func font(_ units: Double, _ weight: Font.Weight = .regular) -> Font {
        .system(size: CGFloat(units) * u, weight: weight)
    }

    func pt(_ units: Double) -> CGFloat { CGFloat(units) * u }
}

/**
 * One page of a slide on the screen (ADR 0017, section 2): the format's
 * grid over the whole viewport (stretched at most 4/3, else centred), the
 * background image under a dim of the theme background covering the whole
 * viewport, the header band, and the page's widgets placed by
 * StudioLayout.placementRect, so they sit where the web puts them. A
 * `16x9` slide on a 16:9 TV is exactly the canvas of ADR 0015.
 */
public struct SlideCanvasView: View {
    let payload: DeviceDashboardV2
    let slide: DeviceSlide
    let page: ScreenPage
    let format: ScreenFormat
    /** Points, after the rotation setting. */
    let viewport: StudioCanvas
    let colors: StudioColors
    let state: DeviceState
    let images: FileImageCache
    let paused: Bool
    var footer: SlideFooterInfo?
    /** Touch on iPhone and iPad (#414); nil on Apple TV. */
    var interaction: WidgetInteraction?

    public init(
        payload: DeviceDashboardV2, slide: DeviceSlide, page: ScreenPage, format: ScreenFormat, viewport: StudioCanvas,
        colors: StudioColors, state: DeviceState, images: FileImageCache, paused: Bool, footer: SlideFooterInfo? = nil,
        interaction: WidgetInteraction? = nil
    ) {
        self.payload = payload
        self.slide = slide
        self.page = page
        self.format = format
        self.viewport = viewport
        self.colors = colors
        self.state = state
        self.images = images
        self.paused = paused
        self.footer = footer
        self.interaction = interaction
    }

    @Environment(\.displayScale) private var displayScale
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /** Set when the page appears: the enter (ADR 0018 section 6) runs towards it. */
    @State private var entered = false

    public var body: some View {
        let showHeader = payload.dashboard?.showHeader ?? true
        let geometry = ScreenView.geometry(viewport: viewport, format: format, showHeader: showHeader)
        let width = CGFloat(viewport.width)
        let height = CGFloat(viewport.height)
        let env = WidgetEnv(
            u: CGFloat(geometry.frame.unit), colors: colors, showHeader: showHeader, timeZone: payload.timeZone,
            displayScale: displayScale, language: payload.language)
        let widgets = Dictionary(slide.widgets.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        ZStack(alignment: .topLeading) {
            colors.background
            if let glow = colors.derived.canvasGlow, height > 0 {
                // A faint glow of the accent from the top of a dark canvas
                // (web: an ellipse at 50% −20%, fading out by 60 %).
                RadialGradient(
                    colors: [Color(glow), Color(glow).opacity(0)], center: UnitPoint(x: 0.5, y: -0.2), startRadius: 0,
                    endRadius: height * 0.73
                )
                .scaleEffect(x: (1.82 * width) / (0.73 * height), y: 1, anchor: UnitPoint(x: 0.5, y: -0.2))
                .frame(width: width, height: height)
            }
            if let background = slide.background, let file = imageFile(background.imageId) {
                DownsampledImage(
                    file: file.url, image: file.image, fit: .cover, align: .center,
                    box: CGSize(width: width, height: height), displayScale: displayScale)
                .frame(width: width, height: height)
                .clipped()
                colors.background.opacity(Double(background.dim) / 100)
            }
            if let band = geometry.frame.header {
                SlideHeaderView(
                    payload: payload, slide: slide, format: format, pageLabel: page.pageLabel, env: env, state: state,
                    paused: paused, logo: imageFile(payload.logoImageId(for: slide))
                )
                .frame(width: CGFloat(band.width), height: CGFloat(band.height))
                .slideActions(interaction)
                .position(x: CGFloat(band.x + band.width / 2), y: CGFloat(band.y + band.height / 2))
            }
            ForEach(page.placements, id: \.id) { cell in
                if let widget = widgets[cell.id] {
                    let placed = geometry.place(cell.cells)
                    let rect = placed.rect
                    WidgetView(
                        widget: widget, placement: placed.placement, env: env, image: imageForWidget(widget),
                        images: imageFile)
                        .frame(width: CGFloat(rect.width), height: CGFloat(rect.height))
                        .touch(widget, interaction, language: payload.language)
                        .position(x: CGFloat(rect.x + rect.width / 2), y: CGFloat(rect.y + rect.height / 2))
                }
            }
            if geometry.frame.header == nil {
                // No header to carry the offline marker: a muted badge in
                // the top corner, in the canvas padding (#835).
                OfflineCornerBadge(state: state, refreshAfterSec: payload.refreshAfterSec, env: env)
                    .frame(width: width, height: height, alignment: .topTrailing)
                    .allowsHitTesting(false)
            }
            if let footer {
                // In the canvas's bottom padding (32 units): the grid is unchanged.
                let canvas = geometry.frame.canvas
                let band = env.pt(StudioLayout.padding)
                SlideFooterView(info: footer, env: env)
                    .frame(width: CGFloat(canvas.width), height: band)
                    .position(x: CGFloat(canvas.x + canvas.width / 2), y: CGFloat(canvas.y + canvas.height) - band / 2)
            }
        }
        .frame(width: width, height: height)
        .clipped()
        // The enter: one state change, which SwiftUI interpolates for 1.2 s
        // (count-up, draws, bars, fades); nothing with Reduce Motion.
        .environment(\.enterProgress, reduceMotion || entered ? 1 : 0)
        .environment(\.motionCues, !reduceMotion)
        .onAppear {
            guard !reduceMotion, !entered else { return }
            withAnimation(.slideEnter) { entered = true }
        }
    }

    private func imageForWidget(_ widget: DeviceWidget) -> StoredImage? {
        StoredImage.forWidget(widget, payload: payload, state: state, images: images)
    }

    private func imageFile(_ id: String?) -> StoredImage? {
        StoredImage.find(id, payload: payload, state: state, images: images)
    }
}

struct StoredImage {
    let url: URL
    let image: DeviceImage

    /** The image's file, once it is stored (offline: from earlier runs). */
    static func find(_ id: String?, payload: DeviceDashboardV2, state: DeviceState, images: FileImageCache)
        -> StoredImage?
    {
        guard let image = payload.image(id), state.storedImages.contains(image.sha256),
            let url = images.fileURL(image.sha256)
        else { return nil }
        return StoredImage(url: url, image: image)
    }

    /**
     * A widget's image: an image widget's, or a latest review's app icon (ADR 0019 section 12).
     * A latest-items widget's images are looked up per item with `find`.
     */
    static func forWidget(
        _ widget: DeviceWidget, payload: DeviceDashboardV2, state: DeviceState, images: FileImageCache
    ) -> StoredImage?
    {
        if case .image(let id, _) = widget.content {
            return find(id, payload: payload, state: state, images: images)
        }
        if case .review(let id?, _, _) = widget.content {
            return find(id, payload: payload, state: state, images: images)
        }
        return nil
    }
}

/** "⚠ Offline — last update 14:05" in a corner of a slide without its header (#835). */
struct OfflineCornerBadge: View {
    let state: DeviceState
    let refreshAfterSec: Int
    let env: WidgetEnv

    var body: some View {
        // Re-checked as time passes, as the header's marker (#739).
        TimelineView(.periodic(from: .distantPast, by: SlideHeaderView.healthCheck)) { context in
            if let text = PollHealth.cornerBadge(
                showHeader: false, offline: state.offline, updatedAt: state.updatedAt,
                refreshAfterSec: refreshAfterSec, now: context.date, timeZone: TVTime.viewerZone(),
                language: env.language, since: state.pollingSince)
            {
                Text(verbatim: "⚠ \(text)")
                    .font(env.font(20))
                    .foregroundStyle(env.colors.muted)
                    .lineLimit(1)
                    .padding(.horizontal, env.pt(10))
                    .padding(.vertical, env.pt(3))
                    .background(Capsule().fill(env.colors.background.opacity(0.7)))
                    .padding(.top, env.pt(1))
                    .padding(.trailing, env.pt(StudioLayout.padding))
            }
        }
    }
}

/**
 * Logo, dashboard and slide name, page, offline marker and clock (ADR
 * 0015, section 1). The format's header rule (`headerFit`, ADR 0017
 * section 6): in narrow formats (3:4, 9:16) the dashboard name wraps to two
 * lines before it shrinks, and the slide name is shown only when it fits
 * beside a one-line name, so it is dropped before the dashboard name is
 * cut. The page ("1/2") is never dropped.
 */
struct SlideHeaderView: View {
    let payload: DeviceDashboardV2
    let slide: DeviceSlide
    let format: ScreenFormat
    let pageLabel: String?
    let env: WidgetEnv
    let state: DeviceState
    let paused: Bool
    let logo: StoredImage?
    @Environment(\.demoMode) private var demo

    /** Seconds between checks whether the poll still confirms the dashboard (#739). */
    static let healthCheck: TimeInterval = 10

    var body: some View {
        // Re-checked as time passes: a poll that stopped without failing
        // shows the offline marker after two refreshes (`PollHealth`, #739).
        TimelineView(.periodic(from: .distantPast, by: Self.healthCheck)) { context in
            header(now: context.date)
        }
    }

    private func header(now: Date) -> some View {
        let colors = env.colors
        let name = payload.dashboard?.name ?? ""
        let offline = PollHealth.showsOffline(
            offline: state.offline, updatedAt: state.updatedAt, refreshAfterSec: payload.refreshAfterSec, now: now,
            since: state.pollingSince)
        let logoAspect = logo.flatMap {
            $0.image.height > 0 ? Double($0.image.width) / Double($0.image.height) : nil
        }
        // Offline: the note with the last update's time, as long as the name
        // still fits; its room is taken from the names (#676, as the web).
        let offlineNote =
            offline
            ? StudioLayout.offlineNote(
                name: name, slideName: slide.name, format: format, logoAspect: logoAspect,
                updatedAt: state.updatedAt, timeZone: TVTime.viewerZone(), language: env.language) : nil
        let fit = StudioLayout.headerFit(
            name: name, slideName: slide.name, format: format, logoAspect: logoAspect,
            meta: offlineNote.map { "⚠ \($0)" })
        let slideName = slide.name.flatMap { $0.isEmpty || !fit.showSlideName ? nil : $0 }
        // "next refresh in 42 s" where there is room (ADR 0018 section 5).
        let cycle = RefreshCountdown.cycle(
            updatedAt: state.updatedAt, offline: state.offline, refreshAfterSec: payload.refreshAfterSec, now: now,
            pollingSince: state.pollingSince)
        // "live updates" instead while the server answers changes at once (#789).
        let liveText = KitStrings.text(.liveUpdates, env.language)
        let showLive =
            RefreshCountdown.showsLive(live: state.live, cycle: cycle)
            && RefreshCountdown.fits(
                fit, name: name, slideName: slideName, pageLabel: pageLabel, sample: liveText)
        let showCountdown =
            !showLive && cycle != nil
            && RefreshCountdown.fits(
                fit, name: name, slideName: slideName, pageLabel: pageLabel,
                sample: RefreshCountdown.sample(env.language))
        return HStack(spacing: env.pt(StudioHeaderMetrics.gap)) {
            if let logo {
                let height = env.pt(StudioHeaderMetrics.logo)
                let aspect = logo.image.height > 0 ? CGFloat(logo.image.width) / CGFloat(logo.image.height) : 1
                DownsampledImage(
                    file: logo.url, image: logo.image, fit: .contain, align: .center,
                    box: CGSize(width: height * aspect, height: height), displayScale: env.displayScale
                )
                .frame(width: height * aspect, height: height)
                // The brand mark glows in the accent on dark canvases.
                .shadow(
                    color: colors.derived.kind == .layered ? colors.accent.opacity(0.35) : .clear,
                    radius: env.pt(5), x: 0, y: env.pt(6))
            }
            // Names wrap (narrow formats) or shrink rather than lose their end.
            // Two lines sit at line height 1, as the web's `line-height: 1`,
            // so they fit the band without shrinking (#298).
            Text(name)
                .font(env.font(StudioHeaderMetrics.name, .semibold))
                .foregroundStyle(colors.text)
                .lineLimit(fit.maxNameLines)
                .modifier(HeaderNameLineHeight(size: env.pt(StudioHeaderMetrics.name), wraps: fit.maxNameLines > 1))
                .minimumScaleFactor(0.6)
                .layoutPriority(2)
            if let slideName {
                Text(slideName)
                    .font(env.font(StudioHeaderMetrics.meta))
                    .foregroundStyle(colors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .layoutPriority(1)
            }
            if let pageLabel {
                Text(pageLabel)
                    .font(env.font(StudioHeaderMetrics.meta).monospacedDigit())
                    .foregroundStyle(colors.muted)
                    .fixedSize()
            }
            Spacer(minLength: env.pt(StudioHeaderMetrics.clockSpace))
            HStack(spacing: env.pt(RefreshCountdown.metaGap)) {
                if showLive {
                    Text(liveText)
                        .font(env.font(RefreshCountdown.textSize))
                        .foregroundStyle(colors.muted)
                        .lineLimit(1)
                        .fixedSize()
                }
                if showCountdown, let cycle {
                    RefreshCountdownView(since: cycle.since, every: cycle.every, env: env)
                }
                if demo {
                    DemoBadge(text: L10n.tr("Demo", env.language), size: env.pt(26), colors: colors)
                }
                if paused {
                    Text("❚❚ \(L10n.tr("Paused", env.language))")
                        .font(env.font(30))
                        .foregroundStyle(colors.muted)
                }
                if let offlineNote {
                    Text(verbatim: "⚠ \(offlineNote)")
                        .font(env.font(30))
                        .foregroundStyle(colors.warning)
                        .lineLimit(1)
                }
                TimelineView(.everyMinute) { context in
                    // The device's zone, not the workspace's (#736).
                    Text(TVTime.headerTime(context.date, language: env.language))
                        .font(env.font(StudioHeaderMetrics.meta).monospacedDigit())
                        .foregroundStyle(colors.accent)
                }
            }
            .fixedSize()
        }
        .padding(.horizontal, env.pt(StudioHeaderMetrics.padding))
        .frame(maxHeight: .infinity)
    }
}

/**
 * The header's dashboard name in narrow formats: line height equal to the
 * font size (the web's `line-height: 1` on `.studio-header-name--wrap`), so
 * two lines take 72 units instead of the system's taller lines.
 */
struct HeaderNameLineHeight: ViewModifier {
    let size: CGFloat
    let wraps: Bool

    func body(content: Content) -> some View {
        if !wraps {
            content
        } else {
            content.lineHeight(.exact(points: size))
        }
    }
}
