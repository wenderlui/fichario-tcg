// Operações da coleção. Funções puras: recebem os dados e devolvem uma cópia nova,
// o que deixa o Desfazer trivial (basta guardar a versão anterior).
import { AppData, Card, CardSet, CustomSet, EnergyType, isFoil, OwnedCard, Rarity, RARITY_SYMBOL } from './models';
import type { Grade } from './grades';
import { lineValue, valueOf, headlineUSD } from './pricing';
import { fold, numberLess, sanitizeCode } from './text';

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Cópia da carta para guardar, sem a marca de "resumida". */
const keep = (c: Card): Card => { const { partial, ...rest } = c; return rest; };

export function cardById(d: AppData, id: string): Card | null {
  if (d.knownCards[id]) return d.knownCards[id];
  for (const s of d.customSets) { const c = s.cards.find((x) => x.id === id); if (c) return c; }
  return null;
}

export const customAsSet = (s: CustomSet): CardSet => ({ id: s.id, name: s.name, code: s.code, custom: true });

export function setById(d: AppData, id: string): CardSet | null {
  if (d.knownSets[id]) return d.knownSets[id];
  const c = d.customSets.find((s) => s.id === id);
  return c ? customAsSet(c) : null;
}

export type Totals = { valueUSD: number; copies: number; unique: number; estimate: boolean };

export function totals(d: AppData): Totals {
  let valueUSD = 0, copies = 0, unique = 0, estimate = false;
  for (const [id, o] of Object.entries(d.owned)) {
    copies += o.quantity; unique += 1;
    const c = cardById(d, id);
    const v = c && valueOf(c, o);
    if (v) { valueUSD += v.unitUSD * o.quantity; if (v.estimate) estimate = true; }
  }
  return { valueUSD, copies, unique, estimate };
}

export const ownedInSet = (d: AppData, setId: string) => Object.keys(d.owned).filter((id) => cardById(d, id)?.setId === setId).length;

export const setValue = (d: AppData, setId: string) =>
  Object.entries(d.owned).reduce((acc, [id, o]) => { const c = cardById(d, id); return c && c.setId === setId ? acc + lineValue(c, o) : acc; }, 0);

export function duplicates(d: AppData): { card: Card; extra: number }[] {
  return Object.entries(d.owned)
    .filter(([, o]) => o.quantity > 1)
    .map(([id, o]) => ({ card: cardById(d, id)!, extra: o.quantity - 1 }))
    .filter((x) => !!x.card)
    .sort((a, b) => (headlineUSD(b.card) ?? 0) - (headlineUSD(a.card) ?? 0));
}

export const wishlistCards = (d: AppData) => d.wishlist.map((id) => cardById(d, id)).filter((c): c is Card => !!c);

function forgetIfUnused(d: AppData, id: string) {
  if (!d.owned[id] && !d.wishlist.includes(id) && d.favorite !== id) delete d.knownCards[id];
}

export function follow(d0: AppData, set: CardSet): AppData {
  const d = clone(d0);
  if (!set.custom) d.knownSets[set.id] = set;
  if (!d.followedSets.includes(set.id)) d.followedSets.push(set.id);
  return d;
}

