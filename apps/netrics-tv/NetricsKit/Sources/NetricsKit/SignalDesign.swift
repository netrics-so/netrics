import Foundation

// The polished TV design (ADR 0018, sections 5 and 6; #313): the pure rules
// behind the web's TV renderer, ported so the app draws what the web draws.
//
// - Surfaces: `themeSurface` (apps/web/src/lib/studio-theme.ts) and the
//   colours globals.css derives with `color-mix` (`[data-surface]`, `.sw`,
//   `.sw--stale`, `.sw--auth`, `.sw--empty`), never new theme tokens.
// - Freshness: the widget footer (`footerCandidates` in widget-parts.tsx,
//   `footerLine` and `chartWidgetLayoutWithFooter` in studio-render.ts), the
//   header's refresh countdown (refresh-countdown.ts, `countdownFits` in
//   slide-canvas.tsx) and the slide footer (slide-player.tsx).
// - Data states: `dataSurfaceOf` (widget-parts.tsx).
// - Motion: the enter easing and count-up (enter-motion.ts) and the
//   durations of the continuous cues.
//
// Sizes are in canvas units (u = canvas height / 1080), as everywhere in
// StudioLayout and StudioRender.

// MARK: - Colours

extension ThemeColor {
    public static let black = ThemeColor(red: 0, green: 0, blue: 0)

    /** WCAG 2.x relative luminance (as packages/domain `relativeLuminance`). */
    public var relativeLuminance: Double {
        func channel(_ value: Double) -> Double {
            value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
    }

    /** WCAG 2.x contrast ratio, 1 … 21, order-independent. */
    public static func contrastRatio(_ a: ThemeColor, _ b: ThemeColor) -> Double {
        let (la, lb) = (a.relativeLuminance, b.relativeLuminance)
        return (Swift.max(la, lb) + 0.05) / (Swift.min(la, lb) + 0.05)
    }

    /** CSS `color-mix(in srgb, self share, other)`: `share` of this colour, the rest of `other`. */
    public func mixed(_ share: Double, with other: ThemeColor) -> ThemeColor {
        let p = Swift.min(1, Swift.max(0, share))
        return ThemeColor(
            red: red * p + other.red * (1 - p), green: green * p + other.green * (1 - p),
            blue: blue * p + other.blue * (1 - p))
    }

    /** `#rrggbb`, each channel rounded. */
    public var hex: String {
        func byte(_ value: Double) -> String {
            let clamped = Int((Swift.min(1, Swift.max(0, value)) * 255).rounded(.toNearestOrAwayFromZero))
            let text = String(clamped, radix: 16)
            return text.count == 1 ? "0" + text : text
        }
        return "#" + byte(red) + byte(green) + byte(blue)
    }
}

/** A derived colour drawn at an opacity (CSS `color-mix(in srgb, c p%, transparent)`). */
public struct TintedColor: Sendable, Equatable {
    public var color: ThemeColor
    public var opacity: Double

    public init(_ color: ThemeColor, _ opacity: Double = 1) {
        self.color = color
        self.opacity = opacity
    }
}

/**
 * How widget surfaces are drawn with a theme (ADR 0018, section 5): a dark
 * theme with hairline borders is "layered" (a gradient, an inner highlight,
 * a soft shadow, a glow of the accent on the canvas); a light theme (paper,
 * light) or one with strong borders (high contrast) stays "flat". Custom
 * themes fall into one or the other by their tokens (web: `themeSurface`).
 */
public enum ThemeSurface: String, Sendable, Equatable {
    case layered, flat

    /** A light background from this relative luminance on. */
    public static let lightBackground = 0.4
    /** Borders this strong against the surface are meant to be seen as such. */
    public static let strongBorder = 3.0

    public init(_ tokens: ThemeTokens) {
        self.init(background: tokens.background, surface: tokens.surface, border: tokens.border)
    }

