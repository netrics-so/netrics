import Foundation

// The rows widget (#948, ADR 0032 §7; rowsWidgetDataSchema and the device
// payload's `rows` member in packages/contracts): the rows of a table, or
// the distinct combinations of a model's dimensions, as a bounded
// projection the server evaluated under the screen's scope (at most 50 rows
// of at most 8 columns, text cut at 200 characters). Each cell is a measure
// cell, shown with the shared formatter (`MeasureCell.text`, #959) in its
// column's format. This build asks with `features=rows`; older builds get a
// text widget in its place.
//
// Decoding is lenient: unknown fields are ignored, a damaged column, row
// or cell is dropped (a missing cell reads "—"), and only a `data` without
// `columns` or `rows` arrays makes the widget `.unsupported`.

/** Nothing yet: the binding says what a rows widget shows. Unknown options are ignored. */
public struct RowsWidgetOptions: Codable, Sendable, Equatable {
    public init() {}
    public init(from decoder: Decoder) throws {}
    public func encode(to encoder: Encoder) throws {
        _ = encoder.container(keyedBy: AnyKey.self)
    }
    private struct AnyKey: CodingKey {
        var stringValue: String
        var intValue: Int? { nil }
        init(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { nil }
    }
}

/** A column as the data names it: its label or field name, its type and format. */
public struct RowsWidgetColumn: Codable, Sendable, Equatable {
    public var id: String
    public var name: String
    /** The field's data type ("string", "decimal", "date", …). */
    public var type: String
    /** The column's format (#959); nil: by the cells' type, unit and currency, or one this build does not know. */
    public var format: FieldFormat?

    public init(id: String, name: String, type: String = "string", format: FieldFormat? = nil) {
        self.id = id
        self.name = name
        self.type = type
        self.format = format
    }

    private enum CodingKeys: String, CodingKey { case id, name, type, format }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        // Without an id no cell can be found.
        id = try c.decode(String.self, forKey: .id)
        let name = c.lenient(String.self, .name)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        self.name = name.isEmpty ? id : name
        type = c.lenient(String.self, .type) ?? "string"
        format = c.lenient(FieldFormat.self, .format)
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(name, forKey: .name)
        try c.encode(type, forKey: .type)
        // Explicit null, as the server sends it.
        try c.encode(format, forKey: .format)
    }
}

/** One row: a measure cell per column id. */
public struct RowsWidgetRow: Codable, Sendable, Equatable {
    public var cells: [String: MeasureCell]

    public init(cells: [String: MeasureCell]) {
        self.cells = cells
    }

    private enum CodingKeys: String, CodingKey { case cells }

    /** A cell that does not decode is dropped (it reads "—"), not the row. */
    private struct LenientCell: Decodable {
        var cell: MeasureCell?
        init(from decoder: Decoder) throws { cell = try? MeasureCell(from: decoder) }
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let cells = try c.decode([String: LenientCell].self, forKey: .cells)
        self.cells = cells.compactMapValues(\.cell)
    }
}

/** A rows widget's data: the rows in the binding's sort, at most its limit. */
public struct RowsWidgetData: Codable, Sendable, Equatable {
    /** ROWS_COLUMNS_MAX and ROWS_LIMIT_MAX. */
    public static let maxColumns = 8
    public static let maxRows = 50

    /** ok, no_data (no rows), stale (a last valid snapshot, a failing or overdue source) or outage (the query failed). */
    public var status: DeviceTileStatus
    /** The source's connections and their health, as a measure widget's. */
    public var sourceHealth: [MeasureSourceHealth]?
    public var columns: [RowsWidgetColumn]
    public var rows: [RowsWidgetRow]
    /** Every matching row (or combination), also those beyond the limit. */
    public var totalRows: Int
    /** The rows are distinct combinations of the columns' values, not the table's rows. */
    public var distinct: Bool
    /** ADR 0025; nil without freshness. */
    public var freshness: WidgetFreshness?
    /**
     * When the rows must no longer be shown (#539, ADR 0022): the retention
     * deadline of the data they were read from (ISO 8601); nil without one.
     */
    public var expiresAt: String?
    /** The source warnings (#1023), e.g. "data_source_not_synced"; empty without. */
    public var warnings: [String]

