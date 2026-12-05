import NetricsKit
import SwiftUI

/**
 * The rows widget (#948, ADR 0032 §7) as netrics TV, iPad and iPhone draw
 * it: the label, a head row with the columns' names, the rows the server
 * sorted with each cell in its column's format, and the footer (the "N of
 * M rows" line, "Distinct combinations", "Last valid data", the freshness
 * line and source notices, as on measure widgets).
 *
 * On a slide (TV and the touch apps' screen view) the table is fitted to
 * its tile by the domain's rows layout (`RowsWidgetData.fit`): one line
 * per row, columns as wide as their heads and cells need, rows give way to
 * the footer, long data text ends in "…", nothing scrolls and nothing
 * takes focus, so the Siri Remote keeps moving between slides. In a scroll
 * card (iPhone portrait) the card grows with every row, its text whole,
 * and a table wider than the card scrolls sideways.
 */
struct RowsWidgetView: View {
    let label: String
    let data: RowsWidgetData
    let env: WidgetEnv
    var scroll = false
    /** Where the tile sits: the table shows the rows that fit; nil in scroll cards. */
    var placement: ScreenPlacement? = nil
    var now = Date()
    /** Tests only: draw this many rows instead of the fitted ones. */
    var rowsDrawn: Int? = nil

    private func font(_ size: Double, _ weight: Font.Weight = .regular) -> Font {
        env.font(size * env.fontScale, weight)
    }
    private var fitted: Bool { placement != nil && !scroll }
    private var box: (width: Double, height: Double)? {
        guard fitted, let placement else { return nil }
        return StudioRender.contentBox(placement.cells, showHeader: env.showHeader, unitBox: placement.unitBox)
    }
    /// Units per screen pixel: each line may round up to a pixel.
    private var pixel: Double? { env.u > 0 ? 1 / Double(env.u * Swift.max(1, env.displayScale)) : nil }
    /// Points per unit: under a point (iPad, iPhone) the system font draws wider.
    private var points: Double? { env.u > 0 ? Double(env.u) : nil }
    var fit: StudioLayout.RowsTableFit {
        data.fit(
            label: label, box: box, fontScale: env.fontScale, pixel: pixel, points: points, now: now,
            language: env.language)
    }
    private func line(_ size: Double, _ height: Double = StudioLayout.MeasureTableMetrics.lineHeight) -> CGFloat {
        env.pt(size * env.fontScale * height)
    }
    private func footer(_ height: Double = StudioLayout.MeasureTableMetrics.lineHeight) -> MeasureLineHeight {
        MeasureLineHeight(points: fitted ? line(24, height) : nil, fixed: fitted)
    }

