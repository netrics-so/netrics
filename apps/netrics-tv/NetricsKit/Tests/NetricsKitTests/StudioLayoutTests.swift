import Foundation
import Testing

@testable import NetricsKit

// Runs the vectors the TypeScript generates
// (packages/domain/test-vectors/studio-layout.json, `pnpm vectors:studio`),
// read straight from the repository, so web and tvOS lay out slides alike.

enum StudioVectors {
    static let url = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // NetricsKitTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // NetricsKit
        .deletingLastPathComponent()  // tvos
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repository
        .appendingPathComponent("packages/domain/test-vectors/studio-layout.json")

    /** Read on each use: [String: Any] is not Sendable, so it is not cached. */
    static var root: [String: Any] {
        let data = try! Data(contentsOf: url)
        return try! JSONSerialization.jsonObject(with: data) as! [String: Any]
    }

    static func cases(_ key: String) -> [[String: Any]] {
        root[key] as! [[String: Any]]
    }

    /** Cases that must be there and not empty: a missing key fails, never passes silently. */
    static func requiredCases(_ key: String) -> [[String: Any]] {
        let cases = root[key] as? [[String: Any]]
        #expect(cases?.isEmpty == false, "studio-layout.json has no \(key) cases")
        return cases ?? []
    }
}

private func double(_ any: Any?) -> Double { (any as! NSNumber).doubleValue }
private func int(_ any: Any?) -> Int { (any as! NSNumber).intValue }
private func bool(_ any: Any?) -> Bool { (any as! NSNumber).boolValue }

private func placement(_ any: Any?) -> StudioPlacement {
    let p = any as! [String: Any]
    return StudioPlacement(x: int(p["x"]), y: int(p["y"]), w: int(p["w"]), h: int(p["h"]))
}

private func canvas(_ any: Any?) -> StudioCanvas {
    let c = any as! [String: Any]
    return StudioCanvas(width: double(c["width"]), height: double(c["height"]))
}

private func close(_ a: Double, _ b: Double) -> Bool {
    abs(a - b) <= 1e-9 * max(1, abs(a), abs(b))
}

private func expectRect(_ rect: StudioRect, _ expected: Any?, _ context: String) {
    let e = expected as! [String: Any]
    #expect(close(rect.x, double(e["x"])), "\(context) x")
    #expect(close(rect.y, double(e["y"])), "\(context) y")
    #expect(close(rect.width, double(e["width"])), "\(context) width")
    #expect(close(rect.height, double(e["height"])), "\(context) height")
}

private func spans(_ any: Any?) -> [StudioTextSpan] {
    (any as! [[String: Any]]).map {
        StudioTextSpan(text: $0["text"] as! String, bold: bool($0["bold"]), italic: bool($0["italic"]))
    }
}

private func weight(_ any: Any?) -> StudioFontWeight {
    StudioFontWeight(rawValue: any as! String)!
}

@Suite struct StudioLayoutVectorTests {
    @Test func vectorsAreThere() {
        #expect(FileManager.default.fileExists(atPath: StudioVectors.url.path))
        #expect(!StudioVectors.cases("rects").isEmpty)
    }

    @Test func minimumWidgetSizes() {
        let sizes = StudioVectors.root["minimumWidgetSizes"] as! [String: [String: Any]]
        #expect(sizes.count == StudioWidgetType.allCases.count)
        #expect(Set(sizes.keys) == Set(StudioWidgetType.allCases.map(\.rawValue)))
        for type in StudioWidgetType.allCases {
            let expected = sizes[type.rawValue]!
            #expect(StudioLayout.minimumSize(type).w == int(expected["w"]))
            #expect(StudioLayout.minimumSize(type).h == int(expected["h"]))
        }
    }

    @Test func frames() {
        for c in StudioVectors.cases("frames") {
            let frame = StudioLayout.frame(canvas: canvas(c["canvas"]), showHeader: bool(c["showHeader"]))
            #expect(close(frame.unit, double(c["unit"])))
            if c["header"] is NSNull {
                #expect(frame.header == nil)
            } else {
                expectRect(frame.header!, c["header"], "header")
            }
            expectRect(frame.grid, c["grid"], "grid")
        }
    }

    @Test func rects() {
        for c in StudioVectors.cases("rects") {
            let rect = StudioLayout.widgetRect(
                placement(c["placement"]), canvas: canvas(c["canvas"]), showHeader: bool(c["showHeader"]))
            expectRect(rect, c["rect"], "\(c)")
        }
    }

    @Test func insideGrid() {
        for c in StudioVectors.cases("insideGrid") {
            let p = c["placement"] as! [String: Any]
            let values = ["x", "y", "w", "h"].map { double(p[$0]) }
            let expected = bool(c["inside"])
            if values.allSatisfy({ $0.rounded() == $0 }) {
                #expect(StudioLayout.isInsideGrid(placement(p)) == expected, "\(p)")
            } else {
                // Placements are whole cells in Swift; fractions are never inside.
                #expect(expected == false)
            }
        }
    }

    @Test func minimumSize() {
        for c in StudioVectors.cases("minimumSize") {
            let type = StudioWidgetType(rawValue: c["type"] as! String)!
            let p = StudioPlacement(x: 0, y: 0, w: int(c["w"]), h: int(c["h"]))
            #expect(StudioLayout.meetsMinimumSize(type, p) == bool(c["meets"]), "\(c)")
        }
    }

    @Test func overlaps() {
        for c in StudioVectors.cases("overlaps") {
            let placements = (c["placements"] as! [Any]).map(placement)
            let pairs = (c["pairs"] as! [[NSNumber]]).map { $0.map(\.intValue) }
            #expect(StudioLayout.findOverlaps(placements) == pairs)
        }
    }

