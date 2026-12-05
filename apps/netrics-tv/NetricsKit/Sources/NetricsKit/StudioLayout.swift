import Foundation

// Dashboard Studio layout and readability rules (ADR 0015, section 8), a
// port of packages/domain/src/studio-layout.ts. Both sides run the vectors in
// packages/domain/test-vectors/studio-layout.json (StudioLayoutTests), so
// keep the arithmetic in the same order as the TypeScript.
//
// Sizes are in canvas units: u = canvas height / 1080. Functions that take a
// canvas answer in canvas points; the type scale answers in units.

public enum StudioWidgetType: String, Sendable, Equatable, CaseIterable, Codable {
    case metric, line, bar, image, text, clock, table, status, compare, countdown, gauge, review, measure, items, state
    case rows

    /** Widgets with a title and resource line (bound to a metric). */
    public var isData: Bool {
        self == .metric || self == .line || self == .bar || self == .table || self == .compare
    }

    /**
     * Widgets that show a label, which labelFit checks (ADR 0019 section 2);
     * image, text and clock have none.
     */
    public var hasLabel: Bool { self != .image && self != .text && self != .clock }
}

/** A widget's cells: 0-based column and row, width and height in cells. */
public struct StudioPlacement: Sendable, Equatable, Codable {
    public var x: Int
    public var y: Int
    public var w: Int
    public var h: Int

    public init(x: Int, y: Int, w: Int, h: Int) {
        self.x = x
        self.y = y
        self.w = w
        self.h = h
    }
}

public struct StudioCanvas: Sendable, Equatable, Codable {
    public var width: Double
    public var height: Double

    public init(width: Double, height: Double) {
        self.width = width
        self.height = height
    }
}

public struct StudioRect: Sendable, Equatable, Codable {
    public var x: Double
    public var y: Double
    public var width: Double
    public var height: Double

    public init(x: Double, y: Double, width: Double, height: Double) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }
}

public struct StudioFrame: Sendable, Equatable {
    /** Canvas points per unit. */
    public var unit: Double
    /** The header band, nil without the header. */
    public var header: StudioRect?
    /** The area the 12 × 8 cells and their gaps fill. */
    public var grid: StudioRect
}

/** Text roles of a widget; see widgetTypeScale. */
public enum StudioTextRole: String, Sendable, CaseIterable, Codable {
    case any, title, resource, change, axis, body, heading, display
    case valueMin, valueMax, clockMin, clockMax, date, zone
    case cell, columnHead, operand
    case review, stars
}

public enum StudioFontWeight: String, Sendable, Codable {
    case regular, semibold, bold

    var factor: Double {
        switch self {
        case .regular: return 1
        case .semibold: return 1.05
        case .bold: return 1.08
        }
    }
}

public enum StudioTextSize: String, Sendable, Codable {
    case body, heading, display
}

public struct StudioTextSpan: Sendable, Equatable, Codable {
    public var text: String
    public var bold: Bool
    public var italic: Bool

    public init(text: String, bold: Bool, italic: Bool) {
        self.text = text
        self.bold = bold
        self.italic = italic
    }
}

public enum StudioTextBlock: Sendable, Equatable {
    case heading(level: Int, spans: [StudioTextSpan])
    case paragraph(lines: [[StudioTextSpan]])
}

public struct StudioLabelFit: Sendable, Equatable {
    public var fits: Bool
    public var titleLines: Int
    public var resourceLines: Int
}

/** How the clock shows the date: "Sat 4 Oct" or "Saturday, 4 October". */
public enum ClockDateStyle: String, Sendable, Codable {
    case short, long
}

/** The clock's sizes in units; nil for a part that is off or does not fit. */
public struct StudioClockLayout: Sendable, Equatable {
    public var time: Double
    public var date: Double?
    public var zone: Double?
    /** A part that is on does not fit. */
    public var hidden: Bool
}

public enum StudioLayout {
    public static let columns = 12
    public static let rows = 8
    public static let referenceCanvas = StudioCanvas(width: 1920, height: 1080)
    public static let headerBand = 0.07
    public static let padding = 32.0
    public static let gap = 16.0
    public static let widgetPadding = 24.0

    /** The smallest widget per type. */
    public static func minimumSize(_ type: StudioWidgetType) -> (w: Int, h: Int) {
        switch type {
        case .metric: return (3, 2)
        case .line, .bar: return (4, 3)
        case .image: return (1, 1)
        case .text, .clock: return (2, 1)
        case .table: return (4, 4)
        case .review, .measure, .rows: return (4, 3)
        case .status, .items: return (3, 3)
        case .compare: return (4, 3)
        case .countdown, .state: return (3, 2)
        case .gauge: return (3, 3)
        }
    }

    // MARK: Grid → rect

    public static func canvasUnit(_ canvas: StudioCanvas) -> Double {
        canvas.height / referenceCanvas.height
    }

    public static func frame(canvas: StudioCanvas, showHeader: Bool) -> StudioFrame {
        let unit = canvasUnit(canvas)
        let headerHeight = showHeader ? canvas.height * headerBand : 0
        let pad = padding * unit
        return StudioFrame(
            unit: unit,
            header: showHeader ? StudioRect(x: 0, y: 0, width: canvas.width, height: headerHeight) : nil,
            grid: StudioRect(
                x: pad,
                y: headerHeight + pad,
                width: canvas.width - 2 * pad,
                height: canvas.height - headerHeight - 2 * pad))
    }

    /** A widget's rect in canvas points. */
    public static func widgetRect(_ placement: StudioPlacement, canvas: StudioCanvas, showHeader: Bool) -> StudioRect {
        let frame = frame(canvas: canvas, showHeader: showHeader)
        let grid = frame.grid
        let gap = self.gap * frame.unit
        let cellWidth = (grid.width - gap * Double(columns - 1)) / Double(columns)
        let cellHeight = (grid.height - gap * Double(rows - 1)) / Double(rows)
        return StudioRect(
            x: grid.x + Double(placement.x) * (cellWidth + gap),
            y: grid.y + Double(placement.y) * (cellHeight + gap),
            width: Double(placement.w) * cellWidth + Double(placement.w - 1) * gap,
            height: Double(placement.h) * cellHeight + Double(placement.h - 1) * gap)
    }

    // MARK: Placement rules

    public static func isInsideGrid(_ p: StudioPlacement) -> Bool {
        p.x >= 0 && p.y >= 0 && p.w >= 1 && p.h >= 1 && p.x + p.w <= columns && p.y + p.h <= rows
    }

    public static func meetsMinimumSize(_ type: StudioWidgetType, _ p: StudioPlacement) -> Bool {
        let minimum = minimumSize(type)
        return p.w >= minimum.w && p.h >= minimum.h
    }

    public static func overlap(_ a: StudioPlacement, _ b: StudioPlacement) -> Bool {
        a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
    }

    /** Index pairs (i < j) of placements that overlap, in order. */
    public static func findOverlaps(_ placements: [StudioPlacement]) -> [[Int]] {
        var pairs: [[Int]] = []
        for i in placements.indices {
            for j in placements.indices where j > i && overlap(placements[i], placements[j]) {
                pairs.append([i, j])
            }
        }
        return pairs
    }

    // MARK: Type scale

    /** Minimum text sizes in units, before the theme's font scale. */
    public enum Minimum {
        public static let any = 24.0
        public static let title = 30.0
        public static let resource = 30.0
        public static let change = 28.0
        public static let axis = 24.0
        public static let body = 32.0
        public static let heading = 56.0
        public static let display = 96.0
        public static let value = 64.0
        public static let clock = 56.0
        /** The clock's zone line (ADR 0019, section 9). */
        public static let zone = 24.0
        /** Table rows (ADR 0019 section 13). */
        public static let cell = 28.0
        /** Table column heads, in caps. */
        public static let columnHead = 24.0
        /** A review's title and body (ADR 0019 section 12). */
        public static let review = 32.0
        /** A review's five stars. */
        public static let stars = 28.0
        /** A compare widget's two numbers (ADR 0019 section 10). */
        public static let operand = 48.0
    }

    /** A font scale never lowers a minimum: anything below 1 is 1. */
    public static func effectiveFontScale(_ fontScale: Double?) -> Double {
        guard let fontScale, fontScale.isFinite, fontScale > 1 else { return 1 }
        return fontScale
    }

    static func contentHeight(_ placement: StudioPlacement, showHeader: Bool) -> Double {
        widgetRect(placement, canvas: referenceCanvas, showHeader: showHeader).height - 2 * widgetPadding
    }

    /**
     * The text sizes of a widget of this type and size, in units: minimums
     * times the font scale; the value and the clock grow with the height.
     */
    public static func typeScale(
        _ type: StudioWidgetType, placement: StudioPlacement, fontScale: Double? = nil, showHeader: Bool = true
    ) -> [StudioTextRole: Double] {
        let scale = effectiveFontScale(fontScale)
        let any = Minimum.any * scale
        switch type {
        case .metric, .line, .bar:
            let share = type == .metric ? 0.36 : 0.2
            let valueMin = Minimum.value * scale
            var sizes: [StudioTextRole: Double] = [
                .any: any,
                .title: Minimum.title * scale,
                .resource: Minimum.resource * scale,
                .valueMin: valueMin,
                .valueMax: max(valueMin, contentHeight(placement, showHeader: showHeader) * share),
            ]
            if type == .metric {
                sizes[.change] = Minimum.change * scale
            } else {
                sizes[.axis] = Minimum.axis * scale
            }
            return sizes
        case .table, .measure, .rows:
            return [
                .any: any, .title: Minimum.title * scale, .resource: Minimum.resource * scale,
                .columnHead: Minimum.columnHead * scale, .cell: Minimum.cell * scale,
            ]
        case .review:
            return [
                .any: any, .title: Minimum.title * scale, .resource: Minimum.resource * scale,
                .stars: Minimum.stars * scale, .review: Minimum.review * scale,
            ]
        case .status:
            return [
                .any: any, .title: Minimum.title * scale, .resource: Minimum.resource * scale,
                .cell: Minimum.cell * scale,
            ]
        case .state:
            // A list's rows as cells; the single form's changed line in the change
            // role, its state word at least a cell and as large as fits (#875).
            return [
                .any: any, .title: Minimum.title * scale, .resource: Minimum.resource * scale,
                .cell: Minimum.cell * scale, .change: Minimum.change * scale,
            ]
        case .items:
            // Each item's title in the body role, its subtitle and time as cells (#810).
            return [
                .any: any, .title: Minimum.title * scale, .resource: Minimum.resource * scale,
                .body: Minimum.body * scale, .cell: Minimum.cell * scale,
            ]
        case .compare:
            // The ratio is the value (ADR 0019 section 10).
            let valueMin = Minimum.value * scale
            return [
                .any: any,
                .title: Minimum.title * scale,
                .resource: Minimum.resource * scale,
                .change: Minimum.change * scale,
                .operand: Minimum.operand * scale,
                .valueMin: valueMin,
                .valueMax: max(valueMin, contentHeight(placement, showHeader: showHeader) * 0.3),
            ]
        case .countdown:
            // ADR 0019 section 8: numbers in the value role, unit letters in
            // the change role, the text when reached at heading size.
            let valueMin = Minimum.value * scale
            return [
                .any: any, .title: Minimum.title * scale, .resource: Minimum.resource * scale,
                .change: Minimum.change * scale, .heading: Minimum.heading * scale, .valueMin: valueMin,
                .valueMax: max(valueMin, contentHeight(placement, showHeader: showHeader) * 0.6),
            ]
        case .gauge:
            // The value sits inside the ring, which gaugeLayout sizes.
            let valueMin = Minimum.value * scale
            return [
                .any: any, .title: Minimum.title * scale, .resource: Minimum.resource * scale,
                .change: Minimum.change * scale, .valueMin: valueMin,
                .valueMax: max(valueMin, contentHeight(placement, showHeader: showHeader) * 0.36),
            ]
        case .image:
            return [.any: any]
        case .text:
            return [
                .any: any, .body: Minimum.body * scale, .heading: Minimum.heading * scale,
                .display: Minimum.display * scale,
            ]
        case .clock:
            let clockMin = Minimum.clock * scale
            return [
                .any: any,
                .clockMin: clockMin,
                .clockMax: max(clockMin, contentHeight(placement, showHeader: showHeader) * 0.6),
                .date: Minimum.title * scale,
                .zone: Minimum.zone * scale,
            ]
        }
    }

