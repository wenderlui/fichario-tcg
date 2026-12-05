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
/** No grupo, o bot só conversa quando é chamado: marcado com @, respondido, ou "bot"/"fichário" no começo. */
function calledBot(sock, m, text) {
  const me = botIds(sock);
  const ctx = contextOf(m);
  if ((ctx?.mentionedJid || []).some((j) => me.has(bare(j)))) return true;
  if (ctx?.quotedMessage && me.has(bare(ctx.participant))) return true;
  return /^(bot|fich[aá]rio)\b/i.test(text);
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
  return t.replace(/^\s*(bot|fich[aá]rio)\b[\s,:!-]*/i, '').replace(/\s+/g, ' ').trim();
}

module.exports = { bare, botIds, contextOf, calledBot, cleanQuestion, respondeuOBot };
