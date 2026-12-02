import { describe, expect, it } from 'vitest';
import { mapCard, mapSet, parseQuery, TcgdexClient, cardImage } from '../src/core/tcgdex';
import { rarityFromApi, energyFromApi } from '../src/core/models';
import { conditionTable, explainValue, headlineUSD, storeLinks, valueOf } from '../src/core/pricing';
import { fold, money, numberLess } from '../src/core/text';
import { charizardSIR, fakeFetch, fixture } from './helpers';

describe('TCGdex', () => {
  it('lê uma carta real da API', () => {
    const c = mapCard(fixture('card-sv03.5-199.json'));
    expect(c).toMatchObject({ id: 'sv03.5-199', setId: 'sv03.5', number: '199', name: 'Charizard ex', type: 'fire', rarity: 'SIR', verified: true });
    expect(c.prices?.usd.holo).toBe(281.26);
    expect(c.prices?.eur).toBe(296.24);
    expect(c.prices?.updatedAt).toMatch(/^2026-/);
    expect(cardImage(c.image, 'high')).toBe('https://assets.tcgdex.net/en/sv/sv03.5/199/high.webp');
  });

  it('lê uma coleção real com as cartas resumidas', () => {
    const raw = fixture('set-sv03.5.json');
    const s = mapSet(raw);
    expect(s).toMatchObject({ id: 'sv03.5', name: '151', code: 'MEW', official: 165, total: 207, year: 2023, serie: 'Scarlet & Violet' });
    expect(s.logo).toBe('https://assets.tcgdex.net/en/sv/sv03.5/logo.webp');
  });

  it('busca: nome + número, mais novas primeiro, com repetição em erro 500', async () => {
    const search = fixture('search-charizard-ex.json');
    const detail = fixture('card-sv03.5-199.json');
    const target = search.find((c: any) => c.id === 'sv03.5-199');
    expect(target).toBeTruthy();
    const { fn, calls } = fakeFetch([[500, null], [200, search], [200, detail]]);
    const client = new TcgdexClient(fn, undefined, async () => {});
    const r = await client.search('charizard ex 199/165', 5);
    expect(calls[0]).toBe('https://api.tcgdex.net/v2/en/cards?name=charizard%20ex');
    expect(calls.length).toBeGreaterThanOrEqual(3);
    expect(r[0].card.id).toBe('sv03.5-199');
    expect(r[0].set.official).toBe(165);
  });

  it('desiste depois das tentativas e não repete erro 400', async () => {
    const a = fakeFetch([[502, null], [502, null], [502, null]]);
    await expect(new TcgdexClient(a.fn, undefined, async () => {}).get('/x')).rejects.toThrow('502');
    expect(a.calls.length).toBe(3);
    const b = fakeFetch([[400, null]]);
    await expect(new TcgdexClient(b.fn, undefined, async () => {}).get('/x')).rejects.toThrow('400');
    expect(b.calls.length).toBe(1);
    const c = fakeFetch([[404, null]]);
    expect(await new TcgdexClient(c.fn, undefined, async () => {}).card('nao-existe')).toBeNull();
  });

  it('separa nome e número como o site', () => {
    expect(parseQuery('charizard ex 074/198')).toEqual({ name: 'charizard ex', number: '074' });
    expect(parseQuery('pikachu')).toEqual({ name: 'pikachu', number: null });
    expect(parseQuery('mew ex #151')).toEqual({ name: 'mew ex', number: '151' });
  });

  it('converte raridades e tipos da TCGdex', () => {
    expect(rarityFromApi('Special illustration rare')).toBe('SIR');
    expect(rarityFromApi('Illustration rare')).toBe('IR');
    expect(rarityFromApi('Double rare')).toBe('RR');
    expect(rarityFromApi('Hyper rare')).toBe('HR');
    expect(rarityFromApi('Rare Holo')).toBe('H');
    expect(rarityFromApi('Holo Rare V')).toBe('RR');
    expect(rarityFromApi('ACE SPEC Rare')).toBe('ACE');
    expect(rarityFromApi(undefined)).toBe('R');
    expect(energyFromApi('Darkness')).toBe('dark');
    expect(energyFromApi(null)).toBe('colorless');
  });
});