    /** A text widget's paragraph and heading sizes in units. */
    public static func textWidgetSizes(_ size: StudioTextSize, fontScale: Double? = nil)
        -> (paragraph: Double, heading1: Double, heading2: Double)
    {
        let scale = effectiveFontScale(fontScale)
        let base: Double
        switch size {
        case .body: base = Minimum.body
        case .heading: base = Minimum.heading
        case .display: base = Minimum.display
        }
        let paragraph = base * scale
        return (paragraph, max(paragraph * 1.5, Minimum.heading * scale), max(paragraph * 1.25, 40 * scale))
    }

    // MARK: Text measurement (conservative)

    static let narrow = Set("iljI|!.,:;'`".unicodeScalars)
    static let semiNarrow = Set("ftr()[]{}/\\-".unicodeScalars)
    static let wide = Set("MWmw@%&—".unicodeScalars)

    /** A glyph's advance in em, on the wide side; unknown ones a full em. */
    public static func glyphEm(_ scalar: Unicode.Scalar) -> Double {
        if scalar == " " { return 0.3 }
        if narrow.contains(scalar) { return 0.32 }
        if semiNarrow.contains(scalar) { return 0.42 }
        if wide.contains(scalar) { return 0.95 }
        switch scalar.value {
        case 0x41...0x5A: return 0.72
        case 0x30...0x39: return 0.62
        case 0x61...0x7A: return 0.6
        case 0x21...0x7E: return 0.6
        default: return 1
        }
    }

    /** Estimated width of one line of text, per Unicode code point. */
    public static func estimateTextWidth(_ text: String, fontSize: Double, weight: StudioFontWeight = .regular) -> Double {
        var em = 0.0
        for scalar in text.unicodeScalars {
            em += glyphEm(scalar)
        }
        return em * fontSize * weight.factor
    }

    /** Lines the text takes wrapped greedily at spaces; long words break. */
    public static func wrappedLineCount(
        _ text: String, maxWidth: Double, fontSize: Double, weight: StudioFontWeight = .regular,
        widthOf: ((String, Double, StudioFontWeight) -> Double)? = nil
    ) -> Int {
        let widthOf = widthOf ?? { estimateTextWidth($0, fontSize: $1, weight: $2) }
        // Split at U+0020 by code point, as the TypeScript does.
        let words = text.unicodeScalars.split(separator: " ", omittingEmptySubsequences: true)
            .map { String(String.UnicodeScalarView($0)) }
        let space = widthOf(" ", fontSize, weight)
        var lines = 0
        var current = 0.0
        var empty = true
        for word in words {
            let width = widthOf(word, fontSize, weight)
            if !empty && current + space + width <= maxWidth {
                current = current + space + width
                continue
            }
            if !empty {
                lines += 1
                current = 0
                empty = true
            }
            if width <= maxWidth {
                current = width
                empty = false
                continue
            }
            for scalar in word.unicodeScalars {
                let charWidth = widthOf(String(scalar), fontSize, weight)
                if !empty && current + charWidth > maxWidth {
                    lines += 1
                    current = 0
                }
                current = current + charWidth
                empty = false
            }
        }
        if !empty { lines += 1 }
        return lines
    }

    /**
     * The largest size from max down to min at which the text fits on one
     * line, or nil (then a value switches to its compact form).
     */
    public static func fitTextSize(
        _ text: String, maxWidth: Double, min: Double, max: Double, weight: StudioFontWeight = .regular
    ) -> Double? {
        let widthAtOne = estimateTextWidth(text, fontSize: 1, weight: weight)
        let size = widthAtOne > 0 ? Swift.min(max, maxWidth / widthAtOne) : max
        return size >= min ? size : nil
    }

    // MARK: Clock (ADR 0019, section 9; clockLayout in the domain)

    /** The widest date of each style in English and German (CLOCK_DATE_SAMPLES). */
    public static func clockDateSample(_ style: ClockDateStyle) -> String {
        style == .long ? "Donnerstag, 10. September" : "Mo., 16. März"
    }

    static let zoneOffsetSample = "UTC\u{2212}00:00"

    /** "Buenos Aires" for "America/Argentina/Buenos_Aires"; nil for "UTC", "Etc/GMT+3". */
    public static func zoneCity(_ timeZone: String) -> String? {
        if timeZone.hasPrefix("Etc/") || !timeZone.contains("/") { return nil }
        let last = timeZone.split(separator: "/", omittingEmptySubsequences: false).last.map(String.init) ?? ""
        let city = last.replacingOccurrences(of: "_", with: " ").trimmingCharacters(in: .whitespaces)
        return city.isEmpty ? nil : city
    }

    /** The zone's offset from UTC in minutes at the date; nil for an unknown zone. */
    public static func zoneOffsetMinutes(_ timeZone: String, at date: Date) -> Int? {
        guard let zone = TimeZone(identifier: timeZone) else { return nil }
        return Int((Double(zone.secondsFromGMT(for: date)) / 60).rounded())
    }

    /** "UTC+2", "UTC+5:30", "UTC−3", "UTC". */
    public static func formatUtcOffset(_ minutes: Int) -> String {
        if minutes == 0 { return "UTC" }
        let sign = minutes > 0 ? "+" : "\u{2212}"
        let total = abs(minutes)
        let rest = total % 60
        return "UTC\(sign)\(total / 60)" + (rest == 0 ? "" : ":" + (rest < 10 ? "0\(rest)" : "\(rest)"))
    }

    /** The clock's zone line: "Berlin · UTC+2", "UTC" for Etc/UTC. */
    public static func zoneLabel(_ timeZone: String, at date: Date) -> String {
        let city = zoneCity(timeZone)
        guard let minutes = zoneOffsetMinutes(timeZone, at: date) else { return city ?? timeZone }
        let offset = formatUtcOffset(minutes)
        return city.map { "\($0) \u{00B7} \(offset)" } ?? offset
    }

    /** The widest zone line of the zone, for the fit. */
    public static func zoneLabelSample(_ timeZone: String) -> String {
        zoneCity(timeZone).map { "\($0) \u{00B7} \(zoneOffsetSample)" } ?? zoneOffsetSample
    }

    /**
     * The clock's content: the time at least 56 units and as large as fits,
     * the date (30, down to 24 for its widest sample) and the zone line
     * (24); when lines do not fit, the zone line goes first, then the date.
     */
    public static func clockLayout(
        placement: StudioPlacement, box: (width: Double, height: Double), fontScale: Double? = nil,
        showHeader: Bool = true, time: String, showDate: Bool, dateStyle: ClockDateStyle, zone: String?
    ) -> StudioClockLayout {
        let scale = effectiveFontScale(fontScale)
        let sizes = typeScale(.clock, placement: placement, fontScale: scale, showHeader: showHeader)
        let timeMin = sizes[.clockMin]!
        let dateSize = showDate
            ? fitTextSize(clockDateSample(dateStyle), maxWidth: box.width, min: sizes[.any]!, max: sizes[.date]!)
            : nil
        let zoneSize: Double? = zone.flatMap {
            estimateTextWidth(zoneLabelSample($0), fontSize: sizes[.zone]!) <= box.width ? sizes[.zone]! : nil
        }
        func linesHeight(_ date: Bool, _ zone: Bool) -> Double {
            (date ? (dateSize ?? 0) * 1.15 : 0) + (zone ? (zoneSize ?? 0) * 1.15 : 0)
        }
        func fits(_ date: Bool, _ zone: Bool) -> Bool {
            (!date || dateSize != nil) && (!zone || zoneSize != nil) && timeMin + linesHeight(date, zone) <= box.height
        }
        let wantZone = zone != nil
        let candidates: [(Bool, Bool)] = [(showDate, wantZone), (showDate, false), (false, false)]
        let chosen = candidates.first { fits($0.0, $0.1) } ?? (false, false)
        let used = linesHeight(chosen.0, chosen.1)
        let maximum = Swift.max(timeMin, Swift.min(sizes[.clockMax]!, box.height - used))
        // Widest digits, so the size does not change from minute to minute.
        let sample = String(time.map { $0.isASCII && $0.isNumber ? "0" : $0 })
        let size = fitTextSize(sample, maxWidth: box.width, min: timeMin, max: maximum, weight: .semibold) ?? timeMin
        return StudioClockLayout(
            time: size, date: chosen.0 ? dateSize : nil, zone: chosen.1 ? zoneSize : nil,
            hidden: chosen.0 != showDate || chosen.1 != wantZone)
    }

    // MARK: Label fit

    public static let labelMaxLines = 2

    /** "Downloads · Wurfel" → ("Downloads", "Wurfel"); otherwise all title. */
    public static func labelParts(_ label: String) -> (title: String, resource: String?) {
        let units = Array(label.utf16)
        let separator = Array(" · ".utf16)
        guard let at = indexOf(separator, in: units, from: 0) else { return (label, nil) }
        let title = trimWhitespace(string(units[0..<at]))
        let resource = trimWhitespace(string(units[(at + separator.count)...]))
        if title.isEmpty || resource.isEmpty { return (label, nil) }
        return (title, resource)
    }

    static func trimWhitespace(_ text: String) -> String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /**
     * How a data widget's label wraps (title and resource line) at the
     * format's reference canvas (1080p at 16x9, the default). A stretched
     * screen only ever gives a cell more room than the reference (ADR 0017,
     * section 2).
     */
    public static func labelFit(
        _ label: String, type: StudioWidgetType, w: Int, h: Int, fontScale: Double? = nil,
        format: ScreenFormat = .widescreen
    ) -> StudioLabelFit {
        guard type.hasLabel else { return StudioLabelFit(fits: true, titleLines: 0, resourceLines: 0) }
        let scale = effectiveFontScale(fontScale)
        let rect = placementRect(
            StudioPlacement(x: 0, y: 0, w: w, h: h),
            frame: screenFrame(screen: format.spec.reference, format: format, showHeader: true))
        let width = rect.width - 2 * widgetPadding
        let parts = labelParts(label)
        let titleLines = wrappedLineCount(
            parts.title, maxWidth: width, fontSize: Minimum.title * scale, weight: .semibold)
        let resourceLines = parts.resource.map {
            wrappedLineCount($0, maxWidth: width, fontSize: Minimum.resource * scale, weight: .semibold)
        } ?? 0
        return StudioLabelFit(
            fits: titleLines <= labelMaxLines && resourceLines <= labelMaxLines,
            titleLines: titleLines,
            resourceLines: resourceLines)
    }

    /** Whether the widget shows its label without truncating it. */
    public static func fits(
        _ label: String, type: StudioWidgetType, w: Int, h: Int, fontScale: Double? = nil,
        format: ScreenFormat = .widescreen
    ) -> Bool {
        labelFit(label, type: type, w: w, h: h, fontScale: fontScale, format: format).fits
    }

    // MARK: Table (ADR 0019 section 6)

    /** Line height of a table's text, as STUDIO_LINE_HEIGHT. */
    static let tableLineHeight = 1.15

    /** A table's spacing in units. */
    public enum TableSpacing {
        /** Between the label, the subtitle, the column heads and the footer. */
        public static let stack = 8.0
        /** Above every row: the row pitch is the cell line plus this. */
        public static let rowGap = 12.0
        /** Between the label, value and change columns. */
        public static let columnGap = 16.0
    }

    /** The widest change the Δ column reserves room for. */
    public static let tableChangeSample = "+999 %"

    /** Below this share of the width the value column goes compact. */
    public static let tableMinLabelShare = 0.4