    public init(background: String, surface: String, border: String) {
        guard let background = ThemeColor.parse(background), let surface = ThemeColor.parse(surface),
            let border = ThemeColor.parse(border)
        else {
            // Not #rrggbb (never from a validated theme): the plain surface.
            self = .flat
            return
        }
        if background.relativeLuminance >= Self.lightBackground {
            self = .flat
        } else {
            self = ThemeColor.contrastRatio(border, surface) >= Self.strongBorder ? .flat : .layered
        }
    }
}

/**
 * Every colour the TV design derives from a theme's tokens, as globals.css
 * derives them with `color-mix` (#309, #311). The app turns them into
 * SwiftUI colours; nothing here is a new token.
 */
public struct DerivedSurfaces: Sendable, Equatable {
    public var kind: ThemeSurface
    /** A widget's background, top to bottom (flat: the surface twice). */
    public var widgetTop: ThemeColor
    public var widgetBottom: ThemeColor
    /** The 1.5 unit inner highlight along a layered widget's top edge. */
    public var highlight: TintedColor
    /** The danger hue: the theme's `down` leaned towards red. */
    public var danger: ThemeColor
    /** The auth failed surface, top to bottom, and its border. */
    public var authTop: ThemeColor
    public var authBottom: ThemeColor
    public var authBorder: TintedColor
    /** A stale widget's border. */
    public var staleBorder: TintedColor
    /** The dashed border of no data and backfilling. */
    public var emptyBorder: TintedColor
    /** The skeleton block and its sweep. */
    public var skeleton: ThemeColor
    public var sweep: TintedColor
    /** A bar's track and the slide footer's bar. */
    public var track: ThemeColor
    /** The header countdown's bar. */
    public var refreshTrack: ThemeColor
    /** The slide footer's fill. */
    public var slideProgress: ThemeColor
    /** A bar's fill, from its start to its end (flat: the chart fill twice). */
    public var barStart: ThemeColor
    public var barEnd: ThemeColor
    /** The accent's glow from the top of a layered canvas; nil on flat themes. */
    public var canvasGlow: TintedColor?
    /**
     * A reached goal's surface (ADR 0019 section 5, design 4b): the widget
     * background tinted towards `up`, top to bottom, a border of `up` at
     * 35 % and a glow of `up` only on layered themes.
     */
    public var reachedTop: ThemeColor
    public var reachedBottom: ThemeColor
    public var reachedBorder: TintedColor
    public var reachedGlow: TintedColor?

    /** The danger hue's red (GitHub's danger, as the web). */
    static let red = ThemeColor.parse("#f85149")!

    public init(_ tokens: ThemeTokens) {
        let fallback = ThemeTokens.netricsDark
        func color(_ value: String, _ backup: String) -> ThemeColor {
            ThemeColor.parse(value) ?? ThemeColor.parse(backup)!
        }
        let surface = color(tokens.surface, fallback.surface)
        let background = color(tokens.background, fallback.background)
        let text = color(tokens.text, fallback.text)
        let accent = color(tokens.accent, fallback.accent)
        let muted = color(tokens.muted, fallback.muted)
        let down = color(tokens.down, fallback.down)
        let warning = color(tokens.warning, fallback.warning)
        let chartFill = color(tokens.chartFill, fallback.chartFill)
        let kind = ThemeSurface(tokens)
        let layered = kind == .layered
        let danger = down.mixed(0.4, with: Self.red)
        let sunk = surface.mixed(0.8, with: background)

        self.kind = kind
        widgetTop = layered ? surface.mixed(0.95, with: accent) : surface
        widgetBottom = layered ? sunk : surface
        highlight = TintedColor(text, 0.06)
        self.danger = danger
        authTop = surface.mixed(0.94, with: danger)
        authBottom = layered ? sunk.mixed(0.96, with: danger) : authTop
        authBorder = layered ? TintedColor(danger, 0.35) : TintedColor(down)
        staleBorder = layered ? TintedColor(warning, 0.35) : TintedColor(warning)
        emptyBorder = TintedColor(text, layered ? 0.14 : 0.45)
        skeleton = surface.mixed(layered ? 0.94 : 0.9, with: text)
        sweep = TintedColor(text, layered ? 0.06 : 0.1)
        track = surface.mixed(0.94, with: text)
        refreshTrack = surface.mixed(0.92, with: text)
        slideProgress = muted.mixed(0.55, with: surface)
        barStart = layered ? chartFill.mixed(0.75, with: .black) : chartFill
        barEnd = chartFill
        canvasGlow = layered ? TintedColor(accent, 0.1) : nil
        let up = color(tokens.up, fallback.up)
        reachedTop = (layered ? surface.mixed(0.95, with: accent) : surface).mixed(0.9, with: up)
        reachedBottom = layered ? sunk.mixed(0.92, with: up) : reachedTop
        reachedBorder = TintedColor(up, 0.35)
        reachedGlow = layered ? TintedColor(up, 0.15) : nil
    }
}

/** The widget box's shape and depth in units (ADR 0018, section 5). */
public enum SurfaceMetrics {
    public static let radius = 24.0
    public static let border = 1.5
    public static let highlight = 1.5
    /** The soft shadow of a layered widget: `0 15u 45u rgb(0 0 0 / 0.35)`. */
    public static let shadowY = 15.0
    public static let shadowBlur = 45.0
    public static let shadowOpacity = 0.35
}

// MARK: - Data states

/**
 * The data states with a surface of their own (ADR 0018 section 5, #311):
 * auth failed, no data and backfilling replace the numbers; every other
 * status keeps the widget (ok, outage with its notice, stale with its
 * warning border and dimmed value).
 */
public enum DataSurface: String, Sendable, Equatable {
    case authFailed = "auth_failed"
    case noData = "no_data"
    case backfilling

