const test = require('node:test');
const assert = require('node:assert');
const perguntas = require('../src/perguntas');
const painel = require('../src/painel');
const http = require('http');

test('perguntas: sim/não só com pergunta aberta, e quem responde primeiro decide', () => {
  perguntas._limpar();
  assert.strictEqual(perguntas.responder('1', 'sim'), null);
  perguntas.registrar({ id: 'carro-frio', texto: 'Ligo?', numeros: ['1', '2'], validadeMin: 60, agora: 0 });
  assert.strictEqual(perguntas.responder('1', 'talvez', 1000), null);
  assert.deepStrictEqual(perguntas.responder('1', 'Pode sim!', 1000), { id: 'carro-frio', resposta: true });
  assert.strictEqual(perguntas.temAberta('2', 1000), false);
  perguntas.registrar({ id: 'x', texto: '?', numeros: ['1'], validadeMin: 1, agora: 0 });
  assert.strictEqual(perguntas.responder('1', 'não', 61000), null); // passou da validade
  perguntas.registrar({ id: 'y', texto: '?', numeros: ['1'], validadeMin: 5, agora: 0 });
  assert.deepStrictEqual(perguntas.responder('1', 'Não.', 1000), { id: 'y', resposta: false });
});

function pedir(porta, metodo, caminho, corpo) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: caminho, headers: { 'X-Painel-Token': 'tk', 'Content-Type': 'application/json' } }, (res) => {
      let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(d || '{}') }));
    });
    req.on('error', reject);
    req.end(corpo ? JSON.stringify(corpo) : undefined);
  });
}

test('ponte: /avisar e /perguntar passam para o WhatsApp', async () => {
  process.env.PAINEL_TOKEN = 'tk';
  const srv = http.createServer((q, r) => painel.rotas(q, r));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const porta = srv.address().port;
  try {
    painel.deps.avisar = null;
    assert.strictEqual((await pedir(porta, 'POST', '/avisar', { texto: 'oi' })).status, 503);
    const vistos = [];
    painel.deps.avisar = async (texto, para) => { vistos.push([texto, para]); return 2; };
    painel.deps.perguntar = async (p) => { vistos.push(p); return 1; };
    assert.strictEqual((await pedir(porta, 'POST', '/avisar', { texto: '' })).status, 400);
    const a = await pedir(porta, 'POST', '/avisar', { texto: '⚠️ Aave', para: 'Rafaela' });
    assert.deepStrictEqual(a.json, { ok: true, enviados: 2 });
    const b = await pedir(porta, 'POST', '/perguntar', { texto: 'Ligo o carro?', id: 'c1', validade_min: 30 });
    assert.strictEqual(b.json.enviados, 1);
    assert.deepStrictEqual(vistos, [['⚠️ Aave', 'Rafaela'], { id: 'c1', texto: 'Ligo o carro?', para: 'donos', validadeMin: 30 }]);
  } finally { srv.close(); painel.deps.avisar = null; painel.deps.perguntar = null; }
});
