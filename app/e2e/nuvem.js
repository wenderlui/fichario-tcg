// A nuvem fora do ar não pode apagar a coleção: o app espera ler a versão da nuvem, tenta de novo
// sozinho e junta as mudanças feitas no aparelho com o que já estava salvo.
// Uso: npm run e2e (roda depois do teste das trocas, com o mesmo build e o Supabase falso).
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const fake = require('./supabase-falso');

const DIST = path.resolve(__dirname, '..', 'dist-e2e');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok: ' : 'FAIL: ') + m); if (!c) fails++; };

const web = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'application/javascript', '.ttf': 'font/ttf', '.png': 'image/png' }[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});

const CARD = { id: 'sv03.5-199', setId: 'sv03.5', number: '199', name: 'Charizard ex', type: 'fire', rarity: 'SIR', verified: true, prices: { usd: { normal: 239.07 } } };

(async () => {
  await new Promise((r) => web.listen(8089, r));
  await new Promise((r) => fake.server.listen(8090, r));
  // Na nuvem já existe uma coleção com o Charizard ex (salva de outro aparelho)
  fake.db.fichario_state = [{ user_id: fake.ME, state: { version: 1, owned: { [CARD.id]: { quantity: 1, condition: 'NM', variant: 'holo', grade: 'none', lang: 'PT' } }, knownCards: { [CARD.id]: CARD } } }];
  fake.falhas.fichario_state_get = 1; // a primeira leitura falha

  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  const page = await (await browser.newContext({ viewport: { width: 400, height: 860 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('http://localhost:8089/');
  await page.getByText('Entrar com e-mail').click();
  await page.getByLabel('E-mail').fill('eu@teste.com');
  await page.getByLabel('Senha (pelo menos 6 caracteres)').fill('segredo123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByText('VALOR DA COLEÇÃO').waitFor({ timeout: 20000 });

  // Enquanto a nuvem não respondeu, a pessoa muda a cor do app
  await page.goto('http://localhost:8089/personalizar');
  await page.getByLabel('Pedido de personalização').fill('Deixe o app com a cor do tipo Água');
  await page.getByLabel('Enviar').click();
  await page.getByRole('button', { name: 'Aplicar' }).click();
  const gravouAntes = fake.db.fichario_state[0].state.layout?.theme === 'water' && !fake.db.fichario_state[0].state.owned?.[CARD.id];
  ok(!gravouAntes, 'não gravou por cima da nuvem antes de conseguir ler');

  // O app tenta ler de novo sozinho (3 s), junta e grava
  const fim = Date.now() + 20000;
  let salvo;
  while (Date.now() < fim) {
    salvo = fake.db.fichario_state[0]?.state;
    if (salvo?.layout?.theme === 'water') break;
    await page.waitForTimeout(500);
  }
  ok(salvo?.layout?.theme === 'water', 'a mudança feita no aparelho chegou na nuvem');
  ok(!!salvo?.owned?.[CARD.id], 'o Charizard ex que já estava na nuvem continua lá');
  await page.goto('http://localhost:8089/');
  await page.getByText('Charizard ex').first().waitFor({ timeout: 15000 }).then(() => ok(true, 'a carta da nuvem aparece no app')).catch(() => ok(false, 'a carta da nuvem aparece no app'));

  // Muda e recarrega na hora (antes de dar tempo de salvar na nuvem): a mudança não pode sumir
  await page.goto('http://localhost:8089/personalizar');
  await page.getByLabel('Pedido de personalização').fill('Fichário 4×4');
  await page.getByLabel('Enviar').click();
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await page.reload();
  await page.getByText('Pedido de personalização').first().waitFor({ timeout: 20000 }).catch(() => {});
  const fim2 = Date.now() + 20000;
  while (Date.now() < fim2 && fake.db.fichario_state[0]?.state?.layout?.grid !== 4) await page.waitForTimeout(500);
  ok(fake.db.fichario_state[0]?.state?.layout?.grid === 4, 'mudança feita logo antes de recarregar chega na nuvem');
  ok(!!fake.db.fichario_state[0]?.state?.owned?.[CARD.id], 'e o Charizard ex continua salvo');

  console.log('erros no console:', errors.length ? errors : 'nenhum');
  console.log('FALHAS:', fails);
  await browser.close(); web.close(); fake.server.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('ERRO', e.message.split('\n').slice(0, 4).join('\n')); process.exit(2); });