    public init?(_ status: DeviceTileStatus) {
        switch status {
        case .authFailed: self = .authFailed
        case .noData: self = .noData
        case .backfilling: self = .backfilling
        case .ok, .stale, .outage: return nil
        }
    }

    /** "Reconnect …" in units: the design's 19 px at 2/3 scale, at least the small size × 1.1875. */
    public static func reconnectSize(small: Double) -> Double { Swift.max(28.5, small * 1.1875) }
    /** The skeleton block's height in units (the design's 40 px). */
    public static let skeletonHeight = 60.0
    /** The skeleton's width as a share of the widget's. */
    public static let skeletonWidth = 0.6

    /**
     * The surface's lines: "Reconnect {source}" (or "Reconnect the source"
     * without a name, as on screens) and its hint; "Loading history…" or
     * "No data yet" under the skeleton.
     */
    public func texts(source: String?, language: ScreenLanguage) -> (headline: String?, hint: String) {
        switch self {
        case .authFailed:
            let name = source.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.flatMap { $0.isEmpty ? nil : $0 }
            let headline = name.map { KitStrings.text(.reconnect, language, $0) } ?? KitStrings.text(.reconnectSource, language)
            return (headline, KitStrings.text(.reconnectHint, language))
        case .noData:
            return (nil, KitStrings.text(.noDataYet, language))
        case .backfilling:
            return (nil, KitStrings.text(.loadingHistory, language))
        }
    }

    /**
     * A breakdown's lines (bar, table; #799): under the skeleton "No
     * activity in this period" when the source was read over the whole
     * period and reported nothing (`noActivity`), else the surface's own.
     */
    public func breakdownTexts(noActivity: Bool?, language: ScreenLanguage) -> (headline: String?, hint: String) {
        self == .noData && noActivity == true
            ? (nil, KitStrings.text(.noActivity, language))
            : texts(source: nil, language: language)
    }

    /** A breakdown without rows that keeps its widget: "No activity in this period", else "No data for this period yet". */
    public static func emptyBreakdownText(noActivity: Bool?, language: ScreenLanguage) -> String {
        KitStrings.text(noActivity == true ? .noActivity : .noDataForPeriod, language)
    }
}

// MARK: - Latest review (ADR 0019 section 12)

public enum ReviewText {
    /** The scroll card's freshness line (the first candidate; the card wraps); nil without freshness. */
    public static func scrollFooter(
        _ data: ReviewWidgetData, now: Date = Date(), language: ScreenLanguage = .en, timeZone: TimeZone = .current,
        region: Locale = .autoupdatingCurrent
    ) -> String? {
        guard let freshness = data.freshness else { return nil }
        // A paused or failing source never promises the next check.
        return WidgetFooter.candidates(
            updatedAt: nil, freshness: freshness, status: data.status, source: nil, now: now, language: language,
            timeZone: timeZone, region: region
        ).first
    }

    /**
     * The freshness line of a latest-review widget (ADR 0025, #706): its
     * stream is continuous, "Checked 10 min. ago · next check ~15:46". It
     * takes the slot a notice would use, so `reviewLayout(notice: true)`
     * sizes it and the layout shared with the web is unchanged. Nil while a
     * notice shows, without freshness, or when no candidate fits one line.
     */
    public static func footer(
        _ data: ReviewWidgetData, notice: Bool, placement: StudioPlacement, showHeader: Bool, fontScale: Double,
        unitBox: StudioCanvas? = nil, now: Date = Date(), language: ScreenLanguage = .en,
        timeZone: TimeZone = .current, region: Locale = .autoupdatingCurrent
    ) -> String? {
        guard !notice, let freshness = data.freshness else { return nil }
        return WidgetFooter.line(
            WidgetFooter.candidates(
                updatedAt: nil, freshness: freshness, status: data.status, source: nil, now: now,
                language: language, timeZone: timeZone, region: region),
            type: .review, placement: placement, showHeader: showHeader, fontScale: fontScale, unitBox: unitBox)
    }

    /**
     * A review widget's surface lines: "App Store reviews paused — upload a
     * new reviews key" and its hint instead of "Reconnect …"; "No reviews
     * yet" under the skeleton; "Loading history…" as for any widget.
     */
    public static func surfaceTexts(_ surface: DataSurface, language: ScreenLanguage) -> (headline: String?, hint: String) {
        switch surface {
        case .authFailed:
            return (KitStrings.text(.reviewsPaused, language), KitStrings.text(.reviewsPausedHint, language))
        case .noData:
            return (nil, KitStrings.text(.noReviews, language))
        case .backfilling:
            return surface.texts(source: nil, language: language)
        }
    }

    /** A territory's name in the screen language ("DE" → "Germany"); the code when unknown. */
    public static func territoryName(_ code: String?, language: ScreenLanguage) -> String? {
        guard let code, code.count == 2, code.allSatisfy({ $0.isASCII && $0.isUppercase }) else { return nil }
        return language.locale.localizedString(forRegionCode: code) ?? code
    }

