import Foundation

public enum StringTools {
    /// Minúsculas e sem acentos, para comparar o que o usuário digita ("Água" == "agua").
    public static func fold(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive, .widthInsensitive], locale: Locale(identifier: "pt_BR"))
            .lowercased()
    }

    /// Compara números de carta como gente: "2" < "10" < "TG01".
    public static func numberLess(_ a: String, _ b: String) -> Bool {
        let na = Int(a.prefix { $0.isNumber }), nb = Int(b.prefix { $0.isNumber })
        switch (na, nb) {
        case let (x?, y?) where x != y: return x < y
        case (_?, nil): return true
        case (nil, _?): return false
        default: return a.localizedStandardCompare(b) == .orderedAscending
        }
    }

    /// Mantém só letras, números e hífen (para códigos e números de carta).
    public static func sanitizeCode(_ s: String, maxLength: Int) -> String {
        String(s.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || $0 == "-" }
            .map(Character.init).prefix(maxLength))
    }
}

/// Formatação de dinheiro estável (não depende da localidade do aparelho nem do sistema).
public enum Money {
    public static func usd(_ value: Double) -> String { "US$ " + grouped(value) }
    public static func brl(_ value: Double) -> String { "R$ " + grouped(value) }
    public static func eur(_ value: Double) -> String { "€ " + grouped(value) }

    /// 1234.5 -> "1.234,50"
    static func grouped(_ value: Double) -> String {
        let cents = Int((abs(value) * 100).rounded())
        let whole = cents / 100, frac = cents % 100
        var digits = String(whole), out = ""
        while digits.count > 3 {
            out = "." + digits.suffix(3) + out
            digits = String(digits.dropLast(3))
        }
        let sign = value < 0 && cents > 0 ? "-" : ""
        return sign + digits + out + "," + (frac < 10 ? "0" : "") + String(frac)
    }
}
