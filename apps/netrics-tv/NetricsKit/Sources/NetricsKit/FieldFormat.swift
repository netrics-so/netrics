import Foundation

/**
 * A field format (#959, `FieldFormat` in @netrics/domain): how a number is
 * shown, never what it means. `MeasureCell.text(…, format:)` shows a cell
 * with it as the web's `formatMeasureCell` does; both pass
 * packages/domain/test-vectors/field-formats.json. Payloads do not carry
 * formats yet.
 */
public enum FieldFormat: Codable, Sendable, Equatable {
    public enum PercentBase: String, Codable, Sendable { case ratio, points }
    public enum DurationUnit: String, Codable, Sendable { case ms, s, min, h, d }

    case number(decimals: Int? = nil)
    case count
    case percent(base: PercentBase, decimals: Int? = nil)
    /// `code` nil: the cell's currency (the field's `currencyField`).
    case currency(code: String? = nil, decimals: Int? = nil)
    case duration(unit: DurationUnit)

    private enum Key: String, CodingKey { case kind, decimals, base, currency, unit }

    /// Fixed decimals a format may ask for (FIELD_FORMAT_MAX_DECIMALS).
    public static let maxDecimals = 6

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        let decimals = try c.decodeIfPresent(Int.self, forKey: .decimals)
        if let decimals, !(0...Self.maxDecimals).contains(decimals) {
            throw DecodingError.dataCorruptedError(
                forKey: .decimals, in: c, debugDescription: "Decimals \(decimals) not in 0…\(Self.maxDecimals)")
        }
        switch try c.decode(String.self, forKey: .kind) {
        case "number": self = .number(decimals: decimals)
        case "count": self = .count
        case "percent": self = .percent(base: try c.decode(PercentBase.self, forKey: .base), decimals: decimals)
        case "currency":
            let code = try c.decodeIfPresent(String.self, forKey: .currency)
            if let code, code.wholeMatch(of: /[A-Z]{3}/) == nil {
                throw DecodingError.dataCorruptedError(
                    forKey: .currency, in: c, debugDescription: "Currency \(code) is no ISO 4217 code")
            }
            self = .currency(code: code, decimals: decimals)
        case "duration": self = .duration(unit: try c.decode(DurationUnit.self, forKey: .unit))
        case let kind:
            throw DecodingError.dataCorruptedError(forKey: .kind, in: c, debugDescription: "Unknown format \(kind)")
        }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        switch self {
        case .number(let decimals):
            try c.encode("number", forKey: .kind)
            try c.encodeIfPresent(decimals, forKey: .decimals)
        case .count:
            try c.encode("count", forKey: .kind)
        case .percent(let base, let decimals):
            try c.encode("percent", forKey: .kind)
            try c.encode(base, forKey: .base)
            try c.encodeIfPresent(decimals, forKey: .decimals)
        case .currency(let code, let decimals):
            try c.encode("currency", forKey: .kind)
            try c.encodeIfPresent(code, forKey: .currency)
            try c.encodeIfPresent(decimals, forKey: .decimals)
        case .duration(let unit):
            try c.encode("duration", forKey: .kind)
            try c.encode(unit, forKey: .unit)
        }
    }

    /**
     * The format a value is shown with (effectiveFormat): the widget's
     * override, the measure's, the field's, then what the currency or unit
     * implies; nil: the type default, as cells without a format read.
     */
    public static func effective(
        override: FieldFormat? = nil, measure: FieldFormat? = nil, field: FieldFormat? = nil,
        unit: String? = nil, currency: String? = nil
    ) -> FieldFormat? {
        if let explicit = override ?? measure ?? field { return explicit }
        if let currency, !currency.isEmpty { return .currency() }
        if unit == "percent" { return .percent(base: .points) }
        return nil
    }

    /// Whether the format says what the cell's unit or currency already says,
    /// so the cell reads exactly as without it.
    func isImplied(by cell: MeasureCell) -> Bool {
        switch self {
        case .percent(.points, nil): return cell.unit == "percent" && (cell.currency ?? "").isEmpty
        case .currency(let code, nil):
            guard let currency = cell.currency, !currency.isEmpty else { return false }
            // Only plain "currency_minor" is shifted without a format: not
            // "EUR_minor" or "EUR_minor/count", and money per money is no money.
            let amount = MeasureCell.unitAmount(cell.unit, currency: currency)
            if amount.perAmount || (amount.minor != nil && cell.unit != "currency_minor") { return false }
            return code == nil || code == currency
        default: return false
        }
    }
}

extension MeasureCell {
    /// Cell types whose values formats apply to (decimals may be text).
    static let numericTypes: Set<String> = ["integer", "number", "decimal"]

