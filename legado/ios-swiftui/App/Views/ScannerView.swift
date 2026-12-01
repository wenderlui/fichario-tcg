import SwiftUI
import PhotosUI
import UIKit

/// Escanear: tira uma foto (ou escolhe da galeria), o Claude lê a carta e o app acha no catálogo.
/// No modo lote, cada leitura entra numa fila e todas são salvas de uma vez.
struct ScannerView: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) var dismiss
    @State private var showCamera = false
    @State private var pickerItem: PhotosPickerItem?
    @State private var photo: UIImage?
    @State private var reading = false
    @State private var outcome: ScanOutcome?
    @State private var errorText: String?
    @State private var batch = false
    @State private var queue: [(Card, CardSet)] = []
    @State private var draftBox: DraftBox?

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 0) {
                HStack {
                    Button("Fechar") { dismiss() }.capsuleStyle()
                    Spacer()
                    Button(batch ? "Lote · \(queue.count)" : "Modo lote") { batch.toggle() }.capsuleStyle(selected: batch)
                }
                .padding(.horizontal, 18).padding(.top, 8)

                if batch && !queue.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) { ForEach(Array(queue.enumerated()), id: \.offset) { _, item in CardArt(card: item.0).frame(width: 40) } }.padding(.horizontal, 18)
                    }
                    .padding(.top, 10)
                }

                ZStack {
                    if let p = photo { Image(uiImage: p).resizable().scaledToFit().opacity(0.75) }
                    ScanFrame(state: reading ? .reading : (outcome != nil ? .found : .aim))
                        .frame(width: 230, height: 230 * 88 / 63)
                    VStack {
                        Spacer()
                        if let o = outcome, !batch { resultCard(o) }
                        else {
                            Text(hint).font(.subheadline.weight(.bold)).foregroundStyle(.white.opacity(0.9)).multilineTextAlignment(.center).padding(24)
                        }
                    }
                }
                .frame(maxHeight: .infinity)

                HStack {
                    PhotosPicker(selection: $pickerItem, matching: .images) {
                        VStack(spacing: 4) { Image(systemName: "photo.on.rectangle").font(.title2); Text("Galeria").font(.caption.weight(.heavy)) }
                    }
                    .frame(maxWidth: .infinity).foregroundStyle(.white)
                    Button { showCamera = true } label: {
                        Pokeball(size: 70, wobble: reading).padding(5).overlay(Circle().stroke(.white, lineWidth: 3))
                    }
                    .disabled(reading || !UIImagePickerController.isSourceTypeAvailable(.camera))
                    .accessibilityLabel("Tirar foto da carta")
                    Group {
                        if batch {
                            Button { saveBatch() } label: {
                                VStack(spacing: 4) { Image(systemName: "square.stack.fill").font(.title2); Text("Salvar \(queue.count)").font(.caption.weight(.heavy)) }
                            }
                            .disabled(queue.isEmpty).opacity(queue.isEmpty ? 0.4 : 1)
                        } else { Color.clear }
                    }
                    .frame(maxWidth: .infinity).foregroundStyle(.white)
                }
                .padding(.vertical, 20)
            }
        }
        .sheet(isPresented: $showCamera) { CameraPicker { img in Task { await read(img) } }.ignoresSafeArea() }
        .sheet(item: $draftBox) { box in
            CustomCardSheet(draft: box.draft) { final in
                model.change("Coleção “\(final.setName)” criada") {
                    $0.addCustomCard(setName: final.setName, setCode: final.setCode, name: final.name, number: final.number, type: final.type, rarity: final.rarity)
                }
                draftBox = nil; outcome = nil; photo = nil
            }
        }
        .onChange(of: pickerItem) { _, item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data) { await read(img) }
                pickerItem = nil
            }
        }
    }

    var hint: String {
        if reading { return "O Claude está lendo a carta…" }
        if let e = errorText { return e }
        if !model.claudeAvailable { return "Para escanear, salve a chave do Claude em Perfil › Inteligência artificial." }
        if batch { return "Fotografe uma carta por vez. Cada leitura entra na fila." }
        return "Enquadre a carta inteira, sem reflexo, e toque na Pokébola. Ou escolha uma foto da galeria."
    }

    @ViewBuilder func resultCard(_ o: ScanOutcome) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            switch o {
            case let .found(card, set, isNewSet, confidence):
                HStack(spacing: 12) {
                    CardArt(card: card).frame(width: 64)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Carta capturada!" + (confidence > 0 ? " · \(Int(confidence * 100))%" : "")).font(.display(15)).foregroundStyle(Palette.good)
                        Text(card.name).font(.headline.weight(.heavy))
                        Text("\(set.code) \(card.number) · \(card.rarity.displayName)").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        Text(model.price(card.priceUSD)).font(.subheadline.monospaced().weight(.bold))
                    }
                }
                if isNewSet {
                    Label { Text("Coleção nova! **\(set.name)** ainda não está no seu fichário. Ela será criada agora.") } icon: { Image(systemName: "sparkles") }
                        .font(.footnote.weight(.semibold)).padding(10).background(RoundedRectangle(cornerRadius: 12).fill(Color.accentColor.opacity(0.12)))
                }
                HStack {
                    Button("Não é esta") { outcome = nil }.buttonStyle(AuthButtonStyle(fill: Color(.tertiarySystemFill), text: .primary))
                    Button(isNewSet ? "Criar coleção" : (model.data.owned[card.id] != nil ? "Somar +1" : "Adicionar")) {
                        model.change("\(card.name) entrou no álbum") { $0.add(card, set: set) }
                        outcome = nil; photo = nil
                    }
                    .buttonStyle(AuthButtonStyle(fill: model.data.layout.theme.themeColors.0, text: .white))
                }
            case .unknown(let d):
                Text("Fora do catálogo").font(.display(15)).foregroundStyle(Palette.gold)
                Text(d.name.isEmpty ? "Carta" : d.name).font(.headline.weight(.heavy))
                Text(d.note).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                Text("Dá para criar a coleção personalizada **“\(d.setName)”** com esta carta. Ela fica marcada como não verificada.")
                    .font(.footnote.weight(.semibold)).padding(10).background(RoundedRectangle(cornerRadius: 12).fill(Palette.gold.opacity(0.14)))
                HStack {
                    Button("Tentar de novo") { outcome = nil }.buttonStyle(AuthButtonStyle(fill: Color(.tertiarySystemFill), text: .primary))
                    Button("Criar coleção") { draftBox = DraftBox(draft: d) }.buttonStyle(AuthButtonStyle(fill: model.data.layout.theme.themeColors.0, text: .white))
                }
            case .notACard:
                Text("Não achei uma carta Pokémon nesta foto. Tente de novo com a carta inteira e boa luz.").font(.subheadline.weight(.bold))
                Button("Ok") { outcome = nil }.buttonStyle(AuthButtonStyle(fill: Color(.tertiarySystemFill), text: .primary))
            }
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 22).fill(Color(.systemBackground)))
        .padding(12)
    }

    func read(_ image: UIImage) async {
        photo = image; outcome = nil; errorText = nil; reading = true
        defer { reading = false }
        guard let jpeg = image.preparedForClaude() else { errorText = "Não consegui ler esta imagem."; return }
        do {
            let o = try await model.identify(jpeg: jpeg)
            if batch, case let .found(card, set, _, _) = o {
                queue.append((card, set)); model.show("\(card.name) entrou na fila")
            } else if batch, case .unknown = o {
                errorText = "Esta carta está fora do catálogo. Saia do modo lote para criar a coleção."
            } else {
                outcome = o
            }
        } catch ClaudeError.notConfigured {
            errorText = "Para escanear, salve a chave do Claude em Perfil › Inteligência artificial."
        } catch ClaudeError.refused {
            errorText = "A IA não conseguiu analisar esta foto. Tente outra."
        } catch ClaudeError.http(let code, _) where code == 401 {
            errorText = "A chave do Claude não foi aceita. Confira em Perfil."
        } catch {
            errorText = "Não consegui ler a carta agora. Confira a internet e tente de novo."
        }
    }

    func saveBatch() {
        let items = queue
        model.change("\(items.count) cartas adicionadas ao álbum") { d in for (c, s) in items { d.add(c, set: s) } }
        queue = []; batch = false
    }
}

