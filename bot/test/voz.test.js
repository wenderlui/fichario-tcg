// Voz: texto bom de ouvir, transcrição com o serviço falso e conversão para mensagem de voz.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');

const realFetch = global.fetch;
test.afterEach(() => { global.fetch = realFetch; });

test('paraFala tira links, negrito, emoji e lista de versões; lê o preço em português', () => {
  const { paraFala } = require('../src/voz');
  const texto = [
    '📷 Identifiquei: _Charizard ex #199/165_', '',
    '*Charizard ex*', '151 · #199/165', 'Raridade: Special Illustration Rare', '',
    '💵 *TCGplayer (mercado)*', '• Holo: $45.20 (mín. $40.00)',
    '💶 *Cardmarket (tendência)*: €38.10',
    '_Preços via TCGdex, atualizados em 30/11: carta em inglês, quase nova (NM)._', '',
    '🛒 *Onde ver e comprar*', '• TCGplayer: https://www.tcgplayer.com/product/1', '',
    '_Outras versões:_', '• Charizard ex — Obsidian #6 · $1.00',
  ].join('\n');
  const fala = paraFala(texto);
  assert.doesNotMatch(fala, /https?:|\*|_|🛒|💵|Outras versões|Identifiquei|Preços via/);
  assert.match(fala, /Charizard ex\. 151, número 199 de 165\./);
  assert.match(fala, /Holo: 45,20 dólares \(mín\. 40 dólares\)/);
  assert.match(fala, /38,10 euros/);
});

test('paraFala corta texto muito longo', () => {
  const { paraFala } = require('../src/voz');
  const fala = paraFala(Array.from({ length: 60 }, (_, i) => `Frase número ${i} sobre cartas.`).join(' '));
  assert.ok(fala.length < 700);
  assert.match(fala, /O resto está na mensagem escrita\.$/);
});

test('transcrição: usa o Groq e, se ele falhar, a OpenAI; sem nenhum, avisa', async () => {
  process.env.GROQ_API_KEY = 'gsk_' + 'x'.repeat(40);
  process.env.OPENAI_API_KEY = 'sk-' + 'y'.repeat(40);
  delete require.cache[require.resolve('../src/voz')];
  const voz = require('../src/voz');
  const chamadas = [];
  global.fetch = async (url, init) => {
    chamadas.push({ url, modelo: init.body.get('model'), lingua: init.body.get('language'), arquivo: init.body.get('file') });
    if (url.includes('groq')) return new Response('limite', { status: 429 });
    return Response.json({ text: ' quanto vale um charizard? ' });
  };
  const texto = await voz.transcrever(Buffer.from('OggS'), 'audio/ogg; codecs=opus');
  assert.strictEqual(texto, 'quanto vale um charizard?');
  assert.deepStrictEqual(chamadas.map((c) => c.modelo), ['whisper-large-v3-turbo', 'gpt-4o-mini-transcribe']);
  assert.strictEqual(chamadas[0].lingua, 'pt');
  assert.strictEqual(chamadas[0].arquivo.name, 'audio.ogg');

  global.fetch = async () => new Response('erro', { status: 500 });
  const seg = require('../src/seguranca');
  await assert.rejects(voz.transcrever(Buffer.from('x')), (err) => err instanceof seg.ServicoFora && err.servico === 'transcrição');
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete require.cache[require.resolve('../src/voz')];
});

test('MP3 vira mensagem de voz OGG/Opus com o ffmpeg', async (t) => {
  let ffmpeg;
  try { ffmpeg = require('ffmpeg-static'); } catch { ffmpeg = null; }
  if (!ffmpeg) return t.skip('ffmpeg-static não instalado');
  // 1 s de bipe em MP3, feito pelo próprio ffmpeg
  const mp3 = spawnSync(ffmpeg, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-f', 'mp3', 'pipe:1']).stdout;
  assert.ok(mp3.length > 1000);
  const { mp3ParaOgg } = require('../src/voz');
  const ogg = await mp3ParaOgg(mp3);
  assert.strictEqual(ogg.subarray(0, 4).toString(), 'OggS');
  assert.ok(ogg.includes(Buffer.from('OpusHead')));
});
