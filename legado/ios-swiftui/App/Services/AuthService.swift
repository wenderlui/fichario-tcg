import Foundation
import SwiftUI
import AuthenticationServices
import CryptoKit
import FirebaseCore
import FirebaseAuth
import GoogleSignIn

/// Conta do usuário: Google, Apple ou e-mail, pelo Firebase Auth.
@MainActor
final class AuthService: ObservableObject {
    struct Account: Equatable {
        var uid: String
        var email: String?
        var name: String?
        var provider: String
    }

    @Published private(set) var account: Account?
    @Published var errorMessage: String?
    @Published var isWorking = false

    /// `false` quando o arquivo GoogleService-Info.plist ainda não foi adicionado ao projeto.
    let isConfigured: Bool
    private var listener: AuthStateDidChangeListenerHandle?
    private var appleNonce: String?

    init() {
        isConfigured = FirebaseApp.app() != nil
        guard isConfigured else { return }
        listener = Auth.auth().addStateDidChangeListener { [weak self] _, user in
            Task { @MainActor in self?.account = user.map(AuthService.makeAccount) }
        }
    }

    private static func makeAccount(_ u: User) -> Account {
        let provider = u.providerData.first?.providerID ?? "password"
        let label: String
        switch provider {
        case "google.com": label = "Google"
        case "apple.com": label = "Apple"
        default: label = "E-mail"
        }
        return Account(uid: u.uid, email: u.email, name: u.displayName, provider: label)
    }

    private func run(_ work: () async throws -> Void) async {
        guard isConfigured else { errorMessage = "O login ainda não foi configurado neste app (falta o arquivo do Firebase)."; return }
        isWorking = true; errorMessage = nil
        defer { isWorking = false }
        do { try await work() } catch { errorMessage = AuthService.message(for: error) }
    }

    // MARK: Google

    func signInWithGoogle() async {
        await run {
            guard let clientID = FirebaseApp.app()?.options.clientID else { throw AuthMessage("Falta o clientID do Google no Firebase.") }
            GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientID)
            guard let root = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first?.rootViewController
            else { throw AuthMessage("Não consegui abrir a tela do Google.") }
            let result = try await GIDSignIn.sharedInstance.signIn(withPresenting: root)
            guard let idToken = result.user.idToken?.tokenString else { throw AuthMessage("O Google não devolveu o token de login.") }
            let credential = GoogleAuthProvider.credential(withIDToken: idToken, accessToken: result.user.accessToken.tokenString)
            _ = try await Auth.auth().signIn(with: credential)
        }
    }

    // MARK: Apple

    /// Chamado pelo botão "Entrar com Apple" antes de abrir a janela da Apple.
    func prepareApple(_ request: ASAuthorizationAppleIDRequest) {
        let nonce = AuthService.randomNonce()
        appleNonce = nonce
        request.requestedScopes = [.fullName, .email]
        request.nonce = AuthService.sha256(nonce)
    }

    func finishApple(_ result: Result<ASAuthorization, Error>) async {
        await run {
            switch result {
            case .failure(let error):
                if (error as? ASAuthorizationError)?.code == .canceled { return }
                throw error
            case .success(let auth):
                guard let cred = auth.credential as? ASAuthorizationAppleIDCredential,
                      let tokenData = cred.identityToken, let token = String(data: tokenData, encoding: .utf8),
                      let nonce = appleNonce else { throw AuthMessage("A Apple não devolveu o token de login.") }
                let credential = OAuthProvider.appleCredential(withIDToken: token, rawNonce: nonce, fullName: cred.fullName)
                _ = try await Auth.auth().signIn(with: credential)
            }
        }
    }

    // MARK: E-mail

    func signIn(email: String, password: String) async {
        await run { _ = try await Auth.auth().signIn(withEmail: email, password: password) }
    }

    func signUp(email: String, password: String, name: String) async {
        await run {
            let r = try await Auth.auth().createUser(withEmail: email, password: password)
            if !name.isEmpty {
                let change = r.user.createProfileChangeRequest()
                change.displayName = name
                try await change.commitChanges()
                account = AuthService.makeAccount(r.user)
            }
        }
    }

    func resetPassword(email: String) async -> Bool {
        var ok = false
        await run { try await Auth.auth().sendPasswordReset(withEmail: email); ok = true }
        return ok
    }

    // MARK: Sair e excluir

    func signOut() {
        guard isConfigured else { return }
        GIDSignIn.sharedInstance.signOut()
        try? Auth.auth().signOut()
    }

    /// Exclui a conta. O Firebase pode pedir para entrar de novo antes (login recente).
    func deleteAccount() async -> Bool {
        var ok = false
        await run { try await Auth.auth().currentUser?.delete(); ok = true }
        return ok
    }

    func idToken() async -> String? {
        try? await Auth.auth().currentUser?.getIDToken()
    }

    // MARK: Auxiliares

    struct AuthMessage: LocalizedError { var text: String; init(_ t: String) { text = t }; var errorDescription: String? { text } }

    static func message(for error: Error) -> String {
        if let m = error as? AuthMessage { return m.text }
        let ns = error as NSError
        switch AuthErrorCode(rawValue: ns.code) {
        case .wrongPassword?, .invalidCredential?: return "E-mail ou senha incorretos."
        case .invalidEmail?: return "Esse e-mail não parece válido."
        case .emailAlreadyInUse?: return "Já existe uma conta com esse e-mail. Toque em Entrar."
        case .weakPassword?: return "A senha precisa ter pelo menos 6 caracteres."
        case .userNotFound?: return "Não achei uma conta com esse e-mail."
        case .networkError?: return "Sem internet. Tente de novo quando estiver conectado."
        case .requiresRecentLogin?: return "Por segurança, saia e entre de novo antes de excluir a conta."
        case .accountExistsWithDifferentCredential?: return "Esse e-mail já usa outro jeito de entrar (Google, Apple ou senha)."
        default:
            if ns.domain == "com.google.GIDSignIn", ns.code == -5 { return "" }   // cancelado pelo usuário
            return ns.localizedDescription
        }
    }

    static func randomNonce(length: Int = 32) -> String {
        let chars = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._")
        var bytes = [UInt8](repeating: 0, count: length)
        _ = SecRandomCopyBytes(kSecRandomDefault, length, &bytes)
        return String(bytes.map { chars[Int($0) % chars.count] })
    }

    static func sha256(_ s: String) -> String {
        SHA256.hash(data: Data(s.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}