private struct DraftBox: Identifiable { let id = UUID(); var draft: CustomCardDraft }

/// Cantos do visor (branco mirando, amarelo lendo, verde achou).
struct ScanFrame: View {
    enum Phase { case aim, reading, found }
    var state: Phase
    var body: some View {
        let color: Color = state == .reading ? Color(hex: 0xFFD43B) : state == .found ? Color(hex: 0x51CF66) : .white
        GeometryReader { g in
            let w = g.size.width, h = g.size.height, l: CGFloat = 36
            Path { p in
                p.move(to: CGPoint(x: 0, y: l)); p.addLine(to: .zero); p.addLine(to: CGPoint(x: l, y: 0))
                p.move(to: CGPoint(x: w - l, y: 0)); p.addLine(to: CGPoint(x: w, y: 0)); p.addLine(to: CGPoint(x: w, y: l))
                p.move(to: CGPoint(x: 0, y: h - l)); p.addLine(to: CGPoint(x: 0, y: h)); p.addLine(to: CGPoint(x: l, y: h))
                p.move(to: CGPoint(x: w - l, y: h)); p.addLine(to: CGPoint(x: w, y: h)); p.addLine(to: CGPoint(x: w, y: h - l))
            }
            .stroke(color, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
        }
        .accessibilityHidden(true)
    }
}

/// Câmera do iPhone (UIImagePickerController).
struct CameraPicker: UIViewControllerRepresentable {
    var onImage: (UIImage) -> Void
    @Environment(\.dismiss) var dismiss

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let p = UIImagePickerController()
        p.sourceType = .camera
        p.delegate = context.coordinator
        return p
    }
    func updateUIViewController(_ vc: UIImagePickerController, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ p: CameraPicker) { parent = p }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let img = info[.originalImage] as? UIImage { parent.onImage(img) }
            parent.dismiss()
        }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { parent.dismiss() }
    }
}

