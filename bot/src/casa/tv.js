// TV Samsung (Smart TV com Tizen, 2016 em diante): controle pela rede de casa, de graça.
// Não usa a nuvem do SmartThings, porque a chave pessoal dele agora vence em 24 horas.
// Configurar uma vez: `npm run casa -- tv` e aceitar o aviso que aparece na TV.
const dgram = require('dgram');
const WebSocket = require('ws');
const { pedir } = require('./rede');
const config = require('./config');
const { semAcento, CasaErro } = require('./util');

const NOME = Buffer.from('Fichario Bot').toString('base64');

const APPS = {
  netflix: { id: '3201907018807', nome: 'Netflix' },
  youtube: { id: '111299001912', nome: 'YouTube' },
  prime: { id: '3201910019365', nome: 'Prime Video' },
  disney: { id: '3201901017640', nome: 'Disney+' },
  spotify: { id: '3201606009684', nome: 'Spotify' },
};

function tv() {
  const t = config.ler().tv;
  if (!t?.ip) throw new CasaErro('📺 A TV ainda não está ligada ao bot. No PC, rode *npm run casa -- tv* e aceite o aviso na TV.');
  return t;
}

/** Liga a TV pela rede (Wake-on-LAN). Precisa do MAC, que o configurador salva. */
function acordar(mac) {
  return new Promise((resolve) => {
    const hex = String(mac || '').replace(/[^0-9a-f]/gi, '');
    if (hex.length !== 12) return resolve(false);
    const m = Buffer.from(hex, 'hex');
    const pacote = Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(m)]);
    const s = dgram.createSocket('udp4');
    s.once('error', () => { s.close(); resolve(false); });
    s.bind(() => {
      s.setBroadcast(true);
      let faltam = 6; // manda algumas vezes, para garantir
      const enviar = () => s.send(pacote, 9, '255.255.255.255', () => {
        if (--faltam > 0) setTimeout(enviar, 150);
        else { s.close(); resolve(true); }
      });
      enviar();
    });
  });
}

/** A TV está ligada? (desligada, ela não responde ou diz "standby") */
async function ligada(ip) {
  try {
    const r = await pedir(`http://${ip}:8001/api/v2/`, { ms: 2500 });
    const estado = r.json?.device?.PowerState;
    return estado ? estado === 'on' : r.status === 200;
  } catch {
    return false;
  }
}

/** Abre a conexão de controle remoto e roda `fn(enviar)`. Na 1ª vez a TV pergunta se pode. */
function conectar(fn, { ip, token } = tv(), ms = 30000) {
  return new Promise((resolve, reject) => {
    const url = `wss://${ip}:8002/api/v2/channels/samsung.remote.control?name=${NOME}${token ? `&token=${token}` : ''}`;
    const ws = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: 5000 });
    const fim = setTimeout(() => { ws.terminate(); reject(new CasaErro('📺 A TV não respondeu. Ela está ligada e no mesmo Wi-Fi do PC?')); }, ms);
    ws.on('error', () => { clearTimeout(fim); reject(new CasaErro('📺 Não consegui falar com a TV. Ela está ligada e no mesmo Wi-Fi do PC?')); });
    ws.on('message', async (dados) => {
      let msg;
      try { msg = JSON.parse(dados); } catch { return; }
      if (msg.event === 'ms.channel.unauthorized') {
        clearTimeout(fim); ws.close();
        return reject(new CasaErro('📺 A TV recusou o bot. Rode *npm run casa -- tv* no PC e escolha *Permitir* na TV.'));
      }
      if (msg.event !== 'ms.channel.connect') return;
      const novoToken = msg.data?.token;
      if (novoToken && novoToken !== token) config.salvar({ tv: { ...config.ler().tv, ip, token: novoToken } });
      try {
        const enviar = (obj) => new Promise((ok) => ws.send(JSON.stringify(obj), () => setTimeout(ok, 250)));
        const r = await fn(enviar);
        clearTimeout(fim); ws.close(); resolve(r ?? novoToken);
      } catch (e) {
        clearTimeout(fim); ws.close(); reject(e);
      }
    });
  });
}

const tecla = (k) => ({ method: 'ms.remote.control', params: { Cmd: 'Click', DataOfCmd: k, Option: 'false', TypeOfRemote: 'SendRemoteKey' } });
const abrirApp = (id) => ({ method: 'ms.channel.emit', params: { event: 'ed.apps.launch', to: 'host', data: { appId: id, action_type: 'DEEP_LINK' } } });

async function teclas(lista) {
  await conectar(async (enviar) => { for (const k of lista) await enviar(tecla(k)); });
}

/** "volume 5" / "mais volume" → número de toques (1 a 20) */
const vezes = (t) => Math.min(20, Math.max(1, Number((t.match(/\d+/) || [])[0]) || 3));

