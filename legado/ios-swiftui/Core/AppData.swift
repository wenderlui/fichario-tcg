import Foundation

/// Tudo o que é do usuário e é salvo no aparelho e na conta (Firestore).
/// O decodificador aceita campos faltando, para versões novas abrirem dados antigos.
public struct AppData: Codable, Equatable, Sendable {
    public static let currentVersion = 1

    public var version: Int = AppData.currentVersion
    /// Coleções que aparecem em "Minhas coleções", na ordem do usuário.
    public var followedSets: [String] = []
    public var owned: [String: OwnedCard] = [:]
    public var wishlist: [String] = []
    public var settings = Settings()
    public var profile = Profile()
    public var layout = Layout()
    public var smartAlbums: [SmartAlbum] = []
    public var goal: Goal?
    public var favoriteCardID: String?
    public var customSets: [CustomSet] = []
    /// Últimas cartas adicionadas, mais recente primeiro.
    public var recent: [String] = []
    /// Pedidos que a IA não conseguiu atender ("quero um modo de batalha").
    public var featureRequests: [String] = []
    public var layoutHistory: [LayoutVersion] = []
    /// Cópia das cartas e coleções que o usuário tem ou deseja, para abrir o app sem internet.
    public var knownCards: [String: Card] = [:]
    public var knownSets: [String: CardSet] = [:]

    public init() {}

    enum CodingKeys: String, CodingKey {
        case version, followedSets, owned, wishlist, settings, profile, layout, smartAlbums, goal, favoriteCardID
        case customSets, recent, featureRequests, layoutHistory, knownCards, knownSets
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func get<T: Decodable>(_ t: T.Type, _ k: CodingKeys) -> T? { (try? c.decodeIfPresent(t, forKey: k)) ?? nil }
        version = get(Int.self, .version) ?? AppData.currentVersion
        followedSets = get([String].self, .followedSets) ?? []
        owned = (get([String: OwnedCard].self, .owned) ?? [:]).filter { $0.value.quantity > 0 }
        wishlist = get([String].self, .wishlist) ?? []
        settings = get(Settings.self, .settings) ?? Settings()
        profile = get(Profile.self, .profile) ?? Profile()
        layout = get(Layout.self, .layout) ?? Layout()
        smartAlbums = Array((get([SmartAlbum].self, .smartAlbums) ?? []).prefix(20))
        goal = get(Goal.self, .goal)
        favoriteCardID = get(String.self, .favoriteCardID)
        customSets = Array((get([CustomSet].self, .customSets) ?? []).prefix(30))
        recent = Array((get([String].self, .recent) ?? []).prefix(12))
        featureRequests = Array((get([String].self, .featureRequests) ?? []).suffix(20))
        layoutHistory = Array((get([LayoutVersion].self, .layoutHistory) ?? []).suffix(10))
        knownCards = get([String: Card].self, .knownCards) ?? [:]
        knownSets = get([String: CardSet].self, .knownSets) ?? [:]
    }

    public static func decode(_ data: Data) throws -> AppData {
        // Datas no formato padrão (número), que preserva frações de segundo.
        let d = JSONDecoder()
        return try d.decode(AppData.self, from: data)
    }

    public func encoded() throws -> Data {
        let e = JSONEncoder(); e.outputFormatting = [.sortedKeys]
        return try e.encode(self)
    }
}
