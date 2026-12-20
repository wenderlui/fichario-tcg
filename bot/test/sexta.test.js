const test = require('node:test');
const assert = require('node:assert');
const sexta = require('../src/sexta');

test('cérebro único: só dono, no privado, fora do assunto de cartas', () => {
  process.env.SEXTA_TOKEN = 'tk';
  delete process.env.SEXTA_CEREBRO;
  assert.strictEqual(sexta.usarSexta({ isGroup: false, dono: true, texto: 'me lembra amanhã às 9 de ligar pro médico' }), true);
  assert.strictEqual(sexta.usarSexta({ isGroup: true, dono: true, texto: 'me lembra' }), false);
  assert.strictEqual(sexta.usarSexta({ isGroup: false, dono: false, texto: 'oi' }), false);
  assert.strictEqual(sexta.usarSexta({ isGroup: false, dono: true, texto: 'quanto vale minha carta do Charizard?' }), false);
  process.env.SEXTA_CEREBRO = '0';
  assert.strictEqual(sexta.usarSexta({ isGroup: false, dono: true, texto: 'oi' }), false);
  delete process.env.SEXTA_CEREBRO;
});

test('cérebro único: manda para /api/conversa e volta null se a Sexta falhar', async () => {
  process.env.SEXTA_TOKEN = 'tk';
  process.env.SEXTA_URL = 'http://pc:8000/';
  let pedido;
  const ok = async (url, opts) => { pedido = { url, opts }; return { ok: true, json: async () => ({ texto: 'Coloquei café na lista.' }) }; };
  assert.strictEqual(await sexta.conversar({ texto: 'põe café na lista', pessoa: 'Rafaela', fetchFn: ok }), 'Coloquei café na lista.');
  assert.strictEqual(pedido.url, 'http://pc:8000/api/conversa');
  assert.strictEqual(pedido.opts.headers['X-Sexta-Token'], 'tk');
  assert.deepStrictEqual(JSON.parse(pedido.opts.body), { texto: 'põe café na lista', pessoa: 'Rafaela', canal: 'whatsapp' });
  assert.strictEqual(await sexta.conversar({ texto: 'x', fetchFn: async () => ({ ok: false, json: async () => ({}) }) }), null);
  assert.strictEqual(await sexta.conversar({ texto: 'x', fetchFn: async () => { throw new Error('ECONNREFUSED'); } }), null);
  assert.strictEqual(await sexta.conversar({ texto: 'x', fetchFn: async () => ({ ok: true, json: async () => ({ texto: '  ' }) }) }), null);
});