    /**
     * "Marta P. · Germany · 2 hr. ago": the nickname (when sent), the
     * territory's name and the review's age from this device's clock.
     */
    public static func authorLine(_ review: WidgetReview, now: Date = Date(), language: ScreenLanguage = .en) -> String {
        let author = review.author.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.flatMap {
            $0.isEmpty ? nil : $0
        }
        return [
            author,
            territoryName(review.territory, language: language),
            WidgetFooter.relativeTime(review.createdAt, now: now, language: language),
        ].compactMap { $0 }.joined(separator: " · ")
    }
}

// MARK: - Widget footer

/**
 * The freshness footer of a data widget: "updated 2 min. ago · Stripe"
 * (ADR 0018 section 5). Device payloads carry no source name, so a TV says
 * "updated 2 min. ago", as the web kiosk does.
 */
public enum WidgetFooter {
    /** A chart keeps at least this height in units when a footer is added. */
    public static let minChart = 120.0

    /**
     * "5 min. ago", "vor 5 Min.", "yesterday", "now" (Intl's short style
     * with `numeric: "auto"` on the web; RelativeDateTimeFormatter here,
     * which words them alike): within 45 seconds "now", then minutes, hours
     * and days, each rounded. Nil without a time or one that does not parse.
     */
    public static func relativeTime(_ iso: String?, now: Date = Date(), language: ScreenLanguage = .en) -> String? {
        guard let iso, let date = ISODate.parse(iso) else { return nil }
        // Math.round: halves round up, also below zero.
        func jsRound(_ value: Double) -> Int { Int((value + 0.5).rounded(.down)) }
        let delta = jsRound(date.timeIntervalSince(now))
        let absolute = abs(delta)
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = language.locale
        formatter.unitsStyle = .short
        formatter.dateTimeStyle = .named
        let minute = 60
        let hour = 60 * minute
        let day = 24 * hour
        if absolute < 45 {
            return formatter.localizedString(from: DateComponents(second: 0))
        }
        let sign = delta < 0 ? -1 : 1
        func count(_ size: Int) -> Int { sign * jsRound(Double(absolute) / Double(size)) }
        if absolute < hour {
            return formatter.localizedString(from: DateComponents(minute: count(minute)))
        }
        if absolute < day {
            return formatter.localizedString(from: DateComponents(hour: count(hour)))
        }
        return formatter.localizedString(from: DateComponents(day: count(day)))
    }

    /**
     * The footer's candidates, longest first: "updated 2 min. ago · Stripe",
     * "updated 2 min. ago", "Stripe". With freshness (ADR 0025 section 8)
     * the freshness line replaces them: "Up to Nov 15 · fetched 10 min. ago
     * · next ~21:00", dropping parts from the end; `status` picks its form.
     */
    public static func candidates(
        updatedAt: String?, freshness: WidgetFreshness? = nil, status: DeviceTileStatus = .ok, source: String?,
        now: Date = Date(), language: ScreenLanguage = .en, timeZone: TimeZone = .current,
        region: Locale = .autoupdatingCurrent
    ) -> [String] {
        if let freshness {
            return FreshnessText(language: language, timeZone: timeZone, region: region)
                .footer(freshness, status: status, now: now)
        }
        let time = relativeTime(updatedAt, now: now, language: language)
        let name = source.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.flatMap { $0.isEmpty ? nil : $0 }
        var result: [String] = []
        if let time, let name { result.append(KitStrings.text(.updatedFrom, language, time, name)) }
        if let time { result.append(KitStrings.text(.updated, language, time)) }
        if let name { result.append(name) }
        return result
    }

    /**
     * The first candidate that fits on one line of the widget at its
     * smallest readable size, so it never wraps; nil when none does.
     */
    ///
    /// `drawnWidth`: the width the line is drawn in when that is narrower
    /// than the widget's content (a gauge's column beside its ring). A
    /// candidate that names the last reporting day (#791) must fit there:
    /// else the plain candidate of the same parts, right after it, is the
    /// line, as before the day was named. Naming the day never cuts a line
    /// that was whole.
    public static func line(
        _ candidates: [String], type: StudioWidgetType, placement: StudioPlacement, showHeader: Bool,
        fontScale: Double, unitBox: StudioCanvas? = nil, drawnWidth: Double? = nil
    ) -> String? {
        let box = StudioRender.contentBox(placement, showHeader: showHeader, unitBox: unitBox)
        let size =
            StudioLayout.typeScale(type, placement: placement, fontScale: fontScale, showHeader: showHeader)[.any]
            ?? StudioLayout.Minimum.any
        func fits(_ line: String, _ width: Double) -> Bool {
            StudioLayout.wrappedLineCount(line, maxWidth: width, fontSize: size) <= 1
        }
        guard let index = candidates.firstIndex(where: { !$0.isEmpty && fits($0, box.width) }) else { return nil }
        let chosen = candidates[index]
        guard let drawnWidth, drawnWidth < box.width, FreshnessText.namesReportingDay(chosen),
            !fits(chosen, drawnWidth), index + 1 < candidates.count,
            !FreshnessText.namesReportingDay(candidates[index + 1])
        else { return chosen }
        return candidates[index + 1]
    }

