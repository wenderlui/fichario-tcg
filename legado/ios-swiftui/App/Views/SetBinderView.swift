import SwiftUI

enum BinderFilter: String, CaseIterable { case all = "Todas", have = "Tenho", missing = "Faltam" }

/// Uma coleção aberta como fichário. Em "Editar", um toque tira (−) ou põe (+) a carta.
struct SetBinderView: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) var dismiss
    var set: CardSet
    @State private var cards: [Card] = []
    @State private var loading = true
    @State private var filter: BinderFilter = .all
    @State private var editing = false
    @State private var openCard: Card?
    @State private var confirmClear = false

    var body: some View {
        let have = model.data.ownedCount(inSet: set.id)
        let total = set.collectibleCount
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                DexHeader {
                    HStack {
                        Button { dismiss() } label: { Label("Início", systemImage: "chevron.left").font(.headline.weight(.heavy)) }
                        Spacer()
                        Button(editing ? "Concluir" : "Editar") { editing.toggle() }
                            .font(.footnote.weight(.heavy)).padding(.horizontal, 12).padding(.vertical, 8)
                            .background(Capsule().fill(.white.opacity(0.18)))
                    }
                    .foregroundStyle(.white)
                    Text(set.name).font(.display(30))
                    Text(set.isCustom ? "Criada por você a partir do scan · não verificada"
                         : "\(set.code) · \(set.releaseYear.map(String.init) ?? "") · \(total.map(String.init) ?? "?") cartas")
                        .font(.subheadline.weight(.bold)).opacity(0.88)
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(set.isCustom ? "\(have) cartas" : "\(have)/\(total.map(String.init) ?? "?") capturadas")
                            Spacer()
                            Text(Money.usd(model.data.setValueUSD(set.id))).monospaced()
                        }
                        .font(.footnote.weight(.heavy))
                        if let t = total, !set.isCustom { HPBar(progress: Double(have) / Double(max(t, 1))) }
                    }
                    .padding(12).background(RoundedRectangle(cornerRadius: 14).fill(.black.opacity(0.18)))
                }
                VStack(alignment: .leading, spacing: 12) {
                    Picker("Filtro", selection: $filter) { ForEach(BinderFilter.allCases, id: \.self) { Text($0.rawValue) } }
                        .pickerStyle(.segmented)
                    if editing {
                        HStack {
                            Text("Toque em − para tirar e em + para pôr.").font(.footnote.weight(.bold))
                            Spacer()
                            if have > 0 { Button("Esvaziar", role: .destructive) { confirmClear = true }.font(.footnote.weight(.heavy)) }
                        }
                        .padding(12).background(RoundedRectangle(cornerRadius: 14).fill(Color.accentColor.opacity(0.12)))
                    }
                    if let e = model.catalogError, !set.isCustom { Text(e).font(.footnote).foregroundStyle(.secondary) }
                    if loading { HStack { Spacer(); Pokeball(size: 48, wobble: true); Spacer() }.padding(30) }
                    else if visible.isEmpty { Text("Nada por aqui com esse filtro.").foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(30) }
                    else {
                        BinderPages(cards: visible, columns: model.data.layout.gridColumns, showRange: true) { c in pocket(c) }
                    }
                    if set.isCustom {
                        Text("Estas cartas ainda não têm preço. Quando você escanear de novo, o app procura a carta no catálogo.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
                .padding(.horizontal, 18)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationBarHidden(true)
        .task { cards = await model.cards(in: set.id); loading = false }
        .sheet(item: $openCard) { CardDetailSheet(card: $0) }
        .confirmationDialog("Esvaziar esta coleção?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Esvaziar", role: .destructive) { model.change("Coleção esvaziada") { $0.clear(set: set.id) } }
        } message: { Text("Todas as cartas desta coleção saem do álbum. A coleção continua na lista.") }
    }

    var visible: [Card] {
        // Cartas da coleção + cartas que o usuário tem e ainda não vieram do catálogo.
        var all = cards
        let ids = Set(all.map(\.id))
        all += model.data.owned.keys.compactMap(model.data.card).filter { $0.setID == set.id && !ids.contains($0.id) }
        all.sort { StringTools.numberLess($0.number, $1.number) }
        switch filter {
        case .all: return all
        case .have: return all.filter { model.data.owned[$0.id] != nil }
        case .missing: return all.filter { model.data.owned[$0.id] == nil }
        }
    }

    func pocket(_ c: Card) -> some View {
        PocketView(card: c, editing: editing) {
            if editing {
                if model.data.owned[c.id] != nil { model.change("\(c.name) removida") { $0.remove(c.id) } }
                else { model.change("\(c.name) adicionada") { $0.add(c, set: set) } }
            } else { openCard = c }
        }
    }
}

