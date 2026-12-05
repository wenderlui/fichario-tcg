// Configura as coisas da casa uma vez, no PC onde o bot roda:
//   npm run casa -- hue     (lâmpadas Philips Hue: apertar o botão da ponte)
//   npm run casa -- tv      (TV Samsung: aceitar o aviso na TV)
//   npm run casa -- govee   (luzes Govee: Controle LAN no app, ou a chave grátis)
//   npm run casa -- blink   (câmeras Blink: e-mail, senha e código)
//   npm run casa            (mostra o que já está configurado)
require('dotenv').config();
const readline = require('readline/promises');
const config = require('./config');
const hue = require('./hue');
const tv = require('./tv');
const blink = require('./blink');
const govee = require('./govee');
const { criarAcesso } = require('./acesso');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const perguntar = (q) => rl.question(q);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function configurarHue() {
  console.log('\n💡 Philips Hue');
  let ips = await hue.descobrir();
  let ip = ips[0];
  if (ips.length > 1) console.log('Achei estas pontes:', ips.join(', '));
  const digitado = (await perguntar(`IP da ponte Hue${ip ? ` [Enter = ${ip}]` : ' (veja no app Hue › Configurações › Pontes Hue › ⓘ)'}: `)).trim();
  ip = digitado || ip;
  if (!ip) throw new Error('sem o IP da ponte não dá para continuar');
  await perguntar('Agora APERTE O BOTÃO REDONDO em cima da ponte Hue e depois aperte Enter aqui...');
  for (let i = 0; i < 15; i++) {
    const usuario = await hue.parear(ip);
    if (usuario) {
      config.salvar({ hue: { ip, usuario } });
      console.log('✅ Pronto! Luzes ligadas ao bot.\n');
      console.log(await hue.listar());
      return;
    }
    process.stdout.write('.');
    await esperar(2000);
  }
  throw new Error('o botão da ponte não foi apertado a tempo. Rode de novo.');
}

async function configurarTv() {
  console.log('\n📺 TV Samsung (deixe a TV LIGADA e no mesmo Wi-Fi do PC)');
  const atual = config.ler().tv?.ip;
  const ip = (await perguntar(`IP da TV${atual ? ` [Enter = ${atual}]` : ' (na TV: Configurações › Geral › Rede › Status da rede › Configurações de IP)'}: `)).trim() || atual;
  if (!ip) throw new Error('sem o IP da TV não dá para continuar');
  console.log('Vai aparecer um aviso na TV: escolha PERMITIR com o controle (você tem 45 segundos)...');
  const { nome, mac } = await tv.parear(ip);
  console.log(`✅ Pronto! ${nome} ligada ao bot.`);
  if (!mac) {
    const m = (await perguntar('Não achei o endereço MAC da TV (precisa para LIGAR pelo bot). Digite se souber (ex. 64:1C:AE:12:34:56) ou Enter para pular: ')).trim();
    if (m) config.salvar({ tv: { ...config.ler().tv, mac: m } });
  } else {
    console.log(`MAC da TV: ${mac}. Se a TV estiver no cabo de rede (não no Wi-Fi), rode de novo com o MAC do cabo: npm run casa -- tv-mac 00:11:22:33:44:55`);
  }
  console.log('Para ligar a TV pelo bot, na TV ative: Configurações › Geral › Rede › Configurações avançadas › Ligar com dispositivo móvel.');
}

async function configurarGovee() {
  console.log('\n🌈 Govee');
  console.log('Procurando luzes com "Controle LAN" ligado (app Govee › a luz › ⚙️ › LAN Control)...');
  console.log('Se o Windows perguntar sobre o Firewall, clique em Permitir.');
  const naRede = await govee.procurarNaRede();
  const luzes = [];
  for (const l of naRede) {
    const nome = (await perguntar(`Achei uma luz ${l.sku || ''} em ${l.ip}. Que nome dar a ela? (ex.: tv) [Enter = pular]: `)).trim();
    if (nome) luzes.push({ ...l, nome });
  }
  let chave = config.ler().govee?.chave || '';
  if (!luzes.length) {
    console.log('Não achei nenhuma pela rede. Dá para usar a chave grátis da Govee: app Govee › Perfil › ⚙️ › Apply for API Key (chega por e-mail).');
    chave = (await perguntar('Chave da Govee [Enter = pular]: ')).trim() || chave;
    if (chave) {
      for (const l of await govee.listarNaNuvem(chave)) {
        const nome = (await perguntar(`Luz "${l.nome}" (${l.sku}). Que nome usar no bot? [Enter = ${l.nome}, "-" = pular]: `)).trim();
        if (nome !== '-') luzes.push({ ...l, nome: nome || l.nome });
      }
    }
  }
  if (!luzes.length) throw new Error('nenhuma luz Govee configurada');
  config.salvar({ govee: { chave, luzes } });
  console.log(`✅ Pronto! ${luzes.map((l) => l.nome).join(', ')} ligada(s) ao bot. Teste no WhatsApp: !luz ${luzes[0].nome} azul`);
}

async function configurarBlink() {
  console.log('\n📷 Câmeras Blink (a mesma conta do app Blink)');
  const email = (await perguntar('E-mail da conta Blink: ')).trim();
  const senha = (await perguntar('Senha da Blink (fica só aqui, não é salva): ')).trim();
  const r = await blink.entrar(email, senha);
  if (r.precisa2fa) {
    const codigo = await perguntar('A Blink mandou um código por SMS ou e-mail. Digite aqui: ');
    await r.continuar(codigo);
  }
  console.log('✅ Pronto! Câmeras ligadas ao bot.\n');
  console.log(await blink.mandar(''));
}

async function mostrar() {
  const c = config.ler();
  const acesso = criarAcesso();
  console.log('\n🏠 Casa do bot');
  console.log(`• Números liberados (CASA_NUMEROS no .env): ${acesso.configurado ? '✅' : '❌ nenhum — ninguém consegue usar'}`);
  console.log(`• Luzes Hue: ${c.hue?.usuario ? `✅ ponte ${c.hue.ip}` : '⚪ npm run casa -- hue'}`);
  console.log(`• Luzes Govee: ${c.govee?.luzes?.length ? `✅ ${c.govee.luzes.map((l) => l.nome).join(', ')}` : '⚪ npm run casa -- govee'}`);
  console.log(`• TV Samsung: ${c.tv?.ip ? `✅ ${c.tv.nome || ''} ${c.tv.ip}${c.tv.mac ? '' : ' (sem MAC: não liga pelo bot)'}` : '⚪ npm run casa -- tv'}`);
  console.log(`• PC: ${process.platform === 'win32' ? '✅ (nada para configurar)' : '⚪ só no Windows'}`);
  console.log(`• Câmeras Blink: ${c.blink?.refresh ? '✅' : '⚪ npm run casa -- blink'}`);
  console.log(`\nAs chaves ficam em ${config.ARQUIVO} (não mande esse arquivo para ninguém).`);
}

(async () => {
  const [qual, extra] = process.argv.slice(2);
  try {
    if (qual === 'hue') await configurarHue();
    else if (qual === 'tv') await configurarTv();
    else if (qual === 'tv-mac' && extra) { config.salvar({ tv: { ...config.ler().tv, mac: extra } }); console.log('✅ MAC da TV salvo.'); }
    else if (qual === 'blink') await configurarBlink();
    else if (qual === 'govee') await configurarGovee();
    else await mostrar();
  } catch (err) {
    console.error(`\n❌ Não deu: ${err.message}`);
    process.exitCode = 1;
  } finally {
    rl.close();
  }
})();
