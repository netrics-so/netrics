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

    /// Decimals set in code, within 0…maxDecimals as the decoder and
    /// `fieldFormatSchema` accept them (#1008).
    static func clamped(_ decimals: Int?) -> Int? { decimals.map { min(maxDecimals, max(0, $0)) } }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        switch self {
        case .number(let decimals):
            try c.encode("number", forKey: .kind)
            try c.encodeIfPresent(Self.clamped(decimals), forKey: .decimals)
        case .count:
            try c.encode("count", forKey: .kind)
        case .percent(let base, let decimals):
            try c.encode("percent", forKey: .kind)
            try c.encode(base, forKey: .base)
            try c.encodeIfPresent(Self.clamped(decimals), forKey: .decimals)
        case .currency(let code, let decimals):
            // A code that is no ISO 4217 code would not decode again.
            if let code, code.wholeMatch(of: /[A-Z]{3}/) == nil {
                throw EncodingError.invalidValue(
                    code, EncodingError.Context(codingPath: c.codingPath, debugDescription: "No ISO 4217 code"))
            }
            try c.encode("currency", forKey: .kind)
            try c.encodeIfPresent(code, forKey: .currency)
            try c.encodeIfPresent(Self.clamped(decimals), forKey: .decimals)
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
        // An implied format never scales differently from none (#1008): a
        // rate or a ratio of amounts implies none.
        if case .money(_?, _, _) = MeasureCell.unitReading(unit, currency: currency) { return .currency() }
        if unit == "percent", (currency ?? "").isEmpty { return .percent(base: .points) }
        return nil
    }

    /// Whether the format says what the cell's unit or currency already says,
    /// so the cell reads exactly as without it.
    func isImplied(by cell: MeasureCell) -> Bool {
        switch self {
        case .percent(.points, nil): return cell.unit == "percent" && (cell.currency ?? "").isEmpty
        case .currency(let code, nil):
            // An amount's own currency: both paths scale amounts alike (#1006).
            guard case .money(let own?, _, _) = MeasureCell.unitReading(cell.unit, currency: cell.currency) else {
                return false
            }
            return code == nil || code == own
        default: return false
        }
    }
}

extension MeasureCell {
    /// Cell types whose values formats apply to (decimals may be text).
    static let numericTypes: Set<String> = ["integer", "number", "decimal"]

    /**
     * How a cell's unit and currency read (unitReading on the web, #1006,
     * #1008); `shift` is the power of ten to major units ("EUR_minor": -2).
     * - `money`: an amount, also per anything else ("EUR_minor/count"),
     *   shown with its code; `currency` nil: not known, a minor amount stays
     *   unscaled.
     * - `ratio`: an amount per an amount of the same currency, a plain number.
     * - `rate`: a unit per amount ("clicks/EUR_minor") or an amount per an
     *   amount of another currency ("JPY_minor/EUR_minor"): `words`/`per`.
     * - `plain`: anything else with its words; a unit of several operators
     *   ("a/b/c", "a*b") is ambiguous, never scaled and names no currency.
     */
    enum UnitReading: Equatable {
        case plain
        case money(currency: String?, shift: Int, minor: Bool)
        case ratio(shift: Int)
        case rate(shift: Int, words: String, per: String)
    }

    static func unitReading(_ unit: String?, currency: String?) -> UnitReading {
        let known = currency.flatMap { $0.wholeMatch(of: /[A-Z]{3}/) != nil ? $0 : nil }
        typealias Money = (currency: String?, shift: Int?, minor: Bool)
        func money(_ part: String) -> Money? {
            if part == "currency" { return (known, 0, false) }
            if part == "currency_minor" { return (known, known.map { -MetricFormat.exponent(of: $0) }, true) }
            if let code = MetricFormat.currency(of: part) { return (code, -MetricFormat.exponent(of: code), true) }
            return nil
        }
        func amount(_ part: Money) -> UnitReading {
            .money(currency: part.currency, shift: part.shift ?? 0, minor: part.minor && part.shift != nil)
        }
        // An amount whose currency comes from its field (`currencyField`).
        let byCurrency: UnitReading = known.map { .money(currency: $0, shift: 0, minor: false) } ?? .plain
        guard let unit, !unit.isEmpty else { return byCurrency }
        let parts = unit.split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        if unit.contains("*") || parts.count > 2 { return .plain }
        let top = parts[0]
        let above = money(top)
        guard parts.count == 2, let below = money(parts[1]) else { return above.map(amount) ?? byCurrency }
        guard let above else {
            guard let shift = below.shift else { return .plain }
            return .rate(shift: -shift, words: top, per: below.currency ?? parts[1])
        }
        guard let a = above.shift, let b = below.shift, let ca = above.currency, let cb = below.currency else {
            return top == parts[1] ? .ratio(shift: 0) : .plain
        }
        if ca != cb { return .rate(shift: a - b, words: ca, per: cb) }
        return .ratio(shift: a - b)
    }

