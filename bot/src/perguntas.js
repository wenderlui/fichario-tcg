// Perguntas sim/não que a Sexta-feira (o painel do PC) faz no WhatsApp dos donos.
// Ex.: "Vai fazer −8 °C e você tem dentista às 9h. Ligo o aquecimento do carro às 8h20? Responda sim ou não."
// A Sexta chama POST /perguntar na ponte (painel.js); a resposta do dono volta para POST /api/resposta da Sexta,
// que faz o que foi combinado e devolve o texto que o bot responde.
const SIM = /^(sim|s|pode|pode sim|ok|okay|isso|claro|liga|ligar|faz|faça|faca|manda|bora|yes|👍)[!. ]*$/;
const NAO = /^(nao|não|n|nem|deixa|deixa pra la|deixa pra lá|cancela|cancelar|no|👎)[!. ]*$/;
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const abertas = new Map(); // número → [{ id, texto, ate }]

/** Guarda a pergunta para cada número. Uma nova com o mesmo id substitui a antiga. */
function registrar({ id, texto, numeros, validadeMin = 60, agora = Date.now() }) {
  const ate = agora + Math.max(1, Math.min(24 * 60, Number(validadeMin) || 60)) * 60000;
  for (const n of numeros) {
    const lista = (abertas.get(n) || []).filter((p) => p.id !== id && p.ate > agora);
    lista.push({ id: String(id), texto, ate });
    abertas.set(n, lista.slice(-5));
  }
}

/** "sim"/"não" de um número que tem pergunta aberta → { id, resposta } (a mais recente). Senão null. */
function responder(numero, texto, agora = Date.now()) {
  const t = semAcento(texto);
  const resposta = SIM.test(t) ? true : NAO.test(semAcento(t)) || NAO.test(t) ? false : null;
  if (resposta === null) return null;
  const lista = (abertas.get(numero) || []).filter((p) => p.ate > agora);
  if (!lista.length) { abertas.delete(numero); return null; }
  const p = lista.pop();
  abertas.set(numero, lista);
  // a mesma pergunta foi para os dois donos: quem respondeu primeiro decide, some da lista do outro
  for (const [n, l] of abertas) if (n !== numero) abertas.set(n, l.filter((x) => x.id !== p.id));
  return { id: p.id, resposta };
}

const temAberta = (numero, agora = Date.now()) => (abertas.get(numero) || []).some((p) => p.ate > agora);

module.exports = { registrar, responder, temAberta, _limpar: () => abertas.clear() };
