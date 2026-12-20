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

/** Cabeçalhos do Bluelink EUA iguais aos do hyundai_kia_connect_api (Home Assistant), que funciona hoje.
 *  Os da biblioteca bluelinky fazem o vehicleStatus responder 400 vazio. Não misturamos os dois:
 *  nomes repetidos com letra diferente (bluelinkservicepin e blueLinkServicePin) também dão 400. */
const HOST = 'api.telematics.hyundaiusa.com';
async function cabecalhos(carro) {
  await carro.controller.refreshAccessToken();
  const vc = carro.vehicleConfig || {};
  return {
    'content-type': 'application/json;charset=UTF-8',
    accept: 'application/json, text/plain, */*',
    'accept-language': 'en-US,en;q=0.9',
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/75.0.3770.142 Safari/537.36',
    host: HOST,
    origin: `https://${HOST}`,
    referer: `https://${HOST}/login`,
    from: 'SPA',
    to: 'ISS',
    language: '0',
    offset: String(Math.trunc(-new Date().getTimezoneOffset() / 60)),
    refresh: 'false',
    encryptFlag: 'false',
    brandIndicator: vc.brandIndicator || 'H',
    client_id: carro.controller.environment?.clientId || 'm66129Bb-em93-SPAHYN-bZ91-am4540zp19920',
    clientSecret: carro.controller.environment?.clientSecret || 'v558o935-6nne-423i-baa8',
    username: env().username,
    accessToken: carro.controller.session.accessToken,
    blueLinkServicePin: env().pin,
    registrationId: vc.regId,
    gen: String(vc.generation ?? ''),
    vin: carro.vin(),
    'APPCLOUD-VIN': carro.vin(),
  };
}

const detalhe = (r) => { let j = {}; try { j = JSON.parse(r.body); } catch {} return j.errorMessage || j.errorSubMessage || j.message || ''; };

/** Pedido direto (sem a biblioteca, que junta "//" no endereço). Devolve { statusCode, body }. */
let enviar = async (caminho, { method, headers, body, ms = 25000 }) => {
  try {
    const r = await fetch(`https://${HOST}${caminho}`, { method, headers, body, signal: AbortSignal.timeout(ms) });
    return { statusCode: r.status, body: await r.text() };
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw new CasaErro('🚗 O carro demorou demais para responder. Espera 1 minuto e tenta de novo.');
    throw new CasaErro(`🚗 Não consegui falar com o Bluelink: ${err?.message || err}`);
  }
};

/** O carro ainda está fazendo o pedido anterior (ex.: um "atualizar"): a Hyundai recusa outro até terminar. */
const ocupado = (r) => /pending|HT_533/i.test(String(r?.body || ''));
const MSG_OCUPADO = '🚗 ⏳ O carro ainda está respondendo o pedido anterior. Espera 1 ou 2 minutos e manda de novo.';

/** GET direto na API do Bluelink, com o motivo no console se falhar. */
async function ler(carro, caminho, headers = {}, ms = 25000) {
  const r = await enviar(caminho, { method: 'GET', headers: { ...(await cabecalhos(carro)), ...headers }, ms });
  if (ocupado(r)) throw new CasaErro(MSG_OCUPADO);
  if (r.statusCode === 200 && r.body) { try { return JSON.parse(r.body); } catch {} }
  console.error(`Bluelink recusou ${caminho} (${r.statusCode}):`, String(r.body || '(vazio)').slice(0, 300));
  throw new CasaErro(`🚗 O Bluelink não mandou o status (${r.statusCode})${detalhe(r) ? `: ${detalhe(r)}` : ''}. Tenta *!carro atualizar* daqui a pouco.`);
}

/** Comando direto na API do Bluelink (o que a biblioteca não tem, como buzina e luzes).
 *  Tenta em JSON (como o app novo) e, se o Bluelink recusar, no formato de formulário (como o travar da biblioteca). */
