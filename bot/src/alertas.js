// Alertas automáticos, só no privado dos donos (CASA_NUMEROS). Nada aqui usa o Claude.
//  • Bom dia (ALERTA_BOM_DIA, padrão 06:00): previsão do tempo (Open-Meteo, grátis) e dólar (AwesomeAPI, grátis).
//  • Fotos das câmeras nas horas de ALERTA_FOTOS_HORAS (padrão 8,11,14,17,20).
//  • Carro: aviso quando ficar destravado/aberto ou o combustível cair abaixo de ALERTA_COMBUSTIVEL (padrão 33%).
//    Usa o último estado que o carro mandou (não acorda o carro). Confere a cada ALERTA_CARRO_MIN minutos (padrão 15).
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
function textoDolar(j) {
  const u = j?.USDBRL;
  if (!u) return null;
  const v = Number(u.bid);
  const pct = Number(u.pctChange);
  const seta = pct > 0 ? '📈' : pct < 0 ? '📉' : '➖';
  return `💵 *Dólar:* R$ ${v.toFixed(2).replace('.', ',')} ${seta} ${pct > 0 ? '+' : ''}${pct.toFixed(2).replace('.', ',')}% (ontem)`;
}
async function dolar() {
  return textoDolar(await buscar('https://economia.awesomeapi.com.br/json/last/USD-BRL')) || '💵 A cotação do dólar não veio agora.';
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
  const agora = { aberto: carroAberto(v, { sim, NOMES }).join(', '), fuel: v.fuelLevel != null ? Number(v.fuelLevel) : null };
  const avisos = [];
  if (agora.aberto && agora.aberto !== antes.aberto) avisos.push(`🚗 ⚠️ *Carro aberto:* ${agora.aberto}.\nPara travar, responda *trava o carro*.`);
  const baixo = agora.fuel != null && agora.fuel < limite;
  const antesBaixo = antes.fuel != null && antes.fuel < limite;
  if (baixo && !antesBaixo) avisos.push(`🚗 ⛽ *Combustível baixo:* ${agora.fuel}%. Hora de abastecer.`);
  return { avisos, agora };
}

// ---------- Agenda ----------
const minutos = (hm) => { const [a, b] = hm.split(':').map(Number); return a * 60 + b; };
/** Qual horário da lista está "na hora" agora (até 10 min depois, caso o PC tenha travado um pouco). */
const naHora = (lista, d) => lista.find((hm) => { const x = d.getHours() * 60 + d.getMinutes() - minutos(hm); return x >= 0 && x < 10; }) || null;
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const lerHoras = (s) => String(s || '').split(/[,;\s]+/).filter(Boolean).map((h) => (h.includes(':') ? h.padStart(5, '0') : `${String(Number(h)).padStart(2, '0')}:00`));

function iniciar(avisar) {
  if (env('ALERTAS', '1') === '0') return null;
  const BOM_DIA = lerHoras(env('ALERTA_BOM_DIA', '06:00'));
  const FOTOS = lerHoras(env('ALERTA_FOTOS_HORAS', '8,11,14,17,20'));
  const CARRO_MIN = Number(env('ALERTA_CARRO_MIN', '15'));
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
      }
      const ft = naHora(FOTOS, d);
      if (ft && !feitos.has(chave(ft + 'f'))) {
        feitos.add(chave(ft + 'f'));
        const blink = require('./casa/blink');
        if (blink.configurado()) {
          const r = await blink.mandar('foto todas').catch((e) => `📷 As câmeras não mandaram foto agora (${e.message}).`);
          for (const p of Array.isArray(r) ? r : [r]) await avisar(typeof p === 'string' ? p : { ...p, caption: `🕒 ${h} · ${p.caption || ''}` });
        }
      }
      if (CARRO_MIN > 0 && Date.now() - ultimoCarro >= CARRO_MIN * 60000) {
        ultimoCarro = Date.now();
        const carro = require('./casa/carro');
        if (carro.configurado()) {
          const v = await carro.estadoGuardado().catch(() => null);
          if (v && Object.keys(v).length) {
            // Na primeira vez só guarda o estado (não avisa o que já estava assim quando o bot ligou)…
            // …a não ser que já esteja aberto ou com pouco combustível: aí avisa uma vez.
            const r = avisosDoCarro(v, carroAntes || { aberto: '', fuel: null }, { limite: LIMITE, sim: carro.sim, NOMES: carro.NOMES });
            carroAntes = r.agora;
            for (const a of r.avisos) await avisar(a);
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

module.exports = { iniciar, bomDia, tempo, dolar, textoTempo, textoDolar, carroAberto, avisosDoCarro, lerHoras, naHora };
