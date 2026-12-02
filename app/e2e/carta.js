// Tela da carta: estado, graduação e variante mudam o valor mostrado (com a explicação),
// o Cardmarket aparece em dólar, e as lojas abrem a carta certa. Usa o build do npm run e2e.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const fake = require('./supabase-falso');
const { tcgdexFalsa } = require('./tcgdex-falsa');

const DIST = path.resolve(__dirname, '..', 'dist-e2e');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok: ' : 'FAIL: ') + m); if (!c) fails++; };

const web = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'application/javascript', '.ttf': 'font/ttf', '.png': 'image/png' }[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise((r) => web.listen(8089, r));
  await new Promise((r) => fake.server.listen(8090, r));
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await tcgdexFalsa(page);
  // Lojas: só registra o endereço que o app tentou abrir
  const abertos = [];
  ctx.on('page', async (p) => { abertos.push(p.url()); p.on('framenavigated', (f) => abertos.push(f.url())); });
  await ctx.route(/(tcgplayer|ebay|cardmarket|pricecharting)\.com/, (route) => { abertos.push(route.request().url()); route.fulfill({ status: 200, body: 'ok' }); });

  await page.goto('http://localhost:8089/');
  await page.getByText('Entrar com e-mail').click();
  await page.getByLabel('E-mail').fill('eu@teste.com');
  await page.getByLabel('Senha (pelo menos 6 caracteres)').fill('segredo123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByText('VALOR DA COLEÇÃO').waitFor({ timeout: 20000 });

  await page.getByRole('tab', { name: 'Preços' }).click();
  await page.getByLabel('Buscar carta').fill('charizard ex 199');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByText(/151 · 199/).first().click({ timeout: 20000 });
  await page.getByText('VALOR COM ESTAS OPÇÕES').waitFor({ timeout: 20000 });
  const valor = async () => (await page.getByText('VALOR COM ESTAS OPÇÕES').locator('xpath=..').innerText()).match(/US\$\s?[\d.,]+/)?.[0];

  const nm = await valor();
  ok(nm === 'US$ 281,26', 'quase nova (NM), holo: ' + nm);
  await page.getByText('LP', { exact: true }).click();
  const lp = await valor();
  ok(lp === 'US$ 239,07', 'LP muda o valor para 85%: ' + lp);
  ok(await page.getByText(/85% do preço de uma quase nova/).isVisible(), 'explica que LP é 85% (estimativa)');
  await page.getByText('PSA 10', { exact: true }).first().click();
  const psa = await valor();
  ok(psa === 'US$ 860,66', 'PSA 10 (sobre LP) muda o valor: ' + psa);
  await page.getByText('Sem graduação', { exact: true }).click();
  await page.getByText('NM', { exact: true }).click();
  await page.getByText('Reverse Holo', { exact: true }).click();
  const rev = await valor();
  ok(rev === 'US$ 365,64', 'Reverse sem preço próprio usa o Holo × 1,3: ' + rev);
  ok(await page.getByText(/Sem preço próprio para Reverse Holo/).isVisible(), 'explica que o Reverse não tem preço próprio');
  await page.getByText('Japonês', { exact: true }).click();
  ok((await valor()) === rev && await page.getByText(/idioma não muda o valor/).first().isVisible(), 'idioma não muda o valor e o app explica');
  ok(await page.getByText(/≈ US\$\s?319,94/).isVisible(), 'Cardmarket aparece em dólar (≈ US$ 319,94, de € 296,24)');

  // Lojas
  for (const [loja, esperado] of [['TCGplayer', 'tcgplayer.com/product/517045'], ['eBay', encodeURIComponent('Charizard ex 199/165 151')], ['Cardmarket', 'idProduct=733794']]) {
    abertos.length = 0;
    await page.getByText(loja, { exact: true }).click();
    const t = Date.now();
    while (!abertos.some((u) => u.includes(esperado)) && Date.now() - t < 5000) await page.waitForTimeout(200);
    ok(abertos.some((u) => u.includes(esperado)), `${loja} abre a carta certa (${esperado})`);
    for (const p of ctx.pages()) if (p !== page) await p.close().catch(() => {});
  }

  console.log('erros no console:', errors.length ? errors : 'nenhum');
  console.log('FALHAS:', fails);
  await browser.close(); web.close(); fake.server.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('ERRO', e.message.split('\n').slice(0, 4).join('\n')); process.exit(2); });
