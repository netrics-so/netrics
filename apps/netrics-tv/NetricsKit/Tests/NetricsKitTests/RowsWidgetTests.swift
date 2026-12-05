import Foundation
import Testing

@testable import NetricsKit

// The rows widget (#948, ADR 0032 §7): decoding (schemas 2 and 3, the
// payload the server records in apps/netrics-tv/fixtures), leniency
// towards unknown fields and damage, cells through the shared formatter in
// their column's format, the footer and the fitted table, the detail sheet,
// the words in English and German, `features=rows` and the offline cache.

/** One rows widget as the server writes it (the device payload's `rows` member). */
func rowsWidgetJSON(data: String? = nil, options: String = "{}", min: Bool = false) -> String {
    let data =
        data ?? """
            {"status": "ok",
             "columns": [
               {"id": "name", "name": "Name", "type": "string", "format": null},
               {"id": "amount", "name": "Amount", "type": "decimal", "format": {"kind": "currency"}},
               {"id": "day", "name": "Day", "type": "date", "format": null},
               {"id": "share", "name": "Share", "type": "number", "format": {"kind": "percent", "base": "ratio", "decimals": 1}}
             ],
             "rows": [
               {"cells": {
                 "name": {"value": "Ada", "type": "string", "status": "ok"},
                 "amount": {"value": "1234.50", "type": "decimal", "unit": "currency", "currency": "EUR", "status": "ok"},
                 "day": {"value": "2026-11-24", "type": "date", "status": "ok"},
                 "share": {"value": 0.125, "type": "number", "status": "ok"}}},
               {"cells": {
                 "name": {"value": "Bob", "type": "string", "status": "ok"},
                 "amount": {"value": "7.00", "type": "decimal", "unit": "currency", "currency": "USD", "status": "ok"},
                 "day": {"value": null, "type": "date", "status": "missing"},
                 "share": {"value": 0.5, "type": "number", "status": "ok"}}}
             ],
             "totalRows": 12, "distinct": false,
             "freshness": {"kind": "continuous", "stream": "People", "fetchedAt": "2026-12-05T08:00:00.000Z"}}
            """
    return """
        {"id": "w-rows", "type": "rows", "x": 0, "y": 0, "w": 6, "h": 4, \(min ? #""min": {"w": 4, "h": 3},"# : "")
         "label": "People", "options": \(options), "data": \(data)}
        """
}

func rowsSlides(_ widgets: String...) -> String {
    """
    [{"id": "\(slideA)", "name": "Rows", "durationSec": 30, "background": null, "widgets": [\(widgets.joined(separator: ","))]}]
    """
}

func rowsWidget(_ payload: DeviceDashboardV2, at index: Int = 0) throws -> RowsWidgetData {
    let widget = try #require(payload.slides.first?.widgets[index])
    guard case .rows(_, let data) = widget.content else {
        Issue.record("expected .rows, got \(widget.content)")
        throw CancellationError()
    }
    return data
}

/** The payload apps/server/src/rows-widget.test.ts records (`pnpm fixtures:tv`). */
enum RowsServerFixture {
    static let url = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // NetricsKitTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // NetricsKit
        .appendingPathComponent("../fixtures/rows-widget-device.json")
        .standardizedFileURL

    static var json: String { try! String(contentsOf: url, encoding: .utf8) }
}

@Suite struct RowsWidgetDecodingTests {
    @Test func decodesColumnsRowsAndCells() throws {
        let payload = v2Payload(slides: rowsSlides(rowsWidgetJSON()))
        let widget = try #require(payload.slides.first?.widgets.first)
        #expect(widget.type == "rows")
        #expect(widget.label == "People")
        let data = try rowsWidget(payload)
        #expect(data.status == .ok)
        #expect(data.columns.map(\.id) == ["name", "amount", "day", "share"])
        #expect(data.columns[1].format == .currency())
        #expect(data.columns[3].format == .percent(base: .ratio, decimals: 1))
        #expect(data.rows.count == 2)
        #expect(data.rows[0].cells["amount"]?.currency == "EUR")
        #expect(data.totalRows == 12)
        #expect(!data.distinct)
        #expect(data.freshness?.stream == "People")
    }

