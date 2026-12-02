// Modo escuro e plano B: escolher Escuro no Perfil muda as cores e fica salvo; com a TCGdex fora
// do ar, a busca mostra os preços salvos no aparelho (com aviso) em vez de dar erro.
// Usa o build do npm run e2e (Supabase falso configurado). Fotos em e2e/fotos/.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DIST = path.resolve(__dirname, '..', 'dist-e2e');
const FOTOS = path.join(__dirname, 'fotos');
const { tcgdexFalsa } = require('./tcgdex-falsa');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok: ' : 'FAIL: ') + m); if (!c) fails++; };

const web = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'application/javascript', '.ttf': 'font/ttf', '.png': 'image/png' }[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});

const fundo = (page) => page.evaluate(() => {
  // Cor de fundo da tela visível (a primeira área de rolagem)
  const el = [...document.querySelectorAll('div')].find((d) => getComputedStyle(d).overflowY === 'auto' && d.offsetHeight > 400);
  return el ? getComputedStyle(el).backgroundColor : getComputedStyle(document.body).backgroundColor;
});

(async () => {
  fs.mkdirSync(FOTOS, { recursive: true });
  await new Promise((r) => web.listen(8089, r));
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await tcgdexFalsa(page);

  await page.goto('http://localhost:8089/');
  await page.getByText('Só consultar cartas (sem conta)').click();
  await page.getByLabel('Buscar carta').waitFor({ timeout: 20000 });

  // Busca com a TCGdex no ar: a resposta fica salva no aparelho
  await page.getByLabel('Buscar carta').fill('charizard ex 199');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByText(/151 · 199/).first().waitFor({ timeout: 45000 });
  const claro = await fundo(page);

  // Perfil › Aparência › Escuro
  await page.goto('http://localhost:8089/perfil');
  await page.getByRole('radio', { name: 'Escuro' }).click();
  await page.waitForTimeout(300);
  const escuro = await fundo(page);
  ok(claro !== escuro && /rgb\((1[0-9]|[0-9]),/.test(escuro), `fundo muda para escuro (${claro} → ${escuro})`);
  await page.screenshot({ path: path.join(FOTOS, 'perfil-escuro.png') });
  ok(await page.evaluate(() => localStorage.getItem('fichario:tema')) === 'escuro', 'escolha salva no aparelho');

  // Recarrega: continua escuro (mesmo com o celular no modo claro)
  await page.goto('http://localhost:8089/precos');
  await page.getByLabel('Buscar carta').waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  ok(await fundo(page) === escuro, 'depois de recarregar continua escuro');

  // TCGdex fora do ar: a busca usa o que ficou salvo
  await page.unroute('https://api.tcgdex.net/**');
  await page.route('https://api.tcgdex.net/**', (r) => r.fulfill({ status: 503, body: 'fora' }));
  await page.getByLabel('Buscar carta').fill('charizard ex 199');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByText(/Sem conexão com a TCGdex agora: mostrando os preços salvos/).waitFor({ timeout: 30000 });
  ok(await page.getByText(/151 · 199/).first().isVisible(), 'TCGdex fora: mostra a carta salva com aviso');
  await page.screenshot({ path: path.join(FOTOS, 'precos-escuro-offline.png') });

  // Automático segue o celular
  await page.goto('http://localhost:8089/perfil');
  await page.getByRole('radio', { name: 'Automático' }).click();
  await page.waitForTimeout(300);
  ok(await fundo(page) === claro, 'Automático com o celular no claro volta ao claro');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  ok(await fundo(page) === escuro, 'Automático com o celular no escuro fica escuro');

  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'sem rolagem lateral');
  console.log('erros no console:', errors.length ? errors.join(' | ') : 'nenhum');
  ok(!errors.length, 'sem erros no console');
  await browser.close();
  web.close();
  console.log('FALHAS:', fails);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
