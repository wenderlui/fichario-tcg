import Foundation
import FirebaseFirestore

/// Salva a coleção na conta do usuário, no Firestore: documento `users/{uid}`.
/// A coleção vai como um texto JSON (campo `stateJSON`), o que evita conversões e cabe
/// folgado no limite de 1 MB por documento.
@MainActor
final class CloudSync {
    enum State: Equatable { case off, saving, saved, failed(String) }

    var onStateChange: ((State) -> Void)?
    private var pending: Task<Void, Never>?

    private func doc(_ uid: String) -> DocumentReference {
        Firestore.firestore().collection("users").document(uid)
    }

    /// Baixa a coleção salva na conta (nil se a conta ainda não tem nada).
    func load(uid: String) async throws -> AppData? {
        let snap = try await doc(uid).getDocument()
        guard let json = snap.data()?["stateJSON"] as? String else { return nil }
        return try AppData.decode(Data(json.utf8))
    }

    /// Agenda o envio: várias mudanças seguidas viram um envio só.
    func schedule(_ data: AppData, uid: String, delay: Double = 1.0) {
        pending?.cancel()
        onStateChange?(.saving)
        pending = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            guard !Task.isCancelled else { return }
            await self?.push(data, uid: uid)
        }
    }

    func push(_ data: AppData, uid: String) async {
        do {
            let json = String(decoding: try data.encoded(), as: UTF8.self)
            try await doc(uid).setData(["stateJSON": json, "version": AppData.currentVersion,
                                        "updatedAt": FieldValue.serverTimestamp()], merge: true)
            onStateChange?(.saved)
        } catch {
            onStateChange?(.failed(error.localizedDescription))
        }
    }

    func delete(uid: String) async throws {
        pending?.cancel()
        try await doc(uid).delete()
    }
}
