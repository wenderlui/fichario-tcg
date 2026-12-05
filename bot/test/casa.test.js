const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
process.env.CASA_ARQUIVO = path.join(os.tmpdir(), `casa-teste-${process.pid}.json`);
const { criarAcesso, variantes, idsDe } = require('../src/casa/acesso');
const casa = require('../src/casa');
const { entenderPedido } = require('../src/casa/hue');
const { caminhoFoto } = require('../src/casa/blink');

const msgDe = (jid, extra = {}) => ({ key: { remoteJid: jid, ...extra } });
const env = { CASA_NUMEROS: '+55 17 99220-0001, 5517991200002' };

test('só os números liberados mandam na casa', () => {
  const a = criarAcesso(env);
  assert.ok(a.podeCasa(msgDe('5517992200001@s.whatsapp.net')));
  assert.ok(a.podeCasa(msgDe('551792200001@s.whatsapp.net')), 'número antigo sem o 9');
  assert.ok(a.podeCasa(msgDe('123@g.us', { participant: '5517991200002@s.whatsapp.net' })));
  assert.ok(a.podeCasa(msgDe('123@g.us', { participant: '999@lid', participantPn: '5517991200002@s.whatsapp.net' })), 'grupo com lid');
  assert.ok(!a.podeCasa(msgDe('5511988887777@s.whatsapp.net')));
  assert.ok(!a.podeCasa(msgDe('5517992200001@g.us', { participant: '5511988887777@s.whatsapp.net' })), 'id do grupo não vale como pessoa');
  assert.ok(a.podeBot(msgDe('5511988887777@s.whatsapp.net')), 'cartas continuam para todos');
});

test('sem números no .env, ninguém manda na casa', () => {
  const a = criarAcesso({});
  assert.ok(!a.podeCasa(msgDe('5517992200001@s.whatsapp.net')));
  assert.strictEqual(casa.permissao(a, msgDe('5517992200001@s.whatsapp.net'), false), 'negado');
});

test('BOT_SO_NUMEROS=1 fecha o bot inteiro', () => {
  const a = criarAcesso({ ...env, BOT_SO_NUMEROS: '1' });
  assert.ok(!a.podeBot(msgDe('5511988887777@s.whatsapp.net')));
  assert.ok(a.podeBot(msgDe('5517992200001@s.whatsapp.net')));
});

test('no grupo, a casa só funciona com CASA_NO_GRUPO=1', () => {
  const m = msgDe('123@g.us', { participant: '5517992200001@s.whatsapp.net' });
  assert.strictEqual(casa.permissao(criarAcesso(env), m, true), 'privado');
  assert.strictEqual(casa.permissao(criarAcesso({ ...env, CASA_NO_GRUPO: '1' }), m, true), 'rodar');
});

test('variantes e ids', () => {
  assert.deepStrictEqual(variantes('+55 (17) 99220-0001').sort(), ['551792200001', '5517992200001']);
  assert.deepStrictEqual(idsDe(msgDe('5517992200001:3@s.whatsapp.net')), ['5517992200001']);
});

test('reconhece os comandos de casa', () => {
  assert.strictEqual(casa.qualComando('!luz sala'), 'luz');
  assert.strictEqual(casa.qualComando('!Câmera foto'), 'cam');
  assert.strictEqual(casa.qualComando('!TV liga'), 'tv');
  assert.strictEqual(casa.qualComando('!carta pikachu'), null);
});

test('frases normais viram comando de casa (sem Claude)', () => {
  const casos = {
    'apaga a luz da sala': '!luz apaga a luz da sala',
    'Liga a TV': '!tv liga',
    'coloca netflix na tv': '!tv coloca netflix',
    'abaixa o volume da televisão': '!tv abaixa o volume',
    'trava o pc': '!pc trava',
    'desliga o computador': '!pc desliga',
    'tira uma foto da câmera da garagem': '!cam tira uma foto da camera da garagem',
    'luz do quarto 30%': '!luz luz do quarto 30%',
  };
  for (const [frase, cmd] of Object.entries(casos)) assert.strictEqual(casa.entenderCasa(frase), cmd, frase);
  assert.strictEqual(casa.entenderCasa('quanto vale um charizard?'), null);
  assert.strictEqual(casa.entenderCasa('minha tv é samsung'), null);
  assert.strictEqual(casa.entenderCasa('a luz verde do pikachu'), null, '"verde" não é "ver"');
});

