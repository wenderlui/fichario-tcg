import Foundation

/// Mudança que a IA pode propor. O app só aplica depois que o usuário confirma.
public enum PersonalizationAction: Equatable, Sendable {
    case setHome([HomeBlock])
    case setTheme(EnergyType)
    case setGrid(Int)
    case setBRL(Bool)
    case createSmartAlbum(SmartAlbum)
    case deleteSmartAlbum(String)
    case setGoal(Goal)
    case setFavorite(String)
    case setName(String)
    case reset
    case featureRequest(String)

    public var isFeatureRequest: Bool { if case .featureRequest = self { return true }; return false }
}

/// Formato JSON das ações (o mesmo que o Claude devolve).
public struct RawAction: Codable, Equatable, Sendable {
    public var op: String
    public var blocks: [String]?
    public var type: String?
    public var cols: Int?
    public var on: Bool?
    public var name: String?
    public var filter: RawFilter?
    public var set: String?
    public var deadline: String?
    public var card: String?
    public var text: String?

    public init(op: String, blocks: [String]? = nil, type: String? = nil, cols: Int? = nil, on: Bool? = nil,
                name: String? = nil, filter: RawFilter? = nil, set: String? = nil, deadline: String? = nil,
                card: String? = nil, text: String? = nil) {
        self.op = op; self.blocks = blocks; self.type = type; self.cols = cols; self.on = on; self.name = name
        self.filter = filter; self.set = set; self.deadline = deadline; self.card = card; self.text = text
    }
}

public struct RawFilter: Codable, Equatable, Sendable {
    public var name: String?
    public var type: String?
    public var rarity: [String]?
    public var minPrice: Double?
    public var maxPrice: Double?
    public var set: String?
    public var owned: String?
    public var lang: String?

    public init(name: String? = nil, type: String? = nil, rarity: [String]? = nil, minPrice: Double? = nil,
                maxPrice: Double? = nil, set: String? = nil, owned: String? = nil, lang: String? = nil) {
        self.name = name; self.type = type; self.rarity = rarity; self.minPrice = minPrice
        self.maxPrice = maxPrice; self.set = set; self.owned = owned; self.lang = lang
    }
}

public enum Personalization {
    public static let maxActions = 8

    /// Confere cada ação: só passa o que existe no app e tem valores válidos.
    /// `cardExists` diz se um id de carta é conhecido (coleção, desejos ou catálogo carregado).
    /// `setExists` diz se um id de coleção é conhecido e não é personalizado.
    public static func validate(_ raw: [RawAction], data: AppData,
                                cardExists: (String) -> Bool, setExists: (String) -> Bool) -> [PersonalizationAction] {
        var out: [PersonalizationAction] = []
        for a in raw.prefix(maxActions) {
            switch a.op {
            case "set_home":
                if let b = a.blocks { out.append(.setHome(Layout.unique(b.compactMap(HomeBlock.init(rawValue:))))) }
            case "set_theme":
                if let t = a.type.flatMap(EnergyType.init(rawValue:)) { out.append(.setTheme(t)) }
            case "set_grid":
                if let c = a.cols, c == 3 || c == 4 { out.append(.setGrid(c)) }
            case "set_br":
                if let on = a.on { out.append(.setBRL(on)) }
            case "create_smart_album":
                if let n = a.name?.trimmingCharacters(in: .whitespacesAndNewlines), !n.isEmpty {
                    out.append(.createSmartAlbum(SmartAlbum(name: n, filter: filter(from: a.filter, setExists: setExists))))
                }
            case "delete_smart_album":
                if let n = a.name, let hit = data.smartAlbums.first(where: { StringTools.fold($0.name) == StringTools.fold(n) }) {
                    out.append(.deleteSmartAlbum(hit.name))
                }
            case "set_goal":
                if let s = a.set, setExists(s) { out.append(.setGoal(Goal(setID: s, deadline: a.deadline ?? ""))) }
            case "set_favorite":
                if let c = a.card, cardExists(c) { out.append(.setFavorite(c)) }
            case "set_name":
                if let n = a.name?.trimmingCharacters(in: .whitespacesAndNewlines), !n.isEmpty { out.append(.setName(String(n.prefix(30)))) }
            case "reset":
                out.append(.reset)
            case "feature_request":
                if let t = a.text?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty { out.append(.featureRequest(String(t.prefix(200)))) }
            default:
                continue
            }
        }
        return out
    }

