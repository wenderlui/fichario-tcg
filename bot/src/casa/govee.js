// Luzes Govee (ex.: a luz ambiente atrás da TV). Primeiro pela rede de casa (grátis, rápido):
// ligue "Controle LAN" de cada luz no app Govee (na tela da luz, ⚙️ › LAN Control).
// Se o modelo não tiver LAN, usa a chave grátis da Govee (app Govee › Perfil › ⚙️ › Apply for API Key).
// Configurar uma vez: `npm run casa -- govee`.
const dgram = require('dgram');
const crypto = require('crypto');
const config = require('./config');
const { acharPorNome, CasaErro } = require('./util');

const MULTICAST = '239.255.255.250';
const NUVEM = 'https://openapi.api.govee.com/router/api/v1';

const RGB = {
  vermelho: [255, 0, 0], vermelha: [255, 0, 0], laranja: [255, 120, 0], amarelo: [255, 200, 0], amarela: [255, 200, 0],
  verde: [0, 255, 0], azul: [0, 0, 255], roxo: [140, 0, 255], roxa: [140, 0, 255], lilas: [190, 120, 255], rosa: [255, 60, 160],
};
const KELVIN = { branco: 4500, branca: 4500, quente: 2700, amarelada: 2700, frio: 6500, fria: 6500 };

const luzes = () => config.ler().govee?.luzes || [];
const chave = () => config.ler().govee?.chave || process.env.GOVEE_API_KEY || '';

/** Manda um pacote UDP para a luz (porta 4003). */
function lan(ip, msg) {
  return new Promise((resolve, reject) => {
    const s = dgram.createSocket('udp4');
    s.send(JSON.stringify({ msg }), 4003, ip, (err) => { s.close(); err ? reject(err) : resolve(); });
  });
}

async function nuvem(luz, capability) {
  const k = chave();
  if (!k) throw new CasaErro('🌈 Essa luz Govee não tem Controle LAN ligado. Ligue no app Govee, ou ponha a chave da Govee com *npm run casa -- govee*.');
  const r = await fetch(`${NUVEM}/device/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Govee-API-Key': k },
    body: JSON.stringify({ requestId: crypto.randomUUID(), payload: { sku: luz.sku, device: luz.device, capability } }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!r) throw new CasaErro('🌈 A Govee não respondeu agora. Tenta de novo em 1 minuto.');
  if (r.status === 401) throw new CasaErro('🌈 A chave da Govee não vale mais. Rode *npm run casa -- govee* de novo.');
  if (r.status === 429) throw new CasaErro('🌈 Muitos comandos para a Govee hoje. Tenta mais tarde.');
  if (!r.ok) throw new CasaErro(`🌈 A Govee recusou (${r.status}).`);
}

/** Aplica { on, bri (1-254, igual Hue), cor } numa luz Govee. */
async function aplicar(luz, { on, bri, cor }) {
  const pct = bri ? Math.max(1, Math.round((bri / 254) * 100)) : null;
  if (luz.ip) {
    if (on != null) await lan(luz.ip, { cmd: 'turn', data: { value: on ? 1 : 0 } });
    if (pct) await lan(luz.ip, { cmd: 'brightness', data: { value: pct } });
    if (cor && RGB[cor]) { const [r, g, b] = RGB[cor]; await lan(luz.ip, { cmd: 'colorwc', data: { color: { r, g, b }, colorTemInKelvin: 0 } }); }
    if (cor && KELVIN[cor]) await lan(luz.ip, { cmd: 'colorwc', data: { color: { r: 0, g: 0, b: 0 }, colorTemInKelvin: KELVIN[cor] } });
    return;
  }
  if (on != null) await nuvem(luz, { type: 'devices.capabilities.on_off', instance: 'powerSwitch', value: on ? 1 : 0 });
  if (pct) await nuvem(luz, { type: 'devices.capabilities.range', instance: 'brightness', value: pct });
  if (cor && RGB[cor]) { const [r, g, b] = RGB[cor]; await nuvem(luz, { type: 'devices.capabilities.color_setting', instance: 'colorRgb', value: r * 65536 + g * 256 + b }); }
  if (cor && KELVIN[cor]) await nuvem(luz, { type: 'devices.capabilities.color_setting', instance: 'colorTemperatureK', value: KELVIN[cor] });
}

const achar = (nome) => acharPorNome(luzes(), nome, 'nome');

// ---------- configuração ----------
/** Procura luzes com Controle LAN ligado (espera `ms`). */
function procurarNaRede(ms = 4000) {
  return new Promise((resolve) => {
    const achadas = new Map();
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    s.on('message', (buf) => {
      try {
        const d = JSON.parse(buf).msg?.data;
        if (d?.ip) achadas.set(d.device || d.ip, { ip: d.ip, device: d.device, sku: d.sku });
      } catch {}
    });
    s.on('error', () => { s.close(); resolve([]); });
    s.bind(4002, () => {
      try { s.addMembership(MULTICAST); } catch {}
      const scan = Buffer.from(JSON.stringify({ msg: { cmd: 'scan', data: { account_topic: 'reserve' } } }));
      s.send(scan, 4001, MULTICAST);
      setTimeout(() => s.send(scan, 4001, MULTICAST), 1000);
      setTimeout(() => { s.close(); resolve([...achadas.values()]); }, ms);
    });
  });
}

/** Lista as luzes da conta pela chave da Govee (traz os nomes do app). */
async function listarNaNuvem(k) {
  const r = await fetch(`${NUVEM}/user/devices`, { headers: { 'Govee-API-Key': k }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`a Govee recusou a chave (${r.status})`);
  const j = await r.json();
  return (j.data || []).map((d) => ({ device: d.device, sku: d.sku, nome: d.deviceName }));
}

const configurado = () => luzes().length > 0;

module.exports = { aplicar, achar, luzes, procurarNaRede, listarNaNuvem, configurado, RGB, KELVIN };
