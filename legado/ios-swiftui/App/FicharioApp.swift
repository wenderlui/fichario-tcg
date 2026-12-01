import SwiftUI
import FirebaseCore
import GoogleSignIn

@main
struct FicharioApp: App {
    @StateObject private var auth: AuthService
    @StateObject private var model: AppModel

    init() {
        // Sem o arquivo do Firebase o app abre normalmente, só sem login em conta.
        if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            FirebaseApp.configure()
        }
        let a = AuthService()
        _auth = StateObject(wrappedValue: a)
        _model = StateObject(wrappedValue: AppModel(auth: a))
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(model)
                .environmentObject(auth)
                .onOpenURL { GIDSignIn.sharedInstance.handle($0) }
        }
    }
}
