import Foundation

/// Operações da coleção. Todas são funções puras sobre `AppData`, fáceis de testar
/// e de desfazer (basta guardar o valor anterior).
public extension AppData {

    // MARK: Consultas

    func card(_ id: String) -> Card? {
        if let c = knownCards[id] { return c }
        for s in customSets { if let c = s.cards.first(where: { $0.id == id }) { return c } }
        return nil
    }

    func cardSet(_ id: String) -> CardSet? {
        if let s = knownSets[id] { return s }
        return customSets.first { $0.id == id }?.asCardSet
    }

    var followedCardSets: [CardSet] { followedSets.compactMap(cardSet) }

    struct Totals: Equatable, Sendable {
        public var valueUSD: Double
        public var copies: Int
        public var unique: Int
        public var hasEstimates: Bool
    }

    var totals: Totals {
        var v = 0.0, n = 0, u = 0, est = false
        for (id, o) in owned {
            n += o.quantity; u += 1
            if let c = card(id), let val = Pricing.value(of: c, owned: o) {
                v += val.unitUSD * Double(o.quantity); if val.isEstimate { est = true }
            }
        }
        return Totals(valueUSD: v, copies: n, unique: u, hasEstimates: est)
    }

    func ownedCount(inSet setID: String) -> Int {
        owned.keys.filter { card($0)?.setID == setID }.count
    }

    func setValueUSD(_ setID: String) -> Double {
        owned.reduce(0) { acc, kv in
            guard let c = card(kv.key), c.setID == setID else { return acc }
            return acc + Pricing.lineValue(of: c, owned: kv.value)
        }
    }

    /// Cópias que passam de 1, ordenadas pelo valor.
    var duplicates: [(card: Card, extra: Int)] {
        owned.compactMap { id, o -> (Card, Int)? in
            guard o.quantity > 1, let c = card(id) else { return nil }
            return (c, o.quantity - 1)
        }.sorted { ($0.0.priceUSD ?? 0) > ($1.0.priceUSD ?? 0) }
    }

    var wishlistCards: [Card] { wishlist.compactMap(card) }

    // MARK: Cartas

    /// Adiciona uma cópia (ou soma +1). Guarda a carta e a coleção para uso offline.
    mutating func add(_ card: Card, set: CardSet?, copy: OwnedCard? = nil, now: Date = Date()) {
        knownCards[card.id] = card
        if let set, !set.isCustom { knownSets[set.id] = set }
        if var o = owned[card.id] {
            o.quantity += max(1, copy?.quantity ?? 1)
            owned[card.id] = o
        } else {
            var o = copy ?? OwnedCard(condition: settings.defaultCondition,
                                      variant: card.rarity.isFoil ? .holo : .normal,
                                      language: settings.defaultLanguage)
            o.quantity = max(1, o.quantity); o.addedAt = o.addedAt ?? now
            owned[card.id] = o
        }
        follow(card.setID)
        wishlist.removeAll { $0 == card.id }
        recent = Array(([card.id] + recent.filter { $0 != card.id }).prefix(12))
    }

    /// Troca os dados de uma cópia. Quantidade 0 remove.
    mutating func update(_ cardID: String, to copy: OwnedCard) {
        if copy.quantity <= 0 { remove(cardID); return }
        var c = copy; c.quantity = min(999, c.quantity)
        c.addedAt = owned[cardID]?.addedAt ?? c.addedAt
        owned[cardID] = c
    }

    mutating func remove(_ cardID: String) {
        owned[cardID] = nil
        recent.removeAll { $0 == cardID }
        if favoriteCardID == cardID { favoriteCardID = nil }
        forgetIfUnused(cardID)
    }

    /// Tira uma repetida (nunca a última cópia).
    mutating func removeOneDuplicate(_ cardID: String) {
        guard var o = owned[cardID], o.quantity > 1 else { return }
        o.quantity -= 1; owned[cardID] = o
    }

    mutating func toggleWish(_ card: Card, set: CardSet?) {
        if let i = wishlist.firstIndex(of: card.id) {
            wishlist.remove(at: i); forgetIfUnused(card.id)
        } else {
            knownCards[card.id] = card
            if let set, !set.isCustom { knownSets[set.id] = set }
            wishlist.append(card.id)
        }
    }

    /// Não guarda carta que não está na coleção, nos desejos nem em destaque.
    private mutating func forgetIfUnused(_ id: String) {
        if owned[id] == nil, !wishlist.contains(id), favoriteCardID != id { knownCards[id] = nil }
    }

    // MARK: Coleções

    mutating func follow(_ setID: String) {
        if !followedSets.contains(setID) { followedSets.append(setID) }
    }

    mutating func follow(_ set: CardSet) {
        if !set.isCustom { knownSets[set.id] = set }
        follow(set.id)
    }

