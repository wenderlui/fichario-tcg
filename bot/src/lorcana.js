// Cartas de Disney Lorcana na Lorcast (grátis, sem chave): https://lorcast.com/docs/api
// Mesma fonte do fork fichario-lorcana. Id da carta: {código da coleção}-{número}, ex.: 1-207.
// A Lorcast pede de 50 a 100 ms entre chamadas e cache: os preços mudam uma vez por dia.
const { ServicoFora } = require('./seguranca');

const BASE = 'https://api.lorcast.com/v0';
const CACHE_MS = 60 * 60 * 1000; // 1 h
const CACHE_VELHO_MS = 24 * 60 * 60 * 1000; // plano B se a Lorcast cair
const CACHE_MAX = 300;
const cache = new Map();

const TINTA = { Amber: 'Âmbar', Amethyst: 'Ametista', Emerald: 'Esmeralda', Ruby: 'Rubi', Sapphire: 'Safira', Steel: 'Aço' };
const RARIDADE = {
  Common: 'Comum', Uncommon: 'Incomum', Rare: 'Rara', Super_rare: 'Super rara', Legendary: 'Lendária',
  Epic: 'Épica', Enchanted: 'Encantada', Iconic: 'Icônica', Promo: 'Promo',
};

let ultimaChamada = 0;
async function getJson(url, tentativas = 2) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.em < CACHE_MS) return hit.valor;
  let ultimo;
  for (let i = 0; i < tentativas; i++) {
    const espera = 100 - (Date.now() - ultimaChamada);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultimaChamada = Date.now();
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (res.status === 404) return null;
      if (res.ok) {
        const valor = await res.json();
        cache.delete(url);
        cache.set(url, { em: Date.now(), valor });
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
        return valor;
      }
      ultimo = new Error(`HTTP ${res.status}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      ultimo = err;
    }
    if (i < tentativas - 1) await new Promise((r) => setTimeout(r, 800));
  }
  if (hit && Date.now() - hit.em < CACHE_VELHO_MS) return hit.valor;
  throw new ServicoFora('Lorcast', ultimo);
}

/**
 * "elsa 207" → { nome: "elsa", numero: "207" }; "1-207" ou "elsa 1-207" → { colecao: "1", numero: "207" };
 * "elsa spirit of winter" → { nome: "elsa spirit of winter" }.
 */
function parseLorcana(q) {
  const t = String(q || '').trim().replace(/\s+/g, ' ');
  // Id da Lorcast: coleção-número ("1-207", "p1-12")
  const id = t.match(/(?:^|\s)#?([a-z]{0,3}\d{1,3})-(\d{1,3}[a-z]?)$/i);
  if (id) return { nome: t.slice(0, id.index).trim(), colecao: id[1].toLowerCase(), numero: id[2] };
  // Número como vem impresso na carta: "207/204" (o total é ignorado) ou só "207"
  const num = t.match(/(?:^|\s)#?(\d{1,3}[a-z]?)(?:\/\d{1,3})?$/i);
  if (num) return { nome: t.slice(0, num.index).trim(), colecao: null, numero: num[1] };
  return { nome: t, colecao: null, numero: null };
}

const semZero = (s) => String(s).replace(/^0+(?=\d)/, '').toLowerCase();

/** Carta da Lorcast → formato do bot (parecido com o de cards.js, para usar os mesmos textos). */
function converter(raw) {
  const inks = (raw.inks && raw.inks.length ? raw.inks : [raw.ink]).filter(Boolean);
  const p = raw.prices || {};
  const precos = [];
  if (p.usd != null) precos.push({ variant: 'Normal', market: Number(p.usd), low: null });
  if (p.usd_foil != null) precos.push({ variant: 'Foil', market: Number(p.usd_foil), low: null });
  const tcgplayerId = Number.isFinite(raw.tcgplayer_id) ? raw.tcgplayer_id : null;
  return {
    jogo: 'lorcana',
    id: `${raw.set?.code}-${raw.collector_number}`,
    name: raw.version ? `${raw.name} - ${raw.version}` : raw.name,
    nomeBase: raw.name,
    versao: raw.version || null,
    number: raw.collector_number,
    setCode: raw.set?.code || null,
    setName: raw.set?.name || '',
    setTotal: null,
    rarity: RARIDADE[raw.rarity] || raw.rarity || null,
    tinta: inks.map((i) => TINTA[i] || i).join(' / ') || null,
    custo: raw.cost ?? null,
    tipo: Array.isArray(raw.type) ? raw.type.join(', ') : raw.type || null,
    // A Lorcast só tem imagem AVIF, que o WhatsApp não mostra. A do TCGplayer é JPEG.
    image: tcgplayerId ? `https://tcgplayer-cdn.tcgplayer.com/product/${tcgplayerId}_in_1000x1000.jpg` : null,
    prices: precos,
    priceUsd: precos.length ? Math.max(...precos.map((x) => x.market)) : null,
    priceEur: null,
    tcgplayerId,
    tcgplayerUrl: raw.purchase_uris?.tcgplayer || null,
    fonte: 'Lorcast',
    updatedAt: null,
  };
}

