// Notícias do resumo da noite (e do !noite). Tudo grátis, sem chave:
//  • RSS do Google Notícias e do g1 (inclui o g1 Ribeirão Preto e Franca, da EPTV).
//  • Notícias em inglês são traduzidas para o português e marcadas "(traduzido do inglês)".
//    Primeiro tenta o Ollama local (NOTICIAS_OLLAMA_URL, padrão http://127.0.0.1:11434; modelo NOTICIAS_MODELO,
//    padrão qwen3:8b). Se o Ollama não responder, usa o tradutor grátis do Google. Se nada der certo,
//    manda o título original marcado "(em inglês, não consegui traduzir)".
//  • Notícias locais: Bebedouro-SP e cidades vizinhas (NOTICIAS_CIDADES), filtradas do g1 regional
//    e de uma busca no Google Notícias. Se não houver nada da cidade, mostra os destaques da região.
// ALERTA_NOTICIAS troca as fontes: Nome|url;Nome|url|en;Nome|url|local  (en = traduzir; local = filtrar pelas cidades)

const env = (k, padrao) => (process.env[k] === undefined || process.env[k] === '' ? padrao : process.env[k]);

const G1_REGIAO = 'https://g1.globo.com/rss/g1/sp/ribeirao-preto-franca/';
const BUSCA_LOCAL = 'https://news.google.com/rss/search?q=(Bebedouro+OR+%22Monte+Azul+Paulista%22+OR+Pirangi+OR+Viradouro+OR+Taiuva+OR+Taiacu)+SP+when:3d&hl=pt-BR&gl=BR&ceid=BR:pt-419';
const NOME_LOCAL = '📍 Bebedouro e região';

const FEEDS_PADRAO = [
  ['🇧🇷🇺🇸 Comunidade brasileira', 'https://news.google.com/rss/search?q=(brasileiros+OR+brasileira)+(Boston+OR+Massachusetts)+when:2d&hl=pt-BR&gl=BR&ceid=BR:pt-419'],
  ['🏙️ Boston e região', 'https://news.google.com/rss/search?q=Boston+Massachusetts+when:1d&hl=en-US&gl=US&ceid=US:en', 'en'],
  [NOME_LOCAL, G1_REGIAO, 'local'],
  [NOME_LOCAL, BUSCA_LOCAL, 'local'],
  ['🇧🇷 Brasil', 'https://g1.globo.com/rss/g1/'],
];

const CIDADES_PADRAO = 'Bebedouro, Monte Azul Paulista, Pirangi, Viradouro, Terra Roxa, Taiúva, Taiaçu, Taquaral, Pitangueiras, Jaboticabal, Colina, Barretos, Monte Alto, Olímpia, Severínia, Cajobi, Guaraci, Vista Alegre do Alto, Ariranha, Paraíso';

// Notícias automáticas sem interesse (preço de combustível, previsão, loteria…).
const LIXO = /previs[aã]o do tempo|tempo hoje para|gasolina em|pre[cç]o d[aoe]s? (gasolina|etanol|diesel|combust)|ficou mais cara ou mais barata|resultado d[ao] (mega|lotof|quina|loteria)|hor[oó]scopo/i;

const desfazer = (t) => String(t || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Itens de um RSS (sem biblioteca): título e texto (subtítulo/descrição), para filtrar por cidade. */
function itensRss(xml) {
  const itens = String(xml).match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  return itens.map((i) => ({
    titulo: desfazer((i.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1]),
    texto: desfazer(((i.match(/<atom:subtitle[^>]*>([\s\S]*?)<\/atom:subtitle>/) || [])[1] || '') + ' '
      + ((i.match(/<description[^>]*>([\s\S]*?)<\/description>/) || [])[1] || '')),
  })).filter((x) => x.titulo);
}
/** Títulos de um RSS (sem biblioteca). */
function titulosRss(xml, max = 3) {
  return itensRss(xml).map((x) => x.titulo).slice(0, max);
}

function feeds() {
  const s = env('ALERTA_NOTICIAS', '');
  if (!s) return FEEDS_PADRAO;
  return s.split(';').map((x) => x.split('|').map((y) => y.trim())).filter(([n, u]) => n && u);
}

function cidades() {
  return env('NOTICIAS_CIDADES', CIDADES_PADRAO).split(',').map((c) => semAcento(c).trim()).filter(Boolean);
}
/** A notícia fala de alguma das cidades? (sem acento, palavra inteira) */
function daRegiao(item, lista = cidades()) {
  const t = ` ${semAcento(`${item.titulo} ${item.texto || ''}`).replace(/[^a-z0-9]+/g, ' ')} `;
  return lista.some((c) => t.includes(` ${c.replace(/[^a-z0-9]+/g, ' ').trim()} `));
}

// ---------- Tradução ----------
/** Separa o " - Fonte" do fim dos títulos do Google Notícias, para não traduzir o nome do jornal. */
function separarFonte(t) {
  const m = String(t).match(/^(.*\S)\s+-\s+([^-]{2,60})$/);
  return m ? { texto: m[1], fonte: m[2] } : { texto: String(t), fonte: '' };
}

async function traduzirOllama(textos, fetcher = fetch) {
  const url = env('NOTICIAS_OLLAMA_URL', env('OLLAMA_URL', 'http://127.0.0.1:11434')).replace(/\/$/, '');
  const modelo = env('NOTICIAS_MODELO', 'qwen3:8b');
  const lista = textos.map((t, i) => `${i + 1}. ${t}`).join('\n');
  const r = await fetcher(`${url}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(Number(env('NOTICIAS_OLLAMA_MS', '120000'))),
    body: JSON.stringify({
      model: modelo, stream: false, think: false, options: { temperature: 0.2 },
      messages: [
        { role: 'system', content: 'Você é um tradutor. Traduza manchetes de notícias do inglês para o português do Brasil, de forma natural e fiel. Mantenha nomes próprios. Responda só com a lista numerada traduzida, uma por linha, na mesma ordem, sem comentários.' },
        { role: 'user', content: lista },
      ],
    }),
  });
  if (!r.ok) throw new Error(`Ollama HTTP ${r.status}`);
  const d = await r.json();
  const resp = String(d?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const saida = [];
  for (const linha of resp.split('\n')) {
    const m = linha.match(/^\s*(\d+)[.)]\s*(.+)$/);
    if (m) saida[Number(m[1]) - 1] = m[2].trim();
  }
  if (textos.some((_, i) => !saida[i])) throw new Error('Ollama respondeu fora do formato');
  return textos.map((_, i) => saida[i]);
}

async function traduzirGoogle(textos, fetcher = fetch) {
  return Promise.all(textos.map(async (t) => {
    const r = await fetcher(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=pt&dt=t&q=${encodeURIComponent(t)}`,
      { signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(`Google HTTP ${r.status}`);
    const d = await r.json();
    const s = (d?.[0] || []).map((p) => p?.[0] || '').join('').trim();
    if (!s) throw new Error('tradução vazia');
    return s;
  }));
}