    /// Tira todas as cartas da coleção, mas mantém a coleção na lista.
    mutating func clear(set setID: String) {
        for id in owned.keys where card(id)?.setID == setID { remove(id) }
    }

    /// Remove a coleção do fichário, junto com as cartas e desejos dela.
    mutating func unfollow(set setID: String) {
        clear(set: setID)
        for id in wishlist where card(id)?.setID == setID { wishlist.removeAll { $0 == id }; forgetIfUnused(id) }
        followedSets.removeAll { $0 == setID }
        if goal?.setID == setID { goal = nil }
    }

    // MARK: Coleção personalizada (carta fora do catálogo)

    /// Cria (ou reaproveita, pelo nome) uma coleção personalizada e adiciona a carta.
    /// Retorna o id da carta criada.
    @discardableResult
    mutating func addCustomCard(setName: String, setCode: String?, name: String, number: String,
                                type: EnergyType, rarity: Rarity = .promo, idSeed: String = UUID().uuidString) -> String {
        let cleanSetName = String(setName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
        let setLabel = cleanSetName.isEmpty ? "Minhas cartas extras" : cleanSetName
        let idx: Int
        if let i = customSets.firstIndex(where: { StringTools.fold($0.name) == StringTools.fold(setLabel) }) {
            idx = i
        } else {
            let seed = StringTools.sanitizeCode(idSeed.lowercased(), maxLength: 12)
            let code = StringTools.sanitizeCode((setCode?.isEmpty == false ? setCode! : setLabel).uppercased(), maxLength: 5)
            customSets.append(CustomSet(id: "c" + (seed.isEmpty ? "x" : seed), name: setLabel, code: code.isEmpty ? "EXT" : code))
            idx = customSets.count - 1
        }
        var n = StringTools.sanitizeCode(String(number.split(separator: "/").first ?? ""), maxLength: 12)
        if n.isEmpty { n = String(customSets[idx].cards.count + 1) }
        while customSets[idx].cards.contains(where: { $0.number == n }) { n += "b" }
        let cardName = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(30))
        let card = Card(id: customSets[idx].id + "-" + n, setID: customSets[idx].id, number: n,
                        name: cardName.isEmpty ? "Carta" : cardName, type: type, rarity: rarity, verified: false)
        customSets[idx].cards.append(card)
        add(card, set: customSets[idx].asCardSet)
        return card.id
    }

    // MARK: Exportar

    /// Planilha CSV com todas as cartas.
    func csv() -> String {
        var rows = [["colecao", "numero", "carta", "raridade", "quantidade", "estado", "variante", "graduacao", "idioma", "valor_usd"]]
        let lines = owned.compactMap { id, o -> (Card, OwnedCard)? in card(id).map { ($0, o) } }
            .sorted { ($0.0.setID, $0.0.number) < ($1.0.setID, $1.0.number) }
        for (c, o) in lines {
            let value = Pricing.value(of: c, owned: o).map { String(format: "%.2f", $0.unitUSD * Double(o.quantity)) } ?? ""
            rows.append([cardSet(c.setID)?.name ?? c.setID, c.number, c.name, c.rarity.displayName, String(o.quantity),
                         o.condition.rawValue, o.variant.displayName, o.grade.displayName, o.language.rawValue, value])
        }
        return rows.map { $0.map(AppData.csvField).joined(separator: ",") }.joined(separator: "\n")
    }

    static func csvField(_ s: String) -> String {
        // Evita que planilhas executem fórmulas vindas de nomes de carta.
        var v = s
        if let f = v.first, "=+-@".contains(f) { v = "'" + v }
        if v.contains(",") || v.contains("\"") || v.contains("\n") { return "\"" + v.replacingOccurrences(of: "\"", with: "\"\"") + "\"" }
        return v
    }

    /// Texto para mandar a um amigo (WhatsApp etc.).
    func shareListText() -> String {
        func line(_ c: Card) -> String { "• \(c.name) \(c.rarity.symbol) (\(cardSet(c.setID)?.code ?? c.setID) \(c.number))" }
        let want = wishlistCards.map(line).joined(separator: "\n")
        let dups = duplicates.map { "\(line($0.card)) ×\($0.extra)" }.joined(separator: "\n")
        return "Minha lista do Fichário TCG\n\nQuero:\n\(want.isEmpty ? "—" : want)\n\nTenho para trocar:\n\(dups.isEmpty ? "—" : dups)"
    }
}

/// Guarda versões anteriores para o botão Desfazer.
public struct UndoBuffer: Sendable {
    public private(set) var stack: [AppData] = []
    public let limit: Int
    public init(limit: Int = 20) { self.limit = limit }
    public mutating func push(_ data: AppData) { stack.append(data); if stack.count > limit { stack.removeFirst() } }
    public mutating func pop() -> AppData? { stack.popLast() }
    public var canUndo: Bool { !stack.isEmpty }
}