test('pedido das luzes: lugar, liga/desliga, brilho e cor', () => {
  assert.deepStrictEqual(entenderPedido('sala liga'), { alvo: 'sala', estado: { on: true }, cor: null });
  assert.deepStrictEqual(entenderPedido('desliga tudo'), { alvo: '', estado: { on: false }, cor: null });
  assert.deepStrictEqual(entenderPedido('apaga todas as luzes da casa'), { alvo: '', estado: { on: false }, cor: null });
  const q = entenderPedido('quarto 50%');
  assert.strictEqual(q.alvo, 'quarto');
  assert.strictEqual(q.estado.bri, 127);
  const a = entenderPedido('azul na cozinha');
  assert.strictEqual(a.alvo, 'cozinha');
  assert.strictEqual(a.estado.hue, 46920);
  assert.strictEqual(entenderPedido('apaga a luz da sala por favor').alvo, 'sala');
});

test('sem configurar, a casa explica o que fazer', async () => {
  const respostas = [];
  const reply = (c) => respostas.push(c.text);
  await casa.rodar('!luz sala liga', reply);
  await casa.rodar('!tv liga', reply);
  await casa.rodar('!cam', reply);
  assert.match(respostas[0], /npm run casa -- hue/);
  assert.match(respostas[1], /npm run casa -- tv/);
  assert.match(respostas[2], /npm run casa -- blink/);
  await casa.rodar('!casa', reply);
  assert.match(respostas[3], /falta configurar/);
});

test('caminho da foto da Blink', () => {
  assert.strictEqual(caminhoFoto({ thumbnail: '1700000000', network_id: 1, type: 'owl', id: 9 }, 55),
    '/api/v3/media/accounts/55/networks/1/owl/9/thumbnail/thumbnail.jpg?ts=1700000000&ext=');
  assert.strictEqual(caminhoFoto({ thumbnail: '/media/x/thumb' }, 55), '/media/x/thumb.jpg');
});

test('chamar o bot pelo nome: "Sexta" ou "Sexta-feira"', () => {
  const c = require('../src/chamada');
  const sock = { user: { id: '1@s.whatsapp.net' } };
  assert.ok(c.calledBot(sock, {}, 'Sexta, liga o carro'));
  assert.ok(c.calledBot(sock, {}, 'Ei sexta-feira, foto da sala'));
  assert.ok(c.calledBot(sock, {}, 'bot quanto vale pikachu'));
  assert.ok(!c.calledBot(sock, {}, 'sextas são legais'));
  assert.strictEqual(c.cleanQuestion(sock, 'Sexta feira, status do carro'), 'status do carro');
  assert.strictEqual(c.cleanQuestion(sock, 'Fichário, quanto é a ação?'), 'quanto é a ação?');
});

test('nome de quem fala pelo número (PESSOAS_NOMES)', () => {
  const { nomeDe } = require('../src/casa/acesso');
  const env = { PESSOAS_NOMES: '5517991112222=Rafaela; +55 17 99333-4444=Wender' };
  const msg = (jid) => ({ key: { remoteJid: jid } });
  assert.strictEqual(nomeDe(msg('5517991112222@s.whatsapp.net'), env), 'Rafaela');
  assert.strictEqual(nomeDe(msg('551791112222@s.whatsapp.net'), env), 'Rafaela', 'sem o 9 também');
  assert.strictEqual(nomeDe(msg('5517993334444@s.whatsapp.net'), env), 'Wender');
  assert.strictEqual(nomeDe(msg('5511900000000@s.whatsapp.net'), env), null);
});
