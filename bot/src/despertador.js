// Despertador: os donos (CASA_NUMEROS) marcam um horário e o bot acorda a pessoa.
//  • Só os números de CASA_NUMEROS criam, veem e cancelam, e só no privado com o bot.
//  • Só toca para os próprios donos (quem marcou, ou o outro dono pelo nome de PESSOAS_NOMES).
//  • Como acorda (DESPERTADOR_MODO no .env):
//      whatsapp = mensagem + áudio a cada minuto até a pessoa responder "acordei" (grátis)
//      ligacao  = ligação telefônica de verdade pelo Twilio (TWILIO_SID, TWILIO_TOKEN, TWILIO_NUMERO)
//      ambos    = começa pelo WhatsApp e, se ninguém responder em DESPERTADOR_LIGAR_APOS_MIN, liga pelo Twilio
//    O WhatsApp do bot (Baileys) não consegue iniciar chamada de voz, por isso a ligação é pelo Twilio.
// A parte de entender frases e calcular horários é pura, para testar com `npm test`.
const fs = require('fs');
const path = require('path');
const { semAcento } = require('./casa/util');

const ARQUIVO = process.env.DESPERTADOR_ARQUIVO || path.join(__dirname, '..', 'despertadores.json');
const MAX_POR_PESSOA = 10;
const PERDIDO_MIN = 30; // se o PC ficou desligado e passou disso da hora, não toca (avisa)

const num = (v, padrao) => (Number.isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : padrao);
function config(env = process.env) {
  const twilio = Boolean(env.TWILIO_SID && env.TWILIO_TOKEN && env.TWILIO_NUMERO);
  let modo = semAcento(env.DESPERTADOR_MODO || '').replace(/[^a-z]/g, '');
  if (!['whatsapp', 'ligacao', 'ambos'].includes(modo)) modo = twilio ? 'ambos' : 'whatsapp';
  if (modo !== 'whatsapp' && !twilio) modo = 'whatsapp'; // sem Twilio configurado, não tem como ligar
  return {
    modo,
    twilio,
    repetirMin: Math.max(1, num(env.DESPERTADOR_REPETIR_MIN, 1)), // de quanto em quanto tempo insiste no WhatsApp
    vezes: Math.max(1, num(env.DESPERTADOR_VEZES, 10)), // quantas vezes insiste no WhatsApp
    ligarAposMin: Math.max(0, num(env.DESPERTADOR_LIGAR_APOS_MIN, 3)), // modo ambos: espera antes de ligar
    ligacoes: Math.max(1, num(env.DESPERTADOR_LIGACOES, 3)), // quantas ligações no máximo
    entreLigacoesMin: Math.max(1, num(env.DESPERTADOR_ENTRE_LIGACOES_MIN, 3)),
    sonecaMin: Math.max(1, num(env.DESPERTADOR_SONECA_MIN, 9)),
  };
}

// ---------- entender a frase ----------
const PALAVRA = '(?:despertador|alarme|acordar)';
const DIAS = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };

/** "6", "6:30", "6h30", "06h", "18:05", "meio-dia", "meia-noite" (+ "da tarde/noite") → { hora, minuto } ou null */
function lerHora(t) {
  if (/\bmei[ao][\s-]?dia\b/.test(t)) return { hora: 12, minuto: /\be meia\b/.test(t) ? 30 : 0 };
  if (/\bmeia[\s-]?noite\b/.test(t)) return { hora: 0, minuto: /\be meia\b/.test(t) ? 30 : 0 };
  const m = /(?:^|[^\d:])(\d{1,2})(?:\s*(?::|h|horas?)\s*(\d{2})?)?(?:\s*(?:min|minutos))?(?:\s*(?:e\s+(meia|\d{1,2})))?(?:\s*(am|pm|da manha|da tarde|da noite|da madrugada))?(?=$|[^\d])/.exec(t);
  if (!m) return null;
  let hora = Number(m[1]);
  let minuto = m[2] != null ? Number(m[2]) : m[3] === 'meia' ? 30 : m[3] != null ? Number(m[3]) : 0;
  const periodo = m[4];
  if ((periodo === 'pm' || periodo === 'da tarde' || periodo === 'da noite') && hora < 12) hora += 12;
  if (periodo === 'am' && hora === 12) hora = 0;
  if (hora > 23 || minuto > 59) return null;
  return { hora, minuto };
}

