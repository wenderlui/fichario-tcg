// Testa a conversa com uma API do Claude falsa (sem gastar crédito): o "modelo" pede a
// ferramenta buscar_carta, o bot roda a busca e devolve o resultado, e o "modelo" responde.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

const pedidos = [];
let respostas = [];
const servidor = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (c) => (corpo += c));
  req.on('end', () => {
    pedidos.push({ url: req.url, beta: req.headers['anthropic-beta'], corpo: JSON.parse(corpo) });
    const r = respostas.shift();
    if (r && r.travar) return; // nunca responde (Claude travado)
    if (r && r.erro) {
      res.writeHead(r.erro, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: 'msg_' + pedidos.length, type: 'message', role: 'assistant', model: 'teste', usage: { input_tokens: 1, output_tokens: 1 }, stop_sequence: null, ...r }));
  });
});

test.before(async () => {
  await new Promise((r) => servidor.listen(0, r));
  process.env.ANTHROPIC_API_KEY = 'sk-ant-chave-de-teste-falsa-123';
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${servidor.address().port}`;
  process.env.CONVERSA_LIMITE_HORA = '2';
  process.env.CLAUDE_TIMEOUT_MS = '300';
  // Busca de cartas falsa, para não depender da internet
  const cards = require('../src/cards');
  cards.searchCards = async (q) => [{ name: 'Charizard ex', number: '199', setName: '151', setTotal: 165, rarity: 'Special illustration rare', priceUsd: 239.07, priceEur: 210, prices: [{ variant: 'Holo', market: 239.07 }] }];
});
test.after(() => servidor.close());

test('pergunta → ferramenta → resposta, com memória e limite por pessoa', async () => {
  const { conversar } = require('../src/conversa');
  respostas = [
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_1', name: 'buscar_carta', input: { consulta: 'charizard ex 199' } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'O *Charizard ex 199* da 151 está uns US$ 239.' }] },
  ];
  const r1 = await conversar({ chat: 'grupo1', pessoa: 'ana', nome: 'Ana', texto: 'quanto vale o charizard ex 199?' });
  assert.match(r1.texto, /Charizard ex 199/);

  const [p1, p2] = pedidos;
  assert.strictEqual(p1.corpo.model, 'claude-haiku-5-5');
  assert.strictEqual(p1.corpo.fallbacks, undefined); // o Haiku não tem modelo reserva
  assert.doesNotMatch(p1.beta || '', /server-side-fallback/);
  assert.deepStrictEqual(p1.corpo.tools.map((t) => t.name), ['buscar_carta', 'buscar_carta_lorcana', 'quem_tem', 'cartas_de', 'galera']);
  assert.match(p1.corpo.messages[0].content, /^Ana: quanto vale/);
  const resultado = p2.corpo.messages.at(-1).content[0];
  assert.strictEqual(resultado.type, 'tool_result');
  assert.match(JSON.stringify(resultado.content), /239\.07/);

  // Segunda pergunta no mesmo chat leva a conversa anterior junto
  respostas = [{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'O reverse não tem preço na base.' }] }];
  await conversar({ chat: 'grupo1', pessoa: 'ana', nome: 'Ana', texto: 'e o reverse?' });
  const p3 = pedidos.at(-1);
  assert.strictEqual(p3.corpo.messages.length, 3);
  assert.strictEqual(p3.corpo.messages[1].role, 'assistant');

  // Limite de 2 por hora para a mesma pessoa: a terceira não chama a API
  const antes = pedidos.length;
  const r3 = await conversar({ chat: 'grupo1', pessoa: 'ana', nome: 'Ana', texto: 'mais uma?' });
  assert.match(r3.texto, /nesta hora/);
  assert.strictEqual(pedidos.length, antes);
});

test('recusa do modelo vira uma resposta educada', async () => {
  const { conversar } = require('../src/conversa');
  respostas = [{ stop_reason: 'refusal', content: [] }];
  const r = await conversar({ chat: 'grupo2', pessoa: 'bia', nome: 'Bia', texto: 'algo fora do assunto' });
  assert.match(r.texto, /não consigo responder/);
});

test('sem crédito no Claude: responde no modo grátis em vez de dar erro', async () => {
  const { conversar } = require('../src/conversa');
  respostas = [{ erro: 400 }];
  const r = await conversar({ chat: 'grupo3', pessoa: 'caio', nome: 'Caio', texto: 'alguém tem pikachu pra trocar?' });
  assert.deepStrictEqual(r, { comando: '!quemtem pikachu' });
});

test('pedido de personalização ao bot: o Claude sabe que é no app', async () => {
  const { SYSTEM } = require('../src/conversa');
  assert.match(SYSTEM, /personalizar o app/);
  assert.match(SYSTEM, /\/personalizar/);
});

test('Claude travado: o bot não fica esperando, responde no modo grátis', async () => {
  const { conversar } = require('../src/conversa');
  respostas = [{ travar: true }, { travar: true }];
  const inicio = Date.now();
  const r = await conversar({ chat: 'grupo4', pessoa: 'dani', nome: 'Dani', texto: 'deixa o app azul' });
  assert.deepStrictEqual(r, { comando: '!personalizar' });
  assert.ok(Date.now() - inicio < 10000, 'demorou ' + (Date.now() - inicio) + ' ms');
});

test('foto de carta vai para o Haiku (mais barato), sem modelo reserva', async () => {
  const { identifyCard } = require('../src/vision');
  const lida = { found: true, name: 'Pikachu', number: '25', set_total: '102', set_hint: null, language: 'EN' };
  respostas = [{ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(lida) }] }];
  const r = await identifyCard(Buffer.from('foto'), 'image/jpeg');
  assert.deepStrictEqual(r, lida);
  const p = pedidos.at(-1);
  assert.strictEqual(p.corpo.model, 'claude-haiku-5-5');
  assert.strictEqual(p.corpo.fallbacks, undefined);
  assert.doesNotMatch(p.beta || '', /server-side-fallback/);
  assert.strictEqual(p.corpo.messages[0].content[0].type, 'image');
});
