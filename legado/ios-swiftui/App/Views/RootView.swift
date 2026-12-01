import SwiftUI

enum AppTab: Hashable { case album, prices, trades, profile }

struct RootView: View {
    @EnvironmentObject var model: AppModel
    /// Observado para a tela de entrada aparecer e sumir quando a conta muda.
    @EnvironmentObject var auth: AuthService
    @State private var tab: AppTab = .album
    @State private var scanning = false
    @State private var personalizing = false

    var body: some View {
        ZStack(alignment: .bottom) {
            Group {
                switch tab {
                case .album: NavigationStack { AlbumView(personalizing: $personalizing) }
                case .prices: NavigationStack { PricesView() }
                case .trades: NavigationStack { TradesView() }
                case .profile: NavigationStack { ProfileView(personalizing: $personalizing) }
                }
            }
            .safeAreaInset(edge: .bottom) { Color.clear.frame(height: 64) }
            .fullScreenCover(isPresented: Binding(get: { model.showLogin }, set: { _ in })) { LoginView() }

            TabBar(tab: $tab, scan: { scanning = true })

            if let t = model.toast {
                ToastView(toast: t).padding(.bottom, 100).transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.spring(duration: 0.3), value: model.toast)
        .tint(model.data.layout.theme.themeColors.0)
        .fullScreenCover(isPresented: $scanning) { ScannerView() }
        .sheet(isPresented: $personalizing) { PersonalizeSheet() }
    }
}

struct TabBar: View {
    @Binding var tab: AppTab
    var scan: () -> Void

    var body: some View {
        HStack(alignment: .bottom) {
            item(.album, "Álbum", "square.grid.2x2.fill")
            item(.prices, "Preços", "chart.line.uptrend.xyaxis")
            Button(action: scan) {
                VStack(spacing: 3) {
                    Pokeball(size: 62).shadow(color: .black.opacity(0.35), radius: 8, y: 4)
                    Text("Escanear").font(.caption2.weight(.heavy)).foregroundStyle(.secondary)
                }
            }
            .frame(maxWidth: .infinity)
            .offset(y: -10)
            .accessibilityLabel("Escanear carta")
            item(.trades, "Trocas", "arrow.left.arrow.right")
            item(.profile, "Perfil", "person.crop.circle")
        }
        .padding(.horizontal, 8)
        .padding(.top, 8)
        .background(.ultraThinMaterial, ignoresSafeAreaEdges: .bottom)
        .overlay(alignment: .top) { Divider() }
    }

    func item(_ t: AppTab, _ label: String, _ icon: String) -> some View {
        Button { tab = t } label: {
            VStack(spacing: 3) {
                Image(systemName: icon).font(.system(size: 21, weight: .semibold))
                Text(label).font(.caption2.weight(.heavy))
            }
            .frame(maxWidth: .infinity)
            .foregroundStyle(tab == t ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
        }
        .accessibilityAddTraits(tab == t ? .isSelected : [])
    }
}

struct ToastView: View {
    @EnvironmentObject var model: AppModel
    var toast: AppModel.Toast
    var body: some View {
        HStack(spacing: 12) {
            Text(toast.text).font(.subheadline.weight(.bold))
            if toast.canUndo {
                Button("Desfazer") { model.undoLast() }.font(.subheadline.weight(.black)).foregroundStyle(Color(hex: 0xFFD43B))
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 11)
        .background(Capsule().fill(Palette.ink))
        .foregroundStyle(.white)
    }
}

/// Selo do salvamento ("Salvo na nuvem", "Só neste aparelho"...).
struct SyncPill: View {
    @EnvironmentObject var model: AppModel
    var body: some View {
        switch (model.signedIn, model.syncState) {
        case (false, _): Pill(text: "Só neste aparelho", dot: Color(hex: 0xC9CED8))
        case (true, .saving): Pill(text: "Salvando…", dot: Color(hex: 0xFFD43B))
        case (true, .failed): Pill(text: "Falha ao salvar", dot: Color(hex: 0xFF8A8A))
        default: Pill(text: "Salvo na nuvem", dot: Color(hex: 0x51CF66))
        }
    }
}
