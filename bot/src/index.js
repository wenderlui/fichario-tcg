require('dotenv').config();

const path = require('path');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
} = require('@whiskeysockets/baileys');

const { handleCommand, handlePhoto } = require('./commands');
const { conversar } = require('./conversa');
const { calledBot, cleanQuestion, respondeuOBot } = require('./chamada');
const voz = require('./voz');
const fs = require('fs');
const seg = require('./seguranca');
const casa = require('./casa');
const menu = require('./menu'); // menu em enquete do WhatsApp
const acesso = casa.criarAcesso(); // quem pode mandar na casa: CASA_NUMEROS no .env
const { nomeDe } = require('./casa/acesso'); // nome de quem fala: PESSOAS_NOMES no .env
const diagnostico = require('./diagnostico'); // !diagnostico: só DIAGNOSTICO_NUMEROS, no privado
const estado = { versao: null, conectadoDesde: null, quedas: 0 }; // para o !diagnostico

const TEMPO_LIMITE_MS = 60000; // nenhuma resposta passa de 1 minuto
const TEMPO_LIMITE_AUDIO_MS = 100000; // áudio: ouvir + responder + falar
// No grupo: "responder" = só ouve áudios que respondem uma mensagem do bot; "todos" = ouve todos e
// responde quando o áudio começa com "bot" ou "fichário" (manda todos os áudios do grupo para a transcrição).
const VOZ_GRUPO = (process.env.VOZ_GRUPO || 'responder').trim().toLowerCase();
const porMinuto = seg.criarLimitador(Number(process.env.LIMITE_POR_MINUTO || 8), 60000); // anti-spam por pessoa
const jaVi = seg.criarMemoriaDeIds();
let reconexoes = 0;
const db = require('./db');
const { usd } = require('./cards');

const logger = pino({ level: 'warn' });
const GROUP_IDS = (process.env.GROUP_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const NOTIFY_GROUP_ID = (process.env.NOTIFY_GROUP_ID || '').trim();
const { APP_URL } = require('./commands');
const AUTH_DIR = process.env.AUTH_DIR || path.join(__dirname, '..', 'auth');
const CONVERSA_PRIVADO = process.env.CONVERSA_PRIVADO !== '0'; // conversa no privado com o bot

// Mensagens que o bot mandou (as últimas 500). Quando o celular de alguém não consegue abrir uma mensagem
// ("Aguardando mensagem…"), ele pede de novo; sem isto o bot não tinha o que reenviar e a mensagem ficava presa.
const enviadas = new Map();
function guardarEnviada(msg) {
  if (!msg?.key?.id || !msg.message) return;
  enviadas.set(msg.key.id, msg.message);
  if (enviadas.size > 500) enviadas.delete(enviadas.keys().next().value);
}
/** Cache simples no formato que o Baileys pede (contador de tentativas de reenvio). */
function cacheSimples(max = 1000) {
  const m = new Map();
  return {
    get: (k) => m.get(k),
    set: (k, v) => { m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); },
    del: (k) => { m.delete(k); },
    flushAll: () => m.clear(),
  };
}
const tentativas = cacheSimples();

let notifyTimer = null;
const avisados = new Set(); // avisos já mandados nesta execução (evita aviso repetido)

/** Tira os "embrulhos" (mensagem temporária, visualização única…) */
function unwrap(message) {
  let m = message;
  for (let i = 0; i < 5 && m; i++) {
    const inner =
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.documentWithCaptionMessage?.message;
    if (!inner) break;
    m = inner;
  }
  return m;
}

function textOf(m) {
  return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || '';
}

