const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
process.env.BLUELINK_USUARIO = 'eu@exemplo.com';
process.env.BLUELINK_SENHA = 'x';
process.env.BLUELINK_PIN = '1234';
const carro = require('../src/casa/carro');
const casa = require('../src/casa');

const feitos = [];
let recusarJson = false;
let statusVazio = false;
let semGps = false;
let ocupadoAgora = false;
const falso = {
  vin: () => 'KM8TEST',
  start: async (o) => feitos.push(['start', o]),
  stop: async () => feitos.push(['stop']),
  lock: async () => feitos.push(['lock']),
  unlock: async () => feitos.push(['unlock']),
  status: async (o) => { feitos.push(['status', o]); return STATUS; },
  location: async () => ({ latitude: -20.8, longitude: -49.3 }),
  odometer: async () => ({ value: 10000 }),
  getDefaultHeaders: () => ({ vin: 'KM8TEST' }),
  controller: { refreshAccessToken: async () => {}, session: { accessToken: 'tok' } },
  vehicleConfig: { regId: 'R1', generation: '2', brandIndicator: 'H' },
  _request: async (caminho, opcoes) => {
    feitos.push(['request', caminho, opcoes]);
    if (ocupadoAgora) return { statusCode: 502, body: '{"errorSubCode":"HT_533","errorMessage":"a previous request is pending"}' };
    if (recusarJson && opcoes.headers['content-type'] === 'application/json') return { statusCode: 400, body: '{"errorMessage":"bad"}' };
    if (caminho.endsWith('findMyCar')) return semGps ? { statusCode: 502, body: '{"errorMessage":"failed to get location"}' } : { statusCode: 200, body: '{"coord":{"lat":-20.8,"lon":-49.3,"alt":0}}' };
    if (caminho.endsWith('vehicleStatus')) return statusVazio ? { statusCode: 400, body: '' } : { statusCode: 200, body: JSON.stringify({ vehicleStatus: STATUS }) };
    return { statusCode: 200, body: '{}' };
  },
};
const STATUS = {
  dateTime: '2026-12-05T20:30:00Z', engine: true, doorLock: false, airCtrlOn: true, airTemp: { value: '72', unit: 1 }, defrost: false,
  doorOpen: { frontLeft: 1, frontRight: 0, backLeft: 0, backRight: 0 }, trunkOpen: false, hoodOpen: false,
  windowOpen: { frontLeft: 0, frontRight: 0, backLeft: 0, backRight: 0 }, fuelLevel: 40, lowFuelLight: false,
  dte: { value: 250, unit: 3 }, battery: { batSoc: 88 },
  tirePressure: { tirePressureFrontLeft: 35, tirePressureFrontRight: 35, tirePressureRearLeft: 34, tirePressureRearRight: 34 },
  tirePressureLamp: { tirePressureWarningLampAll: 0 },
};
carro._trocarEnvio((caminho, opcoes) => falso._request(caminho, opcoes));
carro._trocarBiblioteca(() => { const e = new EventEmitter(); setImmediate(() => e.emit('ready', [falso])); return e; });

test('ligar e destravar só com confirmação da mesma pessoa', async () => {
  assert.match(await carro.mandar('ligar 20 graus', { pessoa: 'a' }), /confirmar.*responda \*sim\*/);
  assert.strictEqual(feitos.length, 0, 'não liga antes do sim');
  assert.match(await carro.mandar('sim', { pessoa: 'b' }), /Não tem nada esperando/, 'outra pessoa não confirma');
  assert.match(await carro.mandar('sim', { pessoa: 'a' }), /Liguei o carro com o ar em 20 °C/);
  assert.deepStrictEqual(feitos.at(-1), ['start', { hvac: true, duration: 10, temperature: 68, defrost: false, heatedFeatures: 0, unit: 'F' }]);
  assert.match(await carro.mandar('sim', { pessoa: 'a' }), /Não tem nada/, 'o sim vale uma vez só');

  await carro.mandar('destravar', { pessoa: 'a' });
  assert.match(await carro.mandar('não', { pessoa: 'a' }), /Cancelado/);
  assert.ok(!feitos.some((f) => f[0] === 'unlock'));
});

