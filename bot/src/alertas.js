// Alertas automáticos, só no privado dos donos (CASA_NUMEROS). Nada aqui usa o Claude.
//  • Bom dia (ALERTA_BOM_DIA, padrão 06:00): previsão do tempo (Open-Meteo, grátis) e dólar (AwesomeAPI, com reservas grátis).
//  • Fotos das câmeras nas horas de ALERTA_FOTOS_HORAS (padrão 8,11,14,17,20).
//  • Carro: aviso quando ficar destravado/aberto ou o combustível cair abaixo de ALERTA_COMBUSTIVEL (padrão 33%).
//    Usa o último estado que o carro mandou (não acorda o carro). Confere a cada ALERTA_CARRO_MIN minutos (padrão 15).
//  • Pneu com pressão baixa (luz de aviso do carro).
//  • Revisão: lembra quando faltar pouco para ALERTA_REVISAO_MILHAS (padrão 7500 mi) desde a última (!carro revisão feita).
//  • Resumo da noite (ALERTA_NOITE, padrão 22:00): carro, luzes, TV e notícias (RSS grátis: Boston, comunidade brasileira e Brasil).
//  • Bot fora do ar: quando volta, avisa de quando até quando ficou fora. Com ALERTA_PING_URL (ex.: healthchecks.io, grátis),
//    esse site avisa por e-mail se o bot parar de dar sinal.
// ALERTAS=0 desliga tudo. Cada parte desliga sozinha com o valor vazio ou 0.

const env = (k, padrao) => (process.env[k] === undefined ? padrao : process.env[k]);
const buscar = (url, ms = 10000) => fetch(url, { signal: AbortSignal.timeout(ms) }).then((r) => {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
});

// ---------- Tempo ----------
const TEMPO = {
  0: '☀️ céu limpo', 1: '🌤️ quase limpo', 2: '⛅ parcialmente nublado', 3: '☁️ nublado', 45: '🌫️ neblina', 48: '🌫️ neblina',
  51: '🌦️ garoa fraca', 53: '🌦️ garoa', 55: '🌦️ garoa forte', 56: '🌧️ garoa gelada', 57: '🌧️ garoa gelada',
  61: '🌧️ chuva fraca', 63: '🌧️ chuva', 65: '🌧️ chuva forte', 66: '🌧️ chuva gelada', 67: '🌧️ chuva gelada',
  71: '🌨️ neve fraca', 73: '🌨️ neve', 75: '🌨️ neve forte', 77: '🌨️ neve', 80: '🌦️ pancadas de chuva', 81: '🌧️ pancadas de chuva',
  82: '⛈️ pancadas fortes', 85: '🌨️ neve', 86: '🌨️ neve forte', 95: '⛈️ tempestade', 96: '⛈️ tempestade com granizo', 99: '⛈️ tempestade com granizo',
};