    @Test func typeScales() {
        for c in StudioVectors.cases("typeScales") {
            let type = StudioWidgetType(rawValue: c["type"] as! String)!
            let sizes = StudioLayout.typeScale(
                type, placement: StudioPlacement(x: 0, y: 0, w: int(c["w"]), h: int(c["h"])),
                fontScale: double(c["fontScale"]), showHeader: bool(c["showHeader"]))
            let expected = c["sizes"] as! [String: Any]
            #expect(Set(sizes.keys.map(\.rawValue)) == Set(expected.keys), "\(c)")
            for (role, value) in sizes {
                #expect(close(value, double(expected[role.rawValue])), "\(c) \(role)")
            }
        }
    }

    @Test func textSizes() {
        for c in StudioVectors.cases("textSizes") {
            let sizes = StudioLayout.textWidgetSizes(
                StudioTextSize(rawValue: c["size"] as! String)!, fontScale: double(c["fontScale"]))
            #expect(close(sizes.paragraph, double(c["paragraph"])))
            #expect(close(sizes.heading1, double(c["heading1"])))
            #expect(close(sizes.heading2, double(c["heading2"])))
        }
    }

    @Test func textWidths() {
        for c in StudioVectors.cases("textWidths") {
            let width = StudioLayout.estimateTextWidth(
                c["text"] as! String, fontSize: double(c["fontSize"]), weight: weight(c["weight"]))
            #expect(close(width, double(c["width"])), "\(c)")
        }
    }

    @Test func wrapping() {
        for c in StudioVectors.cases("wrapping") {
            let lines = StudioLayout.wrappedLineCount(
                c["text"] as! String, maxWidth: double(c["maxWidth"]), fontSize: double(c["fontSize"]),
                weight: weight(c["weight"]))
            #expect(lines == int(c["lines"]), "\(c)")
        }
    }

    @Test func fitSizes() {
        for c in StudioVectors.cases("fitSizes") {
            let size = StudioLayout.fitTextSize(
                c["text"] as! String, maxWidth: double(c["maxWidth"]), min: double(c["min"]),
                max: double(c["max"]), weight: weight(c["weight"]))
            if c["size"] is NSNull {
                #expect(size == nil, "\(c)")
            } else {
                #expect(size.map { close($0, double(c["size"])) } == true, "\(c)")
            }
        }
    }

    @Test func labelFits() {
        for c in StudioVectors.cases("labelFits") {
            let fit = StudioLayout.labelFit(
                c["label"] as! String, type: StudioWidgetType(rawValue: c["type"] as! String)!,
                w: int(c["w"]), h: int(c["h"]), fontScale: double(c["fontScale"]))
            #expect(fit.fits == bool(c["fits"]), "\(c)")
            #expect(fit.titleLines == int(c["titleLines"]), "\(c)")
            #expect(fit.resourceLines == int(c["resourceLines"]), "\(c)")
        }
    }