    public init(
        status: DeviceTileStatus = .ok, sourceHealth: [MeasureSourceHealth]? = nil, columns: [RowsWidgetColumn],
        rows: [RowsWidgetRow], totalRows: Int? = nil, distinct: Bool = false, freshness: WidgetFreshness? = nil,
        expiresAt: String? = nil, warnings: [String] = []
    ) {
        self.status = status
        self.sourceHealth = sourceHealth
        // Two columns with one id would draw the same cells twice.
        var seen = Set<String>()
        self.columns = Array(columns.filter { seen.insert($0.id).inserted }.prefix(Self.maxColumns))
        self.rows = Array(rows.prefix(Self.maxRows))
        self.totalRows = max(totalRows ?? rows.count, self.rows.count)
        self.distinct = distinct
        self.freshness = freshness
        self.expiresAt = expiresAt
        self.warnings = warnings
    }

    private enum CodingKeys: String, CodingKey {
        case status, sourceHealth, columns, rows, totalRows, distinct, freshness, expiresAt, warnings
    }

    /** The retention deadline as a date; nil without one or when it is unreadable. */
    public var expirationDate: Date? { expiresAt.flatMap(ISODate.parse) }

    /** Whether the rows are past their retention deadline; an unreadable deadline counts as passed. */
    public func expired(at now: Date) -> Bool {
        guard let expiresAt else { return false }
        return ISODate.parse(expiresAt).map { $0 <= now } ?? true
    }

    /**
     * The data as a screen may show it at `now` (#539, ADR 0022): once
     * expired, no rows and no count are left, and the widget reads "Data
     * not available", as an expired measure widget does. The columns'
     * names stay: they are the widget's, not the data's.
     */
    public func shown(at now: Date) -> RowsWidgetData {
        guard expired(at: now) else { return self }
        var shown = self
        shown.rows = []
        shown.totalRows = 0
        shown.distinct = false
        shown.status = .outage
        return shown
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        // Both arrays are what a rows widget is; a damaged element is dropped.
        let columns = try c.decode(LossyArray<RowsWidgetColumn>.self, forKey: .columns).elements
        let rows = try c.decode(LossyArray<RowsWidgetRow>.self, forKey: .rows).elements
        let health = c.lossyArray(MeasureSourceHealth.self, .sourceHealth)
        self.init(
            status: c.lenient(DeviceTileStatus.self, .status) ?? .ok, sourceHealth: health.isEmpty ? nil : health,
            columns: columns, rows: rows, totalRows: c.lenient(Int.self, .totalRows).map { max(0, $0) },
            distinct: c.lenient(Bool.self, .distinct) ?? false, freshness: c.lenient(WidgetFreshness.self, .freshness),
            expiresAt: c.lenient(String.self, .expiresAt), warnings: c.lossyArray(String.self, .warnings))
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(status, forKey: .status)
        try c.encodeIfPresent(sourceHealth, forKey: .sourceHealth)
        try c.encode(columns, forKey: .columns)
        try c.encode(rows, forKey: .rows)
        try c.encode(totalRows, forKey: .totalRows)
        try c.encode(distinct, forKey: .distinct)
        try c.encodeIfPresent(freshness, forKey: .freshness)
        try c.encodeIfPresent(expiresAt, forKey: .expiresAt)
        if !warnings.isEmpty { try c.encode(warnings, forKey: .warnings) }
    }
}