// Versão do WhatsApp Web que o bot diz usar. A versão que vem com o Baileys fica velha de vez em quando
// e o WhatsApp recusa com "405 Connection Failure" (aconteceu em 12/2026). Por isso perguntamos a
// versão atual direto ao web.whatsapp.com e só usamos a do Baileys se isso falhar.
// WA_VERSAO=2.3000.123456 no .env força uma versão.
const VERSAO_RESERVA = [2, 3000, 1056665813];
async function versaoDoWhatsApp() {
  if (process.env.WA_VERSAO) return process.env.WA_VERSAO.split('.').map(Number);
  const aoVivo = await fetchLatestWaWebVersion({ timeout: 10000 }).catch(() => null);
  if (aoVivo?.isLatest) return aoVivo.version;
  // Reserva: a maior entre a do Baileys e uma que funcionava em 01/12/2026.
  const { version: doBaileys } = await fetchLatestBaileysVersion().catch(() => ({ version: null }));
  const version = doBaileys && doBaileys[2] > VERSAO_RESERVA[2] ? doBaileys : VERSAO_RESERVA;
  console.log(`Não consegui ver a versão atual do WhatsApp Web; usando ${version.join('.')}.`);
  return version;
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const version = await versaoDoWhatsApp();
  estado.versao = version;

  const sock = makeWASocket({
    auth: state,
    logger,
    version,
    browser: ['Fichario TCG', 'Chrome', '1.0'],
    // O bot não precisa do histórico de conversas: baixar tudo na conexão deixava o WhatsApp
    // lento para responder e dava "Timed Out" em "init queries".
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    // Sem tempo-limite fixo para as consultas ao WhatsApp (a recomendação da biblioteca).
    defaultQueryTimeoutMs: undefined,
    // Não aparece "online" o tempo todo, para o celular do bot continuar recebendo notificações.
    markOnlineOnConnect: false,
    // Reenvio quando o celular não conseguiu abrir a mensagem do bot ("Aguardando mensagem")
    getMessage: async (key) => enviadas.get(key.id),
    msgRetryCounterCache: tentativas,
  });
  // Guarda tudo o que o bot manda, para poder reenviar se pedirem
  const enviar = sock.sendMessage.bind(sock);
  sock.sendMessage = async (...args) => {
    const r = await enviar(...args);
    guardarEnviada(r);
    return r;
  };
  sock.ev.on('creds.update', saveCreds);

  // Conectar por código (útil em servidor, sem tela para o QR)
  if (process.env.PAIRING_NUMBER && !state.creds.registered) {
    setTimeout(async () => {
      const code = await sock.requestPairingCode(process.env.PAIRING_NUMBER.replace(/\D/g, ''));
      console.log(`\n📱 Código de pareamento: ${code}\n   WhatsApp > Aparelhos conectados > Conectar com número de telefone\n`);
    }, 3000);
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && !process.env.PAIRING_NUMBER) {
      console.log('\nEscaneie o QR abaixo: WhatsApp > Aparelhos conectados > Conectar um aparelho\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') {
      reconexoes = 0;
      estado.conectadoDesde = Date.now();
      console.log('✅ Bot conectado ao WhatsApp');
      startNotifier(sock);
      iniciarVigia(sock);
      iniciarAlertas(sock);
      iniciarDiagnostico(sock);
    }
    if (connection === 'close') {
      clearInterval(notifyTimer);
      estado.quedas++;
      estado.conectadoDesde = null;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        // A sessão salva não vale mais: guarda a pasta antiga e sai. O iniciar-bot.bat liga de novo e mostra um QR novo.
        const antiga = `${AUTH_DIR}-antiga-${Date.now()}`;
        try { fs.renameSync(AUTH_DIR, antiga); } catch {}
        console.log('❌ O WhatsApp desconectou o bot. Vou mostrar um QR novo para conectar de novo.');
        process.exit(1);
      }
      // Espera cada vez mais entre as tentativas (3 s, 6 s, 12 s… até 1 min) para não martelar o WhatsApp.
      const espera = Math.min(60000, 3000 * 2 ** reconexoes++);
      const motivo = code === DisconnectReason.connectionReplaced
        ? ' (outro bot está ligado com a mesma conta: feche as outras janelas do bot ou finalize o Node.js no Gerenciador de Tarefas)'
        : code ? ` (código ${code}${lastDisconnect?.error?.message ? `: ${lastDisconnect.error.message}` : ''})` : '';
      console.log(`Conexão caiu${motivo}, reconectando em ${Math.round(espera / 1000)} s…`);
      setTimeout(() => start().catch((err) => { console.error('Falha ao reconectar:', err.message); process.exit(1); }), espera);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    for (const m of messages) if (m.key?.fromMe) guardarEnviada(m);
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        const ehAudio = Boolean(msg.message && unwrap(msg.message)?.audioMessage);
        await seg.comTempoLimite(onMessage(sock, msg), ehAudio ? TEMPO_LIMITE_AUDIO_MS : TEMPO_LIMITE_MS);
      } catch (err) {
        console.error('Erro ao responder:', err?.message || err);
        // Só responde o erro para quem falou com o bot (o erro vem de dentro de um comando ou conversa).
        await sock.sendMessage(msg.key.remoteJid, { text: seg.mensagemDeErro(err) }, { quoted: msg }).catch(() => {});
      }
    }
  });
}

