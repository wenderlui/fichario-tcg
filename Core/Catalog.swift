import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

// MARK: - Formato da API pokemontcg.io (v2)

struct APIList<T: Decodable>: Decodable {
    var data: [T]
    var page: Int?
    var pageSize: Int?
    var count: Int?
    var totalCount: Int?
}

struct APIOne<T: Decodable>: Decodable { var data: T }

struct APIImages: Decodable { var small: URL?; var large: URL?; var symbol: URL?; var logo: URL? }

struct APISet: Decodable {
    var id: String
    var name: String
    var series: String?
    var printedTotal: Int?
    var total: Int?
    var ptcgoCode: String?
    var releaseDate: String?
    var images: APIImages?

    var model: CardSet {
        let year = releaseDate.flatMap { Int($0.prefix(4)) }
        let code = (ptcgoCode?.isEmpty == false) ? ptcgoCode! : id.uppercased()
        return CardSet(id: id, name: name, series: series ?? "", code: code, printedTotal: printedTotal,
                       total: total, releaseYear: year, symbolURL: images?.symbol, logoURL: images?.logo)
    }
}

struct APIPriceRange: Decodable { var low: Double?; var mid: Double?; var high: Double?; var market: Double? }
struct APITCGPlayer: Decodable { var url: URL?; var updatedAt: String?; var prices: [String: APIPriceRange]? }
struct APICardmarket: Decodable {
    var url: URL?
    var updatedAt: String?
    var prices: CMPrices?
    struct CMPrices: Decodable { var trendPrice: Double?; var averageSellPrice: Double? }
}

struct APICard: Decodable {
    var id: String
    var name: String
    var number: String
    var rarity: String?
    var types: [String]?
    var supertype: String?
    var set: APISet
    var images: APIImages?
    var tcgplayer: APITCGPlayer?
    var cardmarket: APICardmarket?

    var model: Card {
        var market: [String: Double] = [:]
        for (k, v) in tcgplayer?.prices ?? [:] {
            if let p = v.market ?? v.mid, p > 0 { market[k] = p }
        }
        let trend = cardmarket?.prices?.trendPrice ?? cardmarket?.prices?.averageSellPrice
        let prices: PriceSnapshot? = (market.isEmpty && trend == nil) ? nil :
            PriceSnapshot(marketUSDByVariant: market, cardmarketTrendEUR: trend,
                          updatedAt: tcgplayer?.updatedAt ?? cardmarket?.updatedAt,
                          tcgplayerURL: tcgplayer?.url, cardmarketURL: cardmarket?.url)
        let type: EnergyType = (supertype?.lowercased() == "pokémon" || supertype?.lowercased() == "pokemon")
            ? EnergyType(apiType: types?.first) : .colorless
        return Card(id: id, setID: set.id, number: number, name: name, type: type,
                    rarity: Rarity(apiRarity: rarity), imageSmall: images?.small, imageLarge: images?.large,
                    prices: prices, verified: true)
    }
}

public enum Catalog {
    /// Decodifica a resposta de `/v2/cards/{id}` (usado nos testes e no cache).
    public static func decodeCard(_ data: Data) throws -> (Card, CardSet) {
        let one = try JSONDecoder().decode(APIOne<APICard>.self, from: data)
        return (one.data.model, one.data.set.model)
    }

    /// Apelidos que o usuário costuma usar para coleções conhecidas.
    public static let setAliases: [(pattern: String, setID: String)] = [
        ("151", "sv3pt5"), ("colecao basica", "base1"), ("base set", "base1"),
        ("evolucoes prismaticas", "sv8pt5"), ("prismatic", "sv8pt5"), ("prismaticas", "sv8pt5"),
    ]

    public static func setID(forAlias text: String) -> String? {
        let t = StringTools.fold(text)
        return setAliases.first { t.contains($0.pattern) }?.setID
    }
}

// MARK: - Cliente do catálogo

public enum CatalogError: Error, Equatable {
    case http(Int)
    case decoding(String)
}