extension DashboardPayload {
    /**
     * The payload without rows past their retention deadline (#539, ADR
     * 0022): what a restored cache may still hold. Unchanged when nothing
     * expired.
     */
    public func droppingExpiredRows(at now: Date) -> DashboardPayload {
        guard case .v2(var payload) = self else { return self }
        var changed = false
        payload.slides = payload.slides.map { slide in
            var slide = slide
            slide.widgets = slide.widgets.map { widget in
                guard case .rows(let options, let data) = widget.content else { return widget }
                let shown = data.shown(at: now)
                guard shown != data else { return widget }
                var widget = widget
                widget.content = .rows(options, shown)
                changed = true
                return widget
            }
            return slide
        }
        return changed ? .v2(payload) : self
    }
}

/** A rows widget's label: its own, else "Rows" ("Zeilen"), as the server's `rowsWidgetLabel`. */
public func rowsWidgetLabel(_ label: String?, _ language: ScreenLanguage) -> String {
    let trimmed = label?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    return trimmed.isEmpty ? KitStrings.text(.rowsLabel, language) : trimmed
}

extension RowsWidgetData {
    /**
     * A cell as shown: the shared formatter (`MeasureCell.text`) in the
     * column's format, a day or timestamp in the screen language's date
     * format; "—" for a missing cell.
     */
    public func text(
        _ row: RowsWidgetRow, column: RowsWidgetColumn, language: ScreenLanguage, timeZone: TimeZone = .current
    ) -> String {
        guard let cell = row.cells[column.id] else { return "—" }
        return cell.text(language: language, timeZone: timeZone, format: column.format)
    }

    /** Every row's cells as shown, in column order. */
    public func texts(language: ScreenLanguage, timeZone: TimeZone = .current) -> [[String]] {
        rows.map { row in columns.map { text(row, column: $0, language: language, timeZone: timeZone) } }
    }

    /** Whether a column's values are numbers: tabular figures at the end of their column (rowsColumnNumeric). */
    public func numeric(_ column: RowsWidgetColumn) -> Bool {
        StudioLayout.rowsColumnNumeric(column.type)
    }

    /**
     * The freshness and source health as a measure widget reads them, so
     * the rows widget words its freshness line and source notices alike
     * (ADR 0025; #649, #676).
     */
    var health: MeasureWidgetData {
        MeasureWidgetData(
            sourceHealth: sourceHealth, scope: nil, metadata: nil, result: nil, error: nil, exclusions: [],
            freshness: freshness, status: status)
    }

    /** The line instead of the rows: "Data not available" when the query failed, "No rows" without any. */
    public func viewerEmpty(language: ScreenLanguage) -> String? {
        if status == .outage { return KitStrings.text(.measureUnavailable, language) }
        if rows.isEmpty || columns.isEmpty { return KitStrings.text(.rowsEmpty, language) }
        return nil
    }

    /** "Imports from Apple team are paused." per source that is not ok, as on measure widgets. */
    public func viewerSourceNotices(language: ScreenLanguage) -> [MeasureNotice] {
        health.viewerSourceNotices(language: language)
    }

    public func freshnessLines(
        now: Date = Date(), language: ScreenLanguage = .en, timeZone: TimeZone = .current,
        region: Locale = .autoupdatingCurrent
    ) -> (warning: String?, footer: [String]) {
        health.freshnessLines(now: now, language: language, timeZone: timeZone, region: region)
    }

    public func showsFreshnessLine(now: Date = Date(), language: ScreenLanguage = .en) -> Bool {
        health.showsFreshnessLine(now: now, language: language)
    }

    public func freshnessSourceLayout(
        width: Double?, scroll: Bool, fontScale: Double, points: Double? = nil, now: Date = Date(),
        language: ScreenLanguage = .en
    ) -> MeasureWidgetData.FreshnessSourceLayout? {
        health.freshnessSourceLayout(
            width: width, scroll: scroll, fontScale: fontScale, points: points, now: now, language: language)
    }

    /**
     * "Last valid data" on stale rows the other lines do not explain: no
     * overdue warning and no failing source of their own.
     */
    public func showsStaleLine(now: Date = Date(), language: ScreenLanguage = .en) -> Bool {
        status == .stale && freshnessLines(now: now, language: language).warning == nil
            && viewerSourceNotices(language: language).isEmpty
    }