async function pedido(carro, caminho, { headers = {}, corpo }) {
  const tentativas = [
    { tipo: 'application/json', body: JSON.stringify(corpo) },
    { tipo: 'application/x-www-form-urlencoded', body: new URLSearchParams(corpo).toString() },
  ];
  let ultimo = null;
  for (const t of tentativas) {
    const r = await enviar(caminho, { method: 'POST', headers: { ...(await cabecalhos(carro)), 'content-type': t.tipo, ...headers }, body: t.body });
    if (r.statusCode === 200) { try { return JSON.parse(r.body); } catch { return {}; } }
    if (ocupado(r)) throw new CasaErro(MSG_OCUPADO);
    ultimo = r;
    console.error(`Bluelink recusou ${caminho} (${r.statusCode}, ${t.tipo}):`, String(r.body || '(vazio)').slice(0, 300));
  }
  throw new CasaErro(`🚗 O Bluelink recusou (${ultimo.statusCode})${detalhe(ultimo) ? `: ${detalhe(ultimo)}` : ''}.`);
}

/** A biblioteca às vezes devolve um texto de erro em vez de dar erro: aqui vira erro de verdade. */
function conferir(resposta) {
  if (typeof resposta === 'string' && /fail|wrong|erro/i.test(resposta)) throw new CasaErro('🚗 O Bluelink não confirmou o comando. Tenta de novo em 1 minuto.');
  return resposta;
}

/** "ligar 20 graus" → temperatura em °F (o Bluelink dos EUA usa Fahrenheit). Padrão 22 °C. */
function temperatura(t) {
  const n = Number((t.match(/\b(\d{2})\b/) || [])[1]);
  if (!n) return { f: 72, c: 22 };
  if (n >= 60) return { f: Math.min(90, n), c: Math.round(((n - 32) * 5) / 9) }; // já veio em °F
  const c = Math.min(32, Math.max(16, n));
  return { f: Math.round((c * 9) / 5 + 32), c };
}

const fParaC = (f) => Math.round(((Number(f) - 32) * 5) / 9);
const sim = (v) => v === true || v === 1 || v === '1';

/** Monta o status completo a partir do vehicleStatus cru do Bluelink dos EUA. */
function formatarStatus(v = {}, { odometro } = {}) {
  const portas = Object.entries(v.doorOpen || {}).filter(([, x]) => sim(x)).map(([k]) => NOMES[k] || k);
  const janelas = ['frontLeft', 'frontRight', 'backLeft', 'backRight'].filter((k) => sim(v.windowOpen?.[k])).map((k) => NOMES[k]);
  const tempAr = v.airTemp?.value;
  const ar = /^\d+$/.test(String(tempAr)) ? `${fParaC(tempAr)} °C` : tempAr === 'LO' ? 'mínimo' : tempAr === 'HI' ? 'máximo' : null;
  const pneus = v.tirePressure
    ? ['FrontLeft', 'FrontRight', 'RearLeft', 'RearRight'].map((k) => v.tirePressure[`tirePressure${k}`]).filter((x) => x != null)
    : [];
  const alertaPneu = sim(v.tirePressureLamp?.tirePressureWarningLampAll);
  const km = (x) => Math.round(Number(x) * 1.609);
  const autonomia = v.dte?.value != null ? (v.dte.unit === 1 ? `${Math.round(v.dte.value)} km` : `${km(v.dte.value)} km (${Math.round(v.dte.value)} mi)`) : null;
  const quando = v.dateTime ? new Date(v.dateTime).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
  return [
    '🚗 *Carro*' + (quando ? ` _(atualizado ${quando})_` : ''),
    `• Motor: ${sim(v.engine) ? '🟢 *ligado*' : '⚫ desligado'}`,
    `• ${sim(v.doorLock) ? '🔒 Travado' : '🔓 *Destravado*'}`,
    `• Ar: ${sim(v.airCtrlOn) ? `🟢 ligado${ar ? ` em ${ar}` : ''}` : 'desligado'}${sim(v.defrost) ? ' · desembaçador ligado' : ''}${sim(v.steerWheelHeat) ? ' · volante aquecido' : ''}`,
    portas.length ? `• ⚠️ Porta aberta: ${portas.join(', ')}` : '• Portas fechadas',
    sim(v.trunkOpen) ? '• ⚠️ Porta-malas aberto' : null,
    sim(v.hoodOpen) ? '• ⚠️ Capô aberto' : null,
    janelas.length ? `• ⚠️ Janela aberta: ${janelas.join(', ')}` : null,
    v.fuelLevel != null ? `• ⛽ Combustível: ${v.fuelLevel}%${sim(v.lowFuelLight) ? ' (⚠️ reserva)' : ''}` : sim(v.lowFuelLight) ? '• ⛽ ⚠️ Combustível na reserva' : null,
    autonomia ? `• Autonomia: ${autonomia}` : null,
    odometro ? `• Hodômetro: ${km(odometro).toLocaleString('pt-BR')} km` : null,
    v.battery?.batSoc != null ? `• Bateria 12 V: ${v.battery.batSoc}%` : null,
    pneus.length ? `• Pneus (psi): ${pneus.join(' / ')}${alertaPneu ? ' ⚠️' : ''}` : alertaPneu ? '• ⚠️ Alerta de pressão dos pneus' : null,
    sim(v.smartKeyBatteryWarning) ? '• ⚠️ Bateria da chave fraca' : null,
    v.washerFluidStatus === true ? '• ⚠️ Pouco fluido do limpador' : null,
  ].filter(Boolean).join('\n');
}
const NOMES = { frontLeft: 'motorista', frontRight: 'passageiro', backLeft: 'traseira esquerda', backRight: 'traseira direita' };