/** Adiciona uma cópia (ou soma +1). Guarda a carta e a coleção para uso sem internet. */
export function addCard(d0: AppData, card: Card, set: CardSet | null, copy?: Partial<OwnedCard>, now = new Date()): AppData {
  const d = clone(d0);
  // A busca traz a carta sem os preços graduados: mantém os que já estavam guardados.
  const graded = card.prices?.graded ?? d.knownCards[card.id]?.prices?.graded;
  d.knownCards[card.id] = keep(graded && card.prices ? { ...card, prices: { ...card.prices, graded } } : card);
  if (set && !set.custom) d.knownSets[set.id] = set;
  const cur = d.owned[card.id];
  if (cur) cur.quantity = Math.min(999, cur.quantity + Math.max(1, copy?.quantity ?? 1));
  else d.owned[card.id] = {
    quantity: Math.max(1, copy?.quantity ?? 1),
    condition: copy?.condition ?? d.settings.defaultCondition,
    variant: copy?.variant ?? (isFoil(card.rarity) ? 'holo' : 'normal'),
    grade: copy?.grade ?? 'none',
    lang: copy?.lang ?? d.settings.defaultLang,
    addedAt: copy?.addedAt ?? now.toISOString(),
  };
  if (!d.followedSets.includes(card.setId)) d.followedSets.push(card.setId);
  d.wishlist = d.wishlist.filter((w) => w !== card.id);
  d.recent = [card.id, ...d.recent.filter((r) => r !== card.id)].slice(0, 12);
  return d;
}

/** Troca os dados de uma cópia. Quantidade 0 remove. */
export function updateCard(d0: AppData, id: string, copy: OwnedCard): AppData {
  if (copy.quantity <= 0) return removeCard(d0, id);
  const d = clone(d0);
  d.owned[id] = { ...copy, quantity: Math.min(999, Math.floor(copy.quantity)), addedAt: d.owned[id]?.addedAt ?? copy.addedAt };
  return d;
}

export function removeCard(d0: AppData, id: string): AppData {
  const d = clone(d0);
  delete d.owned[id];
  d.recent = d.recent.filter((r) => r !== id);
  if (d.favorite === id) d.favorite = null;
  forgetIfUnused(d, id);
  return d;
}

/** Tira uma repetida (nunca a última cópia). */
export function removeOneDuplicate(d0: AppData, id: string): AppData {
  const o = d0.owned[id];
  if (!o || o.quantity <= 1) return d0;
  const d = clone(d0);
  d.owned[id].quantity -= 1;
  return d;
}

export function toggleWish(d0: AppData, card: Card, set: CardSet | null): AppData {
  const d = clone(d0);
  if (d.wishlist.includes(card.id)) { d.wishlist = d.wishlist.filter((w) => w !== card.id); forgetIfUnused(d, card.id); }
  else { d.knownCards[card.id] = keep(card); if (set && !set.custom) d.knownSets[set.id] = set; d.wishlist.push(card.id); }
  return d;
}

/** Tira todas as cartas da coleção, mas mantém a coleção na lista. */
export function clearSet(d0: AppData, setId: string): AppData {
  let d = d0;
  for (const id of Object.keys(d0.owned)) if (cardById(d0, id)?.setId === setId) d = removeCard(d, id);
  return d === d0 ? clone(d0) : d;
}

/** Remove a coleção do fichário, junto com as cartas e desejos dela. */
export function unfollow(d0: AppData, setId: string): AppData {
  const d = clearSet(d0, setId);
  for (const id of [...d.wishlist]) if (cardById(d, id)?.setId === setId) { d.wishlist = d.wishlist.filter((w) => w !== id); forgetIfUnused(d, id); }
  d.followedSets = d.followedSets.filter((s) => s !== setId);
  if (d.goal?.set === setId) d.goal = null;
  return d;
}

export type CustomDraft = { setName: string; setCode?: string; name: string; number: string; type: EnergyType; rarity?: Rarity; grade?: Grade };

/** Cria (ou reaproveita pelo nome) uma coleção personalizada e adiciona a carta. */
export function addCustomCard(d0: AppData, draft: CustomDraft, idSeed = Math.random().toString(36).slice(2, 10)): { data: AppData; cardId: string } {
  const d = clone(d0);
  const label = draft.setName.trim().slice(0, 40) || 'Minhas cartas extras';
  let set = d.customSets.find((s) => fold(s.name) === fold(label));
  if (!set) {
    const code = sanitizeCode((draft.setCode || label).toUpperCase(), 5) || 'EXT';
    set = { id: 'c' + (sanitizeCode(idSeed.toLowerCase(), 12) || 'x'), name: label, code, cards: [] };
    d.customSets.push(set);
  }
  let n = sanitizeCode((draft.number.split('/')[0] ?? ''), 12) || String(set.cards.length + 1);
  while (set.cards.some((c) => c.number === n)) n += 'b';
  const card: Card = { id: `${set.id}-${n}`, setId: set.id, number: n, name: draft.name.trim().slice(0, 30) || 'Carta',
    type: draft.type, rarity: draft.rarity ?? 'P', image: null, prices: null, verified: false };
  set.cards.push(card);
  return { data: addCard(d, card, customAsSet(set), { grade: draft.grade ?? 'none' }), cardId: card.id };
}

