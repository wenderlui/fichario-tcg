import SwiftUI

/// Abrir uma carta: editar estado, variante, graduação, idioma e quantidade; remover;
/// pôr na lista de desejos; ver preços e onde comprar.
struct CardDetailSheet: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) var dismiss
    var card: Card
    @State private var draft = OwnedCard()
    @State private var confirmRemove = false
    @State private var loaded = false

    var owned: OwnedCard? { model.data.owned[card.id] }
    var set: CardSet? { model.cardSet(card.setID) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    header
                    chips("Estado", Condition.allCases, \.condition, label: { $0.rawValue }, caption: draft.condition.displayName)
                    chips("Variante", Variant.allCases, \.variant, label: { $0.displayName })
                    chips("Graduação", Grade.allCases, \.grade, label: { $0.displayName })
                    chips("Idioma", CardLanguage.allCases, \.language, label: { $0.displayName })
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("QUANTIDADE").font(.caption2.weight(.heavy)).foregroundStyle(.secondary)
                            Text(draft.quantity > 1 ? "\(draft.quantity - 1) vai para Repetidas" : "Sem repetidas").font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Stepper(value: $draft.quantity, in: 1...999) { Text("\(draft.quantity)").font(.headline.monospaced()) }.fixedSize()
                    }
                    actions
                    if card.priceUSD != nil { priceSection }
                }
                .padding(18)
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Fechar") { dismiss() } } }
            .onAppear {
                guard !loaded else { return }
                loaded = true
                draft = owned ?? OwnedCard(condition: model.data.settings.defaultCondition,
                                           variant: card.rarity.isFoil ? .holo : .normal,
                                           language: model.data.settings.defaultLanguage)
            }
            .confirmationDialog("Remover \(card.name)?", isPresented: $confirmRemove, titleVisibility: .visible) {
                Button("Remover do álbum", role: .destructive) {
                    model.change("\(card.name) removida do álbum") { $0.remove(card.id) }
                    dismiss()
                }
            } message: { Text("Sai do álbum com \(owned.map { $0.quantity > 1 ? "as \($0.quantity) cópias" : "a cópia" } ?? "a cópia") que você tem. Dá para desfazer logo depois.") }
        }
        .presentationDetents([.large])
    }

    var header: some View {
        HStack(alignment: .bottom, spacing: 16) {
            CardArt(card: card, large: true).frame(width: 130)
            VStack(alignment: .leading, spacing: 6) {
                Text(owned != nil ? "EDITAR CARTA" : "NOVA CARTA").font(.caption2.weight(.heavy)).foregroundStyle(.secondary)
                Text(card.name).font(.display(25))
                Text("\(set?.code ?? card.setID) \(card.number) · \(card.rarity.displayName)").font(.footnote.weight(.bold)).foregroundStyle(.secondary)
                HStack(spacing: 6) { EnergyBadge(type: card.type); Text(card.type.displayName).font(.footnote.weight(.bold)) }
                if !card.verified { Tag(text: "não verificada", color: Palette.gold) }
                if let v = Pricing.value(of: card, owned: draft) {
                    Text(Money.usd(v.unitUSD)).font(.title2.monospaced().weight(.bold))
                    if let br = model.priceBRL(v.unitUSD) { Text(br).font(.footnote.weight(.bold)).foregroundStyle(.secondary) }
                    Text(v.isEstimate ? "cada, estimado para este estado" : "cada, preço de mercado").font(.caption).foregroundStyle(.secondary)
                } else {
                    Text("Sem preço ainda").font(.headline).foregroundStyle(.secondary)
                }
            }
        }
    }

    func chips<T: Hashable>(_ title: String, _ options: [T], _ key: WritableKeyPath<OwnedCard, T>,
                            label: @escaping (T) -> String, caption: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(title.uppercased()).font(.caption2.weight(.heavy)).foregroundStyle(.secondary)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(options, id: \.self) { o in
                        let on = draft[keyPath: key] == o
                        Button(label(o)) { draft[keyPath: key] = o }
                            .font(.footnote.weight(.bold)).padding(.horizontal, 12).padding(.vertical, 7)
                            .background(Capsule().fill(on ? Color.primary : Color(.secondarySystemBackground)))
                            .foregroundStyle(on ? Color(.systemBackground) : .primary)
                            .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
            }
            if let c = caption { Text(c).font(.caption).foregroundStyle(.secondary) }
        }
    }

    var actions: some View {
        VStack(spacing: 8) {
            Button(owned != nil ? "Salvar alterações" : "Adicionar ao álbum") {
                if owned != nil { model.change("Alterações salvas") { $0.update(card.id, to: draft) } }
                else { model.change("\(card.name) entrou no álbum") { $0.add(card, set: set, copy: draft) } }
                dismiss()
            }
            .buttonStyle(AuthButtonStyle(fill: model.data.layout.theme.themeColors.0, text: .white))
            if owned != nil {
                Button("Remover do álbum", role: .destructive) { confirmRemove = true }
                    .buttonStyle(AuthButtonStyle(fill: Palette.bad.opacity(0.14), text: Palette.bad))
            } else {
                Button(model.data.wishlist.contains(card.id) ? "Tirar da lista de desejos" : "Quero esta (lista de desejos)") {
                    let had = model.data.wishlist.contains(card.id)
                    model.change(had ? "Removida da lista de desejos" : "Adicionada à lista de desejos") { $0.toggleWish(card, set: set) }
                }
                .buttonStyle(AuthButtonStyle(fill: Color(.secondarySystemBackground), text: .primary))
            }
        }
    }

    var priceSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("PREÇOS").font(.caption2.weight(.heavy)).foregroundStyle(.secondary)
            PriceTable(card: card)
            StoreList(card: card, setName: set?.name)
        }
    }
}

