import SwiftUI

struct ProfileView: View {
    @EnvironmentObject var model: AppModel
    @EnvironmentObject var auth: AuthService
    @Binding var personalizing: Bool
    @State private var editingProfile = false
    @State private var confirmLogout = false
    @State private var confirmDelete = false
    @State private var confirmReset = false
    @State private var showHistory = false
    @State private var showRequests = false
    @State private var keyField = ""

    var body: some View {
        let t = model.data.totals
        List {
            Section {
                HStack(spacing: 14) {
                    Image(systemName: model.data.profile.favoriteType.symbol).font(.title.weight(.bold)).foregroundStyle(.white)
                        .frame(width: 60, height: 60).background(Circle().fill(model.data.profile.favoriteType.color))
                        .overlay(Circle().stroke(.white, lineWidth: 4))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(model.data.profile.trainerName.isEmpty ? "Treinador(a)" : model.data.profile.trainerName).font(.display(22))
                        if let a = auth.account { Text("\(a.email ?? "Conta conectada") · \(a.provider)").font(.caption.weight(.bold)).foregroundStyle(.secondary) }
                        else { Text("Sem conta, só neste aparelho").font(.caption.weight(.bold)).foregroundStyle(.secondary) }
                        Text("\(t.copies) cartas · \(model.data.followedSets.count) coleções").font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button("Editar") { editingProfile = true }.font(.footnote.weight(.heavy))
                }
            }

            Section("Conta") {
                if auth.account != nil {
                    Button { Task { await model.syncNow() } } label: { row("Sincronizar agora", syncText) }
                    Button("Sair da conta") { confirmLogout = true }
                    Button("Excluir conta e dados na nuvem", role: .destructive) { confirmDelete = true }
                } else {
                    Button("Entrar ou criar conta") { model.guestMode = false }
                    Text("Com uma conta (Google, Apple ou e-mail), sua coleção fica salva na nuvem e volta em qualquer aparelho.").font(.caption).foregroundStyle(.secondary)
                }
            }

            Section("Personalização") {
                Button { personalizing = true } label: { Label("Personalizar com IA", systemImage: "sparkles") }
                Button { showHistory = true } label: { row("Versões anteriores", "\(model.data.layoutHistory.count)") }
                Button("Voltar ao padrão") { model.apply([.reset]) }
                Button { showRequests = true } label: { row("Sugestões anotadas", "\(model.data.featureRequests.count)") }
            }

            Section {
                row("Moeda principal", "US$ (mercado dos EUA)")
                Toggle("Mostrar preços do Brasil", isOn: binding(\.settings.showBRL))
                if model.data.settings.showBRL {
                    HStack {
                        Text("Cotação do dólar")
                        Spacer()
                        TextField("5,80", value: binding(\.settings.usdToBRL), format: .number.precision(.fractionLength(2)))
                            .keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 80)
                    }
                }
                Toggle("Alertas de preço", isOn: binding(\.settings.priceAlerts))
            } header: { Text("Preços") } footer: { Text("Com os preços do Brasil, o app mostra os valores em R$ e as lojas Liga Pokémon e Mercado Livre.") }

            Section("Cartas") {
                Picker("Estado padrão ao escanear", selection: binding(\.settings.defaultCondition)) {
                    ForEach(Condition.allCases, id: \.self) { Text("\($0.rawValue) · \($0.displayName)").tag($0) }
                }
                Picker("Idioma padrão", selection: binding(\.settings.defaultLanguage)) {
                    ForEach(CardLanguage.allCases, id: \.self) { Text($0.displayName).tag($0) }
                }
            }

            Section {
                if model.claudeProxyURL != nil {
                    Text("Este app usa um servidor próprio para o Claude. Nenhuma chave fica no aparelho.").font(.footnote)
                } else {
                    SecureField(model.claudeKey.isEmpty ? "sk-ant-…" : "Chave salva no Keychain", text: $keyField)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                    HStack {
                        Button("Salvar chave") { model.claudeKey = keyField; keyField = ""; model.show("Chave salva no Keychain") }.disabled(keyField.isEmpty)
                        Spacer()
                        if !model.claudeKey.isEmpty { Button("Apagar", role: .destructive) { model.claudeKey = ""; model.show("Chave apagada") } }
                    }
                }
            } header: { Text("Inteligência artificial") } footer: {
                Text("Usada para identificar cartas pela foto e para a personalização. Sem chave, a personalização funciona de forma mais simples, no próprio aparelho.")
            }

            Section("Dados") {
                ShareLink(item: model.data.csv(), preview: SharePreview("Fichário TCG.csv")) { Label("Exportar planilha (CSV)", systemImage: "tablecells") }
                Button("Apagar coleção", role: .destructive) { confirmReset = true }
            }

            Section {
                Text("Fichário TCG · versão 0.1. Pokémon é marca da Nintendo, Creatures e Game Freak. Este app não é oficial. Preços e imagens: pokemontcg.io.")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
        .navigationTitle("Perfil")
        .sheet(isPresented: $editingProfile) { EditProfileSheet() }
        .sheet(isPresented: $showHistory) { HistorySheet() }
        .sheet(isPresented: $showRequests) {
            NavigationStack {
                List(model.data.featureRequests.reversed(), id: \.self) { Text($0) }
                    .overlay { if model.data.featureRequests.isEmpty { Text("Nenhuma sugestão ainda.").foregroundStyle(.secondary) } }
                    .navigationTitle("Sugestões anotadas")
            }
            .presentationDetents([.medium, .large])
        }
        .confirmationDialog("Sair da conta?", isPresented: $confirmLogout, titleVisibility: .visible) {
            Button("Sair") { auth.signOut() }
        } message: { Text("Sua coleção continua salva na nuvem. Para ver de novo, é só entrar com a mesma conta.") }
        .confirmationDialog("Excluir conta?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Excluir conta e dados", role: .destructive) { Task { await model.deleteAccountAndData() } }
        } message: { Text("A coleção salva na nuvem é apagada para sempre. Isso não pode ser desfeito.") }
        .confirmationDialog("Apagar a coleção?", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Apagar tudo", role: .destructive) {
                model.change("Coleção apagada") { d in
                    let keep = (d.settings, d.profile, d.layout)
                    d = AppData(); d.settings = keep.0; d.profile = keep.1; d.layout = keep.2
                }
            }
        } message: { Text("Saem todas as cartas, coleções e desejos. Dá para desfazer logo depois.") }
    }

    var syncText: String {
        switch model.syncState {
        case .saving: return "Salvando…"
        case .failed: return "Falhou, toque para tentar"
        case .saved: return "Em dia"
        case .off: return ""
        }
    }

    func row(_ title: String, _ value: String) -> some View {
        HStack { Text(title).foregroundStyle(.primary); Spacer(); Text(value).foregroundStyle(.secondary) }
    }

    /// Liga um controle a um campo da coleção, salvando a cada mudança.
    func binding<T: Equatable>(_ key: WritableKeyPath<AppData, T>) -> Binding<T> {
        Binding(get: { model.data[keyPath: key] }, set: { v in model.change(undoable: false) { $0[keyPath: key] = v } })
    }
}

