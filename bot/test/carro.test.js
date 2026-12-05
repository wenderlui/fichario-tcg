const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
process.env.BLUELINK_USUARIO = 'eu@exemplo.com';
process.env.BLUELINK_SENHA = 'x';
process.env.BLUELINK_PIN = '1234';
const carro = require('../src/casa/carro');
const casa = require('../src/casa');

const feitos = [];
const falso = {
  vin: () => 'KM8TEST',
  start: async (o) => feitos.push(['start', o]),
  stop: async () => feitos.push(['stop']),
  lock: async () => feitos.push(['lock']),
  unlock: async () => feitos.push(['unlock']),
  status: async () => ({ chassis: { locked: true, openDoors: {} }, engine: { ignition: false, range: 300 }, climate: { active: false } }),
  location: async () => ({ latitude: -20.8, longitude: -49.3 }),
};
carro._trocarBiblioteca(() => { const e = new EventEmitter(); setImmediate(() => e.emit('ready', [falso])); return e; });

test('ligar e destravar só com confirmação da mesma pessoa', async () => {
  assert.match(await carro.mandar('ligar 20 graus', { pessoa: 'a' }), /confirmar.*!carro sim/);
  assert.strictEqual(feitos.length, 0, 'não liga antes do sim');
  assert.match(await carro.mandar('sim', { pessoa: 'b' }), /Não tem nada esperando/, 'outra pessoa não confirma');
  assert.match(await carro.mandar('sim', { pessoa: 'a' }), /Liguei o carro com o ar em 20 °C/);
  assert.deepStrictEqual(feitos.at(-1), ['start', { hvac: true, duration: 10, temperature: 68, defrost: false, heatedFeatures: 0, unit: 'F' }]);
  assert.match(await carro.mandar('sim', { pessoa: 'a' }), /Não tem nada/, 'o sim vale uma vez só');

  await carro.mandar('destravar', { pessoa: 'a' });
  assert.match(await carro.mandar('não', { pessoa: 'a' }), /Cancelado/);
  assert.ok(!feitos.some((f) => f[0] === 'unlock'));
});

test('travar, desligar, status e onde vão direto', async () => {
  assert.match(await carro.mandar('travar'), /Travei/);
  assert.match(await carro.mandar('desligar'), /Desliguei/);
  assert.match(await carro.mandar(''), /Travado[\s\S]*483 km/);
  assert.match(await carro.mandar('onde'), /maps\.google\.com\/\?q=-20\.8,-49\.3/);
});

test('temperatura: °C, °F e padrão', () => {
  assert.deepStrictEqual(carro.temperatura('ligar'), { f: 72, c: 22 });
  assert.deepStrictEqual(carro.temperatura('ligar 18 graus'), { f: 64, c: 18 });
  assert.deepStrictEqual(carro.temperatura('ligar 75'), { f: 75, c: 24 });
});

test('frase e "sim" falado viram comando do carro', async () => {
  assert.strictEqual(casa.entenderCasa('liga o carro'), '!carro liga');
  assert.strictEqual(casa.entenderCasa('trava o carro por favor'), '!carro trava por favor');
  assert.strictEqual(casa.entenderCasa('cadê o carro?'), '!carro cade');
  assert.strictEqual(casa.entenderCasa('sim', 'p1'), null, 'sem nada esperando, "sim" não é do carro');
  await carro.mandar('ligar', { pessoa: 'p1' });
  assert.strictEqual(casa.entenderCasa('Sim.', 'p1'), '!carro sim');
});
