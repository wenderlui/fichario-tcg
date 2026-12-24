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

const fs = require('fs');
const os = require('os');
const path = require('path');
const uso = require('../src/uso');

test('gastos do Claude: preço por modelo, JSON e streaming, total do dia e do mês', () => {
  // Haiku 5.5: US$ 0,10 entrada e 0,50 saída por milhão
  assert.ok(Math.abs(uso.custo('claude-haiku-5-5', { input_tokens: 1e6, output_tokens: 1e6 }) - 0.6) < 1e-9);
  assert.ok(Math.abs(uso.custo('claude-opus-5-5', { input_tokens: 1000, cache_read_input_tokens: 10000, output_tokens: 100 }) - (1000 * 4 + 10000 * 0.4 + 100 * 20) / 1e6) < 1e-12);
  assert.deepStrictEqual(uso.usoDaResposta('{"model":"claude-haiku-5-5","usage":{"input_tokens":5,"output_tokens":2}}', 'application/json'), { modelo: 'claude-haiku-5-5', usage: { input_tokens: 5, output_tokens: 2 } });
  const sse = 'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-opus-5-5","usage":{"input_tokens":10,"output_tokens":1}}}\n\nevent: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":42}}\n';
  assert.deepStrictEqual(uso.usoDaResposta(sse, 'text/event-stream'), { modelo: 'claude-opus-5-5', usage: { input_tokens: 10, output_tokens: 42 } });
  const arq = path.join(os.tmpdir(), `uso-${Date.now()}.json`);
  const hoje = new Date(2026, 11, 6), ontem = new Date(2026, 11, 5);
  uso.registrar('claude-haiku-5-5', { input_tokens: 1e6, output_tokens: 0 }, { agora: ontem, arquivo: arq, salvarJa: true });
  uso.registrar('claude-haiku-5-5', { input_tokens: 1e6, output_tokens: 0 }, { agora: hoje, arquivo: arq, salvarJa: true });
  const r = uso.resumo({ agora: hoje, arquivo: arq });
  assert.strictEqual(r.hoje.pedidos, 1);
  assert.strictEqual(r.mes.pedidos, 2);
  assert.ok(Math.abs(r.mes.custo - 0.2) < 1e-9);
  fs.rmSync(arq, { force: true });
});

test('validade de chave (JWT) e contagem de fotos', () => {
  const jwt = (corpo) => `x.${Buffer.from(JSON.stringify(corpo)).toString('base64url')}.y`;
  assert.strictEqual(d.venceJwt(jwt({ exp: 2000000000 })), 2000000000000);
  assert.strictEqual(d.venceJwt(jwt({ role: 'service_role' })), 0);
  assert.strictEqual(d.venceJwt('sem-jwt'), null);
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cams-'));
  fs.mkdirSync(path.join(pasta, 'fotos', '2026-12-06'), { recursive: true });
  fs.writeFileSync(path.join(pasta, 'fotos', '2026-12-06', 'a.jpg'), 'abc');
  fs.writeFileSync(path.join(pasta, 'v.mp4'), 'abcdef');
  fs.writeFileSync(path.join(pasta, 'nota.txt'), 'x');
  assert.deepStrictEqual(d.contarArquivos(pasta), { fotos: 1, videos: 1, bytes: 9 });
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('fotos automáticas ficam no PC e as velhas são apagadas', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cams-'));
  const arq = a.guardarFoto({ image: Buffer.from('jpg'), caption: '📷 Living Room agora' }, new Date(2026, 11, 6, 14, 0), pasta);
  assert.strictEqual(path.basename(arq), '14h00-Living Room.jpg');
  fs.mkdirSync(path.join(pasta, 'fotos', '2026-10-01'), { recursive: true });
  assert.strictEqual(a.limparFotos(new Date(2026, 11, 6).getTime(), pasta), 1);
  assert.deepStrictEqual(fs.readdirSync(path.join(pasta, 'fotos')), ['2026-12-06']);
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('diagnóstico da manhã só fala quando algo falhou', async () => {
  const ok = [{ grupo: 'G', nome: 'A', fn: async () => 'ok' }, { grupo: 'G', nome: 'B', fn: async () => d.off('x') }];
  assert.strictEqual(await d.diagnosticar({}, '', ok, { soFalhas: true }), null);
  const ruim = [...ok, { grupo: 'G', nome: 'C', fn: async () => { throw new Error('caiu'); } }];
  const t = await d.diagnosticar({}, '', ruim, { soFalhas: true });
  assert.match(t, /1 serviço\(s\) com problema/);
  assert.match(t, /❌ \*C:\* caiu/);
  assert.doesNotMatch(t, /\*A:\*/);
});

test('aviso de login da Blink/Bluelink: uma vez quando pede, outra quando volta', async () => {
  let pedindo = true;
  const lista = [{ grupo: 'G', nome: 'Câmeras Blink', fn: async () => { if (pedindo) throw new Error('📷 A Blink pediu login de novo. No PC, rode npm run casa -- blink.'); return 'ok'; } }];
  const avisos = [];
  const estado = {};
  await d.conferirLogins(async (t) => avisos.push(t), estado, lista);
  await d.conferirLogins(async (t) => avisos.push(t), estado, lista);
  assert.strictEqual(avisos.length, 1);
  assert.match(avisos[0], /pediu login de novo/);
  pedindo = false;
  await d.conferirLogins(async (t) => avisos.push(t), estado, lista);
  assert.match(avisos[1], /voltou a funcionar/);
});
