// Catálogo de cartas: TCGdex (https://tcgdex.dev), grátis e sem chave. Preços: TCGplayer (US$)
// e Cardmarket (€). A mesma fonte do site (web/lib/tcgdex.ts) e do bot (bot/src/cards.js).
import { Card, CardSet, energyFromApi, rarityFromApi, Variant } from './models';
import { outrosNomes, separarNota } from './grades';
import { OfflineCache } from './offlineCache';

export const TCGDEX = 'https://api.tcgdex.net/v2/en';

export type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

const VARIANT_KEYS: Record<string, Variant> = {
  normal: 'normal', unlimited: 'normal', holofoil: 'holo', 'unlimited-holofoil': 'holo', holo: 'holo',
  'reverse-holofoil': 'reverse', reverse: 'reverse', '1st-edition': 'first', '1st-edition-holofoil': 'first',
};

/** Imagem da carta em tamanho pequeno ou grande. */
export const cardImage = (base: string | null | undefined, size: 'low' | 'high' = 'low') => (base ? `${base}/${size}.webp` : null);

export function mapSet(raw: any): CardSet {
  return {
    id: String(raw.id),
    name: String(raw.name ?? raw.id),
    code: raw.abbreviation?.official ?? raw.tcgOnline ?? null,
    official: raw.cardCount?.official ?? null,
    total: raw.cardCount?.total ?? null,
    year: raw.releaseDate ? Number(String(raw.releaseDate).slice(0, 4)) || null : null,
    serie: raw.serie?.name ?? null,
    logo: raw.logo ? `${raw.logo}.webp` : null,
    symbol: raw.symbol ? `${raw.symbol}.webp` : null,
  };
}

/** Converte `/cards/{id}` da TCGdex na nossa carta. */
export function mapCard(raw: any): Card {
  const usd: Partial<Record<Variant, number>> = {};
  const tp = raw.pricing?.tcgplayer ?? {};
  for (const [k, v] of Object.entries<any>(tp)) {
    const variant = VARIANT_KEYS[k];
    if (!variant || !v || typeof v !== 'object') continue;
    const p = v.marketPrice ?? v.midPrice;
    if (typeof p === 'number' && p > 0 && usd[variant] == null) usd[variant] = p;
  }
  const tcgplayerId = Object.values<any>(tp).find((v) => v && typeof v === 'object' && Number.isFinite(v.productId))?.productId as number | undefined;
  const cm = raw.pricing?.cardmarket;
  const cardmarketId = Number.isFinite(cm?.idProduct) ? (cm.idProduct as number) : undefined;
  const eur = typeof cm?.trend === 'number' && cm.trend > 0 ? cm.trend : typeof cm?.avg === 'number' && cm.avg > 0 ? cm.avg : null;
  const hasPrice = Object.keys(usd).length > 0 || eur != null;
  return {
    id: String(raw.id),
    setId: String(raw.set?.id ?? String(raw.id).split('-').slice(0, -1).join('-')),
    number: String(raw.localId ?? ''),
    name: String(raw.name ?? ''),
    type: raw.category === 'Pokemon' ? energyFromApi(raw.types?.[0]) : 'colorless',
    rarity: rarityFromApi(raw.rarity),
    image: raw.image ?? null,
    prices: hasPrice ? { usd, ...(eur != null ? { eur } : {}), ...((tp.updated ?? cm?.updated) ? { updatedAt: tp.updated ?? cm?.updated } : {}),
      ...(tcgplayerId ? { tcgplayerId } : {}), ...(cardmarketId ? { cardmarketId } : {}) } : null,
    verified: true,
  };
}

/** Carta da lista resumida (dentro da coleção): sem tipo, raridade e preço. */
export function mapBrief(raw: any, setId: string): Card {
  return { id: String(raw.id), setId, number: String(raw.localId ?? ''), name: String(raw.name ?? ''), type: 'colorless',
    rarity: 'R', image: raw.image ?? null, prices: null, verified: true, partial: true };
}

