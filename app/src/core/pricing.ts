import { Grade, GRADE_MULT, gradeName, GRADES } from './grades';
import { Card, CONDITION_MULT, CONDITION_NAME, OwnedCard, Variant, VARIANT_NAME } from './models';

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
 * Valor de uma cópia. Carta graduada com venda registrada usa esse preço real. Senão, usa o preço real da variante quando a fonte tem; estado (LP, MP...),
 * graduação e variante sem preço próprio entram como estimativa, e a tela diz isso.
 */
export function valueOf(card: Card, o: OwnedCard): Valuation | null {
  const real = card.prices?.graded?.by[o.grade];
  if (real) return { unitUSD: real.usd, estimate: false };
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
  return { unitUSD: base * CONDITION_MULT[o.condition] * (GRADE_MULT[o.grade] ?? 1), estimate };
}

/** Euro → dólar aproximado, só para mostrar o Cardmarket em US$ (o app usa dólar como padrão). */
export const EUR_USD = 1.08;

/** O que entrou no valor mostrado, em frases curtas (a tela mostra para a pessoa entender por que mudou ou não). */
export function explainValue(card: Card, o: OwnedCard): string[] {
  const real = card.prices?.graded?.by[o.grade];
  if (real) return [`${gradeName(o.grade)}: preço real de ${real.sales} venda${real.sales === 1 ? '' : 's'} (eBay e Fanatics, pelo PokemonPriceTracker). Estado e variante não mudam este valor.`];
  const u = card.prices?.usd;
  if (!u) return [];
  const out: string[] = [];
  const has = Object.keys(u) as Variant[];
  if (u[o.variant] != null) out.push(`Preço do TCGplayer para ${VARIANT_NAME[o.variant]}.`);
  else if (has.length) out.push(`Sem preço próprio para ${VARIANT_NAME[o.variant]}: usando o de ${VARIANT_NAME[has.includes('holo') ? 'holo' : has[0]]}${VARIANT_FALLBACK[o.variant] !== 1 ? ` × ${VARIANT_FALLBACK[o.variant]}` : ''}.`);
  if (o.condition !== 'NM') out.push(`${CONDITION_NAME[o.condition]}: ${Math.round(CONDITION_MULT[o.condition] * 100)}% do preço de uma quase nova (estimativa).`);
  if (o.grade !== 'none') out.push(GRADE_MULT[o.grade]
    ? `${gradeName(o.grade)}: cerca de ${GRADE_MULT[o.grade].toString().replace('.', ',')}× o preço sem graduação (estimativa).`
    : `${gradeName(o.grade)}: ainda sem preço desta nota. O valor acima é o da carta sem graduação; a graduada costuma valer mais.`);
  out.push('Idioma: a fonte só tem preço das cartas em inglês, então o idioma não muda o valor.');
  return out;
}

export const lineValue = (card: Card, o: OwnedCard) => (valueOf(card, o)?.unitUSD ?? 0) * o.quantity;

export type GradeRow = { grade: Grade; label: string; usd: number | null; sales: number | null; estimate: boolean };

/** Uma linha por nota: preço real de vendas, estimativa (PSA 9, PSA 10, CGC 9.5) ou sem preço. `chosen` entra mesmo se for uma nota rara. */
export function gradeTable(card: Card, chosen: Grade = 'none'): GradeRow[] {
  const base = headlineUSD(card);
  const list = chosen === 'none' || GRADES.includes(chosen) ? GRADES : [chosen, ...GRADES];
  return list.map((grade) => {
    const real = card.prices?.graded?.by[grade];
    const mult = GRADE_MULT[grade];
    return { grade, label: gradeName(grade), usd: real?.usd ?? (mult && base != null ? base * mult : null), sales: real?.sales ?? null, estimate: !real };
  });
}

/** Vendas concluídas no eBay desta carta nesta nota. */
export function soldLink(card: Card, grade: Grade, official?: number | null): string {
  const numero = official && /^\d+$/.test(card.number) ? `${card.number}/${official}` : card.number;
  return `https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=${encodeURIComponent([card.name, numero, gradeName(grade)].join(' '))}`;
}

export function conditionTable(card: Card): { label: string; usd: number }[] {
  const b = headlineUSD(card);
  if (b == null) return [];
  return [
    { label: 'NM · quase nova', usd: b },
    { label: 'LP · pouco jogada', usd: b * CONDITION_MULT.LP },
    { label: 'MP · moderadamente jogada', usd: b * CONDITION_MULT.MP },
  ];
}

export type StoreLink = { name: string; detail: string; url: string; brazil: boolean };

/** Links de busca nas lojas (não inventamos preço de loja). */
export function storeLinks(card: Card, setName: string | null | undefined, brazil: boolean, official?: number | null): StoreLink[] {
  // Como as lojas escrevem: "Charizard ex 199/165" + nome da coleção
  const numero = official && /^\d+$/.test(card.number) ? `${card.number}/${official}` : card.number;
  const completo = [card.name, numero, setName ?? ''].filter(Boolean).join(' ');
  const curto = [card.name, numero].filter(Boolean).join(' ');
  const e = encodeURIComponent;
  const tp = card.prices?.tcgplayerId;
  const cm = card.prices?.cardmarketId;
  const out: StoreLink[] = [
    { name: 'TCGplayer', detail: tp ? 'Abre esta carta, preço de mercado nos EUA' : 'Preço de mercado nos EUA',
      url: tp ? `https://www.tcgplayer.com/product/${tp}` : `https://www.tcgplayer.com/search/pokemon/product?productLineName=pokemon&q=${e(curto)}`, brazil: false },
    { name: 'eBay', detail: 'Vendas concluídas desta carta', url: `https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=${e(completo)}`, brazil: false },
    { name: 'PriceCharting', detail: 'Histórico e cartas graduadas', url: `https://www.pricecharting.com/search-products?type=prices&q=${e(completo)}`, brazil: false },
    { name: 'Cardmarket', detail: cm ? 'Abre esta carta, mercado europeu' : 'Mercado europeu',
      url: cm ? `https://www.cardmarket.com/en/Pokemon/Products?idProduct=${cm}` : `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${e(curto)}`, brazil: false },
  ];
  if (brazil) {
    out.push({ name: 'Liga Pokémon', detail: 'Lojas do Brasil', url: `https://www.ligapokemon.com.br/?view=cards/search&card=${e(curto)}`, brazil: true });
    out.push({ name: 'Mercado Livre', detail: 'Anúncios no Brasil', url: `https://lista.mercadolivre.com.br/${e(completo.replace(/\//g, ' ').replace(/\s+/g, '-'))}`, brazil: true });
  }
  return out;
}