/** Onde ver o tempo: ALERTA_LAT/ALERTA_LON, ALERTA_CIDADE, ou a última posição do carro. */
async function lugar() {
  const lat = Number(env('ALERTA_LAT', '')), lon = Number(env('ALERTA_LON', ''));
  if (env('ALERTA_LAT', '') && Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon, nome: env('ALERTA_CIDADE', '') };
  const cidade = env('ALERTA_CIDADE', '');
  if (cidade) {
    const g = await buscar(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=${encodeURIComponent(cidade)}`);
    const r = g?.results?.[0];
    if (r) return { lat: r.latitude, lon: r.longitude, nome: r.name };
  }
  try {
    const carro = require('./casa/carro');
    if (carro.configurado()) {
      const c = (await carro.estadoGuardado())?.vehicleLocation?.coord;
      if (c && Number.isFinite(Number(c.lat))) return { lat: Number(c.lat), lon: Number(c.lon), nome: '' };
    }
  } catch {}
  return null;
}

function textoTempo(d, nome) {
  const dia = d?.daily;
  if (!dia) return null;
  const desc = TEMPO[dia.weather_code?.[0]] || '🌡️';
  const max = Math.round(dia.temperature_2m_max?.[0]), min = Math.round(dia.temperature_2m_min?.[0]);
  const chuva = dia.precipitation_probability_max?.[0];
  return [
    `🌡️ *Tempo hoje${nome ? ` em ${nome}` : ''}:* ${desc}`,
    `• Mín. ${min} °C · Máx. ${max} °C`,
    chuva != null ? `• Chance de chuva: ${chuva}%${chuva >= 60 ? ' ☂️ leve guarda-chuva' : ''}` : null,
  ].filter(Boolean).join('\n');
}

async function tempo() {
  const l = await lugar();
  if (!l) return '🌡️ Tempo: não sei a cidade. Ponha *ALERTA_CIDADE* no .env do bot.';
  const d = await buscar(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`);
  return textoTempo(d, l.nome) || '🌡️ A previsão do tempo não veio agora.';
}

// ---------- Dólar ----------
// Várias fontes grátis: se uma falhar (fora do ar, limite, mudou), tenta a próxima.
// AWESOMEAPI_TOKEN (opcional, grátis em awesomeapi.com.br) tira o cache e o limite da AwesomeAPI.
const FONTES_DOLAR = [
  {
    nome: 'AwesomeAPI',
    url: 'https://economia.awesomeapi.com.br/json/last/USD-BRL',
    headers: () => (env('AWESOMEAPI_TOKEN', '') ? { 'x-api-key': env('AWESOMEAPI_TOKEN', '') } : {}),
    ler: (j) => (j?.USDBRL?.bid ? { valor: Number(j.USDBRL.bid), pct: Number(j.USDBRL.pctChange) } : null),
  },
  {
    nome: 'ExchangeRate-API',
    url: 'https://open.er-api.com/v6/latest/USD',
    ler: (j) => (j?.rates?.BRL ? { valor: Number(j.rates.BRL) } : null),
  },
  {
    nome: 'Frankfurter',
    url: 'https://api.frankfurter.app/latest?from=USD&to=BRL',
    ler: (j) => (j?.rates?.BRL ? { valor: Number(j.rates.BRL) } : null),
  },
];

function textoDolar(j) {
  const c = j?.USDBRL ? FONTES_DOLAR[0].ler(j) : j;
  if (!c || !Number.isFinite(c.valor)) return null;
  const v = `💵 *Dólar:* R$ ${c.valor.toFixed(2).replace('.', ',')}`;
  if (!Number.isFinite(c.pct)) return v;
  const seta = c.pct > 0 ? '📈' : c.pct < 0 ? '📉' : '➖';
  return `${v} ${seta} ${c.pct > 0 ? '+' : ''}${c.pct.toFixed(2).replace('.', ',')}% (ontem)`;
}

/** Pede a cotação a uma fonte. Devolve { valor, pct? } ou lança o erro (com o código HTTP). */
async function cotacaoDe(f, ms = 10000) {
  const r = await fetch(f.url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'FicharioBot/1.0', accept: 'application/json', ...(f.headers ? f.headers() : {}) } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const c = f.ler(await r.json());
  if (!c || !Number.isFinite(c.valor)) throw new Error('resposta sem a cotação');
  return c;
}

async function dolar() {
  const erros = [];
  for (const f of FONTES_DOLAR) {
    try {
      return textoDolar(await cotacaoDe(f));
    } catch (err) {
      erros.push(`${f.nome}: ${motivo(err)}`);
    }
  }
  console.error('Dólar falhou em todas as fontes:', erros.join(' | '));
  return '💵 A cotação do dólar não veio agora.';
}

/** Motivo curto de um erro de rede (o fetch esconde o motivo real em err.cause). */
const CODIGOS = {
  ENOTFOUND: 'sem internet ou site não encontrado',
  EAI_AGAIN: 'sem internet (DNS)',
  ECONNREFUSED: 'conexão recusada',
  ECONNRESET: 'conexão cortada',
  ETIMEDOUT: 'não respondeu a tempo',
  UND_ERR_CONNECT_TIMEOUT: 'não respondeu a tempo',
  CERT_HAS_EXPIRED: 'certificado do site vencido',
};
function motivo(err) {
  const c = err?.cause;
  if (err?.name === 'TimeoutError') return 'não respondeu a tempo';
  const t = String(c?.code || c?.message || err?.message || err).slice(0, 100);
  return CODIGOS[t] ? `${CODIGOS[t]} (${t})` : t;
}

async function bomDia() {
  const partes = await Promise.all([tempo().catch(() => '🌡️ A previsão do tempo não veio agora.'), dolar().catch(() => '💵 A cotação do dólar não veio agora.')]);
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
  return `☀️ *Bom dia!* Hoje é ${hoje}.\n\n${partes.join('\n\n')}`;
}

// ---------- Carro ----------
/** O que está aberto no carro (lista vazia = tudo fechado e travado). */
function carroAberto(v, { sim, NOMES }) {
  const itens = [];
  if (v.doorLock != null && !sim(v.doorLock)) itens.push('destravado');
  for (const [k, x] of Object.entries(v.doorOpen || {})) if (sim(x)) itens.push(`porta ${NOMES[k] || k} aberta`);
  for (const [k, x] of Object.entries(v.windowOpen || {})) if (sim(x)) itens.push(`janela ${NOMES[k] || k} aberta`);
  if (sim(v.trunkOpen)) itens.push('porta-malas aberto');
  if (sim(v.hoodOpen)) itens.push('capô aberto');
  if (sim(v.sunroofOpen)) itens.push('teto solar aberto');
  return itens;
}

/** Compara com o que já avisou: só avisa quando muda (não repete a cada 15 min). */
function avisosDoCarro(v, antes, { limite, sim, NOMES }) {
  const lampada = v.tirePressureLamp || {};
  const pneu = Object.values(lampada).some((x) => sim(x));
  const agora = { aberto: carroAberto(v, { sim, NOMES }).join(', '), fuel: v.fuelLevel != null ? Number(v.fuelLevel) : null, pneu };
  const avisos = [];
  if (agora.aberto && agora.aberto !== antes.aberto) avisos.push(`🚗 ⚠️ *Carro aberto:* ${agora.aberto}.\nPara travar, responda *trava o carro*.`);
  const baixo = agora.fuel != null && agora.fuel < limite;
  const antesBaixo = antes.fuel != null && antes.fuel < limite;
  if (baixo && !antesBaixo) avisos.push(`🚗 ⛽ *Combustível baixo:* ${agora.fuel}%. Hora de abastecer.`);
  if (pneu && !antes.pneu) {
    const quais = { tirePressureWarningLampFrontLeft: 'dianteiro esquerdo', tirePressureWarningLampFrontRight: 'dianteiro direito', tirePressureWarningLampRearLeft: 'traseiro esquerdo', tirePressureWarningLampRearRight: 'traseiro direito' };
    const lista = Object.entries(quais).filter(([k]) => sim(lampada[k])).map(([, n]) => n);
    avisos.push(`🚗 🛞 *Pneu com pressão baixa*${lista.length ? `: ${lista.join(', ')}` : ''}. Calibre assim que puder.`);
  }
  return { avisos, agora };
}

// ---------- Notícias (RSS, grátis) ----------
const FEEDS_PADRAO = [
  ['🇧🇷🇺🇸 Comunidade brasileira', 'https://news.google.com/rss/search?q=(brasileiros+OR+brasileira)+(Boston+OR+Massachusetts)+when:2d&hl=pt-BR&gl=BR&ceid=BR:pt-419'],
  ['🏙️ Boston e região', 'https://news.google.com/rss/search?q=Boston+Massachusetts+when:1d&hl=en-US&gl=US&ceid=US:en'],
  ['🇧🇷 Brasil', 'https://g1.globo.com/rss/g1/'],
];
const desfazer = (t) => String(t || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
/** Títulos de um RSS (sem biblioteca). */
function titulosRss(xml, max = 3) {
  const itens = String(xml).match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  return itens.map((i) => desfazer((i.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1])).filter(Boolean).slice(0, max);
}
function feeds() {
  const s = env('ALERTA_NOTICIAS', '');
  if (!s) return FEEDS_PADRAO;
  return s.split(';').map((x) => x.split('|').map((y) => y.trim())).filter(([n, u]) => n && u);
}
async function noticias() {
  const partes = await Promise.all(feeds().map(async ([nome, url]) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'Mozilla/5.0' } });
      const t = titulosRss(await r.text());
      return t.length ? `*${nome}*\n${t.map((x) => `• ${x}`).join('\n')}` : null;
    } catch { return null; }
  }));
  const ok = partes.filter(Boolean);
  return ok.length ? `📰 *Notícias*\n\n${ok.join('\n\n')}` : '📰 As notícias não vieram agora.';
}

