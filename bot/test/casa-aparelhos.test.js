// Testa Hue e Govee com aparelhos de mentira (servidor HTTP e UDP locais).
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.CASA_ARQUIVO = path.join(os.tmpdir(), `casa-aparelhos-${process.pid}.json`);
const config = require('../src/casa/config');
const hue = require('../src/casa/hue');

test('Hue: liga o cômodo pelo nome e a Govee pela rede', async (t) => {
  const pedidos = [];
  const ponte = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => (corpo += c));
    req.on('end', () => {
      pedidos.push({ metodo: req.method, url: req.url, corpo: corpo ? JSON.parse(corpo) : null });
      res.setHeader('Content-Type', 'application/json');
      if (req.url.endsWith('/groups')) return res.end(JSON.stringify({ 1: { name: 'Sala de Estar', type: 'Room', state: { any_on: false } } }));
      if (req.url.endsWith('/lights')) return res.end(JSON.stringify({ 5: { name: 'Abajur', state: { on: true, reachable: true } } }));
      res.end(JSON.stringify([{ success: {} }]));
    });
  });
  await new Promise((r) => ponte.listen(0, '127.0.0.1', r));
  const udp = dgram.createSocket('udp4');
  const pacotes = [];
  udp.on('message', (m) => pacotes.push(JSON.parse(m)));
  await new Promise((r) => udp.bind(4003, '127.0.0.1', r));
  t.after(() => { ponte.close(); udp.close(); fs.rmSync(config.ARQUIVO, { force: true }); });

  config.salvar({ hue: { ip: `127.0.0.1:${ponte.address().port}`, usuario: 'abc' }, govee: { luzes: [{ nome: 'tv', ip: '127.0.0.1' }] } });

  assert.strictEqual(await hue.mandar('sala liga'), '💡 Pronto, liguei Sala de Estar.');
  assert.deepStrictEqual(pedidos.at(-1), { metodo: 'PUT', url: '/api/abc/groups/1/action', corpo: { on: true } });

  assert.strictEqual(await hue.mandar('abajur 40%'), '💡 Pronto, liguei Abajur (40%).');
  assert.strictEqual(pedidos.at(-1).url, '/api/abc/lights/5/state');

  assert.strictEqual(await hue.mandar('tv azul'), '💡 Pronto, liguei tv (azul).');
  await new Promise((r) => setTimeout(r, 100));
  assert.deepStrictEqual(pacotes.map((p) => p.msg.cmd), ['turn', 'colorwc']);
  assert.deepStrictEqual(pacotes[1].msg.data.color, { r: 0, g: 0, b: 255 });

  assert.strictEqual(await hue.mandar('desliga tudo'), '💡 Pronto, desliguei todas as luzes.');
  assert.strictEqual(pedidos.at(-1).url, '/api/abc/groups/0/action');

  const lista = await hue.listar();
  assert.match(lista, /Sala de Estar/);
  assert.match(lista, /🌈 tv/);
});

test('câmeras: apelidos em português e frases normais', () => {
  const blink = require('../src/casa/blink');
  const casa = require('../src/casa');
  const cams = [{ name: 'Living Room' }, { name: 'Garage' }, { name: 'Bebê' }];
  assert.strictEqual(blink.acharCamera(cams, 'sala').name, 'Living Room');
  assert.strictEqual(blink.acharCamera(cams, 'garagem').name, 'Garage');
  assert.strictEqual(blink.acharCamera(cams, 'living').name, 'Living Room');
  assert.strictEqual(blink.acharCamera(cams, 'bebe').name, 'Bebê');
  process.env.CAMERA_APELIDOS = 'nenem=Bebê; sala=Garage';
  assert.strictEqual(blink.acharCamera(cams, 'nenem').name, 'Bebê');
  assert.strictEqual(blink.acharCamera(cams, 'sala').name, 'Garage', 'o .env vem antes do padrão');
  delete process.env.CAMERA_APELIDOS;
  assert.strictEqual(casa.entenderCasa('foto da camera da sala'), '!cam foto da camera da sala');
  assert.strictEqual(casa.entenderCasa('Tira uma foto da sala'), '!cam tira uma foto da sala');
  assert.strictEqual(casa.entenderCasa('mostra a garagem'), '!cam mostra a garagem');
  assert.strictEqual(casa.entenderCasa('acende a luz da sala'), '!luz acende a luz da sala');
  assert.strictEqual(casa.entenderCasa('foto do charizard'), null);
});

test('câmeras: "câmeras" e "janelas" trazem todas as que servem', () => {
  const blink = require('../src/casa/blink');
  const casa = require('../src/casa');
  const cams = [{ name: 'Window Left' }, { name: 'Window Right' }, { name: 'Living Room' }];
  assert.deepStrictEqual(blink.acharCameras(cams, '').map((c) => c.name), ['Window Left', 'Window Right', 'Living Room']);
  assert.deepStrictEqual(blink.acharCameras(cams, 'janelas').map((c) => c.name), ['Window Left', 'Window Right']);
  assert.deepStrictEqual(blink.acharCameras(cams, 'janela').map((c) => c.name), ['Window Left', 'Window Right']);
  assert.deepStrictEqual(blink.acharCameras(cams, 'window right').map((c) => c.name), ['Window Right']);
  const pt = [{ name: 'Janela 1' }, { name: 'Janela 2' }];
  assert.deepStrictEqual(blink.acharCameras(pt, 'janelas').map((c) => c.name), ['Janela 1', 'Janela 2']);
  assert.strictEqual(casa.entenderCasa('câmeras'), '!cam cameras');
  assert.strictEqual(casa.entenderCasa('Câmeras da janela'), '!cam cameras da janela');
  assert.strictEqual(casa.entenderCasa('janelas'), '!cam janelas');
  assert.strictEqual(casa.entenderCasa('fotos das janelas'), '!cam fotos das janelas');
  assert.strictEqual(casa.entenderCasa('abre a janela do carro'), '!carro abre a janela');
  assert.strictEqual(casa.entenderCasa('apaga a luz da sala'), '!luz apaga a luz da sala');
  assert.strictEqual(casa.entenderCasa('qual a carta mais cara?'), null);
});

test('voz: várias câmeras numa frase e status do carro de vários jeitos', async () => {
  const blink = require('../src/casa/blink');
  const casa = require('../src/casa');
  const cams = [{ name: 'Quarto' }, { name: 'Living Room' }, { name: 'Garage' }];
  assert.deepStrictEqual(blink.acharCameras(cams, 'quarto e sala').map((c) => c.name), ['Quarto', 'Living Room']);
  assert.deepStrictEqual(blink.acharCameras(cams, 'sala, garagem').map((c) => c.name), ['Living Room', 'Garage']);
  assert.strictEqual(casa.entenderCasa('Quero imagens das câmeras do quarto e sala.'), '!cam quero imagens das cameras do quarto e sala');
  assert.strictEqual(casa.entenderCasa('Qual o status do carro?'), '!carro qual o status');
  assert.strictEqual(await casa.entenderComIA('quanto vale um pikachu?'), null, 'sem assunto da casa, nem chama a IA');
});
