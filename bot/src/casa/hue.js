// Lâmpadas Philips Hue: fala direto com a ponte (bridge) na sua rede, de graça e sem nuvem.
// Configurar uma vez: `npm run casa -- hue` e apertar o botão redondo da ponte.
const { pedir } = require('./rede');
const config = require('./config');
const { acharPorNome, semAcento, CasaErro } = require('./util');
const govee = require('./govee');

const CORES = {
  vermelho: { hue: 0, sat: 254 }, vermelha: { hue: 0, sat: 254 },
  laranja: { hue: 5000, sat: 254 },
  amarelo: { hue: 10000, sat: 254 }, amarela: { hue: 10000, sat: 254 },
  verde: { hue: 25500, sat: 254 },
  azul: { hue: 46920, sat: 254 },
  roxo: { hue: 50000, sat: 254 }, roxa: { hue: 50000, sat: 254 }, lilas: { hue: 52000, sat: 180 },
  rosa: { hue: 56100, sat: 200 },
  branco: { ct: 250 }, branca: { ct: 250 },
  quente: { ct: 454 }, amarelada: { ct: 454 },
  frio: { ct: 200 }, fria: { ct: 200 },
};

const LIGAR = /^(liga|ligar|ligue|acende|acender|acenda|on|ativa)$/;
const DESLIGAR = /^(desliga|desligar|desligue|apaga|apagar|apague|off|desativa)$/;
const TUDO = /^(tudo|todas?|todos?|casa|geral)$/;

/** "sala liga" / "quarto 30%" / "azul cozinha" / "desliga tudo" → { alvo, estado } */
function entenderPedido(arg) {
  const estado = {};
  const resto = [];
  let cor = null;
  for (const p of semAcento(arg).split(/\s+/).filter(Boolean)) {
    const pct = p.match(/^(\d{1,3})%?$/);
    if (LIGAR.test(p)) estado.on = true;
    else if (DESLIGAR.test(p)) estado.on = false;
    else if (pct && Number(pct[1]) <= 100) { estado.bri = Math.max(1, Math.round((Number(pct[1]) / 100) * 254)); estado.on = Number(pct[1]) > 0; }
    else if (CORES[p]) { Object.assign(estado, CORES[p]); estado.on = true; cor = p; }
    else if (!/^(a|o|as|os|da|do|das|dos|de|na|no|em|luz|luzes|lampada|lampadas|brilho|cor|pra|para|por|favor|pf|pfv|ai|agora|bot|fichario|deixa|deixe|coloca|poe|bota)$/.test(p)) resto.push(p);
  }
  const alvo = resto.some((p) => TUDO.test(p)) ? '' : resto.join(' ');
  return { alvo, estado, cor };
}

function ponte() {
  const h = config.ler().hue;
  if (!h?.ip || !h?.usuario) throw new CasaErro('💡 As lâmpadas ainda não estão ligadas ao bot. No PC, rode *npm run casa -- hue* e aperte o botão da ponte Hue.');
  return h;
}

async function api(caminho, opcoes = {}) {
  const { ip, usuario } = ponte();
  let r;
  try {
    r = await pedir(`https://${ip}/api/${usuario}${caminho}`, opcoes).catch(() => pedir(`http://${ip}/api/${usuario}${caminho}`, opcoes));
  } catch {
    throw new CasaErro(`💡 Não achei a ponte Hue em ${ip}. Ela está ligada na tomada e no roteador? Se o IP mudou, rode *npm run casa -- hue* de novo.`);
  }
  const erro = Array.isArray(r.json) && r.json.find((x) => x.error)?.error;
  if (erro?.type === 1) throw new CasaErro('💡 A ponte Hue não reconhece mais o bot. Rode *npm run casa -- hue* e aperte o botão da ponte.');
  if (erro) throw new CasaErro(`💡 A ponte Hue recusou: ${erro.description}`);
  return r.json;
}

