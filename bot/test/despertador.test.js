const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const d = require('../src/despertador');

const nomes = ['Rafaela', 'Wender'];
const e = (f) => d.entender(f, nomes);

test('entende pedidos de despertador', () => {
  assert.deepStrictEqual(e('!despertador 6:30'), { acao: 'criar', hora: 6, minuto: 30, repetir: 'uma', dia: null, para: null });
  assert.strictEqual(e('Me acorda amanhã às 7').dia, 'amanha');
  assert.strictEqual(e('alarme todo dia 6h').repetir, 'diario');
  assert.strictEqual(e('despertador dias úteis 6:15').repetir, 'uteis');
  assert.strictEqual(e('me acorda daqui a 20 minutos').daquiMin, 20);
  assert.strictEqual(e('me acorda em 1 hora').daquiMin, 60);
  assert.strictEqual(e('acorda a Rafaela às 7 da manhã').para, 'Rafaela');
  assert.strictEqual(e('despertador 10 da noite').hora, 22);
  assert.strictEqual(e('me acorda às 7 e meia').minuto, 30);
  assert.strictEqual(e('despertador sexta-feira 8h').dia, 5);
  assert.deepStrictEqual(e('me acorda'), { acao: 'erro', motivo: 'hora' });
});

test('listar, cancelar, acordei e soneca', () => {
  assert.deepStrictEqual(e('!despertador'), { acao: 'listar' });
  assert.deepStrictEqual(e('meus despertadores'), { acao: 'listar' });
  assert.deepStrictEqual(e('cancela o despertador 2'), { acao: 'cancelar', qual: 2 });
  assert.deepStrictEqual(e('!despertador cancelar todos'), { acao: 'cancelar', qual: 'todos' });
  assert.deepStrictEqual(e('Acordei!'), { acao: 'acordei' });
  assert.deepStrictEqual(e('soneca'), { acao: 'soneca' });
});

test('não confunde com outros pedidos', () => {
  for (const f of ['liga a tv', 'apaga a luz da sala', 'manda pra mãe: oi', 'qual o preço da charizard', 'status do carro']) assert.strictEqual(e(f), null, f);
});

test('próximo horário: hoje, amanhã, dias úteis', () => {
  const sab = new Date(2026, 11, 19, 8, 0).getTime(); // sábado 8:00
  assert.strictEqual(new Date(d.proximo({ hora: 9, minuto: 0 }, sab)).getDate(), 19);
  assert.strictEqual(new Date(d.proximo({ hora: 7, minuto: 0 }, sab)).getDate(), 20);
  assert.strictEqual(new Date(d.proximo({ hora: 9, minuto: 0, dia: 'amanha' }, sab)).getDate(), 20);
  assert.strictEqual(new Date(d.proximo({ hora: 9, minuto: 0, repetir: 'uteis' }, sab)).getDay(), 1);
});

test('modo: sem Twilio é sempre WhatsApp', () => {
  assert.strictEqual(d.config({ DESPERTADOR_MODO: 'ligacao' }).modo, 'whatsapp');
  const tw = { TWILIO_SID: 'AC1', TWILIO_TOKEN: 't', TWILIO_NUMERO: '15550001111' };
  assert.strictEqual(d.config(tw).modo, 'ambos');
  assert.strictEqual(d.config({ ...tw, DESPERTADOR_MODO: 'ligação' }).modo, 'ligacao');
});

function agendaTeste(env = {}) {
  let agora = new Date(2026, 11, 17, 6, 0).getTime();
  const arquivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'desp-')), 'd.json');
  const ag = d.criarAgenda({ arquivo, env, agora: () => agora });
  const log = [];
  const acoes = { enviar: async (n, c) => log.push(['msg', n, c.text || 'audio']), audio: () => ({ audio: 1 }), ligar: async (n) => log.push(['liga', n]) };
  return { ag, log, acoes, arquivo, avancar: (min) => { agora += min * 60000; } };
}

test('toca no WhatsApp até a pessoa responder e some depois', async () => {
  const { ag, log, acoes, avancar, arquivo } = agendaTeste();
  ag.criar(e('me acorda às 6:30'), { dono: '1857', para: '1857' });
  assert.strictEqual(d.carregar(arquivo).length, 1);
  await ag.passo(acoes);
  assert.strictEqual(log.length, 0);
  avancar(30);
  await ag.passo(acoes);
  assert.ok(log.some((l) => /HORA DE ACORDAR/.test(l[2])));
  assert.strictEqual(ag.lista().length, 0);
  assert.strictEqual(ag.parar('1857'), true);
  avancar(1);
  const antes = log.length;
  await ag.passo(acoes);
  assert.strictEqual(log.length, antes);
  assert.ok(!log.some((l) => l[0] === 'liga'));
});

test('modo ambos: liga se ninguém responder', async () => {
  const { ag, log, acoes, avancar } = agendaTeste({ TWILIO_SID: 'AC1', TWILIO_TOKEN: 't', TWILIO_NUMERO: '15550001111' });
  ag.criar(e('me acorda daqui a 1 minuto'), { dono: '1857', para: '1857' });
  avancar(1); await ag.passo(acoes);
  avancar(1); await ag.passo(acoes);
  assert.ok(!log.some((l) => l[0] === 'liga'));
  avancar(2); await ag.passo(acoes);
  assert.ok(log.some((l) => l[0] === 'liga'));
});

test('repete todo dia e cancela', async () => {
  const { ag, acoes, avancar } = agendaTeste();
  ag.criar(e('todo dia me acorda às 6:10'), { dono: 'a', para: 'a' });
  ag.criar(e('me acorda às 9'), { dono: 'a', para: 'a' });
  avancar(10); await ag.passo(acoes);
  assert.strictEqual(ag.lista().length, 2); // o diário foi para amanhã
  assert.match(ag.listaTexto('a'), /1\. 09:00 hoje\n2\. 06:10 amanhã, todo dia/);
  assert.match(ag.cancelar('a', 1).texto, /09:00/);
  assert.match(ag.cancelar('b', 'todos').texto, /não tem/);
  assert.match(ag.cancelar('a', 'todos').texto, /Cancelei o despertador/);
});

test('Twilio: monta a ligação com voz em português', async () => {
  let pedido;
  const falso = async (url, op) => { pedido = { url, op }; return { ok: true, json: async () => ({ sid: 'CA1' }) }; };
  await d.ligarTwilio('18570000000', 'Hora de acordar', { TWILIO_SID: 'AC1', TWILIO_TOKEN: 't', TWILIO_NUMERO: '15550001111' }, falso);
  assert.match(pedido.url, /Accounts\/AC1\/Calls\.json$/);
  assert.strictEqual(pedido.op.body.get('To'), '+18570000000');
  assert.match(pedido.op.body.get('Twiml'), /<Say language="pt-BR"[^>]*>Hora de acordar<\/Say>/);
  await assert.rejects(d.ligarTwilio('1', 'x', {}, falso), /não configurado/);
});