test('travar, desligar, buzina, piscar e onde vão direto', async () => {
  assert.match(await carro.mandar('travar'), /Travei/);
  assert.match(await carro.mandar('desligar'), /Desliguei/);
  assert.match(await carro.mandar('desliga o ar'), /Desliguei/);
  assert.match(await carro.mandar('buzina'), /Buzina/);
  assert.deepStrictEqual([feitos.at(-1)[1], JSON.parse(feitos.at(-1)[2].body)], ['/ac/v2/rcs/rhl/hnl', { userName: 'eu@exemplo.com', vin: 'KM8TEST' }]);
  assert.strictEqual(feitos.at(-1)[2].headers['APPCLOUD-VIN'], 'KM8TEST');
  assert.strictEqual(feitos.at(-1)[2].headers.accessToken, 'tok');
  assert.match(await carro.mandar('piscar as luzes'), /Piscando/);
  assert.strictEqual(feitos.at(-1)[1], '/ac/v2/rcs/rhl/light');
  const onde = await carro.mandar('onde');
  assert.deepStrictEqual(onde[0].location, { degreesLatitude: -20.8, degreesLongitude: -49.3, name: 'Carro', address: 'https://maps.google.com/?q=-20.8,-49.3' });
  assert.match(onde[1].text, /maps\.google\.com/);
});

test('status completo e atualizar', async () => {
  const txt = await carro.mandar('');
  for (const r of [/Motor: 🟢 \*ligado\*/, /Destravado/, /Ar: 🟢 ligado em 22 °C/, /Porta aberta: motorista/, /Combustível: 40%/, /Autonomia: 402 km \(250 mi\)/,
    /Hodômetro: 16\.090 km/, /Bateria 12 V: 88%/, /Pneus \(psi\): 35 \/ 35 \/ 34 \/ 34/, /!carro atualizar/]) assert.match(txt, r);
  const ultimoStatus = () => feitos.filter((f) => f[1] === '/ac/v2/rcs/rvs/vehicleStatus').at(-1)[2].headers;
  assert.strictEqual(ultimoStatus().refresh, 'false');
  assert.ok(!('bluelinkservicepin' in ultimoStatus()), 'sem PIN repetido');
  assert.strictEqual(ultimoStatus().accessToken, 'tok');
  assert.strictEqual(ultimoStatus().blueLinkServicePin, '1234');
  await carro.mandar('atualizar');
  assert.strictEqual(ultimoStatus().refresh, 'true');
  statusVazio = true;
  await assert.rejects(carro.mandar(''), /não mandou o status \(400\)/);
  statusVazio = false;
});

test('buzina: se o Bluelink recusar JSON, tenta como formulário', async () => {
  recusarJson = true;
  assert.match(await carro.mandar('buzina'), /Buzina/);
  assert.strictEqual(feitos.at(-1)[2].body, 'userName=eu%40exemplo.com&vin=KM8TEST');
  recusarJson = false;
});

test('travar e destravar vão pela API com os cabeçalhos do app', async () => {
  assert.match(await carro.mandar('travar'), /Travei/);
  assert.strictEqual(feitos.at(-1)[1], '/ac/v2/rcs/rdo/off');
  await carro.mandar('destravar', { pessoa: 'z' });
  assert.match(await carro.mandar('sim', { pessoa: 'z' }), /Destravei/);
  assert.strictEqual(feitos.at(-1)[1], '/ac/v2/rcs/rdo/on');
  assert.strictEqual(feitos.at(-1)[2].headers.accessToken, 'tok');
});

test('carro ocupado com o pedido anterior: aviso claro, sem tentar de novo', async () => {
  ocupadoAgora = true;
  const antes = feitos.length;
  await assert.rejects(carro.mandar('travar'), /ainda está respondendo o pedido anterior/);
  assert.strictEqual(feitos.length - antes, 1, 'um pedido só');
  ocupadoAgora = false;
});

