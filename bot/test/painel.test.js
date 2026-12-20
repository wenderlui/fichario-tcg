const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const os = require('os');
const path = require('path');
process.env.CASA_ARQUIVO = path.join(os.tmpdir(), `casa-painel-${process.pid}.json`);
const painel = require('../src/painel');
const casa = require('../src/casa');

test('recado: separa o link do texto', () => {
  assert.deepStrictEqual(painel.separarLink('olha isso https://x.com/a?b=1. legal'), { texto: 'olha isso legal', link: 'https://x.com/a?b=1' });
  assert.deepStrictEqual(painel.separarLink('comprar leite'), { texto: 'comprar leite', link: '' });
});

test('frase normal vira !painel, mantendo o texto original', () => {
  assert.strictEqual(painel.pedidoDePainel('manda pro painel: Dentista quinta 15h'), 'Dentista quinta 15h');
  assert.strictEqual(painel.pedidoDePainel('Sexta, mostra no painel o código 1234'), 'o código 1234');
  assert.strictEqual(painel.pedidoDePainel('liga a luz da sala'), null);
  assert.strictEqual(casa.entenderCasa('coloca no painel: Pagar a luz'), '!painel Pagar a luz');
  assert.strictEqual(casa.qualComando('!painel oi'), 'painel');
});

test('enviarRecado manda para o painel com o token', async () => {
  process.env.SEXTA_URL = 'http://127.0.0.1:9999/';
  process.env.SEXTA_TOKEN = 'tok-123';
  const enviados = [];
  painel._trocarEnvio(async (url, o) => { enviados.push({ url, o }); return { ok: true, status: 200 }; });
  const r = await painel.enviarRecado({ texto: 'comprar leite https://loja.com', de: 'Wender' });
  assert.match(r, /painel/);
  assert.strictEqual(enviados[0].url, 'http://127.0.0.1:9999/api/inbox');
  assert.strictEqual(enviados[0].o.headers['X-Sexta-Token'], 'tok-123');
  assert.deepStrictEqual(JSON.parse(enviados[0].o.body), { texto: 'comprar leite', de: 'Wender', link: 'https://loja.com', tipo: 'nota' });
  await painel.enviarRecado({ imagem: Buffer.from('JPG') });
  assert.strictEqual(JSON.parse(enviados[1].o.body).imagem, Buffer.from('JPG').toString('base64'));
});

test('enviarRecado avisa quando falta token ou o painel recusa', async () => {
  delete process.env.SEXTA_TOKEN;
  await assert.rejects(painel.enviarRecado({ texto: 'oi' }), /SEXTA_TOKEN/);
  process.env.SEXTA_TOKEN = 'x';
  painel._trocarEnvio(async () => ({ ok: false, status: 401 }));
  await assert.rejects(painel.enviarRecado({ texto: 'oi' }), /recusou o token/);
  painel._trocarEnvio(async () => { throw new Error('ECONNREFUSED'); });
  await assert.rejects(painel.enviarRecado({ texto: 'oi' }), /não respondeu/);
  await assert.rejects(painel.enviarRecado({ texto: '' }), /Mande o que/);
});

test('carro: status do Bluelink vira dados simples', () => {
  const c = painel.carroParaPainel({
    dateTime: '2026-12-16T10:00:00Z', engine: false, doorLock: false, airCtrlOn: true, airTemp: { value: '72' },
    doorOpen: { frontLeft: 1, frontRight: 0 }, trunkOpen: true, fuelLevel: 28, lowFuelLight: false,
    dte: { value: 200, unit: 3 }, battery: { batSoc: 81 },
    tirePressure: { tirePressureFrontLeft: 35, tirePressureFrontRight: 34, tirePressureRearLeft: 35, tirePressureRearRight: 33 },
    vehicleLocation: { coord: { lat: 42.6, lon: -71.3 } },
  }, { odometroMi: 10000, nome: 'Santa Fe' });
  assert.strictEqual(c.travado, false);
  assert.deepStrictEqual(c.ar, { ligado: true, temp_c: 22, desembacador: false });
  assert.deepStrictEqual(c.portas_abertas, ['motorista']);
  assert.strictEqual(c.porta_malas, true);
  assert.strictEqual(c.autonomia_km, 322);
  assert.strictEqual(c.hodometro_km, 16090);
  assert.deepStrictEqual(c.pneus_psi, [35, 34, 35, 33]);
  assert.deepStrictEqual(c.local, { lat: 42.6, lon: -71.3 });
});

test('coleção: mesmo cálculo do app (variante, estado e graduação)', () => {
  const d = {
    owned: {
      'sv03.5-199': { quantity: 2, variant: 'holo', condition: 'NM', grade: 'none', addedAt: '2026-12-01' },
      'sv01-1': { quantity: 1, variant: 'reverse', condition: 'LP', grade: 'none', addedAt: '2026-12-10' },
      'semcarta': { quantity: 1, variant: 'normal', condition: 'NM', grade: 'none' },
    },
    knownCards: {
      'sv03.5-199': { id: 'sv03.5-199', name: 'Charizard ex', setId: 'sv03.5', number: '199', image: 'https://img/x', prices: { usd: { holo: 100 } } },
      'sv01-1': { id: 'sv01-1', name: 'Sprigatito', setId: 'sv01', number: '1', prices: { usd: { normal: 1 } } },
    },
    knownSets: { 'sv03.5': { name: '151' } },
    wishlist: ['a', 'b'],
  };
  const r = painel.resumirColecao(d, 'pokemon');
  // 2 × 100 + 1 × (1 × 1,3 reverse × 0,85 LP)
  assert.strictEqual(r.total_usd, 201.11);
  assert.strictEqual(r.copias, 4);
  assert.strictEqual(r.unicas, 3);
  assert.strictEqual(r.top[0].nome, 'Charizard ex');
  assert.strictEqual(r.top[0].colecao, '151');
  assert.strictEqual(r.top[0].imagem, 'https://img/x/low.webp');
  assert.strictEqual(r.recentes[0].nome, 'Sprigatito');
  assert.strictEqual(r.desejos, 2);
  const lor = painel.resumirColecao({ owned: { '1-207': { quantity: 1, variant: 'foil', condition: 'NM', grade: 'psa10' } },
    knownCards: { '1-207': { name: 'Elsa', setId: '1', number: '207', image: 'https://l/e.avif', prices: { usd: { foil: 1000 } } } } }, 'lorcana');
  assert.strictEqual(lor.total_usd, 3600);
  assert.strictEqual(lor.top[0].imagem, 'https://l/e.avif');
});