    /// "Not synced. Showing earlier data." for rows read from a source
    /// turned off on its connection (#1023), as a measure tile; nil without
    /// the warning or when the query failed.
    public func notSyncedLine(language: ScreenLanguage) -> String? {
        status == .outage ? nil : MeasureWidgetData.notSyncedLine(warnings, language: language)
    }

    /// "2 sources have problems": the source notices in one line, for a tile
    /// they do not fit (the scroll card and the detail sheet list them all).
    public func sourceSummary(language: ScreenLanguage) -> String? {
        let count = viewerSourceNotices(language: language).count
        return count >= 2 ? KitStrings.text(.rowsSourceProblems, language, count) : nil
    }

    /**
     * The lines under the table besides "N of M rows" and the distinct
     * note, in the order RowsWidgetView draws them; nil is a line of the
     * freshness line. They decide how many rows fit. `summarizeSources`:
     * the source notices as one line (`sourceSummary`).
     */
    public func footerLines(
        now: Date = Date(), language: ScreenLanguage = .en, freshnessLineCount: Int = 1,
        summarizeSources: Bool = false
    ) -> [String?] {
        var lines: [String?] = []
        if showsStaleLine(now: now, language: language) { lines.append(KitStrings.text(.measureStale, language)) }
        if let line = notSyncedLine(language: language) { lines.append(line) }
        if showsFreshnessLine(now: now, language: language) {
            if let warning = freshnessLines(now: now, language: language).warning {
                lines.append("⚠ \(warning)")
            } else {
                lines += Array(repeating: nil, count: max(1, freshnessLineCount))
            }
        }
        if summarizeSources, let summary = sourceSummary(language: language) {
            lines.append(summary)
        } else {
            lines += viewerSourceNotices(language: language).map { $0.text }
        }
        return lines
    }

    /// The footer lines of a fitted tile, with as many freshness lines as
    /// the form over several sources that fits `width` takes (#784).
    func footer(
        width: Double, fontScale: Double, points: Double?, now: Date, language: ScreenLanguage,
        summarizeSources: Bool = false
    ) -> [String?] {
        let count =
            health.freshnessSourceLines(width: width, fontScale: fontScale, points: points, now: now, language: language)?
            .count ?? 1
        return footerLines(
            now: now, language: language, freshnessLineCount: count, summarizeSources: summarizeSources)
    }

    /** "12 of 240 rows"; "12 of 240 combinations" when the rows are distinct combinations. */
    public static func rowsLine(_ shown: Int, _ total: Int, distinct: Bool = false, language: ScreenLanguage) -> String {
        KitStrings.text(distinct ? .rowsShownDistinct : .rowsShown, language, shown, total)
    }

    /** "1 row", "240 rows". */
    public static func count(_ count: Int, language: ScreenLanguage) -> String {
        KitStrings.text(count == 1 ? .rowsOne : .rowsOther, language, count)
    }