    @Test func tableLayouts() {
        let cases = StudioVectors.cases("tableLayouts")
        #expect(!cases.isEmpty)
        for c in cases {
            let values = (c["values"] as! [[String: Any]]).map {
                StudioLayout.TableValueText(full: $0["full"] as! String, compact: $0["compact"] as! String)
            }
            let layout = StudioLayout.tableLayout(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), values: values, showChange: bool(c["showChange"]))
            let e = c["layout"] as! [String: Any]
            let sizes = e["sizes"] as! [String: Any]
            #expect(close(layout.sizes.title, double(sizes["title"])), "\(c)")
            #expect(close(layout.sizes.resource, double(sizes["resource"])), "\(c)")
            #expect(close(layout.sizes.subtitle, double(sizes["subtitle"])), "\(c)")
            #expect(close(layout.sizes.columnHead, double(sizes["columnHead"])), "\(c)")
            #expect(close(layout.sizes.cell, double(sizes["cell"])), "\(c)")
            #expect(close(layout.sizes.cellMin, double(sizes["cellMin"])), "\(c)")
            #expect(layout.titleLines == int(e["titleLines"]), "\(c)")
            #expect(layout.resourceLines == int(e["resourceLines"]), "\(c)")
            #expect(close(layout.headHeight, double(e["headHeight"])), "\(c)")
            #expect(close(layout.footerHeight, double(e["footerHeight"])), "\(c)")
            #expect(close(layout.rowPitch, double(e["rowPitch"])), "\(c)")
            #expect(layout.rowCapacity == int(e["rowCapacity"]), "\(c)")
            let columns = e["columns"] as! [String: Any]
            #expect(close(layout.columns.label, double(columns["label"])), "\(c)")
            #expect(close(layout.columns.value, double(columns["value"])), "\(c)")
            #expect(close(layout.columns.change, double(columns["change"])), "\(c)")
            #expect(close(layout.columns.gap, double(columns["gap"])), "\(c)")
            #expect(layout.compact == bool(e["compact"]), "\(c)")
        }
    }

    @Test func measureLayouts() {
        let cases = StudioVectors.cases("measureLayouts")
        #expect(!cases.isEmpty)
        for c in cases {
            let footer = (c["footer"] as? [Any]).map { $0.map { $0 as? String } }
            let layout = StudioLayout.measureTableLayout(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), columns: c["columns"] as? [String], footer: footer)
            let e = c["layout"] as! [String: Any]
            #expect(layout.titleLines == int(e["titleLines"]), "\(c)")
            #expect(layout.headLines == int(e["headLines"]), "\(c)")
            #expect(layout.rowLines == int(e["rowLines"]), "\(c)")
            #expect(close(layout.fixedHeight, double(e["fixedHeight"])), "\(c)")
            #expect(close(layout.rowPitch, double(e["rowPitch"])), "\(c)")
            #expect(layout.rowCapacity == int(e["rowCapacity"]), "\(c)")
        }
    }

    @Test func measureGlyphs() {
        let g = StudioVectors.root["measureGlyphs"] as! [String: Any]
        #expect(StudioLayout.measureGlyphChars == g["chars"] as! String)
        let web = g["web"] as! [String: Any], tv = g["tv"] as! [String: Any]
        #expect(StudioLayout.measureGlyphEmsWebRegular == (web["regular"] as! [Any]).map { double($0) })
        #expect(StudioLayout.measureGlyphEmsWebSemibold == (web["semibold"] as! [Any]).map { double($0) })
        #expect(StudioLayout.measureGlyphEmsTVRegular == (tv["regular"] as! [Any]).map { double($0) })
        #expect(StudioLayout.measureGlyphEmsTVSemibold == (tv["semibold"] as! [Any]).map { double($0) })
        for c in g["widths"] as! [[String: Any]] {
            #expect(
                close(
                    StudioLayout.measureTextWidth(
                        c["text"] as! String, fontSize: 28, weight: weight(c["weight"]),
                        font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!),
                    double(c["width"])), "\(c)")
        }
        // The system font below 24 pt (#780).
        let small = g["tvSmall"] as! [String: Any]
        #expect(StudioLayout.measureGlyphEmsTVSmallRegular == (small["regular"] as! [Any]).map { double($0) })
        #expect(StudioLayout.measureGlyphEmsTVSmallSemibold == (small["semibold"] as! [Any]).map { double($0) })
        #expect(
            StudioLayout.measureTVSmallSizes == (g["tvSmallSizes"] as! [[Any]]).map { $0.map { double($0) } })
        let widths = g["smallWidths"] as! [[String: Any]]
        #expect(!widths.isEmpty)
        for c in widths {
            #expect(
                close(
                    StudioLayout.measureTextWidth(
                        c["text"] as! String, fontSize: double(c["fontSize"]), weight: weight(c["weight"]),
                        font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!, points: double(c["points"])),
                    double(c["width"])), "\(c)")
        }
    }

    /// Column widths that keep the heads' words whole (#780), on a TV and
    /// at the points of an iPad or iPhone.
    @Test func measureColumnWidths() {
        for key in ["measureColumnWidths", "measureColumnWidthsPoints"] {
            let cases = StudioVectors.cases(key)
            #expect(!cases.isEmpty)
            for c in cases {
                let widths = StudioLayout.measureTableColumnWidths(
                    width: double(c["width"]), columns: c["columns"] as! [String], fontScale: double(c["fontScale"]),
                    pixel: double(c["pixel"]), font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!,
                    points: c["points"].map { double($0) })
                let expected = (c["widths"] as! [Any]).map { double($0) }
                #expect(widths.count == expected.count, "\(c)")
                for (width, e) in zip(widths, expected) { #expect(close(width, e), "\(c)") }
            }
        }
    }

    /// The rows counted with those widths, and with the system font's
    /// widths at an iPad's or iPhone's sizes (#780).
    @Test func measureRowsShownWholeHeadsAndPoints() {
        for key in ["measureRowsShownWholeHeads", "measureRowsShownPoints"] {
            let cases = StudioVectors.cases(key)
            #expect(!cases.isEmpty)
            for c in cases {
                let fit = StudioLayout.measureTableRowsShown(
                    label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                    fontScale: double(c["fontScale"]), columns: c["columns"] as? [String],
                    rows: c["rows"] as! [[String]], total: int(c["total"]),
                    footer: (c["footer"] as! [Any]).map { $0 as? String }, pixel: double(c["pixel"]),
                    font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!,
                    points: c["points"].map { double($0) }, wholeHeadWords: bool(c["wholeHeadWords"]),
                    rowsLine: { "Showing \($0) of \($1) groups." })
                #expect(fit.shown == int(c["shown"]), "\(c)")
                #expect(fit.rowsLine == c["rowsLine"] as? String, "\(c)")
                let expected = (c["columnWidths"] as? [Any])?.map { double($0) }
                #expect(fit.columnWidths?.count == expected?.count, "\(c)")
                for (width, e) in zip(fit.columnWidths ?? [], expected ?? []) { #expect(close(width, e), "\(c)") }
            }
        }
    }

    @Test func measureRowsShown() {
        let cases = StudioVectors.cases("measureRowsShown")
        #expect(!cases.isEmpty)
        for c in cases {
            let fit = StudioLayout.measureTableRowsShown(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), columns: c["columns"] as? [String],
                rows: c["rows"] as! [[String]], total: int(c["total"]),
                footer: (c["footer"] as! [Any]).map { $0 as? String }, pixel: double(c["pixel"]),
                font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!,
                rowsLine: { "Showing \($0) of \($1) groups." })
            #expect(fit.shown == int(c["shown"]), "\(c)")
            #expect(fit.rowsLine == c["rowsLine"] as? String, "\(c)")
            #expect(fit.columnWidths == nil, "\(c)")
        }
    }

    /// The rows widget's layout (#948): every rows key of the vectors is
    /// required and not empty.
    @Test func rowsLayouts() {
        for c in StudioVectors.requiredCases("rowsLayouts") {
            let layout = StudioLayout.rowsWidgetLayout(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), footer: (c["footer"] as! [Any]).map { $0 as? String })
            let expected = c["layout"] as! [String: Any]
            #expect(layout.titleLines == int(expected["titleLines"]), "\(c)")
            #expect(close(layout.rowPitch, double(expected["rowPitch"])), "\(c)")
            #expect(close(layout.fixedHeight, double(expected["fixedHeight"])), "\(c)")
            #expect(layout.rowCapacity == int(expected["rowCapacity"]), "\(c)")
        }
        for c in StudioVectors.requiredCases("rowsRowsShown") {
            let fit = StudioLayout.rowsWidgetRowsShown(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), rows: int(c["rows"]), total: int(c["total"]),
                footer: (c["footer"] as! [Any]).map { $0 as? String }, pixel: double(c["pixel"]),
                font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!,
                rowsLine: { "\($0) of \($1) rows" })
            #expect(fit.shown == int(c["shown"]), "\(c)")
            #expect(fit.rowsLine == c["rowsLine"] as? String, "\(c)")
        }
        for c in StudioVectors.requiredCases("rowsDistinctShown") {
            let fit = StudioLayout.rowsWidgetDistinctShown(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), rows: int(c["rows"]), total: int(c["total"]),
                // The generator's note (rowsVectors): each case's `note` is
                // the result's flag, which overwrites the input's text.
                footer: (c["footer"] as! [Any]).map { $0 as? String }, note: "Unterschiedliche Kombinationen",
                pixel: double(c["pixel"]), font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!,
                rowsLine: { "\($0) von \($1) Kombinationen" })
            #expect(fit.shown == int(c["shown"]), "\(c)")
            #expect(fit.rowsLine == c["rowsLine"] as? String, "\(c)")
            #expect(fit.note == bool(c["note"]), "\(c)")
        }
        for c in StudioVectors.requiredCases("rowsColumnWidths") {
            let columns = (c["columns"] as! [[String: Any]]).map {
                StudioLayout.RowsLayoutColumn(
                    head: $0["head"] as! String, numeric: bool($0["numeric"]), cells: $0["cells"] as? [String])
            }
            let widths = StudioLayout.rowsWidgetColumnWidths(
                width: double(c["width"]), columns: columns, fontScale: double(c["fontScale"]),
                pixel: double(c["pixel"]), font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!)
            let expected = (c["widths"] as! [Any]).map { double($0) }
            #expect(widths.count == expected.count, "\(c)")
            for (width, value) in zip(widths, expected) { #expect(close(width, value), "\(c)") }
        }
        for c in StudioVectors.requiredCases("rowsNumeric") {
            #expect(StudioLayout.rowsColumnNumeric(c["type"] as! String) == bool(c["numeric"]), "\(c)")
        }
    }

    @Test func freshnessLevelFits() {
        let cases = StudioVectors.cases("freshnessLevelFits") + StudioVectors.cases("freshnessLevelFitsPoints")
        #expect(cases.contains { $0["points"] != nil } && cases.contains { $0["points"] == nil })
        for c in cases {
            let level = StudioLayout.freshnessLevelFit(
                levels: c["levels"] as! [[String]], width: double(c["width"]), fontScale: double(c["fontScale"]),
                font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!,
                points: c["points"].map { double($0) })
            #expect(level == int(c["level"]), "\(c)")
        }
    }

    @Test func measureSplitLayouts() {
        let cases = StudioVectors.cases("measureSplitLayouts") + StudioVectors.cases("measureSplitLayoutsPoints")
        #expect(cases.contains { $0["points"] != nil } && cases.contains { $0["points"] == nil })
        for c in cases {
            let fit = StudioLayout.measureSplitLayout(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), total: c["total"] as? String,
                lines: (c["lines"] as! [[String]]).map { ($0[0], $0[1]) },
                footer: (c["footer"] as! [Any]).map { $0 as? String }, pixel: double(c["pixel"]),
                font: StudioLayout.MeasureFont(rawValue: c["font"] as! String)!,
                points: c["points"].map { double($0) },
                rowsLine: { "Showing \($0) of \($1) groups." })
            #expect(close(fit.valueSize, double(c["valueSize"])), "\(c)")
            #expect(fit.valueLines == int(c["valueLines"]), "\(c)")
            #expect(fit.shown == int(c["shown"]), "\(c)")
            #expect(fit.rowsLine == c["rowsLine"] as? String, "\(c)")
            #expect(fit.fits == bool(c["fits"]), "\(c)")
        }
    }

    @Test func tableRowsShown() {
        for c in StudioVectors.cases("tableRowsShown") {
            #expect(
                StudioLayout.tableRowsShown(limit: int(c["limit"]), rows: int(c["rows"]), rowCapacity: int(c["capacity"]))
                    == int(c["shown"]), "\(c)")
        }
    }

    @Test func tableRowLabels() {
        for c in StudioVectors.cases("tableRowLabels") {
            let label = StudioLayout.tableRowLabel(
                c["text"] as! String, labelWidth: double(c["labelWidth"]), cell: double(c["cell"]),
                cellMin: double(c["cellMin"]))
            #expect(close(label.size, double(c["size"])), "\(c)")
            #expect(label.truncated == bool(c["truncated"]), "\(c)")
        }
    }

    @Test func tableChanges() {
        func optional(_ any: Any?) -> Double? { any is NSNull ? nil : double(any) }
        for c in StudioVectors.cases("tableChanges") {
            let kind = StudioLayout.tableChangeKind(
                value: optional(c["value"]), previousValue: optional(c["previousValue"]), ratio: optional(c["ratio"]))
            #expect(kind.rawValue == c["kind"] as! String, "\(c)")
        }
    }

    @Test func statusLayouts() {
        let cases = StudioVectors.cases("statusLayouts")
        #expect(!cases.isEmpty)
        for c in cases {
            let layout = StudioLayout.statusLayout(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), showAge: bool(c["showAge"]))
            let e = c["layout"] as! [String: Any]
            let sizes = e["sizes"] as! [String: Any]
            #expect(close(layout.sizes.title, double(sizes["title"])), "\(c)")
            #expect(close(layout.sizes.resource, double(sizes["resource"])), "\(c)")
            #expect(close(layout.sizes.cell, double(sizes["cell"])), "\(c)")
            #expect(close(layout.sizes.cellMin, double(sizes["cellMin"])), "\(c)")
            #expect(close(layout.sizes.age, double(sizes["age"])), "\(c)")
            #expect(close(layout.sizes.footer, double(sizes["footer"])), "\(c)")
            #expect(layout.titleLines == int(e["titleLines"]), "\(c)")
            #expect(layout.resourceLines == int(e["resourceLines"]), "\(c)")
            #expect(close(layout.headHeight, double(e["headHeight"])), "\(c)")
            #expect(close(layout.footerHeight, double(e["footerHeight"])), "\(c)")
            #expect(close(layout.rowPitch, double(e["rowPitch"])), "\(c)")
            #expect(layout.rowCapacity == int(e["rowCapacity"]), "\(c)")
            let columns = e["columns"] as! [String: Any]
            #expect(close(layout.columns.dot, double(columns["dot"])), "\(c)")
            #expect(close(layout.columns.name, double(columns["name"])), "\(c)")
            #expect(close(layout.columns.age, double(columns["age"])), "\(c)")
            #expect(close(layout.columns.gap, double(columns["gap"])), "\(c)")
        }
    }

    @Test func statusRowsShown() {
        let cases = StudioVectors.cases("statusRowsShown")
        #expect(!cases.isEmpty)
        for c in cases {
            let shown = StudioLayout.statusRowsShown(items: int(c["items"]), rowCapacity: int(c["capacity"]))
            #expect(shown.shown == int(c["shown"]), "\(c)")
            #expect(shown.more == int(c["more"]), "\(c)")
        }
    }

    @Test func statusAges() {
        let cases = StudioVectors.cases("statusAges")
        #expect(!cases.isEmpty)
        for c in cases {
            let now = Date(timeIntervalSince1970: double(c["now"]) / 1000)
            let age = StudioLayout.statusAge(c["lastSuccessAt"] as? String, now: now)
            if let expected = c["age"] as? [String: Any] {
                #expect(age?.amount == int(expected["amount"]), "\(c)")
                #expect(age?.unit.rawValue == expected["unit"] as? String, "\(c)")
            } else {
                #expect(age == nil, "\(c)")
            }
        }
    }

    @Test func reviewLayouts() {
        func text(_ any: Any?) -> String? { any is NSNull || any == nil ? nil : any as? String }
        let cases = StudioVectors.cases("reviewLayouts")
        #expect(!cases.isEmpty)
        for c in cases {
            let layout = StudioLayout.reviewLayout(
                label: c["label"] as! String, width: double(c["width"]), height: double(c["height"]),
                fontScale: double(c["fontScale"]), icon: bool(c["icon"]), title: text(c["title"]),
                body: text(c["body"]), notice: bool(c["notice"]))
            let e = c["layout"] as! [String: Any]
            let sizes = e["sizes"] as! [String: Any]
            #expect(close(layout.sizes.title, double(sizes["title"])), "\(c)")
            #expect(close(layout.sizes.resource, double(sizes["resource"])), "\(c)")
            #expect(close(layout.sizes.stars, double(sizes["stars"])), "\(c)")
            #expect(close(layout.sizes.review, double(sizes["review"])), "\(c)")
            #expect(close(layout.sizes.author, double(sizes["author"])), "\(c)")
            #expect(layout.titleLines == int(e["titleLines"]), "\(c)")
            #expect(layout.resourceLines == int(e["resourceLines"]), "\(c)")
            #expect(close(layout.icon, double(e["icon"])), "\(c)")
            #expect(close(layout.starsRowHeight, double(e["starsRowHeight"])), "\(c)")
            #expect(close(layout.textLine, double(e["textLine"])), "\(c)")
            #expect(layout.showTitle == bool(e["showTitle"]), "\(c)")
            #expect(layout.titleTruncated == bool(e["titleTruncated"]), "\(c)")
            #expect(layout.bodyLines == int(e["bodyLines"]), "\(c)")
            #expect(layout.bodyTruncated == bool(e["bodyTruncated"]), "\(c)")
        }
    }

    @Test func reviewStars() {
        for c in StudioVectors.cases("reviewStars") {
            let rating = c["rating"] is NSNull ? Double.nan : double(c["rating"])
            #expect(StudioLayout.reviewStarsFilled(rating) == int(c["filled"]), "\(c)")
        }
    }

    @Test func legacy() {
        for c in StudioVectors.cases("legacy") {
            let tiles = int(c["tiles"])
            let grid = c["grid"] as! [String: Any]
            #expect(StudioLayout.legacyGrid(tiles).columns == int(grid["columns"]), "\(tiles)")
            #expect(StudioLayout.legacyGrid(tiles).rows == int(grid["rows"]), "\(tiles)")
            let slides = (c["slides"] as! [[Any]]).map { $0.map(placement) }
            #expect(StudioLayout.legacyLayout(tiles) == slides, "\(tiles)")
        }
    }

    @Test func markdown() {
        for c in StudioVectors.cases("markdown") {
            let expected: [StudioTextBlock] = (c["blocks"] as! [[String: Any]]).map { block in
                if block["kind"] as! String == "heading" {
                    return .heading(level: int(block["level"]), spans: spans(block["spans"]))
                }
                return .paragraph(lines: (block["lines"] as! [Any]).map(spans))
            }
            #expect(StudioLayout.parseText(c["source"] as! String) == expected, "\(c["source"]!)")
        }
    }

    @Test func compact() {
        for c in StudioVectors.cases("compact") {
            let value = c["value"] is NSNull ? Double.nan : double(c["value"])
            #expect(StudioLayout.compactNumber(value) == c["text"] as! String, "\(value)")
        }
    }

    @Test func clockDateSamples() {
        let samples = StudioVectors.root["clockDateSamples"] as! [String: String]
        #expect(StudioLayout.clockDateSample(.short) == samples["short"])
        #expect(StudioLayout.clockDateSample(.long) == samples["long"])
    }

    @Test func zoneLabels() {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        for c in StudioVectors.cases("zoneLabels") {
            let zone = c["timeZone"] as! String
            let date = iso.date(from: c["at"] as! String)!
            #expect(StudioLayout.zoneLabel(zone, at: date) == c["label"] as! String, "\(c)")
            #expect(StudioLayout.zoneLabelSample(zone) == c["sample"] as! String, "\(c)")
        }
    }

    @Test func clockLayouts() {
        for c in StudioVectors.cases("clockLayouts") {
            let box = c["box"] as! [String: Any]
            let layout = StudioLayout.clockLayout(
                placement: StudioPlacement(x: 0, y: 0, w: int(c["w"]), h: int(c["h"])),
                box: (double(box["width"]), double(box["height"])), fontScale: double(c["fontScale"]),
                showHeader: true, time: c["time"] as! String, showDate: bool(c["showDate"]),
                dateStyle: ClockDateStyle(rawValue: c["dateStyle"] as! String)!,
                zone: c["zone"] is NSNull ? nil : c["zone"] as? String)
            let e = c["layout"] as! [String: Any]
            #expect(close(layout.time, double(e["time"])), "\(c)")
            #expect(layout.hidden == bool(e["hidden"]), "\(c)")
            for (value, key) in [(layout.date, "date"), (layout.zone, "zone")] {
                if e[key] is NSNull {
                    #expect(value == nil, "\(c) \(key)")
                } else {
                    #expect(value.map { close($0, double(e[key])) } == true, "\(c) \(key)")
                }
            }
        }
    }
}