/// Acesso à API pokemontcg.io. A chave da API é opcional (sem chave o limite é menor).
public struct CatalogClient: Sendable {
    public var baseURL: URL
    public var apiKey: String?
    public var http: HTTPClient

    public init(baseURL: URL = URL(string: "https://api.pokemontcg.io/v2/")!, apiKey: String? = nil,
                http: HTTPClient = RetryingHTTPClient(base: URLSessionHTTPClient())) {
        self.baseURL = baseURL; self.apiKey = apiKey; self.http = http
    }

    func request(_ path: String, _ query: [String: String] = [:]) -> URLRequest {
        var comps = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty {
            comps.queryItems = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        }
        var req = URLRequest(url: comps.url!)
        req.timeoutInterval = 30
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let k = apiKey, !k.isEmpty { req.setValue(k, forHTTPHeaderField: "X-Api-Key") }
        return req
    }

    func get<T: Decodable>(_ req: URLRequest, as: T.Type) async throws -> T {
        let (data, resp) = try await http.send(req)
        guard (200..<300).contains(resp.statusCode) else { throw CatalogError.http(resp.statusCode) }
        do { return try JSONDecoder().decode(T.self, from: data) }
        catch { throw CatalogError.decoding(String(describing: error)) }
    }

    /// Escapa aspas para a sintaxe de busca da API (q=name:"...").
    static func quoted(_ s: String) -> String {
        "\"" + s.replacingOccurrences(of: "\\", with: "").replacingOccurrences(of: "\"", with: "") + "\""
    }

    public func card(id: String) async throws -> (Card, CardSet) {
        let r: APIOne<APICard> = try await get(request("cards/\(id)"), as: APIOne<APICard>.self)
        return (r.data.model, r.data.set.model)
    }

    /// Busca por nome (aceita parte do nome). Mais recentes primeiro.
    public func searchCards(name: String, setID: String? = nil, pageSize: Int = 30) async throws -> [(Card, CardSet)] {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        var q = "name:" + CatalogClient.quoted(clean + "*")
        if let s = setID { q += " set.id:\(s)" }
        let r: APIList<APICard> = try await get(request("cards", ["q": q, "orderBy": "-set.releaseDate", "pageSize": String(pageSize)]), as: APIList<APICard>.self)
        return r.data.map { ($0.model, $0.set.model) }
    }

    /// Procura a carta exata lida pelo scan: nome + número, e o total depois da barra quando houver.
    public func findCard(name: String, number: String, printedTotal: Int?) async throws -> (Card, CardSet)? {
        let num = String(Int(number.prefix { $0.isNumber }).map(String.init) ?? number)
        let q = "name:" + CatalogClient.quoted(name) + " number:" + StringTools.sanitizeCode(num, maxLength: 12)
        let r: APIList<APICard> = try await get(request("cards", ["q": q, "pageSize": "50"]), as: APIList<APICard>.self)
        let all = r.data.map { ($0.model, $0.set.model) }
        if let t = printedTotal, let exact = all.first(where: { $0.1.printedTotal == t }) { return exact }
        return all.first
    }

    public func sets() async throws -> [CardSet] {
        let r: APIList<APISet> = try await get(request("sets", ["orderBy": "-releaseDate", "pageSize": "250"]), as: APIList<APISet>.self)
        return r.data.map(\.model)
    }

    /// Todas as cartas de uma coleção, em ordem de número.
    public func cards(inSet setID: String) async throws -> [Card] {
        var page = 1, out: [Card] = []
        while page <= 10 {
            let r: APIList<APICard> = try await get(request("cards", ["q": "set.id:\(setID)", "pageSize": "250", "page": String(page)]), as: APIList<APICard>.self)
            out += r.data.map(\.model)
            if r.data.count < 250 || (r.totalCount.map { out.count >= $0 } ?? true) { break }
            page += 1
        }
        return out.sorted { StringTools.numberLess($0.number, $1.number) }
    }
}