    /**
     * How the table fits its tile, as the domain lays it out
     * (StudioLayout.rowsWidgetRowsShown and rowsWidgetColumnWidths, the
     * port of packages/domain's rows layout): the rows shown, one line each,
     * the "N of M rows" line (also when the server's limit left rows out)
     * and the column widths in units, from the heads and the cells as
     * shown (text that does not fit its column ends in "…" when drawn).
     * Distinct combinations say so in the "N of M" line ("3 of 20
     * combinations"), or, when every row fits with it, in a note of their
     * own; never both. Source notices that leave no room for a row (or do
     * not fit at all) become one line, "2 sources have problems". Without
     * a box (scroll cards, which grow with their content), every row and
     * every notice.
     */
    public func fit(
        label: String, box: (width: Double, height: Double)?, fontScale: Double, pixel: Double? = nil,
        points: Double? = nil, now: Date = Date(), language: ScreenLanguage = .en, timeZone: TimeZone = .current
    ) -> StudioLayout.RowsTableFit {
        let texts = texts(language: language, timeZone: timeZone)
        let note = KitStrings.text(.rowsDistinct, language)
        let emptyLine = viewerEmpty(language: language)
        let empty = emptyLine != nil
        let line = { [distinct] (shown: Int, total: Int) in
            Self.rowsLine(shown, total, distinct: distinct, language: language)
        }
        guard let box else {
            let rowsLine = totalRows > rows.count && !empty ? line(rows.count, totalRows) : nil
            return StudioLayout.RowsTableFit(
                shown: empty ? 0 : rows.count, rowsLine: rowsLine, columnWidths: nil, cells: texts,
                distinctLine: distinct && rowsLine == nil && !empty ? note : nil)
        }
        func layout(_ footer: [String?]) -> StudioLayout.RowsLayout {
            StudioLayout.rowsWidgetLayout(
                label: label, width: box.width, height: box.height, fontScale: fontScale, footer: footer,
                pixel: pixel, font: .tv, points: points)
        }
        let footer = { (summarize: Bool) in
            self.footer(
                width: box.width, fontScale: fontScale, points: points, now: now, language: language,
                summarizeSources: summarize)
        }
        let summary = sourceSummary(language: language)
        if let emptyLine {
            // No table: the empty line and the footer; the notices as one
            // line when they do not all fit.
            let summarize = summary != nil && layout([emptyLine] + footer(false)).fixedHeight > box.height + 1e-9
            return StudioLayout.RowsTableFit(
                shown: 0, rowsLine: nil, columnWidths: nil, cells: texts,
                sourceSummary: summarize ? summary : nil)
        }
        let widths = StudioLayout.rowsWidgetColumnWidths(
            width: box.width,
            columns: columns.enumerated().map { index, column in
                StudioLayout.RowsLayoutColumn(
                    head: column.name, numeric: numeric(column), cells: texts.map { $0[index] })
            }, fontScale: fontScale, pixel: pixel, font: .tv, points: points)
        // Distinct combinations always say so (rowsWidgetDistinctShown): the
        // note while every row fits with it, else the count line, also
        // where only the note's room cut a row; never both.
        func shown(_ footer: [String?]) -> (shown: Int, rowsLine: String?, note: Bool) {
            if distinct {
                return StudioLayout.rowsWidgetDistinctShown(
                    label: label, width: box.width, height: box.height, fontScale: fontScale, rows: rows.count,
                    total: totalRows, footer: footer, note: note, pixel: pixel, font: .tv, points: points,
                    rowsLine: line)
            }
            let fit = StudioLayout.rowsWidgetRowsShown(
                label: label, width: box.width, height: box.height, fontScale: fontScale, rows: rows.count,
                total: totalRows, footer: footer, pixel: pixel, font: .tv, points: points, rowsLine: line)
            return (fit.shown, fit.rowsLine, false)
        }
        var fit = shown(footer(false))
        // Notices that leave no row: one line for them on the tile.
        let summarize = summary != nil && fit.shown == 0
        if summarize { fit = shown(footer(true)) }
        return StudioLayout.RowsTableFit(
            shown: fit.shown, rowsLine: fit.rowsLine, columnWidths: widths, cells: texts,
            distinctLine: fit.note ? note : nil, sourceSummary: summarize ? summary : nil)
    }
}

extension StudioLayout {
    public struct RowsTableFit: Sendable, Equatable {
        /** The rows drawn, the first ones. */
        public var shown: Int
        /** "12 of 240 rows" when rows are left out; nil when all are drawn. */
        public var rowsLine: String?
        /** The columns' widths in units, padding included; nil: not fitted (scroll cards). */
        public var columnWidths: [Double]?
        /** Every row's cells as shown, in column order. */
        public var cells: [[String]]
        /** "Distinct combinations" where the "N of M" line does not say so. */
        public var distinctLine: String? = nil
        /** "2 sources have problems" in place of the source notices that do not fit the tile. */
        public var sourceSummary: String? = nil
    }
}
