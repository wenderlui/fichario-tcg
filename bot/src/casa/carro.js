// Carro Hyundai com Bluelink dos EUA (ex.: Santa Fe 2022). Usa a biblioteca não oficial "bluelinky",
// o mesmo caminho do app Bluelink. Precisa no .env: BLUELINK_USUARIO, BLUELINK_SENHA e BLUELINK_PIN
// (o PIN de 4 dígitos do app). Ligar e destravar pedem confirmação: "!carro sim" em até 1 minuto.
const { semAcento, CasaErro } = require('./util');

const CONFIRMAR_MS = 60000;
const pendentes = new Map(); // pessoa -> { acao, arg, ate }

const env = () => ({
  username: (process.env.BLUELINK_USUARIO || '').trim(),
  password: process.env.BLUELINK_SENHA || '',
  pin: (process.env.BLUELINK_PIN || '').trim(),
  vin: (process.env.BLUELINK_VIN || '').trim(),
});
const configurado = () => { const e = env(); return Boolean(e.username && e.password && e.pin); };

let carroCache = null;

/** Faz login (uma vez) e devolve o carro. `criar` existe para os testes trocarem a biblioteca. */
let criar = (cfg) => new (require('bluelinky').BlueLinky)(cfg);
function obterCarro() {
  if (!configurado()) throw new CasaErro('🚗 O carro ainda não está ligado ao bot. Ponha BLUELINK_USUARIO, BLUELINK_SENHA e BLUELINK_PIN no .env e reabra o bot.');
  if (carroCache) return carroCache;
  const e = env();
  carroCache = new Promise((resolve, reject) => {
    const cliente = criar({ username: e.username, password: e.password, pin: e.pin, brand: 'hyundai', region: 'US', autoLogin: true });
    const t = setTimeout(() => reject(new CasaErro('🚗 O Bluelink demorou para responder. Tenta de novo em 1 minuto.')), 30000);
    cliente.on('ready', (carros) => {
      clearTimeout(t);
      const carro = (e.vin && carros.find((c) => c.vin() === e.vin)) || carros[0];
      if (!carro) return reject(new CasaErro('🚗 Não achei nenhum carro nessa conta Bluelink.'));
      resolve(carro);
    });
    cliente.on('error', (err) => {
      clearTimeout(t);
      console.error('Bluelink:', err?.message || err);
      reject(new CasaErro('🚗 Não consegui entrar no Bluelink. Confira usuário, senha e PIN no .env.'));
    });
  });
  carroCache.catch(() => { carroCache = null; });
  return carroCache;
}

/** Roda um comando no carro; se a sessão caiu, entra de novo uma vez. */
async function noCarro(fn) {
  try {
    return await fn(await obterCarro());
  } catch (err) {
    if (err instanceof CasaErro) throw err;
    console.error('Bluelink, tentando de novo:', err?.message || err);
    carroCache = null;
    try {
      return await fn(await obterCarro());
    } catch (e2) {
      if (e2 instanceof CasaErro) throw e2;
      throw new CasaErro(`🚗 O Bluelink recusou: ${String(e2?.message || e2).slice(0, 120)}`);
    }
  }
}

/** "ligar 20 graus" → temperatura em °F (o Bluelink dos EUA usa Fahrenheit). Padrão 22 °C. */
function temperatura(t) {
  const n = Number((t.match(/\b(\d{2})\b/) || [])[1]);
  if (!n) return { f: 72, c: 22 };
  if (n >= 60) return { f: Math.min(90, n), c: Math.round(((n - 32) * 5) / 9) }; // já veio em °F
  const c = Math.min(32, Math.max(16, n));
  return { f: Math.round((c * 9) / 5 + 32), c };
}