/** Traduz títulos do inglês. Devolve { titulos, traduzido } (traduzido = false se nada funcionou). */
async function traduzir(titulos, { fetcher = fetch, log = () => {} } = {}) {
  if (!titulos.length) return { titulos, traduzido: true };
  const partes = titulos.map(separarFonte);
  const textos = partes.map((p) => p.texto);
  const juntar = (tr) => tr.map((t, i) => (partes[i].fonte ? `${t} - ${partes[i].fonte}` : t));
  const ordem = env('NOTICIAS_TRADUTOR', 'ollama,google').split(',').map((x) => x.trim().toLowerCase());
  for (const qual of ordem) {
    try {
      if (qual === 'ollama') return { titulos: juntar(await traduzirOllama(textos, fetcher)), traduzido: true, por: 'ollama' };
      if (qual === 'google') return { titulos: juntar(await traduzirGoogle(textos, fetcher)), traduzido: true, por: 'google' };
    } catch (e) { log(`tradução por ${qual} falhou: ${e.message}`); }
  }
  return { titulos, traduzido: false };
}

// ---------- Montar ----------
async function baixar(url, fetcher) {
  const r = await fetcher(url, { signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return itensRss(await r.text());
}

function linhas(titulos) { return titulos.map((x) => `• ${x}`).join('\n'); }

async function noticias({ fetcher = fetch, log = () => {} } = {}) {
  const lista = feeds();
  const baixados = await Promise.all(lista.map(([, url]) => baixar(url, fetcher).catch(() => null)));
  // Agrupa fontes com o mesmo nome (ex.: g1 regional + Google Notícias de Bebedouro), na ordem da lista.
  const grupos = new Map();
  lista.forEach(([nome, url, tipo], i) => {
    if (!grupos.has(nome)) grupos.set(nome, { nome, tipo: (tipo || '').toLowerCase(), fontes: [] });
    grupos.get(nome).fontes.push({ url, itens: baixados[i] });
  });

  const partes = await Promise.all([...grupos.values()].map(async (g) => {
    const ok = g.fontes.filter((f) => f.itens);
    if (!ok.length) return null;
    if (g.tipo === 'local') {
      const vistos = new Set();
      const daqui = [];
      for (const f of ok) {
        for (const it of f.itens) {
          const chave = semAcento(separarFonte(it.titulo).texto).replace(/[^a-z0-9]/g, '').slice(0, 60);
          if (vistos.has(chave) || LIXO.test(it.titulo) || !daRegiao(it)) continue;
          vistos.add(chave);
          daqui.push(it.titulo);
        }
      }
      if (daqui.length) return `*${g.nome}*\n${linhas(daqui.slice(0, 4))}`;
      const regiao = ok.find((f) => f.url.includes('g1.globo.com'))?.itens.filter((it) => !LIXO.test(it.titulo)).slice(0, 3) || [];
      return regiao.length ? `*${g.nome}*\n_Nada de Bebedouro e vizinhas hoje. Destaques da região (EPTV):_\n${linhas(regiao.map((x) => x.titulo))}` : null;
    }
    const titulos = ok.flatMap((f) => f.itens.map((x) => x.titulo)).slice(0, 3);
    if (!titulos.length) return null;
    if (g.tipo === 'en') {
      const t = await traduzir(titulos, { fetcher, log });
      const marca = t.traduzido ? '_(traduzido do inglês)_' : '_(em inglês, não consegui traduzir agora)_';
      return `*${g.nome}* ${marca}\n${linhas(t.titulos)}`;
    }
    return `*${g.nome}*\n${linhas(titulos)}`;
  }));
  const feitas = partes.filter(Boolean);
  return feitas.length ? `📰 *Notícias*\n\n${feitas.join('\n\n')}` : '📰 As notícias não vieram agora.';
}

module.exports = { FEEDS_PADRAO, G1_REGIAO, BUSCA_LOCAL, feeds, itensRss, titulosRss, cidades, daRegiao, separarFonte, traduzir, traduzirOllama, traduzirGoogle, noticias, LIXO };
