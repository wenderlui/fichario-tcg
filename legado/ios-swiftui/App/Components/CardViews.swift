import SwiftUI

/// Imagem da carta. Mostra a imagem oficial quando existe; senão, uma carta desenhada
/// com a moldura amarela de TCG e o emblema do tipo.
struct CardArt: View {
    var card: Card
    var large = false

    var body: some View {
        Group {
            if let url = large ? (card.imageLarge ?? card.imageSmall) : card.imageSmall {
                AsyncImage(url: url, transaction: Transaction(animation: .easeOut(duration: 0.2))) { phase in
                    switch phase {
                    case .success(let img): img.resizable().scaledToFit()
                    default: DrawnCard(card: card)
                    }
                }
            } else {
                DrawnCard(card: card)
            }
        }
        .aspectRatio(63.0 / 88.0, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: large ? 14 : 6, style: .continuous))
        .shadow(color: .black.opacity(large ? 0.35 : 0.15), radius: large ? 14 : 1, y: large ? 8 : 1)
        .accessibilityLabel("\(card.name), \(card.number), \(card.rarity.displayName)")
    }
}

/// Carta desenhada (enquanto a imagem carrega, ou para cartas fora do catálogo).
struct DrawnCard: View {
    var card: Card
    var body: some View {
        GeometryReader { g in
            let w = g.size.width
            let full = card.rarity == .illustrationRare || card.rarity == .specialIllustrationRare
            let gold = card.rarity == .hyperRare
            ZStack {
                RoundedRectangle(cornerRadius: w * 0.06)
                    .fill(gold ? LinearGradient(colors: [Color(hex: 0xF7DE86), Color(hex: 0xC08A1C)], startPoint: .topLeading, endPoint: .bottomTrailing)
                               : full ? LinearGradient(colors: [Color(hex: 0xECEEF3), Color(hex: 0xBFC5D0)], startPoint: .topLeading, endPoint: .bottomTrailing)
                               : LinearGradient(colors: [Palette.frameA, Palette.frameB], startPoint: .topLeading, endPoint: .bottomTrailing))
                VStack(spacing: w * 0.03) {
                    HStack {
                        Text(card.name).font(.system(size: w * 0.1, weight: .black)).lineLimit(1).minimumScaleFactor(0.6)
                        Spacer(minLength: 2)
                        Image(systemName: card.type.symbol).font(.system(size: w * 0.07, weight: .bold))
                            .foregroundStyle(.white).padding(w * 0.02).background(Circle().fill(card.type.color))
                    }
                    ZStack {
                        RoundedRectangle(cornerRadius: w * 0.02)
                            .fill(RadialGradient(colors: [.white, card.type.color.opacity(0.6), card.type.color], center: .top, startRadius: 0, endRadius: w))
                        Image(systemName: card.type.symbol).font(.system(size: w * 0.3, weight: .bold)).foregroundStyle(.white.opacity(0.9))
                    }
                    .frame(height: w * 0.62)
                    Spacer(minLength: 0)
                    HStack {
                        Text(card.number).font(.system(size: w * 0.06, weight: .bold, design: .monospaced))
                        Spacer()
                        Text(card.rarity.symbol).font(.system(size: w * 0.06, weight: .bold, design: .monospaced))
                    }
                }
                .foregroundStyle(full ? .white : Color(hex: 0x1B1C22))
                .padding(w * 0.07)
                .background(RoundedRectangle(cornerRadius: w * 0.04).fill(
                    LinearGradient(colors: [card.type.color.opacity(full ? 0.9 : 0.3), card.type.color.opacity(full ? 1 : 0.6)], startPoint: .top, endPoint: .bottom))
                    .padding(w * 0.05))
            }
        }
        .aspectRatio(63.0 / 88.0, contentMode: .fit)
    }
}

/// Bolso vazio do fichário (carta que falta).
struct EmptyPocket: View {
    var card: Card
    var body: some View {
        RoundedRectangle(cornerRadius: 7)
            .strokeBorder(style: StrokeStyle(lineWidth: 1.5, dash: [5, 4]))
            .foregroundStyle(.secondary.opacity(0.6))
            .aspectRatio(63.0 / 88.0, contentMode: .fit)
            .overlay {
                VStack(spacing: 4) {
                    Text(card.number).font(.caption2.monospaced().weight(.bold))
                    Spacer()
                    Image(systemName: card.type.symbol).font(.title3).opacity(0.35)
                    Spacer()
                    Text(card.name).font(.system(size: 10, weight: .bold)).multilineTextAlignment(.center).lineLimit(2)
                }
                .foregroundStyle(.secondary)
                .padding(6)
            }
            .accessibilityLabel("\(card.name), \(card.number), falta")
    }
}

/// Página do fichário com 9 (3×3) ou 16 (4×4) bolsos.
struct BinderPages<Pocket: View>: View {
    var cards: [Card]
    var columns: Int
    var showRange: Bool
    @ViewBuilder var pocket: (Card) -> Pocket

    var body: some View {
        let per = columns * columns
        let pages = stride(from: 0, to: cards.count, by: per).map { Array(cards[$0..<min($0 + per, cards.count)]) }
        LazyVStack(spacing: 14) {
            ForEach(Array(pages.enumerated()), id: \.offset) { i, page in
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("PÁGINA \(i + 1)")
                        Spacer()
                        Text(showRange ? "\(page.first!.number)–\(page.last!.number)" : "\(page.count) cartas")
                    }
                    .font(.caption2.weight(.heavy)).foregroundStyle(.secondary)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 9), count: columns), spacing: 9) {
                        ForEach(page) { c in pocket(c) }
                    }
                }
                .padding(12)
                .background(RoundedRectangle(cornerRadius: 22).fill(Color(.secondarySystemBackground)))
            }
        }
    }
}

/// Selo de energia pequeno.
struct EnergyBadge: View {
    var type: EnergyType
    var size: CGFloat = 20
    var body: some View {
        Image(systemName: type.symbol).font(.system(size: size * 0.55, weight: .bold)).foregroundStyle(.white)
            .frame(width: size, height: size).background(Circle().fill(type.color))
            .accessibilityLabel(type.displayName)
    }
}

/// Linha de lista com a carta pequena.
struct CardRow<Trailing: View>: View {
    var card: Card
    var subtitle: String
    @ViewBuilder var trailing: () -> Trailing
    var body: some View {
        HStack(spacing: 12) {
            CardArt(card: card).frame(width: 44)
            VStack(alignment: .leading, spacing: 2) {
                Text(card.name).font(.subheadline.weight(.heavy))
                Text(subtitle).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
            }
            Spacer()
            trailing()
        }
    }
}