async function onMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe) return;
  const jid = msg.key.remoteJid;
  if (jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;
  if (jaVi(msg.key.id)) return; // o WhatsApp às vezes entrega a mesma mensagem duas vezes
  if (seg.mensagemAntiga(msg.messageTimestamp)) return; // chegou atrasada (ex.: PC estava desligado)

  const m = unwrap(msg.message);
  const text = seg.limitarTexto(textOf(m).trim());
  const isGroup = jid.endsWith('@g.us');

  if (!acesso.podeBot(msg)) return; // BOT_SO_NUMEROS=1: o bot inteiro só para os números de CASA_NUMEROS
  if (msg.message.pollUpdateMessage || m.pollUpdateMessage) return onVoto(sock, msg, isGroup);
  if (m.audioMessage) return onAudio(sock, msg, m, isGroup);

  // Comando é "!" seguido de letra; "!!!" ou "! " no meio da conversa não é comando.
  if (!/^!\s*[a-zà-ú]/i.test(text)) return onConversation(sock, msg, m, text, isGroup);
  if (!(await liberado(sock, msg))) return;

  const [cmd] = text.slice(1).split(/\s+/);

  // !grupo funciona em qualquer lugar, para descobrir o id
  if (cmd.toLowerCase() === 'grupo') {
    return sock.sendMessage(jid, { text: isGroup ? `Id deste grupo:\n${jid}` : 'Mande isso dentro de um grupo.' }, { quoted: msg });
  }
  if (cmd.toLowerCase() === 'meuid') return sock.sendMessage(jid, { text: casa.meuId(msg) }, { quoted: msg });
  if (/^(menu|opcoes|opções|inicio|início)$/i.test(cmd)) return abrirMenu(sock, msg, isGroup);
  if (/^(diagnostico|diagnóstico|diag)$/i.test(cmd) && diagnostico.podeDiagnostico(msg)) {
    await sock.sendMessage(jid, { text: '🩺 Testando os serviços, leva até 30 s…' }, { quoted: msg });
    const ctx = { sock, ...estado, numerosAlerta: acesso.numeros.length };
    return sock.sendMessage(jid, { text: await diagnostico.diagnosticar(ctx, text.slice(1).split(/\s+/).slice(1).join(' ')) }, { quoted: msg });
  }

  const reply = (content) => sock.sendMessage(jid, content, { quoted: msg });

  // Comandos da casa (!luz, !tv, !pc, !cam, !casa): só para os números liberados, em qualquer chat
  if (casa.qualComando(text)) return comandoDeCasa(sock, msg, text, isGroup, reply);

  if (isGroup && GROUP_IDS.length && !GROUP_IDS.includes(jid)) return;

  // Foto: legenda "!carta" na própria foto, ou responder uma foto com "!carta"
  const quoted = m.extendedTextMessage?.contextInfo?.quotedMessage;
  const quotedImage = quoted && unwrap(quoted).imageMessage;
  const isPhotoCmd = /^!(carta|foto|preco|preço)\s*$/i.test(text);

  if ((m.imageMessage || quotedImage) && isPhotoCmd) {
    const target = m.imageMessage ? { key: msg.key, message: m } : { key: msg.key, message: unwrap(quoted) };
    const image = m.imageMessage || quotedImage;
    await sock.sendPresenceUpdate('composing', jid);
    const buffer = await downloadMediaMessage(target, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
    return handlePhoto(buffer, image.mimetype, reply);
  }

  await sock.sendPresenceUpdate('composing', jid);
  return handleCommand(text, reply);
}

/** Roda um comando da casa se a pessoa puder. Quem não pode recebe um aviso curto (no grupo, nada). */
async function comandoDeCasa(sock, msg, texto, isGroup, reply) {
  const p = casa.permissao(acesso, msg, isGroup);
  if (p === 'negado') return isGroup ? undefined : reply({ text: casa.RESPOSTAS.negado });
  if (p === 'privado') return reply({ text: casa.RESPOSTAS.privado });
  await sock.sendPresenceUpdate('composing', msg.key.remoteJid);
  return casa.rodar(texto, reply, { pessoa: quem(msg) });
}

/** Abre o menu em enquete. Os donos veem a casa; os outros, só cartas e trocas. */
async function abrirMenu(sock, msg, isGroup, qual = 'principal') {
  const dono = casa.permissao(acesso, msg, isGroup) === 'rodar';
  const nome = nomeDe(msg) || msg.pushName || '';
  try {
    await menu.enviar(sock, msg.key.remoteJid, { qual, dono, nome });
  } catch (err) {
    console.error('Menu falhou:', err.message);
    await sock.sendMessage(msg.key.remoteJid, { text: `Olá${nome ? `, ${nome}` : ''}. Eu sou o ${process.env.BOT_NOME || 'Visão'}. Mande *!ajuda* para ver o que eu faço.` });
  }
}

/** Voto numa enquete do menu: abre o submenu ou roda o comando, como se a pessoa tivesse digitado. */
async function onVoto(sock, msg, isGroup) {
  const r = menu.opcaoVotada(sock, msg);
  if (!r || r.vazio) return;
  const jid = msg.key.remoteJid;
  if (r.acao.menu) return abrirMenu(sock, msg, isGroup, r.acao.menu);
  if (r.acao.texto) return sock.sendMessage(jid, { text: r.acao.texto });
  if (r.acao.cmd) {
    // Mesmo caminho de uma mensagem digitada (permissões, anti-spam…), sem citar (a "mensagem" não existe)
    const falsa = { key: { ...msg.key, id: `${msg.key.id}-menu` }, message: { conversation: r.acao.cmd }, messageTimestamp: Math.floor(Date.now() / 1000), pushName: msg.pushName };
    const semCitar = new Proxy(sock, { get: (t, p) => (p === 'sendMessage' ? (j, c, o = {}) => t.sendMessage(j, c, { ...o, quoted: undefined }) : t[p]) });
    return onMessage(semCitar, falsa);
  }
}

/** Frase normal ou áudio pedindo algo da casa ("apaga a luz da sala"): só para os números liberados, sem gastar o Claude. */
async function pedidoDeCasa(msg, pergunta, isGroup) {
  if (casa.permissao(acesso, msg, isGroup) !== 'rodar') return null;
  // Palavras-chave primeiro (grátis); se não der, o Haiku tenta (só quando a frase fala de algo da casa)
  return casa.entenderCasa(pergunta, quem(msg)) || (await casa.entenderComIA(pergunta));
}
const quem = (msg) => msg.key.participant || msg.key.remoteJid;

/** Anti-spam: até LIMITE_POR_MINUTO mensagens por pessoa por minuto. Avisa uma vez e depois ignora. */
async function liberado(sock, msg) {
  const pessoa = msg.key.participant || msg.key.remoteJid;
  const r = porMinuto(pessoa);
  if (r === 'avisar') {
    await sock.sendMessage(msg.key.remoteJid, { text: '✋ Calma! Muitas mensagens em pouco tempo. Espera 1 minuto que eu respondo de novo.' }, { quoted: msg });
  }
  return r === 'ok';
}

/** Mensagem sem "!": conversa com o Claude (no privado, ou no grupo quando chamam o bot). */
async function onConversation(sock, msg, m, text, isGroup) {
  const jid = msg.key.remoteJid;
  if (isGroup) {
    if (GROUP_IDS.length && !GROUP_IDS.includes(jid)) return;
    if (!calledBot(sock, m, text)) return;
  } else if (!CONVERSA_PRIVADO) {
    return;
  }
  if (!(await liberado(sock, msg))) return;
  const reply = (content) => sock.sendMessage(jid, content, { quoted: msg });
  await sock.sendPresenceUpdate('composing', jid);

  // Foto mandada para o bot (no privado, ou marcando o bot no grupo): identifica a carta
  if (m.imageMessage) {
    const buffer = await downloadMediaMessage({ key: msg.key, message: m }, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
    return handlePhoto(buffer, m.imageMessage.mimetype, reply);
  }

  const question = cleanQuestion(sock, text);
  // Só o nome do bot ("Visão"), "menu" ou "oi": abre o menu em enquete
  if (!question || /^(menu|opcoes|opções|inicio|início|oi|ola|olá)[!.?]*$/i.test(question)) return abrirMenu(sock, msg, isGroup);
  const daCasa = await pedidoDeCasa(msg, question, isGroup);
  if (daCasa) return casa.rodar(daCasa, reply, { pessoa: quem(msg) });
  const pessoa = msg.key.participant || jid;
  const answer = await conversar({ chat: jid, pessoa, nome: nomeDe(msg) || msg.pushName || '', texto: question });
  if (answer.comando) return handleCommand(answer.comando, reply);
  return reply({ text: answer.texto });
}

/** Áudio: transcreve, responde como uma conversa normal (por escrito) e manda a resposta também em áudio. */
async function onAudio(sock, msg, m, isGroup) {
  const jid = msg.key.remoteJid;
  const chamou = isGroup && respondeuOBot(sock, m);
  if (isGroup) {
    if (GROUP_IDS.length && !GROUP_IDS.includes(jid)) return;
    if (!chamou && VOZ_GRUPO !== 'todos') return; // áudio da galera entre si: o bot não escuta
  } else if (!CONVERSA_PRIVADO) {
    return;
  }
  const reply = (content) => sock.sendMessage(jid, content, { quoted: msg });
  if (!voz.podeOuvir) {
    if (isGroup && !chamou) return;
    return reply({ text: '🎤 Ainda não entendo áudio: falta ligar a voz no bot (GROQ_API_KEY no .env). Escreve a pergunta que eu respondo!' });
  }
  if (!(await liberado(sock, msg))) return;
  const segundos = Number(m.audioMessage.seconds || 0);
  if (segundos > voz.MAX_SEGUNDOS) {
    if (isGroup && !chamou) return;
    return reply({ text: `🎤 Áudio muito longo (${segundos} s). Manda um de até ${voz.MAX_SEGUNDOS} segundos, por favor.` });
  }

  await sock.sendPresenceUpdate('composing', jid);
  const buffer = await downloadMediaMessage({ key: msg.key, message: m }, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
  const ouvido = await voz.transcrever(buffer, m.audioMessage.mimetype);
  if (isGroup && !chamou && !/^\s*(bot|fich[aá]rio)\b/i.test(ouvido)) return; // VOZ_GRUPO=todos: não chamaram o bot
  const question = cleanQuestion(sock, seg.limitarTexto(ouvido));
  if (!question) return reply({ text: '🎤 Não consegui entender o áudio 😕 Fala mais perto do celular ou escreve a pergunta.' });

  // O que foi entendido vai no começo da primeira resposta; o texto de tudo vira a resposta em áudio.
  const escrito = [];
  let primeira = true;
  const replyAudio = (content) => {
    const cabecalho = primeira ? `🎤 _“${question}”_\n\n` : '';
    primeira = false;
    escrito.push(content.caption || content.text || '');
    if (content.caption != null) return reply({ ...content, caption: cabecalho + content.caption });
    if (content.text != null) return reply({ ...content, text: cabecalho + content.text });
    return reply(content);
  };

  const daCasa = await pedidoDeCasa(msg, question, isGroup);
  if (daCasa) {
    await casa.rodar(daCasa, replyAudio, { pessoa: quem(msg) });
  } else {
    const pessoa = msg.key.participant || jid;
    const answer = await conversar({ chat: jid, pessoa, nome: nomeDe(msg) || msg.pushName || '', texto: question });
    if (answer.comando) await handleCommand(answer.comando, replyAudio);
    else await replyAudio({ text: answer.texto });
  }

  const audio = await voz.respostaEmAudio(escrito.join('\n'));
  if (audio) {
    await sock.sendPresenceUpdate('recording', jid);
    await sock.sendMessage(jid, audio, { quoted: msg });
  }
}

/** Vigia das câmeras Blink: vídeo novo no pen drive vai para o PC e o aviso vai no privado dos donos. */
let vigiaTimer = null;
let alertasTimer = null;
/** Alertas automáticos (bom dia, fotos, carro): só no privado dos donos, sem Claude. */
function iniciarAlertas(sock) {
  clearInterval(alertasTimer);
  if (!acesso.numeros.length) return;
  alertasTimer = require('./alertas').iniciar(async (conteudo) => {
    const msg = typeof conteudo === 'string' ? { text: conteudo } : conteudo;
    for (const n of acesso.numeros) await sock.sendMessage(await jidDe(sock, n), msg).catch((e) => console.error('Alerta falhou:', e.message));
  });
}
// Diagnóstico da manhã e aviso de login (Blink/Bluelink): só para DIAGNOSTICO_NUMEROS
let diagTimer = null;
function iniciarDiagnostico(sock) {
  clearInterval(diagTimer);
  const numeros = String(process.env.DIAGNOSTICO_NUMEROS || '').split(/[,;\s]+/).map((n) => n.replace(/\D/g, '')).filter((n) => n.length >= 10);
  if (!numeros.length) return;
  diagTimer = diagnostico.iniciar(async (texto) => {
    for (const n of numeros) await sock.sendMessage(await jidDe(sock, n), { text: texto }).catch((e) => console.error('Aviso do diagnóstico falhou:', e.message));
  }, () => ({ sock, ...estado, numerosAlerta: acesso.numeros.length }));
}
// O WhatsApp diz o id certo do número (no Brasil, às vezes com ou sem o 9 da frente)
const jids = new Map();
async function jidDe(sock, n) {
  if (!jids.has(n)) {
    const [r] = await sock.onWhatsApp(n).catch(() => []);
    jids.set(n, r?.exists && r.jid ? r.jid : `${n}@s.whatsapp.net`);
  }
  return jids.get(n);
}
function iniciarVigia(sock) {
  clearInterval(vigiaTimer);
  vigiaTimer = require('./casa/vigia').iniciar(async (conteudo) => {
    for (const n of acesso.numeros) await sock.sendMessage(`${n}@s.whatsapp.net`, conteudo).catch((e) => console.error('Aviso da câmera falhou:', e.message));
  });
}

/** A cada 30s, avisa no grupo os pedidos de troca novos e aceitos */
function startNotifier(sock) {
  clearInterval(notifyTimer);
  if (!NOTIFY_GROUP_ID || !db.supabase) return;

  let rodando = false;
  notifyTimer = setInterval(async () => {
    if (rodando) return; // a rodada anterior ainda não terminou
    rodando = true;
    try {
      const list = await db.pendingNotifications();
      for (const r of list) {
        const chave = `${r.id}:${r.status}`;
        if (avisados.has(chave)) {
          // Já foi mandado, só faltou marcar no banco: tenta marcar de novo, sem mandar outra vez.
          await db.markNotified(r.id, r.status).catch(() => {});
          continue;
        }
        const wanted = r.wanted ? `*${r.wanted.name}* (${usd(r.wanted.price_usd)})` : 'uma carta';
        const offered = r.offered ? ` oferecendo *${r.offered.name}* (${usd(r.offered.price_usd)})` : '';
        const text =
          r.status === 'pendente'
            ? `🔄 *Novo pedido de troca*\n${r.from.display_name} quer ${wanted} de ${r.to.display_name}${offered}.` +
              (r.message ? `\n💬 “${r.message}”` : '') +
              `\n\nResponder no app: ${APP_URL}/trocas`
            : `🤝 *Troca aceita!*\n${r.to.display_name} aceitou trocar ${wanted} com ${r.from.display_name}${offered}. Agora é só combinar a entrega.`;
        await sock.sendMessage(NOTIFY_GROUP_ID, { text });
        avisados.add(chave);
        await db.markNotified(r.id, r.status).catch((err) => console.error('Não marquei o aviso no banco:', err.message));
      }
    } catch (err) {
      console.error('Erro nos avisos de troca:', err.message);
    } finally {
      rodando = false;
    }
  }, 30000);
}

// Erro inesperado: registra e sai; o iniciar-bot.bat liga o bot de novo em 10 s.
process.on('unhandledRejection', (err) => console.error('Erro não tratado:', err?.message || err));
process.on('uncaughtException', (err) => {
  console.error('Erro grave, reiniciando:', err?.message || err);
  process.exit(1);
});

start().catch((err) => {
  console.error('Não consegui ligar o bot:', err?.message || err);
  process.exit(1);
});
