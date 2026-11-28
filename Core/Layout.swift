import Foundation

/// Blocos que podem aparecer na tela de início. A IA só monta a tela com eles.
public enum HomeBlock: String, Codable, CaseIterable, Sendable {
    case value, alerts, collections, wish, recent, goal, favorite

    public var displayName: String {
        switch self {
        case .value: return "Valor da coleção"
        case .alerts: return "Alertas de preço"
        case .collections: return "Minhas coleções"
        case .wish: return "Lista de desejos"
        case .recent: return "Últimas adicionadas"
        case .goal: return "Meta"
        case .favorite: return "Carta em destaque"
        }
    }
}

public struct Layout: Codable, Equatable, Sendable {
    public static let defaultHome: [HomeBlock] = [.value, .alerts, .collections]

    public var home: [HomeBlock]
    /// Cor do app, pelo tipo de energia.
    public var theme: EnergyType
    /// Cartas por linha no fichário: 3 (página 3×3) ou 4 (página 4×4).
    public var gridColumns: Int

    public init(home: [HomeBlock] = Layout.defaultHome, theme: EnergyType = .fire, gridColumns: Int = 3) {
        self.home = Layout.unique(home)
        self.theme = theme
        self.gridColumns = (gridColumns == 4) ? 4 : 3
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let raw = (try? c.decodeIfPresent([String].self, forKey: .home)) ?? nil
        home = raw.map { Layout.unique($0.compactMap(HomeBlock.init(rawValue:))) } ?? Layout.defaultHome
        theme = (try? c.decodeIfPresent(EnergyType.self, forKey: .theme)) ?? .fire
        let cols = (try? c.decodeIfPresent(Int.self, forKey: .gridColumns)) ?? 3
        gridColumns = (cols == 4) ? 4 : 3
    }

    static func unique(_ blocks: [HomeBlock]) -> [HomeBlock] {
        var seen = Set<HomeBlock>(); return blocks.filter { seen.insert($0).inserted }
    }
}

/// Regras de um álbum inteligente. Todos os campos são opcionais; vazio = todas as cartas.
public struct SmartFilter: Codable, Hashable, Sendable {
    public var nameContains: String?
    public var type: EnergyType?
    public var rarities: [Rarity]?
    public var minPriceUSD: Double?
    public var maxPriceUSD: Double?
    public var setID: String?
    public var ownership: Ownership?
    public var language: CardLanguage?

    public enum Ownership: String, Codable, Sendable { case have, missing = "miss" }

    public init(nameContains: String? = nil, type: EnergyType? = nil, rarities: [Rarity]? = nil,
                minPriceUSD: Double? = nil, maxPriceUSD: Double? = nil, setID: String? = nil,
                ownership: Ownership? = nil, language: CardLanguage? = nil) {
        self.nameContains = nameContains; self.type = type; self.rarities = rarities
        self.minPriceUSD = minPriceUSD; self.maxPriceUSD = maxPriceUSD; self.setID = setID
        self.ownership = ownership; self.language = language
    }

    public var isEmpty: Bool {
        nameContains == nil && type == nil && (rarities ?? []).isEmpty && minPriceUSD == nil &&
            maxPriceUSD == nil && setID == nil && ownership == nil && language == nil
    }

    public func matches(_ card: Card, owned: OwnedCard?) -> Bool {
        if let n = nameContains, !StringTools.fold(card.name).contains(StringTools.fold(n)) { return false }
        if let t = type, card.type != t { return false }
        if let r = rarities, !r.isEmpty, !r.contains(card.rarity) { return false }
        if let mn = minPriceUSD { guard let p = card.priceUSD, p >= mn else { return false } }
        if let mx = maxPriceUSD { guard let p = card.priceUSD, p <= mx else { return false } }
        if let s = setID, card.setID != s { return false }
        switch ownership {
        case .have?: if owned == nil { return false }
        case .missing?: if owned != nil { return false }
        case nil: break
        }
        if let l = language { guard let o = owned, o.language == l else { return false } }
        return true
    }

    /// Descrição em português, ex.: "nome com “Charizard”, acima de US$ 50,00".
    public func describe(setName: (String) -> String?) -> String {
        var parts: [String] = []
        if let n = nameContains { parts.append("nome com “\(n)”") }
        if let t = type { parts.append("tipo \(t.displayName)") }
        if let r = rarities, !r.isEmpty { parts.append(r.map(\.displayName).joined(separator: " ou ")) }
        if let mn = minPriceUSD { parts.append("acima de \(Money.usd(mn))") }
        if let mx = maxPriceUSD { parts.append("até \(Money.usd(mx))") }
        if let s = setID { parts.append(setName(s) ?? s) }
        if ownership == .have { parts.append("que você tem") }
        if ownership == .missing { parts.append("que faltam") }
        if let l = language { parts.append("em \(l.displayName.lowercased())") }
        return parts.isEmpty ? "todas as cartas" : parts.joined(separator: ", ")
    }
}

public struct SmartAlbum: Codable, Hashable, Identifiable, Sendable {
    public var id: String { name }
    public var name: String
    public var filter: SmartFilter

    public init(name: String, filter: SmartFilter) {
        self.name = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
        self.filter = filter
    }
}

/// Meta de completar uma coleção.
public struct Goal: Codable, Equatable, Sendable {
    public var setID: String
    public var deadline: String

    public init(setID: String, deadline: String = "") {
        self.setID = setID
        self.deadline = String(deadline.trimmingCharacters(in: .whitespacesAndNewlines).prefix(30))
    }
}

/// Uma versão anterior da personalização, para o usuário poder voltar.
public struct LayoutVersion: Codable, Equatable, Sendable {
    public var savedAt: Date
    public var layout: Layout
    public var smartAlbums: [SmartAlbum]
    public var goal: Goal?
    public var favoriteCardID: String?
    public var showBRL: Bool
}