/// Bolso do fichário: a carta (se tem), o bolso vazio (se falta) e os selos.
struct PocketView: View {
    @EnvironmentObject var model: AppModel
    var card: Card
    var editing: Bool
    var action: () -> Void
    @State private var jiggle = false

    var body: some View {
        let owned = model.data.owned[card.id]
        Button(action: action) {
            Group {
                if owned != nil { CardArt(card: card) } else { EmptyPocket(card: card) }
            }
            .padding(3)
            .background(RoundedRectangle(cornerRadius: 9).fill(Color(.tertiarySystemFill)))
            .overlay(alignment: .topTrailing) {
                if let o = owned, o.quantity > 1 {
                    Text("×\(o.quantity)").font(.caption2.monospaced().weight(.bold)).foregroundStyle(.white)
                        .padding(.horizontal, 5).frame(minWidth: 24, minHeight: 24).background(Capsule().fill(Palette.ink)).offset(x: 6, y: -6)
                }
            }
            .overlay(alignment: .topLeading) {
                if editing {
                    Image(systemName: owned != nil ? "minus" : "plus").font(.caption.weight(.black)).foregroundStyle(.white)
                        .frame(width: 26, height: 26).background(Circle().fill(owned != nil ? Palette.bad : Palette.good)).offset(x: -7, y: -7)
                } else if owned == nil, model.data.wishlist.contains(card.id) {
                    Image(systemName: "heart.fill").font(.caption2).foregroundStyle(.white)
                        .frame(width: 24, height: 24).background(Circle().fill(Palette.gold)).offset(x: -6, y: -6)
                }
            }
            .rotationEffect(.degrees(editing && jiggle ? 1 : (editing ? -1 : 0)))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(editing ? (owned != nil ? "Remover \(card.name)" : "Adicionar \(card.name)") : "\(card.name) \(card.number)")
        .onChange(of: editing) { _, on in
            if on { withAnimation(.easeInOut(duration: 0.16).repeatForever(autoreverses: true)) { jiggle = true } }
            else { jiggle = false }
        }
    }
}

/// Álbum inteligente: as cartas que batem com as regras, atualizado sozinho.
struct SmartAlbumView: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) var dismiss
    var album: SmartAlbum
    @State private var filter: BinderFilter = .all
    @State private var openCard: Card?

    var body: some View {
        let all = model.knownCardPool.filter { album.filter.matches($0, owned: model.data.owned[$0.id]) }
            .sorted { ($0.setID, $0.number) < ($1.setID, $1.number) }
        let shown = all.filter {
            switch filter { case .all: return true; case .have: return model.data.owned[$0.id] != nil; case .missing: return model.data.owned[$0.id] == nil }
        }
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                DexHeader {
                    Button { dismiss() } label: { Label("Início", systemImage: "chevron.left").font(.headline.weight(.heavy)) }
                    Text(album.name).font(.display(30))
                    Text("Álbum inteligente · " + album.filter.describe(setName: { model.cardSet($0)?.name })).font(.subheadline.weight(.bold)).opacity(0.88)
                }
                VStack(alignment: .leading, spacing: 12) {
                    Picker("Filtro", selection: $filter) { ForEach(BinderFilter.allCases, id: \.self) { Text($0.rawValue) } }.pickerStyle(.segmented)
                    if shown.isEmpty {
                        Text("Nenhuma carta bate com este álbum ainda. Ele mostra as cartas da sua coleção, dos seus desejos e das coleções que você já abriu.")
                            .font(.subheadline).foregroundStyle(.secondary).padding(.vertical, 20)
                    } else {
                        BinderPages(cards: shown, columns: model.data.layout.gridColumns, showRange: false) { c in
                            PocketView(card: c, editing: false) { openCard = c }
                        }
                    }
                }
                .padding(.horizontal, 18)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationBarHidden(true)
        .sheet(item: $openCard) { CardDetailSheet(card: $0) }
    }
}
