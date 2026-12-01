import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import FicharioCore

final class CatalogAndPricingTests: XCTestCase {

    func testDecodesRealAPICard() throws {
        let (card, set) = try Catalog.decodeCard(fixture("card-sv3pt5-199"))
        XCTAssertEqual(card.id, "sv3pt5-199")
        XCTAssertEqual(card.name, "Charizard ex")
        XCTAssertEqual(card.number, "199")
        XCTAssertEqual(card.rarity, .specialIllustrationRare)
        XCTAssertEqual(card.type, .fire)
        XCTAssertEqual(card.imageLarge?.absoluteString, "https://images.pokemontcg.io/sv3pt5/199_hires.png")
        XCTAssertEqual(card.prices?.marketUSDByVariant["holofoil"] ?? 0, 323.37, accuracy: 0.001)
        XCTAssertNotNil(card.prices?.cardmarketTrendEUR)
        XCTAssertEqual(set.id, "sv3pt5")
        XCTAssertEqual(set.name, "151")
        XCTAssertEqual(set.printedTotal, 165)
        XCTAssertEqual(set.total, 207)
        XCTAssertEqual(set.releaseYear, 2023)
    }

    func testRarityAndTypeMapping() {
        XCTAssertEqual(Rarity(apiRarity: "Rare Holo"), .holo)
        XCTAssertEqual(Rarity(apiRarity: "Double Rare"), .doubleRare)
        XCTAssertEqual(Rarity(apiRarity: "Hyper Rare"), .hyperRare)
        XCTAssertEqual(Rarity(apiRarity: "Rare Holo VMAX"), .doubleRare)
        XCTAssertEqual(Rarity(apiRarity: "ACE SPEC Rare"), .aceSpec)
        XCTAssertEqual(Rarity(apiRarity: nil), .rare)
        XCTAssertEqual(EnergyType(apiType: "Darkness"), .dark)
        XCTAssertEqual(EnergyType(apiType: "Fairy"), .fairy)
        XCTAssertEqual(EnergyType(apiType: nil), .colorless)
    }

    func testMoneyFormatting() {
        XCTAssertEqual(Money.usd(1234.5), "US$ 1.234,50")
        XCTAssertEqual(Money.usd(0.25), "US$ 0,25")
        XCTAssertEqual(Money.brl(1_000_000), "R$ 1.000.000,00")
        XCTAssertEqual(Money.usd(999.999), "US$ 1.000,00")
    }

    func testValuationUsesVariantPriceAndMarksEstimates() {
        let card = Card(id: "x", setID: "s", number: "1", name: "X", type: .fire, rarity: .holo,
                        prices: PriceSnapshot(marketUSDByVariant: ["holofoil": 100, "reverseHolofoil": 150]))
        let nmHolo = Pricing.value(of: card, owned: OwnedCard(variant: .holo))!
        XCTAssertEqual(nmHolo.unitUSD, 100, accuracy: 0.001)
        XCTAssertFalse(nmHolo.isEstimate)

        let reverse = Pricing.value(of: card, owned: OwnedCard(variant: .reverseHolo))!
        XCTAssertEqual(reverse.unitUSD, 150, accuracy: 0.001, "usa o preço real da variante")
        XCTAssertFalse(reverse.isEstimate)

        let first = Pricing.value(of: card, owned: OwnedCard(variant: .firstEdition))!
        XCTAssertEqual(first.unitUSD, 350, accuracy: 0.001, "sem preço da 1ª edição: estimativa")
        XCTAssertTrue(first.isEstimate)

        let lp = Pricing.value(of: card, owned: OwnedCard(condition: .lightlyPlayed, variant: .holo))!
        XCTAssertEqual(lp.unitUSD, 85, accuracy: 0.001)
        XCTAssertTrue(lp.isEstimate)

        let noPrice = Card(id: "c", setID: "c1", number: "1", name: "Custom", type: .fire, rarity: .promo, verified: false)
        XCTAssertNil(Pricing.value(of: noPrice, owned: OwnedCard()))
    }

    func testStoreLinksIncludeBrazilOnlyWhenAsked() {
        let us = StoreLinks.links(for: charizardSIR, setName: "151", includeBrazil: false)
        XCTAssertEqual(us.map(\.name), ["TCGplayer", "eBay", "PriceCharting", "Cardmarket"])
        let br = StoreLinks.links(for: charizardSIR, setName: "151", includeBrazil: true)
        XCTAssertTrue(br.contains { $0.name == "Liga Pokémon" && $0.isBrazil })
        XCTAssertTrue(br.contains { $0.name == "Mercado Livre" && $0.isBrazil })
        XCTAssertTrue(us[1].url.absoluteString.contains("Charizard%20ex%20151%20199"))
    }

    func testRetryRecoversFromServerErrors() async throws {
        let ok = try fixture("card-sv3pt5-199")
        let fake = FakeHTTP([(502, Data()), (500, Data()), (200, ok)])
        let client = CatalogClient(http: RetryingHTTPClient(base: fake, maxAttempts: 3, baseDelay: 0, sleep: { _ in }))
        let (card, _) = try await client.card(id: "sv3pt5-199")
        XCTAssertEqual(card.name, "Charizard ex")
        XCTAssertEqual(fake.requests.count, 3)
        XCTAssertEqual(fake.requests.first?.url?.absoluteString, "https://api.pokemontcg.io/v2/cards/sv3pt5-199")
    }

    func testRetryGivesUpAndReportsStatus() async {
        let fake = FakeHTTP([(503, Data()), (503, Data())])
        let client = CatalogClient(http: RetryingHTTPClient(base: fake, maxAttempts: 2, baseDelay: 0, sleep: { _ in }))
        do { _ = try await client.card(id: "x"); XCTFail("deveria falhar") }
        catch { XCTAssertEqual(error as? CatalogError, .http(503)) }
    }

    func testSearchQueryIsEscaped() async throws {
        let empty = Data(#"{"data":[],"page":1,"pageSize":30,"count":0,"totalCount":0}"#.utf8)
        let fake = FakeHTTP([(200, empty)])
        let client = CatalogClient(apiKey: "k", http: fake)
        _ = try await client.searchCards(name: "Farfetch\"d")
        let url = fake.requests[0].url!.absoluteString
        XCTAssertTrue(url.contains("q=name:%22Farfetchd*%22"), url)
        XCTAssertEqual(fake.requests[0].value(forHTTPHeaderField: "X-Api-Key"), "k")
    }

    func testNumberOrdering() {
        let nums = ["10", "2", "TG01", "1", "199", "SV001"]
        XCTAssertEqual(nums.sorted(by: StringTools.numberLess), ["1", "2", "10", "199", "SV001", "TG01"])
    }

    func testFoldRemovesAccents() {
        XCTAssertEqual(StringTools.fold("Água Psíquico"), "agua psiquico")
    }
}
