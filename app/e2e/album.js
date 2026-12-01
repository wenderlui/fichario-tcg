// Teste do álbum, preços, personalização e scan no app web, com a TCGdex de verdade (precisa de internet).
// Uso: npm run e2e:album
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DIST = path.resolve(__dirname, '..', 'dist');
const OUT = process.env.E2E_SHOTS || path.resolve(__dirname, '..', 'e2e-telas');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok: ' : 'FAIL: ') + m); if (!c) fails++; };

// Servidor estático com volta para index.html (app de página única).
const server = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  const ext = path.extname(p);
  res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.png': 'image/png' }[ext] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(8089, r));
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  const ctx = await browser.newContext({ viewport: { width: Number(process.env.E2E_WIDTH) || 400, height: 860 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());

  await page.goto('http://localhost:8089/');
  await page.getByText('Olá, Treinador(a)').waitFor({ timeout: 20000 });
  ok(await page.getByText('VALOR DA COLEÇÃO').isVisible(), 'tela de início com o visor de valor');
  ok(await page.getByText('Só neste aparelho').isVisible(), 'sem Supabase configurado: modo sem conta');
  await page.screenshot({ path: `${OUT}/w1-inicio.png` });

  // Preços: busca real na TCGdex
  await page.getByRole('tab', { name: 'Preços' }).click();
  await page.getByLabel('Buscar carta').fill('charizard ex 199');
  await page.getByRole('button', { name: 'Buscar' }).click();
  const first = page.getByText(/151 · 199/).first();
  await first.waitFor({ timeout: 45000 });
  ok(true, 'busca trouxe o Charizard ex 199 da 151');
  await page.screenshot({ path: `${OUT}/w2-precos.png` });
  await first.click();
  await page.getByText('Adicionar ao álbum').waitFor({ timeout: 20000 });
  ok(await page.getByText('Fonte: TCGplayer e Cardmarket pela TCGdex', { exact: false }).isVisible(), 'carta mostra preço com fonte');
  await page.getByText('LP', { exact: true }).click();
  await page.screenshot({ path: `${OUT}/w3-carta.png` });
  await page.getByText('Adicionar ao álbum').click();
  await page.waitForTimeout(800);

  await page.getByRole('tab', { name: 'Álbum' }).click();
  await page.getByText('Minhas coleções').waitFor();
  ok(await page.getByText('151', { exact: true }).isVisible(), 'coleção 151 criada no fichário');
  const lcd = await page.getByText(/US\$ [1-9]/).first().textContent();
  ok(!/US\$ 0,00/.test(lcd), 'valor da coleção atualizado: ' + lcd);

  // Fichário da 151 com as cartas da TCGdex
  await page.getByText('151', { exact: true }).click();
  await page.getByText('PÁGINA 1', { exact: true }).waitFor({ timeout: 45000 });
  ok(await page.getByText('1/207 capturadas').isVisible(), 'fichário: 1 de 207 capturadas');
  await page.screenshot({ path: `${OUT}/w4-fichario.png` });
  await page.getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Remover Charizard ex').waitFor();
  ok(true, 'modo editar mostra o − na carta que tem');
  await page.getByLabel('Remover Charizard ex').click();
  await page.getByText('Desfazer').waitFor();
  ok(await page.getByText('0/207 capturadas').isVisible(), 'remover pelo modo editar');
  await page.getByText('Desfazer').click();
  await page.getByText('1/207 capturadas').waitFor();
  ok(true, 'Desfazer devolve a carta');
  await page.getByLabel('Início').click().catch(() => page.goBack());

  // Personalizar (sem chave do Claude: leitura local)
  await page.goto('http://localhost:8089/personalizar');
  await page.getByLabel('Pedido de personalização').fill('Deixe o app com a cor do tipo Água e comece pela minha lista de desejos');
  await page.getByLabel('Enviar').click();
  await page.getByText('O QUE VAI MUDAR', { exact: true }).waitFor({ timeout: 10000 });
  ok(await page.getByText('Cor do app: Água').isVisible(), 'plano mostra a mudança de cor');
  await page.screenshot({ path: `${OUT}/w5-personalizar.png` });
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await page.goto('http://localhost:8089/');
  await page.getByText('Lista de desejos', { exact: true }).first().waitFor();
  const headerColor = await page.evaluate(() => {
    const el = [...document.querySelectorAll('div')].find((d) => getComputedStyle(d).backgroundColor === 'rgb(44, 114, 214)');
    return !!el;
  });
  ok(headerColor, 'topo ficou azul (tema Água)');
  await page.screenshot({ path: `${OUT}/w6-azul.png` });

  // Perfil: preços do Brasil
  await page.getByRole('tab', { name: 'Perfil' }).click();
  await page.getByLabel('Mostrar preços do Brasil').click();
  await page.waitForTimeout(500);
  await page.goto('http://localhost:8089/');
  await page.getByText('Olá, Treinador(a)').waitFor({ timeout: 20000 });
  ok(await page.getByText(/≈ R\$/).first().isVisible(), 'valor em reais aparece');

  // Recarregar: tudo continua
  await page.reload();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}/w6b-reload.png` });
  await page.getByText('Olá, Treinador(a)').waitFor({ timeout: 20000 });
  const kept = await page.evaluate(() => {
    const raw = localStorage.getItem('fichario:data:convidado');
    const d = raw && JSON.parse(raw);
    return d && { owned: Object.keys(d.owned), theme: d.layout.theme, br: d.settings.showBRL, cond: d.owned['sv03.5-199']?.condition };
  });
  ok(kept && kept.owned.includes('sv03.5-199') && kept.theme === 'water' && kept.br && kept.cond === 'LP', 'dados mantidos ao recarregar: ' + JSON.stringify(kept));

  // Escanear sem chave: aviso claro
  await page.goto('http://localhost:8089/escanear');
  await page.getByLabel('Tirar foto da carta').click();
  await page.getByText('salve a sua chave do Claude', { exact: false }).waitFor({ timeout: 5000 });
  ok(true, 'scan sem chave explica o que fazer');
  await page.screenshot({ path: `${OUT}/w7-scan.png` });

  // Celular estreito: sem rolagem para os lados
  await page.goto('http://localhost:8089/');
  await page.getByText('Minhas coleções').waitFor();
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'sem rolagem lateral');

  console.log('erros no console:', errors.length ? errors : 'nenhum');
  console.log('FALHAS:', fails);
  await browser.close(); server.close();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.log('ERRO', e.message); process.exit(2); });
