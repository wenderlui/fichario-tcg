// Menu em enquete do WhatsApp. "menu" (ou só o nome do bot) abre; cada voto roda o comando de sempre.
// Os donos (CASA_NUMEROS) veem a casa; os outros só cartas e trocas. Nada aqui usa o Claude.
//
// O Baileys 6.7 não decifra os votos sozinho: guardamos a enquete enviada (ela leva a chave messageSecret)
// e deciframos cada voto com decryptPollVote, tentando os ids possíveis (número e "lid").

const crypto = require('crypto');
const { decryptPollVote, jidNormalizedUser } = require('@whiskeysockets/baileys');

const enquetes = new Map(); // id da enquete → { message, acoes: Map(texto → ação), criada }
const MAX_ENQUETES = 300;
const VALIDADE_MS = 24 * 3600 * 1000;

const VOLTAR = '⬅️ Voltar ao menu';

/** Cada item: [texto da opção, ação]. Ação: { cmd } roda um comando, { menu } abre outro menu, { texto } só responde. */
function menusFixos() {
  return {
    carro: ['🚗 Carro', [
      ['📊 Status', { cmd: '!carro' }],
      ['🔄 Atualizar status agora', { cmd: '!carro atualizar' }],
      ['🔥 Ligar (pede confirmação)', { cmd: '!carro ligar' }],
      ['⏹️ Desligar', { cmd: '!carro desligar' }],
      ['🔒 Travar', { cmd: '!carro travar' }],
      ['🔓 Destravar (pede confirmação)', { cmd: '!carro destravar' }],
      ['📯 Buzina', { cmd: '!carro buzina' }],
      ['💡 Piscar os faróis', { cmd: '!carro piscar' }],
      ['📍 Onde está', { cmd: '!carro onde' }],
      ['🔧 Revisão', { cmd: '!carro revisão' }],
      [VOLTAR, { menu: 'principal' }],
    ]],
    tv: ['📺 TV', [
      ['🟢 Ligar', { cmd: '!tv liga' }],
      ['🔴 Desligar', { cmd: '!tv desliga' }],
      ['🔊 Volume +5', { cmd: '!tv volume +5' }],
      ['🔉 Volume −5', { cmd: '!tv volume -5' }],
      ['🔇 Mudo', { cmd: '!tv mudo' }],
      ['⏯️ Pausar / continuar', { cmd: '!tv pausa' }],
      ['🎬 Netflix', { cmd: '!tv netflix' }],
      ['▶️ YouTube', { cmd: '!tv youtube' }],
      ['📦 Prime Video', { cmd: '!tv prime' }],
      ['🏰 Disney+', { cmd: '!tv disney' }],
      [VOLTAR, { menu: 'principal' }],
    ]],
    pc: ['💻 PC', [
      ['📊 Status', { cmd: '!pc' }],
      ['🔒 Travar a tela', { cmd: '!pc travar' }],
      ['🖼️ Print da tela', { cmd: '!pc tela' }],
      ['🔊 Volume +10', { cmd: '!pc volume +10' }],
      ['🔉 Volume −10', { cmd: '!pc volume -10' }],
      ['🔇 Mudo', { cmd: '!pc mudo' }],
      ['⏯️ Play / pause', { cmd: '!pc play' }],
      ['⏻ Desligar (em 1 min)', { cmd: '!pc desligar' }],
      ['🔁 Reiniciar (em 1 min)', { cmd: '!pc reiniciar' }],
      ['✋ Cancelar desligar', { cmd: '!pc cancelar' }],
      [VOLTAR, { menu: 'principal' }],
    ]],
    alertas: ['⏰ Alertas e resumos', [
      ['☀️ Bom dia agora (tempo e dólar)', { cmd: '!bomdia' }],
      ['🌙 Resumo da noite agora (com notícias)', { cmd: '!noite' }],
      ['🔧 Próxima revisão do carro', { cmd: '!carro revisão' }],
      ['✅ Revisão feita hoje', { cmd: '!carro revisão feita' }],
      [VOLTAR, { menu: 'principal' }],
    ]],
    cartas: ['🃏 Cartas e trocas', [
      ['🔎 Buscar carta Pokémon', { texto: '🔎 Mande o nome da carta, de preferência com o número. Ex.: *charizard ex 199* ou *!carta pikachu 25*. Também dá para mandar a *foto* da carta com a legenda *!carta*.' }],
      ['✨ Buscar carta Lorcana', { texto: '✨ Mande *!lorcana* e o nome. Ex.: *!lorcana elsa spirit of winter* ou *!lorcana 1-207*.' }],
      ['🔁 Quem tem uma carta?', { texto: '🔁 Mande *!quemtem* e o nome. Ex.: *!quemtem charizard*.' }],
      ['👥 Galera cadastrada', { cmd: '!galera' }],
      ['📱 Abrir o app', { cmd: '!app' }],
      ['❓ Ajuda (todos os comandos)', { cmd: '!ajuda' }],
    ]],
  };
}