    /**
     * A line or bar widget with its footer: the footer takes the notice
     * line (a notice, when there is one, takes it instead), and only while
     * the chart keeps `minChart` units; else the widget shows no footer.
     */
    public static func chartLayout(
        type: StudioWidgetType, label: String, value: (full: String, compact: String)?, notice: String?,
        footer: String?, placement: StudioPlacement, showHeader: Bool, fontScale: Double, unitBox: StudioCanvas? = nil
    ) -> (layout: StudioRender.ChartLayout, footer: String?) {
        func layout(_ line: String?) -> StudioRender.ChartLayout {
            StudioRender.chartLayout(
                type: type, label: label, value: value, notice: line, placement: placement, showHeader: showHeader,
                fontScale: fontScale, unitBox: unitBox)
        }
        guard notice == nil, let footer else { return (layout(notice), nil) }
        let withFooter = layout(footer)
        return withFooter.chartHeight >= minChart ? (withFooter, footer) : (layout(nil), nil)
    }
}

// MARK: - Header countdown

/**
 * The header's "next refresh in 42 s" over a thin bar (ADR 0018 section 5).
 * The TV takes its cadence from the payload: `refreshAfterSec` after the
 * API last answered, as the web kiosk does.
 */
public struct RefreshCountdown: Sendable, Equatable {
    /** Whole seconds to the next refresh, 1 … the cycle. */
    public var seconds: Int
    /** How much of the cycle has passed, 0 … <1 (the progress bar). */
    public var fraction: Double

    public init(seconds: Int, fraction: Double) {
        self.seconds = seconds
        self.fraction = fraction
    }

    /** Text size, the bar, and the gaps in units (slide-canvas.tsx). */
    public static let textSize = StudioLayout.Minimum.any
    public static let barWidth = 210.0
    public static let barHeight = 4.5
    public static let gap = 12.0
    /** Between the items on the header's right (countdown, offline, clock). */
    public static let metaGap = 24.0

    /**
     * Where `now` is in the cycle. Past one cycle (a late refresh) the
     * countdown starts over, so it never shows a negative or frozen number.
     */
    public static func at(_ now: Date, since: Date, every: TimeInterval) -> RefreshCountdown {
        let cycle = Swift.max(1, every)
        let elapsed = Swift.max(0, now.timeIntervalSince(since)).truncatingRemainder(dividingBy: cycle)
        return RefreshCountdown(
            seconds: Swift.max(1, Int((cycle - elapsed).rounded(.up))), fraction: elapsed / cycle)
    }

    /**
     * The cadence: since the API last answered, every `refreshAfterSec`
     * (the default when the payload has none); none before the first answer
     * or while offline (the header shows the offline marker then).
     */
    public static func cycle(updatedAt: Date?, offline: Bool, refreshAfterSec: Int)
        -> (since: Date, every: TimeInterval)?
    {
        guard let updatedAt, !offline else { return nil }
        let seconds = refreshAfterSec > 0 ? refreshAfterSec : DeviceClient.defaultRefreshAfterSeconds
        return (updatedAt, TimeInterval(seconds))
    }

    /**
     * The cadence at `now`: none either once no poll has been confirmed for
     * too long (`PollHealth.isStale`, #739), when the header shows the
     * offline marker instead of counting on as if all were well.
     */
    public static func cycle(
        updatedAt: Date?, offline: Bool, refreshAfterSec: Int, now: Date, pollingSince: Date? = nil
    ) -> (since: Date, every: TimeInterval)? {
        let shown = PollHealth.showsOffline(
            offline: offline, updatedAt: updatedAt, refreshAfterSec: refreshAfterSec, now: now, since: pollingSince)
        return cycle(updatedAt: updatedAt, offline: shown, refreshAfterSec: refreshAfterSec)
    }

    /**
     * Whether the countdown fits beside the names the header shows, by the
     * same conservative estimates as `headerFit`: it is left out before the
     * dashboard or slide name would be cut, and in narrow formats.
     */
    public static func fits(_ fit: HeaderFit, name: String, slideName: String?, pageLabel: String?, sample: String)
        -> Bool
    {
        guard fit.maxNameLines <= 1 else { return false }
        typealias M = StudioHeaderMetrics
        let trimmedSlide = slideName.map(trimmed).flatMap { $0.isEmpty ? nil : $0 }
        var used = StudioLayout.estimateTextWidth(trimmed(name), fontSize: M.name, weight: .semibold)
        if let trimmedSlide { used += M.gap + StudioLayout.estimateTextWidth(trimmedSlide, fontSize: M.meta) }
        if let pageLabel { used += M.gap + StudioLayout.estimateTextWidth(pageLabel, fontSize: M.meta) }
        let countdown = metaGap + StudioLayout.estimateTextWidth(sample, fontSize: textSize) + gap + barWidth
        return fit.width - used >= countdown
    }

