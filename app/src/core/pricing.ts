import { Card, CONDITION_MULT, GRADE_MULT, OwnedCard, Variant } from './models';

/** Preço principal: a variante mais comum que tiver valor. */
export function headlineUSD(card: Card): number | null {
  const u = card.prices?.usd;
  if (!u) return null;
  for (const v of ['holo', 'normal', 'reverse', 'first'] as Variant[]) if (u[v]) return u[v]!;
  return null;
}

const VARIANT_FALLBACK: Record<Variant, number> = { normal: 1, holo: 1, reverse: 1.3, first: 3.5 };

export type Valuation = { unitUSD: number; estimate: boolean };

/**
 * Valor de uma cópia. Usa o preço real da variante quando a fonte tem; estado (LP, MP...),
 * graduação e variante sem preço próprio entram como estimativa, e a tela diz isso.
 */
export function valueOf(card: Card, o: OwnedCard): Valuation | null {
  const u = card.prices?.usd;
  if (!u) return null;
  let base = u[o.variant] ?? null;
  let estimate = false;
  if (base == null) {
    const h = headlineUSD(card);
    if (h == null) return null;
    base = h * VARIANT_FALLBACK[o.variant];
    if (VARIANT_FALLBACK[o.variant] !== 1) estimate = true;
  }
  if (o.condition !== 'NM' || o.grade !== 'none') estimate = true;
  return { unitUSD: base * CONDITION_MULT[o.condition] * GRADE_MULT[o.grade], estimate };
}

export const lineValue = (card: Card, o: OwnedCard) => (valueOf(card, o)?.unitUSD ?? 0) * o.quantity;

export function conditionTable(card: Card): { label: string; usd: number }[] {
  const b = headlineUSD(card);
  if (b == null) return [];
  return [
    { label: 'NM · quase nova', usd: b },
    { label: 'LP · pouco jogada', usd: b * CONDITION_MULT.LP },
    { label: 'MP · moderadamente jogada', usd: b * CONDITION_MULT.MP },
    { label: 'PSA 9', usd: b * GRADE_MULT.psa9 },
    { label: 'PSA 10', usd: b * GRADE_MULT.psa10 },
  ];
}

export type StoreLink = { name: string; detail: string; url: string; brazil: boolean };

/** Links de busca nas lojas (não inventamos preço de loja). */
export function storeLinks(card: Card, setName: string | null | undefined, brazil: boolean): StoreLink[] {
  const q = [card.name, setName ?? '', card.number].filter(Boolean).join(' ');
  const e = encodeURIComponent(q);
  const out: StoreLink[] = [
    { name: 'TCGplayer', detail: 'Preço de mercado nos EUA', url: `https://www.tcgplayer.com/search/pokemon/product?q=${e}`, brazil: false },
    { name: 'eBay', detail: 'Vendas concluídas', url: `https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=${e}`, brazil: false },
    { name: 'PriceCharting', detail: 'Histórico e cartas graduadas', url: `https://www.pricecharting.com/search-products?type=prices&q=${e}`, brazil: false },
    { name: 'Cardmarket', detail: 'Mercado europeu', url: `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${e}`, brazil: false },
  ];
  if (brazil) {
    out.push({ name: 'Liga Pokémon', detail: 'Lojas do Brasil', url: `https://www.ligapokemon.com.br/?view=cards/search&card=${e}`, brazil: true });
    out.push({ name: 'Mercado Livre', detail: 'Anúncios no Brasil', url: `https://lista.mercadolivre.com.br/${encodeURIComponent(q.replace(/\s+/g, '-'))}`, brazil: true });
  }
  return out;
}
