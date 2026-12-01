import SwiftUI

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

/// Cores do app. O topo vermelho de Pokédex muda conforme o tema (tipo de energia).
enum Palette {
    static let pokeballRed = Color(hex: 0xDC2F3A)
    static let ink = Color(hex: 0x16171C)
    static let lens = Color(hex: 0x2A8FE6)
    static let lcd = Color(hex: 0x0F2B25)
    static let lcdText = Color(hex: 0x7DF0B6)
    static let lcdDim = Color(hex: 0x3E8C6C)
    static let gold = Color(hex: 0xC9921B)
    static let good = Color(hex: 0x1C8A57)
    static let bad = Color(hex: 0xC8332D)
    static let frameA = Color(hex: 0xF8DC57)
    static let frameB = Color(hex: 0xE4B11F)
}

extension EnergyType {
    /// Cor do tipo (cartas, emblemas).
    var color: Color {
        switch self {
        case .fire: return Color(hex: 0xE25B32)
        case .water: return Color(hex: 0x3383D6)
        case .grass: return Color(hex: 0x4C9A47)
        case .lightning: return Color(hex: 0xE0A90E)
        case .psychic: return Color(hex: 0x9455C2)
        case .fighting: return Color(hex: 0xB86A37)
        case .dark: return Color(hex: 0x3F4459)
        case .metal: return Color(hex: 0x7A8794)
        case .dragon: return Color(hex: 0x6B5BC9)
        case .fairy: return Color(hex: 0xD86BA8)
        case .colorless: return Color(hex: 0x9097A3)
        }
    }

    /// Cores do topo do app quando este tipo é o tema.
    var themeColors: (Color, Color) {
        switch self {
        case .fire: return (Color(hex: 0xDC2F3A), Color(hex: 0xB21E2A))
        case .water: return (Color(hex: 0x2C72D6), Color(hex: 0x1B4FA0))
        case .grass: return (Color(hex: 0x2C9450), Color(hex: 0x1D6B37))
        case .lightning: return (Color(hex: 0xC98A0A), Color(hex: 0x8F6200))
        case .psychic: return (Color(hex: 0x8A47BF), Color(hex: 0x62308E))
        case .dark: return (Color(hex: 0x3A3F55), Color(hex: 0x23263A))
        case .fighting: return (Color(hex: 0xB4602F), Color(hex: 0x86421C))
        case .metal: return (Color(hex: 0x5F6B78), Color(hex: 0x414A55))
        case .dragon: return (Color(hex: 0x5B4BB8), Color(hex: 0x3D3185))
        case .fairy: return (Color(hex: 0xC2508F), Color(hex: 0x913766))
        case .colorless: return (Color(hex: 0x6D7584), Color(hex: 0x4C5361))
        }
    }

    /// Símbolo do SF Symbols usado como emblema do tipo.
    var symbol: String {
        switch self {
        case .fire: return "flame.fill"
        case .water: return "drop.fill"
        case .grass: return "leaf.fill"
        case .lightning: return "bolt.fill"
        case .psychic: return "eye.fill"
        case .fighting: return "hexagon.fill"
        case .dark: return "moon.fill"
        case .metal: return "shield.fill"
        case .dragon: return "tornado"
        case .fairy: return "sparkle"
        case .colorless: return "star.fill"
        }
    }
}

/// Fonte arredondada, no espírito de jogo.
extension Font {
    static func display(_ size: CGFloat, weight: Font.Weight = .bold) -> Font { .system(size: size, weight: weight, design: .rounded) }
    static func lcd(_ size: CGFloat) -> Font { .system(size: size, weight: .medium, design: .monospaced) }
}

/// Lente azul + LEDs do topo da Pokédex.
struct DexLens: View {
    var size: CGFloat = 46
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Circle()
                .fill(RadialGradient(colors: [Color(hex: 0xE2F8FF), Color(hex: 0x7FD0FF), Palette.lens, Color(hex: 0x0F4FA6)],
                                     center: UnitPoint(x: 0.34, y: 0.32), startRadius: 0, endRadius: size * 0.6))
                .frame(width: size, height: size)
                .overlay(Circle().stroke(.white, lineWidth: size * 0.08))
                .shadow(color: Color(hex: 0x6EC8FF).opacity(0.6), radius: 8)
            HStack(spacing: 6) {
                ForEach([Color(hex: 0xFF6B6B), Color(hex: 0xFFD43B), Color(hex: 0x51CF66)], id: \.self) { c in
                    Circle().fill(c).frame(width: 11, height: 11).overlay(Circle().stroke(.black.opacity(0.25), lineWidth: 2))
                }
            }
            .padding(.top, 4)
        }
        .accessibilityHidden(true)
    }
}

