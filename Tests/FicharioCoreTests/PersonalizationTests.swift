import XCTest
@testable import FicharioCore

final class PersonalizationTests: XCTestCase {
    let cards = [charizardSIR, bulbasaur, bulbasaurIR, charizardBase, pikachu]

    func parse(_ text: String, data: AppData = sampleData()) -> [PersonalizationAction] {
        let reply = LocalParser(cards: cards, data: data).parse(text)
        return Personalization.validate(reply.actions, data: data,
                                        cardExists: { id in self.cards.contains { $0.id == id } },
                                        setExists: { ["sv3pt5", "base1", "sv8pt5"].contains($0) })
    }

    func testLocalParserPhrases() {
        XCTAssertEqual(parse("Comece pela minha lista de desejos"), [.setHome([.wish, .value, .alerts, .collections])])
        XCTAssertEqual(parse("Deixe o app com a cor do tipo Água"), [.setTheme(.water)])
        XCTAssertEqual(parse("Fichário 4×4"), [.setGrid(4)])
        XCTAssertEqual(parse("Mostrar preços em reais"), [.setBRL(true)])
        XCTAssertEqual(parse("sem preços em reais"), [.setBRL(false)])
        XCTAssertEqual(parse("Esconda os alertas de preço"), [.setHome([.value, .collections])])
        XCTAssertEqual(parse("tire o valor da coleção"), [.setHome([.alerts, .collections])])
        XCTAssertEqual(parse("Quero completar a 151 até dezembro"), [.setGoal(Goal(setID: "sv3pt5", deadline: "dezembro"))])
        XCTAssertEqual(parse("volte ao padrão"), [.reset])
        XCTAssertEqual(parse("deixa tudo escuro"), [.setTheme(.dark)])
        XCTAssertEqual(parse("Quero um modo de batalha"), [.featureRequest("Quero um modo de batalha")])
    }

    func testParserPicksTheRightFavorite() {
        XCTAssertEqual(parse("Coloque meu Bulbasaur IR em destaque"), [.setFavorite("sv3pt5-166")])
        XCTAssertEqual(parse("coloque minha carta mais valiosa em destaque"), [.setFavorite("base1-4")])
    }

    func testParserSmartAlbums() {
        guard case .createSmartAlbum(let a)? = parse("Crie um álbum só com Charizards").first else { return XCTFail() }
        XCTAssertEqual(a.name, "Meus Charizards")
        XCTAssertEqual(a.filter.nameContains, "Charizard")

        guard case .createSmartAlbum(let b)? = parse("álbum de cartas acima de 290 reais").first else { return XCTFail() }
        XCTAssertEqual(b.name, "Acima de R$ 290")
        XCTAssertEqual(b.filter.minPriceUSD, 50, "converte reais para dólar")

        guard case .createSmartAlbum(let c)? = parse("crie um álbum com as cartas que faltam da coleção básica").first else { return XCTFail() }
        XCTAssertEqual(c.filter.setID, "base1")
        XCTAssertEqual(c.filter.ownership, .missing)
    }

    func testValidateDropsUnknownAndInvalid() {
        let raw = [
            RawAction(op: "set_theme", type: "rainbow"),
            RawAction(op: "set_grid", cols: 7),
            RawAction(op: "set_favorite", card: "inventada-1"),
            RawAction(op: "set_goal", set: "inexistente"),
            RawAction(op: "rm_rf"),
            RawAction(op: "set_home", blocks: ["wish", "hack", "wish"]),
            RawAction(op: "create_smart_album", name: "  Caras  ", filter: RawFilter(rarity: ["SIR", "XX"], minPrice: -5, set: "nope", owned: "maybe")),
        ]
        let v = Personalization.validate(raw, data: AppData(), cardExists: { _ in false }, setExists: { _ in false })
        XCTAssertEqual(v.count, 2)
        XCTAssertEqual(v[0], .setHome([.wish]))
        guard case .createSmartAlbum(let a) = v[1] else { return XCTFail() }
        XCTAssertEqual(a.name, "Caras")
        XCTAssertEqual(a.filter, SmartFilter(rarities: [.specialIllustrationRare]))
    }

    func testApplyKeepsHistoryEnsuresBlocksAndRestores() {
        var d = sampleData()
        let before = d.layout
        Personalization.apply([.setTheme(.water), .setFavorite("sv3pt5-199"), .setGoal(Goal(setID: "sv3pt5"))], to: &d,
                              favoriteCard: { $0 == "sv3pt5-199" ? charizardSIR : nil })
        XCTAssertEqual(d.layout.theme, .water)
        XCTAssertEqual(d.layout.home, [.value, .favorite, .goal, .alerts, .collections])
        XCTAssertEqual(d.layoutHistory.count, 1)
        XCTAssertEqual(d.layoutHistory[0].layout, before)

        Personalization.apply([.featureRequest("modo batalha")], to: &d)
        XCTAssertEqual(d.layoutHistory.count, 1, "sugestão não cria versão")
        XCTAssertEqual(d.featureRequests, ["modo batalha"])

        Personalization.restore(d.layoutHistory[0], into: &d)
        XCTAssertEqual(d.layout, before)
        XCTAssertNil(d.goal)
    }

    func testSmartFilterMatching() {
        let d = sampleData()
        let f = SmartFilter(nameContains: "charizard")
        XCTAssertEqual(cards.filter { f.matches($0, owned: d.owned[$0.id]) }.map(\.id), ["sv3pt5-199", "base1-4"])
        let missingExpensive = SmartFilter(minPriceUSD: 50, ownership: .missing)
        XCTAssertEqual(cards.filter { missingExpensive.matches($0, owned: d.owned[$0.id]) }.map(\.id), ["sv3pt5-199"])
        let jp = SmartFilter(language: .en)
        XCTAssertEqual(cards.filter { jp.matches($0, owned: d.owned[$0.id]) }.map(\.id), ["sv3pt5-166"])
        XCTAssertEqual(missingExpensive.describe(setName: { _ in nil }), "acima de US$ 50,00, que faltam")
    }
}
