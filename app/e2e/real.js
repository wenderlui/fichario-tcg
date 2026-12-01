// Teste de ponta a ponta contra o Supabase DE VERDADE do projeto (usa o build de docs/app).
// Cria duas contas de teste, põe uma carta para troca, pede a troca pela outra conta, aceita,
// confere a coleção na nuvem e no fim apaga as cartas e as coleções de teste.
// As contas ficam em Authentication › Users do Supabase: apague por lá depois.
// Precisa: "Confirm email" desligado no Supabase e internet (TCGdex e Supabase).
// Uso: npm run build:pages && node e2e/real.js
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', 'docs');
const OUT = process.env.E2E_SHOTS || path.resolve(__dirname, '..', 'e2e-telas');
fs.mkdirSync(OUT, { recursive: true });
const RUN = Date.now().toString(36).slice(-5);
const people = [
  { user: `teste_a_${RUN}`, name: `Teste A ${RUN}`, email: `teste.a.${RUN}@example.com` },
  { user: `teste_b_${RUN}`, name: `Teste B ${RUN}`, email: `teste.b.${RUN}@example.com` },
];
const PASS = 'Teste-' + RUN + '-senha!';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok: ' : 'FAIL: ') + m); if (!c) fails++; };

const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon' };
const web = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let p = path.join(ROOT, u.replace(/^\/fichario-tcg\/?/, ''));
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p)) { res.writeHead(404, { 'Content-Type': 'text/html' }); return fs.createReadStream(path.join(ROOT, '404.html')).pipe(res); }
  res.setHeader('Content-Type', types[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});
const APP = 'http://localhost:8094/fichario-tcg/app/';

async function newPerson(browser, who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(APP);
  await page.getByText('Entrar com e-mail').click();
  await page.getByText('Criar conta', { exact: true }).first().click();
  await page.getByLabel('Nome de usuário (ex.: wender)').fill(who.user);
  await page.getByLabel('Seu nome (opcional)').fill(who.name);
  await page.getByLabel('E-mail').fill(who.email);
  await page.getByLabel('Senha (pelo menos 6 caracteres)').fill(PASS);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.getByText('VALOR DA COLEÇÃO').waitFor({ timeout: 30000 });
  return page;
}

(async () => {
  await new Promise((r) => web.listen(8094, r));
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  const [A, B] = people;

  // Pessoa A: cria conta, põe o Charizard ex no álbum e para troca
  const a = await newPerson(browser, A);
  ok(true, `conta A criada (${A.user})`);
  await a.getByRole('tab', { name: 'Perfil' }).click();
  ok(await a.getByText(A.name).first().isVisible().catch(() => false), 'perfil mostra o nome da conta A');
  await a.getByRole('tab', { name: 'Preços' }).click();
  await a.getByLabel('Buscar carta').fill('charizard ex 199');
  await a.getByRole('button', { name: 'Buscar' }).click();
  await a.getByText(/151 · 199/).first().click({ timeout: 45000 });
  await a.getByText('Adicionar ao álbum').click({ timeout: 30000 });
  await a.waitForTimeout(1500); // dá tempo de salvar na nuvem
  await a.getByText(/151 · 199/).first().click();
  await a.getByRole('button', { name: 'Pôr para troca' }).click({ timeout: 30000 });
  await a.getByText(/Carta para troca/).waitFor({ timeout: 20000 });
  ok(true, 'A pôs o Charizard ex para troca');
  await a.getByLabel('Fechar').click();

  // Coleção na nuvem: recarrega numa aba nova e a carta continua lá
  const a2 = await a.context().newPage();
  await a2.goto(APP);
  await a2.getByText('VALOR DA COLEÇÃO').waitFor({ timeout: 30000 });
  await a2.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fichario:data:')).forEach((k) => localStorage.removeItem(k)));
  await a2.reload();
  await a2.getByText('VALOR DA COLEÇÃO').waitFor({ timeout: 30000 });
  await a2.getByText('151', { exact: true }).waitFor({ timeout: 20000 });
  ok(true, 'coleção voltou da nuvem depois de limpar o aparelho');
  await a2.close();

  // Pessoa B: acha a carta em "quem tem" e pede a troca
  const b = await newPerson(browser, B);
  ok(true, `conta B criada (${B.user})`);
  await b.getByRole('tab', { name: 'Trocas' }).click();
  await b.getByLabel('Quem tem esta carta').fill('charizard ex');
  await b.getByLabel('Procurar').click();
  const hit = b.getByLabel(`Charizard ex, com ${A.name}`);
  await hit.waitFor({ timeout: 20000 });
  ok(true, 'B achou o Charizard ex da A em “quem tem”');
  await b.getByLabel(`Perfil de ${A.name}`).waitFor({ timeout: 10000 });
  ok(true, 'A aparece na galera da B');
  await hit.click();
  await b.getByLabel('Mensagem do pedido').fill('Teste automático: topa?');
  await b.getByRole('button', { name: 'Enviar pedido' }).click();
  await b.getByText(/Pedido enviado para/).waitFor({ timeout: 20000 });
  ok(true, 'B enviou o pedido');

  // A aceita
  await a.getByRole('tab', { name: 'Trocas' }).click();
  await a.getByText('Pedidos · 1').click({ timeout: 20000 });
  await a.getByText(`DE ${B.name.toUpperCase()}`, { exact: true }).waitFor({ timeout: 20000 });
  ok(true, 'A recebeu o pedido da B');
  await a.screenshot({ path: `${OUT}/real-pedido.png` });
  await a.getByRole('button', { name: 'Aceitar' }).click();
  await a.getByText('Troca aceita! Combinem a entrega.').waitFor({ timeout: 20000 });
  ok(true, 'A aceitou');

  // B vê aceita e não consegue mexer mais
  await b.getByRole('tab', { name: 'Trocas' }).click();
  await b.getByText('Pedidos', { exact: true }).click();
  await b.getByText('Aceita', { exact: true }).waitFor({ timeout: 20000 });
  ok(!(await b.getByRole('button', { name: 'Cancelar pedido' }).count()), 'B vê o pedido aceito, sem botão de cancelar');

  // Limpeza: A tira a carta (apaga o pedido junto) e as duas apagam a coleção da nuvem
  await a.getByText(/^Minhas · /).click();
  await a.getByLabel('Tirar Charizard ex das trocas').click();
  await a.waitForTimeout(1500);
  for (const p of [a, b]) {
    await p.getByRole('tab', { name: 'Perfil' }).click();
    await p.getByText('Apagar meus dados na nuvem').click();
    await p.getByText('Entre para salvar sua coleção').waitFor({ timeout: 20000 });
  }
  ok(true, 'limpeza: carta, pedido e coleções de teste apagados');

  const errors = [...a.errors, ...b.errors];
  console.log('erros no console:', errors.length ? errors : 'nenhum');
  console.log(`contas de teste para apagar em Authentication › Users: ${A.email}, ${B.email}`);
  console.log('FALHAS:', fails);
  await browser.close(); web.close();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => {
  console.log('ERRO', e.message.split('\n').slice(0, 4).join('\n'));
  console.log(`contas de teste para apagar em Authentication › Users: ${people.map((p) => p.email).join(', ')}`);
  process.exit(2);
});