// ---------- Resumo da noite ----------
async function resumoNoite() {
  const linhas = ['🌙 *Resumo da noite*'];
  try {
    const carro = require('./casa/carro');
    if (carro.configurado()) {
      const v = await carro.estadoGuardado();
      const aberto = carroAberto(v, carro);
      linhas.push(aberto.length ? `🚗 ⚠️ Carro: ${aberto.join(', ')}. Responda *trava o carro*.` : '🚗 Carro travado e fechado ✅');
      if (v.fuelLevel != null) linhas.push(`⛽ Combustível: ${v.fuelLevel}%`);
    }
  } catch { linhas.push('🚗 Não consegui ver o carro agora.'); }
  try {
    const hue = require('./casa/hue');
    if (hue.configurado()) {
      const { grupos } = await hue.lugares();
      const acesas = grupos.filter((g) => g.ligada).map((g) => g.name);
      linhas.push(acesas.length ? `💡 Luzes acesas: ${acesas.join(', ')}. Para apagar: *apaga tudo*` : '💡 Luzes apagadas ✅');
    }
  } catch { linhas.push('💡 Não consegui ver as luzes agora.'); }
  try {
    const tv = require('./casa/tv');
    const ip = require('./casa/config').ler().tv?.ip;
    if (tv.configurado() && ip) linhas.push((await tv.ligada(ip)) ? '📺 TV ligada. Para desligar: *desliga a tv*' : '📺 TV desligada ✅');
  } catch {}
  return `${linhas.join('\n')}\n\n${await noticias()}`;
}