/** `fresco` = acorda o carro e pede o estado agora (gasta bateria; a Hyundai limita quantas vezes por dia). */
/**
 * Onde está o carro. Igual ao Home Assistant: GET rcs/rfc/findMyCar; se falhar (ou passar do limite
 * da Hyundai, HT_534), usa a última posição que veio no status (vehicleStatus.vehicleLocation).
 */
async function localizacao() {
  const coordDe = (o) => {
    const c = o?.coord || o?.vehicleLocation?.coord;
    const lat = Number(c?.lat), lon = Number(c?.lon);
    return Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? { latitude: lat, longitude: lon } : null;
  };
  return noCarro(async (carro) => {
    const r = await enviar('/ac/v2/rcs/rfc/findMyCar', { method: 'GET', headers: await cabecalhos(carro), ms: 30000 }).catch(() => null);
    let j = null;
    try { j = r?.body ? JSON.parse(r.body) : null; } catch {}
    const agora = coordDe(j);
    if (agora) return agora;
    if (r) console.error(`Bluelink findMyCar (${r.statusCode}):`, String(r.body || '(vazio)').slice(0, 300));
    // Plano B: a última posição guardada no status
    const st = await enviar('/ac/v2/rcs/rvs/vehicleStatus', { method: 'GET', headers: { ...(await cabecalhos(carro)), refresh: 'false' }, ms: 25000 }).catch(() => null);
    let v = null;
    try { v = st?.body ? JSON.parse(st.body)?.vehicleStatus : null; } catch {}
    const antes = coordDe(v);
    if (antes) {
      const t = v?.vehicleLocation?.time || v?.dateTime;
      const d = t ? new Date(t) : null;
      return { ...antes, quando: d && !Number.isNaN(+d) ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'antes' };
    }
    if (/HT_534/.test(String(r?.body))) throw new CasaErro('🚗 A Hyundai limita quantas vezes por dia dá para pedir a localização, e o limite de hoje acabou. Tenta mais tarde.');
    if (ocupado(r || {})) throw new CasaErro(MSG_OCUPADO);
    throw new CasaErro('🚗 O Bluelink não mandou a localização agora. Tenta de novo em alguns minutos.');
  });
}

