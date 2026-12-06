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

test('pneu baixo avisa uma vez', () => {
  const o = { limite: 33, sim, NOMES };
  let r = a.avisosDoCarro({ doorLock: true, fuelLevel: 50, tirePressureLamp: { tirePressureWarningLampAll: 1, tirePressureWarningLampRearLeft: 1 } }, { aberto: '', fuel: null, pneu: false }, o);
  assert.deepStrictEqual(r.avisos, ['🚗 🛞 *Pneu com pressão baixa*: traseiro esquerdo. Calibre assim que puder.']);
  r = a.avisosDoCarro({ doorLock: true, fuelLevel: 50, tirePressureLamp: { tirePressureWarningLampAll: 1 } }, r.agora, o);
  assert.deepStrictEqual(r.avisos, []);
});

test('notícias: títulos do RSS', () => {
  const xml = '<rss><channel><title>Feed</title><item><title><![CDATA[Brasileiros fazem festa em Framingham]]></title></item><item><title>Neve em Boston &amp; região</title></item></channel></rss>';
  assert.deepStrictEqual(a.titulosRss(xml), ['Brasileiros fazem festa em Framingham', 'Neve em Boston & região']);
});

test('bot fora do ar: avisa ao voltar depois de 5 min', () => {
  const fs = require('fs');
  const arq = require('path').join(require('os').tmpdir(), `sinal-${process.pid}.json`);
  fs.writeFileSync(arq, JSON.stringify({ ultimo: Date.now() - 2 * 60000 }));
  assert.strictEqual(a.voltouDepoisDe(Date.now(), arq), null);
  fs.writeFileSync(arq, JSON.stringify({ ultimo: Date.now() - 40 * 60000 }));
  assert.match(a.voltouDepoisDe(Date.now(), arq), /Voltei! Fiquei fora do ar de/);
  fs.unlinkSync(arq);
});

test('revisão: "revisão feita" vira comando do carro', () => {
  const casa = require('../src/casa');
  assert.strictEqual(casa.entenderCasa('revisão feita'), '!carro revisao feita');
});
