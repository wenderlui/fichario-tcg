const test = require('node:test');
const assert = require('node:assert');
const a = require('../src/alertas');
const { sim, NOMES } = require('../src/casa/carro');

test('previsão do tempo e dólar viram texto', () => {
  const t = a.textoTempo({ daily: { weather_code: [61], temperature_2m_max: [31.6], temperature_2m_min: [19.2], precipitation_probability_max: [70] } }, 'Rio Preto');
  assert.match(t, /Tempo hoje em Rio Preto/);
  assert.match(t, /chuva fraca/);
  assert.match(t, /Mín\. 19 °C · Máx\. 32 °C/);
  assert.match(t, /guarda-chuva/);
  assert.match(a.textoDolar({ USDBRL: { bid: '5.4321', pctChange: '-0.35' } }), /R\$ 5,43 📉 -0,35%/);
  assert.strictEqual(a.textoDolar({}), null);
});

test('horários: lista e janela de 10 minutos', () => {
  assert.deepStrictEqual(a.lerHoras('8,11, 14 17:30'), ['08:00', '11:00', '14:00', '17:30']);
  const d = (h, m) => new Date(2026, 11, 6, h, m);
  assert.strictEqual(a.naHora(['06:00'], d(6, 0)), '06:00');
  assert.strictEqual(a.naHora(['06:00'], d(6, 9)), '06:00');
  assert.strictEqual(a.naHora(['06:00'], d(6, 10)), null);
  assert.strictEqual(a.naHora(['06:00'], d(5, 59)), null);
});

test('carro: avisa quando fica aberto ou o combustível cai, sem repetir', () => {
  const o = { limite: 33, sim, NOMES };
  const fechado = { doorLock: true, doorOpen: {}, fuelLevel: 50 };
  let r = a.avisosDoCarro(fechado, { aberto: '', fuel: null }, o);
  assert.deepStrictEqual(r.avisos, []);
  r = a.avisosDoCarro({ doorLock: false, trunkOpen: true, fuelLevel: 50 }, r.agora, o);
  assert.strictEqual(r.avisos.length, 1);
  assert.match(r.avisos[0], /destravado, porta-malas aberto/);
  r = a.avisosDoCarro({ doorLock: false, trunkOpen: true, fuelLevel: 30 }, r.agora, o);
  assert.deepStrictEqual(r.avisos, ['🚗 ⛽ *Combustível baixo:* 30%. Hora de abastecer.'], 'não repete o aberto, avisa o combustível');
  r = a.avisosDoCarro({ doorLock: false, trunkOpen: true, fuelLevel: 28 }, r.agora, o);
  assert.deepStrictEqual(r.avisos, [], 'nada mudou');
});
