// Passa mensagens pelo index.js de verdade, com um WhatsApp de mentira: confere quem pode o quê.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const { EventEmitter } = require('node:events');

const DONO = '15550001111', DONA = '15550002222', MAE = '5511999998888', ESTRANHO = '15559990000';
Object.assign(process.env, {
  CASA_NUMEROS: `${DONO},${DONA}`, CASA_NO_GRUPO: '0', BOT_SO_NUMEROS: '0', DIAGNOSTICO_NUMEROS: DONO, PESSOAS_NOMES: `${DONA}=Ana`,
  CONTATOS: `mae=${MAE}`, GROUP_IDS: 'amigos@g.us', NOTIFY_GROUP_ID: '', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', ANTHROPIC_API_KEY: '',
  GROQ_API_KEY: '', OPENAI_API_KEY: '', ALERTAS: '0', ALERTA_DIAGNOSTICO: '', ALERTA_LOGIN_MIN: '0', CAMERA_VIGIA_MIN: '0', PAIRING_NUMBER: '',
  LIMITE_POR_MINUTO: '1000', MIDIA_LIMITE_HORA: '3', CASA_IA: '0', BOT_SEM_TRAVA: '1',
});

// Nada de verdade: nem carro, nem PC, nem câmeras
const feitos = [];
for (const nome of ['carro', 'pc', 'blink', 'tv', 'hue']) {
  require(`../src/casa/${nome}`).mandar = async (arg, o) => { feitos.push(`${nome} ${arg}`.trim()); return `feito ${nome}`; };
}
let baixadas = 0;
const enviadas = [];
const LIDS = { [DONO]: '900001@lid', [DONA]: '900002@lid', [MAE]: '900003@lid' };
const sock = {
  ev: new EventEmitter(), user: { id: '15557770000:1@s.whatsapp.net', lid: '900000:1@lid' },
  onWhatsApp: async (n) => (LIDS[n] ? [{ exists: true, jid: `${n}@s.whatsapp.net`, lid: LIDS[n] }] : []),
  sendMessage: async (jid, c) => { enviadas.push({ jid, c }); return { key: { id: `e${enviadas.length}` }, message: {} }; },
  sendPresenceUpdate: async () => {},
};
const reais = require('@whiskeysockets/baileys');
const falso = { ...reais, default: () => sock, useMultiFileAuthState: async () => ({ state: { creds: {} }, saveCreds() {} }), fetchLatestWaWebVersion: async () => ({ isLatest: true, version: [2, 3000, 1] }),
  downloadMediaMessage: async () => { baixadas++; return Buffer.from('x'); } };
const carregar = Module._load;
Module._load = function (id, ...r) { return id === '@whiskeysockets/baileys' ? falso : carregar.call(this, id, ...r); };

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
async function mandar(de, texto, { grupo, message, atras = 0, soLid } = {}) {
  enviadas.length = 0; feitos.length = 0;
  const jid = soLid || `${de}@s.whatsapp.net`;
  const key = grupo ? { remoteJid: grupo, participant: jid, id: `m${++n}` } : { remoteJid: jid, id: `m${++n}` };
  sock.ev.emit('messages.upsert', { type: 'notify', messages: [{ key, pushName: 'Alguém', messageTimestamp: Math.floor(Date.now() / 1000) - atras * 60, message: message || { conversation: texto } }] });
  await pausa(40);
  return { feitos: [...feitos], enviadas: [...enviadas], texto: enviadas.map((e) => e.c.text || e.c.caption || '').join('\n') };
}

test.before(async () => {
  console.log = () => {};
  require('../src/index.js');
  await pausa(50);
  sock.ev.emit('connection.update', { connection: 'open' });
  await pausa(50);
});
test.after(() => { setTimeout(() => process.exit(process.exitCode || 0), 200); });

const DA_CASA = ['!carro destravar', '!pc tela', '!pc desligar', '!cam foto', '!tv liga', '!luz tudo liga', '!casa', 'destrava o carro', 'foto da sala', '! carro ligar', '!CARRO destravar'];

