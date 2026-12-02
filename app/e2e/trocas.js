// Teste das telas de troca no app web, contra um Supabase falso em memória (sem internet).
// Uso: npm run e2e  (gera o build web ligado ao Supabase falso e roda este teste no Chromium).
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const fake = require('./supabase-falso');

const DIST = path.resolve(__dirname, '..', 'dist-e2e');
const OUT = process.env.E2E_SHOTS || path.resolve(__dirname, '..', 'e2e-telas');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok: ' : 'FAIL: ') + m); if (!c) fails++; };

const web = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  const ext = path.extname(p);
  res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png' }[ext] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise((r) => web.listen(8089, r));
  await new Promise((r) => fake.server.listen(8090, r));
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  const ctx = await browser.newContext({ viewport: { width: Number(process.env.E2E_WIDTH) || 400, height: 860 }, ignoreHTTPSErrors: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8089' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  const popups = [];
  ctx.on('page', (p) => popups.push(p));

  // Sem conta: vai para a tela de entrar
  await page.goto('http://localhost:8089/');
  // Antes de entrar, o Charizard ex está na lista de desejos deste aparelho (vai para a conta no 1º login)
  await page.evaluate(() => localStorage.setItem('fichario:data:convidado', JSON.stringify({ version: 1, wishlist: ['sv03.5-199'],
    knownCards: { 'sv03.5-199': { id: 'sv03.5-199', setId: 'sv03.5', number: '199', name: 'Charizard ex', type: 'fire', rarity: 'SIR', verified: true } } })));
  await page.reload();
  await page.getByText('Entrar com e-mail').waitFor({ timeout: 20000 });
  await page.getByText('Entrar com e-mail').click();
  await page.getByLabel('E-mail').fill('eu@teste.com');
  await page.getByLabel('Senha (pelo menos 6 caracteres)').fill('segredo123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByText('VALOR DA COLEÇÃO').waitFor({ timeout: 20000 });
  ok(true, 'entrou com e-mail no Supabase falso');
  await page.getByLabel('1 pedido(s) de troca esperando você').waitFor({ timeout: 10000 });
  ok(true, 'aba Trocas mostra o número de pedidos esperando (sem depender do site)');

  // Aba Trocas › Galera
  await page.getByRole('tab', { name: 'Trocas' }).click();
  await page.getByText('A galera', { exact: true }).waitFor({ timeout: 15000 });
  ok(await page.getByLabel('Perfil de Ana').isVisible() && await page.getByLabel('Perfil de Bia').isVisible(), 'galera lista Ana e Bia');
  ok(!(await page.getByLabel('Perfil de Eu Mesmo').count()), 'eu não apareço na galera');
  ok(await page.getByText('Pedidos · 1').isVisible(), 'segmento mostra 1 pedido esperando');
  ok(await page.getByText('4 cartas', { exact: true }).isVisible(), 'conta as cartas da Ana somando quantidades (1 + 3)');
  ok(await page.getByText('Da sua lista de desejos', { exact: true }).isVisible() && (await page.getByLabel('Charizard ex, com Ana').count()) > 0,
    'mostra o Charizard ex da Ana em “Da sua lista de desejos”');
  const baixou = fake.log.filter((l) => l.startsWith('GET /rest/v1/trade_cards') && l.includes('card_id=in.'));
  ok(baixou.length > 0 && !fake.log.some((l) => l.includes('trade_cards') && l.includes('limit=2000')), 'baixa só as cartas da lista de desejos, não as 2000');
  ok(await page.getByText('Bot do WhatsApp').first().isVisible(), 'banner do bot (plus) na aba');
  await page.screenshot({ path: `${OUT}/t1-galera.png` });

  // Quem tem
  await page.getByLabel('Quem tem esta carta').fill('chari');
  await page.getByLabel('Procurar').click();
  await page.getByText(/2 resultado\(s\) para “chari”/).waitFor({ timeout: 10000 });
  ok(await page.getByLabel('Charizard ex, com Ana').first().isVisible(), '“quem tem” acha o Charizard ex da Ana');
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || window.scrollX > 0)), 'busca “quem tem” sem rolagem lateral');
  await page.screenshot({ path: `${OUT}/t2-quemtem.png` });

  // Pedir troca oferecendo minha Charmander
  await page.getByLabel('Charizard ex, com Ana').first().click();
  await page.getByText('PEDIR TROCA').waitFor({ timeout: 10000 });
  await page.getByLabel('Oferecer Charmander').click();
  ok(await page.getByText(/Você oferece ~US\$ 240,20 a menos/).isVisible(), 'mostra a diferença de valor');
  await page.getByLabel('Mensagem do pedido').fill('Topa por uma Charmander + carinho?');
  await page.screenshot({ path: `${OUT}/t3-pedir.png` });
  await page.getByRole('button', { name: 'Enviar pedido' }).click();
  await page.getByText(/Pedido enviado para Ana/).waitFor({ timeout: 10000 });
  const sent = fake.db.trade_requests.find((r) => r.wanted_card_id === 1);
  ok(sent && sent.offered_card_id === 4 && sent.to_user === fake.ANA && sent.message.startsWith('Topa'), 'pedido gravado no banco: ' + JSON.stringify(sent && { to: sent.to_user.slice(0, 4), offered: sent.offered_card_id }));

  // Pedidos: aceitar o da Bia
  await page.getByText(/Pedidos · 1/).click();
  await page.getByText('Recebidos', { exact: true }).waitFor();
  ok(await page.getByText('DE BIA', { exact: true }).isVisible() && await page.getByText('PARA ANA', { exact: true }).isVisible(), 'pedidos recebido (Bia) e enviado (Ana)');
  ok(await page.getByText(/Você ganha ~US\$ 399,70/).isVisible(), 'balanço do pedido recebido');
  await page.screenshot({ path: `${OUT}/t4-pedidos.png` });
  await page.getByRole('button', { name: 'Aceitar' }).click();
  await page.getByText('Troca aceita! Combinem a entrega.').waitFor({ timeout: 10000 });
  ok(fake.db.trade_requests.find((r) => r.id === 1).status === 'aceita', 'status mudou para aceita no banco');
  ok(await page.getByText('Bia não cadastrou WhatsApp. Combinem pelo grupo.').isVisible(), 'sem WhatsApp da Bia: avisa para combinar no grupo');
  await page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await page.getByText('Pedido cancelado').first().waitFor({ timeout: 10000 });
  ok(sent.status === 'cancelada', 'cancelou o pedido enviado');

  // Minhas: WhatsApp
  await page.getByText(/^Minhas · /).click();
  await page.getByText('Seu WhatsApp', { exact: true }).waitFor();
  ok(await page.getByText('Charmander').first().isVisible(), 'minha Charmander está nas minhas trocas');
  await page.getByLabel('Seu WhatsApp').fill('(11) 98888-7777');
  await page.getByRole('button', { name: 'Salvar número' }).click();
  await page.getByText('WhatsApp salvo').waitFor({ timeout: 10000 });
  ok(fake.db.profiles[0].whatsapp === '5511988887777', 'WhatsApp salvo com DDI: ' + fake.db.profiles[0].whatsapp);
  await page.screenshot({ path: `${OUT}/t5-minhas.png` });

  // Perfil da Ana
  await page.getByText('Galera', { exact: true }).click();
  await page.getByLabel('Perfil de Ana').click();
  await page.getByText('@ana · 2 cartas', { exact: false }).waitFor({ timeout: 10000 });
  ok(await page.getByText('Pikachu').isVisible(), 'perfil da Ana mostra as cartas dela');
  await page.screenshot({ path: `${OUT}/t6-ana.png` });
  await page.getByLabel('Voltar').click();

  // Bot (plus)
  await page.getByLabel('Bot do WhatsApp').click();
  await page.getByText('COMANDOS NO GRUPO', { exact: false }).waitFor({ timeout: 10000 });
  ok(await page.getByText('!troca eu').isVisible(), 'bot mostra o meu comando !troca eu');
  await page.getByLabel('Copiar !quemtem pikachu').click();
  await page.getByText('Comando copiado. Cole no grupo').waitFor({ timeout: 5000 });
  ok((await page.evaluate(() => navigator.clipboard.readText())) === '!quemtem pikachu', 'comando copiado');
  await page.screenshot({ path: `${OUT}/t7-bot.png` });
  await page.getByLabel('Fechar').click();

  // Desejos virou tela própria
  await page.getByText('Minha lista de desejos e repetidas').click();
  await page.getByText('Desejos e repetidas', { exact: true }).waitFor();
  ok(true, 'tela de desejos e repetidas abre pela aba Trocas');
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'sem rolagem lateral');

  console.log('erros no console:', errors.length ? errors : 'nenhum');
  console.log('FALHAS:', fails);
  await browser.close(); web.close(); fake.server.close();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.log('ERRO', e.message.split('\n').slice(0, 6).join('\n')); console.log(fake.log.slice(-15).join('\n')); process.exit(2); });
