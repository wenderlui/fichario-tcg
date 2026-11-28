import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Configuração do acesso ao Claude.
/// Em desenvolvimento a chave fica no Keychain do iPhone. Em produção, aponte `endpoint`
/// para um servidor seu (ex.: Cloud Function do Firebase) que guarda a chave, e deixe `apiKey` vazio.
public struct ClaudeConfig: Sendable {
    public var apiKey: String
    public var model: String
    public var endpoint: URL
    public var apiVersion: String
    /// Cabeçalhos extras, ex.: o token do Firebase para o seu servidor validar o usuário.
    public var extraHeaders: [String: String]

    public init(apiKey: String, model: String = "claude-opus-5-5",
                endpoint: URL = URL(string: "https://api.anthropic.com/v1/messages")!,
                apiVersion: String = "2026-10-21", extraHeaders: [String: String] = [:]) {
        self.apiKey = apiKey; self.model = model; self.endpoint = endpoint
        self.apiVersion = apiVersion; self.extraHeaders = extraHeaders
    }
}

public enum ClaudeError: Error, Equatable {
    case notConfigured
    case http(Int, String)
    case refused
    case truncated
    case emptyAnswer
    case invalidJSON(String)
}

/// O que o Claude leu na foto da carta.
public struct CardIdentification: Codable, Equatable, Sendable {
    public var isCard: Bool
    public var name: String
    public var number: String
    public var setTotal: String
    public var setName: String
    public var rarity: String
    public var type: String
    public var language: String
    public var confidence: Double

    enum CodingKeys: String, CodingKey {
        case isCard = "is_card", name, number, setTotal = "set_total", setName = "set_name", rarity, type, language, confidence
    }

    public init(isCard: Bool, name: String = "", number: String = "", setTotal: String = "", setName: String = "",
                rarity: String = "", type: String = "", language: String = "", confidence: Double = 0) {
        self.isCard = isCard; self.name = name; self.number = number; self.setTotal = setTotal; self.setName = setName
        self.rarity = rarity; self.type = type; self.language = language; self.confidence = confidence
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        isCard = (try? c.decode(Bool.self, forKey: .isCard)) ?? false
        name = (try? c.decode(String.self, forKey: .name)) ?? ""
        number = (try? c.decode(String.self, forKey: .number)) ?? ""
        setTotal = (try? c.decode(String.self, forKey: .setTotal)) ?? ""
        setName = (try? c.decode(String.self, forKey: .setName)) ?? ""
        rarity = (try? c.decode(String.self, forKey: .rarity)) ?? ""
        type = (try? c.decode(String.self, forKey: .type)) ?? ""
        language = (try? c.decode(String.self, forKey: .language)) ?? ""
        confidence = min(1, max(0, (try? c.decode(Double.self, forKey: .confidence)) ?? 0))
    }

    public var printedTotal: Int? { Int(setTotal.prefix { $0.isNumber }) }
}

public struct PersonalizationReply: Codable, Equatable, Sendable {
    public var reply: String
    public var actions: [RawAction]
}

/// Cliente HTTP da API de Mensagens do Claude (o Swift não tem SDK oficial).
public struct ClaudeClient: Sendable {
    public var config: ClaudeConfig
    public var http: HTTPClient

    public init(config: ClaudeConfig, http: HTTPClient = RetryingHTTPClient(base: URLSessionHTTPClient(), maxAttempts: 2)) {
        self.config = config; self.http = http
    }

    // MARK: Pedido genérico com resposta em JSON

    /// Monta o corpo do pedido. Público para os testes conferirem o formato.
    public func requestBody(content: [[String: Any]], schema: [String: Any], effort: String, maxTokens: Int = 16000) -> [String: Any] {
        [
            "model": config.model,
            "max_tokens": maxTokens,
            "messages": [["role": "user", "content": content]],
            "output_config": ["effort": effort, "format": ["type": "json_schema", "schema": schema]],
            // Se o modelo recusar por segurança, a API tenta de novo num modelo compatível.
            "fallbacks": "default",
        ]
    }

    public func makeRequest(body: [String: Any]) throws -> URLRequest {
        var req = URLRequest(url: config.endpoint)
        req.httpMethod = "POST"
        req.timeoutInterval = 120
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(config.apiVersion, forHTTPHeaderField: "anthropic-version")
        req.setValue("server-side-fallback-2026-07-01", forHTTPHeaderField: "anthropic-beta")
        if !config.apiKey.isEmpty { req.setValue(config.apiKey, forHTTPHeaderField: "x-api-key") }
        for (k, v) in config.extraHeaders { req.setValue(v, forHTTPHeaderField: k) }
        req.httpBody = try JSONSerialization.data(withJSONObject: body, options: [.sortedKeys])
        return req
    }