async function status() {
  const s = await noCarro((c) => c.status({ refresh: false, parsed: true }));
  const portas = Object.entries(s?.chassis?.openDoors || {}).filter(([, v]) => v).length;
  return [
    '🚗 *Carro*',
    `• ${s?.chassis?.locked ? '🔒 Travado' : '🔓 *Destravado*'}`,
    `• Motor: ${s?.engine?.ignition ? '🟢 ligado' : '⚫ desligado'}`,
    `• Ar: ${s?.climate?.active ? `ligado (${s.climate.temperatureSetpoint}°)` : 'desligado'}`,
    portas ? `• ⚠️ ${portas} porta(s) aberta(s)` : '• Portas fechadas',
    s?.chassis?.trunkOpen ? '• ⚠️ Porta-malas aberto' : null,
    s?.engine?.range ? `• Autonomia: ${s.engine.range} mi (~${Math.round(s.engine.range * 1.609)} km)` : null,
    '\nEx.: *!carro ligar*, *!carro ligar 20 graus*, *!carro desligar*, *!carro travar*, *!carro destravar*, *!carro onde*',
  ].filter(Boolean).join('\n');
}

async function executar(acao, t) {
  if (acao === 'ligar') {
    const { f, c } = temperatura(t);
    const degelo = /\b(desembaca|desembacar|degelo|defrost)\b/.test(t);
    await noCarro((carro) => carro.start({ hvac: true, duration: 10, temperature: f, defrost: degelo, heatedFeatures: 0, unit: 'F' }));
    return `🚗 ✅ Liguei o carro com o ar em ${c} °C${degelo ? ' e desembaçador' : ''}. Ele desliga sozinho em 10 min se ninguém entrar.`;
  }
  if (acao === 'destravar') {
    await noCarro((carro) => carro.unlock());
    return '🚗 🔓 Destravei o carro. Para travar: *!carro travar*';
  }
  throw new Error(`ação desconhecida ${acao}`);
}

/** Texto já sem o "!carro". `pessoa` separa as confirmações de cada um. */
async function mandar(arg, { pessoa = 'eu' } = {}) {
  const t = semAcento(arg);
  if (!t || /^(status|estado|como esta|info)$/.test(t)) return status();

  if (/^(sim|s|confirmo|confirma|pode|ok|isso)\b/.test(t)) {
    const p = pendentes.get(pessoa);
    pendentes.delete(pessoa);
    if (!p || Date.now() > p.ate) return '🚗 Não tem nada esperando confirmação (ou passou de 1 minuto). Mande o comando de novo.';
    return executar(p.acao, p.arg);
  }
  if (/^(nao|n|cancela|cancelar)\b/.test(t)) { pendentes.delete(pessoa); return '🚗 Cancelado.'; }

  if (/\b(desliga|desligar|desligue|para|parar)\b/.test(t)) {
    await noCarro((c) => c.stop());
    return '🚗 Desliguei o carro.';
  }
  if (/\b(destrava|destravar|abre|abrir|destranca)\b/.test(t)) {
    pendentes.set(pessoa, { acao: 'destravar', arg: t, ate: Date.now() + CONFIRMAR_MS });
    return '🚗 ⚠️ Vou *destravar* o carro. Para confirmar, mande *!carro sim* em até 1 minuto.';
  }
  if (/\b(trava|travar|tranca|trancar|fecha|fechar)\b/.test(t)) {
    await noCarro((c) => c.lock());
    return '🚗 🔒 Travei o carro.';
  }
  if (/\b(liga|ligar|ligue|esquenta|esfria|gela|climatiza|partida)\b/.test(t)) {
    const { c } = temperatura(t);
    pendentes.set(pessoa, { acao: 'ligar', arg: t, ate: Date.now() + CONFIRMAR_MS });
    return `🚗 ⚠️ Vou *ligar o carro* com o ar em ${c} °C. Para confirmar, mande *!carro sim* em até 1 minuto.`;
  }
  if (/\b(onde|localiza|localizacao|cade|mapa)\b/.test(t)) {
    const l = await noCarro((carro) => carro.location());
    return `🚗 📍 O carro está aqui: https://maps.google.com/?q=${l.latitude},${l.longitude}`;
  }
  return '🚗 Não entendi. ' + 'Ex.: *!carro*, *!carro ligar*, *!carro ligar 20 graus*, *!carro desligar*, *!carro travar*, *!carro destravar*, *!carro onde*';
}

/** Tem confirmação esperando dessa pessoa? (para um "sim" falado ou escrito virar "!carro sim") */
const esperando = (pessoa) => { const p = pendentes.get(pessoa); return Boolean(p && Date.now() <= p.ate); };

module.exports = { mandar, configurado, esperando, temperatura, _trocarBiblioteca: (fn) => { criar = fn; carroCache = null; } };