// ---------- Revisão do carro ----------
const config = () => require('./casa/config');
const INTERVALO_REVISAO = () => Number(env('ALERTA_REVISAO_MILHAS', '7500'));
const mi = (x) => `${Math.round(x).toLocaleString('pt-BR')} mi (${Math.round(x * 1.609).toLocaleString('pt-BR')} km)`;
/** "!carro revisão", "!carro revisão feita", "!carro revisão 45000". */
async function revisao(arg) {
  const carro = require('./casa/carro');
  const atual = await carro.odometroMilhas().catch(() => null);
  const c = config().ler().carro || {};
  const t = String(arg || '');
  const numero = Number((t.match(/\d[\d.,]*/) || [''])[0].replace(/[.,]/g, ''));
  if (/feita|fiz|pronta|ok/.test(t) || numero) {
    const proxima = numero || (atual != null ? atual + INTERVALO_REVISAO() : null);
    if (!proxima) return '🔧 Não consegui ler o hodômetro agora. Mande *!carro revisão 45000* com a quilometragem (em milhas) da próxima.';
    config().salvar({ carro: { ...c, proximaRevisao: proxima, avisouRevisao: null } });
    return `🔧 Anotado! Próxima revisão em ${mi(proxima)}.`;
  }
  if (!c.proximaRevisao) return `🔧 Ainda não sei quando foi a última revisão. Quando fizer, mande *revisão feita* (a próxima fica ${mi(INTERVALO_REVISAO())} depois) ou *!carro revisão 45000*.`;
  const falta = atual != null ? c.proximaRevisao - atual : null;
  return `🔧 Próxima revisão em ${mi(c.proximaRevisao)}${falta != null ? (falta > 0 ? ` (faltam ${mi(falta)})` : ' (*já passou!*)') : ''}.`;
}
async function avisoRevisao() {
  const c = config().ler().carro || {};
  if (!c.proximaRevisao) return null;
  const atual = await require('./casa/carro').odometroMilhas().catch(() => null);
  if (atual == null || c.proximaRevisao - atual > 300) return null;
  const semana = 7 * 864e5;
  if (c.avisouRevisao && Date.now() - c.avisouRevisao < semana) return null; // no máximo 1 vez por semana
  config().salvar({ carro: { ...c, avisouRevisao: Date.now() } });
  const falta = c.proximaRevisao - atual;
  return `🔧 *Revisão do carro* ${falta > 0 ? `daqui a ${mi(falta)}` : 'já passou'}. Depois de fazer, mande *revisão feita*.`;
}

