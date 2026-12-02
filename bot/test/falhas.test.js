// O bot com a TCGdex fora do ar, com o banco dando erro e com comando errado: sempre responde algo útil.
const test = require('node:test');
const assert = require('node:assert');
const seg = require('../src/seguranca');

const realFetch = global.fetch;
test.afterEach(() => { global.fetch = realFetch; require('../src/cards')._limparCache(); });

test('TCGdex fora: tenta de novo e depois avisa que a base não respondeu', async () => {
  let chamadas = 0;
  global.fetch = async (url) => { if (url.includes('tcgdex')) chamadas++; throw new Error('getaddrinfo ENOTFOUND'); };
  const { searchCards } = require('../src/cards');
  await assert.rejects(searchCards('pikachu 25'), (err) => err instanceof seg.ServicoFora && err.servico === 'TCGdex');
  assert.strictEqual(chamadas, 2);
});

test('TCGdex com erro 500 na primeira vez e certo na segunda: funciona', async () => {
  let chamadas = 0;
  global.fetch = async (url) => {
    chamadas++;
    if (chamadas === 1) return new Response('erro', { status: 500 });
    if (url.includes('/cards?name=')) return Response.json([{ id: 'base1-58', localId: '58', name: 'Pikachu' }]);
    return Response.json({ id: 'base1-58', localId: '58', name: 'Pikachu', set: { name: 'Base Set', cardCount: { official: 102 } }, rarity: 'Common', pricing: {} });
  };
  const { searchCards } = require('../src/cards');
  const cards = await searchCards('pikachu');
  assert.strictEqual(cards[0].name, 'Pikachu');
});

test('carta que não existe (404) é "não achei", não erro', async () => {
  global.fetch = async () => new Response('', { status: 404 });
  const { searchCards } = require('../src/cards');
  assert.deepStrictEqual(await searchCards('naoexiste'), []);
});

test('comando errado responde com sugestão em vez de ficar calado', async () => {
  const { handleCommand } = require('../src/commands');
  const respostas = [];
  await handleCommand('!cartaa pikachu', async (c) => respostas.push(c.text));
  assert.match(respostas[0], /Você quis dizer \*!carta\*/);
  await handleCommand('!', async (c) => respostas.push(c.text));
  assert.match(respostas[1], /Faltou o comando/);
});

test('imagem da carta falhou: manda só o texto', async () => {
  global.fetch = async (url) => {
    if (url.includes('/cards?name=')) return Response.json([{ id: 'sv03.5-25', localId: '025', name: 'Pikachu' }]);
    return Response.json({ id: 'sv03.5-25', localId: '025', name: 'Pikachu', image: 'https://assets.tcgdex.net/x', set: { name: '151' }, pricing: {} });
  };
  const { handleCommand } = require('../src/commands');
  const enviados = [];
  await handleCommand('!carta pikachu', async (c) => {
    if (c.image) throw new Error('imagem não baixou');
    enviados.push(c.text);
  });
  assert.match(enviados[0], /Pikachu/);
});

test('!personalizar explica que é no app e manda o link', async () => {
  const { handleCommand } = require('../src/commands');
  const r = [];
  await handleCommand('!personalizar', async (c) => r.push(c.text));
  assert.match(r[0], /Personalizar é no app/);
  assert.match(r[0], /\/personalizar/);
  assert.match(r[0], /não mudo o app de ninguém/);
});

test('cache: a mesma busca de novo não chama a TCGdex', async () => {
  let chamadas = 0;
  global.fetch = async (url) => {
    chamadas++;
    if (url.includes('/cards?name=')) return Response.json([{ id: 'base1-58', localId: '58', name: 'Pikachu' }]);
    return Response.json({ id: 'base1-58', localId: '58', name: 'Pikachu', set: { name: 'Base Set' }, pricing: {} });
  };
  const { searchCards } = require('../src/cards');
  await searchCards('pikachu');
  const primeira = chamadas;
  await searchCards('pikachu');
  assert.strictEqual(chamadas, primeira);
});

test('TCGdex com certificado vencido: usa a base reserva (Pokémon TCG API) com links e fonte', async () => {
  const vencido = Object.assign(new TypeError('fetch failed'), { cause: { code: 'CERT_HAS_EXPIRED' } });
  const pedidos = [];
  global.fetch = async (url) => {
    pedidos.push(url);
    if (url.includes('api.tcgdex.net')) throw vencido;
    return Response.json({ data: [{
      id: 'sv3pt5-199', name: 'Charizard ex', number: '199', rarity: 'Special Illustration Rare',
      set: { name: '151', printedTotal: 165 }, images: { large: 'https://images.pokemontcg.io/sv3pt5/199_hires.png' },
      tcgplayer: { url: 'https://prices.pokemontcg.io/tcgplayer/sv3pt5-199', updatedAt: '2026/12/01', prices: { holofoil: { market: 250.5, low: 230 } } },
      cardmarket: { url: 'https://prices.pokemontcg.io/cardmarket/sv3pt5-199', prices: { trendPrice: 210.4 } },
    }] });
  };
  const { handleCommand } = require('../src/commands');
  const respostas = [];
  await handleCommand('!carta charizard ex 199', async (c) => respostas.push(c));
  const txt = respostas[0].caption ?? respostas[0].text;
  assert.ok(pedidos.some((u) => u.includes('api.pokemontcg.io/v2/cards?q=') && decodeURIComponent(u).includes('name:"charizard ex" number:199')));
  assert.match(txt, /\*Charizard ex\*/);
  assert.match(txt, /Holo \*\$250\.50\*/);
  assert.match(txt, /€210\.40/);
  assert.match(txt, /_Via Pokémon TCG API, 01\/12/);
  assert.match(txt, /🛒 TCGplayer: https:\/\/prices\.pokemontcg\.io\/tcgplayer\/sv3pt5-199/);
  assert.match(txt, /🇧🇷 Liga: https:\/\/www\.ligapokemon\.com\.br/);
  assert.match(txt, /🇪🇺 Cardmarket: https:\/\/prices\.pokemontcg\.io\/cardmarket\/sv3pt5-199/);
});

test('TCGdex e reserva fora: avisa que a base não respondeu, com o motivo no erro', async () => {
  global.fetch = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'CERT_HAS_EXPIRED' } }); };
  const { searchCards } = require('../src/cards');
  await assert.rejects(searchCards('pikachu 25'), (err) => err instanceof seg.ServicoFora && err.servico === 'TCGdex' && err.motivo === 'CERT_HAS_EXPIRED');
});