async function status(fresco = false) {
  // Pedir ao carro agora (fresco) pode levar mais de 1 minuto: o carro precisa acordar.
  const v = await noCarro(async (carro) => (await ler(carro, '/ac/v2/rcs/rvs/vehicleStatus', { refresh: String(fresco) }, fresco ? 150000 : 25000))?.vehicleStatus || {});
  const odometro = await obterCarro().then((carro) => carro.odometer()).then((o) => o?.value).catch(() => null); // opcional: se falhar, mostra o resto
  return formatarStatus(v, { odometro }) +
    (fresco ? '' : '\n\n_Para pedir o estado agora ao carro: *!carro atualizar*_') +
    '\n\nEx.: *!carro ligar*, *!carro desligar*, *!carro travar*, *!carro buzina*, *!carro piscar*, *!carro onde*';
}

async function executar(acao, t) {
  if (acao === 'ligar') {
    const { f, c } = temperatura(t);
    const degelo = /\b(desembaca|desembacar|degelo|defrost)\b/.test(t);
    conferir(await noCarro((carro) => carro.start({ hvac: true, duration: 10, temperature: f, defrost: degelo, heatedFeatures: 0, unit: 'F' })));
    return `🚗 ✅ Liguei o carro com o ar em ${c} °C${degelo ? ' e desembaçador' : ''}. Ele desliga sozinho em 10 min se ninguém entrar.`;
  }
  if (acao === 'destravar') {
    await noCarro((c) => pedido(c, '/ac/v2/rcs/rdo/on', { corpo: { userName: env().username, vin: c.vin() } }));
    return '🚗 🔓 Destravei o carro. Para travar: *!carro travar*';
  }
  throw new Error(`ação desconhecida ${acao}`);
}

/** Texto já sem o "!carro". `pessoa` separa as confirmações de cada um. */
let atualizando = false;

