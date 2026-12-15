// Escanear no navegador: câmera e galeria abrem direto no toque (o navegador recebe um arquivo),
// o Claude (falso) lê a carta, a TCGdex (falsa) acha o preço; modo lote salva várias de uma vez;
// sem chave aparece o campo da chave; sem conta só mostra o preço. Usa o build do npm run e2e.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const fake = require('./supabase-falso');
const { tcgdexFalsa } = require('./tcgdex-falsa');

const DIST = path.resolve(__dirname, '..', 'dist-e2e');
const FOTO = path.resolve(__dirname, '..', 'test', 'fixtures', 'carta.jpg');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok: ' : 'FAIL: ') + m); if (!c) fails++; };

const web = http.createServer((req, res) => {
  let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
  res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'application/javascript', '.ttf': 'font/ttf', '.png': 'image/png' }[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});

/** Claude falso: "lê" a foto como o Charizard ex 199 da 151. */
let etiqueta = {}; // nota do slab que o Claude falso "lê"
async function claudeFalso(page, contador) {
  await page.route('https://api.anthropic.com/**', (route) => {
    contador.n++;
    const leitura = { is_card: true, name: 'Charizard ex', number: '199', set_total: '165', set_name: '151', rarity: 'Special Illustration Rare', type: 'fire', language: 'EN', confidence: 0.96, grade_company: 'nenhuma', grade: '', grade_label: '', ...etiqueta };
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: 'msg_teste', type: 'message', role: 'assistant', model: 'teste', stop_reason: 'end_turn', stop_sequence: null,
      content: [{ type: 'text', text: JSON.stringify(leitura) }], usage: { input_tokens: 10, output_tokens: 10 },
    }) });
  });
}

/** Toca no botão e entrega a foto ao seletor de arquivos que o navegador abriu. */
async function fotografar(page, botao) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), botao.click()]);
  await chooser.setFiles(FOTO);
}