// ---------- Bot fora do ar ----------
const path = require('path');
const fs = require('fs');
const ARQ_SINAL = path.join(__dirname, '..', 'sinal-do-bot.json');
const quando = (ms) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Lê o último sinal de vida e diz se o bot ficou fora mais de 5 minutos. */
function voltouDepoisDe(agora = Date.now(), arquivo = ARQ_SINAL) {
  let ultimo = null;
  try { ultimo = JSON.parse(fs.readFileSync(arquivo, 'utf8')).ultimo; } catch {}
  return ultimo && agora - ultimo > 5 * 60000 ? `🤖 Voltei! Fiquei fora do ar de ${quando(ultimo)} até ${quando(agora)}.` : null;
}
function darSinal(arquivo = ARQ_SINAL) {
  try { fs.writeFileSync(arquivo, JSON.stringify({ ultimo: Date.now() })); } catch {}
  const url = env('ALERTA_PING_URL', '');
  if (url) fetch(url, { signal: AbortSignal.timeout(10000) }).catch(() => {});
}

// ---------- Agenda ----------
const minutos = (hm) => { const [a, b] = hm.split(':').map(Number); return a * 60 + b; };
/** Qual horário da lista está "na hora" agora (até 10 min depois, caso o PC tenha travado um pouco). */
const naHora = (lista, d) => lista.find((hm) => { const x = d.getHours() * 60 + d.getMinutes() - minutos(hm); return x >= 0 && x < 10; }) || null;
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const lerHoras = (s) => String(s || '').split(/[,;\s]+/).filter(Boolean).map((h) => (h.includes(':') ? h.padStart(5, '0') : `${String(Number(h)).padStart(2, '0')}:00`));

// ---------- Fotos guardadas no PC ----------
// As fotos automáticas das câmeras ficam também no PC: cameras/fotos/AAAA-MM-DD/14h00-Living Room.jpg.
// CAMERA_FOTOS_DIAS (padrão 30) apaga as mais velhas; 0 = não guarda.
const pastaCameras = () => process.env.CAMERA_PASTA || path.join(__dirname, '..', 'cameras');
function guardarFoto(p, d = new Date(), base = pastaCameras()) {
  if (Number(env('CAMERA_FOTOS_DIAS', '30')) <= 0 || !p?.image) return null;
  const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const nome = String(p.caption || 'camera').replace(/^📷\s*/, '').replace(/\s*agora$/, '').replace(/[^\w\- ]+/g, '').trim() || 'camera';
  const pasta = path.join(base, 'fotos', dia);
  try {
    fs.mkdirSync(pasta, { recursive: true });
    const arq = path.join(pasta, `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}-${nome}.jpg`);
    fs.writeFileSync(arq, p.image);
    return arq;
  } catch { return null; }
}
/** Apaga as pastas de dias mais velhas que CAMERA_FOTOS_DIAS. */
function limparFotos(agora = Date.now(), base = pastaCameras()) {
  const dias = Number(env('CAMERA_FOTOS_DIAS', '30'));
  if (dias <= 0) return 0;
  let n = 0;
  try {
    for (const d of fs.readdirSync(path.join(base, 'fotos'))) {
      const t = Date.parse(`${d}T00:00:00`);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && agora - t > (dias + 1) * 86400000) {
        fs.rmSync(path.join(base, 'fotos', d), { recursive: true, force: true });
        n++;
      }
    }
  } catch {}
  return n;
}

