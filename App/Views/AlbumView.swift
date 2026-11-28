import SwiftUI

/// Tela de início, montada com os blocos que o usuário escolheu (ou que a IA arrumou).
struct AlbumView: View {
    @EnvironmentObject var model: AppModel
    @Binding var personalizing: Bool
    @State private var editingSets = false
    @State private var addingSet = false
    @State private var removeSet: CardSet?
    @State private var removeAlbum: SmartAlbum?
    @State private var openCard: Card?

    var body: some View {
        let home = model.data.layout.home
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                DexHeader {
                    HStack { DexLens(); Spacer(); SyncPill() }
                    Text("Olá, \(model.data.profile.trainerName.isEmpty ? "Treinador(a)" : model.data.profile.trainerName)")
                        .font(.display(31)).padding(.top, 4)
                    Text("Seu fichário de cartas Pokémon").font(.subheadline.weight(.bold)).opacity(0.88)
                    Button { personalizing = true } label: {
                        Label("Personalizar com IA", systemImage: "sparkles").font(.subheadline.weight(.heavy))
                            .padding(.horizontal, 13).padding(.vertical, 8)
                            .background(Capsule().fill(.white)).foregroundStyle(model.data.layout.theme.themeColors.0)
                    }
                    if home.first == .value { ValueLCD() }
                }
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(home.enumerated()), id: \.element) { i, block in
                        if !(i == 0 && block == .value) { blockView(block) }
                    }
                    if !home.contains(.collections) {
                        SectionTitle(title: "Minhas coleções")
                        HintCard(text: "As coleções estão escondidas da tela de início. Toque para mostrar de novo.") {
                            model.apply([.setHome(home + [.collections])])
                        }
                    }
                }
                .padding(.horizontal, 18)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationBarHidden(true)
        .navigationDestination(for: CardSet.self) { SetBinderView(set: $0) }
        .navigationDestination(for: SmartAlbum.self) { SmartAlbumView(album: $0) }
        .sheet(item: $openCard) { CardDetailSheet(card: $0) }
        .sheet(isPresented: $addingSet) { AddSetSheet() }
        .confirmationDialog("Remover \(removeSet?.name ?? "")?", isPresented: Binding(get: { removeSet != nil }, set: { if !$0 { removeSet = nil } }), titleVisibility: .visible) {
            Button("Remover coleção e cartas", role: .destructive) {
                if let s = removeSet { model.change("Coleção removida") { $0.unfollow(set: s.id) } }
            }
        } message: { Text("A coleção sai do fichário junto com as cartas e desejos dela. Dá para desfazer logo depois.") }
        .confirmationDialog("Apagar o álbum \(removeAlbum?.name ?? "")?", isPresented: Binding(get: { removeAlbum != nil }, set: { if !$0 { removeAlbum = nil } }), titleVisibility: .visible) {
            Button("Apagar álbum", role: .destructive) {
                if let a = removeAlbum { model.change("Álbum apagado") { $0.smartAlbums.removeAll { $0.name == a.name } } }
            }
        } message: { Text("Só o álbum some. As cartas continuam na sua coleção.") }
    }

    @ViewBuilder func blockView(_ block: HomeBlock) -> some View {
        switch block {
        case .value: ValueLCD().padding(.top, 18)
        case .alerts: alerts
        case .collections: collections
        case .wish: cardStrip(title: "Lista de desejos", cards: model.data.wishlistCards,
                              empty: "Nenhuma carta na lista ainda. Abra uma carta que falta e toque em “Quero esta”.",
                              trailing: model.price(model.data.wishlistCards.compactMap(\.priceUSD).reduce(0, +)))
        case .recent: cardStrip(title: "Últimas adicionadas", cards: model.data.recent.compactMap(model.data.card),
                                empty: "As cartas que você escanear ou adicionar aparecem aqui.", trailing: nil)
        case .goal: goal
        case .favorite: favorite
        }
    }

    var alerts: some View {
        let movers = Array((model.data.owned.keys.compactMap(model.data.card) + model.data.wishlistCards)
            .filter { $0.priceUSD != nil }.sorted { ($0.priceUSD ?? 0) > ($1.priceUSD ?? 0) }.prefix(6))
        return Group {
            if !movers.isEmpty {
                SectionTitle(title: "Valem mais", trailing: model.data.settings.priceAlerts ? "alertas ligados" : nil)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) { ForEach(movers) { c in MiniCard(card: c) { openCard = c } } }.padding(.horizontal, 18)
                }
                .padding(.horizontal, -18)
            }
        }
    }

    func cardStrip(title: String, cards: [Card], empty: String, trailing: String?) -> some View {
        Group {
            SectionTitle(title: title, trailing: trailing)
            if cards.isEmpty { HintCard(text: empty, action: nil) }
            else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) { ForEach(cards) { c in MiniCard(card: c) { openCard = c } } }.padding(.horizontal, 18)
                }
                .padding(.horizontal, -18)
            }
        }
    }

    var collections: some View {
        let sets = model.data.followedCardSets
        let albums = model.data.smartAlbums
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                SectionTitle(title: "Minhas coleções")
                if !sets.isEmpty || !albums.isEmpty {
                    Button(editingSets ? "Concluir" : "Editar") { editingSets.toggle() }
                        .font(.footnote.weight(.heavy)).buttonStyle(.bordered).buttonBorderShape(.capsule).padding(.top, 14)
                }
            }
            ForEach(sets) { s in
                HStack {
                    if editingSets { RemoveButton { removeSet = s } }
                    NavigationLink(value: s) { SetRow(set: s) }.buttonStyle(.plain).disabled(editingSets)
                }
            }
            ForEach(albums) { a in
                HStack {
                    if editingSets { RemoveButton { removeAlbum = a } }
                    NavigationLink(value: a) { SmartAlbumRow(album: a) }.buttonStyle(.plain).disabled(editingSets)
                }
            }
            if sets.isEmpty && albums.isEmpty {
                Text("Seu fichário está vazio. Adicione uma coleção ou escaneie uma carta com a Pokébola.")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.vertical, 20)
            }
            Button { addingSet = true } label: {
                Text("+ Adicionar coleção").font(.subheadline.weight(.heavy)).frame(maxWidth: .infinity).padding(14)
                    .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(style: StrokeStyle(lineWidth: 2, dash: [6, 5])).foregroundStyle(.secondary.opacity(0.5)))
            }
            .foregroundStyle(.secondary)
        }
    }

    @ViewBuilder var goal: some View {
        SectionTitle(title: "Meta", trailing: model.data.goal.map { $0.deadline.isEmpty ? "" : "até \($0.deadline)" })
        if let g = model.data.goal, let s = model.cardSet(g.setID) {
            let have = model.data.ownedCount(inSet: s.id), total = s.collectibleCount ?? max(have, 1)
            VStack(alignment: .leading, spacing: 8) {
                HStack { Text("Completar \(s.name)").font(.subheadline.weight(.heavy)); Spacer(); Text("\(have)/\(total)").font(.subheadline.monospaced()) }
                HPBar(progress: Double(have) / Double(total), height: 12)
                Text("Faltam \(max(0, total - have)) cartas").font(.caption.weight(.bold)).foregroundStyle(.secondary)
            }
            .padding(14).background(RoundedRectangle(cornerRadius: 20).fill(Color(.systemBackground)))
        } else {
            HintCard(text: "Peça à IA: “Quero completar a 151 até dezembro”") { personalizing = true }
        }
    }

    @ViewBuilder var favorite: some View {
        SectionTitle(title: "Carta em destaque")
        if let id = model.data.favoriteCardID, let c = model.data.card(id) {
            Button { openCard = c } label: {
                HStack(spacing: 16) {
                    CardArt(card: c, large: true).frame(width: 118)
                    VStack(alignment: .leading, spacing: 6) {
                        Text("\(model.cardSet(c.setID)?.code ?? "") \(c.number) · \(c.rarity.displayName)").font(.caption2.weight(.heavy)).foregroundStyle(.secondary)
                        Text(c.name).font(.display(24))
                        Text(model.price(c.priceUSD)).font(.title3.monospaced().weight(.bold))
                        Text(model.data.owned[c.id] != nil ? "Na sua coleção" : "Você ainda não tem").font(.caption.weight(.bold)).foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                }
                .padding(14).background(RoundedRectangle(cornerRadius: 22).fill(Color(.systemBackground)))
            }
            .buttonStyle(.plain)
        } else {
            HintCard(text: "Peça à IA: “Coloque minha carta mais valiosa em destaque”") { personalizing = true }
        }
    }
}