    /**
     * The money in a unit (unitAmount on the web): the currency whose minor
     * units the value is in ("currency_minor": the cell's, "EUR_minor": EUR),
     * also as the numerator of an amount per unit ("EUR_minor/count"). An
     * amount per amount ("EUR_minor/EUR_minor") is a plain number.
     */
    static func unitAmount(_ unit: String?, currency: String?) -> (minor: String?, perAmount: Bool, shift: Int) {
        let parts = (unit ?? "").split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        let base = parts.first ?? ""
        let own = currency.flatMap { $0.isEmpty ? nil : $0 }
        let isAmount = { (part: String) in part.hasPrefix("currency") || MetricFormat.currency(of: part) != nil }
        if parts.count > 1, isAmount(parts[1]) {
            // A unit per amount ("clicks/currency") is no money.
            guard isAmount(base) else { return (nil, false, 0) }
            // Major units ("currency") of the cell's currency are 10^exponent minor ones.
            let scale = { (part: String) in part == "currency" ? own.map { MetricFormat.exponent(of: $0) } ?? 0 : 0 }
            return (nil, true, scale(base) - scale(parts[1]))
        }
        if base == "currency_minor" { return (own, false, 0) }
        return (MetricFormat.currency(of: base), false, 0)
    }

    /// A change's sign, taken from the number as shown (signedNumber on the
    /// web): "+" above zero, "−" below, "±" where it reads as zero ("-0.00").
    static func signedNumber(_ number: String) -> String {
        guard number.contains(where: { ("1"..."9").contains($0) }) else {
            return "±" + (number.hasPrefix("-") ? String(number.dropFirst()) : number)
        }
        return number.hasPrefix("-") ? "−" + number.dropFirst() : "+" + number
    }

    /// A NaN or infinity, as a number or as the text of a numeric type.
    var isNonFinite: Bool {
        switch value {
        case .number(let number): return !number.isFinite
        case .text(let text):
            return Self.numericTypes.contains(type) && text.wholeMatch(of: /[+-]?(NaN|Infinity)/) != nil
        default: return false
        }
    }

    /// The cell with a format that is not implied by its unit or currency;
    /// a numeric type with a finite value or none.
    func formattedText(_ format: FieldFormat, language: ScreenLanguage, single: Bool) -> (
        text: String, suffix: String, numeric: Bool
    ) {
        var raw: String
        switch value {
        case .null: return ("—", "", false)
        case .boolean: return (value.text(language: language), "", false)
        case .number(let number):
            guard let text = Self.plainDecimal(number) else { return ("—", "", false) }
            raw = text
        case .text(let text):
            guard text.wholeMatch(of: /-?[0-9]+(\.[0-9]+)?/) != nil else { return (text, "", false) }
            raw = Self.shiftDecimal(text, places: 0)
        }
        // The amount's currency: the cell's, a single-currency unit's
        // ("EUR_minor"), else a fixed one.
        var fixed: String? = nil
        if case .currency(let code, _) = format { fixed = code }
        let own = currency.flatMap { $0.isEmpty ? nil : $0 }
        let amount = Self.unitAmount(unit, currency: own ?? fixed)
        // An amount per amount has no currency.
        let code = amount.perAmount ? nil : [own, amount.minor, fixed].compactMap { $0 }.first { !$0.isEmpty }
        // Minor units in major ones, on the digits: only the display rounds.
        // An amount per amount in the same scale above and below.
        if let minor = amount.minor {
            raw = Self.normalizedDecimal(Self.majorAmount(raw, exponent: MetricFormat.exponent(of: minor)))
        } else if amount.shift > 0 {
            raw = Self.normalizedDecimal(Self.shiftDecimal(raw, places: amount.shift))
        } else if amount.shift < 0 {
            raw = Self.normalizedDecimal(Self.majorAmount(raw, exponent: -amount.shift))
        }
        let loose = unit.flatMap { DataFormat.unitFractionDigits[$0] } ?? (single ? DataFormat.valueFractionDigits : nil)
        /// Within 0…maxDecimals, as the web clamps them.
        func clamped(_ decimals: Int?) -> Int? { decimals.map { min(FieldFormat.maxDecimals, max(0, $0)) } }
        switch format {
        case .number(let decimals):
            // Money and money per money name no unit words ("EUR_minor/count");
            // other units keep theirs ("clicks/currency").
            return (
                Self.roundedText(raw, fixed: clamped(decimals), loose: loose, language: language),
                amount.minor != nil || amount.perAmount ? "" : DataFormat.unitSuffix(unit, language: language), true
            )
        case .count:
            return (Self.roundedText(raw, fixed: 0, loose: nil, language: language), "", true)
        case .percent(let base, let decimals):
            let points = base == .ratio ? Self.shiftDecimal(raw, places: 2) : raw
            return (Self.roundedText(points, fixed: clamped(decimals), loose: loose, language: language), "%", true)
        case .currency(_, let decimals):
            guard let code else {
                return (Self.roundedText(raw, fixed: clamped(decimals), loose: loose, language: language), "", true)
            }
            // Money keeps its minor digits unless decimals are fixed.
            let text =
                decimals == nil
                ? Self.exactNumber(raw, minimumFraction: MetricFormat.exponent(of: code), language: language)
                : Self.roundedText(raw, fixed: clamped(decimals), loose: nil, language: language)
            return (text, " \(code)", true)
        case .duration(let unit):
            return (Self.durationText(raw, unit: unit, language: language), "", true)
        }
    }

