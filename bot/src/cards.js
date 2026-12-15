// Consulta de cartas na TCGdex (gratuita, sem chave): https://tcgdex.dev
const { ServicoFora } = require('./seguranca');
const { linksTexto } = require('./lojas');
const reserva = require('./reserva');
const { separarNota, outrosNomes } = require('./graduacao');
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
  // A nota da carta graduada ("pristine 10", "psa 10") sai antes: o 10 não é o número da carta.
  q = separarNota(q).texto;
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
const CACHE_VELHO_MS = 24 * 60 * 60 * 1000;
const cache = new Map(); // url -> { em, valor }

async function getJson(url, tentativas = 2) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.em < CACHE_MS) return hit.valor;
  let valor;
  try {
    valor = await getJsonSemCache(url, tentativas);
  } catch (err) {
    // Plano B: a TCGdex caiu, mas já buscamos isso antes (mesmo há mais de 10 min). Melhor um preço
    // de algumas horas atrás do que "fora do ar". Até 24 h.
    if (hit && Date.now() - hit.em < CACHE_VELHO_MS) return hit.valor;
    throw err;
  }
  cache.delete(url); // volta para o fim da fila: o que é muito pedido fica guardado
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
  const tcgplayer = Object.values(tp).find((v) => v && typeof v === 'object' && Number.isFinite(v.productId));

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
    tcgplayerId: tcgplayer ? tcgplayer.productId : null,
    cardmarketId: cm && Number.isFinite(cm.idProduct) ? cm.idProduct : null,
    updatedAt: tp.updated || (cm && cm.updated) || null,
  };
}

/**
 * Busca por nome (+ número e total do set, se tiver). Se a TCGdex estiver fora (rede, erro 5xx,
 * certificado vencido…), usa a base reserva (Pokémon TCG API). Só dá erro se as duas falharem.
 */
async function searchCards(q, opts = {}) {
  try {
    return await searchTcgdex(q, opts);
  } catch (err) {
    if (!(err instanceof ServicoFora)) throw err;
    console.error(`${err.message} — usando a base reserva (Pokémon TCG API)`);
    const parsed = parseQuery(q);
    try {
      return await reserva.searchCards({ ...parsed, total: opts.total || parsed.total }, opts.limit || 6);
    } catch (err2) {
      console.error(err2.message);
      throw err; // as duas fora: o aviso continua sendo "a base de cartas não respondeu"
    }
  }
}

async function searchTcgdex(q, { limit = 6, total = null } = {}) {
  const parsed = parseQuery(q);
  const setTotal = total || parsed.total;
  if (parsed.name.length < 2) return [];

  let list = null;
  for (const nome of outrosNomes(parsed.name)) {
    list = await getJson(`${BASE}/cards?name=${encodeURIComponent(nome)}`);
    if (Array.isArray(list) && list.length) break;
  }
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

/** "2026-11-30T..." → "30/11" (data do preço, para a pessoa saber se é recente). */
function dataCurta(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}` : null;
}

// Links da Liga Pokémon e do Mercado Livre (LOJAS_BRASIL=0 no .env tira).
const LOJAS_BR = !/^(0|false|nao|não)$/i.test(process.env.LOJAS_BRASIL || '');

/** Texto bonito para o WhatsApp */
function cardCaption(c, { links = true, graduada = '' } = {}) {
  const lines = [
    `*${c.name}* · ${c.setName} #${c.number}${c.setTotal ? `/${c.setTotal}` : ''}`,
  ];
  if (c.rarity) lines.push(`_${c.rarity}_`);
  const precos = c.prices.map((p) => `${p.variant} *${usd(p.market ?? p.low)}*`);
  lines.push(precos.length ? `💵 TCGplayer: ${precos.join(' · ')}` : '💵 Sem preço no TCGplayer');
  if (c.priceEur != null) lines.push(`💶 Cardmarket: €${c.priceEur.toFixed(2)}`);
  const quando = dataCurta(c.updatedAt);
  lines.push(`_Via ${c.fonte || 'TCGdex'}${quando ? `, ${quando}` : ''} · carta em inglês, NM_`);
  if (graduada) lines.push(graduada);
  if (links) lines.push(linksTexto(c, { brasil: LOJAS_BR }));
  return lines.join('\n');
}

module.exports = { searchCards, getCard, parseQuery, cardCaption, usd, _limparCache: () => cache.clear() };