    @Test func decodesSchema3WithItsMinimum() throws {
        let payload = v3Payload(slides: rowsSlides(rowsWidgetJSON(min: true)))
        let widget = try #require(payload.slides.first?.widgets.first)
        #expect(widget.minimum == StudioMinimum(w: 4, h: 3))
        #expect(try rowsWidget(payload).rows.count == 2)
        // This build knows the type: it reflows with its own minimum.
        #expect(StudioLayout.minimumSize(.rows) == (4, 3))
        #expect(ScreenView.layoutWidgets(payload.slides[0]).first?.type == .rows)
    }

    /// What #1017 serves to a client that sends `features=rows`.
    @Test func decodesThePayloadTheServerRecords() throws {
        let payload = v3Payload(slides: rowsSlides(RowsServerFixture.json))
        let widget = try #require(payload.slides.first?.widgets.first)
        #expect(widget.label == "People")
        #expect(widget.placement == StudioPlacement(x: 0, y: 0, w: 6, h: 4))
        let data = try rowsWidget(payload)
        #expect(data.columns.map(\.name) == ["Name", "amount", "note"])
        #expect(data.columns[1].format == .currency())
        #expect(data.totalRows == 3)
        #expect(data.rows.count == 2)
        let texts = data.texts(language: .en)
        #expect(texts[0][0] == "Ada")
        #expect(texts[0][1] == "12.50 EUR")
        #expect(texts[1][1] == "7.00 USD")
        // Text the server cut at 200 characters, and a missing value.
        #expect(texts[0][2].count == 200 && texts[0][2].hasSuffix("…"))
        #expect(texts[1][2] == "—")
        #expect(data.sourceHealth == nil)
    }

    @Test func ignoresUnknownFields() throws {
        let json = rowsWidgetJSON(
            data: """
                {"status": "ok", "newThing": [1, 2], "sourceHealth": [],
                 "columns": [{"id": "n", "name": "N", "type": "string", "format": null, "align": "left"},
                             {"id": "v", "name": "V", "type": "integer", "format": {"kind": "sparkle"}}],
                 "rows": [{"cells": {"n": {"value": "a", "type": "string", "status": "ok", "tone": "up"},
                                     "v": {"value": 3, "type": "integer", "status": "ok"}}, "key": "k1"}],
                 "totalRows": 1, "distinct": true}
                """, options: #"{"density": "compact"}"#)
        let data = try rowsWidget(v2Payload(slides: rowsSlides(json)))
        #expect(data.columns.count == 2)
        // A format of a kind this build does not know: the cell reads by its type.
        #expect(data.columns[1].format == nil)
        #expect(data.texts(language: .en) == [["a", "3"]])
        #expect(data.distinct)
    }

    @Test func dropsDamagedColumnsRowsAndCellsNotTheWidget() throws {
        let json = rowsWidgetJSON(
            data: """
                {"status": "glowing",
                 "columns": [{"name": "no id"}, {"id": "n", "type": "string"}, 7, {"id": "n", "name": "twice"},
                             {"id": "v", "name": "V", "type": "integer", "format": {"kind": "number", "decimals": 99}}],
                 "rows": ["oops", {"cells": 3},
                          {"cells": {"n": {"value": "a", "type": "string", "status": "ok"}, "v": {"type": "integer"}}}],
                 "totalRows": -4}
                """)
        let data = try rowsWidget(v2Payload(slides: rowsSlides(json)))
        // An unknown status shows the rows without a notice.
        #expect(data.status == .ok)
        // The column without an id and the repeated id are dropped; a missing
        // name is the id; an impossible format reads as none.
        #expect(data.columns.map(\.id) == ["n", "v"])
        #expect(data.columns[0].name == "n")
        #expect(data.columns[1].format == nil)
        #expect(data.rows.count == 1)
        // The damaged cell reads "—".
        #expect(data.texts(language: .en) == [["a", "—"]])
        #expect(data.totalRows == 1)
        #expect(!data.distinct)
    }

    @Test func aWidgetWithoutColumnsOrRowsIsUnsupported() throws {
        for data in [
            "null", #""rows""#, #"{"status": "ok", "rows": []}"#, #"{"status": "ok", "columns": []}"#,
            #"{"columns": {}, "rows": []}"#,
        ] {
            let payload = v2Payload(slides: rowsSlides(rowsWidgetJSON(data: data), rowsWidgetJSON()))
            let widgets = try #require(payload.slides.first?.widgets)
            // Never a crash, and the slide keeps its other widgets.
            #expect(widgets.count == 2)
            #expect(widgets[0].content == .unsupported, "\(data)")
            #expect(WidgetDetail.available(widgets[0]) == false)
            _ = try rowsWidget(payload, at: 1)
        }
    }

    @Test func capsColumnsAndRowsAtTheContractsLimits() {
        let columns = (0..<10).map { RowsWidgetColumn(id: "c\($0)", name: "C\($0)") }
        let row = RowsWidgetRow(cells: [:])
        let data = RowsWidgetData(columns: columns, rows: Array(repeating: row, count: 60), totalRows: 80)
        #expect(data.columns.count == 8)
        #expect(data.rows.count == 50)
        #expect(data.totalRows == 80)
    }

    @Test func roundTripsThroughTheCache() throws {
        for json in [rowsWidgetJSON(), RowsServerFixture.json] {
            let payload = v3Payload(slides: rowsSlides(json))
            let data = try JSONEncoder().encode(DashboardPayload.v2(payload))
            let decoded = try JSONDecoder().decode(DashboardPayload.self, from: data)
            #expect(decoded == .v2(payload))
        }
    }

    @Test func asksForRowsWithTheOtherFeatures() {
        #expect(DeviceClient.dashboardFeatures.split(separator: ",").contains("rows"))
        #expect(DeviceClient.dashboardFeatures == "measure_split,items,state,rows")
    }
}

@Suite struct RowsWidgetTextTests {
    private func data() throws -> RowsWidgetData {
        try rowsWidget(v2Payload(slides: rowsSlides(rowsWidgetJSON())))
    }

