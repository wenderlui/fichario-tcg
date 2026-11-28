import Foundation

/// Calcula o valor de uma cópia. Sempre diz se o número é real (da variante) ou estimado.
public struct Valuation: Equatable, Sendable {
    public var unitUSD: Double
    /// `true` quando algum ajuste (estado, variante sem preço próprio, graduação) foi estimado.
    public var isEstimate: Bool
}

public enum Pricing {
    /// Valor de uma cópia, ou `nil` quando a carta não tem preço (ex.: coleção personalizada).
    public static func value(of card: Card, owned: OwnedCard) -> Valuation? {
        guard let prices = card.prices else { return nil }
        var estimate = false
        var base: Double?
        for key in owned.variant.tcgplayerKeys {
            if let v = prices.marketUSDByVariant[key], v > 0 { base = v; break }
        }
        if base == nil, let headline = prices.headlineUSD {
            base = headline * owned.variant.fallbackMultiplier
            if owned.variant.fallbackMultiplier != 1 { estimate = true }
        }
        guard let b = base else { return nil }
        if owned.condition != .nearMint { estimate = true }
        if owned.grade != .ungraded { estimate = true }
        let unit = b * owned.condition.multiplier * owned.grade.multiplier
        return Valuation(unitUSD: unit, isEstimate: estimate)
    }

    /// Valor total de uma linha (cópia × quantidade). 0 quando não há preço.
    public static func lineValue(of card: Card, owned: OwnedCard) -> Double {
        (value(of: card, owned: owned)?.unitUSD ?? 0) * Double(max(0, owned.quantity))
    }

    /// Faixas de preço por estado, para a tela de preços.
    public static func conditionTable(for card: Card) -> [(label: String, usd: Double)] {
        guard let base = card.priceUSD else { return [] }
        return [
            ("NM · quase nova", base),
            ("LP · pouco jogada", base * Condition.lightlyPlayed.multiplier),
            ("MP · moderadamente jogada", base * Condition.moderatelyPlayed.multiplier),
            ("PSA 9", base * Grade.psa9.multiplier),
            ("PSA 10", base * Grade.psa10.multiplier),
        ]
    }
}

/// Links de busca nas lojas. Não inventamos preços de loja: o app mostra o preço da
/// fonte que a API informa e leva o usuário para a busca na loja.
public struct StoreLink: Equatable, Sendable {
    public var name: String
    public var detail: String
    public var url: URL
    public var isBrazil: Bool
}

public enum StoreLinks {
    public static func links(for card: Card, setName: String?, includeBrazil: Bool) -> [StoreLink] {
        let q = [card.name, setName ?? "", card.number].filter { !$0.isEmpty }.joined(separator: " ")
        func url(_ base: String, _ query: String) -> URL {
            var comps = URLComponents(string: base)!
            var items = comps.queryItems ?? []
            items.append(URLQueryItem(name: query, value: q))
            comps.queryItems = items
            return comps.url!
        }
        var out: [StoreLink] = []
        out.append(StoreLink(name: "TCGplayer", detail: "Preço de mercado nos EUA",
                             url: card.prices?.tcgplayerURL ?? url("https://www.tcgplayer.com/search/pokemon/product", "q"), isBrazil: false))
        out.append(StoreLink(name: "eBay", detail: "Vendas concluídas",
                             url: url("https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1", "_nkw"), isBrazil: false))
        out.append(StoreLink(name: "PriceCharting", detail: "Histórico e cartas graduadas",
                             url: url("https://www.pricecharting.com/search-products?type=prices", "q"), isBrazil: false))
        out.append(StoreLink(name: "Cardmarket", detail: "Mercado europeu",
                             url: card.prices?.cardmarketURL ?? url("https://www.cardmarket.com/en/Pokemon/Products/Search", "searchString"), isBrazil: false))
        if includeBrazil {
            out.append(StoreLink(name: "Liga Pokémon", detail: "Lojas do Brasil",
                                 url: url("https://www.ligapokemon.com.br/?view=cards/search", "card"), isBrazil: true))
            var ml = URLComponents(string: "https://lista.mercadolivre.com.br/")!
            ml.path = "/" + q.replacingOccurrences(of: " ", with: "-")
            out.append(StoreLink(name: "Mercado Livre", detail: "Anúncios no Brasil", url: ml.url ?? url("https://lista.mercadolivre.com.br/", "q"), isBrazil: true))
        }
        return out
    }
}
