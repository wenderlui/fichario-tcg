import SwiftUI

/// Lista de desejos, repetidas para trocar e o que falta nas coleções abertas.
struct TradesView: View {
    @EnvironmentObject var model: AppModel
    enum Segment: String, CaseIterable { case want = "Quero", dup = "Repetidas", missing = "Faltam" }
    @State private var seg: Segment = .want
    @State private var openCard: Card?

    var body: some View {
        let want = model.data.wishlistCards
        let dups = model.data.duplicates
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                DexHeader {
                    HStack {
                        DexLens(); Spacer()
                        ShareLink(item: model.data.shareListText()) {
                            Image(systemName: "square.and.arrow.up").font(.headline).padding(9).background(RoundedRectangle(cornerRadius: 12).fill(.white.opacity(0.18)))
                        }
                        .foregroundStyle(.white)
                        .accessibilityLabel("Compartilhar lista")
                    }
                    Text("Desejos e trocas").font(.display(31)).padding(.top, 4)
                    Text("O que você quer e o que tem sobrando").font(.subheadline.weight(.bold)).opacity(0.88)
                }
                VStack(alignment: .leading, spacing: 12) {
                    Picker("Lista", selection: $seg) {
                        Text("Quero · \(want.count)").tag(Segment.want)
                        Text("Repetidas · \(dups.reduce(0) { $0 + $1.extra })").tag(Segment.dup)
                        Text("Faltam").tag(Segment.missing)
                    }
                    .pickerStyle(.segmented)
                    switch seg {
                    case .want:
                        if want.isEmpty { empty("Nenhuma carta na lista. Abra uma carta que falta e toque em “Quero esta”.") }
                        ForEach(want) { c in
                            row(c, trailing: model.price(c.priceUSD)) {
                                model.change("Removida da lista de desejos") { $0.toggleWish(c, set: nil) }
                            }
                        }
                        if !want.isEmpty {
                            Text("Total da lista: \(Money.usd(want.compactMap(\.priceUSD).reduce(0, +))).").font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
                        }
                    case .dup:
                        if dups.isEmpty { empty("Você não tem repetidas.") }
                        ForEach(dups, id: \.card.id) { d in
                            row(d.card, trailing: "×\(d.extra)") { model.change("Uma \(d.card.name) a menos") { $0.removeOneDuplicate(d.card.id) } }
                        }
                        if !dups.isEmpty { Text("O × tira uma repetida. Toque na carta para mudar a quantidade.").font(.footnote).foregroundStyle(.secondary) }
                    case .missing:
                        let missing = model.data.followedSets.flatMap { id in (model.setCards[id] ?? []).filter { model.data.owned[$0.id] == nil } }
                        if missing.isEmpty { empty("Abra uma coleção no Álbum para ver aqui o que falta nela.") }
                        ForEach(missing.prefix(60)) { c in row(c, trailing: model.price(c.priceUSD), remove: nil) }
                        if !missing.isEmpty {
                            Text("Completar custaria cerca de \(Money.usd(missing.compactMap(\.priceUSD).reduce(0, +))).").font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
                        }
                    }
                    ShareLink(item: model.data.shareListText()) {
                        Label("Copiar lista para mandar a um amigo", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(AuthButtonStyle(fill: Color(.secondarySystemBackground), text: .primary))
                }
                .padding(.horizontal, 18)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationBarHidden(true)
        .sheet(item: $openCard) { CardDetailSheet(card: $0) }
    }

    func empty(_ t: String) -> some View {
        Text(t).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.vertical, 24)
    }

    func row(_ c: Card, trailing: String, remove: (() -> Void)?) -> some View {
        HStack {
            Button { openCard = c } label: {
                CardRow(card: c, subtitle: "\(model.cardSet(c.setID)?.code ?? "") \(c.number) · \(c.rarity.displayName)") {
                    Text(trailing).font(.subheadline.monospaced().weight(.bold))
                }
            }
            .buttonStyle(.plain)
            if let remove {
                Button(action: remove) { Image(systemName: "xmark").font(.caption.weight(.black)).frame(width: 30, height: 30).background(Circle().fill(Color(.tertiarySystemFill))) }
                    .foregroundStyle(.secondary).accessibilityLabel("Remover \(c.name)")
            }
        }
        .padding(10).background(RoundedRectangle(cornerRadius: 16).fill(Color(.systemBackground)))
    }
}
