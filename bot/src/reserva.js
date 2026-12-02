// Base reserva: Pokémon TCG API (https://pokemontcg.io), grátis e sem chave (com chave o limite é maior:
// POKEMONTCG_API_KEY no .env). Só é usada quando a TCGdex não responde — por exemplo, quando o
// certificado HTTPS dela expirou (2 dez. 2026). Devolve cartas no mesmo formato de cards.js › getCard.
const { ServicoFora } = require('./seguranca');

const BASE = 'https://api.pokemontcg.io/v2';

const VARIANT_LABEL = {
  normal: 'Normal',
  holofoil: 'Holo',
  reverseHolofoil: 'Reverse',
  '1stEditionNormal': '1ª Ed.',
  '1stEditionHolofoil': '1ª Ed. Holo',
  unlimitedHolofoil: 'Holo',
};

/** "2026/11/30" → "2026-11-30" (mesmo formato de data da TCGdex). */
const isoData = (s) => (s ? String(s).replace(/\//g, '-') : null);

function mapCard(raw) {
  const tp = (raw.tcgplayer && raw.tcgplayer.prices) || {};
  const prices = Object.entries(tp)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([k, v]) => ({ variant: VARIANT_LABEL[k] || k, market: v.market ?? v.mid ?? null, low: v.low ?? null }))
    .filter((p) => p.market != null || p.low != null);
  const markets = prices.map((p) => p.market).filter((n) => n != null);
  const cm = (raw.cardmarket && raw.cardmarket.prices) || null;
  return {
    id: raw.id,
    name: raw.name,
    number: raw.number,
    setName: (raw.set && raw.set.name) || '',
    setTotal: (raw.set && raw.set.printedTotal) || null,
    rarity: raw.rarity || null,
    image: (raw.images && (raw.images.large || raw.images.small)) || null,
    prices,
    priceUsd: markets.length ? Math.max(...markets) : null,
    priceEur: cm ? cm.trendPrice ?? cm.averageSellPrice ?? null : null,
    tcgplayerId: null,
    cardmarketId: null,
    // Links diretos que a própria API dá (levam à carta no TCGplayer e no Cardmarket)
    tcgplayerUrl: (raw.tcgplayer && raw.tcgplayer.url) || null,
    cardmarketUrl: (raw.cardmarket && raw.cardmarket.url) || null,
    updatedAt: isoData((raw.tcgplayer && raw.tcgplayer.updatedAt) || (raw.cardmarket && raw.cardmarket.updatedAt)),
    fonte: 'Pokémon TCG API',
  };
}

/** Aspas e caracteres que quebram a busca da API viram espaço. */
const limpar = (s) => String(s).replace(/["\\*:()]/g, ' ').replace(/\s+/g, ' ').trim();

async function buscar(q) {
  const headers = process.env.POKEMONTCG_API_KEY ? { 'X-Api-Key': process.env.POKEMONTCG_API_KEY } : {};
  let ultimo;
  for (let i = 0; i < 2; i++) {
    try {
      const url = `${BASE}/cards?q=${encodeURIComponent(q)}&orderBy=-set.releaseDate&pageSize=24`;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
      if (res.ok) return ((await res.json()).data || []).map(mapCard);
      ultimo = new Error(`HTTP ${res.status}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      ultimo = err;
    }
    if (i === 0) await new Promise((r) => setTimeout(r, 800));
  }
  throw new ServicoFora('reserva', ultimo);
}

/** Mesma ideia da busca da TCGdex: nome (+ número e total da coleção). */
async function searchCards({ name, number, total }, limit = 6) {
  const nome = limpar(name);
  if (nome.length < 2) return [];
  const n = number ? String(number).replace(/^0+(?=\d)/, '') : null;
  let cards = await buscar(`name:"${nome}"${n ? ` number:${limpar(n)}` : ''}`);
  if (!cards.length && n) cards = await buscar(`name:"${nome}"`); // número escrito diferente: tenta só pelo nome
  const lower = nome.toLowerCase();
  cards.sort((a, b) => (b.name.toLowerCase() === lower) - (a.name.toLowerCase() === lower));
  if (total) {
    const sameSet = cards.filter((c) => String(c.setTotal) === String(Number(total)));
    if (sameSet.length) cards = sameSet;
  }
  return cards.slice(0, limit);
}

module.exports = { searchCards, mapCard };
