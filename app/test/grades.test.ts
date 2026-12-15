import { describe, expect, it } from 'vitest';
import { addCard } from '../src/core/collection';
import { fetchGraded, gradeName, GRADES, isGrade, readGrades, separarNota } from '../src/core/grades';
import { appData } from '../src/core/normalize';
import { explainValue, gradeTable, soldLink, valueOf } from '../src/core/pricing';
import { gradeFrom } from '../src/core/scan';
import { mapCard, parseQuery, TcgdexClient } from '../src/core/tcgdex';
import { emptyData } from '../src/core/models';
import raw from './fixtures/card-sv03.5-199.json';

const sales = {
  psa10: { count: 84, medianPrice: 1050, smartMarketPrice: { price: 2000, confidence: 'low' } },
  cgc9_5: { count: 12, medianPrice: 480, smartMarketPrice: { price: 470, confidence: 'high' } },
  cgc10: { count: 30, medianPrice: 700, labels: { pristine: { count: 12, medianPrice: 1600 }, gemMint: { count: 18, medianPrice: 460 } } },
  bgs10: { count: 0, labels: { blackLabel: { count: 2, medianPrice: 30000 } } },
};
const copy = { quantity: 1, condition: 'NM', variant: 'holo', grade: 'none', lang: 'EN' } as const;

describe('cartas graduadas', () => {
  it('a nota escrita na busca não vira número da carta', () => {
    expect(separarNota('charizard ex 199 pristine 10')).toEqual({ texto: 'charizard ex 199', nota: 'cgc10pristine' });
    expect(separarNota('psa10 charizard 4/102')).toEqual({ texto: 'charizard 4/102', nota: 'psa10' });
    expect(separarNota('pikachu 25 bgs black label')).toEqual({ texto: 'pikachu 25', nota: 'bgs10black' });
    expect(parseQuery('Charizard ex 199 CGC 10')).toEqual({ name: 'Charizard ex', number: '199' });
    for (const q of ['pikachu 10', 'Ace Trainer 69', 'charizard 10/102', 'Perfect Order']) expect(separarNota(q)).toEqual({ texto: q, nota: null });
  });

  it('a busca acha a carta com a nota escrita', async () => {
    const urls: string[] = [];
    const tcg = new TcgdexClient(async (u) => {
      urls.push(u);
      return { ok: true, status: 200, json: async () => (u.includes('/cards?') ? [{ id: 'sv03.5-199', localId: '199', name: 'Charizard ex' }, { id: 'x-10', localId: '10', name: 'Charizard ex' }] : raw) };
    });
    const r = await tcg.search('charizard ex 199 pristine 10');
    expect(r.map((x) => x.card.id)).toEqual(['sv03.5-199']);
    expect(urls[0]).toContain('name=charizard%20ex');
  });

  it('lê a etiqueta da foto', () => {
    const id = (o: object) => ({ is_card: true, name: 'x', number: '1', set_total: '', set_name: '', rarity: '', type: '', language: '', confidence: 1, grade_company: '', grade: '', grade_label: '', ...o });
    expect(gradeFrom(id({ grade_company: 'cgc', grade: '10', grade_label: 'PRISTINE' }))).toBe('cgc10pristine');
    expect(gradeFrom(id({ grade_company: 'bgs', grade: '9.5', grade_label: 'GEM MINT' }))).toBe('bgs95');
    expect(gradeFrom(id({ grade_company: 'bgs', grade: '10', grade_label: 'BLACK LABEL' }))).toBe('bgs10black');
    expect(gradeFrom(id({ grade_company: 'outra', grade: '10' }))).toBe('none');
    expect(gradeFrom(id({ grade_company: 'nenhuma' }))).toBe('none');
  });

  it('separa o Pristine do CGC 10 e usa o preço real', () => {
    expect(readGrades(sales)).toEqual({ psa10: { usd: 1050, sales: 84 }, cgc95: { usd: 470, sales: 12 }, cgc10: { usd: 460, sales: 18 }, cgc10pristine: { usd: 1600, sales: 12 }, bgs10black: { usd: 30000, sales: 2 } });
    const c = mapCard(raw);
    const com = { ...c, prices: { ...c.prices!, graded: { at: '2026-12-15T00:00:00Z', by: readGrades(sales) } } };
    expect(valueOf(com, { ...copy, grade: 'cgc10pristine' })).toEqual({ unitUSD: 1600, estimate: false });
    expect(explainValue(com, { ...copy, grade: 'cgc10pristine' })[0]).toMatch(/preço real de 12 vendas/);
    expect(gradeTable(com).find((r) => r.grade === 'cgc10pristine')).toMatchObject({ usd: 1600, sales: 12, estimate: false });
    // Sem preço real: estimativa só onde já existia; nas outras, nada inventado
    expect(gradeTable(c).find((r) => r.grade === 'psa10')).toMatchObject({ estimate: true });
    expect(gradeTable(c).find((r) => r.grade === 'cgc10pristine')?.usd).toBeNull();
    expect(explainValue(c, { ...copy, grade: 'cgc10pristine' }).join(' ')).toMatch(/ainda sem preço desta nota/);
    expect(gradeTable(c, 'psa7')[0].label).toBe('PSA 7');
    expect(decodeURIComponent(soldLink(c, 'cgc10pristine', 165))).toContain('Charizard ex 199/165 CGC Pristine 10');
  });

  it('guarda a nota, o preço e o código da loja; dados antigos continuam abrindo', () => {
    const c = mapCard(raw);
    const com = { ...c, prices: { ...c.prices!, graded: { at: '2026-12-15T00:00:00Z', by: { cgc10pristine: { usd: 1600, sales: 12 } } } } };
    let d = addCard(emptyData(), com, null, { grade: 'cgc10pristine' });
    d = addCard(d, c, null); // escanear de novo não apaga o preço graduado
    const lido = appData(JSON.parse(JSON.stringify(d)));
    expect(lido.owned[c.id]).toMatchObject({ grade: 'cgc10pristine', quantity: 2 });
    expect(lido.knownCards[c.id].prices).toMatchObject({ tcgplayerId: 517045, graded: { by: { cgc10pristine: { usd: 1600, sales: 12 } } } });
    for (const g of ['psa9', 'psa10', 'cgc95', 'none', ...GRADES]) expect(isGrade(g)).toBe(true);
    for (const g of ['psa11', 'xyz', '', null]) expect(isGrade(g)).toBe(false);
    expect(gradeName('cgc95')).toBe('CGC 9.5');
  });

  it('avisa quando a chave é ruim ou os créditos acabaram', async () => {
    const f = (status: number, body: unknown = {}) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
    await expect(fetchGraded(1, 'k', f(401))).rejects.toThrow(/não foi aceita/);
    await expect(fetchGraded(1, 'k', f(429))).rejects.toThrow(/créditos grátis/);
    await expect(fetchGraded(1, 'k', f(500))).rejects.toThrow(/não responderam/);
    expect((await fetchGraded(1, 'k', f(404))).by).toEqual({});
    expect((await fetchGraded(1, 'k', f(200, { data: [{ ebay: { salesByGrade: sales } }] }))).by.psa10.usd).toBe(1050);
  });
});