    @Test func cellsUseTheSharedFormatterInTheirColumnsFormat() throws {
        let data = try data()
        let utc = TimeZone(identifier: "UTC")!
        #expect(data.texts(language: .en, timeZone: utc) == [
            ["Ada", "1,234.50 EUR", "Nov 24, 2026", "12.5%"],
            ["Bob", "7.00 USD", "—", "50.0%"],
        ])
        #expect(data.texts(language: .de, timeZone: utc) == [
            ["Ada", "1.234,50 EUR", "24.11.2026", "12,5%"],
            ["Bob", "7,00 USD", "—", "50,0%"],
        ])
        // Exactly what MeasureCell.text says with the column's format.
        for row in data.rows {
            for column in data.columns {
                let cell = try #require(row.cells[column.id])
                #expect(
                    data.text(row, column: column, language: .en, timeZone: utc)
                        == cell.text(language: .en, timeZone: utc, format: column.format))
            }
        }
        #expect(data.numeric(data.columns[1]) && !data.numeric(data.columns[0]) && !data.numeric(data.columns[2]))
    }

    @Test(arguments: [ScreenLanguage.en, .de])
    func wordsInEnglishAndGerman(language: ScreenLanguage) {
        let en = language == .en
        #expect(rowsWidgetLabel(nil, language) == (en ? "Rows" : "Zeilen"))
        #expect(rowsWidgetLabel("  ", language) == (en ? "Rows" : "Zeilen"))
        #expect(rowsWidgetLabel("People", language) == "People")
        #expect(RowsWidgetData.rowsLine(10, 240, language: language) == (en ? "10 of 240 rows" : "10 von 240 Zeilen"))
        #expect(RowsWidgetData.count(1, language: language) == (en ? "1 row" : "1 Zeile"))
        #expect(RowsWidgetData.count(3, language: language) == (en ? "3 rows" : "3 Zeilen"))
        #expect(KitStrings.text(.rowsDistinct, language) == (en ? "Distinct combinations" : "Unterschiedliche Kombinationen"))
        #expect(KitStrings.text(.rowsEmpty, language) == (en ? "No rows match." : "Keine passenden Zeilen."))
    }

    @Test func statesInsteadOfTheTable() throws {
        let outage = RowsWidgetData(status: .outage, columns: [], rows: [], totalRows: 0, distinct: true)
        #expect(outage.viewerEmpty(language: .en) == "Data not available")
        #expect(outage.viewerEmpty(language: .de) == "Daten nicht verfügbar")
        // No distinct note over nothing.
        #expect(outage.footerLines(language: .en).isEmpty)
        let shown = outage.fit(label: "People", box: nil, fontScale: 1, language: .en)
        #expect(shown.distinctLine == nil && shown.rowsLine == nil && shown.shown == 0)
        let empty = RowsWidgetData(
            status: .noData, columns: [RowsWidgetColumn(id: "n", name: "N")], rows: [], totalRows: 0)
        #expect(empty.viewerEmpty(language: .en) == "No rows match.")
        #expect(try data().viewerEmpty(language: .en) == nil)
    }

    @Test func footerSaysStaleFreshnessAndSources() throws {
        let now = ISODate.parse("2026-12-05T09:00:00.000Z")!
        var data = try data()
        #expect(data.footerLines(now: now, language: .en) == [nil])
        data.status = .stale
        #expect(data.footerLines(now: now, language: .en) == ["Last valid data", nil])
        // A failing source explains the stale rows itself.
        data.sourceHealth = [
            MeasureSourceHealth(connectionId: "c1", name: "CRM", status: "outage", lastSuccessAt: nil)
        ]
        #expect(!data.showsStaleLine(now: now, language: .en))
        let lines = data.footerLines(now: now, language: .de)
        #expect(lines.last == KitStrings.text(.measureSourceOutage, .de, "CRM"))
    }

    @Test func detailSheetListsEveryRow() throws {
        let payload = v2Payload(slides: rowsSlides(rowsWidgetJSON()))
        let widget = try #require(payload.slides.first?.widgets.first)
        #expect(WidgetDetail.available(widget))
        let detail = try #require(
            WidgetDetail.make(
                widget, now: ISODate.parse("2026-12-05T09:00:00.000Z")!, language: .en,
                timeZone: TimeZone(identifier: "UTC")!))
        #expect(detail.title == "People")
        #expect(detail.text(.value) == "2 of 12 rows")
        // Every cell keeps its column's name, the first two too.
        #expect(detail.items.map(\.label) == ["Name: Ada", "Name: Bob"])
        #expect(detail.items.map(\.value) == ["", ""])
        #expect(
            detail.items[0].lines.map(\.text) == ["Amount: 1,234.50 EUR", "Day: Nov 24, 2026", "Share: 12.5%"])
        #expect(detail.items[1].lines.map(\.text) == ["Amount: 7.00 USD", "Day: —", "Share: 50.0%"])
        #expect(detail.text(.updated) != nil)
        #expect(detail.text == nil)
    }
}