/** Planilha CSV, protegida contra fórmulas vindas de nomes de carta. */
export function toCSV(d: AppData): string {
  const field = (s: string) => {
    let v = s;
    if (/^[=+\-@]/.test(v)) v = "'" + v;
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const rows = [['colecao', 'numero', 'carta', 'raridade', 'quantidade', 'estado', 'variante', 'graduacao', 'idioma', 'valor_usd']];
  const lines = Object.entries(d.owned).map(([id, o]) => ({ c: cardById(d, id), o })).filter((x) => x.c) as { c: Card; o: OwnedCard }[];
  lines.sort((a, b) => a.c.setId.localeCompare(b.c.setId) || numberLess(a.c.number, b.c.number));
  for (const { c, o } of lines) {
    const v = valueOf(c, o);
    rows.push([setById(d, c.setId)?.name ?? c.setId, c.number, c.name, c.rarity, String(o.quantity), o.condition, o.variant, o.grade, o.lang,
      v ? (v.unitUSD * o.quantity).toFixed(2) : '']);
  }
  return rows.map((r) => r.map(field).join(',')).join('\n');
}

/** Texto para mandar a um amigo. */
export function shareText(d: AppData): string {
  const line = (c: Card) => `• ${c.name} ${RARITY_SYMBOL[c.rarity]} (${setById(d, c.setId)?.code ?? c.setId} ${c.number})`;
  const want = wishlistCards(d).map(line).join('\n');
  const dups = duplicates(d).map((x) => `${line(x.card)} ×${x.extra}`).join('\n');
  return `Minha lista do Fichário TCG\n\nQuero:\n${want || '—'}\n\nTenho para trocar:\n${dups || '—'}`;
}

/**
 * Junta a coleção da nuvem com a do aparelho quando a pessoa mexeu sem conseguir falar com a nuvem.
 * Regra: nenhuma carta se perde. Cartas, desejos, coleções e álbuns das duas versões ficam;
 * no que existe nas duas, vale a do aparelho (a mudança mais recente que a pessoa fez).
 * Visual, configurações e perfil ficam os do aparelho.
 */
export function mergeData(remote: AppData, local: AppData): AppData {
  const uniq = (a: string[], b: string[]) => [...new Set([...a, ...b])];
  const byKey = <T,>(a: T[], b: T[], key: (x: T) => string) => {
    const m = new Map(a.map((x) => [key(x), x]));
    for (const x of b) m.set(key(x), x);
    return [...m.values()];
  };
  const owned = { ...remote.owned, ...local.owned };
  return {
    ...local,
    followedSets: uniq(remote.followedSets, local.followedSets),
    owned,
    wishlist: uniq(remote.wishlist, local.wishlist).filter((id) => !owned[id]),
    customSets: byKey(remote.customSets, local.customSets, (x) => x.id),
    smart: byKey(remote.smart, local.smart, (x) => x.name),
    recent: uniq(local.recent, remote.recent).slice(0, 30),
    requests: uniq(remote.requests, local.requests),
    history: byKey(remote.history, local.history, (x) => x.at).sort((x, y) => x.at.localeCompare(y.at)).slice(-10),
    knownCards: { ...remote.knownCards, ...local.knownCards },
    knownSets: { ...remote.knownSets, ...local.knownSets },
  };
}
