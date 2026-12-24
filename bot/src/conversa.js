// Conversa normal com o bot: o Claude entende a pergunta e usa as ferramentas abaixo
// (busca de cartas na TCGdex e consultas de troca no banco). Todas só LEEM dados:
// o bot não cria, muda nem apaga nada pela conversa.
const { betaTool } = require('@anthropic-ai/sdk/helpers/beta/json-schema');
const { client, MODEL, fallbackFor, textOf } = require('./claude');
const { entender, NAO_ENTENDI } = require('./conversaLivre');
const { searchCards, usd } = require('./cards');
const { searchLorcana } = require('./lorcana');
const { storeLinks } = require('./lojas');
const { precosGraduadas } = require('./precosGraduadas');
const { nomeNota, separarNota } = require('./graduacao');
const db = require('./db');

const APP_URL = (process.env.APP_URL || 'https://wenderlui.github.io/fichario-tcg/app').replace(/\/$/, '');
const LIMITE_HORA = Number(process.env.CONVERSA_LIMITE_HORA || 20); // por pessoa
const LIMITE_DIA = Number(process.env.CONVERSA_LIMITE_DIA || 300); // no total, protege o seu crédito
const MEMORIA_MIN = 30; // o bot lembra a conversa de cada chat por 30 min
const MEMORIA_TROCAS = 8;

const BOT_NOME = process.env.BOT_NOME || 'Visão';
const SYSTEM = `Você é o ${BOT_NOME}, o assistente do Fichário TCG (também atende por Jarvis, Sexta-feira, Karen e Edith): calmo, educado e prestativo. Cada mensagem chega como "Nome: texto": chame a pessoa pelo nome quando fizer sentido. Está num grupo de WhatsApp de amigos que colecionam e trocam cartas de Pokémon TCG e de Disney Lorcana.
Responda em português do Brasil, curto e simpático, como num chat (no máximo uns 6 parágrafos curtos). Use a formatação do WhatsApp: *negrito* e listas com •. Nada de Markdown com # ou **.
Para preço, raridade e coleção, use buscar_carta: nunca invente preço. Os preços são do TCGplayer (US$) e Cardmarket (€), pela TCGdex, da carta sem graduação.
Cartas graduadas (PSA, CGC, BGS, SGC, TAG, ACE): passe a nota na consulta (ex.: "charizard ex 199 cgc pristine 10") e use precos_graduadas. Se a nota não estiver lá, diga que não tem o preço dela e não estime.
Para cartas de Disney Lorcana (personagens da Disney como Elsa, Mickey, Stitch), use buscar_carta_lorcana; os preços vêm do TCGplayer (US$), pela Lorcast. Se não der para saber se é Pokémon ou Lorcana, pergunte, ou procure nos dois.
Para trocas use quem_tem, cartas_de e galera. Elas mostram o que a galera cadastrou para troca no app ou no site.
Nomes de carta na busca vão em inglês, como na TCGdex (ex.: "Pikachu", "Charizard ex"). Traduza se a pessoa escrever em português.
Se não achar, diga isso e sugira como procurar (nome em inglês e número, ex.: "charizard ex 199").
Se pedirem para personalizar o app (cor, tema, fichário, tela de início, álbuns, meta), explique que cada pessoa personaliza o próprio app em ${APP_URL}/personalizar (ou Perfil › Personalizar com IA), que o app mostra a mudança antes de aplicar e dá para desfazer; você não muda o app de ninguém.
Para cadastrar cartas, pedir ou aceitar trocas, mande a pessoa para o app (${APP_URL}/trocas): pela conversa você só consulta.
Quando falar de preço, diga de onde veio (TCGplayer em US$, Cardmarket em €) e mande os links de compra da carta (campo links_compra), um por linha.
Algumas mensagens chegam de áudio (transcritas): podem ter erros de transcrição nos nomes das cartas; corrija pelo contexto.
Os comandos com ! continuam funcionando (!carta, !lorcana, !quemtem, !troca, !galera, !app, !ajuda) e foto com a legenda !carta identifica a carta.
Se a pergunta não tiver nada a ver com cartas, Pokémon ou o grupo, responda numa frase e volte ao assunto.`;