    public struct TableValueText: Sendable, Equatable {
        public var full: String
        public var compact: String
        public init(full: String, compact: String) {
            self.full = full
            self.compact = compact
        }
    }

    public struct TableSizes: Sendable, Equatable {
        public var title: Double
        public var resource: Double
        public var subtitle: Double
        public var columnHead: Double
        public var cell: Double
        public var cellMin: Double
    }

    public struct TableColumns: Sendable, Equatable {
        public var label: Double
        public var value: Double
        public var change: Double
        public var gap: Double
    }

    public struct TableLayout: Sendable, Equatable {
        public var sizes: TableSizes
        public var titleLines: Int
        public var resourceLines: Int
        public var headHeight: Double
        public var footerHeight: Double
        public var rowPitch: Double
        public var rowCapacity: Int
        public var columns: TableColumns
        public var compact: Bool
    }

    /**
     * A table widget's layout (tableLayout in the TypeScript): label,
     * subtitle, column heads, rows and footer in a content box in units.
     */
    public static func tableLayout(
        label: String, width inputWidth: Double, height: Double, fontScale: Double? = nil,
        values: [TableValueText] = [], showChange: Bool = true
    ) -> TableLayout {
        let scale = effectiveFontScale(fontScale)
        let sizes = TableSizes(
            title: Minimum.title * scale,
            resource: Minimum.resource * scale,
            subtitle: Minimum.any * scale,
            columnHead: Minimum.columnHead * scale,
            cell: Minimum.cell * scale,
            cellMin: Minimum.any * scale)
        let width = Swift.max(0, inputWidth)
        let parts = labelParts(label)
        let titleLines = Swift.min(
            labelMaxLines,
            Swift.max(1, wrappedLineCount(parts.title, maxWidth: width, fontSize: sizes.title, weight: .semibold)))
        let resourceLines = parts.resource.map {
            Swift.min(
                labelMaxLines,
                Swift.max(1, wrappedLineCount($0, maxWidth: width, fontSize: sizes.resource, weight: .semibold)))
        } ?? 0
        let headHeight =
            Double(titleLines) * sizes.title * tableLineHeight
            + Double(resourceLines) * sizes.resource * tableLineHeight
            + TableSpacing.stack
            + sizes.subtitle * tableLineHeight
            + TableSpacing.stack
            + sizes.columnHead * tableLineHeight
        let footerHeight = TableSpacing.stack + sizes.subtitle * tableLineHeight
        let rowPitch = sizes.cell * tableLineHeight + TableSpacing.rowGap
        let rowCapacity = Swift.max(0, Int(((height - headHeight - footerHeight) / rowPitch).rounded(.down)))

        let gap = TableSpacing.columnGap
        let change = showChange ? estimateTextWidth(tableChangeSample, fontSize: sizes.cell, weight: .semibold) : 0
        func widest(_ compactForm: Bool) -> Double {
            var result = 0.0
            for entry in values {
                let text = compactForm ? entry.compact : entry.full
                result = Swift.max(result, estimateTextWidth(text, fontSize: sizes.cell, weight: .semibold))
            }
            return result
        }
        func reserved(_ value: Double) -> Double {
            value + gap + (change > 0 ? change + gap : 0)
        }
        var value = widest(false)
        var compact = false
        if width - reserved(value) < width * tableMinLabelShare {
            let compactWidth = widest(true)
            if compactWidth < value {
                value = compactWidth
                compact = true
            }
        }
        return TableLayout(
            sizes: sizes, titleLines: titleLines, resourceLines: resourceLines, headHeight: headHeight,
            footerHeight: footerHeight, rowPitch: rowPitch, rowCapacity: rowCapacity,
            columns: TableColumns(label: Swift.max(0, width - reserved(value)), value: value, change: change, gap: gap),
            compact: compact)
    }

    /** Rows a table shows: its limit, its rows and the room, whichever is least. */
    public static func tableRowsShown(limit: Int, rows: Int, rowCapacity: Int) -> Int {
        Swift.max(0, Swift.min(limit, rows, rowCapacity))
    }

    // MARK: Measure table (#768)

    /** A measure widget's sizes in units (MEASURE_TABLE_METRICS in the TypeScript). */
    public enum MeasureTableMetrics {
        public static let title = 36.0
        public static let gap = 12.0
        public static let cell = 28.0
        public static let cellPadding = 20.0
        public static let border = 0.0
        public static let footer = 24.0
        public static let lineHeight = 1.15
        public static let freshnessLineHeight = 1.3
    }

    /** The footer lines the readability estimate keeps room for; nil is the freshness line. */
    public static let measureTableFooterSamples: [String?] = ["20 von 200 Gruppen werden angezeigt.", nil]
    /** A row label as long as it commonly is (MEASURE_TABLE_CELL_SAMPLE). */
    public static let measureTableCellSample = "Apple App Store"

    /// The characters of a measure table's text and their widths in em,
    /// regular and semibold, per renderer (MEASURE_GLYPH_CHARS and
    /// MEASURE_GLYPH_EMS in the TypeScript): IBM Plex Sans on the web, the
    /// system font here (tabular digits, at the drawn sizes, plus 0.5 % for
    /// the few pairs kerning widens), rounded up. `TVSmall` is the system
    /// font at 17 pt, the smallest of its optical sizes, with the same
    /// 0.5 % (#780).
    public static let measureGlyphChars: String = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ·★€£¥–—…’‘“”•"
    public static let measureGlyphEmsWebRegular: [Double] = [
        0.236, 0.284, 0.419, 0.713, 0.598, 0.927, 0.694, 0.242, 0.335, 0.335,
        0.45, 0.6, 0.272, 0.399, 0.272, 0.383, 0.6, 0.6, 0.6, 0.6,
        0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.292, 0.292, 0.6, 0.6,
        0.6, 0.477, 0.891, 0.641, 0.653, 0.621, 0.671, 0.583, 0.559, 0.695,
        0.707, 0.4, 0.51, 0.634, 0.501, 0.812, 0.707, 0.708, 0.606, 0.708,
        0.64, 0.581, 0.572, 0.678, 0.609, 0.891, 0.613, 0.593, 0.58, 0.317,
        0.383, 0.317, 0.6, 0.565, 0.6, 0.534, 0.58, 0.504, 0.58, 0.549,
        0.324, 0.528, 0.568, 0.25, 0.25, 0.527, 0.272, 0.873, 0.568, 0.56,
        0.58, 0.58, 0.367, 0.487, 0.351, 0.568, 0.492, 0.768, 0.508, 0.499,
        0.464, 0.343, 0.314, 0.343, 0.6, 0.641, 0.641, 0.641, 0.641, 0.641,
        0.641, 0.907, 0.621, 0.583, 0.583, 0.583, 0.583, 0.4, 0.4, 0.4,
        0.4, 0.674, 0.707, 0.708, 0.708, 0.708, 0.708, 0.708, 0.708, 0.678,
        0.678, 0.678, 0.678, 0.593, 0.606, 0.64, 0.534, 0.534, 0.534, 0.534,
        0.534, 0.534, 0.864, 0.504, 0.549, 0.549, 0.549, 0.549, 0.25, 0.25,
        0.25, 0.25, 0.555, 0.568, 0.56, 0.56, 0.56, 0.56, 0.56, 0.568,
        0.568, 0.568, 0.568, 0.568, 0.499, 0.58, 0.499, 0.326, 1.016, 0.625,
        0.595, 0.605, 0.588, 0.78, 0.803, 0.273, 0.273, 0.475, 0.474, 0.396,
    ]
    public static let measureGlyphEmsWebSemibold: [Double] = [
        0.236, 0.31, 0.472, 0.656, 0.601, 0.961, 0.714, 0.261, 0.338, 0.338,
        0.557, 0.6, 0.299, 0.402, 0.299, 0.438, 0.6, 0.6, 0.6, 0.6,
        0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.319, 0.319, 0.6, 0.6,
        0.6, 0.494, 0.9, 0.673, 0.663, 0.643, 0.69, 0.6, 0.578, 0.712,
        0.719, 0.423, 0.545, 0.678, 0.522, 0.817, 0.719, 0.713, 0.642, 0.713,
        0.664, 0.612, 0.581, 0.69, 0.638, 0.949, 0.656, 0.633, 0.6, 0.329,
        0.438, 0.329, 0.6, 0.559, 0.6, 0.559, 0.6, 0.513, 0.6, 0.559,
        0.351, 0.545, 0.588, 0.276, 0.276, 0.563, 0.294, 0.888, 0.588, 0.563,
        0.6, 0.6, 0.394, 0.499, 0.374, 0.588, 0.525, 0.82, 0.545, 0.524,
        0.503, 0.364, 0.377, 0.364, 0.6, 0.673, 0.673, 0.673, 0.673, 0.673,
        0.673, 0.951, 0.643, 0.6, 0.6, 0.6, 0.6, 0.423, 0.423, 0.423,
        0.423, 0.694, 0.719, 0.713, 0.713, 0.713, 0.713, 0.713, 0.713, 0.69,
        0.69, 0.69, 0.69, 0.633, 0.642, 0.677, 0.559, 0.559, 0.559, 0.559,
        0.559, 0.559, 0.864, 0.513, 0.559, 0.559, 0.559, 0.559, 0.276, 0.276,
        0.276, 0.276, 0.589, 0.588, 0.563, 0.563, 0.563, 0.563, 0.563, 0.571,
        0.588, 0.588, 0.588, 0.588, 0.524, 0.6, 0.524, 0.349, 1.035, 0.627,
        0.586, 0.637, 0.588, 0.78, 0.87, 0.293, 0.293, 0.518, 0.518, 0.42,
    ]
    public static let measureGlyphEmsTVRegular: [Double] = [
        0.223, 0.282, 0.422, 0.622, 0.622, 0.837, 0.687, 0.269, 0.338, 0.338,
        0.419, 0.622, 0.234, 0.445, 0.234, 0.295, 0.622, 0.622, 0.622, 0.622,
        0.622, 0.622, 0.622, 0.622, 0.622, 0.622, 0.234, 0.234, 0.622, 0.622,
        0.622, 0.506, 0.893, 0.653, 0.622, 0.704, 0.696, 0.569, 0.545, 0.724,
        0.717, 0.24, 0.512, 0.618, 0.541, 0.849, 0.717, 0.749, 0.595, 0.749,
        0.616, 0.61, 0.598, 0.714, 0.648, 0.943, 0.652, 0.63, 0.634, 0.338,
        0.295, 0.338, 0.622, 0.544, 0.517, 0.519, 0.571, 0.518, 0.571, 0.529,
        0.319, 0.566, 0.556, 0.221, 0.22, 0.502, 0.219, 0.823, 0.544, 0.548,
        0.567, 0.566, 0.326, 0.482, 0.318, 0.544, 0.5, 0.733, 0.485, 0.503,
        0.487, 0.338, 0.231, 0.338, 0.622, 0.653, 0.653, 0.653, 0.653, 0.653,
        0.653, 0.963, 0.704, 0.569, 0.569, 0.569, 0.569, 0.24, 0.24, 0.24,
        0.24, 0.719, 0.717, 0.749, 0.749, 0.749, 0.749, 0.749, 0.747, 0.714,
        0.714, 0.714, 0.714, 0.63, 0.619, 0.56, 0.519, 0.519, 0.519, 0.519,
        0.519, 0.519, 0.856, 0.518, 0.529, 0.529, 0.529, 0.529, 0.221, 0.221,
        0.221, 0.221, 0.558, 0.544, 0.548, 0.548, 0.548, 0.548, 0.548, 0.548,
        0.544, 0.544, 0.544, 0.544, 0.503, 0.567, 0.503, 0.234, 1.035, 0.622,
        0.622, 0.622, 0.544, 0.849, 0.637, 0.234, 0.234, 0.386, 0.386, 0.445,
    ]
    public static let measureGlyphEmsTVSemibold: [Double] = [
        0.217, 0.314, 0.46, 0.643, 0.649, 0.892, 0.707, 0.281, 0.376, 0.376,
        0.448, 0.649, 0.254, 0.453, 0.254, 0.31, 0.649, 0.649, 0.649, 0.649,
        0.649, 0.649, 0.649, 0.649, 0.649, 0.649, 0.254, 0.254, 0.649, 0.649,
        0.649, 0.534, 0.901, 0.689, 0.644, 0.72, 0.71, 0.582, 0.558, 0.737,
        0.736, 0.265, 0.552, 0.651, 0.553, 0.869, 0.727, 0.763, 0.62, 0.763,
        0.642, 0.635, 0.611, 0.721, 0.678, 0.969, 0.684, 0.663, 0.643, 0.376,
        0.31, 0.376, 0.649, 0.575, 0.517, 0.547, 0.598, 0.546, 0.597, 0.556,
        0.353, 0.594, 0.585, 0.243, 0.243, 0.536, 0.244, 0.861, 0.575, 0.574,
        0.594, 0.594, 0.362, 0.513, 0.351, 0.575, 0.528, 0.781, 0.523, 0.536,
        0.509, 0.376, 0.248, 0.376, 0.649, 0.689, 0.689, 0.689, 0.689, 0.689,
        0.689, 0.986, 0.72, 0.582, 0.582, 0.582, 0.582, 0.265, 0.265, 0.265,
        0.265, 0.73, 0.727, 0.763, 0.763, 0.763, 0.763, 0.763, 0.759, 0.721,
        0.721, 0.721, 0.721, 0.663, 0.649, 0.612, 0.547, 0.547, 0.547, 0.547,
        0.547, 0.547, 0.882, 0.546, 0.556, 0.556, 0.556, 0.556, 0.243, 0.243,
        0.243, 0.243, 0.582, 0.575, 0.574, 0.574, 0.574, 0.574, 0.574, 0.574,
        0.575, 0.575, 0.575, 0.575, 0.536, 0.594, 0.536, 0.254, 1.053, 0.649,
        0.649, 0.649, 0.575, 0.869, 0.701, 0.254, 0.254, 0.43, 0.43, 0.453,
    ]
    public static let measureGlyphEmsTVSmallRegular: [Double] = [
        0.258, 0.288, 0.455, 0.608, 0.608, 0.905, 0.69, 0.273, 0.359, 0.359,
        0.449, 0.608, 0.273, 0.449, 0.273, 0.281, 0.608, 0.608, 0.608, 0.608,
        0.608, 0.608, 0.608, 0.608, 0.608, 0.608, 0.273, 0.273, 0.608, 0.608,
        0.608, 0.49, 0.898, 0.652, 0.635, 0.694, 0.705, 0.574, 0.55, 0.725,
        0.721, 0.244, 0.516, 0.637, 0.546, 0.853, 0.721, 0.75, 0.613, 0.75,
        0.632, 0.615, 0.612, 0.716, 0.652, 0.948, 0.657, 0.634, 0.64, 0.359,
        0.281, 0.359, 0.608, 0.561, 0.477, 0.529, 0.592, 0.537, 0.592, 0.549,
        0.339, 0.587, 0.566, 0.223, 0.223, 0.521, 0.229, 0.849, 0.561, 0.569,
        0.588, 0.587, 0.358, 0.501, 0.34, 0.561, 0.52, 0.753, 0.502, 0.521,
        0.517, 0.359, 0.235, 0.359, 0.608, 0.652, 0.652, 0.652, 0.652, 0.652,
        0.652, 0.94, 0.694, 0.574, 0.574, 0.574, 0.574, 0.244, 0.244, 0.244,
        0.244, 0.735, 0.721, 0.75, 0.75, 0.75, 0.75, 0.75, 0.747, 0.716,
        0.716, 0.716, 0.716, 0.634, 0.603, 0.6, 0.529, 0.529, 0.529, 0.529,
        0.529, 0.529, 0.882, 0.537, 0.549, 0.549, 0.549, 0.549, 0.223, 0.223,
        0.223, 0.223, 0.56, 0.561, 0.569, 0.569, 0.569, 0.569, 0.569, 0.569,
        0.561, 0.561, 0.561, 0.561, 0.521, 0.588, 0.521, 0.273, 0.996, 0.608,
        0.608, 0.608, 0.561, 0.853, 0.784, 0.273, 0.273, 0.436, 0.436, 0.449,
    ]
    public static let measureGlyphEmsTVSmallSemibold: [Double] = [
        0.243, 0.316, 0.513, 0.634, 0.634, 0.975, 0.711, 0.306, 0.389, 0.389,
        0.457, 0.634, 0.306, 0.457, 0.306, 0.3, 0.634, 0.634, 0.634, 0.634,
        0.634, 0.634, 0.634, 0.634, 0.634, 0.634, 0.306, 0.306, 0.634, 0.634,
        0.634, 0.519, 0.903, 0.689, 0.658, 0.711, 0.718, 0.59, 0.566, 0.734,
        0.747, 0.276, 0.556, 0.669, 0.563, 0.874, 0.737, 0.76, 0.638, 0.76,
        0.658, 0.639, 0.629, 0.731, 0.682, 0.974, 0.689, 0.667, 0.649, 0.389,
        0.3, 0.389, 0.634, 0.589, 0.477, 0.554, 0.616, 0.555, 0.616, 0.568,
        0.368, 0.61, 0.594, 0.249, 0.248, 0.558, 0.256, 0.889, 0.589, 0.587,
        0.612, 0.612, 0.392, 0.528, 0.371, 0.589, 0.546, 0.8, 0.538, 0.555,
        0.534, 0.389, 0.261, 0.389, 0.634, 0.689, 0.689, 0.689, 0.689, 0.689,
        0.689, 0.969, 0.711, 0.59, 0.59, 0.59, 0.59, 0.276, 0.276, 0.276,
        0.276, 0.747, 0.737, 0.76, 0.76, 0.76, 0.76, 0.76, 0.756, 0.731,
        0.731, 0.731, 0.731, 0.667, 0.634, 0.638, 0.554, 0.554, 0.554, 0.554,
        0.554, 0.554, 0.896, 0.555, 0.568, 0.568, 0.568, 0.568, 0.249, 0.249,
        0.249, 0.249, 0.585, 0.589, 0.587, 0.587, 0.587, 0.587, 0.587, 0.587,
        0.589, 0.589, 0.589, 0.589, 0.555, 0.612, 0.555, 0.306, 1.014, 0.653,
        0.634, 0.634, 0.589, 0.874, 0.879, 0.306, 0.306, 0.496, 0.496, 0.457,
    ]