/// Visor de LCD com o valor da coleção.
struct ValueLCD: View {
    @EnvironmentObject var model: AppModel
    var body: some View {
        let t = model.data.totals
        LCDPanel {
            HStack { Text("VALOR DA COLEÇÃO"); Spacer(); if t.hasEstimates { Text("≈ ESTIMADO") } }.font(.lcd(12)).foregroundStyle(Palette.lcdDim)
            Text(Money.usd(t.valueUSD)).font(.lcd(36)).minimumScaleFactor(0.6).lineLimit(1)
            if let br = model.priceBRL(t.valueUSD) { Text(br).font(.lcd(14)).foregroundStyle(Palette.lcdDim) }
            Divider().overlay(Palette.lcdDim)
            HStack {
                stat("\(t.copies)", "CARTAS"); stat("\(t.unique)", "DIFERENTES"); stat("\(model.data.wishlist.count)", "DESEJOS")
            }
        }
        .accessibilityElement(children: .combine)
    }
    func stat(_ v: String, _ l: String) -> some View {
        VStack(alignment: .leading) { Text(v).font(.lcd(22)); Text(l).font(.lcd(11)).foregroundStyle(Palette.lcdDim) }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct MiniCard: View {
    @EnvironmentObject var model: AppModel
    var card: Card
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                CardArt(card: card).frame(width: 44)
                VStack(alignment: .leading, spacing: 2) {
                    Text(card.name).font(.subheadline.weight(.heavy)).lineLimit(1)
                    Text("\(model.cardSet(card.setID)?.code ?? "") \(card.number)").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    Text(model.price(card.priceUSD)).font(.caption.monospaced().weight(.bold))
                }
                Spacer(minLength: 0)
            }
            .padding(10).frame(width: 220)
            .background(RoundedRectangle(cornerRadius: 18).fill(Color(.systemBackground)))
        }
        .buttonStyle(.plain)
    }
}

