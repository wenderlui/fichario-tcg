// Proteções do bot: nunca ficar calado nem mostrar erro técnico para a galera.
// Tudo aqui é puro (sem WhatsApp) para dar para testar com `npm test`.

/** Falha de um serviço de fora (TCGdex, banco). A mensagem é para quem mandou o comando. */
class ServicoFora extends Error {
  constructor(servico, causa) {
    // "fetch failed" sozinho não diz nada: junta o motivo de verdade (ENOTFOUND = DNS, ECONNRESET,
    // UND_ERR_CONNECT_TIMEOUT, certificado bloqueado por antivírus...), que aparece no console do bot.
    const fundo = causa && causa.cause ? causa.cause.code || causa.cause.message : null;
    // Às vezes o "motivo" é uma página de erro inteira em HTML: corta, para não encher a janela do bot.
    const curto = causa ? String(causa.message || causa).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    super(`${servico} não respondeu${curto ? `: ${curto}` : ''}${fundo ? ` (${fundo})` : ''}`);
    this.servico = servico;
    this.motivo = fundo || null;
  }
}

/** Demorou demais para responder. */
class Demorou extends Error {}

/** Roda `fn` com tempo-limite; passado o tempo, rejeita com Demorou. */
function comTempoLimite(promessa, ms) {
  let t;
  const limite = new Promise((_, rej) => { t = setTimeout(() => rej(new Demorou(`passou de ${ms} ms`)), ms); });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(t));
}

/** O que dizer para a pessoa quando algo falha. */
function mensagemDeErro(err) {
  if (err instanceof Demorou) return '⏳ Demorou demais para responder. Tenta de novo daqui a pouco.';
  if (err instanceof ServicoFora && err.servico === 'TCGdex') return '🌐 A base de cartas (TCGdex) não respondeu agora. Tenta de novo em 1 minuto.';
  if (err instanceof ServicoFora && err.servico === 'Lorcast') return '🌐 A base de cartas de Lorcana (Lorcast) não respondeu agora. Tenta de novo em 1 minuto.';
  if (err instanceof ServicoFora && err.servico === 'transcrição') return '🎤 Não consegui ouvir o áudio agora. Tenta de novo ou escreve a pergunta.';
  if (err instanceof ServicoFora && err.servico === 'banco') return '🗄️ O banco de trocas não respondeu agora. Tenta de novo em 1 minuto.';
  return '⚠️ Deu um erro aqui, tenta de novo em instantes. Se continuar, mande *!status*.';
}

// ---------- comandos que existem e sugestão para os errados ----------
const COMANDOS = ['ajuda', 'carta', 'preco', 'troca', 'quemtem', 'galera', 'app', 'site', 'status', 'grupo', 'personalizar', 'lorcana'];
const APELIDOS = { help: 'ajuda', comandos: 'ajuda', 'preço': 'preco', trocas: 'troca', foto: 'carta', lor: 'lorcana' };

function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** "!cartaa" → "carta"; "!quem" → "quemtem"; "!xyz" → null */
function sugerir(cmd) {
  const c = String(cmd || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!c) return null;
  const todos = [...COMANDOS, ...Object.keys(APELIDOS)];
  const prefixo = todos.find((k) => k.startsWith(c) && c.length >= 3);
  if (prefixo) return APELIDOS[prefixo] || prefixo;
  let melhor = null;
  let menor = Infinity;
  for (const k of todos) {
    const dist = distancia(c, k);
    if (dist < menor) { menor = dist; melhor = k; }
  }
  return menor <= (c.length <= 4 ? 1 : 2) ? APELIDOS[melhor] || melhor : null;
}

function comandoDesconhecido(cmd) {
  const s = sugerir(cmd);
  return `🤔 Não conheço o comando *!${cmd}*.` + (s ? ` Você quis dizer *!${s}*?` : '') + '\nMande *!ajuda* para ver os comandos.';
}

// ---------- anti-spam e mensagens repetidas ou antigas ----------
/** Limite de N mensagens por pessoa a cada `janelaMs`. Avisa só uma vez por janela. */
function criarLimitador(maximo, janelaMs) {
  const uso = new Map(); // pessoa -> { horarios, avisou }
  return function verificar(pessoa, agora = Date.now()) {
    const u = uso.get(pessoa) || { horarios: [], avisou: false };
    u.horarios = u.horarios.filter((t) => agora - t < janelaMs);
    if (!u.horarios.length) u.avisou = false;
    if (u.horarios.length >= maximo) {
      const avisar = !u.avisou;
      u.avisou = true;
      uso.set(pessoa, u);
      return avisar ? 'avisar' : 'ignorar';
    }
    u.horarios.push(agora);
    uso.set(pessoa, u);
    return 'ok';
  };
}

/** Guarda os últimos ids de mensagem para não responder duas vezes a mesma. */
function criarMemoriaDeIds(tamanho = 500) {
  const ids = new Set();
  return function jaVi(id) {
    if (!id) return false;
    if (ids.has(id)) return true;
    ids.add(id);
    if (ids.size > tamanho) ids.delete(ids.values().next().value);
    return false;
  };
}

/** Mensagem antiga (ex.: chegou depois que o PC ficou desligado): o bot não responde. */
function mensagemAntiga(timestampSegundos, maxMinutos = 10, agora = Date.now()) {
  const t = Number(timestampSegundos?.low ?? timestampSegundos);
  if (!t) return false;
  return agora - t * 1000 > maxMinutos * 60000;
}

/** Corta textos gigantes antes de processar. */
const MAX_TEXTO = 1000;
const limitarTexto = (t) => (t.length > MAX_TEXTO ? t.slice(0, MAX_TEXTO) : t);

/** Texto escrito por gente de fora que o bot vai repetir no grupo: sem links, sem formatação e curto. */
function textoDeFora(t, max = 200) {
  const s = String(t || '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069]+/g, ' ')
    .replace(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi, '[link]')
    .replace(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/:?#]\S*)?/gi, '[link]')
    .replace(/[*_~`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

module.exports = {
  textoDeFora,
  ServicoFora, Demorou, comTempoLimite, mensagemDeErro, COMANDOS, sugerir, comandoDesconhecido,
  criarLimitador, criarMemoriaDeIds, mensagemAntiga, limitarTexto, MAX_TEXTO,
};