    /// The system font below 24 pt (MEASURE_TV_SMALL_SIZES in the
    /// TypeScript, #780), where iPad and iPhone draw (a unit is less than a
    /// point there): points, blend and tracking, read linearly between two
    /// rows; under the first row, the first row. A glyph is then
    /// `small + blend × (tv − small) + tracking` em wide: the font's optical
    /// size runs from its 17 pt design to its 28 pt one, and under 17 pt
    /// every glyph is tracked wider by the same amount. From 24 pt, the TV
    /// table alone.
    public static let measureTVSmallSizes: [[Double]] = [
        [6, 0, 0.0665], [7, 0, 0.0595], [8, 0, 0.0515], [9, 0, 0.0445], [10, 0, 0.038], [11, 0, 0.032],
        [12, 0, 0.026], [13, 0, 0.0205], [14, 0, 0.0155], [15, 0, 0.0105], [16, 0, 0.0065], [17, 0, 0.0005],
        [19, 0.0909, -0.001], [20, 0.2363, -0.005], [24, 0.8182, -0.003],
    ]

    /// Whose text a measure table counts (MeasureFont in the TypeScript).
    public enum MeasureFont: String, Sendable { case web, tv, any }

    private static func glyphs(_ ems: [Double]) -> [Unicode.Scalar: Double] {
        Dictionary(uniqueKeysWithValues: zip(measureGlyphChars.unicodeScalars, ems))
    }
    private static let webRegular = glyphs(measureGlyphEmsWebRegular)
    private static let webSemibold = glyphs(measureGlyphEmsWebSemibold)
    private static let tvRegular = glyphs(measureGlyphEmsTVRegular)
    private static let tvSemibold = glyphs(measureGlyphEmsTVSemibold)
    private static let tvSmallRegular = glyphs(measureGlyphEmsTVSmallRegular)
    private static let tvSmallSemibold = glyphs(measureGlyphEmsTVSmallSemibold)

    /// Points per unit a fit counts with (default 1, see `points`).
    private static func measurePoints(_ points: Double?) -> Double {
        points.flatMap { $0.isFinite && $0 > 0 ? $0 : nil } ?? 1
    }

    /// The system font's blend and tracking at a size in points
    /// (measureTVSmallSizes); nil from 24 pt, where the TV table alone counts.
    private static func measureTVSmallSize(_ points: Double) -> (blend: Double, tracking: Double)? {
        let rows = measureTVSmallSizes
        guard points < rows[rows.count - 1][0] else { return nil }
        if points <= rows[0][0] { return (rows[0][1], rows[0][2]) }
        let next = rows.firstIndex { points <= $0[0] }!
        let from = rows[next - 1], to = rows[next]
        let share = (points - from[0]) / (to[0] - from[0])
        return (from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share)
    }

    /// A measure table's text width in units (measureTextWidth in the
    /// TypeScript). `points`: the points a unit is drawn at (default 1, a
    /// TV); iPad and iPhone pass their smaller unit, and the system font is
    /// counted as wide as it draws at that size (#780).
    public static func measureTextWidth(
        _ text: String, fontSize: Double, weight: StudioFontWeight = .regular, font: MeasureFont = .any,
        points: Double? = nil
    ) -> Double {
        let tables: ([Unicode.Scalar: Double], [Unicode.Scalar: Double], [Unicode.Scalar: Double])? =
            switch weight {
            case .regular: (webRegular, tvRegular, tvSmallRegular)
            case .semibold: (webSemibold, tvSemibold, tvSmallSemibold)
            default: nil
            }
        let small = font == .web || tables == nil ? nil : measureTVSmallSize(fontSize * measurePoints(points))
        return text.unicodeScalars.reduce(0) { width, scalar in
            guard let tables, let web = tables.0[scalar], let large = tables.1[scalar] else {
                return width + estimateTextWidth(String(scalar), fontSize: fontSize, weight: weight)
            }
            var tv = large
            if let small, let little = tables.2[scalar] {
                tv = little + small.blend * (large - little) + small.tracking
            }
            let em =
                switch font {
                case .web: web
                case .tv: tv
                case .any: Swift.max(web, tv)
                }
            return width + em * fontSize
        }
    }

    public struct MeasureTableLayout: Sendable, Equatable {
        public var titleLines: Int
        public var headLines: Int
        public var rowLines: Int
        public var fixedHeight: Double
        public var rowPitch: Double
        public var rowCapacity: Int
    }

    /**
     * A measure table's column widths in units, padding included
     * (measureTableColumnWidths in the TypeScript, #780): an even share
     * each, unless a column head has a word wider than that. Then, where
     * every head's widest word fits the box side by side, such a column is
     * as wide as its widest word needs and the others share the rest
     * evenly, so no head breaks inside a word. Where even that does not
     * fit, the shares stay even and a word breaks: nothing is ever cut.
     */
    public static func measureTableColumnWidths(
        width inputWidth: Double, columns: [String], fontScale: Double? = nil, pixel: Double? = nil,
        font: MeasureFont = .any, points: Double? = nil
    ) -> [Double] {
        let count = columns.count
        if count == 0 { return [] }
        let m = MeasureTableMetrics.self
        let width = Swift.max(0, inputWidth)
        let cell = m.cell * effectiveFontScale(fontScale)
        let side = m.cellPadding + measurePixel(pixel)
        let even = width / Double(count)
        // What each column needs for its head's widest word, padding included.
        let needs = columns.map { head in
            head.unicodeScalars.split(separator: " ", omittingEmptySubsequences: false)
                .map {
                    measureTextWidth(
                        String(String.UnicodeScalarView($0)), fontSize: cell, weight: .semibold, font: font,
                        points: points)
                }
                .reduce(0) { Swift.max($0, $1) } + side
        }
        if needs.allSatisfy({ $0 <= even + 1e-9 }) || needs.reduce(0, +) > width + 1e-9 {
            return needs.map { _ in even }
        }
        // Columns that need more than a share take what they need; the
        // others share the rest, which may put another column over its share.
        var wide: [Int] = []
        var share = even
        while true {
            let taken = wide.reduce(0) { $0 + needs[$1] }
            share = (width - taken) / Double(count - wide.count)
            guard let over = needs.indices.first(where: { !wide.contains($0) && needs[$0] > share + 1e-9 }) else {
                break
            }
            wide.append(over)
        }
        return needs.indices.map { wide.contains($0) ? needs[$0] : share }
    }