    /**
     * Whether the header says "live updates" instead of counting down
     * (#789): the server answers changes at once, so there is no next
     * refresh to count down to. Only while the countdown would show (not
     * offline, not stale).
     */
    public static func showsLive(live: Bool, cycle: (since: Date, every: TimeInterval)?) -> Bool {
        live && cycle != nil
    }

    /** The widest text the countdown reserves room for. */
    public static func sample(_ language: ScreenLanguage) -> String {
        KitStrings.text(.nextRefresh, language, 88)
    }

    private static func trimmed(_ text: String) -> String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
}

// MARK: - Slide footer

/**
 * The slide footer (ADR 0018 section 5): "2 / 3 · Sales · next: Team" over
 * a thin bar that fills over the slide's time, in the canvas's bottom
 * padding (32 units; the grid unchanged). Shown while the rotation moves
 * on by itself.
 */
public enum SlideFooter {
    public static let textSize = StudioLayout.Minimum.any
    public static let barHeight = 4.5
    public static let gap = 3.0

    /** "Sales 2/2" for a page of a slide on several pages; nil without a name. */
    public static func entryName(slideName: String?, pageLabel: String?) -> String? {
        guard let name = slideName?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty else { return nil }
        return pageLabel.map { "\(name) \($0)" } ?? name
    }

    public static func text(position: Int, count: Int, name: String?, next: String?, language: ScreenLanguage)
        -> String
    {
        [
            KitStrings.text(.slidePosition, language, position, count),
            name,
            next.map { KitStrings.text(.nextSlide, language, $0) },
        ]
        .compactMap { $0 }
        .filter { !$0.isEmpty }
        .joined(separator: " · ")
    }
}

extension SlideRotation {
    /** How much of the current slide's time has passed, 0 … 1 (held while paused). */
    public func progress(at now: Date) -> Double {
        guard !slides.isEmpty else { return 0 }
        let duration = TimeInterval(Swift.max(1, slides[index].durationSec))
        let elapsed = (pausedAt ?? now).timeIntervalSince(shownSince)
        return Swift.min(1, Swift.max(0, elapsed / duration))
    }

    /** The current slide's duration in seconds. */
    public var currentDuration: TimeInterval {
        slides.isEmpty ? 0 : TimeInterval(Swift.max(1, slides[index].durationSec))
    }
}

// MARK: - Motion

/**
 * Slide enter and the continuous cues (ADR 0018 section 6): on every slide
 * change, values count up from zero and charts draw over 1.2 s with an
 * ease-out cubic; then the slide is still, apart from a pulse on a chart's
 * last point, the stale dot's blink and the skeleton's sweep. None of it
 * with Reduce Motion.
 */
public enum EnterMotion {
    public static let duration: TimeInterval = 1.2
    public static let pulse: TimeInterval = 2.4
    public static let blink: TimeInterval = 1.8
    public static let sweep: TimeInterval = 1.6
    /** The pulse ring's reach beyond the dot, in units. */
    public static let pulseRing = 21.0
    /**
     * `cubic-bezier(0.33, 1, 0.68, 1)`: the curve SwiftUI animates the
     * enter with, the standard Bézier fit of `1 − (1 − t)³`.
     */
    public static let bezier = (x1: 0.33, y1: 1.0, x2: 0.68, y2: 1.0)

    /** `1 − (1 − t)³`, t clamped to 0…1. */
    public static func easeOutCubic(_ t: Double) -> Double {
        let clamped = Swift.min(1, Swift.max(0, t))
        return 1 - pow(1 - clamped, 3)
    }

    /** How far a table or status row rises while it enters, in units (ADR 0019 §2). */
    public static let rowRise = 14.0
    /** Row i starts this much after row i − 1. */
    public static let rowStagger: TimeInterval = 0.09
    /** Each row's own rise and fade. */
    public static let rowDuration: TimeInterval = 0.4

    /** The linear progress behind an eased one (the inverse of `easeOutCubic`). */
    public static func linearProgress(eased p: Double) -> Double {
        if p >= 1 { return 1 }
        if p <= 0 { return 0 }
        return 1 - cbrt(1 - p)
    }

    /**
     * A row's own eased progress at the slide's eased enter progress `p`:
     * row `index` starts `index × 90 ms` into the enter and takes 400 ms,
     * ease-out cubic (web: `rowRiseProgress`). 1 once the enter is done.
     */
    public static func rowProgress(_ index: Int, eased p: Double) -> Double {
        if p >= 1 { return 1 }
        let elapsed = linearProgress(eased: p) * duration
        return easeOutCubic((elapsed - Double(Swift.max(0, index)) * rowStagger) / rowDuration)
    }

