// Voz no bot: entende áudio do WhatsApp (áudio → texto) e responde também por áudio (texto → voz).
//
// Ouvir (transcrição), na ordem:
//   1. Groq (Whisper large v3 turbo): GROQ_API_KEY. Tem plano grátis; o pago é US$ 0,04 por HORA de áudio.
//   2. OpenAI (gpt-4o-mini-transcribe): OPENAI_API_KEY. Pago, ~US$ 0,003 por minuto. Só se você quiser.
// Falar (voz): vozes neurais do Microsoft Edge (pacote msedge-tts), grátis e sem chave.
//   O WhatsApp só mostra "mensagem de voz" em OGG/Opus: o ffmpeg (pacote ffmpeg-static) converte.
//   Sem o ffmpeg, o bot manda um arquivo de áudio MP3 normal.
// O Claude não ouve áudio: por isso a transcrição é num serviço à parte.
const { spawn } = require('child_process');
const { ServicoFora } = require('./seguranca');

const GROQ_KEY = (process.env.GROQ_API_KEY || '').trim();
const OPENAI_KEY = (process.env.OPENAI_API_KEY || '').trim();
const desligado = (v) => /^(0|false|nao|não|off)$/i.test(String(v || '').trim());

const temGroq = GROQ_KEY.startsWith('gsk_') && GROQ_KEY.length > 20;
const temOpenai = OPENAI_KEY.startsWith('sk-') && !OPENAI_KEY.includes('...') && OPENAI_KEY.length > 20;
const podeOuvir = !desligado(process.env.VOZ_OUVIR) && (temGroq || temOpenai);
const podeFalar = !desligado(process.env.VOZ_RESPONDER);
const VOZ = process.env.VOZ_NOME || 'pt-BR-AntonioNeural'; // ou pt-BR-FranciscaNeural (voz de mulher)
// Jeito da voz (padrão "Visão": calma, grave, com eco). VOZ_EFEITO=0 tira o efeito.
const VOZ_VELOCIDADE = process.env.VOZ_VELOCIDADE || '+0%'; // velocidade normal de fala
const VOZ_TOM = process.env.VOZ_TOM || '-12Hz';
const VOZ_EFEITO = process.env.VOZ_EFEITO === '0' ? '' : (process.env.VOZ_EFEITO || 'aecho=0.8:0.7:45|90:0.25|0.12,lowpass=f=7000,loudnorm');
const MAX_SEGUNDOS = Number(process.env.VOZ_MAX_SEGUNDOS || 90);
const MAX_FALA = 600; // caracteres lidos em voz alta: o resto (links, outras versões) fica no texto

// Palavras que o Whisper costuma errar: ajudam a acertar os nomes.
const DICA = 'Conversa de WhatsApp sobre cartas de Pokémon TCG e Disney Lorcana: Charizard ex, Pikachu, Mewtwo, Elsa, Mickey Mouse, Stitch, troca, preço, fichário, bot.';

/** Áudio (buffer OGG do WhatsApp) → texto em português. Lança ServicoFora se nenhum serviço responder. */
async function transcrever(buffer, mimetype = 'audio/ogg') {
  const servicos = [];
  if (temGroq) servicos.push({ url: 'https://api.groq.com/openai/v1/audio/transcriptions', key: GROQ_KEY, model: process.env.GROQ_MODELO_VOZ || 'whisper-large-v3-turbo' });
  if (temOpenai) servicos.push({ url: 'https://api.openai.com/v1/audio/transcriptions', key: OPENAI_KEY, model: process.env.OPENAI_MODELO_VOZ || 'gpt-4o-mini-transcribe' });
  if (!servicos.length) throw new ServicoFora('transcrição', new Error('sem GROQ_API_KEY nem OPENAI_API_KEY'));

  const tipo = String(mimetype || 'audio/ogg').split(';')[0];
  const ext = { 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/webm': 'webm' }[tipo] || 'ogg';
  let ultimo;
  for (const s of servicos) {
    try {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: tipo }), `audio.${ext}`);
      form.append('model', s.model);
      form.append('language', 'pt');
      form.append('prompt', DICA);
      form.append('response_format', 'json');
      const res = await fetch(s.url, { method: 'POST', headers: { Authorization: `Bearer ${s.key}` }, body: form, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
      const json = await res.json();
      return String(json.text || '').trim();
    } catch (err) {
      console.error(`Transcrição falhou (${s.model}):`, err.message);
      ultimo = err;
    }
  }
  throw new ServicoFora('transcrição', ultimo);
}

/**
 * Deixa a resposta boa de ouvir: sem links, sem *negrito*, sem emoji, "$45.20" vira "45,20 dólares".
 * A lista de links e as "outras versões" ficam só no texto.
 */