(async () => {
  await new Promise((r) => web.listen(8089, r));
  await new Promise((r) => fake.server.listen(8090, r));
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const claude = { n: 0 };
  await tcgdexFalsa(page);
  await claudeFalso(page, claude);
  // Preços graduados falsos: o serviço real precisa da chave da pessoa
  const precos = { n: 0 };
  await page.route('https://www.pokemonpricetracker.com/**', (route) => {
    precos.n++;
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' }, body: JSON.stringify({ data: { ebay: { salesByGrade: {
      psa10: { count: 84, medianPrice: 1050 }, cgc10: { count: 30, medianPrice: 700, labels: { pristine: { count: 12, medianPrice: 1600 }, gemMint: { count: 18, medianPrice: 460 } } } } } } }) });
  });

  // Entra com conta
  await page.goto('http://localhost:8089/');
  await page.getByText('Entrar com e-mail').click();
  await page.getByLabel('E-mail').fill('eu@teste.com');
  await page.getByLabel('Senha (pelo menos 6 caracteres)').fill('segredo123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByText('VALOR DA COLEÇÃO').waitFor({ timeout: 20000 });

  // Sem chave: o campo da chave aparece no meio da tela
  await page.goto('http://localhost:8089/escanear');
  await page.getByLabel('Chave do Claude para escanear').waitFor({ timeout: 15000 });
  ok(true, 'sem chave, o escanear mostra onde colar a chave');
  await page.getByLabel('Chave do Claude para escanear').fill('sk-ant-chave-de-teste-0000000000');
  await page.getByRole('button', { name: 'Salvar chave' }).click();
  await page.getByText('Chave salva neste aparelho').waitFor({ timeout: 5000 });

  // Câmera: abre direto no toque e lê a carta
  await fotografar(page, page.getByLabel('Tirar foto da carta'));
  await page.getByText('Carta capturada!', { exact: false }).waitFor({ timeout: 30000 });
  ok(await page.getByText('Charizard ex').first().isVisible(), 'câmera: abriu no toque e o Claude leu o Charizard ex');
  await page.getByRole('button', { name: /Adicionar|Criar coleção|Somar/ }).click();
  await page.waitForTimeout(500);
  let salvo = fake.db.fichario_state[0]?.state ?? {};
  const t0 = Date.now();
  while (!salvo.owned?.['sv03.5-199'] && Date.now() - t0 < 8000) { await page.waitForTimeout(300); salvo = fake.db.fichario_state[0]?.state ?? {}; }
  ok(salvo.owned?.['sv03.5-199']?.quantity === 1, 'carta escaneada entrou no álbum (e na nuvem)');

  // Galeria
  await fotografar(page, page.getByRole('button', { name: 'Galeria' }));
  await page.getByText('Carta capturada!', { exact: false }).waitFor({ timeout: 30000 });
  ok(await page.getByRole('button', { name: 'Somar +1' }).isVisible(), 'galeria: abriu no toque e reconheceu que já tem a carta');
  await page.getByRole('button', { name: 'Não é esta' }).click();

  // Modo lote: 3 fotos na fila e salva tudo de uma vez
  await page.getByText('Modo lote').click();
  for (let i = 0; i < 3; i++) {
    await fotografar(page, page.getByLabel('Tirar foto da carta'));
    await page.getByText(`Lote · ${i + 1}`).waitFor({ timeout: 30000 });
  }
  ok(true, 'modo lote: 3 leituras entraram na fila');
  await page.getByText('Salvar 3').click();
  await page.getByText('3 cartas adicionadas ao álbum').waitFor({ timeout: 10000 });
  const t1 = Date.now();
  while ((fake.db.fichario_state[0]?.state?.owned?.['sv03.5-199']?.quantity ?? 0) < 4 && Date.now() - t1 < 8000) await page.waitForTimeout(300);
  ok(fake.db.fichario_state[0]?.state?.owned?.['sv03.5-199']?.quantity === 4, 'modo lote salvou as 3 (agora são 4 cópias)');
  ok(claude.n === 5, `cada foto chamou o Claude uma vez (${claude.n}/5)`);

  // Carta graduada: lê a nota, abre a carta com ela e mostra o preço real quando há chave de preços
  await page.goto('http://localhost:8089/escanear');
  etiqueta = { grade_company: 'cgc', grade: '10', grade_label: 'PRISTINE' };
  await fotografar(page, page.getByLabel('Tirar foto da carta'));
  await page.getByText('Carta capturada!', { exact: false }).waitFor({ timeout: 30000 });
  ok(await page.getByText('CGC Pristine 10', { exact: true }).first().isVisible(), 'graduada: o escanear mostra CGC Pristine 10');
  await page.getByRole('button', { name: 'Ver valor e salvar' }).click();
  await page.getByText(/CGC Pristine 10: ainda sem preço desta nota/).waitFor({ timeout: 15000 });
  ok(precos.n === 0, 'sem chave de preços: diz que não tem o preço e não inventa');
  await page.getByRole('button', { name: 'Ligar preços reais (chave grátis)' }).click();
  await page.getByLabel('Chave dos preços das graduadas').fill('chave-de-teste');
  await page.getByRole('button', { name: 'Ativar preços reais' }).click();
  await page.getByText('Chave de preços salva neste aparelho').waitFor({ timeout: 5000 });
  await page.goto('http://localhost:8089/carta/sv03.5-199?nota=cgc10pristine');
  await page.getByText(/preço real de 12 vendas/).waitFor({ timeout: 15000 });
  const linha = async (n) => (await page.getByLabel(`${n}: ver vendas no eBay`).innerText()).replace(/\s+/g, ' ');
  ok(/US\$ 1\.600,00 12 vendas/.test(await linha('CGC Pristine 10')), 'CGC Pristine 10 com preço real: ' + await linha('CGC Pristine 10'));
  ok(/US\$ 460,00/.test(await linha('CGC 10')), 'CGC 10 comum separado do Pristine: ' + await linha('CGC 10'));
  ok(/US\$ 1\.050,00/.test(await linha('PSA 10')), 'PSA 10 com preço real: ' + await linha('PSA 10'));
  await page.screenshot({ path: path.resolve(__dirname, '..', 'e2e-telas', 'graduada.png'), fullPage: true }).catch(() => {});
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  const t2 = Date.now();
  while (fake.db.fichario_state[0]?.state?.owned?.['sv03.5-199']?.grade !== 'cgc10pristine' && Date.now() - t2 < 8000) await page.waitForTimeout(300);
  ok(fake.db.fichario_state[0]?.state?.owned?.['sv03.5-199']?.grade === 'cgc10pristine', 'a nota ficou salva no álbum');
  // Busca escrita: o 10 da nota não é o número da carta
  await page.goto('http://localhost:8089/precos');
  await page.getByLabel('Buscar carta').fill('charizard ex 199 pristine 10');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByText(/151 · 199/).first().waitFor({ timeout: 15000 });
  ok(await page.getByText(/Graduação: CGC Pristine 10/).isVisible(), 'busca "charizard ex 199 pristine 10" acha a carta e entende a nota');
  etiqueta = {};

  // Sem conta: escaneia e só mostra o preço
  await page.goto('http://localhost:8089/perfil');
  page.once('dialog', (d) => d.accept());
  await page.getByText('Sair da conta').click();
  await page.getByText(/Entre para salvar sua coleção|Só consultar cartas/).first().waitFor({ timeout: 15000 }).catch(() => {});
  if (await page.getByText('Só consultar cartas (sem conta)').count()) await page.getByText('Só consultar cartas (sem conta)').click();
  await page.goto('http://localhost:8089/escanear');
  await fotografar(page, page.getByLabel('Tirar foto da carta'));
  await page.getByText('Carta capturada!', { exact: false }).waitFor({ timeout: 30000 });
  ok(await page.getByRole('button', { name: 'Ver preços' }).isVisible() && !(await page.getByRole('button', { name: /Adicionar|Somar/ }).count()),
    'sem conta: escaneia e oferece só "Ver preços"');
  ok(!(await page.getByText('Modo lote').count()), 'sem conta: sem modo lote');
  await page.getByRole('button', { name: 'Ver preços' }).click();
  await page.getByText('Entrar para salvar').first().waitFor({ timeout: 10000 });
  const fonte = await page.getByText('Fonte: TCGplayer e Cardmarket pela TCGdex', { exact: false }).last().waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  if (!fonte) await page.screenshot({ path: path.resolve(__dirname, '..', 'e2e-telas', 'escanear-sem-conta.png') }).catch(() => {});
  ok(fonte, 'sem conta: abre a carta com os preços');

  console.log('erros no console:', errors.length ? errors : 'nenhum');
  console.log('FALHAS:', fails);
  await browser.close(); web.close(); fake.server.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('ERRO', e.message.split('\n').slice(0, 4).join('\n')); process.exit(2); });
