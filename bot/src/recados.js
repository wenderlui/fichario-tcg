// Recados: os donos mandam mensagem pelo bot para um contato da família ("manda pra mãe: já cheguei").
// Contatos no .env: CONTATOS=mae=5511999998888; pai=5511988887777 (vazio = desligado).
//  • Só os números de CASA_NUMEROS mandam, só no privado, e sempre com confirmação ("sim" em até 2 minutos).
//  • O contato não usa o bot: o que ele responder no privado é encaminhado para quem mandou o último recado.
// Tudo aqui é puro (sem WhatsApp), para testar com `npm test`.
const { semAcento } = require('./casa/util');
const { variantes, idsDe } = require('./casa/acesso');

const CONFIRMAR_MS = 2 * 60000;
const MAX_RECADO = 800;
const pendentes = new Map(); // dono -> { contato, texto, ate }

/** CONTATOS=mae=5511…; pai=5511… → [{ nome, numero }]. Número curto demais é ignorado. */
function contatos(env = process.env) {
  return String(env.CONTATOS || '').split(/[;\n]+/).map((par) => {
    const i = par.indexOf('=');
    return i < 1 ? null : { nome: par.slice(0, i).trim(), numero: par.slice(i + 1).replace(/\D/g, '') };
  }).filter((c) => c && c.nome && c.numero.length >= 10);
}

/** O contato que mandou esta mensagem no privado, ou null. */
function contatoDe(msg, env = process.env) {
  if (String(msg?.key?.remoteJid || '').endsWith('@g.us')) return null;
  const ids = idsDe(msg);
  return contatos(env).find((c) => variantes(c.numero).some((v) => ids.includes(v))) || null;
}

const VERBO = '(?:manda|mande|mandar|envia|envie|enviar|avisa|avise|avisar|fala|fale|falar|diz|diga|dizer|escreve|escreva|recado)';
const ESCAPAR = /[.*+?^${}()|[\]\\]/g;

/**
 * "manda mensagem pra minha mãe: já cheguei" → { contato, texto: "já cheguei" }; null se não for recado.
 * Só vale no começo da frase e com o nome de um contato que existe.
 */
function entender(frase, env = process.env) {
  const lista = contatos(env);
  if (!lista.length) return null;
  const original = String(frase || '').normalize('NFC').replace(/^!\s*/, '').trim();
  const plano = [...original].map((l) => l.normalize('NFD')[0]).join('').toLowerCase(); // mesmas posições do original
  for (const c of lista) {
    const nome = semAcento(c.nome).replace(ESCAPAR, '\\$&');
    const re = new RegExp(`^${VERBO}\\s+(?:(?:uma?\\s+)?(?:mensagem|msg|recado|zap)\\s+)?(?:(?:pra|para|a|ao|pro|com|o)\\s+)*(?:(?:minha|meu)\\s+)?${nome}\\b[\\s:,-]*(?:que\\s+)?`);
    const m = plano.match(re);
    if (m) return { contato: c, texto: [...original].slice([...m[0]].length).join('').trim().slice(0, MAX_RECADO) };
  }
  return null;
}

/** Guarda o recado e devolve a pergunta de confirmação. */
function preparar(dono, { contato, texto }, agora = Date.now()) {
  if (!texto) return `💌 O que eu digo? Ex.: *manda pra ${contato.nome}: já cheguei em casa*`;
  pendentes.set(dono, { contato, texto, ate: agora + CONFIRMAR_MS });
  return `💌 Vou mandar para *${contato.nome}* (final ${contato.numero.slice(-4)}):\n\n“${texto}”\n\nResponda *sim* para mandar ou *não* para cancelar.`;
}

const esperando = (dono, agora = Date.now()) => { const p = pendentes.get(dono); return Boolean(p && agora <= p.ate); };

/** "sim" devolve o recado para mandar (uma vez só); "não" cancela; outra coisa devolve null e o recado continua esperando. */
function responder(dono, frase, agora = Date.now()) {
  if (!esperando(dono, agora)) { pendentes.delete(dono); return null; }
  const t = semAcento(frase).replace(/[?!.,;:]+/g, ' ').trim();
  if (/^(sim|s|confirmo|confirma|pode|pode mandar|manda|ok|isso)$/.test(t)) {
    const p = pendentes.get(dono);
    pendentes.delete(dono);
    return { mandar: p };
  }
  if (/^(nao|n|cancela|cancelar)$/.test(t)) { pendentes.delete(dono); return { cancelado: true }; }
  return null;
}

const textoDoRecado = (texto, de) => `💌 *Recado${de ? ` de ${de}` : ''}:*\n${texto}\n\n_Pode responder aqui que eu entrego._`;

module.exports = { contatos, contatoDe, entender, preparar, esperando, responder, textoDoRecado };