    var body: some View {
        let fit = self.fit
        let shown = Swift.min(rowsDrawn ?? fit.shown, fit.cells.count)
        VStack(alignment: .leading, spacing: env.pt(12)) {
            Text(verbatim: label).font(font(36, .semibold)).foregroundStyle(env.colors.label)
                .lineLimit(scroll ? nil : 2)
                .modifier(MeasureLineHeight(points: fitted ? line(36) : nil, fixed: fitted))
            if let empty = data.viewerEmpty(language: env.language) {
                Text(verbatim: empty).font(font(28)).foregroundStyle(env.colors.muted).modifier(footer())
            } else if fitted {
                // None when not even a row fits: "0 of N rows" says so.
                if shown > 0 { table(Array(fit.cells.prefix(shown)), widths: fit.columnWidths) }
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    table(fit.cells, widths: nil)
                }
            }
            if let rowsLine = fit.rowsLine {
                Text(verbatim: rowsLine).font(font(24)).foregroundStyle(env.colors.muted).modifier(footer())
            }
            if let distinct = fit.distinctLine {
                Text(verbatim: distinct).font(font(24)).foregroundStyle(env.colors.muted).modifier(footer())
            }
            if data.showsStaleLine(now: now, language: env.language) {
                Text(KitStrings.text(.measureStale, env.language))
                    .font(font(24)).foregroundStyle(env.colors.warning).modifier(footer())
            }
            if let notSynced = data.notSyncedLine(language: env.language) {
                Text(verbatim: notSynced).font(font(24)).foregroundStyle(env.colors.warning).modifier(footer())
            }
            freshness
            if let summary = fit.sourceSummary {
                // The notices do not fit the tile: one line; the scroll card
                // and the detail sheet list them all.
                Text(verbatim: summary).font(font(24)).foregroundStyle(env.colors.muted).modifier(footer())
            } else {
                ForEach(data.viewerSourceNotices(language: env.language)) { notice in
                    Text(verbatim: notice.text).font(font(24)).foregroundStyle(env.colors.muted).modifier(footer())
                }
            }
        }
        .foregroundStyle(env.colors.text)
    }

    /// The freshness line (ADR 0025), as a measure tile draws it.
    @ViewBuilder private var freshness: some View {
        if data.showsFreshnessLine(now: now, language: env.language) {
            let lines = data.freshnessLines(now: now, language: env.language)
            let layout = data.freshnessSourceLayout(
                width: box?.width, scroll: scroll, fontScale: env.fontScale, points: points, now: now,
                language: env.language)
            if let warning = lines.warning {
                Text(verbatim: "⚠ \(warning)").font(font(24)).foregroundStyle(env.colors.warning).modifier(footer())
            } else if let layout {
                switch layout {
                case .lines(let lines):
                    sourceLines(lines, limit: scroll ? nil : 1)
                case .firstThatFits(let levels):
                    ViewThatFits(in: .horizontal) {
                        ForEach(Array(levels.enumerated()), id: \.offset) { index, lines in
                            sourceLines(lines, limit: index == levels.count - 1 ? nil : 1)
                        }
                    }
                }
            } else if scroll {
                if let first = lines.footer.first {
                    Text(verbatim: first).font(font(24).monospacedDigit()).foregroundStyle(env.colors.muted)
                }
            } else {
                ViewThatFits(in: .horizontal) {
                    ForEach(lines.footer, id: \.self) { line in
                        Text(verbatim: line).lineLimit(1)
                            .modifier(footer(StudioLayout.MeasureTableMetrics.freshnessLineHeight))
                    }
                }
                .font(font(24).monospacedDigit()).foregroundStyle(env.colors.muted)
            }
        }
    }

    private func sourceLines(_ lines: [String], limit: Int?) -> some View {
        VStack(alignment: .leading, spacing: env.pt(12)) {
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                Text(verbatim: line).lineLimit(limit)
                    .font(font(24).monospacedDigit()).foregroundStyle(env.colors.muted)
                    .modifier(footer(StudioLayout.MeasureTableMetrics.freshnessLineHeight))
            }
        }
    }

    /**
     * The table: heads in the cell role, semibold and muted; numbers with
     * tabular figures, aligned to the end of their column. Fitted, each
     * column is as wide as the fit counts it and each row one line.
     */
    private func table(_ rows: [[String]], widths: [Double]?) -> some View {
        let columns = data.columns
        let width = { (column: Int) -> Double? in
            widths.flatMap { $0.count == columns.count ? $0[column] : nil }
        }
        return Grid(alignment: .leading, horizontalSpacing: env.pt(fitted ? 0 : 20), verticalSpacing: env.pt(fitted ? 0 : 12)) {
            GridRow {
                ForEach(Array(columns.enumerated()), id: \.offset) { index, column in
                    cell(
                        Text(verbatim: column.name).font(font(28, .semibold)).foregroundStyle(env.colors.label),
                        width: width(index), trailing: data.numeric(column))
                }
            }
            ForEach(Array(rows.enumerated()), id: \.offset) { _, cells in
                GridRow {
                    ForEach(Array(zip(columns, cells).enumerated()), id: \.offset) { index, entry in
                        let numeric = data.numeric(entry.0)
                        cell(
                            Text(verbatim: entry.1).font(numeric ? font(28).monospacedDigit() : font(28)),
                            width: width(index), trailing: numeric)
                    }
                }
            }
        }
    }

    /// A fitted cell is one line (rowsWidgetLayout): as wide as the fit
    /// counts its column (`width` in units with 10 units of padding on each
    /// side), its text ending in "…" where it does not fit. A scroll card's
    /// cell wraps.
    @ViewBuilder private func cell(_ text: some View, width: Double?, trailing: Bool) -> some View {
        let alignment: Alignment = trailing ? .trailing : .leading
        if fitted {
            let line = text.lineLimit(1).truncationMode(.tail)
                .modifier(MeasureLineHeight(points: line(28), fixed: true))
            if let width {
                line.frame(width: Swift.max(0, env.pt(width - 20)), alignment: alignment).padding(env.pt(10))
            } else {
                line.frame(maxWidth: .infinity, alignment: alignment).padding(env.pt(10))
            }
        } else {
            text.multilineTextAlignment(trailing ? .trailing : .leading).frame(maxWidth: .infinity, alignment: alignment)
        }
    }
}
