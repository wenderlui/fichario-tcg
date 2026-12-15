// Preço real das cartas graduadas: PokemonPriceTracker (vendas do eBay e do Fanatics Collect).
// Precisa de uma chave grátis (PRECO_GRADUADAS_KEY no .env; 100 créditos por dia, 2 por carta).
// Sem chave ou sem resposta, o bot segue com o preço da carta sem graduação: nunca inventa valor.
const BASE = 'https://www.pokemonpricetracker.com/api/v2/cards';
const CACHE_MS = 24 * 60 * 60 * 1000;
const cache = new Map(); // tcgplayerId -> { em, valor }

/** Ordem em que as notas aparecem na mensagem. */
const ORDEM = ['psa10', 'cgc10pristine', 'cgc10', 'bgs10black', 'bgs10', 'tag10pristine', 'tag10', 'sgc10', 'ace10', 'cgc95', 'bgs95', 'psa9'];

function preco(e) {
  if (!e || !(Number(e.count) > 0)) return null;
  const s = e.smartMarketPrice;
  const usd = [s && s.confidence !== 'low' ? s.price : null, e.medianPrice, e.averagePrice, s && s.price].map(Number).find((n) => n > 0);
  return usd ? { usd, vendas: Number(e.count) } : null;
}

/** `salesByGrade` da API → { psa10: { usd, vendas }, cgc10pristine: {...} }. */
function lerNotas(porNota) {
  const out = {};
  for (const [chave, e] of Object.entries(porNota || {})) {
    const m = /^(psa|cgc|bgs|sgc|tag|ace)(\d+)(_5)?$/.exec(chave);
    if (!m) continue;
    const id = m[1] + m[2] + (m[3] ? '5' : '');
    const l = e && e.labels;
    const por = (cod, x) => { const p = preco(x); if (p) out[cod] = p; };
    if (m[2] === '10' && l && m[1] !== 'bgs') {
      // O 10 comum não pode levar junto o Pristine, que vale bem mais.
      por(id, l.gemMint && l.gemMint.count > 0 ? l.gemMint : l.unlabeled);
      por(`${id}pristine`, l.pristine);
      if (m[1] === 'cgc') por('cgc10perfect', l.perfect);
    } else {
      por(id, e);
      if (id === 'bgs10' && l) por('bgs10black', l.blackLabel);
    }
  }
  return out;
}

const temChave = () => !!(process.env.PRECO_GRADUADAS_KEY || '').trim();

/** Preços por nota da carta, ou null se não deu para saber (sem chave, sem código da loja, fora do ar, limite do dia). */
async function precosGraduadas(carta, { fetchFn = fetch } = {}) {
  const id = carta && carta.tcgplayerId;
  if (!temChave() || !id || carta.jogo === 'lorcana') return null;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.em < CACHE_MS) return hit.valor;
  try {
    const res = await fetchFn(`${BASE}?tcgPlayerId=${encodeURIComponent(id)}&includeEbay=true&limit=1`, {
      headers: { Authorization: `Bearer ${process.env.PRECO_GRADUADAS_KEY.trim()}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { data } = await res.json();
    const c = Array.isArray(data) ? data[0] : data;
    const valor = lerNotas(c && c.ebay && c.ebay.salesByGrade);
    cache.set(id, { em: Date.now(), valor });
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    return valor;
  } catch (err) {
    console.error('Preço das graduadas falhou:', err.message);
    return hit ? hit.valor : null;
  }
}

module.exports = { precosGraduadas, lerNotas, temChave, ORDEM, _limparCache: () => cache.clear() };
