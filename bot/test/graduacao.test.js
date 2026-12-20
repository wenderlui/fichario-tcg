const test = require('node:test');
const assert = require('node:assert');
process.env.PRECO_GRADUADAS_KEY = 'chave-de-teste';
const { separarNota, codigoNota, nomeNota, outrosNomes } = require('../src/graduacao');
const { lerNotas, precosGraduadas, _limparCache } = require('../src/precosGraduadas');
const { parseQuery } = require('../src/cards');
const { codigoDaFoto } = require('../src/commands');
const { entender } = require('../src/conversaLivre');

test('separa a graduação do nome e do número da carta', () => {
  const casos = [
    ['charizard ex 199 pristine 10', 'charizard ex 199', 'cgc10pristine'],
    ['charizard ex 199 cgc pristine 10', 'charizard ex 199', 'cgc10pristine'],
    ['charizard ex 199 cgc 10 pristine', 'charizard ex 199', 'cgc10pristine'],
    ['cgc charizard ex 199/165 10 pristine', 'charizard ex 199/165', 'cgc10pristine'],
    ['Charizard ex 199 PSA 10', 'Charizard ex 199', 'psa10'],
    ['psa10 charizard 4/102', 'charizard 4/102', 'psa10'],
    ['charizard 4/102 psa 9', 'charizard 4/102', 'psa9'],
    ['pikachu cgc 9.5', 'pikachu', 'cgc95'],
    ['pikachu 25 bgs 9,5', 'pikachu 25', 'bgs95'],
    ['pikachu 25 bgs 10 black label', 'pikachu 25', 'bgs10black'],
    ['pikachu 25 black label', 'pikachu 25', 'bgs10black'],
    ['pikachu 25 beckett 10', 'pikachu 25', 'bgs10'],
    ['mew ex 205 tag 10 pristine', 'mew ex 205', 'tag10pristine'],
    ['mew ex 205 tag 10', 'mew ex 205', 'tag10'],
    ['mew ex 205 sgc 10', 'mew ex 205', 'sgc10'],
    ['mew ex 205 ace 10', 'mew ex 205', 'ace10'],
    ['mew ex 205 gem mint 10', 'mew ex 205', 'psa10'],
    ['mew ex 205 nota 10', 'mew ex 205', 'psa10'],
    ['mew ex 205 psa 8.5 graduada', 'mew ex 205', 'psa85'],
  ];
  for (const [q, texto, nota] of casos) assert.deepStrictEqual(separarNota(q), { texto, nota }, q);
});

test('não mexe em busca sem graduação', () => {
  for (const q of ['charizard ex 199', 'pikachu 10', 'charizard 10/102', 'Ace Trainer 69', "Archie's Ace in the Hole 157", 'Mega Sableye & Tyranitar GX tag team 126',
    'Perfect Order', 'umbreon vmax 215/203', 'mewtwo v 10', 'porygon 137', 'nidoran 9', 'staryu 120']) {
    assert.deepStrictEqual(separarNota(q), { texto: q, nota: null }, q);
  }
  assert.deepStrictEqual(separarNota('charizard psa 4/102'), { texto: 'charizard 4/102', nota: null });
  assert.deepStrictEqual(separarNota('charizard cgc 199'), { texto: 'charizard 199', nota: null });
});

test('o número da carta continua certo com a nota escrita', () => {
  assert.deepStrictEqual(parseQuery('charizard ex 199/165 pristine 10'), { name: 'charizard ex', number: '199', total: '165' });
  assert.deepStrictEqual(parseQuery('charizard ex 10'), { name: 'charizard ex', number: '10', total: null });
  assert.strictEqual(entender('quanto vale um charizard ex 199 cgc 9.5?'), '!carta charizard ex 199 cgc 9.5');
});

test('nomes das notas', () => {
  assert.deepStrictEqual(['psa10', 'cgc10pristine', 'cgc10perfect', 'cgc10', 'cgc95', 'bgs10black', 'bgs10', 'tag10pristine', 'x'].map(nomeNota),
    ['PSA 10', 'CGC Pristine 10', 'CGC Perfect 10', 'CGC 10', 'CGC 9.5', 'BGS 10 Black Label', 'BGS 10', 'TAG Pristine 10', '']);
  assert.strictEqual(codigoNota({ empresa: 'psa', nota: '11' }), null);
  assert.strictEqual(codigoNota({ empresa: 'bgs', nota: '10', rotulo: 'PRISTINE' }), 'bgs10');
  assert.ok(outrosNomes('Mega Sableye & Tyranitar-GX').includes('Mega Sableye & Tyranitar GX'));
  assert.ok(outrosNomes('Lucario LV.X').includes('Lucario'));
});

test('nota lida na foto', () => {
  assert.strictEqual(codigoDaFoto({ grade_company: 'cgc', grade: '10', grade_label: 'PRISTINE' }), 'cgc10pristine');
  assert.strictEqual(codigoDaFoto({ grade_company: 'psa', grade: '10', grade_label: 'GEM MT' }), 'psa10');
  assert.strictEqual(codigoDaFoto({ grade_company: 'cgc', grade: null, grade_label: null }), null);
  assert.strictEqual(codigoDaFoto({ grade_company: 'nenhuma', grade: null, grade_label: null }), null);
});

const RESPOSTA = { data: { ebay: { salesByGrade: {
  psa10: { count: 84, medianPrice: 186.75, smartMarketPrice: { price: 362.5, confidence: 'low' } },
  psa9: { count: 60, medianPrice: 30, smartMarketPrice: { price: 33, confidence: 'high' } },
  cgc9_5: { count: 12, medianPrice: 42 },
  cgc10: { count: 30, medianPrice: 90, labels: { pristine: { count: 10, medianPrice: 200 }, gemMint: { count: 20, medianPrice: 70 } } },
  bgs10: { count: 0, labels: { blackLabel: { count: 2, medianPrice: 5000 } } },
  tag10: { count: 4, medianPrice: 80 },
} } } };

test('preço por nota: o Pristine não se mistura com o CGC 10 comum', () => {
  const p = lerNotas(RESPOSTA.data.ebay.salesByGrade);
  assert.deepStrictEqual(p, {
    psa10: { usd: 186.75, vendas: 84 }, psa9: { usd: 33, vendas: 60 }, cgc95: { usd: 42, vendas: 12 },
    cgc10: { usd: 70, vendas: 20 }, cgc10pristine: { usd: 200, vendas: 10 }, bgs10black: { usd: 5000, vendas: 2 }, tag10: { usd: 80, vendas: 4 },
  });
  assert.deepStrictEqual(lerNotas(undefined), {});
});

test('busca uma vez só por carta e nunca quebra se o serviço falhar', async () => {
  _limparCache();
  let n = 0;
  const ok = async (url, o) => { n++; assert.match(url, /tcgPlayerId=517045&includeEbay=true/); assert.strictEqual(o.headers.Authorization, 'Bearer chave-de-teste'); return { ok: true, json: async () => RESPOSTA }; };
  assert.strictEqual((await precosGraduadas({ tcgplayerId: 517045 }, { fetchFn: ok })).cgc10pristine.usd, 200);
  await precosGraduadas({ tcgplayerId: 517045 }, { fetchFn: ok });
  assert.strictEqual(n, 1);
  assert.strictEqual(await precosGraduadas({ tcgplayerId: 1 }, { fetchFn: async () => ({ ok: false, status: 429 }) }), null);
  assert.strictEqual(await precosGraduadas({ tcgplayerId: null }, { fetchFn: ok }), null);
});
