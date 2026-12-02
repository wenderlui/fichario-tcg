import { describe, expect, it } from 'vitest';
import * as C from '../src/core/collection';
import { emptyData } from '../src/core/models';
import { appData } from '../src/core/normalize';
import { bulbasaur, charizardSIR, mk, pikachu, sample, set151 } from './helpers';

describe('coleção', () => {
  it('adicionar segue a coleção, tira dos desejos e guarda nas recentes', () => {
    let d = C.toggleWish(emptyData(), charizardSIR, set151);
    expect(d.wishlist).toEqual(['sv03.5-199']);
    d = C.addCard(d, charizardSIR, set151);
    expect(d.owned['sv03.5-199']).toMatchObject({ quantity: 1, variant: 'holo' });
    expect(d.wishlist).toEqual([]);
    expect(d.followedSets).toEqual(['sv03.5']);
    expect(d.recent[0]).toBe('sv03.5-199');
    d = C.addCard(d, charizardSIR, set151);
    expect(d.owned['sv03.5-199'].quantity).toBe(2);
  });

  it('não altera os dados originais (Desfazer seguro)', () => {
    const before = sample();
    const copy = JSON.stringify(before);
    C.addCard(before, charizardSIR, set151);
    C.removeCard(before, 'sv03.5-001');
    expect(JSON.stringify(before)).toBe(copy);
  });

  it('totais e repetidas', () => {
    const d = sample();
    const t = C.totals(d);
    expect(t.copies).toBe(6);
    expect(t.unique).toBe(4);
    expect(t.valueUSD).toBeCloseTo(0.25 + 18 * 3.6 + 1.1 * 3 + 350 * 0.85, 2);
    expect(t.estimate).toBe(true);
    expect(C.duplicates(d).map((x) => [x.card.id, x.extra])).toEqual([['sv03.5-025', 2]]);
    expect(C.ownedInSet(d, 'sv03.5')).toBe(3);
  });

  it('editar, remover e tirar repetida', () => {
    let d = C.removeOneDuplicate(sample(), 'sv03.5-025');
    expect(d.owned['sv03.5-025'].quantity).toBe(2);
    expect(C.removeOneDuplicate(d, 'sv03.5-001').owned['sv03.5-001'].quantity).toBe(1);
    const added = d.owned['base1-4'].addedAt;
    d = C.updateCard(d, 'base1-4', { ...d.owned['base1-4'], condition: 'DMG', grade: 'psa9' });
    expect(d.owned['base1-4']).toMatchObject({ condition: 'DMG', grade: 'psa9', addedAt: added });
    d = C.updateCard(d, 'base1-4', { ...d.owned['base1-4'], quantity: 0 });
    expect(d.owned['base1-4']).toBeUndefined();
    expect(d.knownCards['base1-4']).toBeUndefined();
  });

  it('remover coleção leva cartas, desejos e meta; esvaziar mantém a coleção', () => {
    const s = { ...sample(), goal: { set: 'sv03.5', deadline: 'dezembro' } };
    const u = C.unfollow(s, 'sv03.5');
    expect(u.followedSets).toEqual(['base1']);
    expect(C.ownedInSet(u, 'sv03.5')).toBe(0);
    expect(u.wishlist).toEqual([]);
    expect(u.goal).toBeNull();
    const e = C.clearSet(sample(), 'sv03.5');
    expect(e.followedSets).toContain('sv03.5');
    expect(C.ownedInSet(e, 'sv03.5')).toBe(0);
  });

  it('coleção personalizada: cria, reaproveita pelo nome e não tem preço', () => {
    let r = C.addCustomCard(emptyData(), { setName: 'Promos de evento', setCode: 'EVT', name: 'Pikachu Carimbado', number: 'EVT01/??', type: 'lightning' }, 'abc');
    expect(r.cardId).toBe('cabc-EVT01');
    expect(C.cardById(r.data, r.cardId)).toMatchObject({ verified: false, prices: null });
    expect(C.setById(r.data, 'cabc')?.custom).toBe(true);
    r = C.addCustomCard(r.data, { setName: 'promos de EVENTO', name: 'Pikachu', number: 'EVT01', type: 'lightning' }, 'zzz');
    expect(r.data.customSets.length).toBe(1);
    expect(r.cardId).toBe('cabc-EVT01b');
    expect(C.totals(r.data).valueUSD).toBe(0);
  });

  it('CSV protegido contra fórmulas', () => {
    const d = C.addCard(emptyData(), mk('s-1', 's', '1', '=HYPERLINK("x"), mal', {}, 2), { id: 's', name: 'Teste' });
    const csv = C.toCSV(d);
    expect(csv.startsWith('colecao,numero,carta')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x""), mal"`);
    expect(csv).toContain(',2.00');
  });

  it('texto para mandar a um amigo', () => {
    const t = C.shareText(sample());
    expect(t).toContain('Quero:\n• Charizard ex SIR (MEW 199)');
    expect(t).toContain('Pikachu ● (MEW 025) ×2');
  });

  it('dados salvos voltam iguais e dados estranhos são descartados', () => {
    const d = sample();
    expect(appData(JSON.parse(JSON.stringify(d)))).toEqual(d);
    const weird = appData({
      owned: { 'sv03.5-001': { quantity: 2 }, ghost: { quantity: 1 }, 'sv03.5-025': { quantity: 0 } },
      knownCards: { 'sv03.5-001': bulbasaur, 'sv03.5-025': pikachu, x: { id: 'outro', setId: 's' } },
      layout: { home: ['wish', 'hack', 'value', 'wish'], theme: 'arco-iris', grid: 7 },
      settings: { usdToBRL: -3 }, futureField: true,
    });
    expect(Object.keys(weird.owned)).toEqual(['sv03.5-001']);
    expect(weird.owned['sv03.5-001']).toMatchObject({ quantity: 2, condition: 'NM', variant: 'normal' });
    expect(weird.knownCards.x).toBeUndefined();
    expect(weird.layout).toEqual({ home: ['wish', 'value'], theme: 'fire', grid: 3 });
    expect(weird.settings.usdToBRL).toBe(5.8);
    expect(appData(null)).toEqual(emptyData());
  });
});

describe('junção da nuvem com o aparelho (nuvem fora do ar)', () => {
  it('não perde cartas de nenhum dos dois lados', async () => {
    const { mergeData } = await import('../src/core/collection');
    const { emptyData } = await import('../src/core/models');
    const remote = emptyData();
    remote.owned = { a: { quantity: 1, condition: 'NM', variant: 'normal', grade: 'none', lang: 'PT' } } as any;
    remote.wishlist = ['b', 'c'];
    remote.followedSets = ['sv03.5'];
    const local = emptyData();
    local.owned = { b: { quantity: 2, condition: 'LP', variant: 'holo', grade: 'none', lang: 'EN' } } as any;
    local.followedSets = ['base1'];
    local.layout = { ...local.layout, theme: 'water' } as any;
    const m = mergeData(remote, local);
    expect(Object.keys(m.owned).sort()).toEqual(['a', 'b']);
    expect(m.wishlist).toEqual(['c']); // 'b' agora é carta que tem
    expect(m.followedSets.sort()).toEqual(['base1', 'sv03.5']);
    expect((m.layout as any).theme).toBe('water');
  });
});