/**
 * Frase → pedido do despertador, ou null se não for sobre despertador.
 *   "!despertador 6:30", "me acorda às 6h30", "alarme amanhã 7h", "me acorda todo dia às 6",
 *   "despertador dias úteis 6:15", "me acorda daqui a 20 minutos", "acorda a Rafaela às 7",
 *   "!despertador" / "meus despertadores" → listar; "cancela o despertador 2" / "!despertador cancelar todos"
 *   "acordei" / "parar" → parar o que está tocando; "soneca" → mais 9 minutos
 */
function entender(frase, nomes = []) {
  const t = semAcento(frase).replace(/^!\s*/, '').replace(/[?!.,]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (/^(acordei|ja acordei|to acordad[oa]|estou acordad[oa]|para(r)?( o (despertador|alarme))?|desliga( o (despertador|alarme))?|ok acordei)$/.test(t)) return { acao: 'acordei' };
  if (/^(soneca|mais (5|cinco|10|dez) minutos|so mais um pouco)$/.test(t)) return { acao: 'soneca' };

  const ehComando = new RegExp(`^${PALAVRA}s?\\b`).test(t) || /^(despertadores|alarmes)\b/.test(t);
  const inicio = t.replace(/^(?:(?:todo dia|todos os dias|amanha|hoje|dias uteis|de segunda a sexta)(?: as| a)?\s+)+/, '');
  const pedeAcordar = /^(me )?(acorda|acorde|desperta|desperte)\b/.test(inicio) || /^me (liga|ligue)\b/.test(inicio);
  const listar = /^(meus |quais |ver |lista(r)? (os )?)?(despertadores|alarmes)$/.test(t) || new RegExp(`^${PALAVRA}s?( lista(r)?| ver)?$`).test(t);
  if (listar) return { acao: 'listar' };

  const cancela = new RegExp(`^(cancela(r)?|apaga(r)?|remove(r)?|tira(r)?|desativa(r)?)( o| os| a| as| meu| meus)? ${PALAVRA}s?\\b|^${PALAVRA}s? (cancela(r)?|apaga(r)?|remove(r)?)\\b`).test(t);
  if (cancela) {
    if (/\btodos\b/.test(t)) return { acao: 'cancelar', qual: 'todos' };
    const n = /\b(\d{1,2})\b/.exec(t);
    return { acao: 'cancelar', qual: n ? Number(n[1]) : null };
  }
  if (!ehComando && !pedeAcordar) return null;

  // Para quem: "acorda a Rafaela", "despertador para o Wender"
  let para = null;
  for (const nome of nomes) {
    const n = semAcento(nome);
    if (n && new RegExp(`\\b(?:a|o|pra|para|da|do)\\s+${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t)) { para = nome; break; }
  }

  // "daqui a 20 minutos", "em 1 hora"
  const rel = /\b(?:daqui a|daqui|em|dentro de)\s+(\d{1,3}|uma|um|meia)\s*(min|minutos?|h|horas?)\b/.exec(t);
  if (rel) {
    const q = rel[1] === 'meia' ? 30 : /^um/.test(rel[1]) ? 1 : Number(rel[1]);
    const minutos = rel[1] === 'meia' ? 30 : /^h/.test(rel[2]) ? q * 60 : q;
    if (minutos < 1 || minutos > 24 * 60) return { acao: 'erro', motivo: 'tempo' };
    return { acao: 'criar', daquiMin: minutos, repetir: 'uma', para };
  }

  let repetir = 'uma';
  if (/\b(dias? uteis|de segunda a sexta|seg(unda)? a sex(ta)?)\b/.test(t)) repetir = 'uteis';
  else if (/\b(todo dia|todos os dias|diariamente|sempre)\b/.test(t)) repetir = 'diario';
  let dia = null;
  if (/\bamanha\b/.test(t)) dia = 'amanha';
  else if (/\bhoje\b/.test(t)) dia = 'hoje';
  else {
    for (const [nome, d] of Object.entries(DIAS)) if (new RegExp(`\\b${nome}(-feira)?\\b`).test(t)) { dia = d; break; }
  }

  // A hora vem depois do nome do pedido (tira "sexta" de "sexta-feira me acorda…" que é o nome do bot)
  const semDia = t.replace(/\b(amanha|hoje|domingo|segunda|terca|quarta|quinta|sexta|sabado)(-feira)?\b/g, ' ');
  const hora = lerHora(semDia);
  if (!hora) return ehComando || pedeAcordar ? { acao: 'erro', motivo: 'hora' } : null;
  return { acao: 'criar', ...hora, repetir, dia, para };
}

// ---------- horários ----------
/** Próxima vez que o alarme toca, depois de `agora` (horário do PC). */
function proximo(a, agora = Date.now()) {
  const base = new Date(agora);
  for (let i = 0; i < 8; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, a.hora, a.minuto, 0, 0);
    if (d.getTime() <= agora) continue;
    if (i === 0 && a.dia === 'amanha') continue;
    if (typeof a.dia === 'number' && d.getDay() !== a.dia) continue;
    if (a.repetir === 'uteis' && (d.getDay() === 0 || d.getDay() === 6)) continue;
    return d.getTime();
  }
  return null;
}

const DOIS = (n) => String(n).padStart(2, '0');
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
function descrever(a, agora = Date.now()) {
  const d = new Date(a.quando);
  const hoje = new Date(agora);
  const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
  const mesmoDia = (x, y) => x.toDateString() === y.toDateString();
  const dia = mesmoDia(d, hoje) ? 'hoje' : mesmoDia(d, amanha) ? 'amanhã' : `${SEMANA[d.getDay()]} (${DOIS(d.getDate())}/${DOIS(d.getMonth() + 1)})`;
  const rep = a.repetir === 'diario' ? ', todo dia' : a.repetir === 'uteis' ? ', dias úteis' : '';
  return `${DOIS(d.getHours())}:${DOIS(d.getMinutes())} ${dia}${rep}${a.nomePara ? ` para ${a.nomePara}` : ''}`;
}

// ---------- lista guardada em arquivo (sobrevive a reiniciar o bot) ----------
function carregar(arquivo = ARQUIVO) {
  try { const l = JSON.parse(fs.readFileSync(arquivo, 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; }
}
function salvar(lista, arquivo = ARQUIVO) {
  try { fs.writeFileSync(arquivo, JSON.stringify(lista, null, 2)); } catch (e) { console.error('Não consegui salvar os despertadores:', e.message); }
}

/**
 * Cria a "agenda" de despertadores. Tudo que é WhatsApp/Twilio entra por `acoes`:
 *   acoes.enviar(numero, conteudo)   → manda mensagem no privado
 *   acoes.audio(texto)               → conteúdo de mensagem de voz (ou null)
 *   acoes.ligar(numero, texto)       → liga pelo Twilio
 */
function criarAgenda({ arquivo = ARQUIVO, env = process.env, agora = () => Date.now() } = {}) {
  let lista = carregar(arquivo);
  const tocando = new Map(); // numero -> { alarme, inicio, mensagens, ligacoes, ultimaMsg, ultimaLigacao }
  const guardar = () => salvar(lista, arquivo);
  const proximoId = () => lista.reduce((m, a) => Math.max(m, a.id), 0) + 1;

  function criar(pedido, { dono, para, nomePara }) {
    if (lista.filter((a) => a.dono === dono).length >= MAX_POR_PESSOA) return { erro: `Você já tem ${MAX_POR_PESSOA} despertadores. Cancele algum antes.` };
    const a = { id: proximoId(), dono, para, nomePara: nomePara || null, repetir: pedido.repetir || 'uma', dia: pedido.dia ?? null };
    if (pedido.daquiMin) {
      const q = new Date(agora() + pedido.daquiMin * 60000);
      Object.assign(a, { hora: q.getHours(), minuto: q.getMinutes(), quando: q.getTime() });
    } else {
      Object.assign(a, { hora: pedido.hora, minuto: pedido.minuto });
      a.quando = proximo(a, agora());
      if (!a.quando) return { erro: 'Não achei esse dia.' };
      if (typeof a.dia !== 'number') a.dia = null; // "hoje"/"amanhã" só valem para a primeira vez
    }
    lista.push(a);
    guardar();
    return { alarme: a };
  }

  /** Os despertadores que essa pessoa pode ver: os que ela marcou e os que tocam para ela. */
  const meus = (numero) => lista.filter((a) => a.dono === numero || a.para === numero).sort((x, y) => x.quando - y.quando);

  function cancelar(numero, qual) {
    const m = meus(numero);
    if (!m.length) return { texto: '⏰ Você não tem despertador marcado.' };
    let saem;
    if (qual === 'todos') saem = m;
    else if (qual == null) {
      if (m.length > 1) return { texto: `⏰ Qual? Mande *cancelar despertador N*:\n${listaTexto(numero)}` };
      saem = m;
    } else {
      const a = m[qual - 1];
      if (!a) return { texto: `⏰ Não tem o despertador ${qual}.\n${listaTexto(numero)}` };
      saem = [a];
    }
    const ids = new Set(saem.map((a) => a.id));
    lista = lista.filter((a) => !ids.has(a.id));
    guardar();
    return { texto: saem.length === 1 ? `🗑️ Cancelei o despertador das ${descrever(saem[0], agora())}.` : `🗑️ Cancelei ${saem.length} despertadores.` };
  }

  function listaTexto(numero) {
    const m = meus(numero);
    if (!m.length) return '⏰ Nenhum despertador marcado. Ex.: *me acorda às 6:30* ou *!despertador todo dia 6h*.';
    return m.map((a, i) => `${i + 1}. ${descrever(a, agora())}`).join('\n');
  }

  /** Depois de tocar: o que repete vai para a próxima vez, o resto sai da lista. */
  function concluir(a) {
    if (a.repetir === 'uma') lista = lista.filter((x) => x.id !== a.id);
    else a.quando = proximo(a, Math.max(agora(), a.quando));
    guardar();
  }

  /** A pessoa respondeu: para de tocar. */
  function parar(numero) {
    const t = tocando.get(numero);
    if (!t) return false;
    tocando.delete(numero);
    return true;
  }
  function soneca(numero) {
    const t = tocando.get(numero);
    if (!t) return null;
    tocando.delete(numero);
    const min = config(env).sonecaMin;
    const quando = agora() + min * 60000;
    const a = { ...t.alarme, id: proximoId(), repetir: 'uma', dia: null, quando, soneca: true };
    const d = new Date(quando);
    Object.assign(a, { hora: d.getHours(), minuto: d.getMinutes() });
    lista.push(a);
    guardar();
    return min;
  }

  /** Roda a cada ~20 s: começa os que chegaram na hora e insiste nos que estão tocando. */
  async function passo(acoes) {
    const c = config(env);
    const t0 = agora();
    for (const a of [...lista]) {
      if (!a.quando || a.quando > t0) continue;
      if (t0 - a.quando > PERDIDO_MIN * 60000) {
        await acoes.enviar(a.para, { text: `⏰ Perdi o despertador das ${DOIS(a.hora)}:${DOIS(a.minuto)} (o bot estava desligado).` }).catch(() => {});
        concluir(a);
        continue;
      }
      if (!tocando.has(a.para)) tocando.set(a.para, { alarme: a, inicio: t0, mensagens: 0, ligacoes: 0, ultimaMsg: 0, ultimaLigacao: 0 });
      concluir(a);
    }
    for (const [numero, t] of [...tocando]) {
      const passou = (t0 - t.inicio) / 60000;
      const usaWhats = c.modo !== 'ligacao';
      const usaLigacao = c.modo !== 'whatsapp';
      const textoAcordar = `Bom dia${t.alarme.nomePara ? `, ${t.alarme.nomePara}` : ''}! São ${DOIS(t.alarme.hora)} e ${DOIS(t.alarme.minuto)}. Hora de acordar.`;
      if (usaWhats && t.mensagens < c.vezes && t0 - t.ultimaMsg >= c.repetirMin * 60000 - 1000) {
        t.mensagens++;
        t.ultimaMsg = t0;
        await acoes.enviar(numero, { text: `⏰⏰ *HORA DE ACORDAR!* ${DOIS(t.alarme.hora)}:${DOIS(t.alarme.minuto)}\nResponda *acordei* para parar ou *soneca* para mais ${c.sonecaMin} min.` }).catch((e) => console.error('Despertador (WhatsApp) falhou:', e.message));
        const audio = await Promise.resolve(acoes.audio?.(textoAcordar)).catch(() => null);
        if (audio) await acoes.enviar(numero, audio).catch(() => {});
      }
      const horaDeLigar = c.modo === 'ligacao' ? 0 : c.ligarAposMin;
      if (usaLigacao && t.ligacoes < c.ligacoes && passou >= horaDeLigar && t0 - t.ultimaLigacao >= c.entreLigacoesMin * 60000 - 1000) {
        t.ligacoes++;
        t.ultimaLigacao = t0;
        try {
          await acoes.ligar(numero, textoAcordar);
          if (usaWhats) await acoes.enviar(numero, { text: `📞 Estou te ligando (${t.ligacoes}/${c.ligacoes}).` }).catch(() => {});
        } catch (e) {
          console.error('Despertador (ligação) falhou:', e.message);
          await acoes.enviar(numero, { text: `📞 Tentei ligar e não consegui: ${e.message}` }).catch(() => {});
        }
      }
      const acabouWhats = !usaWhats || t.mensagens >= c.vezes;
      const acabouLigacao = !usaLigacao || t.ligacoes >= c.ligacoes;
      if (acabouWhats && acabouLigacao) tocando.delete(numero);
    }
  }

  return { criar, cancelar, listaTexto, meus, parar, soneca, passo, tocando, lista: () => lista };
}

// ---------- Twilio (ligação telefônica de verdade) ----------
const escaparXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function twiml(texto, env = process.env) {
  const voz = env.TWILIO_VOZ || 'Polly.Camila';
  const fala = `<Say language="pt-BR" voice="${escaparXml(voz)}">${escaparXml(texto)}</Say><Pause length="1"/>`;
  return `<Response>${fala.repeat(3)}</Response>`;
}
/** Liga para o número (só dígitos com DDI) e fala o texto. Lança erro com o motivo do Twilio. */
async function ligarTwilio(numero, texto, env = process.env, fazerFetch = fetch) {
  const { TWILIO_SID: sid, TWILIO_TOKEN: token, TWILIO_NUMERO: de } = env;
  if (!sid || !token || !de) throw new Error('Twilio não configurado (TWILIO_SID, TWILIO_TOKEN, TWILIO_NUMERO)');
  const corpo = new URLSearchParams({ To: `+${String(numero).replace(/\D/g, '')}`, From: `+${String(de).replace(/\D/g, '')}`, Twiml: twiml(texto, env), Timeout: '40' });
  const r = await fazerFetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: corpo,
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(`Twilio recusou (${r.status}${j.message ? `: ${j.message}` : ''})`);
  }
  return r.json().catch(() => ({}));
}

const AJUDA = [
  '⏰ *Despertador* (só no privado):',
  '• *me acorda às 6:30* ou *!despertador 6h30*',
  '• *me acorda amanhã às 7*, *todo dia às 6*, *dias úteis às 6:15*',
  '• *me acorda daqui a 20 minutos*',
  '• *acorda a <nome> às 7* (só os donos do bot)',
  '• *!despertador* para ver, *cancelar despertador 2* ou *cancelar despertador todos*',
  '• Quando tocar: *acordei* para parar, *soneca* para mais alguns minutos',
].join('\n');

module.exports = { config, entender, lerHora, proximo, descrever, criarAgenda, carregar, salvar, twiml, ligarTwilio, AJUDA, ARQUIVO };