describe('preços', () => {
  it('formata dinheiro sem depender do aparelho', () => {
    expect(money.usd(1234.5)).toBe('US$ 1.234,50');
    expect(money.brl(1000000)).toBe('R$ 1.000.000,00');
    expect(money.usd(999.999)).toBe('US$ 1.000,00');
  });

  it('usa o preço real da variante e marca estimativas', () => {
    const c = { ...charizardSIR, prices: { usd: { holo: 100, reverse: 150 }, eur: null } };
    expect(valueOf(c, { quantity: 1, condition: 'NM', variant: 'holo', grade: 'none', lang: 'EN' })).toEqual({ unitUSD: 100, estimate: false });
    expect(valueOf(c, { quantity: 1, condition: 'NM', variant: 'reverse', grade: 'none', lang: 'EN' })).toEqual({ unitUSD: 150, estimate: false });
    expect(valueOf(c, { quantity: 1, condition: 'NM', variant: 'first', grade: 'none', lang: 'EN' })).toEqual({ unitUSD: 350, estimate: true });
    expect(valueOf(c, { quantity: 1, condition: 'LP', variant: 'holo', grade: 'none', lang: 'EN' })?.unitUSD).toBeCloseTo(85);
    expect(valueOf({ ...c, prices: null }, { quantity: 1, condition: 'NM', variant: 'holo', grade: 'none', lang: 'EN' })).toBeNull();
    expect(headlineUSD(c)).toBe(100);
    expect(conditionTable(c).map((r) => r.usd)).toEqual([100, 85, 70, 180, 360]);
  });

  it('só mostra as lojas do Brasil quando pedido', () => {
    expect(storeLinks(charizardSIR, '151', false).map((s) => s.name)).toEqual(['TCGplayer', 'eBay', 'PriceCharting', 'Cardmarket']);
    const br = storeLinks(charizardSIR, '151', true);
    expect(br.filter((s) => s.brazil).map((s) => s.name)).toEqual(['Liga Pokémon', 'Mercado Livre']);
    expect(br[1].url).toContain('Charizard%20ex%20199%20151');
    // Com o total da coleção, as lojas buscam como os vendedores escrevem: 199/165
    const certo = storeLinks(charizardSIR, '151', false, 165);
    expect(certo[1].url).toContain(encodeURIComponent('Charizard ex 199/165 151'));
  });

  it('links abrem a carta exata quando a TCGdex traz o código do produto', () => {
    const card = mapCard(fixture('card-sv03.5-199.json'));
    expect(card.prices?.tcgplayerId).toBe(517045);
    expect(card.prices?.cardmarketId).toBe(733794);
    const links = storeLinks(card, '151', false, 165);
    expect(links[0].url).toBe('https://www.tcgplayer.com/product/517045');
    expect(links[3].url).toBe('https://www.cardmarket.com/en/Pokemon/Products?idProduct=733794');
  });

  it('explica o que mudou o preço', () => {
    const base = { quantity: 1, condition: 'NM', variant: 'holo', grade: 'none', lang: 'PT' } as const;
    expect(explainValue(charizardSIR, base)[0]).toMatch(/Preço do TCGplayer para Holo/);
    expect(explainValue(charizardSIR, { ...base, variant: 'reverse' })[0]).toMatch(/Sem preço próprio para Reverse Holo/);
    expect(explainValue(charizardSIR, { ...base, condition: 'LP' }).join(' ')).toMatch(/85%/);
    expect(explainValue(charizardSIR, { ...base, grade: 'psa10' }).join(' ')).toMatch(/PSA 10.*3,6×/);
    expect(explainValue(charizardSIR, base).join(' ')).toMatch(/idioma não muda/);
    expect(valueOf(charizardSIR, { ...base, condition: 'LP' })!.unitUSD).toBeLessThan(valueOf(charizardSIR, base)!.unitUSD);
  });

  it('texto: acentos e números de carta', () => {
    expect(fold('Água Psíquico')).toBe('agua psiquico');
    expect(['10', '2', 'TG01', '1', '199', 'SV001'].sort(numberLess)).toEqual(['1', '2', '10', '199', 'SV001', 'TG01']);
  });
});