@Suite struct RowsTableFitTests {
    private static let box = StudioRender.contentBox(StudioPlacement(x: 0, y: 0, w: 6, h: 4), showHeader: true)

    private static func data(rows: Int, total: Int, note: String = "short") -> RowsWidgetData {
        RowsWidgetData(
            columns: [
                RowsWidgetColumn(id: "name", name: "Name"), RowsWidgetColumn(id: "note", name: "Note"),
                RowsWidgetColumn(id: "amount", name: "Amount", type: "decimal", format: .currency()),
            ],
            rows: (0..<rows).map { index in
                RowsWidgetRow(cells: [
                    "name": MeasureCell(value: .text("Person \(index)"), type: "string", unit: nil, currency: nil, status: "ok"),
                    "note": MeasureCell(value: .text(note), type: "string", unit: nil, currency: nil, status: "ok"),
                    "amount": MeasureCell(
                        value: .text("\(index * 100).5"), type: "decimal", unit: "currency", currency: "EUR", status: "ok"),
                ])
            }, totalRows: total)
    }

    @Test func showsTheRowsThatFitAndSaysHowManyThereAre() {
        let data = Self.data(rows: 50, total: 240)
        for fontScale in [1.0, 1.3] {
            let fit = data.fit(label: "People", box: Self.box, fontScale: fontScale, language: .en)
            #expect(fit.shown > 0 && fit.shown < 50)
            #expect(fit.rowsLine == "\(fit.shown) of 240 rows")
            #expect(fit.columnWidths?.count == 3)
        }
        // Fewer at the larger font scale.
        let small = data.fit(label: "People", box: Self.box, fontScale: 1, language: .en).shown
        let large = data.fit(label: "People", box: Self.box, fontScale: 1.3, language: .en).shown
        #expect(large < small)
    }

