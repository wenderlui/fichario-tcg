// Busca de Lorcana com a Lorcast falsa (a nuvem não alcança a Lorcast de verdade).
const test = require('node:test');
const assert = require('node:assert');
const seg = require('../src/seguranca');
const lorcana = require('../src/lorcana');

const realFetch = global.fetch;
test.afterEach(() => { global.fetch = realFetch; lorcana._limparCache(); });

// Formato real da Lorcast (conferido em 05/12/2026)
const carta = (set, num, version, extra = {}) => ({
  name: 'Elsa', version, collector_number: String(num), set: { code: String(set), name: `Set ${set}` },
  rarity: 'Legendary', ink: 'Amethyst', inks: ['Amethyst'], cost: 8, type: ['Character'],
  prices: { usd: 2.54, usd_foil: 26.25 }, tcgplayer_id: 673302, purchase_uris: { tcgplayer: 'https://www.tcgplayer.com/product/673302' },
  image_uris: { digital: { normal: 'https://cards.lorcast.io/x.avif' } }, ...extra,
});

test('nome + número filtra pelo número; coleção mais nova primeiro', async () => {
  const urls = [];
  global.fetch = async (url) => {
    urls.push(url);
    return Response.json({ results: [carta(1, 42, 'Snow Queen'), carta(1, 207, 'Spirit of Winter'), carta(9, 207, 'Outra')] });
  };
  const cards = await lorcana.searchLorcana('elsa 207');
  assert.match(urls[0], /\/cards\/search\?q=elsa&unique=prints$/);
  assert.deepStrictEqual(cards.map((c) => c.id), ['9-207', '1-207']);
  const c = cards[1];
  assert.strictEqual(c.name, 'Elsa - Spirit of Winter');
  assert.strictEqual(c.rarity, 'Lendária');
  assert.strictEqual(c.tinta, 'Ametista');
  assert.strictEqual(c.image, 'https://tcgplayer-cdn.tcgplayer.com/product/673302_in_1000x1000.jpg'); // JPEG, não AVIF
  assert.deepStrictEqual(c.prices.map((p) => p.variant), ['Normal', 'Foil']);
});

test('id "1-207" busca a carta direto', async () => {
  const urls = [];
  global.fetch = async (url) => { urls.push(url); return Response.json(carta(1, 207, 'Spirit of Winter')); };
  const cards = await lorcana.searchLorcana('1-207');
  assert.strictEqual(urls[0], 'https://api.lorcast.com/v0/cards/1/207');
  assert.strictEqual(cards[0].id, '1-207');
});

test('carta de duas tintas usa inks[] e sem preço não quebra', async () => {
  global.fetch = async () => Response.json({ results: [carta(7, 1, 'X', { ink: null, inks: ['Ruby', 'Steel'], prices: {}, tcgplayer_id: null, purchase_uris: {} })] });
  const [c] = await lorcana.searchLorcana('elsa');
  assert.strictEqual(c.tinta, 'Rubi / Aço');
  assert.strictEqual(c.priceUsd, null);
  assert.strictEqual(c.image, null);
  const texto = lorcana.captionLorcana(c);
  assert.match(texto, /Sem preço no TCGplayer/);
  assert.match(texto, /tcgplayer\.com\/search\/lorcana-tcg/);
});

test('Lorcast fora: avisa que a base de Lorcana não respondeu', async () => {
  global.fetch = async () => { throw new Error('getaddrinfo ENOTFOUND'); };
  await assert.rejects(lorcana.searchLorcana('stitch'), (err) => err instanceof seg.ServicoFora && err.servico === 'Lorcast');
  assert.match(seg.mensagemDeErro(new seg.ServicoFora('Lorcast')), /Lorcana/);
});

test('!lorcana responde com imagem, preço e links; !lor é apelido', async () => {
  global.fetch = async () => Response.json({ results: [carta(1, 207, 'Spirit of Winter')] });
  const { handleCommand } = require('../src/commands');
  const respostas = [];
  await handleCommand('!lor elsa', async (c) => respostas.push(c));
  assert.strictEqual(respostas[0].image.url, 'https://tcgplayer-cdn.tcgplayer.com/product/673302_in_1000x1000.jpg');
  assert.match(respostas[0].caption, /Elsa - Spirit of Winter/);
  assert.match(respostas[0].caption, /Foil: \$26\.25/);
  assert.match(respostas[0].caption, /Mercado Livre/);
  assert.doesNotMatch(respostas[0].caption, /Liga Pokémon/);
});

test('!lorcana sem resultado e sugestão para comando errado', async () => {
  global.fetch = async () => Response.json({ results: [] });
  const { handleCommand } = require('../src/commands');
  const respostas = [];
  await handleCommand('!lorcana zzzz', async (c) => respostas.push(c.text));
  await handleCommand('!lorcan elsa', async (c) => respostas.push(c.text));
  assert.match(respostas[0], /Não achei essa carta de Lorcana/);
  assert.match(respostas[1], /Você quis dizer \*!lorcana\*/);
});

test('modo grátis entende Lorcana pela palavra "lorcana"', () => {
  const { entender } = require('../src/conversaLivre');
  assert.strictEqual(entender('quanto vale a elsa do lorcana?'), '!lorcana elsa');
  assert.strictEqual(entender('preço lorcana mickey mouse 12'), '!lorcana mickey mouse 12');
  assert.strictEqual(entender('quanto vale um charizard ex 199?'), '!carta charizard ex 199');
});
