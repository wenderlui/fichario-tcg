import Foundation

/// Resultado de um scan: carta do catálogo, carta fora do catálogo ou nada.
public enum ScanOutcome: Equatable, Sendable {
    /// Carta encontrada. `isNewSet` = a coleção ainda não está no fichário (vai ser criada).
    case found(card: Card, set: CardSet, isNewSet: Bool, confidence: Double)
    /// Carta lida, mas não está no catálogo oficial: o usuário pode criar uma coleção personalizada.
    case unknown(CustomCardDraft)
    case notACard
}

/// Rascunho editável da carta fora do catálogo.
public struct CustomCardDraft: Equatable, Sendable {
    public var setName: String
    public var setCode: String
    public var name: String
    public var number: String
    public var type: EnergyType
    public var rarity: Rarity
    public var note: String

    public init(setName: String, setCode: String, name: String, number: String, type: EnergyType, rarity: Rarity, note: String) {
        self.setName = setName; self.setCode = setCode; self.name = name; self.number = number
        self.type = type; self.rarity = rarity; self.note = note
    }

    public init(from id: CardIdentification) {
        let setName = id.setName.trimmingCharacters(in: .whitespacesAndNewlines)
        self.setName = setName.isEmpty ? "Minhas cartas extras" : String(setName.prefix(40))
        self.setCode = String(StringTools.sanitizeCode(setName.replacingOccurrences(of: " ", with: ""), maxLength: 3).uppercased())
        self.name = String(id.name.prefix(30))
        self.number = StringTools.sanitizeCode(id.number, maxLength: 12)
        self.type = EnergyType(rawValue: id.type) ?? .colorless
        self.rarity = Rarity(rawValue: id.rarity) ?? .promo
        var read = id.name.isEmpty ? "carta" : id.name
        if !id.number.isEmpty { read += " nº \(id.number)" + (id.setTotal.isEmpty ? "" : "/\(id.setTotal)") }
        if !setName.isEmpty { read += " · \(setName)" }
        self.note = "A IA leu: \(read). Esta carta não está no catálogo oficial."
    }
}

public enum ScanFlow {
    /// Procura a carta lida no catálogo. Primeiro nas cartas que o app já conhece
    /// (sem internet), depois na API.
    public static func resolve(_ id: CardIdentification, data: AppData,
                               lookup: (String, String, Int?) async throws -> (Card, CardSet)?) async -> ScanOutcome {
        guard id.isCard, !id.name.trimmingCharacters(in: .whitespaces).isEmpty else { return .notACard }
        let n = Int(id.number.prefix { $0.isNumber })
        let local = data.knownCards.values.first { c in
            StringTools.fold(c.name) == StringTools.fold(id.name) && n != nil && Int(c.number.prefix { $0.isNumber }) == n &&
                (id.printedTotal == nil || data.cardSet(c.setID)?.printedTotal == id.printedTotal)
        }
        if let c = local, let s = data.cardSet(c.setID) {
            return .found(card: c, set: s, isNewSet: !data.followedSets.contains(s.id), confidence: id.confidence)
        }
        if let hit = try? await lookup(id.name, id.number, id.printedTotal) {
            return .found(card: hit.0, set: hit.1, isNewSet: !data.followedSets.contains(hit.1.id), confidence: id.confidence)
        }
        return .unknown(CustomCardDraft(from: id))
    }
}