struct SetRow: View {
    @EnvironmentObject var model: AppModel
    var set: CardSet
    var body: some View {
        let have = model.data.ownedCount(inSet: set.id)
        let total = set.collectibleCount
        HStack(spacing: 12) {
            ZStack {
                RoundedRectangle(cornerRadius: 16).fill(set.isCustom ? Color(hex: 0x4A5160) : model.data.layout.theme.themeColors.0)
                if let logo = set.symbolURL {
                    AsyncImage(url: logo) { $0.resizable().scaledToFit() } placeholder: { Text(set.code).font(.display(15)).foregroundStyle(.white) }.padding(10)
                } else {
                    Text(set.code).font(.display(15)).foregroundStyle(.white)
                }
            }
            .frame(width: 58, height: 58)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(set.name).font(.subheadline.weight(.heavy)).lineLimit(1)
                    if set.isCustom { Tag(text: "não verificada", color: Palette.gold) }
                }
                Text(set.isCustom ? "Criada por você · \(have) carta\(have == 1 ? "" : "s")"
                     : "\(set.releaseYear.map(String.init) ?? "") · \(have) de \(total.map(String.init) ?? "?") cartas")
                    .font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                if let t = total, !set.isCustom { HPBar(progress: Double(have) / Double(max(t, 1))) }
            }
            Spacer()
            if let t = total, !set.isCustom {
                Text("\(Int((Double(have) / Double(max(t, 1)) * 100).rounded()))%").font(.display(20))
            }
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 20).fill(Color(.systemBackground)))
    }
}