    /// Units per screen pixel a line keeps room for (default 1).
    private static func measurePixel(_ pixel: Double?) -> Double {
        pixel.flatMap { $0.isFinite && $0 > 0 ? $0 : nil } ?? 1
    }

    private struct MeasureTableParts {
        var titleLines: Int
        var headLines: Int
        var head: Double
        /// Every column's even share of the width.
        var even: Double
        /// The widths that keep the heads' words whole (`wholeHeadWords`).
        var columnWidths: [Double]?
        var cell: Double
        var footerSize: Double
        var width: Double
        var pixel: Double
        var font: MeasureFont
        var points: Double?

        func wrap(_ text: String, _ room: Double, _ size: Double, _ weight: StudioFontWeight = .regular) -> Int {
            StudioLayout.wrappedLineCount(
                text, maxWidth: Swift.max(0, room), fontSize: size, weight: weight,
                widthOf: { [font, points] in
                    StudioLayout.measureTextWidth($0, fontSize: $1, weight: $2, font: font, points: points)
                })
        }
        /// A pixel less than the column: glyphs at small sizes may round wider.
        func room(_ column: Int) -> Double {
            let share = columnWidths.flatMap { $0.indices.contains(column) ? $0[column] : nil } ?? even
            return share - MeasureTableMetrics.cellPadding - pixel
        }
        /// A widened column's room is its head's widest word but for the
        /// rounding of the sums, which must not count that word as too wide.
        func lines(_ texts: [String], weight: StudioFontWeight) -> Int {
            let rounding = columnWidths == nil ? 0 : 1e-9
            return Swift.max(
                1, texts.enumerated().map { wrap($0.element, room($0.offset) + rounding, cell, weight) }.max() ?? 1)
        }
        func row(_ count: Int) -> Double {
            Double(count) * (cell * MeasureTableMetrics.lineHeight + pixel) + MeasureTableMetrics.cellPadding
                + MeasureTableMetrics.border
        }
        func footerLine(_ text: String?) -> Double {
            guard let text else { return MeasureTableMetrics.gap + footerSize * MeasureTableMetrics.freshnessLineHeight }
            return MeasureTableMetrics.gap
                + Double(Swift.max(1, wrap(text, width, footerSize)))
                * footerSize * MeasureTableMetrics.lineHeight
        }
    }

    private static func measureTableParts(
        label: String, width inputWidth: Double, fontScale: Double?, columns: [String]?, pixel: Double?,
        font: MeasureFont, points: Double? = nil, wholeHeadWords: Bool = false
    ) -> MeasureTableParts {
        let scale = effectiveFontScale(fontScale)
        let m = MeasureTableMetrics.self
        let width = Swift.max(0, inputWidth)
        let title = m.title * scale, cell = m.cell * scale
        let titleLines = Swift.min(
            labelMaxLines,
            Swift.max(
                1,
                wrappedLineCount(
                    label, maxWidth: width, fontSize: title, weight: .semibold,
                    widthOf: { measureTextWidth($0, fontSize: $1, weight: $2, font: font, points: points) })))
        let cols = (columns?.isEmpty ?? true) ? nil : columns
        let pixelUnits = measurePixel(pixel)
        // Every column an even share, or the widths that keep the heads'
        // words whole (#780).
        let columnWidths = cols.flatMap {
            wholeHeadWords
                ? measureTableColumnWidths(
                    width: width, columns: $0, fontScale: fontScale, pixel: pixel, font: font, points: points)
                : nil
        }
        var parts = MeasureTableParts(
            titleLines: titleLines, headLines: 1, head: 0, even: width / Double(cols?.count ?? 1),
            columnWidths: columnWidths, cell: cell,
            footerSize: m.footer * scale, width: width,
            pixel: pixelUnits, font: font, points: points)
        parts.headLines = cols.map { parts.lines($0, weight: .semibold) } ?? 1
        parts.head = Double(titleLines) * title * m.lineHeight + m.gap + parts.row(parts.headLines)
        return parts
    }

    /** The readability estimate of a measure table (measureTableLayout in the TypeScript). */
    public static func measureTableLayout(
        label: String, width: Double, height: Double, fontScale: Double? = nil, columns: [String]? = nil,
        footer: [String?]? = nil, pixel: Double? = nil, font: MeasureFont = .any, points: Double? = nil,
        wholeHeadWords: Bool = false
    ) -> MeasureTableLayout {
        let parts = measureTableParts(
            label: label, width: width, fontScale: fontScale, columns: columns, pixel: pixel, font: font,
            points: points, wholeHeadWords: wholeHeadWords)
        // In its narrowest column (the shares are even unless `wholeHeadWords`).
        let rowLines =
            (columns?.isEmpty ?? true)
            ? 1 : parts.lines(columns!.map { _ in measureTableCellSample }, weight: .regular)
        let rowPitch = parts.row(rowLines)
        let fixedHeight = parts.head + (footer ?? measureTableFooterSamples).reduce(0) { $0 + parts.footerLine($1) }
        return MeasureTableLayout(
            titleLines: parts.titleLines, headLines: parts.headLines, rowLines: rowLines, fixedHeight: fixedHeight,
            rowPitch: rowPitch, rowCapacity: Swift.max(0, Int(((height - fixedHeight) / rowPitch + 1e-9).rounded(.down))))
    }

    /**
     * The rows a measure table shows on a screen (measureTableRowsShown in
     * the TypeScript): the first rows, each as tall as its cells wrap, above
     * the footer lines; rows give way first, and the "N of M" line joins the
     * footer when rows are left out. `wholeHeadWords`: counted with, and
     * returning, the column widths that keep the heads' words whole (#780).
     */
    public static func measureTableRowsShown(
        label: String, width: Double, height: Double, fontScale: Double? = nil, columns: [String]? = nil,
        rows: [[String]], total inputTotal: Int, footer: [String?], pixel: Double? = nil, font: MeasureFont = .any,
        points: Double? = nil, wholeHeadWords: Bool = false,
        rowsLine: (Int, Int) -> String
    ) -> (shown: Int, rowsLine: String?, columnWidths: [Double]?) {
        let parts = measureTableParts(
            label: label, width: width, fontScale: fontScale, columns: columns, pixel: pixel, font: font,
            points: points, wholeHeadWords: wholeHeadWords)
        let total = Swift.max(inputTotal, rows.count)
        func fit(_ lines: [String?]) -> Int {
            var room = height - parts.head - lines.reduce(0) { $0 + parts.footerLine($1) }
            var shown = 0
            for row in rows {
                room -= parts.row(parts.lines(row, weight: .regular))
                if room < -1e-9 { break }
                shown += 1
            }
            return shown
        }
        let all = fit(footer)
        if all >= total { return (total, nil, parts.columnWidths) }
        let shown = fit(footer + [rowsLine(all, total)])
        return (shown, rowsLine(shown, total), parts.columnWidths)
    }

    /**
     * A freshness line that lists several sources (freshnessLevelFit in the
     * TypeScript, #784): the first of its forms, longest first, whose every
     * line fits the width on one line at the footer size; else the last.
     */
    public static func freshnessLevelFit(
        levels: [[String]], width: Double, fontScale: Double? = nil, font: MeasureFont = .any,
        points: Double? = nil
    ) -> Int {
        let size = MeasureTableMetrics.footer * effectiveFontScale(fontScale)
        let index = levels.firstIndex { lines in
            lines.allSatisfy {
                measureTextWidth($0, fontSize: size, weight: .regular, font: font, points: points) <= width + 1e-9
            }
        }
        return index ?? Swift.max(0, levels.count - 1)
    }

    /** A total with its split's sizes (MEASURE_SPLIT_METRICS in the TypeScript, #784). */
    public enum MeasureSplitMetrics {
        public static let value = 84.0
        public static let valueMin = 36.0
        public static let valueLineHeight = 1.1
    }

    /**
     * How a total with its split fits its tile (measureSplitLayout in the
     * TypeScript, #784): the total's size, and the group lines shown; lines
     * give way from the end, with the "N of M" line, when even the smallest
     * total does not fit.
     */
    public static func measureSplitLayout(
        label: String, width inputWidth: Double, height: Double, fontScale: Double? = nil, total: String?,
        lines: [(String, String)], footer: [String?], pixel: Double? = nil, font: MeasureFont = .any,
        points: Double? = nil,
        rowsLine: ((Int, Int) -> String)? = nil
    ) -> (valueSize: Double, valueLines: Int, shown: Int, rowsLine: String?, fits: Bool) {
        let parts = measureTableParts(
            label: label, width: inputWidth, fontScale: fontScale, columns: nil, pixel: pixel, font: font,
            points: points)
        let scale = effectiveFontScale(fontScale)
        let m = MeasureTableMetrics.self, v = MeasureSplitMetrics.self
        let width = Swift.max(0, inputWidth)
        let pixelUnits = parts.pixel
        let cell = m.cell * scale
        let head = Double(parts.titleLines) * m.title * scale * m.lineHeight + m.gap
        func lineHeight(_ line: (String, String)) -> Double {
            Double(Swift.max(1, parts.wrap("\(line.0) \(line.1)", width - pixelUnits, cell)))
                * (cell * m.lineHeight + pixelUnits)
        }
        func totalLines(_ size: Double) -> Int {
            guard let total else { return 0 }
            return Swift.max(1, parts.wrap(total, width - pixelUnits, size, .semibold))
        }
        let most = v.value * scale, least = v.valueMin * scale
        // The largest size from 84 down to 36 at which the total fits the
        // width on as few lines as the room holds: it wraps between its
        // amounts, so width never makes a group line give way.
        // Below 24 pt the system font's em widths change with the size
        // (#780, measureTVSmallSizes), and not always the same way.
        let sized = font != .web && measureTVSmallSize(least * measurePoints(points)) != nil
        func value(_ room: Double) -> (size: Double, lines: Int)? {
            guard let total else { return room >= -1e-9 ? (0, 0) : nil }
            for lines in 1...8 {
                let tall = (room - pixelUnits * Double(lines)) / (Double(lines) * v.valueLineHeight)
                if tall < least - 1e-9 { return nil }
                var size = Swift.min(most, tall)
                if sized {
                    // Every candidate is checked at its own size, down to the
                    // smallest: a width at one size says nothing about another.
                    while size > least + 1e-9 {
                        if totalLines(size) <= lines { return (size, lines) }
                        size -= 0.5 * scale
                    }
                    if totalLines(least) <= lines { return (least, lines) }
                    continue
                }
                // As wide in em at every size from here down: one line's
                // largest size follows from its width per unit of size.
                let oneLine = measureTextWidth(
                    total, fontSize: 1, weight: .semibold, font: font, points: size * measurePoints(points))
                if lines == 1 && oneLine > 0 { size = Swift.min(size, (width - pixelUnits) / oneLine) }
                while size >= least - 1e-9 {
                    if totalLines(size) <= lines { return (size, lines) }
                    size -= 0.5 * scale
                }
            }
            return nil
        }
        func layout(_ shown: Int, _ footer: [String?]) -> (size: Double, lines: Int)? {
            let linesHeight = lines.prefix(shown).reduce(0) { $0 + lineHeight($1) }
            let room =
                height - head - footer.reduce(0) { $0 + parts.footerLine($1) }
                - (shown > 0 ? linesHeight + m.gap : 0)
            return value(room)
        }
        let all = lines.count
        if let full = layout(all, footer) { return (full.size, full.lines, all, nil, true) }
        var shown = all - 1
        while shown >= 0 {
            let line = rowsLine?(shown, all)
            if let fitted = layout(shown, line.map { footer + [$0] } ?? footer) {
                return (fitted.size, fitted.lines, shown, line, false)
            }
            shown -= 1
        }
        // Not even the total fits: at its smallest size, never drawn
        // unreadably (the readability check flags it).
        return (total == nil ? 0 : least, totalLines(least), 0, all > 0 ? rowsLine?(0, all) : nil, false)
    }

