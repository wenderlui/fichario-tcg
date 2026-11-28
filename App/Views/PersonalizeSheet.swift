import SwiftUI

/// "Personalizar com IA": o usuário pede, a IA mostra o que vai mudar, o usuário aplica.
struct PersonalizeSheet: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) var dismiss
    @State private var messages: [Message] = [Message(fromUser: false, text: "Oi! Diga o que você quer mudar no app. Por exemplo: “comece pela lista de desejos e deixe tudo azul”.")]
    @State private var input = ""
    @State private var thinking = false
    @State private var plan: AppModel.PersonalizationPlan?
    @FocusState private var focused: Bool

    struct Message: Identifiable { let id = UUID(); var fromUser: Bool; var text: String }

    let suggestions = ["Comece pela minha lista de desejos", "Deixe o app com a cor do tipo Água", "Crie um álbum só com Charizards",
                       "Álbum com cartas acima de US$ 50", "Fichário 4×4", "Quero completar a 151 até dezembro",
                       "Coloque minha carta mais valiosa em destaque", "Esconda os alertas de preço", "Mostrar preços em reais"]

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                chatList
                suggestionBar
                inputBar
            }
            .navigationTitle("Personalizar com IA")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Fechar") { dismiss() } } }
        }
    }

    var chatList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Peça em português. A IA mostra o que vai mudar e você decide se aplica. Tudo pode ser desfeito.")
                        .font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
                    ForEach(messages) { m in bubble(m).id(m.id) }
                    if thinking {
                        HStack {
                            Pokeball(size: 24, wobble: true)
                            Text("Pensando…").font(.subheadline.weight(.bold)).foregroundStyle(.secondary)
                        }
                    }
                    if let p = plan { planCard(p).id("plan") }
                }
                .padding(16)
            }
            .onChange(of: messages.count) { _, _ in withAnimation { proxy.scrollTo(messages.last?.id) } }
            .onChange(of: plan != nil) { _, has in if has { withAnimation { proxy.scrollTo("plan") } } }
        }
    }

    func bubble(_ m: Message) -> some View {
        let fill: Color = m.fromUser ? Palette.ink : Color(.secondarySystemBackground)
        let ink: Color = m.fromUser ? .white : .primary
        return Text(m.text)
            .font(.subheadline.weight(.semibold))
            .padding(12)
            .background(RoundedRectangle(cornerRadius: 16).fill(fill))
            .foregroundStyle(ink)
            .frame(maxWidth: .infinity, alignment: m.fromUser ? .trailing : .leading)
    }

    var suggestionBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack {
                ForEach(suggestions, id: \.self) { s in
                    Button(s) { send(s) }
                        .font(.footnote.weight(.bold))
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Capsule().stroke(Color.secondary.opacity(0.3)))
                        .disabled(thinking)
                }
            }
            .padding(.horizontal, 16)
        }
        .padding(.vertical, 8)
    }

    var inputBar: some View {
        let empty = input.trimmingCharacters(in: .whitespaces).isEmpty
        return HStack {
            TextField("O que você quer mudar?", text: $input, axis: .vertical)
                .lineLimit(1...4).focused($focused).submitLabel(.send)
                .onSubmit { send(input) }
            Button { send(input) } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }
                .disabled(empty || thinking)
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 18).fill(Color(.secondarySystemBackground)))
        .padding([.horizontal, .bottom], 12)
    }

    func planCard(_ p: AppModel.PersonalizationPlan) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("O QUE VAI MUDAR").font(.caption2.weight(.heavy)).foregroundStyle(.secondary)
            ForEach(Array(p.actions.enumerated()), id: \.offset) { _, a in
                HStack(alignment: .top, spacing: 8) {
                    Circle().fill(a.isFeatureRequest ? Palette.gold : Palette.good).frame(width: 8, height: 8).padding(.top, 6)
                    Text(model.describe(a)).font(.subheadline.weight(.bold))
                }
            }
            HStack {
                Button("Descartar") { plan = nil; messages.append(Message(fromUser: false, text: "Tudo bem, nada foi alterado.")) }
                    .buttonStyle(AuthButtonStyle(fill: Color(.tertiarySystemFill), text: .primary))
                Button(p.actions.allSatisfy(\.isFeatureRequest) ? "Anotar" : "Aplicar") {
                    model.apply(p.actions); plan = nil
                    messages.append(Message(fromUser: false, text: "Pronto! Se não gostar, toque em Desfazer ou volte uma versão no Perfil."))
                }
                .buttonStyle(AuthButtonStyle(fill: model.data.layout.theme.themeColors.0, text: .white))
            }
            Text(p.viaClaude ? "Interpretado pelo Claude." : "Interpretado no próprio aparelho (sem IA). Configure a chave do Claude no Perfil para pedidos mais livres.")
                .font(.caption).foregroundStyle(.secondary)
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 18).fill(Color(.systemBackground)).shadow(color: .black.opacity(0.08), radius: 8, y: 3))
    }

    func send(_ text: String) {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, !thinking else { return }
        input = ""; plan = nil; thinking = true
        messages.append(Message(fromUser: true, text: t))
        Task {
            let p = await model.plan(for: t)
            thinking = false
            messages.append(Message(fromUser: false, text: p.reply.isEmpty ? (p.actions.isEmpty ? "Não entendi bem. Pode dizer de outro jeito?" : "Preparei estas mudanças:") : p.reply))
            if !p.actions.isEmpty { plan = p }
        }
    }
}
