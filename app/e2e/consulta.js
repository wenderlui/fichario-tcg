// Sem conta só dá para consultar cartas: buscar e ver preço sim; salvar álbum, desejos,
// personalizar e escanear pedem para entrar. Usa o build do npm run e2e (Supabase falso configurado).
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DIST = path.resolve(__dirname, '..', 'dist-e2e');
const FIX = path.resolve(__dirname, '..', 'test', 'fixtures');
const fixture = (nome) => fs.readFileSync(path.join(FIX, nome), 'utf8');

/** TCGdex falsa com respostas salvas (as mesmas dos testes de regras): o teste não depende da internet. */
async function tcgdexFalsa(page) {
  await page.route('https://api.tcgdex.net/**', (route) => {
    const u = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body });
    if (u.pathname.endsWith('/cards') && u.searchParams.get('name')?.toLowerCase().startsWith('charizard')) return json(fixture('search-charizard-ex.json'));
    if (u.pathname.endsWith('/cards/sv03.5-199')) return json(fixture('card-sv03.5-199.json'));
    if (u.pathname.endsWith('/sets/sv03.5')) return json(fixture('set-sv03.5.json'));
    if (u.pathname.endsWith('/sets')) return json(fixture('sets.json'));
    if (u.pathname.endsWith('/cards')) return json('[]');
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('https://assets.tcgdex.net/**', (route) => route.fulfill({ status: 404, body: '' }));
}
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
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await tcgdexFalsa(page);
  const guardado = () => page.evaluate(() => JSON.parse(localStorage.getItem('fichario:data:convidado') || '{}'));

  await page.goto('http://localhost:8089/');
  await page.getByText('Só consultar cartas (sem conta)').click();
  await page.getByLabel('Buscar carta').waitFor({ timeout: 20000 });
  ok(page.url().endsWith('/precos'), 'sem conta, abre direto na consulta de preços');

  // Consultar uma carta funciona (com a TCGdex falsa)
  await page.getByLabel('Buscar carta').fill('charizard ex 199');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByText(/151 · 199/).first().click({ timeout: 45000 });
  await page.getByText('Entrar para salvar').waitFor({ timeout: 20000 });
  await page.screenshot({ path: path.resolve(__dirname, '..', 'e2e-telas', 'consulta-carta.png') }).catch(() => {});
  const precos = await page.getByText(/US\$\s?\d/).evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => e.textContent));
  ok(precos.length > 0, 'a carta mostra o preço sem conta: ' + precos.slice(0, 2).join(' | '));
  ok(!(await page.getByText('Adicionar ao álbum').count()) && !(await page.getByText(/Quero esta/).count()), 'sem botões de salvar no álbum ou nos desejos');
  ok(!(await page.getByText('ESTADO', { exact: true }).count()), 'sem os controles de estado e quantidade');
  ok(await page.getByText('Fonte: TCGplayer e Cardmarket pela TCGdex', { exact: false }).isVisible(), 'mostra a tabela de preços e a fonte');
  await page.getByLabel('Fechar').click();

  // Telas que salvam pedem para entrar
  for (const [rota, titulo] of [['/', 'Monte o seu álbum'], ['/personalizar', 'Personalizar o app'], ['/escanear', 'Escanear cartas'], ['/desejos', 'Desejos e repetidas'], ['/versoes', 'Versões anteriores']]) {
    await page.goto('http://localhost:8089' + rota);
    const viu = await page.getByText('Precisa de uma conta').last().waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false);
    ok(viu && (await page.getByText(titulo, { exact: true }).count()) > 0, `${rota} pede conta (${titulo})`);
  }
  await page.goto('http://localhost:8089/trocas');
  ok(await page.getByText('Entrar para trocar').waitFor({ timeout: 15000 }).then(() => true).catch(() => false), 'trocas pede conta');

  // Perfil: sem personalização, IA e dados; preços em reais (ajuste de consulta) funciona
  await page.goto('http://localhost:8089/perfil');
  await page.getByText('Entrar ou criar conta').waitFor({ timeout: 15000 });
  ok(!(await page.getByText('Personalizar com IA').count()) && !(await page.getByText('Exportar planilha (CSV)').count()), 'perfil sem conta não mostra personalização nem dados');
  await page.getByLabel('Mostrar preços do Brasil').click();
  await page.waitForTimeout(500);
  const d = await guardado();
  ok(d.settings?.showBRL === true, 'preços em reais (ajuste de consulta) funciona sem conta');
  ok(Object.keys(d.owned || {}).length === 0 && (d.wishlist || []).length === 0 && (d.layout?.theme ?? 'fire') === 'fire', 'nada do álbum foi salvo');

  console.log('erros no console:', errors.length ? errors : 'nenhum');
  console.log('FALHAS:', fails);
  await browser.close(); web.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('ERRO', e.message.split('\n').slice(0, 4).join('\n')); process.exit(2); });