    static func filter(from raw: RawFilter?, setExists: (String) -> Bool) -> SmartFilter {
        guard let r = raw else { return SmartFilter() }
        var f = SmartFilter()
        if let n = r.name?.trimmingCharacters(in: .whitespacesAndNewlines), !n.isEmpty { f.nameContains = String(n.prefix(30)) }
        f.type = r.type.flatMap(EnergyType.init(rawValue:))
        let rar = (r.rarity ?? []).compactMap(Rarity.init(rawValue:))
        if !rar.isEmpty { var seen = Set<Rarity>(); f.rarities = rar.filter { seen.insert($0).inserted } }
        if let mn = r.minPrice, mn >= 0 { f.minPriceUSD = mn }
        if let mx = r.maxPrice, mx > 0 { f.maxPriceUSD = mx }
        if let s = r.set, setExists(s) { f.setID = s }
        f.ownership = r.owned.flatMap(SmartFilter.Ownership.init(rawValue:))
        f.language = r.lang.flatMap(CardLanguage.init(rawValue:))
        return f
    }

    /// Frase curta para a lista "O que vai mudar".
    public static func describe(_ a: PersonalizationAction, data: AppData, cardName: (String) -> String?, setName: (String) -> String?) -> String {
        switch a {
        case .setHome(let b): return "Tela de início: " + (b.isEmpty ? "vazia" : b.map(\.displayName).joined(separator: " → "))
        case .setTheme(let t): return "Cor do app: \(t.displayName)"
        case .setGrid(let c): return "Fichário com \(c) cartas por linha"
        case .setBRL(let on): return on ? "Mostrar preços em R$ e lojas do Brasil" : "Esconder os preços do Brasil"
        case .createSmartAlbum(let s): return "Novo álbum inteligente “\(s.name)”: \(s.filter.describe(setName: setName))"
        case .deleteSmartAlbum(let n): return "Apagar o álbum “\(n)”"
        case .setGoal(let g): return "Meta: completar \(setName(g.setID) ?? g.setID)" + (g.deadline.isEmpty ? "" : " até \(g.deadline)")
        case .setFavorite(let id): return "Carta em destaque: \(cardName(id) ?? id)"
        case .setName(let n): return "Nome de treinador(a): \(n)"
        case .reset: return "Voltar tela de início, cor e fichário ao padrão"
        case .featureRequest(let t): return "Sugestão anotada: “\(t)”"
        }
    }

    /// Aplica as ações. Guarda a versão anterior no histórico (menos quando só há sugestões).
    public static func apply(_ actions: [PersonalizationAction], to data: inout AppData,
                             favoriteCard: (String) -> Card? = { _ in nil }, now: Date = Date()) {
        guard !actions.isEmpty else { return }
        let onlyRequests = actions.allSatisfy(\.isFeatureRequest)
        if !onlyRequests {
            data.layoutHistory.append(LayoutVersion(savedAt: now, layout: data.layout, smartAlbums: data.smartAlbums,
                                                    goal: data.goal, favoriteCardID: data.favoriteCardID, showBRL: data.settings.showBRL))
            data.layoutHistory = Array(data.layoutHistory.suffix(10))
        }
        var ensure: [HomeBlock] = []
        for a in actions {
            switch a {
            case .setHome(let b): data.layout.home = b
            case .setTheme(let t): data.layout.theme = t
            case .setGrid(let c): data.layout.gridColumns = c
            case .setBRL(let on): data.settings.showBRL = on
            case .createSmartAlbum(let s):
                data.smartAlbums.removeAll { StringTools.fold($0.name) == StringTools.fold(s.name) }
                data.smartAlbums.append(s); ensure.append(.collections)
            case .deleteSmartAlbum(let n): data.smartAlbums.removeAll { StringTools.fold($0.name) == StringTools.fold(n) }
            case .setGoal(let g): data.goal = g; ensure.append(.goal)
            case .setFavorite(let id):
                data.favoriteCardID = id
                if data.knownCards[id] == nil, let c = favoriteCard(id) { data.knownCards[id] = c }
                ensure.append(.favorite)
            case .setName(let n): data.profile.trainerName = n
            case .reset: data.layout = Layout()
            case .featureRequest(let t): data.featureRequests = Array((data.featureRequests + [t]).suffix(20))
            }
        }
        // Blocos novos entram logo depois do valor, na ordem em que foram pedidos.
        var pos = data.layout.home.first == .value ? 1 : 0
        for b in ensure where !data.layout.home.contains(b) {
            data.layout.home.insert(b, at: pos); pos += 1
        }
    }

    /// Volta para uma versão do histórico.
    public static func restore(_ v: LayoutVersion, into data: inout AppData) {
        data.layout = v.layout
        data.smartAlbums = v.smartAlbums
        data.goal = v.goal
        data.favoriteCardID = v.favoriteCardID
        data.settings.showBRL = v.showBRL
    }
}
