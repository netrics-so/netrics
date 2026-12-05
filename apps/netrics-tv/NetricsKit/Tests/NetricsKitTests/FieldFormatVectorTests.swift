import Foundation
import Testing

@testable import NetricsKit

// Runs the field-format vectors the web's formatMeasureCell passes too
// (packages/domain/test-vectors/field-formats.json, #959), read straight
// from the repository: every format reads the same on the TV.

@Suite struct FieldFormatVectorTests {
    static let vectors = MeasureCellVectorTests.url
        .deletingLastPathComponent()
        .appendingPathComponent("field-formats.json")

    static func cell(_ c: [String: Any]) throws -> MeasureCell {
        var object: [String: Any] = ["value": c["value"]!, "type": c["type"]!, "status": "ok"]
        object["unit"] = c["unit"] ?? NSNull()
        object["currency"] = c["currency"] ?? NSNull()
        return try JSONDecoder().decode(MeasureCell.self, from: JSONSerialization.data(withJSONObject: object))
    }

    @Test func everyCaseReadsAsOnTheWeb() throws {
        let data = try Data(contentsOf: Self.vectors)
        let root = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        let cases = try #require(root["cases"] as? [[String: Any]])
        var kinds = Set<String>()
        for c in cases {
            let cell = try Self.cell(c)
            let single = c["single"] as? Bool ?? false
            // A signed case is a percent-change measure, as the widget shows it.
            let percentChange = c["signed"] as? Bool ?? false
            let utc = TimeZone(identifier: "UTC")!
            guard let formatObject = c["format"] as? [String: Any] else {
                // No format stored: the widget's own entry point, as on the web.
                let data = MeasureWidgetData(
                    scope: nil,
                    metadata: MeasureMetadata(
                        modelId: "m", modelName: "Model",
                        measures: [MeasureNamedField(id: "v", name: "Value", percentChange: percentChange)],
                        dimensions: []),
                    result: nil, error: nil, exclusions: [])
                for language in [ScreenLanguage.en, .de] {
                    #expect(
                        data.text(cell, measure: "v", language: language, timeZone: utc, single: single)
                            == c[language.rawValue] as? String, "\(c)")
                }
                continue
            }
            kinds.insert(try #require(formatObject["kind"] as? String))
            let format = try JSONDecoder().decode(
                FieldFormat.self, from: JSONSerialization.data(withJSONObject: formatObject))
            for language in [ScreenLanguage.en, .de] {
                #expect(
                    cell.text(
                        language: language, percentChange: percentChange, timeZone: utc, single: single,
                        format: format)
                        == c[language.rawValue] as? String, "\(c)")
            }
        }
        #expect(kinds == ["number", "count", "percent", "currency", "duration"])
    }

    /// What the unit or currency implies reads exactly as no format.
    @Test func impliedFormatsReadAsWithout() throws {
        let data = try Data(contentsOf: MeasureCellVectorTests.url)
        let root = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        for c in try #require(root["cases"] as? [[String: Any]]) {
            let cell = try Self.cell(c)
            let format = FieldFormat.effective(unit: cell.unit, currency: cell.currency)
            let single = c["single"] as? Bool ?? false
            for language in [ScreenLanguage.en, .de] {
                #expect(
                    cell.text(language: language, timeZone: TimeZone(identifier: "UTC")!, single: single, format: format)
                        == c[language.rawValue] as? String, "\(c)")
            }
        }
    }

    @Test func precedence() {
        let override = FieldFormat.number(decimals: 1)
        #expect(FieldFormat.effective(override: override, measure: .count, field: .count) == override)
        #expect(FieldFormat.effective(measure: .count, field: .number()) == .count)
        #expect(FieldFormat.effective(field: .number(), unit: "percent", currency: "EUR") == .number())
        #expect(FieldFormat.effective(unit: "currency", currency: "EUR") == .currency())
        #expect(FieldFormat.effective(unit: "percent") == .percent(base: .points))
        #expect(FieldFormat.effective(unit: "downloads") == nil)
    }

    @Test func nanReadsAsMissing() {
        for number in [Double.nan, .infinity, -.infinity] {
            let cell = MeasureCell(value: .number(number), type: "number", status: "ok")
            #expect(cell.text(language: .en, format: .number()) == "—")
        }
    }

    /// Decimals outside 0…6 and codes that are no ISO 4217 code do not
    /// decode (fieldFormatSchema); a format built in code is clamped, never traps.
    @Test func decimalsOutOfRange() throws {
        for json in [
            #"{"kind":"number","decimals":-1}"#, #"{"kind":"percent","base":"ratio","decimals":7}"#,
            #"{"kind":"currency","decimals":-3}"#, #"{"kind":"currency","currency":"eur"}"#,
        ] {
            #expect(throws: DecodingError.self) { try JSONDecoder().decode(FieldFormat.self, from: Data(json.utf8)) }
        }
        let cell = MeasureCell(value: .text("2.5"), type: "decimal", status: "ok")
        #expect(cell.text(language: .en, format: .number(decimals: -1)) == "3")
        #expect(cell.text(language: .en, format: .percent(base: .points, decimals: 9)) == "2.500000%")
        #expect(cell.text(language: .en, format: .currency(code: "EUR", decimals: -2)) == "3 EUR")
    }

    /// A NaN or infinity reads as missing on every path, a format or none.
    @Test func nonFiniteOnEveryPath() {
        for number in [Double.nan, .infinity] {
            for (unit, currency) in [("percent", nil), ("currency_minor", "EUR"), (nil, nil)] as [(String?, String?)] {
                let cell = MeasureCell(value: .number(number), type: "number", unit: unit, currency: currency, status: "ok")
                #expect(cell.text(language: .en) == "—")
                #expect(cell.text(language: .en, format: FieldFormat.effective(unit: unit, currency: currency)) == "—")
            }
        }
    }

    /// A percent change without a format keeps the compare widgets' wording.
    @Test func percentChangeWithoutFormat() {
        let cell = MeasureCell(value: .number(0.125), type: "number", status: "ok")
        #expect(cell.text(language: .en, percentChange: true) == "+13%")
        #expect(
            cell.text(language: .en, percentChange: true, format: .percent(base: .ratio, decimals: 2)) == "+12.50%")
    }

    @Test func formatsRoundTrip() throws {
        let formats: [FieldFormat] = [
            .number(), .number(decimals: 2), .count, .percent(base: .ratio), .percent(base: .points, decimals: 1),
            .currency(), .currency(code: "EUR", decimals: 0), .duration(unit: .min),
        ]
        for format in formats {
            let data = try JSONEncoder().encode(format)
            #expect(try JSONDecoder().decode(FieldFormat.self, from: data) == format)
        }
    }

    /// Decimals set in code encode clamped to 0…6, so what is written always
    /// decodes again; a code that is no ISO 4217 code does not encode (#1008).
    @Test func encodingClampsDecimals() throws {
        let clamped: [(FieldFormat, FieldFormat)] = [
            (.number(decimals: 7), .number(decimals: 6)),
            (.percent(base: .ratio, decimals: -1), .percent(base: .ratio, decimals: 0)),
            (.currency(code: "EUR", decimals: 9), .currency(code: "EUR", decimals: 6)),
        ]
        for (format, expected) in clamped {
            let data = try JSONEncoder().encode(format)
            #expect(try JSONDecoder().decode(FieldFormat.self, from: data) == expected)
        }
        #expect(throws: EncodingError.self) { try JSONEncoder().encode(FieldFormat.currency(code: "eur")) }
    }

    /// A payload cell carries its resolved format (#959); a damaged one or a
    /// kind this build does not know leaves the cell to read by its unit.
    @Test func payloadCellsCarryTheirFormat() throws {
        let decode = { (json: String) in try JSONDecoder().decode(MeasureCell.self, from: Data(json.utf8)) }
        let cell = try decode(
            #"{"value":"0.255","type":"decimal","status":"ok","format":{"kind":"percent","base":"ratio","decimals":1}}"#)
        #expect(cell.format == .percent(base: .ratio, decimals: 1))
        #expect(cell.text(language: .en) == "25.5%")
        #expect(cell.text(language: .de, percentChange: false) == "25,5%")
        let data = MeasureWidgetData(scope: nil, metadata: nil, result: nil, error: nil, exclusions: [])
        #expect(data.text(cell, measure: "v1", language: .en) == "25.5%")
        for damaged in [
            #"{"value":"0.255","type":"decimal","status":"ok","format":{"kind":"bytes"}}"#,
            #"{"value":"0.255","type":"decimal","status":"ok","format":{"kind":"number","decimals":9}}"#,
        ] {
            let read = try decode(damaged)
            #expect(read.format == nil)
            #expect(read.text(language: .en) == "0.255")
        }
        // The legacy fields the server fills say the same to older builds.
        let legacy = try decode(#"{"value":12.5,"type":"number","unit":"percent","status":"ok","format":{"kind":"percent","base":"points"}}"#)
        #expect(legacy.text(language: .en) == MeasureCell(value: .number(12.5), type: "number", unit: "percent", status: "ok").text(language: .en))
    }

    /// A number it groups by reads in its dimension's format; a label wins
    /// (review of #1019). A damaged dimension format is none.
    @Test func groupingValuesInTheirDimensionsFormat() throws {
        let json = #"""
            {"modelId":"m","modelName":"Shares","measures":[{"id":"v1","name":"Rows"}],
             "dimensions":[{"id":"share","name":"Share","type":"number","format":{"kind":"percent","base":"ratio"}},
                           {"id":"bad","name":"Bad","type":"number","format":{"kind":"bytes"}}]}
            """#
        let metadata = try JSONDecoder().decode(MeasureMetadata.self, from: Data(json.utf8))
        #expect(metadata.dimensions[1].format == nil)
        let data = MeasureWidgetData(scope: nil, metadata: metadata, result: nil, error: nil, exclusions: [])
        let row = MeasureResultRow(dimensions: ["share": .number(0.25), "bad": .number(0.25)], measures: [:])
        #expect(data.dimensionText(row, dimension: "share", language: .de) == "25%")
        #expect(data.dimensionText(row, dimension: "bad", language: .en) == "0.25")
        let labelled = MeasureResultRow(
            dimensionLabels: ["share": "A quarter"], dimensions: ["share": .number(0.25)], measures: [:])
        #expect(data.dimensionText(labelled, dimension: "share", language: .en) == "A quarter")
    }

    /// Totals in several currencies each name theirs, also under a number
    /// format (review of #1019), as on the web.
    @Test func splitTotalsNameTheirCurrencies() {
        let cell = { (value: String, currency: String) in
            MeasureCell(
                value: .text(value), type: "decimal", currency: currency, status: "ok",
                format: .number(decimals: 2))
        }
        var data = MeasureWidgetData(scope: nil, metadata: nil, result: nil, error: nil, exclusions: [])
        data.totals = [cell("12.5", "EUR"), cell("3", "USD")]
        let total = data.splitTotal(measureIds: ["v1"], language: .en) ?? ""
        #expect(total == "12.50\u{00A0}EUR · 3.00\u{00A0}USD")
        data.totals = [cell("12.5", "EUR")]
        #expect(data.splitTotal(measureIds: ["v1"], language: .en) == "12.50")
    }

    /// A grouping value in "currency_minor" reads with its row's currency
    /// column (review of #1019), as on the web.
    @Test func groupingValuesReadTheirRowsCurrency() {
        let metadata = MeasureMetadata(
            modelId: "m", modelName: "Prices", measures: [MeasureNamedField(id: "v1", name: "Sales")],
            dimensions: [
                MeasureNamedField(
                    id: "price", name: "Price", type: "integer", format: .currency(), unit: "currency_minor",
                    currencyDimensionId: "currency"),
                MeasureNamedField(id: "currency", name: "Currency", type: "string"),
            ])
        let data = MeasureWidgetData(scope: nil, metadata: metadata, result: nil, error: nil, exclusions: [])
        let eur = MeasureResultRow(dimensions: ["price": .number(150), "currency": .text("EUR")], measures: [:])
        let jpy = MeasureResultRow(dimensions: ["price": .number(1500), "currency": .text("JPY")], measures: [:])
        #expect(data.dimensionText(eur, dimension: "price", language: .en) == "1.50 EUR")
        #expect(data.dimensionText(jpy, dimension: "price", language: .de) == "1.500 JPY")
    }

    /// A currency no group names is added to the line when a number format
    /// hides it (review of #1019), as on the web.
    @Test func splitLinesAddACurrencyNoGroupNames() {
        let metadata = MeasureMetadata(
            modelId: "m", modelName: "Revenue", measures: [MeasureNamedField(id: "v1", name: "Revenue")],
            dimensions: [MeasureNamedField(id: "region", name: "Region", type: "string")])
        let data = MeasureWidgetData(scope: nil, metadata: metadata, result: nil, error: nil, exclusions: [])
        let rows = [("EUR", "12.5"), ("USD", "3")].map { currency, value in
            MeasureResultRow(
                dimensions: ["region": .text("north")],
                measures: ["v1": MeasureCell(
                    value: .text(value), type: "decimal", currency: currency, status: "ok",
                    format: .number(decimals: 2))])
        }
        let lines = data.splitLines(measureIds: ["v1"], groupBy: ["region"], rows: rows)
        #expect(lines.map(\.0) == ["north · EUR", "north · USD"])
        #expect(lines.map(\.1) == ["12.50", "3.00"])
    }

    /// A grouping value in minor units reads with its dimension's unit
    /// (review of #1019): 150 cents under a EUR format is 1.50 EUR.
    @Test func groupingValuesReadTheirDimensionsUnit() throws {
        let json = #"""
            {"modelId":"m","modelName":"Prices","measures":[{"id":"v1","name":"Sales"}],
             "dimensions":[{"id":"price","name":"Price","type":"integer","unit":"EUR_minor",
                            "format":{"kind":"currency","currency":"EUR"}},
                           {"id":"plain","name":"Plain","type":"integer","unit":"EUR_minor"}]}
            """#
        let metadata = try JSONDecoder().decode(MeasureMetadata.self, from: Data(json.utf8))
        let data = MeasureWidgetData(scope: nil, metadata: metadata, result: nil, error: nil, exclusions: [])
        let row = MeasureResultRow(dimensions: ["price": .number(150), "plain": .number(150)], measures: [:])
        #expect(data.dimensionText(row, dimension: "price", language: .en) == "1.50 EUR")
        #expect(data.dimensionText(row, dimension: "price", language: .de) == "1,50 EUR")
        // Without a format a grouping value reads as before.
        #expect(data.dimensionText(row, dimension: "plain", language: .en) == "150")
    }

    /// The split line names the currency when the cell's format hides it, as
    /// on the web (review of #1019).
    @Test func splitLinesNameAHiddenCurrency() {
        let metadata = MeasureMetadata(
            modelId: "m", modelName: "Revenue", measures: [MeasureNamedField(id: "v1", name: "Revenue")],
            dimensions: [MeasureNamedField(id: "currency", name: "Currency", type: "string")])
        let data = MeasureWidgetData(scope: nil, metadata: metadata, result: nil, error: nil, exclusions: [])
        let row = { (format: FieldFormat?) in
            MeasureResultRow(
                dimensions: ["currency": .text("EUR")],
                measures: ["v1": MeasureCell(value: .text("12.5"), type: "decimal", currency: "EUR", status: "ok", format: format)])
        }
        let plain = data.splitLines(measureIds: ["v1"], groupBy: ["currency"], rows: [row(nil)])
        #expect(plain.first?.0 == "")
        #expect(plain.first?.1 == "12.50 EUR")
        let number = data.splitLines(measureIds: ["v1"], groupBy: ["currency"], rows: [row(.number(decimals: 2))])
        #expect(number.first?.0 == "EUR")
        #expect(number.first?.1 == "12.50")
    }

    /// An implied format never scales differently from none (#1008): a rate
    /// or a ratio of amounts implies no currency.
    @Test func impliedFormatsNeverRescale() {
        for unit in ["currency/currency_minor", "clicks/currency", "JPY_minor/EUR_minor", "currency_minor/count/currency_minor"] {
            #expect(FieldFormat.effective(unit: unit, currency: "EUR") == nil)
        }
        #expect(FieldFormat.effective(unit: "EUR_minor/count") == .currency())
        let cell = MeasureCell(value: .number(150), type: "integer", unit: "currency_minor/count", currency: "EUR", status: "ok")
        #expect(cell.text(language: .en, format: FieldFormat.effective(unit: cell.unit, currency: cell.currency)) == "1.50 EUR")
        #expect(cell.text(language: .en) == "1.50 EUR")
    }
}
