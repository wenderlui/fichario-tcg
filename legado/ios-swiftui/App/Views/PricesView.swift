import SwiftUI

/// Buscar qualquer carta do catálogo e ver o preço de mercado e onde comprar.
/// Os preços vêm da fonte (TCGplayer/Cardmarket pela API) com a data; não são inventados pela IA.
struct PricesView: View {
    @EnvironmentObject var model: AppModel
    @State private var query = ""
    @State private var results: [(Card, CardSet)] = []
    @State private var searching = false
    @State private var error: String?
    @State private var openCard: Card?

    let suggestions = ["Charizard", "Pikachu", "Umbreon ex", "Mew ex", "Blastoise"]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                DexHeader {
                    DexLens()
                    Text("Preços").font(.display(31)).padding(.top, 4)
                    Text("Busque qualquer carta e veja quanto vale").font(.subheadline.weight(.bold)).opacity(0.88)
                    HStack {
                        Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                        TextField("Nome da carta, ex.: Charizard", text: $query).submitLabel(.search)
                            .onSubmit { Task { await search() } }
                            .autocorrectionDisabled()
                        Button("Buscar") { Task { await search() } }.font(.subheadline.weight(.heavy))
                            .padding(.horizontal, 12).padding(.vertical, 8).background(Capsule().fill(Palette.ink)).foregroundStyle(.white)
                    }
                    .padding(.leading, 12).padding(6)
                    .background(RoundedRectangle(cornerRadius: 16).fill(.white)).foregroundStyle(.black)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack { ForEach(suggestions, id: \.self) { s in
                            Button(s) { query = s; Task { await search() } }.font(.footnote.weight(.bold))
                                .padding(.horizontal, 12).padding(.vertical, 7).background(Capsule().fill(.white.opacity(0.18)))
                        } }
                    }
                }
                VStack(alignment: .leading, spacing: 10) {
                    if searching { HStack { Spacer(); Pokeball(size: 48, wobble: true); Spacer() }.padding(30) }
                    if let e = error { Text(e).font(.subheadline).foregroundStyle(.secondary) }
                    ForEach(results, id: \.0.id) { card, set in
                        Button { openCard = card } label: {
                            CardRow(card: card, subtitle: "\(set.name) · \(card.number) · \(card.rarity.displayName)") {
                                VStack(alignment: .trailing) {
                                    Text(model.price(card.priceUSD)).font(.subheadline.monospaced().weight(.bold))
                                    if let br = model.priceBRL(card.priceUSD) { Text(br).font(.caption2).foregroundStyle(.secondary) }
                                }
                            }
                            .padding(10).background(RoundedRectangle(cornerRadius: 16).fill(Color(.systemBackground)))
                        }
                        .buttonStyle(.plain)
                    }
                    if !searching && results.isEmpty && error == nil {
                        Text("Os preços são de mercado nos EUA, em dólar. Ative os preços em reais em Perfil.")
                            .font(.footnote).foregroundStyle(.secondary).padding(.top, 8)
                    }
                }
                .padding(.horizontal, 18)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationBarHidden(true)
        .sheet(item: $openCard) { c in
            CardDetailSheet(card: c).onAppear { rememberSet(of: c) }
        }
    }

    /// Guarda a coleção da carta aberta, para o nome aparecer certo se ela for adicionada.
    func rememberSet(of card: Card) {
        if let s = results.first(where: { $0.0.id == card.id })?.1, model.data.knownSets[s.id] == nil {
            if !model.catalogSets.contains(where: { $0.id == s.id }) { model.catalogSets.append(s) }
        }
    }

    func search() async {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count >= 2 else { error = "Digite pelo menos 2 letras."; return }
        searching = true; error = nil
        defer { searching = false }
        do {
            results = try await model.catalog.searchCards(name: q)
            if results.isEmpty { error = "Não achei cartas com “\(q)”. Confira a grafia em inglês (ex.: Charizard, Pikachu)." }
        } catch {
            results = []
            self.error = "Não consegui buscar agora. Confira a internet e tente de novo."
        }
    }
}
