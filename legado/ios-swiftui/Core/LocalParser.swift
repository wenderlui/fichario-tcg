import Foundation

/// Interpreta pedidos simples sem IA. Usado quando o Claude não está configurado ou falha,
/// para a personalização nunca parar de funcionar.
public struct LocalParser {
    public struct Reply: Equatable, Sendable {
        public var text: String
        public var actions: [RawAction]
    }

    /// Cartas conhecidas (coleção, desejos e catálogo já carregado), para achar nomes.
    public var cards: [Card]
    public var data: AppData

    public init(cards: [Card], data: AppData) { self.cards = cards; self.data = data }

    static func re(_ p: String) -> NSRegularExpression { try! NSRegularExpression(pattern: p, options: []) }

    static let typeWords: [(EnergyType, NSRegularExpression)] = [
        (.water, re("\\b(agua|azul)\\b")), (.fire, re("\\b(fogo|vermelh[oa])\\b")),
        (.grass, re("\\b(planta|grama|verde)\\b")), (.lightning, re("\\b(eletric[oa]|amarel[oa]|raio)\\b")),
        (.psychic, re("\\b(psiquic[oa]|rox[oa]|lilas)\\b")), (.dark, re("\\b(sombri[oa]|escur[oa]|noturn[oa]|pret[oa])\\b")),
        (.fighting, re("\\b(lutador|marrom|luta)\\b")), (.metal, re("\\b(metal|prata|metalic[oa])\\b")),
        (.dragon, re("\\b(dragao)\\b")), (.fairy, re("\\b(fada|rosa)\\b")), (.colorless, re("\\b(incolor|cinza|neutr[oa])\\b")),
    ]

    static let blockWords: [(HomeBlock, NSRegularExpression)] = [
        (.value, re("\\bvalor\\b")), (.alerts, re("\\balertas?\\b")), (.collections, re("\\bcolec(ao|oes)\\b")),
        (.wish, re("\\b(desejos?|wishlist)\\b")), (.recent, re("\\b(recentes?|ultimas)\\b")),
        (.goal, re("\\bmetas?\\b")), (.favorite, re("\\b(destaque|favorit[ao])\\b")),
    ]

