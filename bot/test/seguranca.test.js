const test = require('node:test');
const assert = require('node:assert');
const seg = require('../src/seguranca');

test('comando errado ganha sugestão', () => {
  assert.strictEqual(seg.sugerir('cartaa'), 'carta');
  assert.strictEqual(seg.sugerir('crta'), 'carta');
  assert.strictEqual(seg.sugerir('quem'), 'quemtem');
  assert.strictEqual(seg.sugerir('quentem'), 'quemtem');
  assert.strictEqual(seg.sugerir('galeraa'), 'galera');
  assert.strictEqual(seg.sugerir('help'), 'ajuda');
  assert.strictEqual(seg.sugerir('xyzabc'), null);
  assert.match(seg.comandoDesconhecido('cartaa'), /Você quis dizer \*!carta\*/);
  assert.match(seg.comandoDesconhecido('xyzabc'), /!ajuda/);
});

test('tempo-limite e mensagens de erro claras', async () => {
  await assert.rejects(seg.comTempoLimite(new Promise(() => {}), 30), seg.Demorou);
  assert.strictEqual(await seg.comTempoLimite(Promise.resolve(7), 1000), 7);
  assert.match(seg.mensagemDeErro(new seg.Demorou()), /Demorou demais/);
  assert.match(seg.mensagemDeErro(new seg.ServicoFora('TCGdex')), /TCGdex/);
  assert.match(seg.mensagemDeErro(new seg.ServicoFora('banco')), /banco de trocas/);
  assert.match(seg.mensagemDeErro(new Error('x')), /!status/);
});

test('anti-spam avisa uma vez e depois ignora; volta depois da janela', () => {
  const lim = seg.criarLimitador(3, 60000);
  const t = 1_000_000;
  assert.deepStrictEqual([lim('ana', t), lim('ana', t + 1), lim('ana', t + 2)], ['ok', 'ok', 'ok']);
  assert.strictEqual(lim('ana', t + 3), 'avisar');
  assert.strictEqual(lim('ana', t + 4), 'ignorar');
  assert.strictEqual(lim('bia', t + 4), 'ok');
  assert.strictEqual(lim('ana', t + 61000), 'ok');
});

test('mensagem repetida, antiga e gigante', () => {
  const jaVi = seg.criarMemoriaDeIds(2);
  assert.strictEqual(jaVi('a'), false);
  assert.strictEqual(jaVi('a'), true);
  jaVi('b'); jaVi('c');
  assert.strictEqual(jaVi('a'), false); // saiu da memória
  const agora = Date.now();
  assert.strictEqual(seg.mensagemAntiga(Math.floor(agora / 1000) - 30, 10, agora), false);
  assert.strictEqual(seg.mensagemAntiga(Math.floor(agora / 1000) - 3600, 10, agora), true);
  assert.strictEqual(seg.mensagemAntiga({ low: Math.floor(agora / 1000) - 3600 }, 10, agora), true);
  assert.strictEqual(seg.limitarTexto('x'.repeat(5000)).length, seg.MAX_TEXTO);
});
