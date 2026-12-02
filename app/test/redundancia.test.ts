// Redundância: o app continua útil quando a internet, a TCGdex ou o aparelho dão problema.
import { describe, expect, it } from 'vitest';
import { KV, OfflineCache } from '../src/core/offlineCache';
import { TcgdexClient } from '../src/core/tcgdex';
import { fakeFetch, fixture } from './helpers';

const noSleep = async () => {};

function memoryKV(opts: { full?: boolean } = {}) {
  const m = new Map<string, string>();
  const kv: KV = {
    getItem: async (k) => m.get(k) ?? null,
    setItem: async (k, v) => { if (opts.full && !k.endsWith('_indice')) throw new Error('QuotaExceededError'); m.set(k, v); },
    removeItem: async (k) => { m.delete(k); },
  };
  return { kv, m };
}

describe('plano B da TCGdex', () => {
  it('TCGdex caiu: mostra a carta salva no aparelho e avisa que é a versão salva', async () => {
    const { kv } = memoryKV();
    const detail = fixture('card-sv03.5-199.json');
    let clock = 1_000_000;
    const online = new TcgdexClient(fakeFetch([[200, detail]]).fn, undefined, noSleep, 3, new OfflineCache(kv, 120, undefined, () => clock), 12000, () => clock);
    expect((await online.card('sv03.5-199'))?.card.name).toBe('Charizard ex');
    await new Promise((r) => setTimeout(r, 0)); // a gravação no aparelho é em segundo plano

    // Outro dia, app aberto de novo (memória vazia) e a TCGdex fora do ar
    clock += 2 * 24 * 60 * 60 * 1000;
    const down = fakeFetch([[503, null], [503, null], [503, null]]);
    const offline = new TcgdexClient(down.fn, undefined, noSleep, 3, new OfflineCache(kv, 120, undefined, () => clock), 12000, () => clock);
    const r = await offline.card('sv03.5-199');
    expect(r?.card.prices?.usd.holo).toBe(281.26);
    expect(offline.stale?.at).toBe(1_000_000);
    expect(down.calls.length).toBe(3); // tentou de verdade antes de usar a salva
  });

  it('nunca buscou e a TCGdex caiu: dá erro (a tela diz "confira a internet", não "não achei")', async () => {
    const c = new TcgdexClient(fakeFetch([[500, null], [500, null], [500, null]]).fn, undefined, noSleep, 3, new OfflineCache(memoryKV().kv));
    await expect(c.card('x')).rejects.toThrow('500');
  });

  it('busca: se todos os detalhes falham, é erro, não lista vazia', async () => {
    const list = [{ id: 'a-1', localId: '1', name: 'Pikachu' }, { id: 'b-2', localId: '2', name: 'Pikachu' }];
    const c = new TcgdexClient(fakeFetch([[200, list], [500, null], [500, null], [500, null], [500, null], [500, null], [500, null]]).fn, undefined, noSleep);
    await expect(c.search('pikachu')).rejects.toThrow();
  });

  it('busca: se só um detalhe falha, mostra os outros', async () => {
    const detail = fixture('card-sv03.5-199.json');
    const list = [{ id: 'sv03.5-199', localId: '199', name: 'Charizard ex' }, { id: 'x-1', localId: '1', name: 'Charizard ex' }];
    const fn = async (url: string) => url.endsWith('/x-1')
      ? { ok: false, status: 500, json: async () => null }
      : { ok: true, status: 200, json: async () => (url.includes('?name=') ? list : detail) };
    const r = await new TcgdexClient(fn, undefined, noSleep).search('charizard ex');
    expect(r.map((x) => x.card.id)).toEqual(['sv03.5-199']);
  });

  it('rede travada: desiste no tempo-limite em vez de girar para sempre', async () => {
    const hang = () => new Promise<never>(() => {});
    const c = new TcgdexClient(hang as any, undefined, noSleep, 2, null, 20);
    const t0 = Date.now();
    await expect(c.get('/sets')).rejects.toThrow('demorou');
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('mesma busca em seguida vem da memória (não gasta a TCGdex de novo)', async () => {
    const f = fakeFetch([[200, [{ id: 'sv03.5' }]]]);
    const c = new TcgdexClient(f.fn, undefined, noSleep);
    await c.get('/sets');
    await c.get('/sets');
    expect(f.calls.length).toBe(1);
  });
});

describe('cache no aparelho', () => {
  it('guarda só as mais recentes', async () => {
    const { kv, m } = memoryKV();
    const cache = new OfflineCache(kv, 2);
    await cache.set('/a', 1); await cache.set('/b', 2); await cache.set('/c', 3);
    expect(await cache.get('/a')).toBeNull();
    expect((await cache.get('/c'))?.value).toBe(3);
    expect([...m.keys()].filter((k) => !k.endsWith('_indice')).length).toBe(2);
  });

  it('versão salva velha demais (mais de 30 dias) não vale', async () => {
    let now = 0;
    const cache = new OfflineCache(memoryKV().kv, 10, 30 * 86400000, () => now);
    await cache.set('/a', 1);
    now = 31 * 86400000;
    expect(await cache.get('/a')).toBeNull();
  });

  it('aparelho cheio ou dado estragado: não quebra o app', async () => {
    const cache = new OfflineCache(memoryKV({ full: true }).kv);
    await expect(cache.set('/a', 1)).resolves.toBeUndefined();
    const { kv, m } = memoryKV();
    m.set('fichario:tcgdex:/x', '{estragado');
    expect(await new OfflineCache(kv).get('/x')).toBeNull();
  });
});
