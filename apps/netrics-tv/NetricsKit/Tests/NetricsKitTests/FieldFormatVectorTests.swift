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
            let formatObject = try #require(c["format"] as? [String: Any])
            kinds.insert(try #require(formatObject["kind"] as? String))
            let format = try JSONDecoder().decode(
                FieldFormat.self, from: JSONSerialization.data(withJSONObject: formatObject))
            let cell = try Self.cell(c)
            let single = c["single"] as? Bool ?? false
            for language in [ScreenLanguage.en, .de] {
                #expect(
                    cell.text(language: language, timeZone: TimeZone(identifier: "UTC")!, single: single, format: format)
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
}
