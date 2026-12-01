import Foundation
import SwiftUI
import Combine

/// Estado do app inteiro. Toda mudança na coleção passa por `change(...)`,
/// que guarda a versão anterior (Desfazer), salva no aparelho e envia para a conta.
@MainActor
final class AppModel: ObservableObject {
    @Published var data = AppData()
    @Published var toast: Toast?
    @Published var syncState: CloudSync.State = .off
    /// Convidado escolheu "Usar sem conta" (não mostra mais a tela de entrada).
    @Published var guestMode: Bool = UserDefaults.standard.bool(forKey: "guestMode") {
        didSet { UserDefaults.standard.set(guestMode, forKey: "guestMode") }
    }

    // Catálogo carregado da API (não é salvo na conta).
    @Published var catalogSets: [CardSet] = []
    @Published var setCards: [String: [Card]] = [:]
    @Published var catalogError: String?

    let auth: AuthService
    private let cloud = CloudSync()
    private var undo = UndoBuffer()
    private var bag: Set<AnyCancellable> = []
    private var currentUID: String?

    let catalog: CatalogClient

    struct Toast: Identifiable, Equatable {
        let id = UUID()
        var text: String
        var canUndo: Bool
    }

    init(auth: AuthService) {
        self.auth = auth
        let pokemonKey = Bundle.main.object(forInfoDictionaryKey: "PokemonTCGAPIKey") as? String
        catalog = CatalogClient(apiKey: pokemonKey?.isEmpty == false ? pokemonKey : nil)
        data = LocalStore.load(account: nil) ?? AppData()
        cloud.onStateChange = { [weak self] s in self?.syncState = s }
        auth.$account
            .removeDuplicates()
            .sink { [weak self] acc in Task { await self?.accountChanged(acc) } }
            .store(in: &bag)
    }

    var signedIn: Bool { auth.account != nil }
    var showLogin: Bool { auth.account == nil && !guestMode }

    // MARK: Conta

    /// Ao entrar: usa a coleção da conta; se a conta ainda está vazia, envia a coleção deste aparelho.
    private func accountChanged(_ acc: AuthService.Account?) async {
        guard acc?.uid != currentUID else { return }
        currentUID = acc?.uid
        undo = UndoBuffer()
        guard let acc else {
            syncState = .off
            data = LocalStore.load(account: nil) ?? AppData()
            return
        }
        guestMode = false
        if let cached = LocalStore.load(account: acc.uid) { data = cached }
        do {
            if let remote = try await cloud.load(uid: acc.uid) {
                data = remote
                LocalStore.save(remote, account: acc.uid)
                syncState = .saved
            } else {
                if LocalStore.load(account: acc.uid) == nil { data = LocalStore.load(account: nil) ?? data }
                if data.profile.trainerName.isEmpty, let n = acc.name { data.profile.trainerName = String(n.prefix(30)) }
                LocalStore.save(data, account: acc.uid)
                await cloud.push(data, uid: acc.uid)
            }
        } catch {
            syncState = .failed("Sem conexão com a nuvem. Mostrando o que está neste aparelho.")
        }
    }

    func syncNow() async {
        guard let uid = currentUID else { return }
        syncState = .saving
        await cloud.push(data, uid: uid)
    }

    func deleteAccountAndData() async {
        guard let uid = currentUID else { return }
        do {
            try await cloud.delete(uid: uid)
            if await auth.deleteAccount() {
                LocalStore.delete(account: uid)
                show("Conta e dados na nuvem excluídos")
            } else if let m = auth.errorMessage, !m.isEmpty {
                show(m)
            }
        } catch {
            show("Não consegui apagar os dados da nuvem. Tente de novo.")
        }
    }

    // MARK: Mudanças com Desfazer

    func change(_ message: String? = nil, undoable: Bool = true, _ edit: (inout AppData) -> Void) {
        let before = data
        edit(&data)
        guard data != before else { return }
        if undoable { undo.push(before) }
        persist()
        if let m = message { show(m, canUndo: undoable) }
    }

    func undoLast() {
        guard let prev = undo.pop() else { return }
        data = prev
        persist()
        show("Desfeito")
    }

    private func persist() {
        LocalStore.save(data, account: currentUID)
        if let uid = currentUID { cloud.schedule(data, uid: uid) }
    }