    /// Lê a resposta: confere recusa e corte, junta os blocos de texto e decodifica o JSON.
    public static func decodeAnswer<T: Decodable>(_ data: Data, as: T.Type) throws -> T {
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw ClaudeError.emptyAnswer }
        let stop = obj["stop_reason"] as? String
        if stop == "refusal" { throw ClaudeError.refused }
        let blocks = obj["content"] as? [[String: Any]] ?? []
        let text = blocks.filter { ($0["type"] as? String) == "text" }.compactMap { $0["text"] as? String }.joined()
        if text.isEmpty { throw stop == "max_tokens" ? ClaudeError.truncated : ClaudeError.emptyAnswer }
        do { return try JSONDecoder().decode(T.self, from: Data(extractJSON(text).utf8)) }
        catch { throw stop == "max_tokens" ? ClaudeError.truncated : ClaudeError.invalidJSON(String(text.prefix(300))) }
    }

    /// Aceita JSON puro ou dentro de um bloco ```json.
    static func extractJSON(_ text: String) -> String {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.hasPrefix("{") { return t }
        if let s = t.firstIndex(of: "{"), let e = t.lastIndex(of: "}") { return String(t[s...e]) }
        return t
    }

    func ask<T: Decodable>(content: [[String: Any]], schema: [String: Any], effort: String, as: T.Type) async throws -> T {
        if config.apiKey.isEmpty && config.endpoint.host == "api.anthropic.com" { throw ClaudeError.notConfigured }
        let req = try makeRequest(body: requestBody(content: content, schema: schema, effort: effort))
        let (data, resp) = try await http.send(req)
        guard (200..<300).contains(resp.statusCode) else {
            throw ClaudeError.http(resp.statusCode, String(decoding: data.prefix(300), as: UTF8.self))
        }
        return try ClaudeClient.decodeAnswer(data, as: T.self)
    }

    // MARK: Identificar a carta pela foto

    public static let identifySchema: [String: Any] = [
        "type": "object",
        "additionalProperties": false,
        "required": ["is_card", "name", "number", "set_total", "set_name", "rarity", "type", "language", "confidence"],
        "properties": [
            "is_card": ["type": "boolean"],
            "name": ["type": "string", "description": "Nome impresso na carta, em inglês quando houver. Ex.: Charizard ex"],
            "number": ["type": "string", "description": "Número antes da barra. Ex.: 006"],
            "set_total": ["type": "string", "description": "Número depois da barra, ou vazio"],
            "set_name": ["type": "string", "description": "Nome da coleção, se reconhecer; senão vazio"],
            "rarity": ["type": "string", "enum": Rarity.allCases.map(\.rawValue)],
            "type": ["type": "string", "enum": EnergyType.allCases.map(\.rawValue)],
            "language": ["type": "string", "enum": CardLanguage.allCases.map(\.rawValue)],
            "confidence": ["type": "number", "description": "De 0 a 1"],
        ],
    ]

    public static let identifyPrompt = """
    A imagem é uma foto tirada pelo usuário de um app de coleção de cartas Pokémon TCG. Identifique a carta.
    Leia o nome, o número no canto inferior (antes e depois da barra) e, se der, o símbolo da coleção.
    Diferencie versões parecidas pelo número e pela arte: reimpressões têm números e totais diferentes.
    Se a foto não mostrar uma carta Pokémon, responda is_card=false e deixe os outros campos vazios.
    """

    /// `jpeg` deve ter no máximo uns 1.500 px no lado maior (o app reduz antes de enviar).
    public func identifyCard(jpeg: Data) async throws -> CardIdentification {
        let content: [[String: Any]] = [
            ["type": "image", "source": ["type": "base64", "media_type": "image/jpeg", "data": jpeg.base64EncodedString()]],
            ["type": "text", "text": ClaudeClient.identifyPrompt],
        ]
        return try await ask(content: content, schema: ClaudeClient.identifySchema, effort: "medium", as: CardIdentification.self)
    }

    // MARK: Personalização

    public static let personalizeSchema: [String: Any] = {
        let filter: [String: Any] = [
            "type": "object", "additionalProperties": false,
            "properties": [
                "name": ["type": "string"], "type": ["type": "string", "enum": EnergyType.allCases.map(\.rawValue)],
                "rarity": ["type": "array", "items": ["type": "string", "enum": Rarity.allCases.map(\.rawValue)]],
                "minPrice": ["type": "number"], "maxPrice": ["type": "number"], "set": ["type": "string"],
                "owned": ["type": "string", "enum": ["have", "miss"]], "lang": ["type": "string", "enum": CardLanguage.allCases.map(\.rawValue)],
            ],
        ]
        let action: [String: Any] = [
            "type": "object", "additionalProperties": false, "required": ["op"],
            "properties": [
                "op": ["type": "string", "enum": ["set_home", "set_theme", "set_grid", "set_br", "create_smart_album", "delete_smart_album",
                                                  "set_goal", "set_favorite", "set_name", "reset", "feature_request"]],
                "blocks": ["type": "array", "items": ["type": "string", "enum": HomeBlock.allCases.map(\.rawValue)]],
                "type": ["type": "string", "enum": EnergyType.allCases.map(\.rawValue)],
                "cols": ["type": "integer", "enum": [3, 4]],
                "on": ["type": "boolean"], "name": ["type": "string"], "filter": filter,
                "set": ["type": "string"], "deadline": ["type": "string"], "card": ["type": "string"], "text": ["type": "string"],
            ],
        ]
        return ["type": "object", "additionalProperties": false, "required": ["reply", "actions"],
                "properties": ["reply": ["type": "string"], "actions": ["type": "array", "items": action]]]
    }()

    /// Monta o texto do pedido de personalização com o estado atual e o catálogo conhecido.
    public static func personalizePrompt(request: String, data: AppData, cards: [Card], sets: [CardSet]) -> String {
        let state: [String: Any] = [
            "home": data.layout.home.map(\.rawValue), "theme": data.layout.theme.rawValue, "grid": data.layout.gridColumns,
            "br": data.settings.showBRL, "smart_albums": data.smartAlbums.map(\.name),
            "goal": data.goal.map { ["set": $0.setID, "deadline": $0.deadline] } as Any? ?? NSNull(),
            "favorite": data.favoriteCardID as Any? ?? NSNull(),
        ]
        let stateJSON = (try? JSONSerialization.data(withJSONObject: state, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        let setLines = sets.prefix(60).map { "\($0.id): \($0.name)\($0.isCustom ? " (personalizada, não serve para meta)" : "")" }.joined(separator: "\n")
        let cardLines = cards.prefix(300).map { c in
            "\(c.id): \(c.name) | \(c.type.rawValue) | \(c.rarity.rawValue) | " + (c.priceUSD.map { "US$ " + String(format: "%.2f", $0) } ?? "sem preço") +
                (data.owned[c.id] != nil ? " | tenho" : "")
        }.joined(separator: "\n")
        return """
        Você é o assistente de personalização do app "Fichário TCG", um álbum de cartas Pokémon. O usuário pede mudanças em português.
        Responda com JSON: "reply" (uma ou duas frases curtas em português do Brasil, sem markdown, dizendo o que vai mudar) e "actions".
        O app confere cada ação e mostra a lista para o usuário confirmar antes de aplicar.

        Ações (campo "op"):
        - set_home: "blocks" com a lista FINAL e completa da tela de início, em ordem, partindo do estado atual. Blocos: value (valor da coleção), alerts (alertas de preço), collections (minhas coleções), wish (lista de desejos), recent (últimas adicionadas), goal (meta), favorite (carta em destaque). Só use se o usuário pedir mudança nos blocos.
        - set_theme: "type" muda a cor do app pelo tipo de energia.
        - set_grid: "cols" 3 ou 4 cartas por linha no fichário.
        - set_br: "on" mostra ou esconde preços em reais e lojas do Brasil.
        - create_smart_album: "name" e "filter" (só os campos necessários: name = trecho do nome, type, rarity, minPrice e maxPrice em US$, set = id da coleção, owned = have|miss, lang). Valores em reais: divida por \(String(format: "%.2f", data.settings.usdToBRL)) para ter US$. Raridades: C comum, U incomum, R rara, H holo, RR rara dupla, UR ultra rara, IR ilustração rara, SIR ilustração rara especial, HR hiper rara (dourada), ACE, P promo.
        - delete_smart_album: "name" de um álbum existente.
        - set_goal: "set" (id) e "deadline" (texto curto, ex.: dezembro).
        - set_favorite: "card" com o id de uma carta da lista. "Minha carta mais valiosa" = a de maior preço entre as que o usuário tem.
        - set_name: "name" de treinador(a).
        - reset: volta tela de início, cor e fichário ao padrão.
        - feature_request: "text" quando o pedido não cabe em nenhuma ação (ex.: modo de batalha, mudar a fonte, editar o código do app). No reply, diga que ainda não existe e que foi anotado como sugestão.
        Nunca invente ids: use só os das listas.

        Estado atual: \(stateJSON)
        Coleções:
        \(setLines.isEmpty ? "(nenhuma)" : setLines)
        Cartas conhecidas (id: nome | tipo | raridade | preço | se o usuário tem):
        \(cardLines.isEmpty ? "(nenhuma)" : cardLines)

        Pedido do usuário, entre <pedido> e </pedido>:
        <pedido>\(request.replacingOccurrences(of: "</pedido>", with: ""))</pedido>
        """
    }

    public func personalize(request: String, data: AppData, cards: [Card], sets: [CardSet]) async throws -> PersonalizationReply {
        let prompt = ClaudeClient.personalizePrompt(request: request, data: data, cards: cards, sets: sets)
        return try await ask(content: [["type": "text", "text": prompt]], schema: ClaudeClient.personalizeSchema,
                             effort: "low", as: PersonalizationReply.self)
    }
}
