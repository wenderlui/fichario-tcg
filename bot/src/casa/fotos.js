// Fotos antigas das câmeras, guardadas no PC pelos alertas (cameras/fotos/AAAA-MM-DD/14h00-Living Room.jpg).
// "foto da sala de ontem às 14h", "fotos de anteontem", "foto do quarto 10/12 de manhã", "foto da sala das 8h".
const fs = require('fs');
const path = require('path');
const { semAcento } = require('./util');

const MAX = 12; // fotos por pedido
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const RE_SEMANA = new RegExp(`\\b(?:de|da|do|na|no)\\s+(?:ultim[ao]\\s+)?(${SEMANA.join('|')})(?:[ -]feira)?\\b`);
const pasta = () => path.join(require('../alertas').pastaCameras(), 'fotos');
const dois = (n) => String(n).padStart(2, '0');
const chaveDia = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const diaCurto = (dia) => `${dia.slice(8)}/${dia.slice(5, 7)}`;

/** Frase → { dia: 'AAAA-MM-DD', minuto, periodo, resto } ou null quando o pedido é de foto de agora. */
function entenderData(texto, agora = new Date()) {
  let t = ` ${semAcento(texto).replace(/[?!.,;]+/g, ' ').replace(/\s+/g, ' ')} `;
  const pegar = (re) => { const m = t.match(re); if (m) t = t.replace(m[0], ' '); return m; };
  const diasAtras = (n) => new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - n);
  let d = null;
  let hoje = false;
  let m;
  if (pegar(/\b(?:anteontem|antes de ontem)\b/)) d = diasAtras(2);
  else if (pegar(/\bontem\b/)) d = diasAtras(1);
  else if (pegar(/\bhoje\b/)) { d = diasAtras(0); hoje = true; }
  else if ((m = pegar(/\b(?:ha\s+)?(\d{1,2})\s+dias?\s+atras\b/) || pegar(/\bha\s+(\d{1,2})\s+dias?\b/))) d = diasAtras(Number(m[1]));
  else if ((m = pegar(/\b(?:dia\s+)?(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/))) {
    d = new Date(agora.getFullYear(), Number(m[2]) - 1, Number(m[1]));
    if (d > agora) d.setFullYear(d.getFullYear() - 1);
  } else if ((m = pegar(/\bdia\s+(\d{1,2})\b/))) {
    d = new Date(agora.getFullYear(), agora.getMonth(), Number(m[1]));
    if (d > agora) d = new Date(agora.getFullYear(), agora.getMonth() - 1, Number(m[1]));
  } else if ((m = pegar(RE_SEMANA))) d = diasAtras(((agora.getDay() - SEMANA.indexOf(m[1]) + 7) % 7) || 7);

  let minuto = null;
  if (pegar(/\b(?:ao\s+)?meio[ -]dia\b/)) minuto = 12 * 60;
  else if ((m = pegar(/\b(?:as|das|pelas|umas)\s+(\d{1,2})(?:\s*(?:horas?|hs?|:)\s*(\d{2})?|\s+(\d{2}))?\b/) || pegar(/\b(\d{1,2})\s*(?:horas?|hs?|:)\s*(\d{2})?\b/))) {
    let h = Number(m[1]);
    if (h < 12 && /\b(?:da|de|a)\s+(?:tarde|noite)\b/.test(t)) h += 12;
    const min = Number(m[2] || m[3] || 0);
    if (h < 24 && min < 60) minuto = h * 60 + min;
  }
  const p = pegar(/\b(?:da|de|pela|a|na|no)\s+(manha|tarde|noite)\b/);
  const periodo = minuto == null && p ? p[1] : null;

  if (!d && minuto == null) return null;
  if (hoje && minuto == null && !periodo && !/\bfotos\b/.test(t)) return null; // "foto da sala hoje" é a de agora
  if (!d) d = diasAtras(minuto <= agora.getHours() * 60 + agora.getMinutes() ? 0 : 1); // só a hora: a última vez que foi essa hora
  const resto = t.replace(/\b(a|o|as|os|da|do|das|dos|na|no|de|e|uma|um|me|manda|mande|mostra|mostrar|ver|veja|quero|queria|pode|pra|para|por favor|fotos?|imagem|imagens|cameras?|cam|blink|todas?)\b/g, (x) => (x === 'e' ? 'e' : ' ')).replace(/\s+/g, ' ').replace(/^(e )+|( e)+$/g, '').trim();
  return { dia: chaveDia(d), minuto, periodo, resto: resto === 'e' ? '' : resto };
}

/** As fotos guardadas de um dia: [{ name, minuto, arquivo }]. */
function doDia(dia, base = pasta()) {
  try {
    return fs.readdirSync(path.join(base, dia)).map((f) => {
      const m = f.match(/^(\d{2})h(\d{2})-(.+)\.jpg$/i);
      return m && { name: m[3], minuto: Number(m[1]) * 60 + Number(m[2]), arquivo: path.join(base, dia, f) };
    }).filter(Boolean).sort((a, b) => a.minuto - b.minuto || a.name.localeCompare(b.name));
  } catch { return []; }
}
function dias(base = pasta()) {
  try { return fs.readdirSync(base).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && doDia(d, base).length).sort(); } catch { return []; }
}

const NO_PERIODO = { manha: (m) => m < 720, tarde: (m) => m >= 720 && m < 1080, noite: (m) => m >= 1080 };

/** Responde um pedido de foto antiga, ou null se o pedido não fala de outro dia ou hora. */
function buscar(texto, { agora = new Date(), base = pasta() } = {}) {
  const q = entenderData(texto, agora);
  if (!q) return null;
  let fotos = doDia(q.dia, base);
  if (!fotos.length) {
    const tem = dias(base);
    return `📷 Não tenho fotos guardadas de ${diaCurto(q.dia)}.${tem.length ? ` Tenho destes dias: ${tem.map(diaCurto).join(', ')}.` : ''}`;
  }
  if (q.resto) {
    const { acharCameras, apelidos } = require('./blink');
    const nomes = [...new Set(fotos.map((f) => f.name))].map((name) => ({ name }));
    const achadas = acharCameras(nomes, q.resto).map((c) => c.name);
    if (achadas.length) fotos = fotos.filter((f) => achadas.includes(f.name));
    else if (Object.keys(apelidos()).some((a) => new RegExp(`\\b${a}s?\\b`).test(q.resto))) {
      return `📷 Não tenho foto dessa câmera em ${diaCurto(q.dia)}. Tenho de: ${nomes.map((c) => c.name).join(', ')}.`;
    }
  }
  if (q.periodo) {
    fotos = fotos.filter((f) => NO_PERIODO[q.periodo](f.minuto));
    if (!fotos.length) return `📷 Não tenho foto desse horário em ${diaCurto(q.dia)}.`;
  }
  if (q.minuto != null) {
    // A mais perto da hora pedida, uma por câmera
    const perto = new Map();
    for (const f of fotos) {
      const a = perto.get(f.name);
      if (!a || Math.abs(f.minuto - q.minuto) < Math.abs(a.minuto - q.minuto)) perto.set(f.name, f);
    }
    fotos = [...perto.values()];
  }
  return fotos.slice(0, MAX).map((f) => ({
    image: fs.readFileSync(f.arquivo),
    caption: `📷 ${f.name} · ${diaCurto(q.dia)} às ${dois(Math.floor(f.minuto / 60))}h${dois(f.minuto % 60)}`,
  }));
}

module.exports = { entenderData, buscar, doDia, dias };
