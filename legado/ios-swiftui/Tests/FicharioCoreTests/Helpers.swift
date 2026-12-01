import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import FicharioCore

func fixture(_ name: String) throws -> Data {
    guard let url = Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures") else {
        throw NSError(domain: "fixture", code: 1, userInfo: [NSLocalizedDescriptionKey: "Fixture \(name) não encontrada"])
    }
    return try Data(contentsOf: url)
}

func makeCard(_ id: String, set: String, number: String, name: String, type: EnergyType = .fire,
              rarity: Rarity = .common, usd: Double? = nil, variant: String = "normal") -> Card {
    Card(id: id, setID: set, number: number, name: name, type: type, rarity: rarity,
         prices: usd.map { PriceSnapshot(marketUSDByVariant: [variant: $0]) })
}

let set151 = CardSet(id: "sv3pt5", name: "151", series: "Scarlet & Violet", code: "MEW", printedTotal: 165, total: 207, releaseYear: 2023)
let setBase = CardSet(id: "base1", name: "Base", series: "Base", code: "BS", printedTotal: 102, total: 102, releaseYear: 1999)

let charizardSIR = makeCard("sv3pt5-199", set: "sv3pt5", number: "199", name: "Charizard ex", rarity: .specialIllustrationRare, usd: 323.37, variant: "holofoil")
let bulbasaur = makeCard("sv3pt5-1", set: "sv3pt5", number: "1", name: "Bulbasaur", type: .grass, usd: 0.25)
let bulbasaurIR = makeCard("sv3pt5-166", set: "sv3pt5", number: "166", name: "Bulbasaur", type: .grass, rarity: .illustrationRare, usd: 18, variant: "holofoil")
let charizardBase = makeCard("base1-4", set: "base1", number: "4", name: "Charizard", rarity: .holo, usd: 350, variant: "holofoil")
let pikachu = makeCard("sv3pt5-25", set: "sv3pt5", number: "25", name: "Pikachu", type: .lightning, usd: 1.1)

/// Coleção de exemplo com algumas cartas.
func sampleData() -> AppData {
    var d = AppData()
    d.add(bulbasaur, set: set151)
    d.add(bulbasaurIR, set: set151, copy: OwnedCard(quantity: 1, condition: .nearMint, variant: .holo, grade: .psa10, language: .en))
    d.add(pikachu, set: set151, copy: OwnedCard(quantity: 3))
    d.add(charizardBase, set: setBase, copy: OwnedCard(quantity: 1, condition: .lightlyPlayed, variant: .holo))
    d.toggleWish(charizardSIR, set: set151)
    return d
}

/// HTTP falso: devolve respostas em sequência e guarda os pedidos.
final class FakeHTTP: HTTPClient, @unchecked Sendable {
    var responses: [(Int, Data)]
    var requests: [URLRequest] = []
    let lock = NSLock()
    init(_ responses: [(Int, Data)]) { self.responses = responses }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        lock.lock(); defer { lock.unlock() }
        requests.append(request)
        let (code, data) = responses.isEmpty ? (500, Data()) : responses.removeFirst()
        return (data, HTTPURLResponse(url: request.url!, statusCode: code, httpVersion: nil, headerFields: nil)!)
    }
}

func claudeResponse(text: String, stop: String = "end_turn") -> Data {
    let obj: [String: Any] = ["type": "message", "role": "assistant", "stop_reason": stop,
                              "content": [["type": "thinking", "thinking": ""], ["type": "text", "text": text]]]
    return try! JSONSerialization.data(withJSONObject: obj)
}