test('atualizar responde na hora e manda o status depois', async () => {
  const depois = [];
  const r = await carro.mandar('atualizar', { reply: (c) => depois.push(c.text) });
  assert.match(r, /Pedi o estado ao carro/);
  assert.match(await carro.mandar('atualizar', { reply: () => {} }), /Já pedi/);
  await new Promise((ok) => setTimeout(ok, 50));
  assert.match(depois[0], /Motor: 🟢/);
});

test('localização chega como mapa do WhatsApp pela casa', async () => {
  const enviados = [];
  await casa.rodar('!carro onde', (c) => enviados.push(c), { pessoa: 'x' });
  assert.ok(enviados[0].location);
  assert.ok(enviados[1].text);
});

test('temperatura: °C, °F e padrão', () => {
  assert.deepStrictEqual(carro.temperatura('ligar'), { f: 72, c: 22 });
  assert.deepStrictEqual(carro.temperatura('ligar 18 graus'), { f: 64, c: 18 });
  assert.deepStrictEqual(carro.temperatura('ligar 75'), { f: 75, c: 24 });
});

test('frase e "sim" falado viram comando do carro', async () => {
  assert.strictEqual(casa.entenderCasa('liga o carro'), '!carro liga');
  assert.strictEqual(casa.entenderCasa('trava o carro por favor'), '!carro trava');
  assert.strictEqual(casa.entenderCasa('cadê o carro?'), '!carro cade');
  assert.strictEqual(casa.entenderCasa('buzina o carro'), '!carro buzina');
  assert.strictEqual(casa.entenderCasa('status do carro'), '!carro status');
  assert.strictEqual(casa.entenderCasa('sim', 'p1'), null, 'sem nada esperando, "sim" não é do carro');
  await carro.mandar('ligar', { pessoa: 'p1' });
  assert.strictEqual(casa.entenderCasa('Sim.', 'p1'), '!carro sim');
});

test('frases normais do carro, sem "!"', () => {
  const casos = {
    'ligar carro': '!carro ligar',
    'desligar o carro': '!carro desligar',
    'status carro': '!carro status',
    'Como está o carro?': '!carro status',
    'o carro tá ligado?': '!carro status',
    'carro': '!carro status',
    'gasolina do carro': '!carro status',
    'tranca o carro': '!carro tranca',
    'fecha o carro pfv': '!carro fecha',
    'abre o carro': '!carro abre',
    'pisca a luz do carro': '!carro pisca a luz',
    'onde está o carro': '!carro onde esta',
    'liga o carro para esquentar': '!carro liga para esquentar',
    'liga o carro 22 graus': '!carro liga 22 graus',
  };
  for (const [frase, cmd] of Object.entries(casos)) assert.strictEqual(casa.entenderCasa(frase), cmd, frase);
  assert.strictEqual(casa.entenderCasa('comprei um carrinho de pikachu'), null);
  assert.strictEqual(casa.entenderCasa('quero trocar de carro ano que vem'), null);
});

test('"liga ... para esquentar" liga, não desliga', async () => {
  assert.match(await carro.mandar('liga para esquentar', { pessoa: 'z' }), /ligar o carro/);
});

test('status do carro por frases faladas', async () => {
  const carro2 = require('../src/casa/carro');
  for (const f of ['qual o status', 'me fala o status', 'como esta', 'estatus']) {
    const r = await carro2.mandar(f, { pessoa: 's' }).catch((e) => e.message);
    assert.doesNotMatch(String(r), /Não entendi/, f);
  }
});

test('onde: se o findMyCar falhar, usa a última posição do status', async () => {
  semGps = true;
  STATUS.vehicleLocation = { coord: { lat: -20.5, lon: -49.1 }, time: '2026-12-05T20:00:00Z' };
  const r = await carro.mandar('onde');
  assert.strictEqual(r[0].location.degreesLatitude, -20.5);
  assert.match(r[1].text, /posição de/);
  delete STATUS.vehicleLocation;
  await assert.rejects(carro.mandar('onde'), /não mandou a localização/);
  semGps = false;
});