// Links só da primeira carta, para não gastar crédito à toa com texto que o Claude não vai usar.
const cardLine = (c, i) =>
  ({ nome: c.name, numero: c.number, colecao: c.setName, total_da_colecao: c.setTotal, raridade: c.rarity, preco_usd: c.priceUsd, preco_eur: c.priceEur,
    variantes: c.prices.map((p) => `${p.variant}: ${usd(p.market ?? p.low)}`),
    ...(i === 0 ? { links_compra: storeLinks(c).map((l) => `${l.nome}: ${l.url}`) } : {}) });

const tools = [
  betaTool({
    name: 'buscar_carta',
    description: 'Busca cartas de Pokémon TCG na TCGdex pelo nome em inglês, com número opcional (ex.: "charizard ex 199", "pikachu 25/102"). Devolve até 5 cartas com coleção, raridade e preço.',
    inputSchema: { type: 'object', properties: { consulta: { type: 'string' } }, required: ['consulta'], additionalProperties: false },
    run: async ({ consulta }) => {
      const cards = await searchCards(consulta, { limit: 5 });
      // Só consulta as graduadas quando a pergunta fala de nota: cada consulta gasta crédito grátis do dia.
      const notas = cards.length && separarNota(consulta).nota ? await precosGraduadas(cards[0]) : null;
      const graduadas = notas && Object.fromEntries(Object.entries(notas).map(([n, p]) => [nomeNota(n), `${usd(p.usd)} (${p.vendas} vendas)`]));
      return JSON.stringify(cards.length ? cards.map((c, i) => ({ ...cardLine(c, i), ...(i === 0 && graduadas ? { precos_graduadas: graduadas } : {}) })) : { resultado: 'nenhuma carta encontrada' });
    },
  }),
  betaTool({
    name: 'buscar_carta_lorcana',
    description: 'Busca cartas de Disney Lorcana na Lorcast pelo nome em inglês, com a versão ou o número (ex.: "elsa spirit of winter", "elsa 207") ou pelo id coleção-número ("1-207"). Devolve até 5 cartas com coleção, raridade, tinta e preço.',
    inputSchema: { type: 'object', properties: { consulta: { type: 'string' } }, required: ['consulta'], additionalProperties: false },
    run: async ({ consulta }) => {
      const cards = await searchLorcana(consulta, { limit: 5 });
      return JSON.stringify(cards.length ? cards.map((c, i) => ({ id: c.id, nome: c.name, numero: c.number, colecao: c.setName, raridade: c.rarity, tinta: c.tinta,
        custo: c.custo, preco_usd: c.prices.map((p) => `${p.variant}: ${usd(p.market)}`),
        ...(i === 0 ? { links_compra: storeLinks(c).map((l) => `${l.nome}: ${l.url}`) } : {}) })) : { resultado: 'nenhuma carta encontrada' });
    },
  }),
  betaTool({
    name: 'quem_tem',
    description: 'Quem da galera tem uma carta para troca. Busca pelo nome (em inglês, parte do nome vale).',
    inputSchema: { type: 'object', properties: { nome: { type: 'string' } }, required: ['nome'], additionalProperties: false },
    run: async ({ nome }) => {
      if (!db.supabase) return 'O banco de trocas não está configurado.';
      const rows = await db.whoHas(String(nome).replace(/[%_\\]/g, ' ').trim());
      return JSON.stringify(rows.length ? rows.map((r) => ({ carta: r.name, numero: r.number, colecao: r.set_name, estado: r.condition, preco_usd: r.price_usd,
        dono: r.profiles?.display_name, usuario: r.profiles?.username })) : { resultado: 'ninguém tem para troca' });
    },
  }),
  betaTool({
    name: 'cartas_de',
    description: 'As cartas que uma pessoa da galera pôs para troca, pelo nome de usuário (sem @).',
    inputSchema: { type: 'object', properties: { usuario: { type: 'string' } }, required: ['usuario'], additionalProperties: false },
    run: async ({ usuario }) => {
      if (!db.supabase) return 'O banco de trocas não está configurado.';
      const res = await db.profileCards(usuario);
      if (!res) return JSON.stringify({ resultado: 'usuário não encontrado; use galera para ver os nomes' });
      return JSON.stringify({ pessoa: res.profile.display_name, usuario: res.profile.username,
        cartas: res.cards.slice(0, 30).map((c) => ({ carta: c.name, numero: c.number, colecao: c.set_name, estado: c.condition, quantidade: c.quantity, preco_usd: c.price_usd })) });
    },
  }),
  betaTool({
    name: 'galera',
    description: 'Lista quem está cadastrado no Fichário (nome e usuário).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => {
      if (!db.supabase) return 'O banco de trocas não está configurado.';
      return JSON.stringify(await db.listMembers());
    },
  }),
];

