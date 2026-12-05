#if canImport(AppKit)
    import AppKit
    import Foundation
    @testable import NetricsKit
    import SwiftUI
    import Testing

    @testable import NetricsUI

    /// The rows widget as netrics TV, iPad and iPhone draw it (#948): the
    /// rows the fit chooses, long text cut, fit the tile with the footer
    /// lines on 1080p and 4K TVs and at iPad and iPhone sizes, in every
    /// screen format, in English and German, at every theme font scale;
    /// a scroll card draws every row.
    @MainActor @Suite struct RowsWidgetViewTests {
        private static let now = Date(timeIntervalSince1970: 1_795_000_000)

        private static func data(distinct: Bool = true, stale: Bool = true) -> RowsWidgetData {
            let notes = ["", "Renewal due", String(repeating: "Called twice about the invoice ", count: 6)]
            return RowsWidgetData(
                status: stale ? .stale : .ok,
                columns: [
                    RowsWidgetColumn(id: "customer", name: "Customer"),
                    RowsWidgetColumn(id: "note", name: "Note"),
                    RowsWidgetColumn(id: "amount", name: "Amount", type: "decimal", format: .currency()),
                    RowsWidgetColumn(id: "day", name: "Day", type: "date"),
                ],
                rows: (0..<30).map { index in
                    RowsWidgetRow(cells: [
                        "customer": MeasureCell(
                            value: .text("Customer \(index)"), type: "string", unit: nil, currency: nil, status: "ok"),
                        "note": MeasureCell(
                            value: .text(notes[index % notes.count]), type: "string", unit: nil, currency: nil,
                            status: "ok"),
                        "amount": MeasureCell(
                            value: .text("\(1000 + index * 37).25"), type: "decimal", unit: "currency",
                            currency: index % 2 == 0 ? "EUR" : "USD", status: "ok"),
                        "day": MeasureCell(
                            value: .text("2026-11-\(10 + index % 18)"), type: "date", unit: nil, currency: nil,
                            status: "ok"),
                    ])
                }, totalRows: 240, distinct: distinct,
                freshness: WidgetFreshness(kind: .continuous, stream: "Invoices", fetchedAt: "2026-11-18T08:00:00Z"))
        }

        private static let screens: [(name: String, u: Double, displayScale: Double)] = [
            ("1080p", 1, 1), ("4K", 1, 2), ("iPad 13", 0.7115, 2), ("iPad split", 0.36, 2), ("iPhone", 0.455, 3),
        ]

        private static func env(u: Double, displayScale: Double, fontScale: Double, language: ScreenLanguage)
            -> WidgetEnv
        {
            var tokens = ThemeTokens.netricsDark
            tokens.fontScale = fontScale
            var env = WidgetEnv(
                u: CGFloat(u), colors: StudioColors(tokens), showHeader: true, timeZone: "UTC",
                displayScale: CGFloat(displayScale))
            env.language = language
            return env
        }

        private static func height(_ view: some View, width: CGFloat, displayScale: CGFloat) -> CGFloat {
            let host = NSHostingController(
                rootView: view.frame(width: width).environment(\.displayScale, displayScale))
            return host.sizeThatFits(in: CGSize(width: width, height: .greatestFiniteMagnitude)).height
        }

        @Test(arguments: [ScreenLanguage.en, .de])
        func fittedRowsStayInsideTheTile(language: ScreenLanguage) {
            let data = Self.data()
            for (screen, u, displayScale) in Self.screens {
                for fontScale in [1.0, 1.3] {
                    let env = Self.env(u: u, displayScale: displayScale, fontScale: fontScale, language: language)
                    for format in [ScreenFormat.widescreen, .portrait] {
                        for cells in [StudioPlacement(x: 0, y: 0, w: 4, h: 3), StudioPlacement(x: 0, y: 0, w: 8, h: 6)]
                        {
                            let placement = ScreenPlacement(cells: cells, format: format)
                            let box = StudioRender.contentBox(
                                cells, showHeader: true, unitBox: placement.unitBox)
                            let view = RowsWidgetView(
                                label: "Open invoices", data: data, env: env, placement: placement, now: Self.now)
                            let fit = view.fit
                            let context = "\(language) \(screen) ×\(fontScale) \(format) \(cells): \(fit.shown) rows"
                            #expect(fit.rowsLine != nil, "\(context)")
                            let drawn = Double(Self.height(view, width: CGFloat(box.width * u), displayScale: CGFloat(displayScale))) / u
                            #expect(drawn <= box.height + 0.5 / u, "\(context): \(drawn) > \(box.height)")
                        }
                    }
                }
            }
        }

        @Test func aLargeTileShowsMoreRowsThanASmallOne() {
            let env = Self.env(u: 1, displayScale: 1, fontScale: 1, language: .en)
            // At its minimum size a rows widget shows a row with its footer.
            let small = RowsWidgetView(
                label: "Open invoices", data: Self.data(distinct: false, stale: false), env: env,
                placement: ScreenPlacement(cells: StudioPlacement(x: 0, y: 0, w: 4, h: 3)), now: Self.now
            ).fit
            let large = RowsWidgetView(
                label: "Open invoices", data: Self.data(distinct: false, stale: false), env: env,
                placement: ScreenPlacement(cells: StudioPlacement(x: 0, y: 0, w: 12, h: 8)), now: Self.now
            ).fit
            #expect(small.shown >= 1)
            #expect(large.shown > small.shown)
        }

        @Test func aScrollCardDrawsEveryRow() {
            let env = Self.env(u: 0.455, displayScale: 3, fontScale: 1, language: .en)
            let data = Self.data(distinct: false, stale: false)
            let view = RowsWidgetView(label: "Open invoices", data: data, env: env, scroll: true, now: Self.now)
            #expect(view.fit.shown == 30)
            #expect(view.fit.rowsLine == "30 of 240 rows")
            // Whole text in a card.
            #expect(view.fit.cells[2][1] == data.texts(language: .en)[2][1])
            let few = RowsWidgetView(
                label: "Open invoices",
                data: RowsWidgetData(columns: data.columns, rows: Array(data.rows.prefix(3)), totalRows: 3),
                env: env, scroll: true, now: Self.now)
            // The card grows with its rows.
            #expect(
                Self.height(view, width: 358, displayScale: 3) > Self.height(few, width: 358, displayScale: 3))
        }
    }
#endif