/** Itens de um menu (alguns montados na hora: câmeras e luzes). */
async function itensDe(qual, { dono }) {
  const fixos = menusFixos();
  if (qual === 'principal') {
    if (!dono) return { titulo: null, itens: fixos.cartas[1] };
    return {
      titulo: null,
      itens: [
        ['🚗 Carro', { menu: 'carro' }],
        ['📷 Câmeras', { menu: 'cameras' }],
        ['💡 Luzes', { menu: 'luzes' }],
        ['📺 TV', { menu: 'tv' }],
        ['💻 PC', { menu: 'pc' }],
        ['🃏 Cartas e trocas', { menu: 'cartas' }],
        ['⏰ Alertas e resumos', { menu: 'alertas' }],
      ],
    };
  }
  if (!dono && qual !== 'cartas') return itensDe('principal', { dono });
  if (qual === 'cameras') {
    const nomes = await comPrazo(require('./casa/blink').nomesCameras(), 6000).catch(() => []);
    return {
      titulo: '📷 Câmeras',
      itens: [
        ['📸 Foto de todas', { cmd: '!cam foto todas' }],
        ...nomes.slice(0, 7).map((n) => [`📸 ${n}`.slice(0, 90), { cmd: `!cam foto ${n}` }]),
        ['🔴 Armar', { cmd: '!cam armar' }],
        ['⚪ Desarmar', { cmd: '!cam desarmar' }],
        [VOLTAR, { menu: 'principal' }],
      ],
    };
  }
  if (qual === 'luzes') {
    const hue = require('./casa/hue');
    const grupos = hue.configurado() ? await comPrazo(hue.lugares(), 5000).then((l) => l.grupos).catch(() => []) : [];
    return {
      titulo: '💡 Luzes',
      itens: [
        ['📋 Ver as luzes', { cmd: '!luz' }],
        ['🌕 Acender tudo', { cmd: '!luz liga tudo' }],
        ['🌑 Apagar tudo', { cmd: '!luz desliga tudo' }],
        ...grupos.slice(0, 7).map((g) => [`${g.ligada ? '🌑 Apagar' : '🌕 Acender'}: ${g.name}`.slice(0, 90), { cmd: `!luz ${g.name} ${g.ligada ? 'desliga' : 'liga'}` }]),
        [VOLTAR, { menu: 'principal' }],
      ],
    };
  }
  const m = fixos[qual];
  if (!m) return itensDe('principal', { dono });
  return { titulo: m[0], itens: m[1] };
}

const comPrazo = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('demorou')), ms))]);

/** Manda a enquete de um menu. `nome` é o nome da pessoa (para "O que deseja, Wender?"). */
async function enviar(sock, jid, { qual = 'principal', dono = false, nome = '' } = {}) {
  const { titulo, itens } = await itensDe(qual, { dono });
  // A enquete aceita até 12 opções e nomes únicos
  const lista = [];
  const acoes = new Map();
  for (const [texto, acao] of itens) {
    if (lista.length >= 12 || acoes.has(texto)) continue;
    lista.push(texto);
    acoes.set(texto, acao);
  }
  const bot = process.env.BOT_NOME || 'Visão';
  const pergunta = titulo
    ? `${titulo}: o que deseja?`
    : `${bot === 'Visão' ? '🤖' : '🤖'} O que deseja${nome ? `, ${nome}` : ''}?`;
  const enviada = await sock.sendMessage(jid, { poll: { name: pergunta, values: lista, selectableCount: 1 } });
  if (enviada?.key?.id) guardar(enviada, acoes);
  return enviada;
}

function guardar(enviada, acoes) {
  enquetes.set(enviada.key.id, { message: enviada.message, acoes, criada: Date.now() });
  if (enquetes.size > MAX_ENQUETES) {
    const velhas = [...enquetes.entries()].sort((a, b) => a[1].criada - b[1].criada).slice(0, enquetes.size - MAX_ENQUETES);
    for (const [id] of velhas) enquetes.delete(id);
  }
}

const sha = (t) => crypto.createHash('sha256').update(Buffer.from(t)).digest('hex');

/** Decifra um voto e diz qual opção a pessoa escolheu (texto) ou null. */
function opcaoVotada(sock, msg) {
  const voto = msg.message?.pollUpdateMessage;
  const chave = voto?.pollCreationMessageKey;
  const enquete = chave?.id && enquetes.get(chave.id);
  if (!enquete || Date.now() - enquete.criada > VALIDADE_MS) return null;
  const segredo = enquete.message?.messageContextInfo?.messageSecret;
  if (!segredo || !voto.vote) return null;
  const meus = [sock.user?.id, sock.user?.lid].filter(Boolean).map((j) => jidNormalizedUser(j));
  const k = msg.key || {};
  const votantes = [k.participant, k.participantAlt, k.participantPn, k.remoteJid, k.remoteJidAlt, k.senderPn, k.senderLid]
    .filter((j) => j && !String(j).endsWith('@g.us')).map((j) => jidNormalizedUser(j));
  for (const criador of [...new Set(meus)]) {
    for (const votante of [...new Set(votantes)]) {
      try {
        const v = decryptPollVote(voto.vote, { pollEncKey: segredo, pollCreatorJid: criador, pollMsgId: chave.id, voterJid: votante });
        const hashes = (v.selectedOptions || []).map((h) => Buffer.from(h).toString('hex'));
        if (!hashes.length) return { vazio: true, enquete }; // tirou o voto
        for (const texto of enquete.acoes.keys()) if (hashes.includes(sha(texto))) return { texto, acao: enquete.acoes.get(texto), enquete };
        return null;
      } catch { /* tenta o próximo par de ids */ }
    }
  }
  return null;
}

module.exports = { enviar, opcaoVotada, itensDe, enquetes, guardar, sha, VOLTAR };