/** Separa "charizard ex 074/198" em nome + número (igual ao site). */
export function parseQuery(q: string): { name: string; number: string | null } {
  // A nota da carta graduada ("pristine 10", "psa 10") sai antes: o 10 não é o número da carta.
  q = separarNota(q).texto;
  const tokens = q.trim().split(/\s+/);
  const last = tokens[tokens.length - 1] ?? '';
  const m = last.match(/^#?([a-z]{0,5}\d+[a-z]?)(?:\/\d+)?$/i);
  if (tokens.length > 1 && m) return { name: tokens.slice(0, -1).join(' '), number: m[1] };
  return { name: q.trim(), number: null };
}

const stripZeros = (s: string) => s.replace(/^0+(?=\d)/, '').toLowerCase();

export type Sleep = (ms: number) => Promise<void>;

/** Data de quando a resposta salva foi buscada (para a tela avisar "preço de dd/mm"). */
export type StaleInfo = { path: string; at: number };

export class TcgdexClient {
  /** Última vez que o app usou uma resposta salva porque a TCGdex não respondeu (null = tudo ao vivo). */
  stale: StaleInfo | null = null;
  private memory = new Map<string, { at: number; value: unknown }>();

  constructor(
    private fetchFn: Fetch = (u, i) => fetch(u, i as RequestInit) as any,
    private base = TCGDEX,
    private sleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    private attempts = 3,
    private offline: OfflineCache | null = null,
    private timeoutMs = 12000,
    private now: () => number = () => Date.now(),
  ) {}

  /** Liga o plano B no aparelho depois de criado (o store faz isso com o AsyncStorage). */
  useOffline(cache: OfflineCache) { this.offline = cache; }

  /** Uma tentativa com tempo-limite: rede lenta não deixa a tela girando para sempre. */
  private async fetchOnce(url: string) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { ctrl?.abort(); reject(new Error('A TCGdex demorou demais')); }, this.timeoutMs);
    });
    try {
      return await Promise.race([this.fetchFn(url, ctrl ? { signal: ctrl.signal } : undefined), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * GET com nova tentativa em falhas passageiras (rede, 429, 5xx). 404 vira null.
   * Respostas iguais em menos de 5 min vêm da memória. Se tudo falhar, usa a última resposta salva
   * no aparelho (e marca `stale`); só lança erro se nunca buscou isso antes.
   */
  async get<T = any>(path: string): Promise<T | null> {
    const hot = this.memory.get(path);
    if (hot && this.now() - hot.at < 5 * 60 * 1000) return hot.value as T;
    let lastErr: unknown = null;
    for (let i = 0; i < this.attempts; i++) {
      try {
        const res = await this.fetchOnce(this.base + path);
        if (res.ok) {
          const value = (await res.json()) as T;
          this.remember(path, value);
          return value;
        }
        if (res.status === 404) return null;
        lastErr = new Error(`TCGdex respondeu ${res.status}`);
        if (res.status !== 429 && res.status < 500) break;
      } catch (e) {
        lastErr = e;
      }
      if (i < this.attempts - 1) await this.sleep(500 * 2 ** i);
    }
    const saved = (hot ? { at: hot.at, value: hot.value } : null) ?? (await this.offline?.get<T>(path)) ?? null;
    if (saved) {
      this.stale = { path, at: saved.at };
      return saved.value as T;
    }
    throw lastErr ?? new Error('Falha na TCGdex');
  }

  private remember(path: string, value: unknown) {
    this.memory.delete(path);
    this.memory.set(path, { at: this.now(), value });
    if (this.memory.size > 300) this.memory.delete(this.memory.keys().next().value!);
    this.stale = null;
    void this.offline?.set(path, value);
  }

  async card(id: string): Promise<{ card: Card; set: CardSet } | null> {
    const raw = await this.get(`/cards/${encodeURIComponent(id)}`);
    return raw ? { card: mapCard(raw), set: mapSet(raw.set ?? { id: raw.id }) } : null;
  }

  async sets(): Promise<CardSet[]> {
    const raw = (await this.get<any[]>('/sets')) ?? [];
    return raw.map(mapSet).reverse(); // a TCGdex lista das mais antigas para as mais novas
  }

  async set(id: string): Promise<{ set: CardSet; cards: Card[] } | null> {
    const raw = await this.get(`/sets/${encodeURIComponent(id)}`);
    if (!raw) return null;
    const set = mapSet(raw);
    return { set, cards: (raw.cards ?? []).map((c: any) => mapBrief(c, set.id)) };
  }

  /** Lista resumida pelo nome; se não vier nada, tenta como a fonte escreve ("Tyranitar-GX" → "Tyranitar GX"). */
  private async byName(name: string): Promise<any[]> {
    for (const n of outrosNomes(name)) {
      const list = await this.get<any[]>(`/cards?name=${encodeURIComponent(n)}`);
      if (list?.length) return list;
    }
    return [];
  }

  /** Busca por nome (e número, se tiver). Traz o detalhe (com preço) das `limit` primeiras. */
  async search(q: string, limit = 12): Promise<{ card: Card; set: CardSet }[]> {
    const { name, number } = parseQuery(q);
    if (name.length < 2) return [];
    const list = await this.byName(name);
    let candidates = list;
    if (number) {
      const exact = list.filter((c) => stripZeros(String(c.localId)) === stripZeros(number));
      if (exact.length) candidates = exact;
    }
    candidates = [...candidates].reverse().slice(0, limit); // as mais novas vêm no fim
    const settled = await Promise.allSettled(candidates.map((c) => this.card(c.id)));
    // Todas falharam: é a TCGdex fora, não "não achei" (a tela mostra o aviso certo).
    if (settled.length && settled.every((x) => x.status === 'rejected')) throw (settled[0] as PromiseRejectedResult).reason;
    const out = settled.map((x) => (x.status === 'fulfilled' ? x.value : null));
    return out.filter((x): x is { card: Card; set: CardSet } => !!x);
  }

  /** Acha a carta lida no scan: nome + número (+ total da coleção, quando houver). */
  async find(name: string, number: string, official: number | null): Promise<{ card: Card; set: CardSet } | null> {
    if (!name.trim()) return null;
    const list = await this.byName(name.trim());
    const n = stripZeros(number.split('/')[0] ?? '');
    const hits = list.filter((c) => stripZeros(String(c.localId)) === n).reverse().slice(0, 8);
    const details = (await Promise.all(hits.map((c) => this.card(c.id).catch(() => null)))).filter((x): x is { card: Card; set: CardSet } => !!x);
    return (official != null ? details.find((d) => d.set.official === official) : undefined) ?? details[0] ?? null;
  }
}