struct SmartAlbumRow: View {
    @EnvironmentObject var model: AppModel
    var album: SmartAlbum
    var body: some View {
        let cards = model.knownCardPool.filter { album.filter.matches($0, owned: model.data.owned[$0.id]) }
        let have = cards.filter { model.data.owned[$0.id] != nil }.count
        HStack(spacing: 12) {
            Image(systemName: "sparkles").font(.title2.weight(.bold)).foregroundStyle(.white)
                .frame(width: 58, height: 58).background(RoundedRectangle(cornerRadius: 16).fill(model.data.layout.theme.themeColors.1))
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) { Text(album.name).font(.subheadline.weight(.heavy)); Tag(text: "inteligente", color: model.data.layout.theme.themeColors.0) }
                Text(album.filter.describe(setName: { model.cardSet($0)?.name })).font(.caption.weight(.semibold)).foregroundStyle(.secondary).lineLimit(2)
            }
            Spacer()
            VStack { Text("\(have)").font(.display(20)); Text("de \(cards.count)").font(.caption2.weight(.bold)).foregroundStyle(.secondary) }
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 20).fill(Color(.systemBackground)))
    }
}

struct Tag: View {
    var text: String
    var color: Color
    var body: some View {
        Text(text).font(.caption2.weight(.black)).padding(.horizontal, 6).padding(.vertical, 2)
            .background(RoundedRectangle(cornerRadius: 5).fill(color.opacity(0.18))).foregroundStyle(color)
    }
}

struct HintCard: View {
    var text: String
    var action: (() -> Void)?
    var body: some View {
        let content = HStack(spacing: 8) {
            if action != nil { Image(systemName: "sparkles").foregroundStyle(.tint) }
            Text(text).font(.subheadline.weight(.bold)).foregroundStyle(.secondary).multilineTextAlignment(.leading)
            Spacer(minLength: 0)
        }
        .padding(14)
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(style: StrokeStyle(lineWidth: 2, dash: [6, 5])).foregroundStyle(.secondary.opacity(0.4)))
        if let action { Button(action: action) { content }.buttonStyle(.plain) } else { content }
    }
}

struct RemoveButton: View {
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: "minus").font(.headline.weight(.black)).foregroundStyle(.white)
                .frame(width: 34, height: 34).background(Circle().fill(Palette.bad))
        }
        .accessibilityLabel("Remover")
    }
}

/// Escolher uma coleção do catálogo para acompanhar.
struct AddSetSheet: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) var dismiss
    @State private var query = ""
    var body: some View {
        NavigationStack {
            List {
                if let e = model.catalogError { Text(e).foregroundStyle(.secondary) }
                ForEach(filtered) { s in
                    Button {
                        model.change("\(s.name) adicionada", undoable: false) { $0.follow(s) }
                        dismiss()
                    } label: {
                        HStack {
                            VStack(alignment: .leading) {
                                Text(s.name).font(.subheadline.weight(.heavy))
                                Text("\(s.series) · \(s.releaseYear.map(String.init) ?? "") · \(s.collectibleCount.map(String.init) ?? "?") cartas").font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if model.data.followedSets.contains(s.id) { Image(systemName: "checkmark").foregroundStyle(.tint) }
                        }
                    }
                    .disabled(model.data.followedSets.contains(s.id))
                }
            }
            .overlay { if model.catalogSets.isEmpty && model.catalogError == nil { Pokeball(size: 48, wobble: true) } }
            .searchable(text: $query, prompt: "Buscar coleção")
            .navigationTitle("Adicionar coleção")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Fechar") { dismiss() } } }
            .task { await model.loadSetsIfNeeded() }
            .refreshable { model.catalogSets = []; await model.loadSetsIfNeeded() }
        }
    }
    var filtered: [CardSet] {
        let q = StringTools.fold(query)
        return q.isEmpty ? model.catalogSets : model.catalogSets.filter { StringTools.fold($0.name + " " + $0.series + " " + $0.code).contains(q) }
    }
}
