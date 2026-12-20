const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fotos = require('../src/casa/fotos');
const casa = require('../src/casa');
const alertas = require('../src/alertas');

const agora = new Date(2026, 11, 15, 11, 0); // terça, 15/12/2026, 11h
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fotos-'));
for (const dia of ['2026-12-13', '2026-12-14', '2026-12-15']) {
  fs.mkdirSync(path.join(base, dia));
  for (const h of dia.endsWith('15') ? ['08h00'] : ['08h00', '11h00', '14h01', '17h00', '20h00']) {
    for (const c of ['Living Room', 'Quarto']) fs.writeFileSync(path.join(base, dia, `${h}-${c}.jpg`), `${dia} ${h} ${c}`);
  }
}
test.after(() => fs.rmSync(base, { recursive: true, force: true }));
const pedir = (f) => { const r = fotos.buscar(f, { agora, base }); return Array.isArray(r) ? r.map((x) => x.caption.replace('📷 ', '')) : r; };

test('foto antiga: câmera, dia e hora', () => {
  assert.deepStrictEqual(pedir('foto da sala de ontem às 14h'), ['Living Room · 14/12 às 14h01']);
  assert.deepStrictEqual(pedir('foto do quarto de ontem as 2 da tarde'), ['Quarto · 14/12 às 14h01']);
  assert.deepStrictEqual(pedir('foto da sala de ontem às 20:00'), ['Living Room · 14/12 às 20h00']);
  assert.deepStrictEqual(pedir('foto da sala 13/12 as 8 horas'), ['Living Room · 13/12 às 08h00']);
  assert.deepStrictEqual(pedir('foto do quarto de domingo de manhã'), ['Quarto · 13/12 às 08h00', 'Quarto · 13/12 às 11h00']);
  assert.deepStrictEqual(pedir('foto da sala de ontem à noite'), ['Living Room · 14/12 às 20h00']);
  assert.deepStrictEqual(pedir('foto do quarto e da sala de anteontem ao meio dia').sort(), ['Living Room · 13/12 às 11h00', 'Quarto · 13/12 às 11h00']);
  assert.strictEqual(pedir('fotos de ontem').length, 10);
  assert.deepStrictEqual(pedir('fotos de hoje').length, 2);
});
test('só a hora: a última vez que foi essa hora', () => {
  assert.deepStrictEqual(pedir('foto da sala das 8h'), ['Living Room · 15/12 às 08h00']);
  assert.deepStrictEqual(pedir('foto da sala das 17h'), ['Living Room · 14/12 às 17h00']);
});
test('pedido de agora continua tirando foto nova', () => {
  for (const f of ['foto da sala', 'foto sala agora', 'câmeras', 'janelas', 'foto do quarto e sala', 'foto da sala hoje', 'armar', '', 'quarto']) assert.strictEqual(pedir(f), null, f);
});
test('sem foto no dia ou da câmera: diz o que tem', () => {
  assert.match(pedir('fotos de 01/12'), /Não tenho fotos guardadas de 01\/12\. Tenho destes dias: 13\/12, 14\/12, 15\/12/);
  assert.match(pedir('foto da garagem de ontem'), /Não tenho foto dessa câmera/);
});
test('frases viram comando da câmera', () => {
  for (const f of ['fotos de ontem', 'foto da sala de ontem às 14h', 'me manda as imagens de 10/12', 'câmeras de ontem']) assert.match(casa.entenderCasa(f, 'x') || '', /^!cam /, f);
  assert.strictEqual(casa.entenderCasa('foto da carta que mandei ontem', 'x'), null);
});
test('só "trava" trava o carro; destravar nunca entra nessa', () => {
  for (const f of ['trava', 'Trava!', 'travar agora', 'pode trancar', 'tranca por favor']) assert.strictEqual(casa.entenderCasa(f, 'x'), '!carro trava', f);
  assert.strictEqual(casa.entenderCasa('destrava', 'x'), null);
  assert.strictEqual(casa.entenderCasa('trava o pc', 'x'), '!pc trava');
});
test('limpeza: 15 dias completos ficam, o resto é apagado', () => {
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'limpa-'));
  const antes = process.env.CAMERA_FOTOS_DIAS;
  delete process.env.CAMERA_FOTOS_DIAS;
  for (const d of ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-14', 'minha-pasta']) fs.mkdirSync(path.join(b, 'fotos', d), { recursive: true });
  alertas.limparFotos(agora.getTime(), b);
  assert.deepStrictEqual(fs.readdirSync(path.join(b, 'fotos')), ['2026-11-30', '2026-12-14', 'minha-pasta']);
  if (antes !== undefined) process.env.CAMERA_FOTOS_DIAS = antes;
  fs.rmSync(b, { recursive: true });
});