function pedir(porta, caminho, { method = 'GET', token } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method, headers: token ? { 'X-Painel-Token': token } : {} }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(partes);
        resolve({ status: res.statusCode, tipo: res.headers['content-type'], buf, json: () => JSON.parse(buf.toString()) });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('servidor local: exige token e responde carro, câmeras e coleções', async () => {
  process.env.PAINEL_TOKEN = 'segredo-do-painel';
  painel._limpar();
  const cam = { id: 42, name: 'Garage', tipo: 'mini', enabled: true, battery: 'ok', thumbnail: '1765900000', network_id: 7, signals: { temp: 60, wifi: 4 } };
  painel.deps.carro = () => ({ configurado: () => true, estadoGuardado: async () => ({ doorLock: true, fuelLevel: 50 }), odometroMilhas: async () => 100 });
  let armou = null;
  painel.deps.blink = () => ({
    configurado: () => true,
    inicio: async () => ({ redes: [{ id: 7, name: 'Casa', armed: true }], cams: [cam] }),
    fotoGuardada: async () => Buffer.from('FOTO'),
    fotoDe: async () => ({ image: Buffer.from('NOVA') }),
    armar: async (ligar) => { armou = ligar; return 'ok'; },
  });
  painel.deps.colecoes = async () => ({ configurado: true, jogos: { pokemon: { total_usd: 10 } } });
  const srv = http.createServer((req, res) => painel.rotas(req, res)).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const porta = srv.address().port;
  const tk = 'segredo-do-painel';
  try {
    assert.strictEqual((await pedir(porta, '/carro')).status, 401);
    assert.strictEqual((await pedir(porta, '/carro', { token: 'errado' })).status, 401);
    const carro = (await pedir(porta, '/carro', { token: tk })).json();
    assert.strictEqual(carro.travado, true);
    assert.strictEqual(carro.combustivel, 50);
    const cams = (await pedir(porta, '/cameras', { token: tk })).json();
    assert.strictEqual(cams.cameras[0].nome, 'Garage');
    assert.strictEqual(cams.sistemas[0].armado, true);
    assert.ok(cams.cameras[0].foto_em.startsWith('2025-'));
    const f = await pedir(porta, '/cameras/42/foto', { token: tk });
    assert.strictEqual(f.tipo, 'image/jpeg');
    assert.strictEqual(f.buf.toString(), 'FOTO');
    assert.strictEqual((await pedir(porta, '/cameras/42/foto-nova', { method: 'POST', token: tk })).buf.toString(), 'NOVA');
    assert.strictEqual((await pedir(porta, '/cameras/99/foto', { token: tk })).status, 404);
    await pedir(porta, '/cameras/desarmar', { method: 'POST', token: tk });
    assert.strictEqual(armou, false);
    assert.strictEqual((await pedir(porta, '/colecoes', { token: tk })).json().jogos.pokemon.total_usd, 10);
  } finally {
    srv.close();
  }
});

test('servidor local: comandos do carro (destravar e ligar já confirmam, temperatura limitada)', async () => {
  process.env.PAINEL_TOKEN = 'segredo-do-painel';
  painel._limpar();
  const pedidos = [];
  painel.deps.carro = () => ({
    configurado: () => true,
    mandar: async (t, { pessoa }) => { pedidos.push([t, pessoa]); return t === 'sim' ? '🚗 ✅ *Feito*' : '🚗 ok'; },
  });
  const srv = http.createServer((req, res) => painel.rotas(req, res)).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const porta = srv.address().port;
  const tk = 'segredo-do-painel';
  try {
    const r = (await pedir(porta, '/carro/ligar?c=40', { method: 'POST', token: tk })).json();
    assert.deepStrictEqual(pedidos.splice(0), [['ligar 32 graus', 'painel'], ['sim', 'painel']]);
    assert.strictEqual(r.mensagem, '🚗 ✅ Feito');
    await pedir(porta, '/carro/travar', { method: 'POST', token: tk });
    assert.deepStrictEqual(pedidos.splice(0), [['travar', 'painel']]);
    await pedir(porta, '/carro/destravar', { method: 'POST', token: tk });
    assert.deepStrictEqual(pedidos.splice(0), [['destravar', 'painel'], ['sim', 'painel']]);
    assert.strictEqual((await pedir(porta, '/carro/explodir', { method: 'POST', token: tk })).status, 404);
    assert.strictEqual((await pedir(porta, '/carro/travar', { method: 'POST', token: 'x' })).status, 401);
  } finally {
    srv.close();
  }
});