    /** Decimal places of a number as written (at most 6). */
    static func decimals(_ value: Double) -> Int {
        for places in 0..<6 {
            let scaled = value * pow(10, Double(places))
            if abs(scaled - scaled.rounded()) < 1e-9 { return places }
        }
        return 6
    }

    /**
     * The value shown at linear progress `t`: the target eased up from zero
     * at the target's precision (a whole count stays whole); exactly the
     * target from `t = 1` on.
     */
    public static func countUpValue(_ target: Double, _ t: Double) -> Double {
        t >= 1 ? target : countUpValue(target, eased: easeOutCubic(t))
    }

    /** As `countUpValue`, from progress already eased (SwiftUI's animated value). */
    public static func countUpValue(_ target: Double, eased p: Double) -> Double {
        if p >= 1 { return target }
        let factor = pow(10, Double(decimals(target)))
        return ((target * Swift.max(0, p) * factor) + 0.5).rounded(.down) / factor
    }

    /**
     * A counting value's text: `format` of the counted value and, at the
     * end, exactly `final` (the text at rest). A frame that would be longer
     * than the final text shows the final text, so the value never needs
     * more room than it has at rest.
     */
    public static func countUpText(_ target: Double, _ t: Double, format: (Double) -> String, final: String) -> String {
        t >= 1 ? final : countUpText(target, eased: easeOutCubic(t), format: format, final: final)
    }

    public static func countUpText(_ target: Double, eased p: Double, format: (Double) -> String, final: String)
        -> String
    {
        if p >= 1 || !target.isFinite { return final }
        let text = format(countUpValue(target, eased: p))
        // JavaScript's length: UTF-16 code units.
        return text.utf16.count > final.utf16.count ? final : text
    }
}

// MARK: Status board (ADR 0019 section 7)

/** A status dot's colour, from the theme's tokens (web: `statusTone`). */
public enum StatusTone: String, Sendable, Equatable {
    case up, warning, muted, down
}

/**
 * What a status board shows besides its layout (web: lib/studio-status.ts):
 * the dot's tone, the age of a last sync, which items fit with "+N more",
 * and the footer.
 */
public enum StatusBoard {
    public static func tone(_ status: StatusItemStatus) -> StatusTone {
        switch status {
        case .ok: return .up
        case .stale: return .warning
        case .authFailed, .outage: return .down
        case .backfilling: return .muted
        }
    }

    /** "14 m", "3 h", "2 d" ("14 min", "3 h", "2 T"); "never" without one. */
    public static func ageText(_ lastSuccessAt: String?, now: Date, language: ScreenLanguage = .en) -> String {
        guard let age = StudioLayout.statusAge(lastSuccessAt, now: now) else {
            return KitStrings.text(.statusNever, language)
        }
        switch age.unit {
        case .m: return KitStrings.text(.statusAgeMinutes, language, age.amount)
        case .h: return KitStrings.text(.statusAgeHours, language, age.amount)
        case .d: return KitStrings.text(.statusAgeDays, language, age.amount)
        }
    }

    public struct Rows: Sendable, Equatable {
        /** The items listed, attention first as sent. */
        public var shown: [StatusItem]
        /** "+N more": the items not listed; 0 when all are. */
        public var more: Int
        /** The worst tone among the hidden items: down or warning, else muted. */
        public var moreTone: StatusTone
    }

    /** The items a board of `capacity` rows lists, the last row "+N more" when they do not fit. */
    public static func rows(_ items: [StatusItem], capacity: Int) -> Rows {
        let fit = StudioLayout.statusRowsShown(items: items.count, rowCapacity: capacity)
        let hidden = items.dropFirst(fit.shown).map { tone($0.status) }
        let moreTone: StatusTone =
            hidden.contains(.down) ? .down : hidden.contains(.warning) ? .warning : .muted
        return Rows(shown: Array(items.prefix(fit.shown)), more: fit.more, moreTone: moreTone)
    }

    /** A stream's line under its source on a status board. */
    public struct StreamRow: Sendable, Equatable {
        public var key: String
        public var text: String
        /** Late by a day or more: the warning colour. */
        public var overdue: Bool
    }

    /** Syncs of a source whose credentials failed are paused: no next times. */
    static func paused(_ item: StatusItem) -> Bool { item.status == .authFailed }

    /**
     * A stream's line in full, for the scroll card and the detail sheet,
     * which wrap; nil when there is nothing to say.
     */
    public static func streamLine(
        _ stream: StatusStream, of item: StatusItem, now: Date = Date(), language: ScreenLanguage = .en,
        timeZone: TimeZone = .current, region: Locale = .autoupdatingCurrent
    ) -> String? {
        FreshnessText(language: language, timeZone: timeZone, region: region)
            .streamCandidates(stream, paused: paused(item), now: now).first
    }