    /** A total as measureSplitLayout breaks it: amounts kept whole, joined by " · ". */
    public static func measureSplitTotalText(_ amounts: [String]) -> String {
        amounts.map { $0.replacingOccurrences(of: " ", with: "\u{00A0}") }.joined(separator: " · ")
    }

    /** A row label's size: shrunk down to cellMin, then truncated. */
    public static func tableRowLabel(_ text: String, labelWidth: Double, cell: Double, cellMin: Double)
        -> (size: Double, truncated: Bool)
    {
        if let size = fitTextSize(text, maxWidth: labelWidth, min: cellMin, max: cell) {
            return (size, false)
        }
        return (cellMin, true)
    }

    public enum TableChangeKind: String, Sendable, Equatable {
        case ratio, new, none
    }

    /** What a row's Δ shows: the ratio, "new", or "–". */
    public static func tableChangeKind(value: Double?, previousValue: Double?, ratio: Double?) -> TableChangeKind {
        if let ratio, ratio.isFinite { return .ratio }
        if let value, value != 0, previousValue == nil || previousValue == 0 { return .new }
        return .none
    }

    // MARK: Status board (ADR 0019 section 7)

    /** A status board's spacing in units. */
    public enum StatusSpacing {
        /** Between the rows and the footer. */
        public static let stack = 8.0
        /** Above every row: the row pitch is the cell line plus this. */
        public static let rowGap = 12.0
        /** Between the dot, the name and the age. */
        public static let columnGap = 16.0
        /** The health dot's diameter. */
        public static let dot = 14.0
    }

    /** The widest age the age column reserves room for. */
    public static let statusAgeSample = "99 m"

    public struct StatusSizes: Sendable, Equatable {
        public var title: Double
        public var resource: Double
        public var cell: Double
        public var cellMin: Double
        public var age: Double
        public var footer: Double
    }

    public struct StatusColumns: Sendable, Equatable {
        public var dot: Double
        public var name: Double
        public var age: Double
        public var gap: Double
    }

    public struct StatusLayout: Sendable, Equatable {
        public var sizes: StatusSizes
        public var titleLines: Int
        public var resourceLines: Int
        public var headHeight: Double
        public var footerHeight: Double
        public var rowPitch: Double
        /** Rows between the label and the footer ("+N more" included). */
        public var rowCapacity: Int
        public var columns: StatusColumns
    }

    /**
     * A status board's layout (statusLayout in the TypeScript): the label,
     * rows of a 14 u dot, the name (cell, 28 u) and the age (24 u), each a
     * cell line plus a 12 u gap, and the footer. A 3 × 3 board at 16:9
     * fits five rows at font scale 1 and three at 1.3.
     */
    /// One notice line above a status board's footer (#1023: "Not synced"):
    /// the stack gap and a cell line (statusNoticeHeight in the TypeScript).
    public static func statusNoticeHeight(fontScale: Double? = nil) -> Double {
        StatusSpacing.stack + Minimum.cell * effectiveFontScale(fontScale) * tableLineHeight
    }

    public static func statusLayout(
        label: String, width inputWidth: Double, height: Double, fontScale: Double? = nil, showAge: Bool = true,
        noticeLines: Int = 0
    ) -> StatusLayout {
        let scale = effectiveFontScale(fontScale)
        let sizes = StatusSizes(
            title: Minimum.title * scale,
            resource: Minimum.resource * scale,
            cell: Minimum.cell * scale,
            cellMin: Minimum.any * scale,
            age: Minimum.any * scale,
            footer: Minimum.any * scale)
        let width = Swift.max(0, inputWidth)
        let parts = labelParts(label)
        let titleLines = Swift.min(
            labelMaxLines,
            Swift.max(1, wrappedLineCount(parts.title, maxWidth: width, fontSize: sizes.title, weight: .semibold)))
        let resourceLines = parts.resource.map {
            Swift.min(
                labelMaxLines,
                Swift.max(1, wrappedLineCount($0, maxWidth: width, fontSize: sizes.resource, weight: .semibold)))
        } ?? 0
        let headHeight =
            Double(titleLines) * sizes.title * tableLineHeight
            + Double(resourceLines) * sizes.resource * tableLineHeight
        let footerHeight = StatusSpacing.stack + sizes.footer * tableLineHeight
        let rowPitch = sizes.cell * tableLineHeight + StatusSpacing.rowGap
        let noticeHeight = Double(Swift.max(0, noticeLines)) * statusNoticeHeight(fontScale: fontScale)
        let rowCapacity = Swift.max(
            0, Int(((height - headHeight - footerHeight - noticeHeight) / rowPitch).rounded(.down)))
        let gap = StatusSpacing.columnGap
        let dot = StatusSpacing.dot * scale
        let age = showAge ? estimateTextWidth(statusAgeSample, fontSize: sizes.age, weight: .regular) : 0
        return StatusLayout(
            sizes: sizes, titleLines: titleLines, resourceLines: resourceLines, headHeight: headHeight,
            footerHeight: footerHeight, rowPitch: rowPitch, rowCapacity: rowCapacity,
            columns: StatusColumns(
                dot: dot, name: Swift.max(0, width - dot - gap - (age > 0 ? age + gap : 0)), age: age, gap: gap))
    }

    /**
     * Items a board lists and what "+N more" counts: all when they fit, else
     * the first rowCapacity − 1 and "+N more" for the rest.
     */
    public static func statusRowsShown(items: Int, rowCapacity: Int) -> (shown: Int, more: Int) {
        let count = Swift.max(0, items)
        let capacity = Swift.max(0, rowCapacity)
        if count <= capacity { return (count, 0) }
        if capacity == 0 { return (0, 0) }
        return (capacity - 1, count - (capacity - 1))
    }

    /** A name's size: shrunk down to cellMin, then truncated. */
    public static func statusRowLabel(_ text: String, nameWidth: Double, cell: Double, cellMin: Double)
        -> (size: Double, truncated: Bool)
    {
        tableRowLabel(text, labelWidth: nameWidth, cell: cell, cellMin: cellMin)
    }

    public enum StatusAgeUnit: String, Sendable, Equatable {
        case m, h, d
    }

    /**
     * The age of a last successful sync: whole minutes under an hour, whole
     * hours under a day, else whole days; nil without one (statusAge in the
     * TypeScript).
     */
    public static func statusAge(_ lastSuccessAt: String?, now: Date) -> (amount: Int, unit: StatusAgeUnit)? {
        guard let lastSuccessAt, let at = parseISODate(lastSuccessAt) else { return nil }
        let minutes = Swift.max(0, Int((now.timeIntervalSince(at) * 1000 / 60_000).rounded(.down)))
        if minutes < 60 { return (minutes, .m) }
        let hours = minutes / 60
        if hours < 24 { return (hours, .h) }
        return (hours / 24, .d)
    }

