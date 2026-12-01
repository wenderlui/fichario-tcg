import Foundation
import Security

/// Salva a coleção num arquivo do app (um por conta, e um para quem usa sem conta).
enum LocalStore {
    static func url(for account: String?) -> URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let safe = (account ?? "convidado").filter { $0.isLetter || $0.isNumber }
        return dir.appendingPathComponent("fichario-\(safe.isEmpty ? "convidado" : safe).json")
    }

    static func load(account: String?) -> AppData? {
        guard let data = try? Data(contentsOf: url(for: account)) else { return nil }
        return try? AppData.decode(data)
    }

    static func save(_ appData: AppData, account: String?) {
        guard let data = try? appData.encoded() else { return }
        try? data.write(to: url(for: account), options: [.atomic, .completeFileProtection])
    }

    static func delete(account: String?) {
        try? FileManager.default.removeItem(at: url(for: account))
    }
}

/// Guarda segredos (a chave da API do Claude) no Keychain do iPhone.
enum Keychain {
    static let service = "com.wenderlui.fichario"

    static func set(_ value: String, for key: String) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                   kSecAttrService as String: service, kSecAttrAccount as String: key]
        SecItemDelete(base as CFDictionary)
        guard !value.isEmpty else { return }
        var add = base
        add[kSecValueData as String] = Data(value.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    static func get(_ key: String) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: key, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
}