    /// Rounded to exactly `fixed` digits where given, else to at most `loose`
    /// (none: every digit), then grouped.
    static func roundedText(_ raw: String, fixed: Int?, loose: Int?, language: ScreenLanguage) -> String {
        if let fixed {
            return exactNumber(DataFormat.roundDecimalText(raw, digits: fixed), minimumFraction: fixed, language: language)
        }
        return exactNumber(
            loose.map { DataFormat.roundDecimalText(raw, digits: $0) } ?? raw, minimumFraction: 0, language: language)
    }

    /// A plain decimal without trailing fraction zeros or a negative zero, as
    /// the web's exact division gives it ("1.50" → "1.5", "-0.00" → "0").
    static func normalizedDecimal(_ raw: String) -> String {
        var text = raw
        if text.contains(".") {
            while text.last == "0" { text.removeLast() }
            if text.last == "." { text.removeLast() }
        }
        if text.allSatisfy({ $0 == "-" || $0 == "0" || $0 == "." }) { return "0" }
        return text
    }

    /// A plain decimal times 10^places, on its digits ("0.255", 2 → "25.5").
    static func shiftDecimal(_ raw: String, places: Int) -> String {
        let negative = raw.hasPrefix("-")
        let parts = (negative ? String(raw.dropFirst()) : raw).split(separator: ".", omittingEmptySubsequences: false)
        let whole = String(parts.first ?? "0")
        let fraction = parts.count > 1 ? String(parts[1]) : ""
        let padded = fraction + String(repeating: "0", count: max(0, places - fraction.count))
        var integer = whole + padded.prefix(places)
        while integer.count > 1 && integer.first == "0" { integer.removeFirst() }
        let rest = padded.dropFirst(places)
        return (negative ? "-" : "") + integer + (rest.isEmpty ? "" : ".\(rest)")
    }

    /// A duration (durationText on the web): below a second in whole
    /// milliseconds, below a minute in seconds to a tenth, else its largest
    /// part and the next one when that is not zero ("1 h 30 min").
    static func durationText(_ raw: String, unit: FieldFormat.DurationUnit, language: ScreenLanguage) -> String {
        let factor: Int
        switch unit {
        case .ms: factor = 1
        case .s: factor = 1_000
        case .min: factor = 60_000
        case .h: factor = 3_600_000
        case .d: factor = 86_400_000
        }
        let negative = raw.hasPrefix("-")
        let parts = (negative ? String(raw.dropFirst()) : raw).split(separator: ".", omittingEmptySubsequences: false)
        let fraction = parts.count > 1 ? String(parts[1]) : ""
        // The exact magnitude in milliseconds is `digits` / 10^fraction.count;
        // each display unit rounds it once, half away from zero.
        var digits = Array((String(parts.first ?? "0") + fraction).utf8).map { Int($0) - 48 }
        var carry = 0
        for index in digits.indices.reversed() {
            let product = digits[index] * factor + carry
            digits[index] = product % 10
            carry = product / 10
        }
        while carry > 0 {
            digits.insert(carry % 10, at: 0)
            carry /= 10
        }
        /// The magnitude / 10^places, rounded; nil beyond 2^53 - 1.
        func rounded(_ places: Int) -> Int64? {
            let drop = fraction.count + places
            let padded = Array(repeating: 0, count: max(0, drop + 1 - digits.count)) + digits
            var integer = Array(padded.dropLast(drop))
            let roundUp = drop > 0 && padded[padded.count - drop] >= 5
            while integer.count > 1 && integer.first == 0 { integer.removeFirst() }
            guard integer.count <= 16, let base = Int64(integer.map(String.init).joined()) else { return nil }
            let result = base + (roundUp ? 1 : 0)
            return result <= 9_007_199_254_740_991 ? result : nil
        }
        guard let ms = rounded(0) else {
            return exactNumber(raw, minimumFraction: 0, language: language) + " \(unit.rawValue)"
        }
        if ms == 0 { return "0 \(unit.rawValue)" }
        let sign = negative ? "-" : ""
        if ms < 1_000 { return "\(sign)\(ms) ms" }
        let tenths = rounded(2) ?? 0
        if tenths < 600 {
            let text = DataFormat.roundDecimalText("\(tenths / 10).\(tenths % 10)", digits: 1)
            return "\(sign)\(exactNumber(text, minimumFraction: 0, language: language)) s"
        }
        var seconds = rounded(3) ?? 0
        let sizes: [(String, Int64)] = [("d", 86_400), ("h", 3_600), ("min", 60), ("s", 1)]
        let counts: [(String, Int64)] = sizes.map { name, size in
            let count = seconds / size
            seconds %= size
            return (name, count)
        }
        let first = counts.firstIndex { $0.1 > 0 } ?? 0
        return sign
            + counts[first..<min(first + 2, counts.count)].filter { $0.1 > 0 }
            .map { "\(exactNumber(String($0.1), minimumFraction: 0, language: language)) \($0.0)" }
            .joined(separator: " ")
    }
}