/** Cômodos e zonas do app Hue, mais as lâmpadas soltas. */
async function lugares() {
  const [grupos, luzes] = await Promise.all([api('/groups'), api('/lights')]);
  const g = Object.entries(grupos || {})
    .filter(([, x]) => x.type === 'Room' || x.type === 'Zone')
    .map(([id, x]) => ({ tipo: 'grupo', id, name: x.name, ligada: x.state?.any_on }));
  const l = Object.entries(luzes || {}).map(([id, x]) => ({ tipo: 'luz', id, name: x.name, ligada: x.state?.on, alcancavel: x.state?.reachable }));
  return { grupos: g, luzes: l };
}

async function listar() {
  const linha = (x) => `${x.ligada ? '🟡' : '⚫'} ${x.name}${x.alcancavel === false ? ' (sem sinal)' : ''}`;
  const partes = ['💡 *Luzes*'];
  if (configurado()) {
    const { grupos, luzes } = await lugares();
    if (grupos.length) partes.push('\n*Cômodos (Hue):*\n' + grupos.map(linha).join('\n'));
    if (luzes.length) partes.push('\n*Lâmpadas (Hue):*\n' + luzes.map(linha).join('\n'));
  }
  if (govee.configurado()) partes.push('\n*Govee:*\n' + govee.luzes().map((l) => `🌈 ${l.nome}`).join('\n'));
  if (partes.length === 1) throw new CasaErro('💡 Nenhuma luz ligada ao bot ainda. No PC, rode *npm run casa -- hue* (Philips Hue) ou *npm run casa -- govee* (Govee).');
  partes.push('\nEx.: *!luz sala liga*, *!luz quarto 30%*, *!luz tv azul*, *!luz desliga tudo*');
  return partes.join('\n');
}

async function mandar(arg) {
  const { alvo, estado, cor } = entenderPedido(arg);
  if (!Object.keys(estado).length) return listar();
  const extras = [estado.bri ? `${Math.round((estado.bri / 254) * 100)}%` : '', cor || ''].filter(Boolean).join(', ');
  const feito = (nome) => (estado.on === false ? `💡 Pronto, desliguei ${nome}.` : `💡 Pronto, liguei ${nome}${extras ? ` (${extras})` : ''}.`);

  if (!alvo) { // tudo: Hue (grupo 0 = todas) e todas as Govee
    if (!configurado() && !govee.configurado()) return listar();
    if (configurado()) await api('/groups/0/action', { method: 'PUT', body: estado });
    for (const l of govee.luzes()) await govee.aplicar(l, { ...estado, cor });
    return feito('todas as luzes');
  }
  const g = govee.configurado() ? govee.achar(alvo) : null;
  if (g) { await govee.aplicar(g, { ...estado, cor }); return feito(g.nome); }
  if (!configurado()) return `💡 Não achei "${alvo}".\n` + (await listar());
  const { grupos, luzes } = await lugares();
  const achou = acharPorNome(grupos, alvo) || acharPorNome(luzes, alvo);
  if (!achou) return `💡 Não achei "${alvo}". Os nomes são os do app:\n` + [...grupos, ...luzes].map((x) => `• ${x.name}`).concat(govee.luzes().map((l) => `• ${l.nome}`)).join('\n');
  await api(achou.tipo === 'grupo' ? `/groups/${achou.id}/action` : `/lights/${achou.id}/state`, { method: 'PUT', body: estado });
  return feito(achou.name);
}

/** Configuração: acha a ponte na rede e cria o usuário (precisa apertar o botão antes). */
async function descobrir() {
  const r = await fetch('https://discovery.meethue.com', { signal: AbortSignal.timeout(8000) }).then((x) => x.json()).catch(() => []);
  return (r || []).map((x) => x.internalipaddress).filter(Boolean);
}
async function parear(ip) {
  const body = { devicetype: 'fichario_bot#pc' };
  const r = await pedir(`https://${ip}/api`, { method: 'POST', body }).catch(() => pedir(`http://${ip}/api`, { method: 'POST', body }));
  const ok = Array.isArray(r.json) && r.json[0]?.success?.username;
  if (ok) return ok;
  const e = Array.isArray(r.json) && r.json[0]?.error;
  if (e?.type === 101) return null; // botão não apertado
  throw new Error(e?.description || `resposta estranha da ponte: ${r.texto.slice(0, 100)}`);
}

const configurado = () => Boolean(config.ler().hue?.usuario);

module.exports = { entenderPedido, lugares, listar, mandar, descobrir, parear, configurado, CORES };
