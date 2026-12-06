const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { aesEncryptGCM, hmacSign, proto } = require('@whiskeysockets/baileys');
const menu = require('../src/menu');

/** Cifra um voto do mesmo jeito que o WhatsApp (inverso do decryptPollVote). */
function votar({ segredo, pollMsgId, criador, votante, opcao }) {
  const sign = Buffer.concat([Buffer.from(pollMsgId), Buffer.from(criador), Buffer.from(votante), Buffer.from('Poll Vote'), Buffer.from([1])]);
  const key0 = hmacSign(segredo, new Uint8Array(32), 'sha256');
  const decKey = hmacSign(sign, key0, 'sha256');
  const iv = crypto.randomBytes(12);
  const corpo = proto.Message.PollVoteMessage.encode({ selectedOptions: opcao ? [crypto.createHash('sha256').update(opcao).digest()] : [] }).finish();
  return { encPayload: aesEncryptGCM(corpo, decKey, iv, Buffer.from(`${pollMsgId}\u0000${votante}`)), encIv: iv };
}

function sockFalso() {
  const enviadas = [];
  return {
    enviadas,
    user: { id: '15550001111:7@s.whatsapp.net', lid: '99887766@lid' },
    sendMessage: async (jid, c) => {
      const m = { key: { id: `POLL${enviadas.length}`, remoteJid: jid, fromMe: true }, message: { messageContextInfo: { messageSecret: crypto.randomBytes(32) }, pollCreationMessageV3: { name: c.poll?.name } } };
      enviadas.push({ jid, c, m });
      return m;
    },
  };
}

test('menu: dono vê a casa; os outros só cartas', async () => {
  const dono = await menu.itensDe('principal', { dono: true });
  assert.ok(dono.itens.some(([t]) => t.includes('Carro')));
  const outro = await menu.itensDe('principal', { dono: false });
  assert.ok(!outro.itens.some(([t]) => /Carro|Câmeras|Luzes|TV|PC/.test(t)));
  assert.ok(outro.itens.some(([t]) => t.includes('Galera')));
  const proibido = await menu.itensDe('carro', { dono: false });
  assert.ok(!proibido.itens.some(([t]) => t.includes('Destravar')), 'quem não é dono não abre o menu do carro');
});

test('menu: manda a enquete e entende o voto (até com id "lid")', async () => {
  const sock = sockFalso();
  await menu.enviar(sock, '5511999990000@s.whatsapp.net', { qual: 'carro', dono: true, nome: 'Rafaela' });
  const { c, m } = sock.enviadas[0];
  assert.match(c.poll.name, /Carro: o que deseja\?/);
  assert.ok(c.poll.values.length <= 12);
  const voto = votar({ segredo: m.message.messageContextInfo.messageSecret, pollMsgId: m.key.id, criador: '15550001111@s.whatsapp.net', votante: '5511999990000@s.whatsapp.net', opcao: '🔒 Travar' });
  const msg = { key: { remoteJid: '5511999990000@s.whatsapp.net', id: 'V1' }, message: { pollUpdateMessage: { pollCreationMessageKey: m.key, vote: voto } } };
  const r = menu.opcaoVotada(sock, msg);
  assert.deepStrictEqual(r.acao, { cmd: '!carro travar' });

  // Voto vindo com o id "lid" do bot como criador
  const voto2 = votar({ segredo: m.message.messageContextInfo.messageSecret, pollMsgId: m.key.id, criador: '99887766@lid', votante: '12345@lid', opcao: '📍 Onde está' });
  const msg2 = { key: { remoteJid: '12345@lid', remoteJidAlt: '5511999990000@s.whatsapp.net', id: 'V2' }, message: { pollUpdateMessage: { pollCreationMessageKey: m.key, vote: voto2 } } };
  assert.deepStrictEqual(menu.opcaoVotada(sock, msg2).acao, { cmd: '!carro onde' });

  // Tirou o voto
  const voto3 = votar({ segredo: m.message.messageContextInfo.messageSecret, pollMsgId: m.key.id, criador: '15550001111@s.whatsapp.net', votante: '5511999990000@s.whatsapp.net', opcao: null });
  assert.ok(menu.opcaoVotada(sock, { key: msg.key, message: { pollUpdateMessage: { pollCreationMessageKey: m.key, vote: voto3 } } }).vazio);
});

test('menu principal do dono abre "O que deseja, Nome?"', async () => {
  const sock = sockFalso();
  await menu.enviar(sock, 'x@s.whatsapp.net', { dono: true, nome: 'Wender' });
  assert.match(sock.enviadas[0].c.poll.name, /O que deseja, Wender\?/);
});