test('estranho no privado: nenhum comando da casa roda', async () => {
  for (const c of DA_CASA) assert.deepStrictEqual((await mandar(ESTRANHO, c)).feitos, [], c);
});
test('dono no grupo: nada da casa roda nem vai foto para o grupo', async () => {
  for (const c of DA_CASA) assert.deepStrictEqual((await mandar(DONO, c, { grupo: 'amigos@g.us' })).feitos, [], c);
});
test('os dois donos no privado: roda', async () => {
  for (const d of [DONO, DONA]) assert.deepStrictEqual((await mandar(d, '!pc tela')).feitos, ['pc tela']);
});
test('dono que chega só com o id @lid é reconhecido; outro @lid não', async () => {
  assert.deepStrictEqual((await mandar(null, '!tv liga', { soLid: '900001@lid' })).feitos, ['tv liga']);
  assert.deepStrictEqual((await mandar(null, '!tv liga', { soLid: '999999@lid' })).feitos, []);
});
test('!diagnostico: só o primeiro dono', async () => {
  assert.doesNotMatch((await mandar(DONA, '!diagnostico bot')).texto, /Testando os serviços/);
  assert.doesNotMatch((await mandar(ESTRANHO, '!diagnostico bot')).texto, /Testando os serviços/);
  assert.match((await mandar(DONO, '!diagnostico bot')).texto, /Testando os serviços/);
});
test('pedido da casa atrasado não é feito', async () => {
  const r = await mandar(DONO, '!carro destravar', { atras: 5 });
  assert.deepStrictEqual(r.feitos, []);
  assert.match(r.texto, /chegou atrasado/);
});
test('grupo desconhecido: o bot não abre menu nem responde carta', async () => {
  for (const c of ['!menu', '!ajuda', 'bot, oi']) assert.strictEqual((await mandar(ESTRANHO, c, { grupo: 'outro@g.us' })).enviadas.length, 0, c);
});
test('envio no privado vai pelo id @lid e sem prévia de link', async () => {
  const r = await mandar(DONO, '!pc');
  assert.strictEqual(r.enviadas[0].jid, '900001@lid');
  assert.strictEqual((await mandar(DONO, '!app')).enviadas[0].c.linkPreview, null);
});
test('fotos e arquivos: limite por pessoa e por tamanho', async () => {
  const foto = (fileLength) => ({ message: { imageMessage: { mimetype: 'image/jpeg', fileLength } } });
  baixadas = 0;
  assert.match((await mandar(ESTRANHO, '', foto(50e6))).texto, /grande demais/);
  assert.strictEqual(baixadas, 0);
  for (let i = 0; i < 6; i++) await mandar(ESTRANHO, '', foto(1000));
  assert.strictEqual(baixadas, 3);
});
test('recado: confirma, entrega ao contato, e a resposta volta para quem mandou', async () => {
  let r = await mandar(DONA, 'manda pra mãe: já cheguei');
  assert.match(r.texto, /Responda \*sim\*/);
  assert.ok(r.enviadas.every((e) => e.jid === '900002@lid'), 'nada foi para o contato ainda');
  r = await mandar(DONA, 'sim');
  assert.strictEqual(r.enviadas[0].jid, '900003@lid');
  assert.match(r.enviadas[0].c.text, /Recado de Ana[\s\S]*já cheguei/);
  r = await mandar(MAE, 'Que bom, filha! !pc tela');
  assert.ok(r.enviadas.length === 2 && r.enviadas.every((e) => e.jid === '900002@lid'));
  assert.ok(r.enviadas[1].c.forward);
  assert.deepStrictEqual((await mandar(MAE, '!pc tela')).feitos, []);
});
test('estranho e grupo não mandam recado', async () => {
  for (const r of [await mandar(ESTRANHO, 'manda pra mãe: oi'), await mandar(DONO, 'bot manda pra mãe: oi', { grupo: 'amigos@g.us' })]) {
    assert.ok(!r.enviadas.some((e) => e.jid === '900003@lid'));
    assert.doesNotMatch(r.texto, /Responda \*sim\*/);
  }
});