@Suite struct StudioLayoutTests {
    @Test func compactAgreesWithTileFormattingFromTenThousand() {
        for value in [12_345.0, 99_950, 4_200_000, 1_234_567, 1.5e9] {
            #expect(StudioLayout.compactNumber(value) == MetricFormat.value(value, unit: "count"))
        }
    }

    @Test func fitsFlagsLongResourceNames() {
        #expect(StudioLayout.fits("Downloads · Wurfel", type: .metric, w: 3, h: 2))
        #expect(
            !StudioLayout.fits(
                "Visitors · my-very-long-vercel-project-name-for-the-marketing-site-and-blog",
                type: .metric, w: 3, h: 2))
    }
}

#if canImport(CoreText)
    import CoreText

    /// The measure table's calibrated widths (#768) never fall short of the
    /// system font netrics TV draws with: regular and semibold, tabular
    /// digits (`.monospacedDigit()`), at the sizes it draws (24, 28 and 36
    /// units at every theme font scale, on 1080p and 4K screens), where the
    /// system font tracks wider than at large sizes.
    @Suite struct MeasureGlyphWidthTests {
        static func font(_ size: CGFloat, semibold: Bool) -> CTFont {
            let traits = [kCTFontWeightTrait: semibold ? 0.3 : 0.0] as CFDictionary
            let base = CTFontCreateCopyWithAttributes(
                CTFontCreateUIFontForLanguage(.system, size, nil)!, size, nil,
                CTFontDescriptorCreateWithAttributes([kCTFontTraitsAttribute: traits] as CFDictionary))
            let tabular: [[CFString: Any]] = [[
                kCTFontFeatureTypeIdentifierKey: kNumberSpacingType,
                kCTFontFeatureSelectorIdentifierKey: kMonospacedNumbersSelector,
            ]]
            return CTFontCreateCopyWithAttributes(
                base, size, nil,
                CTFontDescriptorCreateWithAttributes([kCTFontFeatureSettingsAttribute: tabular] as CFDictionary))
        }

        @Test func coverTheSystemFontAtTheDrawnSizes() {
            let texts = [
                "Apple App Store", "App Store", "Google Play", "Focus · App Store", "Habit Tracker", "Weather Now",
                "Downloads", "Erlöse", "Anzahl", "Bewertung", "Land", "Country", "Ratings", "Currency", "Währung",
                "Oldest source refresh: Nov 18, 2026, 11:40 PM", "Älteste Quellenaktualisierung: 18.11.2026, 23:58",
                "8 of 40 groups", "8 von 40 Gruppen", "1,000", "1.111", "11,200 JPY", "7.00 USD", "4.8 ★",
                "WWW MMM mmm",
            ]
            for semibold in [false, true] {
                for base in [24.0, 28.0, 36.0] {
                    for scale in [1.0, 1.15, 1.3] {
                        for screen in [1.0, 2.0] {
                            let size = base * scale * screen
                            let font = Self.font(CGFloat(size), semibold: semibold)
                            for text in texts {
                                let line = CTLineCreateWithAttributedString(
                                    NSAttributedString(
                                        string: text, attributes: [kCTFontAttributeName as NSAttributedString.Key: font]))
                                let drawn = CTLineGetTypographicBounds(line, nil, nil, nil)
                                let counted = StudioLayout.measureTextWidth(
                                    text, fontSize: size, weight: semibold ? .semibold : .regular, font: .tv)
                                #expect(drawn <= counted + 1e-6, "\(text) at \(size), semibold \(semibold)")
                            }
                        }
                    }
                }
            }
        }

        /// The last reporting day named (#791): a line the fit takes as
        /// fitting is never drawn wider, so naming the day cannot cut a
        /// part the plain line shows. The footers of metric, gauge, chart,
        /// table, compare and review tiles fit with `estimateTextWidth`
        /// and draw one line of the system font with tabular digits; a
        /// measure tile's several-source forms fit with the calibrated
        /// widths (one source there is fitted by the view as drawn).
        @Test func coverTheNamedReportingDayAsDrawn() {
            let footers = [
                "Last reporting day: Nov 17 · fetched 10 min. ago · next ~21:00",
                "Last reporting day: Nov 17 · fetched 10 min. ago · next ~9:00 PM",
                "Last reporting day: Feb 28 · fetched 23 hr. ago · next tomorrow ~12:00 AM",
                "Last reporting day: Nov 17 · fetched 10 min. ago", "Last reporting day: Nov 17",
                "Last reporting day: Nov 17 · Nov 18 not published yet · checking again ~10:20",
                "derived · last reporting day: Nov 17 · fetched 10 min. ago",
                "Letzter Berichtstag: 17. Nov. · abgerufen vor 10 Min. · nächste ~21:00",
                "Letzter Berichtstag: 28. Feb. · abgerufen vor 23 Std. · nächste morgen ~00:00",
                "Letzter Berichtstag: 17. Nov. · abgerufen vor 10 Min.", "Letzter Berichtstag: 17. Nov.",
                "Letzter Berichtstag: 17. Nov. · 18. Nov. noch nicht veröffentlicht · erneut prüfen ~10:20",
                "Letzter Berichtstag: 11. Feb.", "Letzter Berichtstag: 30. Sept.", "Last reporting day: Sep 30",
            ]
            let sources = [
                "App Store last reporting day: Nov 17 · next ~21:00 · Google Play last reporting day: Nov 11 · fetched 10 min. ago",
                "App Store last reporting day: Nov 17 · next ~9:00 PM · Google Play last reporting day: Nov 11",
                "App Store last reporting day: Nov 17 · Google Play last reporting day: Nov 11",
                "App Store letzter Berichtstag: 17. Nov. · nächste ~21:00 · Google Play letzter Berichtstag: 11. Nov. · abgerufen vor 10 Min.",
                "App Store letzter Berichtstag: 17. Nov. · Google Play letzter Berichtstag: 11. Nov.",
            ]
            for scale in [1.0, 1.15, 1.3] {
                for screen in [1.0, 2.0] {
                    // Footers draw at the tile's smallest size, from 24 units.
                    for base in [24.0, 28.0, 32.0] {
                        let size = base * scale * screen
                        let font = Self.font(CGFloat(size), semibold: false)
                        for text in footers {
                            #expect(
                                Self.drawn(text, font) <= StudioLayout.estimateTextWidth(text, fontSize: size) + 1e-6,
                                "\(text) at \(size)")
                        }
                    }
                    let size = 24.0 * scale * screen
                    let font = Self.font(CGFloat(size), semibold: false)
                    for text in sources {
                        #expect(
                            Self.drawn(text, font)
                                <= StudioLayout.measureTextWidth(text, fontSize: size, weight: .regular, font: .tv) + 1e-6,
                            "\(text) at \(size)")
                    }
                }
            }
        }

        /// Every tile that draws a freshness footer, at the width it draws
        /// it in (#791): a footer that names the last reporting day is
        /// never drawn wider than that. Metric, line, bar, table, compare
        /// and review tiles and a stacked gauge draw it across the tile's
        /// content; a gauge beside its ring draws it in the narrower text
        /// column, where the named line picked for the whole tile gives
        /// way to the plain one of the same parts.
        @Test func aFooterThatNamesTheDayFitsWhereItIsDrawn() {
            let berlin = TimeZone(identifier: "Europe/Berlin")!
            let now = ISODate.parse("2026-11-19T09:00:00Z")!
            let fresh = WidgetFreshness(
                kind: .periodic, stream: "Sales", fetchedAt: "2026-11-19T08:50:00Z", dataThrough: "2026-11-17",
                nextExpectedAt: "2026-11-19T20:00:00Z")
            var late = fresh
            late.late = true
            late.nextExpectedAt = "2026-11-18T20:00:00Z"
            late.nextCheckAt = "2026-11-19T09:20:00Z"
            let types: [StudioWidgetType] = [.metric, .line, .bar, .table, .compare, .review, .gauge]
            var named = 0
            var gaveWay = 0
            for language in [ScreenLanguage.en, .de] {
                let region = Locale(identifier: language == .en ? "en_US" : "de_DE")
                let text = FreshnessText(language: language, timeZone: berlin, region: region)
                for freshness in [fresh, late] {
                    let plain = text.footer(freshness, now: now)
                    // A compare tile's line follows "derived · ".
                    let derived = plain.map { "derived · \(FreshnessText.midLine($0))" }
                    for type in types {
                        let candidates = type == .compare ? derived : plain
                        // A spread of tile sizes rather than every one: the sweep
                        // runs beside timing tests and must not hold a thread for
                        // seconds. 6×3 is the reported gauge.
                        for w in [3, 4, 6, 8, 12] {
                            for h in [2, 3, 4, 6] {
                                for scale in [1.0, 1.15, 1.3] {
                                    let placement = StudioPlacement(x: 0, y: 0, w: w, h: h)
                                    let box = StudioRender.contentBox(placement, showHeader: true)
                                    let size =
                                        StudioLayout.typeScale(type, placement: placement, fontScale: scale)[.any]
                                        ?? StudioLayout.Minimum.any
                                    // The column a gauge beside its ring draws its text in.
                                    // Only laid out for a gauge: the sweep runs beside
                                    // timing tests and must not hold a thread for long.
                                    let gauge =
                                        type == .gauge
                                        ? StudioLayout.gaugeLayout(
                                            label: "Monthly proceeds", width: box.width, height: box.height,
                                            fontScale: scale,
                                            value: StudioLayout.TableValueText(full: "62", compact: "62"),
                                            suffix: "%",
                                            progress: "752 to go · 14 days left") : nil
                                    let column = gauge?.orientation == .side ? gauge?.textWidth : nil
                                    let line = WidgetFooter.line(
                                        candidates, type: type, placement: placement, showHeader: true,
                                        fontScale: scale, drawnWidth: column)
                                    // Without a narrower column the two are the same call.
                                    let whole =
                                        column == nil
                                        ? line
                                        : WidgetFooter.line(
                                            candidates, type: type, placement: placement, showHeader: true,
                                            fontScale: scale)
                                    guard let line, let whole else { continue }
                                    let width = column ?? box.width
                                    for screen in [1.0, 2.0] {
                                        let font = Self.font(CGFloat(size * screen), semibold: false)
                                        if FreshnessText.namesReportingDay(line) {
                                            #expect(
                                                Self.drawn(line, font) <= width * screen + 1e-6,
                                                "\(type) \(w)x\(h) at \(scale): \(line)")
                                        }
                                    }
                                    if FreshnessText.namesReportingDay(line) { named += 1 }
                                    if line != whole {
                                        // The named line picked for the whole tile would
                                        // be cut in the column; the plain one is the line
                                        // the tile showed before the day was named.
                                        gaveWay += 1
                                        #expect(FreshnessText.namesReportingDay(whole))
                                        #expect(!FreshnessText.namesReportingDay(line))
                                        #expect(candidates.firstIndex(of: line) == candidates.firstIndex(of: whole)! + 1)
                                        #expect(StudioLayout.estimateTextWidth(whole, fontSize: size) > width)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            #expect(named > 0)
            #expect(gaveWay > 0)
        }

        @Test func aGaugeBesideItsRingKeepsTheLineItShowedBefore() {
            // The reported tile: a 6×3 gauge, whose text column is narrower
            // than the tile. "Up to Nov 17 · fetched 10 min. ago · next
            // ~21:00" was the line; the named one picked for the whole
            // tile would lose its end there.
            let text = FreshnessText(
                language: .en, timeZone: TimeZone(identifier: "Europe/Berlin")!,
                region: Locale(identifier: "en_US@hours=h23"))
            let fresh = WidgetFreshness(
                kind: .periodic, stream: "Sales", fetchedAt: "2026-11-19T08:50:00Z", dataThrough: "2026-11-17",
                nextExpectedAt: "2026-11-19T20:00:00Z")
            let candidates = text.footer(fresh, now: ISODate.parse("2026-11-19T09:00:00Z")!)
            let placement = StudioPlacement(x: 0, y: 0, w: 6, h: 3)
            let box = StudioRender.contentBox(placement, showHeader: true)
            let gauge = StudioLayout.gaugeLayout(
                label: "Monthly proceeds", width: box.width, height: box.height, fontScale: 1,
                value: StudioLayout.TableValueText(full: "62", compact: "62"), suffix: "%",
                progress: "752 to go · 14 days left")
            #expect(gauge.orientation == .side)
            let whole = WidgetFooter.line(candidates, type: .gauge, placement: placement, showHeader: true, fontScale: 1)
            let line = WidgetFooter.line(
                candidates, type: .gauge, placement: placement, showHeader: true, fontScale: 1,
                drawnWidth: gauge.textWidth)
            #expect(whole == "Last reporting day: Nov 17 · fetched 10 min. ago · next ~21:00")
            #expect(line == "Up to Nov 17 · fetched 10 min. ago · next ~21:00")
            let font = Self.font(24, semibold: false)
            #expect(Self.drawn(whole!, font) > gauge.textWidth)
            #expect(Self.drawn(line!, font) <= gauge.textWidth)
        }

        static func drawn(_ text: String, _ font: CTFont) -> Double {
            CTLineGetTypographicBounds(
                CTLineCreateWithAttributedString(
                    NSAttributedString(string: text, attributes: [kCTFontAttributeName as NSAttributedString.Key: font])),
                nil, nil, nil)
        }

        /// iPad and iPhone draw a unit at less than a point (#780), down to
        /// about 10 pt and below, where the system font is wider than on a
        /// TV: its smaller optical sizes under 28 pt, and tracking under
        /// 17 pt. With the points a unit is drawn at, the widths cover every
        /// character and the sample texts at every such size, and stay
        /// within 5 % of the texts as drawn (kerning narrows them), so rows are not lost to it.
        @Test func coverTheSystemFontAtTouchSizes() {
            let texts = [
                "Apple App Store", "App Store", "Google Play", "Focus · App Store", "Habit Tracker", "Weather Now",
                "Downloads", "Erlöse", "Anzahl", "Bewertung", "Land", "Country", "Ratings", "Currency", "Währung",
                "Oldest source refresh: Nov 18, 2026, 11:40 PM", "Älteste Quellenaktualisierung: 18.11.2026, 23:58",
                "8 of 40 groups", "8 von 40 Gruppen", "1,000", "1.111", "11,200 JPY", "7.00 USD", "4.8 ★",
                "WWW MMM mmm", "Performance", "Portfolio", "Country · Party",
            ]
            let characters = StudioLayout.measureGlyphChars.unicodeScalars.map { String($0) }
            for semibold in [false, true] {
                let weight: StudioFontWeight = semibold ? .semibold : .regular
                for base in [24.0, 28.0, 36.0] {
                    for scale in [1.0, 1.15, 1.3] {
                        // From a slim iPad window (0.15) to a full TV unit.
                        for step in 15...100 {
                            let points = Double(step) / 100
                            let units = base * scale
                            let font = Self.font(CGFloat(units * points), semibold: semibold)
                            for text in characters + texts {
                                let drawn = Self.drawn(text, font)
                                let counted =
                                    StudioLayout.measureTextWidth(
                                        text, fontSize: units, weight: weight, font: .tv, points: points) * points
                                #expect(
                                    drawn <= counted + 1e-6,
                                    "\(text) at \(units) × \(points), semibold \(semibold): \(drawn) > \(counted)")
                                if text.unicodeScalars.count > 1 && units * points < 24 {
                                    #expect(
                                        counted <= drawn * 1.05,
                                        "\(text) at \(units) × \(points), semibold \(semibold): \(counted) ≫ \(drawn)")
                                }
                            }
                        }
                    }
                }
            }
        }

        /// What #780 reported: counted as on a TV, a cell at an iPhone's
        /// 12 pt is drawn about 7 % wider than counted, and wraps.
        @Test func theTVWidthsFallShortAtTouchSizes() {
            let drawn = Self.drawn("Habit Tracker", Self.font(12, semibold: false))
            let asOnTV = StudioLayout.measureTextWidth("Habit Tracker", fontSize: 28, font: .tv) * 12 / 28
            let atItsSize = StudioLayout.measureTextWidth("Habit Tracker", fontSize: 28, font: .tv, points: 12.0 / 28) * 12 / 28
            #expect(drawn > asOnTV * 1.05)
            #expect(drawn <= atItsSize && atItsSize <= drawn * 1.03)
            // From 24 pt the widths are the TV's, as before.
            for points in [24.0 / 28, 1, 2] {
                #expect(
                    StudioLayout.measureTextWidth("Habit Tracker", fontSize: 28, font: .tv, points: points)
                        == StudioLayout.measureTextWidth("Habit Tracker", fontSize: 28, font: .tv))
            }
        }
    }
#endif