    @Test func rowsTheServersLimitLeftOutAreCountedToo() {
        let data = Self.data(rows: 2, total: 9)
        let fit = data.fit(label: "People", box: Self.box, fontScale: 1, language: .de)
        #expect(fit.shown == 2)
        #expect(fit.rowsLine == "2 von 9 Zeilen")
        let all = Self.data(rows: 2, total: 2).fit(label: "People", box: Self.box, fontScale: 1, language: .en)
        #expect(all.rowsLine == nil)
    }

    @Test func aLongTextTakesItsShareAndNumbersKeepTheirWidth() throws {
        let note = String(repeating: "word ", count: 39) + "end…"
        let data = Self.data(rows: 5, total: 5, note: note)
        let fit = data.fit(label: "People", box: Self.box, fontScale: 1, points: 1, language: .en)
        // One line per row: a long note never pushes rows off the tile.
        #expect(fit.shown == 5)
        let widths = try #require(fit.columnWidths)
        #expect(abs(widths.reduce(0, +) - Self.box.width) < 1e-6)
        // The amount keeps what it needs, the note takes the rest.
        let amount = StudioLayout.measureTextWidth("400.50 EUR", fontSize: 28, weight: .regular, font: .tv, points: 1)
        #expect(widths[2] >= amount + StudioLayout.MeasureTableMetrics.cellPadding)
        #expect(widths[1] > widths[0] && widths[1] > widths[2])
        // The cells as shown; the view cuts what does not fit with "…".
        #expect(fit.cells[0] == ["Person 0", note, "0.50 EUR"])
        // A scroll card grows instead: every row, every word.
        let card = data.fit(label: "People", box: nil, fontScale: 1, language: .en)
        #expect(card.shown == 5 && card.cells[0][1] == note && card.rowsLine == nil && card.columnWidths == nil)
    }

    @Test func anEmptyOrFailedTableShowsNoRows() {
        let outage = RowsWidgetData(status: .outage, columns: [], rows: [], totalRows: 0)
        let fit = outage.fit(label: "People", box: Self.box, fontScale: 1, language: .en)
        #expect(fit.shown == 0 && fit.rowsLine == nil)
    }