/** Quando cada alerta rodou pela última vez (para o !diagnostico). */
const historico = {};
const marcar = (k, ok = true) => { historico[k] = { quando: Date.now(), ok }; };

function iniciar(avisar) {
  if (env('ALERTAS', '1') === '0') return null;
  historico.ligado = Date.now();
  const BOM_DIA = lerHoras(env('ALERTA_BOM_DIA', '06:00'));
  const FOTOS = lerHoras(env('ALERTA_FOTOS_HORAS', '8,11,14,17,20'));
  const CARRO_MIN = Number(env('ALERTA_CARRO_MIN', '15'));
  const NOITE = lerHoras(env('ALERTA_NOITE', '22:00'));
  let ultimoSinal = 0;
  const voltou = voltouDepoisDe();
  if (voltou) setTimeout(() => avisar(voltou).catch(() => {}), 15000);
  const LIMITE = Number(env('ALERTA_COMBUSTIVEL', '33'));
  const feitos = new Set(); // "06:00b Sat Dec 06 2026": cada alerta uma vez por dia
  let carroAntes = null;
  let ultimoCarro = 0;

  const vez = async () => {
    const d = new Date();
    const chave = (h) => `${h} ${d.toDateString()}`;
    const h = hhmm(d);
    try {
      const bd = naHora(BOM_DIA, d);
      if (bd && !feitos.has(chave(bd + 'b'))) {
        feitos.add(chave(bd + 'b'));
        await avisar(await bomDia());
        marcar('bomDia');
      }
      const ft = naHora(FOTOS, d);
      if (ft && !feitos.has(chave(ft + 'f'))) {
        feitos.add(chave(ft + 'f'));
        const blink = require('./casa/blink');
        if (blink.configurado()) {
          const r = await blink.mandar('foto todas').catch((e) => `📷 As câmeras não mandaram foto agora (${e.message}).`);
          for (const p of Array.isArray(r) ? r : [r]) {
            if (typeof p !== 'string') guardarFoto(p, d);
            await avisar(typeof p === 'string' ? p : { ...p, caption: `🕒 ${h} · ${p.caption || ''}` });
          }
          limparFotos();
          marcar('fotos', Array.isArray(r) || typeof r !== 'string');
        }
      }
      const nt = naHora(NOITE, d);
      if (nt && !feitos.has(chave(nt + 'n'))) {
        feitos.add(chave(nt + 'n'));
        await avisar(await resumoNoite());
        marcar('noite');
      }
      if (Date.now() - ultimoSinal >= 5 * 60000) { ultimoSinal = Date.now(); darSinal(); }
      if (CARRO_MIN > 0 && Date.now() - ultimoCarro >= CARRO_MIN * 60000) {
        ultimoCarro = Date.now();
        const carro = require('./casa/carro');
        if (carro.configurado()) {
          const v = await carro.estadoGuardado().catch(() => null);
          marcar('carro', Boolean(v && Object.keys(v).length));
          if (v && Object.keys(v).length) {
            // Na primeira vez só guarda o estado (não avisa o que já estava assim quando o bot ligou)…
            // …a não ser que já esteja aberto ou com pouco combustível: aí avisa uma vez.
            const r = avisosDoCarro(v, carroAntes || { aberto: '', fuel: null, pneu: false }, { limite: LIMITE, sim: carro.sim, NOMES: carro.NOMES });
            carroAntes = r.agora;
            for (const a of r.avisos) await avisar(a);
            const rev = await avisoRevisao().catch(() => null);
            if (rev) await avisar(rev);
          }
        }
      }
    } catch (err) {
      console.error('Alertas:', err.message);
    }
    if (feitos.size > 200) feitos.clear();
  };
  setTimeout(vez, 30000);
  return setInterval(vez, 60000);
}

module.exports = { pastaCameras, guardarFoto, limparFotos, historico, FONTES_DOLAR, cotacaoDe, motivo, feeds, lugar, iniciar, bomDia, resumoNoite, noticias, titulosRss, revisao, voltouDepoisDe, darSinal, tempo, dolar, textoTempo, textoDolar, carroAberto, avisosDoCarro, lerHoras, naHora };