    /** An ISO 8601 timestamp, with or without fractional seconds. */
    static func parseISODate(_ text: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: text) { return date }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: text)
    }

    // MARK: Goal widget: a full ring (ADR 0019 section 5)

    /** Line height of a gauge's text, as STUDIO_LINE_HEIGHT. */
    static let gaugeLineHeight = 1.15

    /** The gauge's spacing and ring rules, in units (GAUGE_SPACING). */
    public enum GaugeSpacing {
        /** Between the label, target line, ring, progress line and footer. */
        public static let stack = 8.0
        /** Between the text column and the ring in the side layout. */
        public static let side = 16.0
        /** The ring is at least this wide. */
        public static let ringMin = 160.0
        /** Its stroke is this share of the diameter, at least strokeMin. */
        public static let strokeShare = 0.1
        public static let strokeMin = 16.0
        /** The value may take this share of the ring's inner diameter. */
        public static let valueWidthShare = 0.86
        /** Space before the suffix ("%"), as a share of its size. */
        public static let suffixGap = 0.1
        /** The side layout from this content aspect (width ÷ height) on. */
        public static let sideAspect = 1.6
    }

    public enum GaugeOrientation: String, Sendable, Equatable {
        case stack, side
    }

    public struct GaugeSizes: Sendable, Equatable {
        public var title: Double
        public var resource: Double
        public var target: Double
        public var progress: Double
        public var footer: Double
        public var value: Double
        public var suffix: Double
    }

    public struct GaugeLayout: Sendable, Equatable {
        public var orientation: GaugeOrientation
        public var sizes: GaugeSizes
        public var titleLines: Int
        public var resourceLines: Int
        public var showTarget: Bool
        public var showFooter: Bool
        public var progressLines: Int
        public var textWidth: Double
        public var ringDiameter: Double
        public var ringStroke: Double
        public var compact: Bool
        public var fits: Bool
    }

    /**
     * A goal widget's layout (gaugeLayout in the TypeScript): label, target
     * line, a full ring with the value inside, progress line and footer;
     * the footer goes first, then the target line; side by side from 1.6:1.
     */
    public static func gaugeLayout(
        label: String, width inputWidth: Double, height inputHeight: Double, fontScale: Double? = nil,
        value: TableValueText? = nil, suffix: String? = nil, progress: String? = nil
    ) -> GaugeLayout {
        let scale = effectiveFontScale(fontScale)
        let width = Swift.max(0, inputWidth)
        let height = Swift.max(0, inputHeight)
        let title = Minimum.title * scale
        let resource = Minimum.resource * scale
        let target = Minimum.resource * scale
        let progressSize = Minimum.change * scale
        let footer = Minimum.any * scale
        let gap = GaugeSpacing.stack
        let side = height > 0 && width >= GaugeSpacing.sideAspect * height
        let sideDiameter = side ? Swift.max(0, Swift.min(height, (width - GaugeSpacing.side) / 2)) : 0
        let textWidth = side ? Swift.max(0, width - sideDiameter - GaugeSpacing.side) : width

        let parts = labelParts(label)
        let titleLines = Swift.min(
            labelMaxLines,
            Swift.max(1, wrappedLineCount(parts.title, maxWidth: textWidth, fontSize: title, weight: .semibold)))
        let resourceLines = parts.resource.map {
            Swift.min(
                labelMaxLines,
                Swift.max(1, wrappedLineCount($0, maxWidth: textWidth, fontSize: resource, weight: .semibold)))
        } ?? 0
        var progressWrapped = 1
        if let progress, !progress.isEmpty {
            progressWrapped = wrappedLineCount(progress, maxWidth: textWidth, fontSize: progressSize, weight: .semibold)
        }
        let progressLines = Swift.min(2, Swift.max(1, progressWrapped))
        let labelHeight =
            Double(titleLines) * title * gaugeLineHeight + Double(resourceLines) * resource * gaugeLineHeight
        let targetHeight = target * gaugeLineHeight
        let progressHeight = Double(progressLines) * progressSize * gaugeLineHeight
        let footerHeight = footer * gaugeLineHeight

        func textHeight(_ withTarget: Bool, _ withFooter: Bool) -> Double {
            labelHeight + (withTarget ? gap + targetHeight : 0) + gap + progressHeight
                + (withFooter ? gap + footerHeight : 0)
        }
        func ringRoom(_ withTarget: Bool, _ withFooter: Bool) -> Double {
            side ? sideDiameter : Swift.min(width, height - textHeight(withTarget, withFooter) - gap)
        }
        func fitsWith(_ withTarget: Bool, _ withFooter: Bool) -> Bool {
            side
                ? textHeight(withTarget, withFooter) <= height && sideDiameter >= GaugeSpacing.ringMin
                : ringRoom(withTarget, withFooter) >= GaugeSpacing.ringMin
        }
        // The footer goes first, then the target line.
        let candidates: [(Bool, Bool)] = [(true, true), (true, false), (false, false)]
        let (showTarget, showFooter) = candidates.first { fitsWith($0.0, $0.1) } ?? (false, false)
        let diameter = Swift.max(0, ringRoom(showTarget, showFooter))
        let stroke = Swift.max(GaugeSpacing.strokeMin, diameter * GaugeSpacing.strokeShare)

        // The value inside the ring.
        let valueMin = Minimum.value * scale
        let anyMin = Minimum.any * scale
        let suffixSize = progressSize
        let inner = Swift.max(0, diameter - 2 * stroke)
        var suffixWidth = 0.0
        if let suffix, !suffix.isEmpty {
            suffixWidth =
                estimateTextWidth(suffix, fontSize: suffixSize, weight: .semibold) + suffixSize * GaugeSpacing.suffixGap
        }
        let room = Swift.max(0, inner * GaugeSpacing.valueWidthShare - suffixWidth)
        let valueMax = Swift.max(valueMin, inner * 0.45)
        // Widest digits, so a count-up and tomorrow's value keep one size.
        func sized(_ text: String, _ min: Double) -> Double? {
            let widest = String(text.map { ("0"..."9").contains($0) ? "0" : $0 })
            return fitTextSize(widest, maxWidth: room, min: min, max: valueMax, weight: .semibold)
        }
        var valueSize = valueMin
        var compact = false
        if let value {
            let full = sized(value.full, valueMin)
            let short = value.compact == value.full ? nil : sized(value.compact, valueMin)
            if let full {
                valueSize = full
            } else if let short {
                valueSize = short
                compact = true
            } else {
                // The ring's interior is the limit, never below the smallest text.
                valueSize = Swift.max(anyMin, sized(value.compact, 0) ?? anyMin)
                compact = value.compact != value.full
            }
        }
        return GaugeLayout(
            orientation: side ? .side : .stack,
            sizes: GaugeSizes(
                title: title, resource: resource, target: target, progress: progressSize, footer: footer,
                value: valueSize, suffix: suffixSize),
            titleLines: titleLines, resourceLines: resourceLines, showTarget: showTarget, showFooter: showFooter,
            progressLines: progressLines, textWidth: textWidth, ringDiameter: diameter, ringStroke: stroke,
            compact: compact, fits: diameter >= GaugeSpacing.ringMin)
    }

    // MARK: Latest review (ADR 0019 section 12)

    /** Line height of a review's label, stars row and author line. */
    static let reviewLineHeight = 1.15
    /** Line height of a review's title and body. */
    static let reviewTextLineHeight = 1.25

    /** A review's spacing and fixed sizes in units. */
    public enum ReviewSpacing {
        /** Between the label, the stars row, the text and the author line. */
        public static let stack = 8.0
        /** The app icon's edge (not scaled with the font). */
        public static let icon = 48.0
        /** Between the icon and the stars. */
        public static let iconGap = 12.0
        /** Between two stars. */
        public static let starGap = 4.0
    }

    /** Stars a review shows, filled up to its rating. */
    public static let reviewStars = 5

    public struct ReviewSizes: Sendable, Equatable {
        public var title: Double
        public var resource: Double
        public var stars: Double
        public var review: Double
        public var author: Double
    }

    public struct ReviewLayout: Sendable, Equatable {
        public var sizes: ReviewSizes
        public var titleLines: Int
        public var resourceLines: Int
        public var icon: Double
        public var starsRowHeight: Double
        public var textLine: Double
        public var showTitle: Bool
        public var titleTruncated: Bool
        public var bodyLines: Int
        public var bodyTruncated: Bool
    }

    static func reviewText(_ text: String?) -> String? {
        guard let text else { return nil }
        let trimmed = trimWhitespace(text)
        return trimmed.isEmpty ? nil : trimmed
    }

    /**
     * A latest-review widget's layout (reviewLayout in the TypeScript): the
     * label, the stars row (icon and stars), the review's title (one line)
     * and body (the lines that fit, then an ellipsis) and the author line,
     * in a content box in units.
     */
    public static func reviewLayout(
        label: String, width inputWidth: Double, height: Double, fontScale: Double? = nil,
        icon: Bool, title inputTitle: String?, body inputBody: String?, notice: Bool = false
    ) -> ReviewLayout {
        let scale = effectiveFontScale(fontScale)
        let sizes = ReviewSizes(
            title: Minimum.title * scale,
            resource: Minimum.resource * scale,
            stars: Minimum.stars * scale,
            review: Minimum.review * scale,
            author: Minimum.any * scale)
        let width = Swift.max(0, inputWidth)
        let parts = labelParts(label)
        let titleLines = Swift.min(
            labelMaxLines,
            Swift.max(1, wrappedLineCount(parts.title, maxWidth: width, fontSize: sizes.title, weight: .semibold)))
        let resourceLines = parts.resource.map {
            Swift.min(
                labelMaxLines,
                Swift.max(1, wrappedLineCount($0, maxWidth: width, fontSize: sizes.resource, weight: .semibold)))
        } ?? 0
        let iconEdge = icon ? ReviewSpacing.icon : 0
        let starsRowHeight = Swift.max(iconEdge, sizes.stars * reviewLineHeight)
        let textLine = sizes.review * reviewTextLineHeight
        let smallLine = sizes.author * reviewLineHeight
        let fixed =
            Double(titleLines) * sizes.title * reviewLineHeight
            + Double(resourceLines) * sizes.resource * reviewLineHeight
            + ReviewSpacing.stack
            + starsRowHeight
            + ReviewSpacing.stack
            + ReviewSpacing.stack
            + smallLine
            + (notice ? ReviewSpacing.stack + smallLine : 0)
        let title = reviewText(inputTitle)
        let body = reviewText(inputBody)
        var room = Swift.max(0, height - fixed)
        let showTitle = title != nil && room >= textLine
        if showTitle { room -= textLine }
        let capacity = Swift.max(0, Int((room / textLine).rounded(.down)))
        let wanted = body.map { wrappedLineCount($0, maxWidth: width, fontSize: sizes.review, weight: .regular) } ?? 0
        let bodyLines = Swift.min(wanted, capacity)
        return ReviewLayout(
            sizes: sizes, titleLines: titleLines, resourceLines: resourceLines, icon: iconEdge,
            starsRowHeight: starsRowHeight, textLine: textLine, showTitle: showTitle,
            titleTruncated: showTitle && estimateTextWidth(title!, fontSize: sizes.review, weight: .semibold) > width,
            bodyLines: bodyLines, bodyTruncated: wanted > bodyLines)
    }

    /** Filled stars of a rating: rounded (as Math.round) into 0–5. */
    public static func reviewStarsFilled(_ rating: Double) -> Int {
        guard rating.isFinite else { return 0 }
        return Swift.min(reviewStars, Swift.max(0, Int((rating + 0.5).rounded(.down))))
    }

    // MARK: Legacy layout (tile migration)

    public static let legacyMaxColumns = 4
    public static let legacyMaxRows = 4
    public static let legacyTilesPerSlide = 16

    /** tvGrid's columns and rows, restricted to 4 × 4 (first slide). */
    public static func legacyGrid(_ tiles: Int) -> (columns: Int, rows: Int) {
        let count = Swift.min(tiles, legacyTilesPerSlide)
        guard count > 1 else { return (1, 1) }
        let screenAspect = 16.0 / 9.0
        var best = (columns: 0, rows: 0, score: Double.infinity)
        for columns in 1...Swift.min(count, legacyMaxColumns) {
            let rows = (count + columns - 1) / columns
            if rows > legacyMaxRows { continue }
            let tileAspect = (screenAspect * Double(rows)) / Double(columns)
            let empty = columns * rows - count
            let score = abs(log(tileAspect / 1.2)) + 0.5 * Double(empty)
            if score < best.score {
                best = (columns, rows, score)
            }
        }
        return (best.columns, best.rows)
    }

    /** Placements for migrated tiles in reading order, one array per slide. */
    public static func legacyLayout(_ tiles: Int) -> [[StudioPlacement]] {
        let count = Swift.max(0, tiles)
        if count == 0 { return [[]] }
        var slides: [[StudioPlacement]] = []
        var start = 0
        while start < count {
            let onSlide = Swift.min(legacyTilesPerSlide, count - start)
            let grid = legacyGrid(onSlide)
            let width = columns / grid.columns
            func rowStart(_ row: Int) -> Int { (row * rows) / grid.rows }
            var placements: [StudioPlacement] = []
            for index in 0..<onSlide {
                let row = index / grid.columns
                let column = index % grid.columns
                placements.append(StudioPlacement(
                    x: column * width, y: rowStart(row), w: width, h: rowStart(row + 1) - rowStart(row)))
            }
            slides.append(placements)
            start += legacyTilesPerSlide
        }
        return slides
    }

    // MARK: Markdown-lite (text widget)

    // The parser works on UTF-16 code units like the TypeScript; markers are
    // ASCII, so a split never falls inside a character.
    private static let star = UInt16(UInt8(ascii: "*"))
    private static let space = UInt16(UInt8(ascii: " "))
    private static let tab = UInt16(UInt8(ascii: "\t"))
    private static let hash = UInt16(UInt8(ascii: "#"))

    private static func string<C: Collection>(_ units: C) -> String where C.Element == UInt16 {
        String(decoding: Array(units), as: UTF16.self)
    }

    private static func indexOf(_ needle: [UInt16], in units: [UInt16], from: Int) -> Int? {
        guard needle.count <= units.count, from <= units.count - needle.count else { return nil }
        for index in from...(units.count - needle.count) where starts(units, needle, at: index) {
            return index
        }
        return nil
    }

    private static func starts(_ units: [UInt16], _ prefix: [UInt16], at index: Int) -> Bool {
        guard index >= 0, index + prefix.count <= units.count else { return false }
        for offset in prefix.indices where units[index + offset] != prefix[offset] {
            return false
        }
        return true
    }

    private static func isBlank(_ units: [UInt16], _ index: Int) -> Bool {
        guard index >= 0, index < units.count else { return true }
        return units[index] == space || units[index] == tab
    }

    private static func findClose(_ text: [UInt16], from: Int, marker: Int) -> Int? {
        let markerUnits = Array(repeating: star, count: marker)
        let pair: [UInt16] = [star, star]
        var j = from
        while j < text.count {
            if marker == 1 && starts(text, pair, at: j) {
                if let inner = indexOf(pair, in: text, from: j + 2) {
                    j = inner + 2
                } else {
                    j += 2
                }
                continue
            }
            if starts(text, markerUnits, at: j) && !isBlank(text, j - 1) && j > from {
                // "***" closes bold with its last two stars, after an inner italic.
                return marker == 2 && starts(text, [star, star, star], at: j) ? j + 1 : j
            }
            j += 1
        }
        return nil
    }

    private static func parseInline(_ text: [UInt16], bold: Bool, italic: Bool) -> [StudioTextSpan] {
        var spans: [StudioTextSpan] = []
        var literal: [UInt16] = []
        func flush() {
            if !literal.isEmpty {
                spans.append(StudioTextSpan(text: string(literal), bold: bold, italic: italic))
                literal = []
            }
        }
        var i = 0
        while i < text.count {
            if !bold && starts(text, [star, star], at: i) && !isBlank(text, i + 2),
                let close = findClose(text, from: i + 2, marker: 2), close > i + 2
            {
                flush()
                spans += parseInline(Array(text[(i + 2)..<close]), bold: true, italic: italic)
                i = close + 2
                continue
            }
            if !italic && text[i] == star && !(i + 1 < text.count && text[i + 1] == star) && !isBlank(text, i + 1),
                let close = findClose(text, from: i + 1, marker: 1), close > i + 1
            {
                flush()
                spans += parseInline(Array(text[(i + 1)..<close]), bold: bold, italic: true)
                i = close + 1
                continue
            }
            literal.append(text[i])
            i += 1
        }
        flush()
        return spans
    }

    private static func merge(_ spans: [StudioTextSpan]) -> [StudioTextSpan] {
        var merged: [StudioTextSpan] = []
        for span in spans {
            if let last = merged.last, last.bold == span.bold, last.italic == span.italic {
                merged[merged.count - 1].text += span.text
            } else {
                merged.append(span)
            }
        }
        return merged
    }

    private static func trimBlanks(_ units: [UInt16]) -> [UInt16] {
        var start = 0
        var end = units.count
        while start < end && (units[start] == space || units[start] == tab) { start += 1 }
        while end > start && (units[end - 1] == space || units[end - 1] == tab) { end -= 1 }
        return Array(units[start..<end])
    }

    /**
     * The text widget's markdown-lite: paragraphs, line breaks, `#`/`##`
     * headings, `**bold**` and `*italic*`; everything else literal, never
     * HTML.
     */
    public static func parseText(_ source: String) -> [StudioTextBlock] {
        var blocks: [StudioTextBlock] = []
        var inParagraph = false
        let normalised = source.replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        let newline = UInt16(UInt8(ascii: "\n"))
        let lines = Array(normalised.utf16).split(separator: newline, omittingEmptySubsequences: false)
        for raw in lines {
            let line = trimBlanks(Array(raw))
            if line.isEmpty {
                inParagraph = false
                continue
            }
            let level = starts(line, [hash, hash, space], at: 0) ? 2 : starts(line, [hash, space], at: 0) ? 1 : 0
            if level != 0 {
                var text = Array(line[(level + 1)...])
                while let first = text.first, first == space || first == tab { text.removeFirst() }
                if !text.isEmpty {
                    blocks.append(.heading(level: level, spans: merge(parseInline(text, bold: false, italic: false))))
                    inParagraph = false
                    continue
                }
            }
            let spans = merge(parseInline(line, bold: false, italic: false))
            if inParagraph, case .paragraph(var existing) = blocks.last {
                existing.append(spans)
                blocks[blocks.count - 1] = .paragraph(lines: existing)
            } else {
                blocks.append(.paragraph(lines: [spans]))
                inParagraph = true
            }
        }
        return blocks
    }

    // MARK: Compact numbers

    static let compactSuffixes = ["", "K", "M", "B", "T"]

    private static func fixed(_ value: Double, digits: Int) -> String {
        let text = String(format: "%.\(digits)f", locale: Locale(identifier: "en_US_POSIX"), value)
        guard text.contains(".") else { return text }
        var trimmed = Substring(text)
        while trimmed.hasSuffix("0") { trimmed.removeLast() }
        if trimmed.hasSuffix(".") { trimmed.removeLast() }
        return String(trimmed)
    }

    /**
     * 12.3K, 4.2M, 1.5B (en-US compact, at most one decimal, half away from
     * zero); below 1,000 the plain number (no decimals from 100, else up to
     * two). The web's formatValue compacts from 10,000 with the same rules.
     */
    public static func compactNumber(_ value: Double) -> String {
        guard value.isFinite else { return "—" }
        let sign = value < 0 ? "-" : ""
        let magnitude = abs(value)
        if magnitude < 1000 {
            let digits = magnitude >= 100 ? 0 : 2
            let factor = pow(10.0, Double(digits))
            let rounded = (magnitude * factor).rounded(.toNearestOrAwayFromZero) / factor
            if rounded >= 1000 { return "\(sign)1K" }
            let text = fixed(rounded, digits: digits)
            return text == "0" ? "0" : "\(sign)\(text)"
        }
        var tier = 1
        while tier < compactSuffixes.count - 1 && magnitude >= pow(1000.0, Double(tier + 1)) {
            tier += 1
        }
        var tenths = ((magnitude * 10) / pow(1000.0, Double(tier))).rounded(.toNearestOrAwayFromZero)
        if tenths >= 10000 && tier < compactSuffixes.count - 1 {
            tier += 1
            tenths = ((magnitude * 10) / pow(1000.0, Double(tier))).rounded(.toNearestOrAwayFromZero)
        }
        let whole = (tenths / 10).rounded(.down)
        let fraction = tenths - whole * 10
        let wholeText = String(format: "%.0f", locale: Locale(identifier: "en_US_POSIX"), whole)
        let fractionText = fraction == 0 ? "" : ".\(String(format: "%.0f", locale: Locale(identifier: "en_US_POSIX"), fraction))"
        return "\(sign)\(wholeText)\(fractionText)\(compactSuffixes[tier])"
    }
}