struct EditProfileSheet: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) var dismiss
    @State private var name = ""
    @State private var type: EnergyType = .fire

    var body: some View {
        NavigationStack {
            Form {
                Section("Nome de treinador(a)") { TextField("Ash, Misty…", text: $name) }
                Section("Tipo favorito (cor do avatar)") {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 10) {
                        ForEach(EnergyType.allCases, id: \.self) { t in
                            Button { type = t } label: {
                                Image(systemName: t.symbol).font(.title2).foregroundStyle(.white).frame(maxWidth: .infinity, minHeight: 56)
                                    .background(RoundedRectangle(cornerRadius: 14).fill(t.color))
                                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(type == t ? Color.primary : .clear, lineWidth: 3))
                            }
                            .buttonStyle(.plain).accessibilityLabel(t.displayName)
                        }
                    }
                }
            }
            .navigationTitle("Editar perfil")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Salvar") {
                        model.change("Perfil atualizado", undoable: false) {
                            $0.profile.trainerName = String(name.trimmingCharacters(in: .whitespaces).prefix(30)); $0.profile.favoriteType = type
                        }
                        dismiss()
                    }
                }
            }
            .onAppear { name = model.data.profile.trainerName; type = model.data.profile.favoriteType }
        }
    }
}

struct HistorySheet: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) var dismiss
    var body: some View {
        NavigationStack {
            List {
                ForEach(Array(model.data.layoutHistory.enumerated().reversed()), id: \.offset) { _, v in
                    HStack {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(v.savedAt.formatted(date: .abbreviated, time: .shortened)).font(.subheadline.weight(.heavy))
                            Text("Cor \(v.layout.theme.displayName) · \(v.layout.home.map(\.displayName).joined(separator: ", ")) · \(v.smartAlbums.count) álbum(ns)")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button("Restaurar") {
                            model.change("Versão restaurada") { Personalization.restore(v, into: &$0) }
                            dismiss()
                        }
                        .buttonStyle(.bordered)
                    }
                }
            }
            .overlay { if model.data.layoutHistory.isEmpty { Text("Nenhuma versão guardada ainda.").foregroundStyle(.secondary) } }
            .navigationTitle("Versões anteriores")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Fechar") { dismiss() } } }
        }
    }
}