    /**
     * The stream rows of a board at its size (web: `statusWidgetLayout`):
     * only the rows the sources leave free, in the sources' order, so a
     * source is never hidden for a stream, and none beside "+N more". Each
     * line spans the name and age columns at the age size and drops parts
     * from the end to fit one line; a stream with no line that fits is left
     * out. Keyed by connection id.
     */
    public static func streamRows(
        _ items: [StatusItem], layout: StudioLayout.StatusLayout, now: Date = Date(),
        language: ScreenLanguage = .en, timeZone: TimeZone = .current, region: Locale = .autoupdatingCurrent
    ) -> [String: [StreamRow]] {
        let fit = StudioLayout.statusRowsShown(items: items.count, rowCapacity: layout.rowCapacity)
        var spare = fit.more > 0 ? 0 : layout.rowCapacity - fit.shown
        let width = layout.columns.name + (layout.columns.age > 0 ? layout.columns.age + layout.columns.gap : 0)
        let text = FreshnessText(language: language, timeZone: timeZone, region: region)
        var result: [String: [StreamRow]] = [:]
        for item in items.prefix(fit.shown) {
            for stream in item.streams {
                guard spare > 0 else { break }
                guard
                    let line = text.streamCandidates(stream, paused: paused(item), now: now).first(where: {
                        StudioLayout.wrappedLineCount($0, maxWidth: width, fontSize: layout.sizes.age) <= 1
                    })
                else { continue }
                result[item.connectionId, default: []].append(
                    StreamRow(key: stream.key, text: line, overdue: stream.overdue))
                spare -= 1
            }
        }
        return result
    }

    /**
     * "4 connected · 1 failing · 1 delayed", dropping counts from the end
     * until it fits one line of `width` units at `size` (when given).
     */
    public static func footer(
        _ items: [StatusItem], language: ScreenLanguage = .en, width: Double? = nil, size: Double = 24
    ) -> String {
        var failing = 0
        var delayed = 0
        for item in items {
            switch item.status {
            case .authFailed, .outage: failing += 1
            case .stale: delayed += 1
            default: break
            }
        }
        var parts = [KitStrings.text(.statusConnected, language, items.count)]
        if failing > 0 { parts.append(KitStrings.text(.statusFailing, language, failing)) }
        if delayed > 0 { parts.append(KitStrings.text(.statusDelayed, language, delayed)) }
        while let width, parts.count > 1,
            StudioLayout.wrappedLineCount(parts.joined(separator: " · "), maxWidth: width, fontSize: size) > 1
        {
            parts.removeLast()
        }
        return parts.joined(separator: " · ")
    }
}

/**
 * Whether the dashboard on screen is still being confirmed (#739). The poll
 * confirms it every `refreshAfterSec` (200 or 304, `DeviceState.updatedAt`);
 * when none has for more than `staleAfter` refreshes, something stopped the
 * poll without a failure to show, and the screen says so with the offline
 * marker ("last update HH:MM") instead of a countdown that keeps cycling.
 */
public enum PollHealth {
    public static let staleAfter = 2.0

    /**
     * No poll has confirmed the dashboard for more than `staleAfter`
     * refreshes, counted from the last confirmation or, when later, from
     * when this run started polling (`since`): a cached dashboard's old time
     * is no reason to say "offline" at launch (#835).
     */
    public static func isStale(updatedAt: Date?, refreshAfterSec: Int, now: Date, since: Date? = nil) -> Bool {
        guard let updatedAt else { return false }
        let seconds = refreshAfterSec > 0 ? refreshAfterSec : DeviceClient.defaultRefreshAfterSeconds
        let reference = since.map { max($0, updatedAt) } ?? updatedAt
        return now.timeIntervalSince(reference) > staleAfter * Double(seconds)
    }

    /** The offline marker: the last poll failed, or none has been confirmed for too long. */
    public static func showsOffline(
        offline: Bool, updatedAt: Date?, refreshAfterSec: Int, now: Date, since: Date? = nil
    ) -> Bool {
        offline || isStale(updatedAt: updatedAt, refreshAfterSec: refreshAfterSec, now: now, since: since)
    }

    /**
     * The corner badge of a dashboard without its header (#835): the
     * header's offline text ("Offline — last update 14:05") by the same
     * rule; nil with the header (it says so there) or while the poll is
     * healthy. The web kiosk's `pollShowsOffline` is the same rule.
     */
    public static func cornerBadge(
        showHeader: Bool, offline: Bool, updatedAt: Date?, refreshAfterSec: Int, now: Date, timeZone: String,
        language: ScreenLanguage, since: Date? = nil
    ) -> String? {
        guard !showHeader,
            showsOffline(offline: offline, updatedAt: updatedAt, refreshAfterSec: refreshAfterSec, now: now, since: since)
        else { return nil }
        return TVTime.offlineMarker(updatedAt: updatedAt, timeZone: timeZone, language: language)
    }
}