// MARK: Rows widget (#948, ADR 0032 §7)

extension StudioLayout {
    /**
     * A rows widget's column for its layout (RowsLayoutColumn): its head as
     * shown, whether its values are numbers (they keep their width and
     * align to the end), and the cells it shows, formatted, when known.
     */
    public struct RowsLayoutColumn: Sendable, Equatable {
        public var head: String
        public var numeric: Bool
        public var cells: [String]?

        public init(head: String, numeric: Bool, cells: [String]? = nil) {
            self.head = head
            self.numeric = numeric
            self.cells = cells
        }
    }

    /** Whether a rows column of this type holds numbers (rowsColumnNumeric). */
    public static func rowsColumnNumeric(_ type: String) -> Bool {
        type == "integer" || type == "number" || type == "decimal"
    }

    /** The footer lines kept room for when the actual ones are not known (ROWS_FOOTER_SAMPLES). */
    public static let rowsFooterSamples: [String?] = [nil]

    public struct RowsLayout: Sendable, Equatable {
        public var titleLines: Int
        public var rowPitch: Double
        public var fixedHeight: Double
        public var rowCapacity: Int
    }

    /**
     * A rows widget's column widths in units, padding included
     * (rowsWidgetColumnWidths): the numeric columns first, each as wide as
     * its head and cells need, when all of them fit the width; then every
     * other column as wide as it needs while that is less than an even
     * share of the width left; the columns that need more share the rest
     * evenly (their text ends in "…"). When the numbers alone do not fit,
     * every column is shared this way. Width left over goes to the text
     * columns (to every column when all hold numbers).
     */
    public static func rowsWidgetColumnWidths(
        width inputWidth: Double, columns: [RowsLayoutColumn], fontScale: Double? = nil, pixel: Double? = nil,
        font: MeasureFont = .any, points: Double? = nil
    ) -> [Double] {
        let count = columns.count
        if count == 0 { return [] }
        let m = MeasureTableMetrics.self
        let width = Swift.max(0, inputWidth)
        let cell = m.cell * effectiveFontScale(fontScale)
        let side = m.cellPadding + measurePixel(pixel)
        let needs = columns.map { column in
            ([measureTextWidth(column.head, fontSize: cell, weight: .semibold, font: font, points: points)]
                + (column.cells ?? []).map {
                    measureTextWidth($0, fontSize: cell, weight: .regular, font: font, points: points)
                }).max()! + side
        }
        var widths: [Double?] = needs.map { _ in nil }
        var left = width
        // Numbers first: numeric columns take what they need while all of
        // them fit, so an amount is never cut for a long text; the text
        // columns share what is left.
        let numeric = columns.indices.filter { columns[$0].numeric }
        let reserved = numeric.reduce(0) { $0 + needs[$1] }
        if numeric.count < count && reserved <= width + 1e-9 {
            for index in numeric { widths[index] = needs[index] }
            left = width - reserved
        }
        // Columns that need less than an even share of what is left take
        // what they need, until none does; the others share the rest.
        while true {
            let open = widths.indices.filter { widths[$0] == nil }
            if open.isEmpty { break }
            let share = left / Double(open.count)
            let fitting = open.filter { needs[$0] <= share + 1e-9 }
            if fitting.isEmpty {
                for index in open { widths[index] = share }
                left = 0
                break
            }
            for index in fitting {
                widths[index] = needs[index]
                left -= needs[index]
            }
        }
        if left > 1e-9 {
            let text = columns.indices.filter { !columns[$0].numeric }
            let takers = text.isEmpty ? Array(columns.indices) : text
            let extra = left / Double(takers.count)
            for index in takers { widths[index] = widths[index]! + extra }
        }
        return widths.map { $0! }
    }

    /**
     * A rows widget's layout in a content box (rowsWidgetLayout): the
     * title (at most two lines), a 12 unit gap, the column heads and the
     * rows, one line each at the cell size with 20 units of padding, and
     * the footer lines (nil: the one-line freshness line).
     */
    public static func rowsWidgetLayout(
        label: String, width: Double, height: Double, fontScale: Double? = nil, footer: [String?]? = nil,
        pixel: Double? = nil, font: MeasureFont = .any, points: Double? = nil
    ) -> RowsLayout {
        let parts = measureTableParts(
            label: label, width: width, fontScale: fontScale, columns: nil, pixel: pixel, font: font, points: points)
        let rowPitch = parts.row(1)
        let fixedHeight = parts.head + (footer ?? rowsFooterSamples).reduce(0) { $0 + parts.footerLine($1) }
        return RowsLayout(
            titleLines: parts.titleLines, rowPitch: rowPitch, fixedHeight: fixedHeight,
            rowCapacity: Swift.max(0, Int(((height - fixedHeight) / rowPitch + 1e-9).rounded(.down))))
    }

    /**
     * The rows a rows widget shows on a screen (rowsWidgetRowsShown): the
     * first rows that fit above its footer lines; when rows are left out
     * (of those received, or of `total`) the "N of M" line joins the
     * footer and is counted.
     */
    public static func rowsWidgetRowsShown(
        label: String, width: Double, height: Double, fontScale: Double? = nil, rows inputRows: Int, total: Int,
        footer: [String?], pixel: Double? = nil, font: MeasureFont = .any, points: Double? = nil,
        rowsLine: (Int, Int) -> String
    ) -> (shown: Int, rowsLine: String?) {
        let rows = Swift.max(0, inputRows)
        let total = Swift.max(total, rows)
        func fit(_ footer: [String?]) -> Int {
            Swift.min(
                rows,
                rowsWidgetLayout(
                    label: label, width: width, height: height, fontScale: fontScale, footer: footer, pixel: pixel,
                    font: font, points: points
                ).rowCapacity)
        }
        let all = fit(footer)
        if all >= total { return (total, nil) }
        let shown = fit(footer + [rowsLine(all, total)])
        return (shown, rowsLine(shown, total))
    }

    /**
     * The rows a rows widget of distinct combinations shows
     * (rowsWidgetDistinctShown): every row with the note ("Distinct
     * combinations") when they all fit with it; otherwise no note, and the
     * count line ("12 of 87 combinations") is always shown, also where only
     * the note's room cut a row.
     */
    public static func rowsWidgetDistinctShown(
        label: String, width: Double, height: Double, fontScale: Double? = nil, rows inputRows: Int, total: Int,
        footer: [String?], note: String, pixel: Double? = nil, font: MeasureFont = .any, points: Double? = nil,
        rowsLine: (Int, Int) -> String
    ) -> (shown: Int, rowsLine: String?, note: Bool) {
        let noted = rowsWidgetRowsShown(
            label: label, width: width, height: height, fontScale: fontScale, rows: inputRows, total: total,
            footer: [note] + footer, pixel: pixel, font: font, points: points, rowsLine: rowsLine)
        if noted.rowsLine == nil { return (noted.shown, nil, true) }
        let rows = Swift.max(0, inputRows)
        let total = Swift.max(total, rows)
        // The line's own room, measured at the count without it.
        let line = rowsLine(rows, total)
        let shown = Swift.min(
            rows,
            rowsWidgetLayout(
                label: label, width: width, height: height, fontScale: fontScale, footer: footer + [line],
                pixel: pixel, font: font, points: points
            ).rowCapacity)
        return (shown, rowsLine(shown, total), false)
    }
}
