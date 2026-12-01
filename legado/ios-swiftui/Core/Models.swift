import Foundation

// MARK: - Tipos de energia

/// Tipo de energia da carta. Também define a cor do tema do app.
public enum EnergyType: String, Codable, CaseIterable, Sendable {
    case fire, water, grass, lightning, psychic, fighting, dark, metal, dragon, fairy, colorless

    public var displayName: String {
        switch self {
        case .fire: return "Fogo"
        case .water: return "Água"
        case .grass: return "Planta"
        case .lightning: return "Elétrico"
        case .psychic: return "Psíquico"
        case .fighting: return "Lutador"
        case .dark: return "Sombrio"
        case .metal: return "Metal"
        case .dragon: return "Dragão"
        case .fairy: return "Fada"
        case .colorless: return "Incolor"
        }
    }

    /// Converte o nome usado pela API pokemontcg.io ("Fire", "Darkness"...).
    public init(apiType: String?) {
        switch (apiType ?? "").lowercased() {
        case "fire": self = .fire
        case "water": self = .water
        case "grass": self = .grass
        case "lightning": self = .lightning
        case "psychic": self = .psychic
        case "fighting": self = .fighting
        case "darkness", "dark": self = .dark
        case "metal": self = .metal
        case "dragon": self = .dragon
        case "fairy": self = .fairy
        default: self = .colorless
        }
    }
}

// MARK: - Raridade

public enum Rarity: String, Codable, CaseIterable, Sendable {
    case common = "C", uncommon = "U", rare = "R", holo = "H", doubleRare = "RR", ultraRare = "UR"
    case illustrationRare = "IR", specialIllustrationRare = "SIR", hyperRare = "HR", aceSpec = "ACE", promo = "P"

    public var displayName: String {
        switch self {
        case .common: return "Comum"
        case .uncommon: return "Incomum"
        case .rare: return "Rara"
        case .holo: return "Rara Holo"
        case .doubleRare: return "Rara Dupla"
        case .ultraRare: return "Ultra Rara"
        case .illustrationRare: return "Ilustração Rara"
        case .specialIllustrationRare: return "Ilustração Rara Especial"
        case .hyperRare: return "Hiper Rara"
        case .aceSpec: return "ACE SPEC"
        case .promo: return "Promo"
        }
    }

    public var symbol: String {
        switch self {
        case .common: return "●"
        case .uncommon: return "◆"
        case .rare: return "★"
        case .holo: return "★H"
        case .doubleRare: return "★★"
        case .ultraRare: return "UR"
        case .illustrationRare: return "IR"
        case .specialIllustrationRare: return "SIR"
        case .hyperRare: return "HR"
        case .aceSpec: return "ACE"
        case .promo: return "PR"
        }
    }

    /// Cartas com brilho (holo, arte especial, dourada).
    public var isFoil: Bool { [.holo, .illustrationRare, .specialIllustrationRare, .hyperRare, .ultraRare].contains(self) }

    /// Converte o texto da API ("Special Illustration Rare", "Rare Holo VMAX"...).
    public init(apiRarity: String?) {
        let r = (apiRarity ?? "").lowercased()
        switch r {
        case "common": self = .common
        case "uncommon": self = .uncommon
        case "rare": self = .rare
        case "rare holo": self = .holo
        case "promo": self = .promo
        case "illustration rare": self = .illustrationRare
        case "special illustration rare": self = .specialIllustrationRare
        case "hyper rare", "rare secret", "rare rainbow", "rare holo lv.x", "rare shiny gx": self = .hyperRare
        case "ultra rare", "rare ultra": self = .ultraRare
        case "double rare": self = .doubleRare
        default:
            if r.contains("ace spec") { self = .aceSpec }
            else if r.contains("illustration") { self = .illustrationRare }
            else if r.hasPrefix("rare holo") || r.contains("ex") || r.contains("gx") || r.contains("v") { self = .doubleRare }
            else if r.contains("promo") { self = .promo }
            else { self = .rare }
        }
    }
}

// MARK: - Carta e coleção (catálogo)