    @Test func distinctCombinationsSaySoInTheCountOrANote() {
        var many = Self.data(rows: 50, total: 240)
        many.distinct = true
        let cut = many.fit(label: "People", box: Self.box, fontScale: 1, language: .en)
        // The "N of M" line names them: no line of its own.
        #expect(cut.rowsLine == "\(cut.shown) of 240 combinations")
        #expect(cut.distinctLine == nil)
        var few = Self.data(rows: 2, total: 2)
        few.distinct = true
        let all = few.fit(label: "People", box: Self.box, fontScale: 1, language: .de)
        #expect(all.rowsLine == nil)
        #expect(all.distinctLine == "Unterschiedliche Kombinationen")
        // A scroll card alike.
        #expect(few.fit(label: "People", box: nil, fontScale: 1, language: .en).distinctLine == "Distinct combinations")
        #expect(many.fit(label: "People", box: nil, fontScale: 1, language: .en).rowsLine == "50 of 240 combinations")
        // On a tight tile one of the two always says it.
        let tight = StudioRender.contentBox(StudioPlacement(x: 0, y: 0, w: 4, h: 3), showHeader: true)
        for rows in 1...3 {
            for fontScale in [1.0, 1.3] {
                var data = Self.data(rows: rows, total: rows)
                data.distinct = true
                let fit = data.fit(label: "People", box: tight, fontScale: fontScale, language: .en)
                // Never both lines: the note with every row, else the count.
                #expect(
                    (fit.distinctLine != nil && fit.rowsLine == nil && fit.shown == rows)
                        || (fit.distinctLine == nil && fit.rowsLine == "\(fit.shown) of \(rows) combinations"),
                    "\(rows) ×\(fontScale)")
            }
        }
        // The boundary: every row fits, but not with the note too.
        var boundary = Self.data(rows: 1, total: 1)
        boundary.distinct = true
        let label = "People"
        let footer = boundary.footerLines(language: .en)
        for height in stride(from: 150.0, through: 420, by: 1) {
            let box = (width: tight.width, height: height)
            let without = StudioLayout.rowsWidgetLayout(label: label, width: box.width, height: height, footer: footer, font: .tv)
            let with = StudioLayout.rowsWidgetLayout(
                label: label, width: box.width, height: height, footer: footer + ["Distinct combinations"], font: .tv)
            guard without.rowCapacity >= 1, with.rowCapacity == 0 else { continue }
            let fit = boundary.fit(label: label, box: box, fontScale: 1, language: .en)
            #expect(fit.distinctLine == nil, "\(height)")
            #expect(fit.rowsLine == "0 of 1 combinations", "\(height)")
            return
        }
        Issue.record("no boundary height found")
    }

    @Test func sourceNoticesThatDoNotFitBecomeOneLine() {
        var data = Self.data(rows: 3, total: 3)
        data.sourceHealth = (1...6).map {
            MeasureSourceHealth(
                connectionId: "c\($0)", name: "Connection with a long name \($0)", status: "outage", lastSuccessAt: nil)
        }
        let tight = StudioRender.contentBox(StudioPlacement(x: 0, y: 0, w: 4, h: 3), showHeader: true)
        let fit = data.fit(label: "People", box: tight, fontScale: 1, language: .en)
        #expect(fit.sourceSummary == "6 sources have problems")
        #expect(fit.shown >= 1)
        #expect(data.sourceSummary(language: .de) == "6 Quellen haben Probleme")
        // A large tile lists them all; so does a scroll card.
        let roomy = StudioRender.contentBox(StudioPlacement(x: 0, y: 0, w: 12, h: 8), showHeader: true)
        #expect(data.fit(label: "People", box: roomy, fontScale: 1, language: .en).sourceSummary == nil)
        #expect(data.fit(label: "People", box: nil, fontScale: 1, language: .en).sourceSummary == nil)
        // A failed query's notices alike.
        var outage = data
        outage.status = .outage
        outage.rows = []
        #expect(outage.fit(label: "People", box: tight, fontScale: 1, language: .en).sourceSummary != nil)
        // One notice stays itself.
        data.sourceHealth = Array(data.sourceHealth!.prefix(1))
        #expect(data.sourceSummary(language: .en) == nil)
    }
}

@Suite struct RowsWidgetRetentionTests {
    private static func data(expiresAt: String?) -> RowsWidgetData {
        RowsWidgetData(
            columns: [RowsWidgetColumn(id: "email", name: "E-mail")],
            rows: [
                RowsWidgetRow(cells: [
                    "email": MeasureCell(
                        value: .text("ada@example.com"), type: "string", unit: nil, currency: nil, status: "ok")
                ])
            ], totalRows: 4, distinct: true, expiresAt: expiresAt)
    }

