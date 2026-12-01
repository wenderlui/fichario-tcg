import SwiftUI
import AuthenticationServices

struct LoginView: View {
    @EnvironmentObject var model: AppModel
    @EnvironmentObject var auth: AuthService
    @Environment(\.colorScheme) var scheme
    @State private var emailMode: EmailMode? = nil
    @State private var email = ""
    @State private var password = ""
    @State private var name = ""
    @State private var localError: String?
    @State private var info: String?

    enum EmailMode { case signIn, signUp }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                hero
                VStack(spacing: 10) {
                    if let mode = emailMode { emailForm(mode) } else { choices }
                    if let e = localError ?? auth.errorMessage, !e.isEmpty {
                        Text(e).font(.footnote.weight(.bold)).foregroundStyle(Palette.bad).multilineTextAlignment(.center)
                    }
                    if let i = info { Text(i).font(.footnote.weight(.bold)).foregroundStyle(Palette.good).multilineTextAlignment(.center) }
                    if !auth.isConfigured {
                        Text("O login com conta ainda não está configurado neste app. Siga o passo “Firebase” do README, ou use sem conta.")
                            .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    }
                }
                .padding(18)
                .background(RoundedRectangle(cornerRadius: 26).fill(Color(.systemBackground)).shadow(color: .black.opacity(0.15), radius: 20, y: 10))
                .padding(.horizontal, 16)
                .offset(y: -40)
            }
        }
        .background(Color(.systemGroupedBackground))
        .ignoresSafeArea(edges: .top)
        .disabled(auth.isWorking)
        .overlay { if auth.isWorking { Pokeball(size: 56, wobble: true) } }
    }

    var hero: some View {
        VStack(spacing: 14) {
            DexLens(size: 92)
            Text("Fichário TCG").font(.display(38))
            Text("Escaneie, organize e acompanhe o valor das suas cartas Pokémon.")
                .font(.subheadline.weight(.bold)).multilineTextAlignment(.center).opacity(0.9)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 24).padding(.top, 90).padding(.bottom, 70)
        .frame(maxWidth: .infinity)
        .background(LinearGradient(colors: [Palette.pokeballRed, Color(hex: 0xB21E2A)], startPoint: .top, endPoint: .bottom))
    }

    var choices: some View {
        VStack(spacing: 10) {
            Text("Entre para salvar sua coleção").font(.display(21, weight: .semibold)).padding(.bottom, 4)
            Button { Task { await auth.signInWithGoogle() } } label: {
                Label("Continuar com Google", systemImage: "g.circle.fill").frame(maxWidth: .infinity)
            }
            .buttonStyle(AuthButtonStyle(fill: .white, text: .black, border: true))

            SignInWithAppleButton(.continue) { auth.prepareApple($0) } onCompletion: { r in Task { await auth.finishApple(r) } }
                .signInWithAppleButtonStyle(scheme == .dark ? .white : .black)
                .frame(height: 50)
                .clipShape(RoundedRectangle(cornerRadius: 16))

            HStack { Rectangle().frame(height: 1).opacity(0.15); Text("ou").font(.caption.weight(.heavy)).foregroundStyle(.secondary); Rectangle().frame(height: 1).opacity(0.15) }
                .padding(.vertical, 4)

            Button { emailMode = .signIn; localError = nil } label: {
                Label("Entrar com e-mail", systemImage: "envelope.fill").frame(maxWidth: .infinity)
            }
            .buttonStyle(AuthButtonStyle(fill: Color(.secondarySystemBackground), text: .primary))

            Button("Usar sem conta") { model.guestMode = true }
                .font(.subheadline.weight(.heavy)).foregroundStyle(.secondary).underline().padding(.top, 6)
            Text("Sem conta, a coleção fica só neste aparelho. Você pode entrar depois e ela vai junto para a conta.")
                .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
    }

    func emailForm(_ mode: EmailMode) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(mode == .signUp ? "Criar conta" : "Entrar com e-mail").font(.display(21, weight: .semibold)).frame(maxWidth: .infinity)
            if mode == .signUp {
                TextField("Nome de treinador(a)", text: $name).textContentType(.nickname).fieldStyle()
            }
            TextField("E-mail", text: $email).textContentType(.emailAddress).keyboardType(.emailAddress)
                .textInputAutocapitalization(.never).autocorrectionDisabled().fieldStyle()
            SecureField("Senha (pelo menos 6 caracteres)", text: $password)
                .textContentType(mode == .signUp ? .newPassword : .password).fieldStyle()
            Button(mode == .signUp ? "Criar conta" : "Entrar") { submit(mode) }
                .buttonStyle(AuthButtonStyle(fill: Palette.pokeballRed, text: .white)).padding(.top, 4)
            HStack {
                Button(mode == .signUp ? "Já tenho conta" : "Criar conta") { emailMode = mode == .signUp ? .signIn : .signUp; localError = nil }
                Spacer()
                if mode == .signIn {
                    Button("Esqueci a senha") {
                        guard valid(email) else { localError = "Digite seu e-mail acima para receber o link."; return }
                        Task { if await auth.resetPassword(email: email) { info = "Enviamos um link para \(email) criar uma senha nova." } }
                    }
                }
            }
            .font(.footnote.weight(.heavy))
            Button("Voltar") { emailMode = nil; localError = nil }.font(.subheadline.weight(.heavy)).foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.top, 4)
        }
    }

    func valid(_ e: String) -> Bool { e.range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) != nil }

    func submit(_ mode: EmailMode) {
        info = nil
        guard valid(email) else { localError = "Digite um e-mail válido, como voce@exemplo.com."; return }
        guard password.count >= 6 else { localError = "A senha precisa ter pelo menos 6 caracteres."; return }
        localError = nil
        Task {
            if mode == .signUp { await auth.signUp(email: email, password: password, name: name.trimmingCharacters(in: .whitespaces)) }
            else { await auth.signIn(email: email, password: password) }
        }
    }
}

struct AuthButtonStyle: ButtonStyle {
    var fill: Color
    var text: Color
    var border = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.heavy))
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(RoundedRectangle(cornerRadius: 16).fill(fill))
            .overlay { if border { RoundedRectangle(cornerRadius: 16).stroke(Color.black.opacity(0.15), lineWidth: 1.5) } }
            .foregroundStyle(text)
            .opacity(configuration.isPressed ? 0.8 : 1)
    }
}

extension View {
    func fieldStyle() -> some View {
        padding(12).background(RoundedRectangle(cornerRadius: 14).fill(Color(.secondarySystemBackground)))
    }
}