/// Preços de referência de uma carta, em dólar (TCGplayer) e euro (Cardmarket).
public struct PriceSnapshot: Codable, Hashable, Sendable {
    /// Preço de mercado em US$ por variante da TCGplayer: "normal", "holofoil", "reverseHolofoil", "1stEditionHolofoil"...
    public var marketUSDByVariant: [String: Double]
    public var cardmarketTrendEUR: Double?
    /// Data da última atualização informada pela fonte ("2026/10/15").
    public var updatedAt: String?
    public var tcgplayerURL: URL?
    public var cardmarketURL: URL?

    public init(marketUSDByVariant: [String: Double] = [:], cardmarketTrendEUR: Double? = nil,
                updatedAt: String? = nil, tcgplayerURL: URL? = nil, cardmarketURL: URL? = nil) {
        self.marketUSDByVariant = marketUSDByVariant
        self.cardmarketTrendEUR = cardmarketTrendEUR
        self.updatedAt = updatedAt
        self.tcgplayerURL = tcgplayerURL
        self.cardmarketURL = cardmarketURL
    }

    /// O preço principal: a variante mais comum que tiver valor.
    public var headlineUSD: Double? {
        for key in ["holofoil", "normal", "reverseHolofoil", "1stEditionHolofoil", "1stEditionNormal", "unlimitedHolofoil"] {
            if let v = marketUSDByVariant[key], v > 0 { return v }
        }
        return marketUSDByVariant.values.filter { $0 > 0 }.min()
    }
}

public struct Card: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var setID: String
    public var number: String
    public var name: String
    public var type: EnergyType
    public var rarity: Rarity
    public var imageSmall: URL?
    public var imageLarge: URL?
    public var prices: PriceSnapshot?
    /// `false` em cartas que o usuário criou a partir do scan e que não estão no catálogo oficial.
    public var verified: Bool

    public init(id: String, setID: String, number: String, name: String, type: EnergyType, rarity: Rarity,
                imageSmall: URL? = nil, imageLarge: URL? = nil, prices: PriceSnapshot? = nil, verified: Bool = true) {
        self.id = id; self.setID = setID; self.number = number; self.name = name; self.type = type
        self.rarity = rarity; self.imageSmall = imageSmall; self.imageLarge = imageLarge
        self.prices = prices; self.verified = verified
    }

    public var priceUSD: Double? { prices?.headlineUSD }
}

public struct CardSet: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var series: String
    /// Sigla impressa (ex.: "MEW"); pode faltar em coleções antigas.
    public var code: String
    /// Número que aparece depois da barra na carta (ex.: 165 em 006/165).
    public var printedTotal: Int?
    /// Total com as cartas secretas.
    public var total: Int?
    public var releaseYear: Int?
    public var symbolURL: URL?
    public var logoURL: URL?
    public var isCustom: Bool

    public init(id: String, name: String, series: String = "", code: String, printedTotal: Int? = nil, total: Int? = nil,
                releaseYear: Int? = nil, symbolURL: URL? = nil, logoURL: URL? = nil, isCustom: Bool = false) {
        self.id = id; self.name = name; self.series = series; self.code = code
        self.printedTotal = printedTotal; self.total = total; self.releaseYear = releaseYear
        self.symbolURL = symbolURL; self.logoURL = logoURL; self.isCustom = isCustom
    }

    /// Quantidade de cartas para completar o álbum (inclui as secretas quando a API informa).
    public var collectibleCount: Int? { total ?? printedTotal }
}

// MARK: - Cópia que o usuário tem

public enum Condition: String, Codable, CaseIterable, Sendable {
    case nearMint = "NM", lightlyPlayed = "LP", moderatelyPlayed = "MP", heavilyPlayed = "HP", damaged = "DMG"

    public var displayName: String {
        switch self {
        case .nearMint: return "Quase nova"
        case .lightlyPlayed: return "Pouco jogada"
        case .moderatelyPlayed: return "Moderadamente jogada"
        case .heavilyPlayed: return "Muito jogada"
        case .damaged: return "Danificada"
        }
    }

    /// Estimativa sobre o preço NM. Os apps parecidos são criticados por isso, então a tela
    /// deixa claro que é uma estimativa quando não há preço real para o estado.
    public var multiplier: Double {
        switch self {
        case .nearMint: return 1
        case .lightlyPlayed: return 0.85
        case .moderatelyPlayed: return 0.7
        case .heavilyPlayed: return 0.5
        case .damaged: return 0.3
        }
    }
}

public enum Variant: String, Codable, CaseIterable, Sendable {
    case normal, holo, reverseHolo, firstEdition