/// Tabela de preço por estado, com a fonte e a data.
struct PriceTable: View {
    @EnvironmentObject var model: AppModel
    var card: Card
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Pricing.conditionTable(for: card), id: \.label) { row in
                HStack { Text(row.label).font(.subheadline.weight(.semibold)); Spacer(); Text(Money.usd(row.usd)).font(.subheadline.monospaced().weight(.bold)) }
                    .padding(.vertical, 8)
                Divider()
            }
            if let eur = card.prices?.cardmarketTrendEUR {
                HStack { Text("Cardmarket (tendência)").font(.subheadline.weight(.semibold)); Spacer(); Text(Money.eur(eur)).font(.subheadline.monospaced().weight(.bold)) }.padding(.vertical, 8)
            }
            Text("Fonte: TCGplayer\(card.prices?.updatedAt.map { ", atualizado em \($0)" } ?? ""). LP, MP e graduadas são estimativas sobre o preço NM.")
                .font(.caption).foregroundStyle(.secondary).padding(.top, 4)
        }
        .padding(14).background(RoundedRectangle(cornerRadius: 18).fill(Color(.secondarySystemBackground)))
    }
}

/// Links para as lojas (abre a busca da carta em cada uma).
struct StoreList: View {
    @EnvironmentObject var model: AppModel
    var card: Card
    var setName: String?
    var body: some View {
        VStack(spacing: 0) {
            ForEach(StoreLinks.links(for: card, setName: setName, includeBrazil: model.data.settings.showBRL), id: \.name) { s in
                Link(destination: s.url) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) { Text(s.name).font(.subheadline.weight(.heavy)); if s.isBrazil { Tag(text: "BR", color: Palette.good) } }
                            Text(s.detail).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Image(systemName: "arrow.up.right.square").foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 10)
                }
                .foregroundStyle(.primary)
                Divider()
            }
            if !model.data.settings.showBRL {
                Text("Ative as lojas do Brasil em Perfil › Preços.").font(.caption).foregroundStyle(.secondary).padding(.top, 8).frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(14).background(RoundedRectangle(cornerRadius: 18).fill(Color(.secondarySystemBackground)))
    }
}