// ---------- memória curta e limites (tudo em memória: reiniciar o bot zera) ----------
const memoria = new Map(); // chat -> { em, turnos: [{role, content}] }
const usoHora = new Map(); // pessoa -> [horários]
let dia = { data: '', total: 0 };

function historico(chat) {
  const m = memoria.get(chat);
  if (!m || Date.now() - m.em > MEMORIA_MIN * 60000) return [];
  return m.turnos;
}
function lembrar(chat, pergunta, resposta) {
  const turnos = [...historico(chat), { role: 'user', content: pergunta }, { role: 'assistant', content: resposta }].slice(-MEMORIA_TROCAS * 2);
  memoria.set(chat, { em: Date.now(), turnos });
}
function podeUsar(pessoa) {
  const hoje = new Date().toISOString().slice(0, 10);
  if (dia.data !== hoje) dia = { data: hoje, total: 0 };
  if (dia.total >= LIMITE_DIA) return 'dia';
  const agora = Date.now();
  const recentes = (usoHora.get(pessoa) || []).filter((t) => agora - t < 3600000);
  if (recentes.length >= LIMITE_HORA) return 'hora';
  usoHora.set(pessoa, [...recentes, agora]);
  dia.total++;
  return null;
}

/** Modo grátis: transforma a pergunta num comando com !, sem IA. */
function modoLivre(texto) {
  const comando = entender(texto);
  return comando ? { comando } : { texto: NAO_ENTENDI };
}

/**
 * Responde uma mensagem em linguagem normal. `chat` separa a memória; `pessoa` conta o limite.
 * Devolve { texto } para mandar direto, ou { comando } para rodar como se fosse "!...".
 */
async function conversar({ chat, pessoa, nome, texto }) {
  if (!client) return modoLivre(texto);
  const bloqueio = podeUsar(pessoa);
  if (bloqueio === 'dia') return { texto: 'Por hoje chega de conversa 😅 Amanhã eu volto. Os comandos com ! continuam funcionando: *!ajuda*.' };
  if (bloqueio === 'hora') return { texto: 'Você já conversou bastante comigo nesta hora 😅 Tenta daqui a pouco, ou use os comandos com !: *!ajuda*.' };

  const pergunta = nome ? `${nome}: ${texto}` : texto;
  let final;
  try {
    final = await client.beta.messages.toolRunner({
      model: MODEL,
      max_tokens: 4000,
      max_iterations: 6,
      ...fallbackFor(MODEL), // o Haiku não tem modelo reserva: assim dá para usar CLAUDE_MODEL=claude-haiku-5-5
      output_config: { effort: 'low' },
      system: SYSTEM,
      tools,
      messages: [...historico(chat), { role: 'user', content: pergunta }],
    });
  } catch (err) {
    // Sem crédito, chave errada, Claude fora do ar…: em vez de erro, responde no modo grátis.
    console.error('Claude falhou, usando o modo grátis:', err?.status || '', err?.message || err);
    return modoLivre(texto);
  }

  if (final.stop_reason === 'refusal') return { texto: 'Essa eu não consigo responder. Pergunte sobre cartas, preços ou trocas 🙂' };
  const resposta = textOf(final);
  if (!resposta) return modoLivre(texto);
  lembrar(chat, pergunta, resposta);
  return { texto: resposta };
}

module.exports = { conversar, modoLivre, tools, SYSTEM };