async function mandar(arg, { pessoa = 'eu', reply } = {}) {
  const t = semAcento(arg);
  if (/\brevis/.test(t)) return require('../alertas').revisao(t);
  const ACAO = /\b(liga|ligar|ligue|desliga|desligar|desligue|trava|travar|tranca|trancar|destrava|destravar|abre|abrir|fecha|fechar|buzina|buzinar|pisca|piscar|onde|cade|localiza|localizacao|atualiza|atualizar|esquenta|esfria)\b/;
  if (!t || (/\b(status|estatus|estado|como esta|como ta|info|informacoes|situacao|tudo)\b/.test(t) && !ACAO.test(t))) return status(false);
  if (/\b(atualiza|atualizar|ao vivo)\b/.test(t) && !/\b(liga|ligar|destrava|onde)/.test(t)) {
    if (!reply) return status(true);
    if (atualizando) return '🚗 ⏳ Já pedi o estado ao carro. Assim que ele responder eu te mando.';
    atualizando = true;
    // Responde já e manda o status quando o carro acordar (pode passar de 1 minuto)
    status(true)
      .then((txt) => reply({ text: txt }))
      .catch((err) => reply({ text: err instanceof CasaErro ? err.message : '🚗 O carro não respondeu ao pedido de atualizar. Tenta de novo mais tarde.' }))
      .finally(() => { atualizando = false; });
    return '🚗 📡 Pedi o estado ao carro agora. Ele precisa acordar, então pode levar até 2 minutos. Te mando assim que chegar.';
  }

  if (/^(sim|s|confirmo|confirma|pode|ok|isso)\b/.test(t)) {
    const p = pendentes.get(pessoa);
    pendentes.delete(pessoa);
    if (!p || Date.now() > p.ate) return '🚗 Não tem nada esperando confirmação (ou passou de 1 minuto). Mande o comando de novo.';
    return executar(p.acao, p.arg);
  }
  if (/^(nao|n|cancela|cancelar)\b/.test(t)) { pendentes.delete(pessoa); return '🚗 Cancelado.'; }

  if (/\b(buzina|buzinar|buzine|horn|alarme)\b/.test(t)) {
    await noCarro((c) => pedido(c, '/ac/v2/rcs/rhl/hnl', { corpo: { userName: env().username, vin: c.vin() } }));
    return '🚗 📯 Buzina e pisca-alerta ligados por alguns segundos.';
  }
  if (/\b(pisca|piscar|farol|farois|luz|luzes|lights|alerta)\b/.test(t)) {
    await noCarro((c) => pedido(c, '/ac/v2/rcs/rhl/light', { corpo: { userName: env().username, vin: c.vin() } }));
    return '🚗 💡 Piscando o pisca-alerta por alguns segundos.';
  }
  // "para" só no começo: "liga para esquentar" não pode virar desligar
  if (/\b(desliga|desligar|desligue|stop)\b/.test(t) || /^(para|parar|pare)\b/.test(t)) {
    await noCarro((c) => c.stop());
    return '🚗 Desliguei o carro e o ar.';
  }
  if (/\b(destrava|destravar|abre|abrir|destranca)\b/.test(t)) {
    pendentes.set(pessoa, { acao: 'destravar', arg: t, ate: Date.now() + CONFIRMAR_MS });
    return '🚗 ⚠️ Vou *destravar* o carro. Para confirmar, responda *sim* em até 1 minuto.';
  }
  if (/\b(trava|travar|tranca|trancar|fecha|fechar)\b/.test(t)) {
    await noCarro((c) => pedido(c, '/ac/v2/rcs/rdo/off', { corpo: { userName: env().username, vin: c.vin() } }));
    return '🚗 🔒 Travei o carro.';
  }
  if (/\b(liga|ligar|ligue|esquenta|esfria|gela|climatiza|partida)\b/.test(t)) {
    const { c } = temperatura(t);
    pendentes.set(pessoa, { acao: 'ligar', arg: t, ate: Date.now() + CONFIRMAR_MS });
    return `🚗 ⚠️ Vou *ligar o carro* com o ar em ${c} °C. Para confirmar, responda *sim* em até 1 minuto.`;
  }
  if (/\b(onde|localiza|localizacao|cade|mapa)\b/.test(t)) {
    const l = await localizacao();
    const link = `https://maps.google.com/?q=${l.latitude},${l.longitude}`;
    // Localização de verdade do WhatsApp (abre no mapa do celular) e o link, para quem ouve por áudio
    return [
      { location: { degreesLatitude: Number(l.latitude), degreesLongitude: Number(l.longitude), name: 'Carro', address: link } },
      { text: `🚗 📍 O carro está aqui${l.quando ? ` (posição de ${l.quando})` : ''}: ${link}` },
    ];
  }
  return '🚗 Não entendi. ' + 'Ex.: *!carro*, *!carro atualizar*, *!carro ligar 20 graus*, *!carro desligar*, *!carro travar*, *!carro destravar*, *!carro buzina*, *!carro piscar*, *!carro onde*';
}

/** Tem confirmação esperando dessa pessoa? (para um "sim" falado ou escrito virar "!carro sim") */
const esperando = (pessoa) => { const p = pendentes.get(pessoa); return Boolean(p && Date.now() <= p.ate); };

/** Último estado que o carro mandou (sem acordar o carro). Para os alertas. */
/** Hodômetro em milhas (o Bluelink dos EUA conta em milhas). */
const odometroMilhas = () => obterCarro().then((c) => c.odometer()).then((o) => (o?.value != null ? Number(o.value) : null));
const estadoGuardado = () => noCarro(async (carro) => (await ler(carro, '/ac/v2/rcs/rvs/vehicleStatus', { refresh: 'false' }, 25000))?.vehicleStatus || {});

/** Sessão do Bluelink (para ver quando o acesso vence), se o bot já entrou. Não faz login. */
const sessao = async () => { if (!carroCache) return null; try { return (await carroCache).controller?.session || null; } catch { return null; } };

module.exports = { sessao, mandar, configurado, esperando, temperatura, formatarStatus, estadoGuardado, odometroMilhas, sim, NOMES, _trocarBiblioteca: (fn) => { criar = fn; carroCache = null; }, _trocarEnvio: (fn) => { enviar = fn; } };
