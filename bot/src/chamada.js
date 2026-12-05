// Quando o bot deve conversar no grupo, e como limpar a pergunta.
// Separado do index.js para dar para testar sem WhatsApp (npm test).
/** "5511999990000:12@s.whatsapp.net" → "5511999990000" */
const bare = (jid) => String(jid || '').split('@')[0].split(':')[0];
function botIds(sock) {
  return new Set([bare(sock.user?.id), bare(sock.user?.lid)].filter(Boolean));
}
function contextOf(m) {
  return m.extendedTextMessage?.contextInfo || m.imageMessage?.contextInfo || m.audioMessage?.contextInfo || null;
}
// Nomes que chamam o bot no começo da frase (os das IAs do Tony Stark). BOT_NOMES no .env troca a lista (separada por vírgula).
const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function nomes() {
  const lista = String(process.env.BOT_NOMES || 'bot, fichario, visao, jarvis, sexta feira, sexta-feira, sexta, friday, karen, edith')
    .split(',').map((n) => semAcento(n).trim().toLowerCase()).filter(Boolean)
    .sort((a, b) => b.length - a.length) // "sexta feira" antes de "sexta"
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]+'));
  return new RegExp(`^\\s*(?:(?:ei|oi|ola|o|e ai|fala)[\\s,]+)?(?:${lista.join('|')})\\b[\\s,:!.?-]*`, 'i');
}
const chamouPeloNome = (text) => nomes().test(semAcento(text));

/** No grupo, o bot só conversa quando é chamado: marcado com @, respondido, ou pelo nome no começo ("bot", "Sexta"). */
function calledBot(sock, m, text) {
  const me = botIds(sock);
  const ctx = contextOf(m);
  if ((ctx?.mentionedJid || []).some((j) => me.has(bare(j)))) return true;
  if (ctx?.quotedMessage && me.has(bare(ctx.participant))) return true;
  return chamouPeloNome(text);
}
/** A mensagem responde (cita) uma mensagem do bot. */
function respondeuOBot(sock, m) {
  const ctx = contextOf(m);
  return Boolean(ctx?.quotedMessage && botIds(sock).has(bare(ctx.participant)));
}
/** Tira o @número do bot e o "bot," do começo da pergunta. */
function cleanQuestion(sock, text) {
  let t = text;
  for (const id of botIds(sock)) t = t.split('@' + id).join(' ');
  // Tira o nome do começo ("Sexta, liga o carro" → "liga o carro"), sem perder os acentos do resto
  const m = semAcento(t).match(nomes());
  if (m) t = t.slice(m[0].length);
  return t.replace(/\s+/g, ' ').trim();
}

module.exports = { chamouPeloNome, bare, botIds, contextOf, calledBot, cleanQuestion, respondeuOBot };