    @Test func decodesTheDeadlineAndDropsTheRowsAfterIt() throws {
        let payload = v3Payload(slides: rowsSlides(RowsServerFixture.json))
        let widget = try #require(payload.slides.first?.widgets.first)
        #expect(widget.expirationDate == ISODate.parse("2099-01-01T00:00:00.000Z"))
        let data = Self.data(expiresAt: "2026-12-05T10:00:00.000Z")
        let before = ISODate.parse("2026-12-05T09:59:00.000Z")!
        let after = ISODate.parse("2026-12-05T10:00:00.000Z")!
        #expect(data.shown(at: before) == data)
        let expired = data.shown(at: after)
        #expect(expired.rows.isEmpty && expired.totalRows == 0)
        #expect(expired.viewerEmpty(language: .en) == "Data not available")
        #expect(expired.fit(label: "People", box: nil, fontScale: 1, language: .en).shown == 0)
        // An unreadable deadline counts as passed; none never expires.
        #expect(Self.data(expiresAt: "soon").expired(at: before))
        #expect(!Self.data(expiresAt: nil).expired(at: after))
    }

    @Test func theDetailSheetShowsNoExpiredRows() throws {
        let data = Self.data(expiresAt: "2026-12-05T10:00:00.000Z")
        let widget = DeviceWidget(
            id: "w", type: "rows", placement: StudioPlacement(x: 0, y: 0, w: 6, h: 4), label: "People",
            content: .rows(.init(), data))
        let fresh = try #require(WidgetDetail.make(widget, now: ISODate.parse("2026-12-05T09:00:00.000Z")!))
        #expect(fresh.items.count == 1)
        let late = try #require(WidgetDetail.make(widget, now: ISODate.parse("2026-12-05T11:00:00.000Z")!))
        #expect(late.items.isEmpty)
        #expect(late.text(.value) == "Data not available")
    }

    @Test func aRestoredCacheLosesExpiredRows() async throws {
        let slides = rowsSlides(
            rowsWidgetJSON(),
            """
            {"id": "w-old", "type": "rows", "x": 6, "y": 0, "w": 6, "h": 4, "label": "Old", "options": {},
             "data": {"status": "ok", "columns": [{"id": "n", "name": "N", "type": "string", "format": null}],
                      "rows": [{"cells": {"n": {"value": "ada@example.com", "type": "string", "status": "ok"}}}],
                      "totalRows": 1, "distinct": false, "expiresAt": "2026-09-29T09:00:00.000Z"}}
            """)
        let payload = DashboardPayload.v2(v2Payload(slides: slides))
        let h = Harness(
            credentials: { credentialsFor("a", clock: $0) },
            cached: CachedDashboard(etag: "\"v1\"", payload: payload, updatedAt: T0.addingTimeInterval(-60))
        ) { _ in [:] }
        await h.start()
        let state = await h.state
        guard case .v2(let restored) = try #require(state.payload) else {
            Issue.record("expected a schema 2/3 payload")
            return
        }
        let widgets = try #require(restored.slides.first?.widgets)
        try #require(widgets.count == 2)
        // The payload's other rows widget has no deadline and stays.
        guard case .rows(_, let kept) = widgets[0].content, case .rows(_, let dropped) = widgets[1].content else {
            Issue.record("expected rows widgets")
            return
        }
        #expect(kept.rows.count == 2)
        #expect(dropped.rows.isEmpty && dropped.status == .outage)
        // The stored copy loses them too, and the next poll fetches in full.
        let stored = try #require(h.cache.load())
        #expect(stored.payload == .v2(restored))
        #expect(stored.etag == nil)
        #expect(!String(decoding: try JSONEncoder().encode(stored), as: UTF8.self).contains("ada@example.com"))
    }

    @Test func aCacheWithoutExpiredRowsStaysAsItIs() async throws {
        let payload = DashboardPayload.v2(v3Payload(slides: rowsSlides(RowsServerFixture.json)))
        #expect(payload.droppingExpiredRows(at: T0) == payload)
        let entry = CachedDashboard(etag: "\"v1\"", payload: payload, updatedAt: T0)
        let h = Harness(credentials: { credentialsFor("a", clock: $0) }, cached: entry) { _ in [:] }
        await h.start()
        #expect(h.cache.load() == entry)
    }
}