    public var displayName: String {
        switch self {
        case .normal: return "Normal"
        case .holo: return "Holo"
        case .reverseHolo: return "Reverse Holo"
        case .firstEdition: return "1ª edição"
        }
    }

    /// Chaves da TCGplayer que correspondem a esta variante, em ordem de preferência.
    public var tcgplayerKeys: [String] {
        switch self {
        case .normal: return ["normal", "unlimited"]
        case .holo: return ["holofoil", "unlimitedHolofoil"]
        case .reverseHolo: return ["reverseHolofoil"]
        case .firstEdition: return ["1stEditionHolofoil", "1stEditionNormal", "1stEdition"]
        }
    }

    /// Usado só quando a fonte não tem preço da variante.
    public var fallbackMultiplier: Double {
        switch self {
        case .normal, .holo: return 1
        case .reverseHolo: return 1.3
        case .firstEdition: return 3.5
        }
    }
}

public enum Grade: String, Codable, CaseIterable, Sendable {
    case ungraded, psa9, psa10, cgc95

    public var displayName: String {
        switch self {
        case .ungraded: return "Sem graduação"
        case .psa9: return "PSA 9"
        case .psa10: return "PSA 10"
        case .cgc95: return "CGC 9.5"
        }
    }

    public var multiplier: Double {
        switch self {
        case .ungraded: return 1
        case .psa9: return 1.8
        case .psa10: return 3.6
        case .cgc95: return 2.2
        }
    }
}

public enum CardLanguage: String, Codable, CaseIterable, Sendable {
    case pt = "PT", en = "EN", jp = "JP"
    public var displayName: String {
        switch self {
        case .pt: return "Português"
        case .en: return "Inglês"
        case .jp: return "Japonês"
        }
    }
}

public struct OwnedCard: Codable, Hashable, Sendable {
    public var quantity: Int
    public var condition: Condition
    public var variant: Variant
    public var grade: Grade
    public var language: CardLanguage
    public var addedAt: Date?

    public init(quantity: Int = 1, condition: Condition = .nearMint, variant: Variant = .normal,
                grade: Grade = .ungraded, language: CardLanguage = .pt, addedAt: Date? = nil) {
        self.quantity = quantity; self.condition = condition; self.variant = variant
        self.grade = grade; self.language = language; self.addedAt = addedAt
    }
}

// MARK: - Coleção personalizada (cartas fora do catálogo)

public struct CustomSet: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var code: String
    public var cards: [Card]

    public init(id: String, name: String, code: String, cards: [Card] = []) {
        self.id = id; self.name = name; self.code = code; self.cards = cards
    }

    public var asCardSet: CardSet {
        CardSet(id: id, name: name, code: code, printedTotal: nil, total: nil,
                releaseYear: nil, isCustom: true)
    }
}

// MARK: - Ajustes e perfil

public struct Settings: Codable, Equatable, Sendable {
    public var showBRL: Bool = false
    /// Cotação usada para mostrar R$. No app ela pode ser atualizada; aqui fica o último valor conhecido.
    public var usdToBRL: Double = 5.80
    public var priceAlerts: Bool = true
    public var defaultCondition: Condition = .nearMint
    public var defaultLanguage: CardLanguage = .pt

    public init() {}

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        showBRL = try c.decodeIfPresent(Bool.self, forKey: .showBRL) ?? false
        usdToBRL = try c.decodeIfPresent(Double.self, forKey: .usdToBRL) ?? 5.80
        priceAlerts = try c.decodeIfPresent(Bool.self, forKey: .priceAlerts) ?? true
        defaultCondition = (try? c.decodeIfPresent(Condition.self, forKey: .defaultCondition)) ?? .nearMint
        defaultLanguage = (try? c.decodeIfPresent(CardLanguage.self, forKey: .defaultLanguage)) ?? .pt
    }
}

public struct Profile: Codable, Equatable, Sendable {
    public var trainerName: String = ""
    public var favoriteType: EnergyType = .fire

    public init(trainerName: String = "", favoriteType: EnergyType = .fire) {
        self.trainerName = trainerName; self.favoriteType = favoriteType
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        trainerName = String((try c.decodeIfPresent(String.self, forKey: .trainerName) ?? "").prefix(30))
        favoriteType = (try? c.decodeIfPresent(EnergyType.self, forKey: .favoriteType)) ?? .fire
    }
}