extension UIImage {
    /// Reduz para no máximo 1.500 px no lado maior e comprime em JPEG (menos dados e mais rápido).
    func preparedForClaude(maxSide: CGFloat = 1500) -> Data? {
        let scale = min(1, maxSide / max(size.width, size.height))
        let target = CGSize(width: size.width * scale, height: size.height * scale)
        let format = UIGraphicsImageRendererFormat.default(); format.scale = 1
        let img = UIGraphicsImageRenderer(size: target, format: format).image { _ in draw(in: CGRect(origin: .zero, size: target)) }
        return img.jpegData(compressionQuality: 0.82)
    }
}

extension View {
    func capsuleStyle(selected: Bool = false) -> some View {
        font(.subheadline.weight(.heavy)).padding(.horizontal, 13).padding(.vertical, 8)
            .background(Capsule().fill(selected ? Color.white : Color.white.opacity(0.14)))
            .foregroundStyle(selected ? Color.black : Color.white)
    }
}

/// Conferir e corrigir o que a IA leu antes de criar a coleção personalizada.
struct CustomCardSheet: View {
    @Environment(\.dismiss) var dismiss
    @State var draft: CustomCardDraft
    var onCreate: (CustomCardDraft) -> Void

    var body: some View {
        NavigationStack {
            Form {
                Section { Text("Esta carta não está no catálogo oficial. Confira o que a IA leu e corrija se precisar. A coleção fica marcada como “não verificada”.").font(.footnote) }
                Section("Coleção") { TextField("Nome da coleção", text: $draft.setName) }
                Section("Carta") {
                    TextField("Nome da carta", text: $draft.name)
                    TextField("Número", text: $draft.number).textInputAutocapitalization(.characters)
                    Picker("Tipo", selection: $draft.type) { ForEach(EnergyType.allCases, id: \.self) { Text($0.displayName).tag($0) } }
                    Picker("Raridade", selection: $draft.rarity) { ForEach(Rarity.allCases, id: \.self) { Text($0.displayName).tag($0) } }
                }
            }
            .navigationTitle("Coleção personalizada")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Criar e adicionar") { onCreate(draft); dismiss() }.disabled(draft.name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }
}