function paraFala(texto) {
  let t = String(texto || '');
  t = t.split(/\n\s*(?:🛒|_Outras versões)/)[0]; // corta os links de compra e a lista de versões
  t = t
    .split('\n')
    .filter((l) => !/https?:\/\//.test(l) && !/^_?Preços via/i.test(l.trim()) && !/^\S*\s*Identifiquei/i.test(l.trim()))
    .join('\n');
  t = t
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\$\s?(\d+)\.(\d{2})\b/g, (_, a, b) => (b === '00' ? `${a} dólares` : `${a},${b} dólares`))
    .replace(/€\s?(\d+)\.(\d{2})\b/g, (_, a, b) => (b === '00' ? `${a} euros` : `${a},${b} euros`))
    .replace(/#(\d+)\/(\d+)/g, 'número $1 de $2')
    .replace(/#(\d+)/g, 'número $1')
    .replace(/!(\w+)/g, 'exclamação $1')
    .replace(/[*_~`]/g, '')
    .replace(/\p{Extended_Pictographic}|️|‍/gu, '')
    .replace(/^\s*[•\-]\s*/gm, '')
    .replace(/ — | · /g, ', ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
  // Termina cada linha com ponto, para a voz fazer pausa.
  t = t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => (/[.!?:,]$/.test(l) ? l : l + '.')).join(' ');
  if (t.length > MAX_FALA) {
    const corte = t.lastIndexOf('. ', MAX_FALA);
    t = t.slice(0, corte > 200 ? corte + 1 : MAX_FALA) + ' O resto está na mensagem escrita.';
  }
  return t;
}

const escaparXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Texto → MP3 com a voz do Edge (grátis). */
async function sintetizarMp3(texto) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(VOZ, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escaparXml(texto), { rate: VOZ_VELOCIDADE, pitch: VOZ_TOM });
    const partes = [];
    await new Promise((resolve, reject) => {
      audioStream.on('data', (c) => partes.push(c));
      audioStream.on('end', resolve);
      audioStream.on('close', resolve);
      audioStream.on('error', reject);
    });
    const mp3 = Buffer.concat(partes);
    if (!mp3.length) throw new Error('a voz veio vazia');
    return mp3;
  } finally {
    try { tts.close(); } catch {}
  }
}

function caminhoFfmpeg() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try { return require('ffmpeg-static') || 'ffmpeg'; } catch { return 'ffmpeg'; }
}

/** MP3 → OGG/Opus (formato da mensagem de voz do WhatsApp). */
function mp3ParaOgg(mp3) {
  return new Promise((resolve, reject) => {
    const p = spawn(caminhoFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-vn', ...(VOZ_EFEITO ? ['-af', VOZ_EFEITO] : []), '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg', 'pipe:1']);
    const saida = [];
    let erro = '';
    const t = setTimeout(() => { p.kill(); reject(new Error('ffmpeg demorou')); }, 20000);
    p.stdout.on('data', (c) => saida.push(c));
    p.stderr.on('data', (c) => { erro += c; });
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    p.on('close', (code) => {
      clearTimeout(t);
      if (code === 0 && saida.length) resolve(Buffer.concat(saida));
      else reject(new Error(`ffmpeg saiu com ${code}: ${erro.slice(0, 200)}`));
    });
    p.stdin.on('error', () => {});
    p.stdin.end(mp3);
  });
}

let avisouFfmpeg = false;
/**
 * Texto da resposta → conteúdo pronto para o sock.sendMessage (mensagem de voz), ou null se não der.
 * Nunca lança erro: se a voz falhar, a pessoa já recebeu a resposta escrita.
 */
async function respostaEmAudio(texto) {
  if (!podeFalar) return null;
  const fala = paraFala(texto);
  if (fala.length < 2) return null;
  try {
    const mp3 = await sintetizarMp3(fala);
    try {
      const ogg = await mp3ParaOgg(mp3);
      return { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true };
    } catch (err) {
      if (!avisouFfmpeg) console.error('Sem ffmpeg, mandando a voz como arquivo MP3:', err.message);
      avisouFfmpeg = true;
      return { audio: mp3, mimetype: 'audio/mpeg', ptt: false };
    }
  } catch (err) {
    console.error('Voz falhou (só vai o texto):', err.message);
    return null;
  }
}

function statusTexto() {
  const ouvir = podeOuvir ? `✅ ouvir (${temGroq ? 'Groq' : 'OpenAI'})` : '⚪ ouvir desligado (falta GROQ_API_KEY)';
  const falar = podeFalar ? `✅ falar (${VOZ})` : '⚪ falar desligado';
  return `${ouvir}, ${falar}`;
}

module.exports = { transcrever, paraFala, respostaEmAudio, mp3ParaOgg, sintetizarMp3, statusTexto, podeOuvir, podeFalar, MAX_SEGUNDOS };
