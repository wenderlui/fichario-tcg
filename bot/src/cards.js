// Consulta de cartas na TCGdex (gratuita, sem chave): https://tcgdex.dev
const { ServicoFora } = require('./seguranca');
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

/**
 * Busca JSON na TCGdex. 404 = não existe (null). Rede fora, demora ou erro 5xx: tenta mais uma vez
 * e, se falhar de novo, lança ServicoFora (o bot avisa "a TCGdex não respondeu", não "não achei").
 */
// Cache curto: a mesma carta pedida várias vezes responde na hora e alivia a TCGdex.
const CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map(); // url -> { em, valor }

async function getJson(url, tentativas = 2) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.em < CACHE_MS) return hit.valor;
  const valor = await getJsonSemCache(url, tentativas);
  cache.set(url, { em: Date.now(), valor });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return valor;
}

async function getJsonSemCache(url, tentativas) {
  let ultimo;
  for (let i = 0; i < tentativas; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (res.status === 404) return null;
      if (res.ok) return await res.json();
      ultimo = new Error(`HTTP ${res.status}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      ultimo = err;
    }
    if (i < tentativas - 1) await new Promise((r) => setTimeout(r, 800));
  }
  throw new ServicoFora('TCGdex', ultimo);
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

  // Se o detalhe de uma carta falhar, segue com as outras; se todas falharem, a TCGdex está fora.
  const detalhes = await Promise.allSettled(candidates.map((c) => getCard(c.id)));
  if (detalhes.every((d) => d.status === 'rejected')) throw detalhes[0].reason;
  let cards = detalhes.filter((d) => d.status === 'fulfilled' && d.value).map((d) => d.value);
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

module.exports = { searchCards, getCard, parseQuery, cardCaption, usd, _limparCache: () => cache.clear() };
