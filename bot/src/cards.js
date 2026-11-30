// Consulta de cartas na TCGdex (gratuita, sem chave): https://tcgdex.dev
const BASE = 'https://api.tcgdex.net/v2/en';

const VARIANT_LABEL = {
  normal: 'Normal',
  holo: 'Holo',
  holofoil: 'Holo',
  reverse: 'Reverse',
  'reverse-holofoil': 'Reverse',
  '1st-edition': '1ª Ed.',
  '1st-edition-holofoil': '1ª Ed. Holo',
};

const stripZeros = (s) => String(s).replace(/^0+(?=\d)/, '').toLowerCase();

/** "charizard ex 074/198" → { name: "charizard ex", number: "074", total: "198" } */
function parseQuery(q) {
  const tokens = q.trim().split(/\s+/);
  const last = tokens[tokens.length - 1] || '';
  const m = last.match(/^#?([a-z]{0,5}\d+[a-z]?)(?:\/(\d+))?$/i);
  if (tokens.length > 1 && m) return { name: tokens.slice(0, -1).join(' '), number: m[1], total: m[2] || null };
  return { name: q.trim(), number: null, total: null };
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return null;
  return res.json();
}

async function getCard(id) {
  const raw = await getJson(`${BASE}/cards/${encodeURIComponent(id)}`);
  if (!raw) return null;

  const tp = (raw.pricing && raw.pricing.tcgplayer) || {};
  const prices = Object.entries(tp)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([k, v]) => ({
      variant: VARIANT_LABEL[k] || k,
      market: v.marketPrice ?? v.midPrice ?? null,
      low: v.lowPrice ?? null,
    }))
    .filter((p) => p.market != null || p.low != null);
  const markets = prices.map((p) => p.market).filter((n) => n != null);
  const cm = raw.pricing && raw.pricing.cardmarket;

  return {
    id: raw.id,
    name: raw.name,
    number: raw.localId,
    setName: (raw.set && raw.set.name) || '',
    setTotal: (raw.set && raw.set.cardCount && raw.set.cardCount.official) || null,
    rarity: raw.rarity || null,
    image: raw.image ? `${raw.image}/high.png` : null,
    prices,
    priceUsd: markets.length ? Math.max(...markets) : null,
    priceEur: cm ? cm.trend ?? cm.avg ?? null : null,
  };
}

/** Busca por nome (+ número e total do set, se tiver). */
async function searchCards(q, { limit = 6, total = null } = {}) {
  const parsed = parseQuery(q);
  const setTotal = total || parsed.total;
  if (parsed.name.length < 2) return [];

  const list = await getJson(`${BASE}/cards?name=${encodeURIComponent(parsed.name)}`);
  if (!Array.isArray(list) || !list.length) return [];

  let candidates = list;
  if (parsed.number) {
    const exact = list.filter((c) => stripZeros(c.localId) === stripZeros(parsed.number));
    if (exact.length) candidates = exact;
  }
  // Prioriza nome exato e cartas mais recentes (que vêm no fim da lista)
  const lower = parsed.name.toLowerCase();
  candidates = [...candidates]
    .reverse()
    .sort((a, b) => (b.name.toLowerCase() === lower) - (a.name.toLowerCase() === lower))
    .slice(0, parsed.number ? 12 : limit);

  let cards = (await Promise.all(candidates.map((c) => getCard(c.id)))).filter(Boolean);
  if (setTotal) {
    const sameSet = cards.filter((c) => String(c.setTotal) === String(Number(setTotal)));
    if (sameSet.length) cards = sameSet;
  }
  return cards.slice(0, limit);
}

const usd = (n) => (n == null ? '—' : `$${n.toFixed(2)}`);

/** Texto bonito para o WhatsApp */
function cardCaption(c) {
  const lines = [
    `*${c.name}*`,
    `${c.setName} · #${c.number}${c.setTotal ? `/${c.setTotal}` : ''}`,
  ];
  if (c.rarity) lines.push(`Raridade: ${c.rarity}`);
  if (c.prices.length) {
    lines.push('', '💵 *TCGplayer (mercado)*');
    c.prices.forEach((p) => lines.push(`• ${p.variant}: ${usd(p.market)}${p.low != null ? ` (mín. ${usd(p.low)})` : ''}`));
  } else {
    lines.push('', '💵 Sem preço no TCGplayer');
  }
  if (c.priceEur != null) lines.push(`💶 Cardmarket: €${c.priceEur.toFixed(2)}`);
  return lines.join('\n');
}

module.exports = { searchCards, getCard, parseQuery, cardCaption, usd };
