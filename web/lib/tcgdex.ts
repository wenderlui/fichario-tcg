// Consulta de cartas na TCGdex (gratuita, sem chave): https://tcgdex.dev
// Preços: TCGplayer (USD) e Cardmarket (EUR), quando a carta está listada.

import { outrosNomes, separarNota } from './graduacao';

const BASE = 'https://api.tcgdex.net/v2/en';

export type PriceVariant = { variant: string; market: number | null; low: number | null };

export type Card = {
  id: string;
  name: string;
  number: string;
  setName: string;
  setTotal: number | null;
  rarity: string | null;
  image: string | null; // URL pronta para <img>
  prices: PriceVariant[]; // TCGplayer, em USD
  priceUsd: number | null; // melhor preço de mercado para mostrar
  priceEur: number | null; // Cardmarket (tendência)
};

type Brief = { id: string; localId: string; name: string; image?: string };

const VARIANT_LABEL: Record<string, string> = {
  normal: 'Normal',
  holo: 'Holo',
  holofoil: 'Holo',
  reverse: 'Reverse Holo',
  'reverse-holofoil': 'Reverse Holo',
  '1st-edition': '1ª Edição',
  '1st-edition-holofoil': '1ª Edição Holo',
};

const stripZeros = (s: string) => s.replace(/^0+(?=\d)/, '').toLowerCase();

/** Separa "charizard ex 074/198" em nome + número. */
export function parseQuery(q: string): { name: string; number: string | null } {
  // A nota da carta graduada ("pristine 10", "psa 10") sai antes: o 10 não é o número da carta.
  q = separarNota(q).texto;
  const tokens = q.trim().split(/\s+/);
  const last = tokens[tokens.length - 1] ?? '';
  const m = last.match(/^#?([a-z]{0,5}\d+[a-z]?)(?:\/\d+)?$/i);
  if (tokens.length > 1 && m) {
    return { name: tokens.slice(0, -1).join(' '), number: m[1] };
  }
  return { name: q.trim(), number: null };
}

async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { next: { revalidate: 3600 } });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

export async function getCard(id: string): Promise<Card | null> {
  const raw = await getJson<any>(`${BASE}/cards/${encodeURIComponent(id)}`);
  if (!raw) return null;

  const tp = raw.pricing?.tcgplayer ?? {};
  const prices: PriceVariant[] = Object.entries(tp)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([k, v]: [string, any]) => ({
      variant: VARIANT_LABEL[k] ?? k,
      market: v.marketPrice ?? v.midPrice ?? null,
      low: v.lowPrice ?? null,
    }))
    .filter((p) => p.market != null || p.low != null);

  const markets = prices.map((p) => p.market).filter((n): n is number => n != null);
  const cm = raw.pricing?.cardmarket;

  return {
    id: raw.id,
    name: raw.name,
    number: raw.localId,
    setName: raw.set?.name ?? '',
    setTotal: raw.set?.cardCount?.official ?? null,
    rarity: raw.rarity ?? null,
    image: raw.image ? `${raw.image}/high.webp` : null,
    prices,
    priceUsd: markets.length ? Math.max(...markets) : null,
    priceEur: cm?.trend ?? cm?.avg ?? null,
  };
}

/** Busca por nome (e número, se tiver). Retorna até `limit` cartas com preço. */
export async function searchCards(q: string, limit = 12): Promise<Card[]> {
  const { name, number } = parseQuery(q);
  if (name.length < 2) return [];

  let list: Brief[] | null = null;
  for (const n of outrosNomes(name)) {
    list = await getJson<Brief[]>(`${BASE}/cards?name=${encodeURIComponent(n)}`);
    if (list?.length) break;
  }
  if (!list?.length) return [];

  let candidates = list;
  if (number) {
    const exact = list.filter((c) => stripZeros(c.localId) === stripZeros(number));
    if (exact.length) candidates = exact;
  }
  // As mais recentes costumam vir no fim da lista
  candidates = [...candidates].reverse().slice(0, limit);

  const cards = await Promise.all(candidates.map((c) => getCard(c.id)));
  return cards.filter((c): c is Card => c !== null);
}

export const formatUsd = (n: number | null) =>
  n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