/// Topo vermelho (ou da cor do tema) de cada tela.
struct DexHeader<Content: View>: View {
    @EnvironmentObject var model: AppModel
    var content: Content
    init(@ViewBuilder content: () -> Content) { self.content = content() }

    var body: some View {
        let (top, deep) = model.data.layout.theme.themeColors
        VStack(alignment: .leading, spacing: 10) { content }
            .padding(.horizontal, 18)
            .padding(.top, 8)
            .padding(.bottom, 20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .foregroundStyle(.white)
            .background(
                LinearGradient(colors: [top, top, deep], startPoint: .top, endPoint: .bottom)
                    .overlay(alignment: .topTrailing) {
                        Circle().stroke(.white.opacity(0.09), lineWidth: 16).frame(width: 210, height: 210).offset(x: 60, y: -30)
                    }
                    .clipShape(UnevenRoundedRectangle(bottomLeadingRadius: 30, bottomTrailingRadius: 30))
                    .ignoresSafeArea(edges: .top)
            )
    }
}

/// Visor de LCD verde da Pokédex.
struct LCDPanel<Content: View>: View {
    var content: Content
    init(@ViewBuilder content: () -> Content) { self.content = content() }
    var body: some View {
        VStack(alignment: .leading, spacing: 4) { content }
            .font(.lcd(15))
            .foregroundStyle(Palette.lcdText)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 11).fill(Palette.lcd))
            .padding(6)
            .background(RoundedRectangle(cornerRadius: 16).fill(Color(hex: 0xE9EBEF)))
    }
}

/// Pokébola desenhada (botão de escanear e indicador de carregamento).
struct Pokeball: View {
    var size: CGFloat = 64
    var wobble = false
    @State private var angle: Double = 0
    var body: some View {
        ZStack {
            Circle().fill(.white)
            // Metade de cima vermelha.
            Circle().fill(Palette.pokeballRed).mask(VStack(spacing: 0) { Rectangle(); Color.clear })
            Rectangle().fill(Palette.ink).frame(height: size * 0.1)
            Circle().fill(.white).frame(width: size * 0.34).overlay(Circle().stroke(Palette.ink, lineWidth: size * 0.07))
            Circle().stroke(Palette.ink, lineWidth: size * 0.055)
        }
        .frame(width: size, height: size)
        .rotationEffect(.degrees(angle))
        .onAppear {
            guard wobble else { return }
            withAnimation(.easeInOut(duration: 0.35).repeatForever(autoreverses: true)) { angle = 12 }
        }
        .accessibilityHidden(true)
    }
}

/// Selo pequeno de estado ("Salvo na nuvem").
struct Pill: View {
    var text: String
    var dot: Color = .green
    var body: some View {
        HStack(spacing: 5) {
            Circle().fill(dot).frame(width: 7, height: 7)
            Text(text).font(.caption.weight(.heavy))
        }
        .padding(.horizontal, 8).padding(.vertical, 4)
        .background(Capsule().fill(.black.opacity(0.2)))
        .foregroundStyle(.white)
    }
}

struct SectionTitle: View {
    var title: String
    var trailing: String? = nil
    var body: some View {
        HStack {
            Text(title).font(.display(20, weight: .semibold))
            Spacer()
            if let t = trailing { Text(t).font(.footnote.weight(.bold)).foregroundStyle(.secondary) }
        }
        .padding(.top, 20).padding(.bottom, 6)
    }
}

/// Barra de progresso verde, como a barra de HP.
struct HPBar: View {
    var progress: Double
    var height: CGFloat = 8
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.secondary.opacity(0.18))
                Capsule().fill(LinearGradient(colors: [Color(hex: 0x3CC56B), Color(hex: 0x7BE08F)], startPoint: .leading, endPoint: .trailing))
                    .frame(width: max(height, g.size.width * min(1, max(0, progress))))
            }
        }
        .frame(height: height)
        .accessibilityLabel("\(Int(progress * 100)) por cento")
    }
}