    public func parse(_ text: String) -> Reply {
        let t = StringTools.fold(text)
        func has(_ p: String) -> Bool { LocalParser.re(p).firstMatch(in: t, range: NSRange(t.startIndex..., in: t)) != nil }
        func match(_ r: NSRegularExpression) -> Bool { r.firstMatch(in: t, range: NSRange(t.startIndex..., in: t)) != nil }
        func groups(_ p: String) -> [String?]? {
            guard let m = LocalParser.re(p).firstMatch(in: t, range: NSRange(t.startIndex..., in: t)) else { return nil }
            return (0..<m.numberOfRanges).map { i in Range(m.range(at: i), in: t).map { String(t[$0]) } }
        }

        if has("\\b(padrao|resetar|reset|original)\\b") {
            return Reply(text: "Vou voltar a tela de início, a cor e o fichário ao padrão.", actions: [RawAction(op: "reset")])
        }
        let typeFound = LocalParser.typeWords.first { match($0.1) }?.0

        // Álbum inteligente
        if has("\\balbum\\b") {
            var f = RawFilter()
            let names = Array(Set(cards.map { baseName($0.name) })).sorted { $0.count > $1.count }
            let nameHit = names.first { !$0.isEmpty && t.contains(StringTools.fold($0)) }
            if let n = nameHit { f.name = n } else if let ty = typeFound { f.type = ty.rawValue }
            var rar: [String] = []
            if has("\\bholo") { rar.append("H") }
            if has("ilustra") { rar += ["IR", "SIR"] } else if has("\\bsir\\b|especial") { rar.append("SIR") }
            if has("dourad|\\bgold\\b|hiper") { rar.append("HR") }
            if has("\\bpromo") { rar.append("P") }
            if !rar.isEmpty { f.rarity = rar }
            let rate = data.settings.usdToBRL
            var brlMin: String?
            if let g = groups("(acima de|mais de|maior que|a partir de|valendo mais de)\\s*(us\\$|\\$|r\\$)?\\s*(\\d+)\\s*(reais)?"),
               let n = g[3].flatMap(Double.init) {
                let isBRL = g[2] == "r$" || g[4] != nil
                f.minPrice = isBRL ? (n / rate).rounded() : n
                if isBRL { brlMin = g[3] }
            }
            if let g = groups("(abaixo de|menos de|ate)\\s*(us\\$|\\$|r\\$)?\\s*(\\d+)\\s*(reais)?"), let n = g[3].flatMap(Double.init) {
                f.maxPrice = (g[2] == "r$" || g[4] != nil) ? (n / rate).rounded() : n
            }
            if let s = Catalog.setID(forAlias: t) { f.set = s }
            if has("japon") { f.lang = "JP" }
            if has("\\bfalta") { f.owned = "miss" } else if nameHit == nil, has("\\b(tenho|minhas|meus)\\b") { f.owned = "have" }
            if f != RawFilter() {
                let rarityNames = ["H": "Holos", "IR": "Ilustrações", "SIR": "Ilustrações especiais", "HR": "Douradas", "P": "Promos"]
                var name: String
                if let n = nameHit { name = "Meus \(n)s" }
                else if let ty = f.type.flatMap(EnergyType.init(rawValue:)) { name = "Tipo \(ty.displayName)" }
                else if let mn = f.minPrice { name = brlMin.map { "Acima de R$ \($0)" } ?? "Acima de US$ \(Int(mn))" }
                else if let r = f.rarity?.first { name = rarityNames[r] ?? "Meu álbum" }
                else if f.lang == "JP" { name = "Japonesas" }
                else if f.owned == "miss" { name = "O que falta" }
                else { name = "Meu álbum" }
                if f.owned == "miss", nameHit == nil, let s = f.set { name = "Falta em \(data.cardSet(s)?.name ?? s)" }
                return Reply(text: "Vou criar o álbum “\(name)”. Ele se atualiza sozinho quando você adiciona cartas.",
                             actions: [RawAction(op: "create_smart_album", name: name, filter: f)])
            }
        }

        var acts: [RawAction] = []
        if let ty = typeFound, has("\\b(tema|cor|cores|visual|deix|mud|troc|estilo|app)") { acts.append(RawAction(op: "set_theme", type: ty.rawValue)) }
        if has("4\\s*(x|×|por)\\s*4|quatro (por|cartas)") { acts.append(RawAction(op: "set_grid", cols: 4)) }
        else if has("3\\s*(x|×|por)\\s*3|tres (por|cartas)") { acts.append(RawAction(op: "set_grid", cols: 3)) }
        if has("\\b(reais|real|brasil)\\b|r\\$") {
            acts.append(RawAction(op: "set_br", on: !has("\\b(sem|tir\\w*|escond\\w*|deslig\\w*|remov\\w*)\\b")))
        }
        if has("\\b(meta|completar)\\b"), let s = Catalog.setID(forAlias: t) {
            let dl = groups("\\bate\\s+(o fim d[eo] |o final d[eo] )?([a-z0-9]+( de [0-9]{4})?)")?[2] ?? ""
            acts.append(RawAction(op: "set_goal", set: s, deadline: dl ?? ""))
        }
        if has("\\b(destaque|favorit)") {
            var pick: Card?
            if has("valios|mais cara|\\bcara\\b") {
                pick = data.owned.compactMap { id, o -> (Card, Double)? in
                    guard let c = data.card(id) else { return nil }
                    return (c, Pricing.value(of: c, owned: o)?.unitUSD ?? 0)
                }.max { $0.1 < $1.1 }?.0
            }
            if pick == nil {
                let cands = cards.filter { t.contains(StringTools.fold(baseName($0.name))) }
                func rarityWord(_ c: Card) -> Bool { has("\\b" + StringTools.fold(c.rarity.rawValue) + "\\b") }
                pick = cands.first { rarityWord($0) && data.owned[$0.id] != nil } ?? cands.first(where: rarityWord)
                    ?? cands.first { data.owned[$0.id] != nil } ?? cands.first
            }
            if let c = pick { acts.append(RawAction(op: "set_favorite", card: c.id)) }
        }

        var home = data.layout.home, touched = false
        let hide = has("\\b(escond\\w*|tir\\w*|remov\\w*|ocult\\w*|sem|nao quero)\\b")
        let top = has("\\b(comec\\w*|primeiro|topo|em cima|antes|inicio com)\\b")
        let show = has("\\b(mostr\\w*|adicion\\w*|coloc\\w*|inclu\\w*|bot\\w*|quero ver|volt\\w*)\\b")
        for (b, r) in LocalParser.blockWords where match(r) {
            if b == .goal, acts.contains(where: { $0.op == "set_goal" }) { continue }
            if b == .favorite, acts.contains(where: { $0.op == "set_favorite" }) { continue }
            if b == .collections, has("valor d[ao]s? colec"), !has("\\b(minhas|as) colec") { continue }
            if top { home = [b] + home.filter { $0 != b }; touched = true }
            else if hide && !show { if home.contains(b) { home.removeAll { $0 == b }; touched = true } }
            else if !home.contains(b) { home.append(b); touched = true }
        }
        if touched { acts.append(RawAction(op: "set_home", blocks: home.map(\.rawValue))) }

        if acts.isEmpty {
            return Reply(text: "Isso ainda não dá para fazer no app. Anotei como sugestão para as próximas versões.",
                         actions: [RawAction(op: "feature_request", text: String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200)))])
        }
        return Reply(text: "Preparei estas mudanças. Confira e toque em Aplicar.", actions: acts)
    }

    /// "Charizard ex" -> "Charizard", para "meus Charizards" achar todas as versões.
    func baseName(_ n: String) -> String {
        var s = n
        for suffix in [" ex", " EX", " GX", " V", " VMAX", " VSTAR"] where s.hasSuffix(suffix) { s = String(s.dropLast(suffix.count)) }
        return s
    }
}