/** Busca cartas de Lorcana. Nome em inglês, com número opcional ("elsa 207") ou id ("1-207"). */
async function searchLorcana(q, { limit = 6, colecao = null, numero = null } = {}) {
  const parsed = parseLorcana(q);
  const set = colecao || parsed.colecao;
  const num = numero || parsed.numero;

  if (set && num) {
    const raw = await getJson(`${BASE}/cards/${encodeURIComponent(set)}/${encodeURIComponent(semZero(num))}`);
    if (raw) return [converter(raw)];
  }
  if (parsed.nome.length < 2) return [];

  // Sem aspas a Lorcast procura as palavras no nome e na versão ("elsa spirit of winter" funciona).
  // Com número, pede todas as impressões: sem isso a Lorcast manda só uma parte e "elsa 207" virava outra Elsa.
  const res = await getJson(`${BASE}/cards/search?q=${encodeURIComponent(parsed.nome)}${num ? '&unique=prints' : ''}`);
  let lista = (res && Array.isArray(res.results) ? res.results : []).map(converter);
  if (num) {
    const exatos = lista.filter((c) => semZero(c.number) === semZero(num));
    if (exatos.length) lista = exatos;
  }
  // Nome exato primeiro; depois as coleções mais novas (número de coleção maior).
  const lower = parsed.nome.toLowerCase();
  lista.sort((a, b) =>
    (b.nomeBase.toLowerCase() === lower) - (a.nomeBase.toLowerCase() === lower) ||
    (Number(b.setCode) || 0) - (Number(a.setCode) || 0));
  return lista.slice(0, limit);
}

const LOJAS_BR = !/^(0|false|nao|não)$/i.test(process.env.LOJAS_BRASIL || '');

/** Texto da carta de Lorcana para o WhatsApp. */
function captionLorcana(c, { links = true } = {}) {
  const { usd } = require('./cards');
  const { linksTexto } = require('./lojas');
  const lines = [`✨ *${c.name}*`, `${c.setName} · #${c.number} · Lorcana (id ${c.id})`];
  const info = [c.rarity && `Raridade: ${c.rarity}`, c.tinta && `Tinta: ${c.tinta}`, c.custo != null && `Custo: ${c.custo}`].filter(Boolean);
  if (info.length) lines.push(info.join(' · '));
  if (c.prices.length) {
    lines.push('', '💵 *TCGplayer (mercado)*');
    c.prices.forEach((p) => lines.push(`• ${p.variant}: ${usd(p.market)}`));
  } else {
    lines.push('', '💵 Sem preço no TCGplayer');
  }
  lines.push('_Preços via Lorcast (atualizados todo dia): carta em inglês, quase nova (NM)._');
  if (links) lines.push('', linksTexto(c, { brasil: LOJAS_BR }));
  return lines.join('\n');
}

module.exports = { searchLorcana, parseLorcana, converter, captionLorcana, _limparCache: () => cache.clear() };