async function mandar(arg) {
  const t = semAcento(arg);
  const { ip, mac } = tv();

  if (!t || /^(status|estado)$/.test(t)) {
    return (await ligada(ip)) ? '📺 A TV está *ligada*.\nEx.: *!tv desliga*, *!tv volume +5*, *!tv mudo*, *!tv netflix*' : '📺 A TV está *desligada* (ou fora do Wi-Fi).\nPara ligar: *!tv liga*';
  }
  if (/\b(liga|ligar|ligue|on|acende)\b/.test(t) && !/\bdesl/.test(t)) {
    if (await ligada(ip)) return '📺 A TV já está ligada.';
    const foi = await acordar(mac);
    for (let i = 0; i < 8; i++) { // espera até ~12 s
      await new Promise((r) => setTimeout(r, 1500));
      if (await ligada(ip)) return '📺 Liguei a TV.';
    }
    return foi
      ? '📺 Mandei ligar, mas a TV não respondeu. Na TV, ative *Configurações › Geral › Rede › Configurações avançadas › Ligar com dispositivo móvel*.'
      : '📺 Para ligar a TV pelo bot falta o endereço MAC dela. Rode *npm run casa -- tv* no PC com a TV ligada.';
  }
  if (/\b(desliga|desligar|desligue|off|apaga)\b/.test(t)) {
    if (!(await ligada(ip))) return '📺 A TV já está desligada.';
    await teclas(['KEY_POWER']);
    return '📺 Desliguei a TV.';
  }
  if (/\b(mudo|muta|silencio)\b/.test(t)) { await teclas(['KEY_MUTE']); return '📺 🔇 Mudo (mande de novo para voltar o som).'; }
  if (/\bvol|\bsom\b/.test(t) || /^[+-]\d*$/.test(t)) {
    const descer = /(-|menos|abaixa|baixa|diminui|desce)/.test(t);
    const n = vezes(t);
    await teclas(Array(n).fill(descer ? 'KEY_VOLDOWN' : 'KEY_VOLUP'));
    return `📺 Volume ${descer ? '−' : '+'}${n}.`;
  }
  if (/\bcanal\b/.test(t)) {
    const num = t.match(/\bcanal\s+(\d{1,4})\b/);
    if (num && !/[+-]/.test(t)) { await teclas([...num[1]].map((d) => `KEY_${d}`).concat('KEY_ENTER')); return `📺 Canal ${num[1]}.`; }
    const descer = /(-|anterior|volta|baixo|desce)/.test(t);
    await teclas([descer ? 'KEY_CHDOWN' : 'KEY_CHUP']);
    return `📺 Canal ${descer ? 'anterior' : 'seguinte'}.`;
  }
  const app = Object.entries(APPS).find(([k]) => t.includes(k));
  if (app) {
    const [, { id, nome }] = app;
    if (!(await ligada(ip))) return `📺 A TV está desligada. Mande *!tv liga* e depois *!tv ${app[0]}*.`;
    await conectar((enviar) => enviar(abrirApp(id)));
    return `📺 Abrindo ${nome}.`;
  }
  const simples = { pausa: 'KEY_PAUSE', pause: 'KEY_PAUSE', pausar: 'KEY_PAUSE', play: 'KEY_PLAY', continua: 'KEY_PLAY', inicio: 'KEY_HOME', home: 'KEY_HOME', voltar: 'KEY_RETURN', volta: 'KEY_RETURN', ok: 'KEY_ENTER', entrada: 'KEY_SOURCE', fonte: 'KEY_SOURCE', hdmi: 'KEY_SOURCE' };
  const k = Object.keys(simples).find((x) => new RegExp(`\\b${x}\\b`).test(t));
  if (k) { await teclas([simples[k]]); return `📺 ${k[0].toUpperCase() + k.slice(1)}.`; }
  return '📺 Não entendi. Ex.: *!tv liga*, *!tv desliga*, *!tv volume +5*, *!tv volume -3*, *!tv mudo*, *!tv canal 5*, *!tv netflix*, *!tv youtube*, *!tv pausa*';
}

/** Configuração: lê o nome e o MAC da TV e pede permissão (aparece um aviso na TV). */
async function parear(ip) {
  const info = await pedir(`http://${ip}:8001/api/v2/`, { ms: 4000 });
  const d = info.json?.device || {};
  const mac = d.wifiMac || null;
  const token = await conectar(async () => {}, { ip, token: config.ler().tv?.token }, 45000);
  config.salvar({ tv: { ...config.ler().tv, ip, mac: mac || config.ler().tv?.mac || null, token: token || config.ler().tv?.token || null, nome: d.name || 'TV Samsung' } });
  return { nome: d.name || 'TV Samsung', mac };
}

const configurado = () => Boolean(config.ler().tv?.ip);

module.exports = { mandar, parear, acordar, ligada, configurado, APPS };
