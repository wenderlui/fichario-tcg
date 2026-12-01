import XCTest
@testable import FicharioCore

final class CollectionTests: XCTestCase {

    func testAddFollowsSetRemovesFromWishlistAndTracksRecent() {
        var d = AppData()
        d.toggleWish(charizardSIR, set: set151)
        XCTAssertEqual(d.wishlist, ["sv3pt5-199"])
        d.add(charizardSIR, set: set151)
        XCTAssertEqual(d.owned["sv3pt5-199"]?.quantity, 1)
        XCTAssertEqual(d.owned["sv3pt5-199"]?.variant, .holo, "carta com brilho entra como Holo")
        XCTAssertTrue(d.wishlist.isEmpty)
        XCTAssertEqual(d.followedSets, ["sv3pt5"])
        XCTAssertEqual(d.recent.first, "sv3pt5-199")
        d.add(charizardSIR, set: set151)
        XCTAssertEqual(d.owned["sv3pt5-199"]?.quantity, 2, "a segunda soma +1")
    }

    func testTotalsAndDuplicates() {
        let d = sampleData()
        let t = d.totals
        XCTAssertEqual(t.copies, 6)
        XCTAssertEqual(t.unique, 4)
        // 0,25 + 18*3,6 (PSA 10) + 1,1*3 + 350*0,85 (LP)
        XCTAssertEqual(t.valueUSD, 0.25 + 64.8 + 3.3 + 297.5, accuracy: 0.01)
        XCTAssertTrue(t.hasEstimates)
        XCTAssertEqual(d.duplicates.map(\.card.id), ["sv3pt5-25"])
        XCTAssertEqual(d.duplicates.first?.extra, 2)
        XCTAssertEqual(d.ownedCount(inSet: "sv3pt5"), 3)
    }

    func testUpdateRemoveAndDuplicateRemoval() {
        var d = sampleData()
        d.removeOneDuplicate("sv3pt5-25")
        XCTAssertEqual(d.owned["sv3pt5-25"]?.quantity, 2)
        d.removeOneDuplicate("sv3pt5-1")
        XCTAssertEqual(d.owned["sv3pt5-1"]?.quantity, 1, "nunca tira a última cópia")

        var copy = d.owned["base1-4"]!
        copy.condition = .damaged; copy.grade = .psa9
        d.update("base1-4", to: copy)
        XCTAssertEqual(d.owned["base1-4"]?.condition, .damaged)
        XCTAssertNotNil(d.owned["base1-4"]?.addedAt, "mantém a data em que entrou")

        copy.quantity = 0
        d.update("base1-4", to: copy)
        XCTAssertNil(d.owned["base1-4"])
        XCTAssertNil(d.knownCards["base1-4"], "não guarda carta que saiu da coleção")
    }

    func testUnfollowRemovesCardsWishesAndGoal() {
        var d = sampleData()
        d.goal = Goal(setID: "sv3pt5", deadline: "dezembro")
        d.unfollow(set: "sv3pt5")
        XCTAssertFalse(d.followedSets.contains("sv3pt5"))
        XCTAssertEqual(d.ownedCount(inSet: "sv3pt5"), 0)
        XCTAssertTrue(d.wishlist.isEmpty)
        XCTAssertNil(d.goal)
        XCTAssertNotNil(d.owned["base1-4"], "outras coleções continuam")
    }

    func testClearKeepsSetFollowed() {
        var d = sampleData()
        d.clear(set: "sv3pt5")
        XCTAssertTrue(d.followedSets.contains("sv3pt5"))
        XCTAssertEqual(d.ownedCount(inSet: "sv3pt5"), 0)
    }

    func testCustomCardCreatesAndReusesSet() {
        var d = AppData()
        let id1 = d.addCustomCard(setName: "Promos de evento", setCode: "EVT", name: "Pikachu Carimbado", number: "EVT01/??", type: .lightning, idSeed: "abc")
        XCTAssertEqual(id1, "cabc-EVT01")
        XCTAssertEqual(d.customSets.count, 1)
        XCTAssertFalse(d.card(id1)!.verified)
        XCTAssertNil(d.card(id1)!.prices)
        XCTAssertTrue(d.followedSets.contains("cabc"))
        XCTAssertEqual(d.cardSet("cabc")?.isCustom, true)

        let id2 = d.addCustomCard(setName: "promos de EVENTO", setCode: nil, name: "Pikachu", number: "EVT01", type: .lightning, idSeed: "zzz")
        XCTAssertEqual(d.customSets.count, 1, "mesmo nome reaproveita a coleção")
        XCTAssertEqual(id2, "cabc-EVT01b", "número repetido ganha sufixo")
        XCTAssertEqual(d.totals.valueUSD, 0)
    }

    func testCSVEscapesFormulasAndCommas() {
        var d = AppData()
        let evil = makeCard("s-1", set: "s", number: "1", name: "=HYPERLINK(\"x\"), mal", usd: 2)
        d.add(evil, set: CardSet(id: "s", name: "Teste", code: "T"))
        let csv = d.csv()
        XCTAssertTrue(csv.hasPrefix("colecao,numero,carta"))
        XCTAssertTrue(csv.contains("\"'=HYPERLINK(\"\"x\"\"), mal\""), csv)
        XCTAssertTrue(csv.contains(",2.00"))
    }

    func testShareListText() {
        let txt = sampleData().shareListText()
        XCTAssertTrue(txt.contains("Quero:\n• Charizard ex SIR (MEW 199)"), txt)
        XCTAssertTrue(txt.contains("Pikachu ● (MEW 25) ×2"), txt)
    }

    func testRoundTripAndForwardCompatibleDecoding() throws {
        let d = sampleData()
        let back = try AppData.decode(d.encoded())
        XCTAssertEqual(back, d)

        // Dados antigos ou de outra versão: campos faltando ou desconhecidos não quebram.
        let partial = Data(#"{"owned":{"x-1":{"quantity":2,"condition":"NM","variant":"normal","grade":"ungraded","language":"PT"},"y-1":{"quantity":0,"condition":"NM","variant":"normal","grade":"ungraded","language":"PT"}},"layout":{"home":["wish","bogus","value","wish"],"theme":"nope","gridColumns":7},"futureField":true}"#.utf8)
        let old = try AppData.decode(partial)
        XCTAssertEqual(old.owned.keys.sorted(), ["x-1"], "quantidade 0 é descartada")
        XCTAssertEqual(old.layout.home, [.wish, .value])
        XCTAssertEqual(old.layout.theme, .fire)
        XCTAssertEqual(old.layout.gridColumns, 3)
        XCTAssertEqual(old.settings.usdToBRL, 5.80)
    }

    func testUndoBuffer() {
        var u = UndoBuffer(limit: 2)
        var d = AppData()
        u.push(d); d.add(pikachu, set: set151)
        u.push(d); d.add(bulbasaur, set: set151)
        u.push(d)
        XCTAssertEqual(u.stack.count, 2)
        XCTAssertEqual(u.pop()?.owned.count, 2)
        XCTAssertEqual(u.pop()?.owned.count, 1)
        XCTAssertNil(u.pop())
    }
}