    func show(_ text: String, canUndo: Bool = false) {
        let t = Toast(text: text, canUndo: canUndo)
        toast = t
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: canUndo ? 4_500_000_000 : 2_600_000_000)
            if self?.toast == t { self?.toast = nil }
        }
    }

    // MARK: Catálogo

    func loadSetsIfNeeded() async {
        guard catalogSets.isEmpty else { return }
        do { catalogSets = try await catalog.sets(); catalogError = nil }
        catch { catalogError = "Não consegui carregar as coleções agora. Puxe para baixo para tentar de novo." }
    }

    /// Cartas de uma coleção: personalizada (salva na conta) ou do catálogo (com cache em memória).
    func cards(in setID: String) async -> [Card] {
        if let custom = data.customSets.first(where: { $0.id == setID }) { return custom.cards }
        if let cached = setCards[setID] { return cached }
        do {
            let list = try await catalog.cards(inSet: setID)
            setCards[setID] = list
            catalogError = nil
            return list
        } catch {
            catalogError = "Não consegui carregar as cartas agora. Mostrando só as que você já tem."
            return data.knownCards.values.filter { $0.setID == setID }.sorted { StringTools.numberLess($0.number, $1.number) }
        }
    }

    func cardSet(_ id: String) -> CardSet? { data.cardSet(id) ?? catalogSets.first { $0.id == id } }

    /// Todas as cartas que o app conhece agora (coleção, desejos e coleções já abertas).
    var knownCardPool: [Card] {
        var seen = Set<String>(), out: [Card] = []
        for c in data.knownCards.values.sorted(by: { $0.id < $1.id }) + data.customSets.flatMap(\.cards) + setCards.values.flatMap({ $0 })
        where seen.insert(c.id).inserted { out.append(c) }
        return out
    }

    // MARK: Claude

    static let claudeKeyName = "anthropic-api-key"

    var claudeKey: String {
        get { Keychain.get(AppModel.claudeKeyName) ?? "" }
        set { Keychain.set(newValue.trimmingCharacters(in: .whitespacesAndNewlines), for: AppModel.claudeKeyName); objectWillChange.send() }
    }

    /// Endereço do seu servidor para o Claude (opcional). Sem ele, o app usa a chave do Keychain.
    var claudeProxyURL: URL? {
        (Bundle.main.object(forInfoDictionaryKey: "ClaudeProxyURL") as? String).flatMap { $0.isEmpty ? nil : URL(string: $0) }
    }

    var claudeAvailable: Bool { !claudeKey.isEmpty || claudeProxyURL != nil }

    func claudeClient() async -> ClaudeClient? {
        if let proxy = claudeProxyURL {
            var headers: [String: String] = [:]
            if let token = await auth.idToken() { headers["Authorization"] = "Bearer \(token)" }
            return ClaudeClient(config: ClaudeConfig(apiKey: "", endpoint: proxy, extraHeaders: headers))
        }
        let key = claudeKey
        return key.isEmpty ? nil : ClaudeClient(config: ClaudeConfig(apiKey: key))
    }

    /// Scan: o Claude lê a foto e o app procura a carta no catálogo.
    func identify(jpeg: Data) async throws -> ScanOutcome {
        guard let client = await claudeClient() else { throw ClaudeError.notConfigured }
        let id = try await client.identifyCard(jpeg: jpeg)
        let catalog = self.catalog
        return await ScanFlow.resolve(id, data: data) { name, number, total in
            try await catalog.findCard(name: name, number: number, printedTotal: total)
        }
    }

    struct PersonalizationPlan {
        var reply: String
        var actions: [PersonalizationAction]
        var viaClaude: Bool
    }

    /// Personalização: tenta o Claude; sem ele (ou se falhar), usa a leitura simples do próprio app.
    func plan(for request: String) async -> PersonalizationPlan {
        let pool = knownCardPool
        let ids = Set(pool.map(\.id))
        let sets = Set(data.followedSets + catalogSets.map(\.id) + Catalog.setAliases.map(\.setID))
        let snapshot = data
        func validate(_ raw: [RawAction]) -> [PersonalizationAction] {
            Personalization.validate(raw, data: snapshot, cardExists: { ids.contains($0) },
                                     setExists: { sets.contains($0) && snapshot.cardSet($0)?.isCustom != true })
        }
        if let client = await claudeClient() {
            let setList = data.followedCardSets + catalogSets.prefix(40).filter { !data.followedSets.contains($0.id) }
            if let r = try? await client.personalize(request: request, data: snapshot, cards: pool, sets: setList) {
                let acts = validate(r.actions)
                if !acts.isEmpty || !r.reply.isEmpty { return PersonalizationPlan(reply: r.reply, actions: acts, viaClaude: true) }
            }
        }
        let local = LocalParser(cards: pool, data: snapshot).parse(request)
        return PersonalizationPlan(reply: local.text, actions: validate(local.actions), viaClaude: false)
    }

    func apply(_ actions: [PersonalizationAction]) {
        let pool = knownCardPool
        let onlyRequests = actions.allSatisfy(\.isFeatureRequest)
        change(onlyRequests ? "Sugestão anotada" : "Personalização aplicada", undoable: !onlyRequests) { d in
            Personalization.apply(actions, to: &d, favoriteCard: { id in pool.first { $0.id == id } })
        }
    }

    func describe(_ a: PersonalizationAction) -> String {
        let pool = knownCardPool
        return Personalization.describe(a, data: data, cardName: { id in pool.first { $0.id == id }.map { "\($0.name) (\($0.number))" } },
                                        setName: { [weak self] id in self?.cardSet(id)?.name })
    }

    // MARK: Formatação

    func price(_ usd: Double?) -> String {
        guard let v = usd else { return "Sem preço" }
        return Money.usd(v)
    }

    func priceBRL(_ usd: Double?) -> String? {
        guard data.settings.showBRL, let v = usd else { return nil }
        return "≈ " + Money.brl(v * data.settings.usdToBRL)
    }
}