    /// What follows a number for its unit, a currency code aside.
    static func readingSuffix(_ reading: UnitReading, unit: String?, language: ScreenLanguage) -> String {
        switch reading {
        case .rate(_, let words, let per): return " \(DataFormat.unitWords(words, language: language))/\(per)"
        case .plain:
            // An ambiguous unit over amounts names no money it cannot scale.
            let parts = (unit ?? "").split(whereSeparator: { $0 == "/" || $0 == "*" }).map(String.init)
            if parts.contains(where: { $0.hasPrefix("currency") || MetricFormat.currency(of: $0) != nil }) {
                return ""
            }
            return DataFormat.unitSuffix(unit, language: language)
        default: return ""
        }
    }

    /// Whether the reading shifts a value's digits.
    static func shifts(_ reading: UnitReading) -> Bool {
        switch reading {
        case .plain, .money(_, 0, false): return false
        default: return true
        }
    }

    /// A plain decimal in major units, on its digits, trailing zeros dropped.
    static func readingDigits(_ text: String, _ reading: UnitReading) -> String {
        guard shifts(reading) else { return text }
        let places: Int
        switch reading {
        case .money(_, let shift, _), .ratio(let shift), .rate(let shift, _, _): places = shift
        case .plain: places = 0
        }
        return normalizedDecimal(places >= 0 ? shiftDecimal(text, places: places) : majorAmount(text, exponent: -places))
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
        // The amount's currency: a single-currency unit's ("EUR_minor"), the
        // cell's, else a fixed one; a ratio or rate of amounts has none.
        var fixed: String? = nil
        if case .currency(let code, _) = format { fixed = code }
        let own = currency.flatMap { $0.isEmpty ? nil : $0 }
        let reading = Self.unitReading(unit, currency: own ?? fixed)
        var code: String? = nil
        if case .money(let money, _, _) = reading { code = money ?? fixed }
        // Minor units in major ones, and both sides of a ratio or rate in
        // major units, on the digits: only the display rounds.
        raw = Self.readingDigits(raw, reading)
        let loose = unit.flatMap { DataFormat.unitFractionDigits[$0] } ?? (single ? DataFormat.valueFractionDigits : nil)
        /// Within 0…maxDecimals, as the web clamps them.
        func clamped(_ decimals: Int?) -> Int? { FieldFormat.clamped(decimals) }
        switch format {
        case .number(let decimals):
            // Money and money per money name no unit words ("EUR_minor/count");
            // rates and other units keep theirs ("clicks/EUR").
            return (
                Self.roundedText(raw, fixed: clamped(decimals), loose: loose, language: language),
                Self.readingSuffix(reading, unit: unit, language: language), true
            )
        case .count:
            return (Self.roundedText(raw, fixed: 0, loose: nil, language: language), "", true)
        case .percent(let base, let decimals):
            let points = base == .ratio ? Self.shiftDecimal(raw, places: 2) : raw
            return (Self.roundedText(points, fixed: clamped(decimals), loose: loose, language: language), "%", true)
        case .currency(_, let decimals):
            // A ratio is a bare number; a rate keeps its words.
            guard let code else {
                var suffix = ""
                if case .rate = reading { suffix = Self.readingSuffix(reading, unit: unit, language: language) }
                return (Self.roundedText(raw, fixed: clamped(decimals), loose: loose, language: language), suffix, true)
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
