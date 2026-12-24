// Cérebro único: no privado, a conversa dos donos vai para a Sexta-feira (IA local no PC), que tem a
// mesma memória, lembretes, lista de compras, agenda e encomendas do iPad. Cartas, trocas e preços de
// cartas continuam com o Claude do bot, que conhece o Fichário. Se a Sexta não responder, o bot segue
// como antes (conversa normal).
const ASSUNTO_DO_BOT = /\b(cartas?|pok[eé]mon|lorcana|tcg|fich[aá]rio|troca[rs]?|cole[cç][aã]o|graduad[ao]s?|psa|cgc|booster|deck|ultra ?ball|holo|charizard|pikachu)\b/i;

const ligado = () => process.env.SEXTA_CEREBRO !== '0' && !!process.env.SEXTA_TOKEN;

/** Esta mensagem vai para a Sexta? Só dono, no privado, e fora do assunto de cartas. */
function usarSexta({ isGroup, dono, texto }) {
  return ligado() && !isGroup && !!dono && !ASSUNTO_DO_BOT.test(String(texto || ''));
}

/** Manda a fala para a Sexta e devolve o texto da resposta, ou null se ela não respondeu. */
async function conversar({ texto, pessoa, fetchFn = fetch, timeoutMs = 90000 }) {
  const base = String(process.env.SEXTA_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
  try {
    const res = await fetchFn(`${base}/api/conversa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sexta-Token': String(process.env.SEXTA_TOKEN || '') },
      body: JSON.stringify({ texto: String(texto).slice(0, 4000), pessoa: pessoa || '', canal: 'whatsapp' }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const j = await res.json().catch(() => ({}));
    const t = String(j.texto || '').trim();
    return t || null;
  } catch {
    return null;
  }
}

module.exports = { usarSexta, conversar, ASSUNTO_DO_BOT };
