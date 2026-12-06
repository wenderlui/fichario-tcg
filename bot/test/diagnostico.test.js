const test = require('node:test');
const assert = require('node:assert');
const d = require('../src/diagnostico');
const a = require('../src/alertas');

const msgDe = (num, grupo = false) => ({ key: grupo ? { remoteJid: '123@g.us', participant: `${num}@s.whatsapp.net` } : { remoteJid: `${num}@s.whatsapp.net` } });

test('!diagnostico: só os números de DIAGNOSTICO_NUMEROS, e só no privado', () => {
  const env = { DIAGNOSTICO_NUMEROS: '5511988887777' };
  assert.strictEqual(d.podeDiagnostico(msgDe('5511988887777'), env), true);
  assert.strictEqual(d.podeDiagnostico(msgDe('551188887777'), env), true); // sem o 9 da frente
  assert.strictEqual(d.podeDiagnostico(msgDe('5511977776666'), env), false);
  assert.strictEqual(d.podeDiagnostico(msgDe('5511988887777', true), env), false); // no grupo, não
  assert.strictEqual(d.podeDiagnostico(msgDe('5511988887777'), {}), false); // sem a lista, ninguém
});

test('cada verificação vira ✅, ❌ ou ⚪, com tempo-limite', async () => {
  const lista = [
    { grupo: 'G1', nome: 'Bom', fn: async () => 'tudo certo' },
    { grupo: 'G1', nome: 'Ruim', fn: async () => { throw new Error('fetch failed', { cause: { code: 'CERT_HAS_EXPIRED' } }); } },
    { grupo: 'G2', nome: 'Sem', fn: async () => d.off('não configurado') },
    { grupo: 'G2', nome: 'Lento', ms: 50, fn: () => new Promise(() => {}) },
  ];
  const t = await d.diagnosticar({}, '', lista);
  assert.match(t, /✅ \*Bom:\* tudo certo/);
  assert.match(t, /❌ \*Ruim:\* certificado do site vencido \(CERT_HAS_EXPIRED\)/);
  assert.match(t, /⚪ \*Sem:\* não configurado/);
  assert.match(t, /❌ \*Lento:\* não respondeu a tempo/);
  assert.match(t, /\*G1\*[\s\S]*\*G2\*/);
  assert.match(t, /1 ✅ · 2 ❌ · 1 ⚪/);
});

test('filtro por palavra: !diagnostico dolar / carro / casa', () => {
  const nomes = (f) => d.escolher(f).map((v) => v.nome);
  assert.deepStrictEqual(nomes('dólar'), ['Dólar']);
  assert.deepStrictEqual(nomes('carro'), ['Carro (Bluelink)']);
  assert.ok(nomes('casa').includes('TV Samsung'));
  assert.ok(nomes('luz').includes('Luzes Hue') && nomes('luz').includes('Luzes Govee'));
  assert.strictEqual(nomes('').length, d.VERIFICACOES.length);
});

test('dólar: se a AwesomeAPI falhar, usa a reserva', async () => {
  const fetchOriginal = global.fetch;
  const pedidos = [];
  global.fetch = async (url) => {
    pedidos.push(url);
    if (url.includes('awesomeapi')) return new Response('{"status":429}', { status: 429 });
    return new Response(JSON.stringify({ rates: { BRL: 5.4321 } }), { status: 200 });
  };
  try {
    assert.strictEqual(await a.dolar(), '💵 *Dólar:* R$ 5,43');
    assert.strictEqual(pedidos.length, 2);
    global.fetch = async () => { throw new Error('fetch failed', { cause: { code: 'ENOTFOUND' } }); };
    const erro = console.error; console.error = () => {};
    try { assert.match(await a.dolar(), /não veio agora/); } finally { console.error = erro; }
  } finally {
    global.fetch = fetchOriginal;
  }
});
