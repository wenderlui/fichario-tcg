// Links de compra na resposta do !carta: fonte do preço (TCGplayer, Cardmarket) e lojas do Brasil.
const test = require('node:test');
const assert = require('node:assert');
const { storeLinks } = require('../src/lojas');
const cards = require('../src/cards');

const realFetch = global.fetch;
test.afterEach(() => { global.fetch = realFetch; cards._limparCache(); });

const CHARIZARD = {
  id: 'sv03.5-199', localId: '199', name: 'Charizard ex', rarity: 'Special illustration rare',
  set: { name: '151', cardCount: { official: 165 } },
  pricing: {
    tcgplayer: { updated: '2026-11-30T20:00:00Z', holofoil: { productId: 517045, marketPrice: 250.5, lowPrice: 230 } },
    cardmarket: { updated: '2026-11-30T03:00:00Z', idProduct: 730123, trend: 210.4 },
  },
};

function fakeTcgdex(detalhe = CHARIZARD) {
  return async (url) => {
    if (url.includes('/cards?name=')) return Response.json([{ id: detalhe.id, localId: detalhe.localId, name: detalhe.name }]);
    return Response.json(detalhe);
  };
}

test('com id da fonte: links abrem a carta certa no TCGplayer e no Cardmarket', async () => {
  global.fetch = fakeTcgdex();
  const [c] = await cards.searchCards('charizard ex 199');
  const links = storeLinks(c);
  assert.deepStrictEqual(links.map((l) => l.nome), ['TCGplayer', 'Cardmarket', 'Liga Pokémon', 'Mercado Livre']);
  assert.strictEqual(links[0].url, 'https://www.tcgplayer.com/product/517045');
  assert.strictEqual(links[1].url, 'https://www.cardmarket.com/en/Pokemon/Products?idProduct=730123');
  assert.match(links[2].url, /ligapokemon\.com\.br.*card=Charizard\+ex\+199%2F165/);
  assert.match(links[3].url, /mercadolivre\.com\.br\/Charizard-ex-199-165-151$/);
});

test('sem id da fonte: cai na busca da loja pelo nome e número', () => {
  const links = storeLinks({ name: 'Pikachu', number: '25', setTotal: 102, setName: 'Base Set' }, { brasil: false });
  assert.strictEqual(links.length, 2);
  assert.match(links[0].url, /tcgplayer\.com\/search\/pokemon\/product\?.*q=Pikachu%2025%2F102/);
  assert.match(links[1].url, /cardmarket\.com\/en\/Pokemon\/Products\/Search\?searchString=Pikachu%2025%2F102/);
});

test('!carta mostra preço, de onde veio, a data e os links de compra', async () => {
  global.fetch = fakeTcgdex();
  const { handleCommand } = require('../src/commands');
  const respostas = [];
  await handleCommand('!carta charizard ex 199', async (c) => respostas.push(c));
  const txt = respostas[0].caption ?? respostas[0].text;
  assert.match(txt, /\*Charizard ex\* · 151 #199\/165/);
  assert.match(txt, /💵 TCGplayer: Holo \*\$250\.50\*/);
  assert.match(txt, /💶 Cardmarket: €210\.40/);
  assert.match(txt, /_Via TCGdex, 30\/11 · carta em inglês, NM_/);
  assert.match(txt, /🛒 TCGplayer: https:\/\/www\.tcgplayer\.com\/product\/517045/);
  assert.match(txt, /🇧🇷 Liga: https:\/\/www\.ligapokemon\.com\.br/);
  assert.match(txt, /➕ Mais lojas: https:\/\/wenderlui\.github\.io\/fichario-tcg\/app\/carta\/sv03\.5-199/);
  assert.ok(!/Mercado Livre|eBay/.test(txt), 'mensagem curta: as outras lojas ficam no app');
  assert.ok(txt.split('\n').length <= 9, `no máximo 9 linhas (veio ${txt.split('\n').length})`);
});

test('TCGdex caiu depois de já ter buscado: responde com o preço guardado', async () => {
  global.fetch = fakeTcgdex();
  await cards.getCard('sv03.5-199');
  // Passa o tempo do cache curto (10 min) e a TCGdex cai
  const agora = Date.now;
  Date.now = () => agora() + 30 * 60 * 1000;
  try {
    global.fetch = async () => { throw new Error('ECONNRESET'); };
    const c = await cards.getCard('sv03.5-199');
    assert.strictEqual(c.name, 'Charizard ex');
  } finally {
    Date.now = agora;
  }
});
