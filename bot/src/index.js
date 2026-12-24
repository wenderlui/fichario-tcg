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
const sexta = require('./sexta'); // cérebro único com a Sexta-feira (IA local do PC)
const { nomeDe, digitos, variantes, idsDe } = require('./casa/acesso'); // nome de quem fala: PESSOAS_NOMES no .env
const recados = require('./recados'); // recados para a família: CONTATOS no .env
const despertador = require('./despertador'); // despertador: só os donos (CASA_NUMEROS), no privado
const agenda = despertador.criarAgenda();
const diagnostico = require('./diagnostico'); // !diagnostico: só DIAGNOSTICO_NUMEROS, no privado
const climaAlertas = require('./clima-alertas'); // alertas de chuva/neve/vento: só os donos, e na tela da Sexta
const criptoAlertas = require('./cripto-alertas'); // alertas de cripto (+/-10% em 24 h): só os donos, e na tela da Sexta
const vigiaClima = climaAlertas.criarVigia();
const vigiaCripto = criptoAlertas.criarVigia();
const estado = { versao: null, conectadoDesde: null, quedas: 0 }; // para o !diagnostico

const TEMPO_LIMITE_MS = 60000; // nenhuma resposta passa de 1 minuto
const TEMPO_LIMITE_AUDIO_MS = 100000; // áudio: ouvir + responder + falar
// No grupo: "responder" = só ouve áudios que respondem uma mensagem do bot; "todos" = ouve todos e
// responde quando o áudio começa com "bot" ou "fichário" (manda todos os áudios do grupo para a transcrição).
const VOZ_GRUPO = (process.env.VOZ_GRUPO || 'responder').trim().toLowerCase();
const porMinuto = seg.criarLimitador(Number(process.env.LIMITE_POR_MINUTO || 8), 60000); // anti-spam por pessoa
const jaVi = seg.criarMemoriaDeIds();
// Foto e áudio gastam crédito (Claude) e cota (Groq): teto por pessoa e no total, como a conversa já tem.
const midiaPorHora = seg.criarLimitador(Number(process.env.MIDIA_LIMITE_HORA || 30), 3600000);
const midiaPorDia = seg.criarLimitador(Number(process.env.MIDIA_LIMITE_DIA || 200), 24 * 3600000);
const MAX_MIDIA = 8 * 1024 * 1024; // bytes
const avisosPorHora = seg.criarLimitador(20, 3600000); // avisos de troca no grupo; o que passar sai na hora seguinte
const ATRASO_CASA_MIN = 3; // pedido da casa mais velho que isso não é feito (ex.: "destravar" que chegou atrasado)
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
  sock.sendMessage = async (jid, conteudo, ...resto) => {
    // Sem prévia de links: para montar a prévia, o PC abria qualquer link que aparecesse no texto,
    // até um escrito por alguém de fora (o que mostra o endereço de internet da casa).
    const c = conteudo && typeof conteudo.text === 'string' && conteudo.linkPreview === undefined ? { ...conteudo, linkPreview: null } : conteudo;
    const r = await enviar(await paraLid(sock, jid), c, ...resto);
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
      iniciarAlertasAuto(sock);
      iniciarDiagnostico(sock);
      iniciarDespertador(sock);
      ligarSexta(sock);
      // Aprende o id "@lid" dos donos e dos contatos, para reconhecer quem fala mesmo se o número não vier junto
      (async () => { for (const n of conhecidos()) await jidDe(sock, n); })().catch(() => {});
    }
    if (connection === 'close') {
      clearInterval(notifyTimer);
      { const pn = require('./painel'); pn.deps.avisar = null; pn.deps.perguntar = null; } // a Sexta vê "WhatsApp desconectado"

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
  completarNumero(msg);
  const jid = msg.key.remoteJid;
  if (jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;
  if (jaVi(msg.key.id)) return; // o WhatsApp às vezes entrega a mesma mensagem duas vezes
  const contato = !acesso.podeCasa(msg) && recados.contatoDe(msg); // só no privado
  if (contato) return respostaDeContato(sock, msg, contato);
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
  if (/^(menu|opcoes|opções|inicio|início)$/i.test(cmd) && (!isGroup || !GROUP_IDS.length || GROUP_IDS.includes(jid))) return abrirMenu(sock, msg, isGroup);
  if (/^(diagnostico|diagnóstico|diag)$/i.test(cmd) && diagnostico.podeDiagnostico(msg)) {
    await sock.sendMessage(jid, { text: '🩺 Testando os serviços, leva até 30 s…' }, { quoted: msg });
    const ctx = { sock, ...estado, numerosAlerta: acesso.numeros.length, numeros: acesso.numeros };
    return sock.sendMessage(jid, { text: await diagnostico.diagnosticar(ctx, text.slice(1).split(/\s+/).slice(1).join(' ')) }, { quoted: msg });
  }

  const reply = (content) => sock.sendMessage(jid, content, { quoted: msg });

  if (await tratarRecado(sock, msg, text, isGroup, reply)) return;
  if (await tratarPergunta(msg, text, isGroup, reply)) return;
  if (await tratarDespertador(sock, msg, text, isGroup, reply)) return;
  if (await tratarAlertasAuto(msg, text, reply)) return;

  // Comandos da casa (!luz, !tv, !pc, !cam, !casa, !painel): só para os números liberados, em qualquer chat
  if (casa.qualComando(text)) return comandoDeCasa(sock, msg, text, isGroup, reply, m);

  if (isGroup && GROUP_IDS.length && !GROUP_IDS.includes(jid)) return;

  // Foto: legenda "!carta" na própria foto, ou responder uma foto com "!carta"
  const quoted = m.extendedTextMessage?.contextInfo?.quotedMessage;
  const quotedImage = quoted && unwrap(quoted).imageMessage;
  const isPhotoCmd = /^!(carta|foto|preco|preço)\s*$/i.test(text);

  if ((m.imageMessage || quotedImage) && isPhotoCmd) {
    const target = m.imageMessage ? { key: msg.key, message: m } : { key: msg.key, message: unwrap(quoted) };
    const image = m.imageMessage || quotedImage;
    if (!(await midiaLiberada(sock, msg, image))) return;
    await sock.sendPresenceUpdate('composing', jid);
    const buffer = await downloadMediaMessage(target, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
    return handlePhoto(buffer, image.mimetype, reply);
  }

  await sock.sendPresenceUpdate('composing', jid);
  return handleCommand(text, reply);
}

/** Roda um comando da casa se a pessoa puder. Quem não pode recebe um aviso curto (no grupo, nada). */
async function comandoDeCasa(sock, msg, texto, isGroup, reply, m = {}) {
  const p = casa.permissao(acesso, msg, isGroup);
  if (p === 'negado') return isGroup ? undefined : reply({ text: casa.RESPOSTAS.negado });
  if (p === 'privado') return reply({ text: casa.RESPOSTAS.privado });
  if (atrasado(msg)) return reply({ text: ATRASADO });
  await sock.sendPresenceUpdate('composing', msg.key.remoteJid);
  // "!painel" com foto (na legenda ou respondendo uma foto): a foto vai junto para o painel
  let imagem = null;
  if (casa.qualComando(texto) === 'painel') {
    const citada = unwrap(m.extendedTextMessage?.contextInfo?.quotedMessage);
    const comFoto = m.imageMessage ? m : citada?.imageMessage ? citada : null;
    if (comFoto) {
      if (!(await midiaLiberada(sock, msg, comFoto.imageMessage))) return;
      imagem = await downloadMediaMessage({ key: msg.key, message: comFoto }, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage }).catch(() => null);
      if (!imagem) return reply({ text: '📺 Não consegui baixar essa foto. Manda de novo, por favor.' });
    }
  }
  return casa.rodar(texto, reply, { pessoa: quem(msg), nome: nomeDe(msg) || msg.pushName || '', imagem });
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
    const falsa = { key: { ...msg.key, id: `${msg.key.id}-menu` }, message: { conversation: r.acao.cmd }, messageTimestamp: msg.messageTimestamp || Math.floor(Date.now() / 1000), pushName: msg.pushName };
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

const ATRASADO = '⏰ Esse pedido chegou atrasado e eu não fiz nada. Se ainda quiser, mande de novo.';
const atrasado = (msg) => seg.mensagemAntiga(msg.messageTimestamp, ATRASO_CASA_MIN);

/** Foto ou áudio: confere o tamanho e os limites antes de baixar. Os donos só têm o limite de tamanho. */
async function midiaLiberada(sock, msg, midia) {
  const avisar = (text) => sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  if (Number(midia.fileLength?.low ?? midia.fileLength ?? 0) > MAX_MIDIA) {
    await avisar('📦 Esse arquivo é grande demais para mim. Manda um menor, por favor.');
    return false;
  }
  if (acesso.podeCasa(msg)) return true;
  const r = midiaPorHora(quem(msg));
  const d = r === 'ok' ? midiaPorDia('todos') : r;
  if (d === 'avisar') await avisar('😅 Já recebi muitas fotos e áudios por agora. Tenta mais tarde, ou use *!carta nome número*.');
  return d === 'ok';
}

// ---------- recados para a família (CONTATOS no .env) ----------
const ultimoDono = new Map(); // número do contato → número do dono que mandou o último recado
const donoDe = (msg) => acesso.numeros.find((n) => variantes(n).some((v) => idsDe(msg).includes(v))) || acesso.numeros[0];

/** "manda pra mãe: …" e o "sim" que confirma. Só donos, só no privado. Devolve true se tratou a mensagem. */
async function tratarRecado(sock, msg, texto, isGroup, reply) {
  if (isGroup || !acesso.podeCasa(msg)) return false;
  const eu = quem(msg);
  const r = recados.responder(eu, texto);
  if (r?.cancelado) { await reply({ text: '💌 Cancelado, não mandei nada.' }); return true; }
  if (r?.mandar) {
    const { contato, texto: recado } = r.mandar;
    if (atrasado(msg)) { await reply({ text: ATRASADO }); return true; }
    await sock.sendMessage(`${contato.numero}@s.whatsapp.net`, { text: recados.textoDoRecado(recado, nomeDe(msg) || msg.pushName || '') });
    ultimoDono.set(contato.numero, donoDe(msg));
    await reply({ text: `💌 Mandei para *${contato.nome}*. Se responder, eu te encaminho.` });
    return true;
  }
  const pedido = recados.entender(texto);
  if (!pedido) return false;
  await reply({ text: recados.preparar(eu, pedido) });
  return true;
}

// ---------- despertador (só donos, só no privado) ----------
/** Donos com nome em PESSOAS_NOMES: [{ nome, numero }] (para "acorda a Rafaela às 7"). */
function donosComNome() {
  return acesso.numeros.map((n) => ({ numero: n, nome: nomeDe({ key: { remoteJid: `${n}@s.whatsapp.net` } }) })).filter((d) => d.nome);
}
/** "me acorda às 6:30", "!despertador", "cancelar despertador 2", "acordei"… Devolve true se tratou a mensagem. */
async function tratarDespertador(sock, msg, texto, isGroup, reply) {
  if (isGroup) return false;
  const nomes = donosComNome();
  const pedido = despertador.entender(texto, nomes.map((d) => d.nome));
  if (!pedido) return false;
  if (!acesso.podeCasa(msg)) {
    if (pedido.acao === 'acordei' || pedido.acao === 'soneca') return false;
    await reply({ text: '⏰ O despertador é só para os donos do bot.' });
    return true;
  }
  const eu = donoDe(msg);
  if (pedido.acao === 'acordei') {
    if (!agenda.parar(eu)) return false; // nada tocando: segue a conversa normal
    await reply({ text: '☀️ Bom dia! Parei o despertador.' });
    return true;
  }
  if (pedido.acao === 'soneca') {
    const min = agenda.soneca(eu);
    if (min == null) return false;
    await reply({ text: `😴 Soneca: toco de novo em ${min} minutos.` });
    return true;
  }
  if (pedido.acao === 'listar') { await reply({ text: agenda.listaTexto(eu) }); return true; }
  if (pedido.acao === 'cancelar') { await reply({ text: agenda.cancelar(eu, pedido.qual).texto }); return true; }
  if (pedido.acao === 'erro') {
    await reply({ text: pedido.motivo === 'tempo' ? '⏰ Esse tempo não dá. Use até 24 horas.' : `⏰ Não entendi o horário.\n\n${despertador.AJUDA}` });
    return true;
  }
  const alvo = pedido.para ? nomes.find((d) => d.nome === pedido.para) : null;
  const r = agenda.criar(pedido, { dono: eu, para: alvo ? alvo.numero : eu, nomePara: alvo && alvo.numero !== eu ? alvo.nome : null });
  if (r.erro) { await reply({ text: `⏰ ${r.erro}` }); return true; }
  const c = despertador.config();
  const como = c.modo === 'whatsapp' ? 'mensagem e áudio aqui no WhatsApp' : c.modo === 'ligacao' ? 'ligação no celular' : `mensagem aqui e, se não responder em ${c.ligarAposMin} min, ligação`;
  await reply({ text: `⏰ Combinado: ${despertador.descrever(r.alarme)}. Vou acordar com ${como}.\nPara ver ou cancelar: *!despertador*.` });
  return true;
}
let despertadorTimer = null;
function iniciarDespertador(sock) {
  clearInterval(despertadorTimer);
  const acoes = {
    enviar: async (n, conteudo) => sock.sendMessage(await jidDe(sock, n), conteudo),
    audio: (texto) => voz.respostaEmAudio(texto),
    ligar: (n, texto) => despertador.ligarTwilio(n, texto),
  };
  let rodando = false;
  despertadorTimer = setInterval(async () => {
    if (rodando) return;
    rodando = true;
    try { await agenda.passo(acoes); } catch (e) { console.error('Despertador falhou:', e.message); } finally { rodando = false; }
  }, 20000);
}

/** O contato respondeu: encaminha (texto, foto ou áudio) para quem mandou o último recado. O bot não conversa com ele. */
async function respostaDeContato(sock, msg, contato) {
  const m = unwrap(msg.message);
  if (!textOf(m) && !m.imageMessage && !m.audioMessage && !m.videoMessage && !m.documentMessage && !m.stickerMessage && !m.locationMessage) return; // reação, aviso do sistema…
  const dono = ultimoDono.get(contato.numero) || acesso.numeros[0];
  if (!dono) return;
  const jid = `${dono}@s.whatsapp.net`;
  await sock.sendMessage(jid, { text: `💌 *${contato.nome}* mandou:` });
  await sock.sendMessage(jid, { forward: msg });
}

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
    if (!(await midiaLiberada(sock, msg, m.imageMessage))) return;
    const buffer = await downloadMediaMessage({ key: msg.key, message: m }, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
    return handlePhoto(buffer, m.imageMessage.mimetype, reply);
  }

  const question = cleanQuestion(sock, text);
  // Só o nome do bot ("Visão"), "menu" ou "oi": abre o menu em enquete
  if (!question || /^(menu|opcoes|opções|inicio|início|oi|ola|olá)[!.?]*$/i.test(question)) return abrirMenu(sock, msg, isGroup);
  if (await tratarRecado(sock, msg, question, isGroup, reply)) return;
  if (await tratarPergunta(msg, question, isGroup, reply)) return;
  if (await tratarDespertador(sock, msg, question, isGroup, reply)) return;
  const daCasa = await pedidoDeCasa(msg, question, isGroup);
  if (daCasa && atrasado(msg)) return reply({ text: ATRASADO });
  if (daCasa) return casa.rodar(daCasa, reply, { pessoa: quem(msg), nome: nomeDe(msg) || msg.pushName || '' });
  const daSexta = await falarComSexta(msg, question, isGroup);
  if (daSexta) return reply({ text: daSexta });
  const pessoa = msg.key.participant || jid;
  const answer = await conversar({ chat: jid, pessoa, nome: nomeDe(msg) || msg.pushName || '', texto: question });
  if (answer.comando) return handleCommand(answer.comando, reply);
  return reply({ text: answer.texto });
}

/** Cérebro único: dono no privado conversa com a Sexta (mesma memória do iPad). null = segue com o Claude do bot. */
async function falarComSexta(msg, texto, isGroup) {
  if (!sexta.usarSexta({ isGroup, dono: acesso.podeCasa(msg), texto })) return null;
  return sexta.conversar({ texto, pessoa: nomeDe(msg) || msg.pushName || '' });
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

  if (!(await midiaLiberada(sock, msg, m.audioMessage))) return;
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

  if (await tratarRecado(sock, msg, question, isGroup, reply)) return;
  if (await tratarPergunta(msg, question, isGroup, reply)) return;
  if (await tratarDespertador(sock, msg, question, isGroup, reply)) return;
  const daCasa = await pedidoDeCasa(msg, question, isGroup);
  if (daCasa && atrasado(msg)) return reply({ text: ATRASADO });
  if (daCasa) {
    await casa.rodar(daCasa, replyAudio, { pessoa: quem(msg), nome: nomeDe(msg) || msg.pushName || '' });
  } else {
    const daSexta = await falarComSexta(msg, question, isGroup);
    if (daSexta) await replyAudio({ text: daSexta });
    else {
      const pessoa = msg.key.participant || jid;
      const answer = await conversar({ chat: jid, pessoa, nome: nomeDe(msg) || msg.pushName || '', texto: question });
      if (answer.comando) await handleCommand(answer.comando, replyAudio);
      else await replyAudio({ text: answer.texto });
    }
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
// ---------- Sexta-feira: avisos e perguntas sim/não que vêm do painel do PC ----------
const perguntas = require('./perguntas');
/** "donos" = todos de CASA_NUMEROS; um nome de PESSOAS_NOMES ("Rafaela") = só aquela pessoa. */
function numerosPara(para) {
  const p = String(para || 'donos').trim().toLowerCase();
  if (!p || p === 'donos' || p === 'todos') return acesso.numeros;
  const achou = donosComNome().filter((d) => d.nome.toLowerCase() === p);
  return achou.length ? achou.map((d) => d.numero) : acesso.numeros;
}
function ligarSexta(sock) {
  const painel = require('./painel');
  painel.deps.avisar = async (texto, para) => {
    let n = 0;
    for (const num of numerosPara(para)) await sock.sendMessage(await jidDe(sock, num), { text: texto }).then(() => n++).catch((e) => console.error('Aviso da Sexta falhou:', e.message));
    return n;
  };
  painel.deps.perguntar = async ({ id, texto, para, validadeMin }) => {
    const nums = numerosPara(para);
    perguntas.registrar({ id, texto, numeros: nums, validadeMin });
    let n = 0;
    for (const num of nums) await sock.sendMessage(await jidDe(sock, num), { text: `${texto}\n\n_Responda *sim* ou *não*._` }).then(() => n++).catch((e) => console.error('Pergunta da Sexta falhou:', e.message));
    return n;
  };
}
/** "sim"/"não" para uma pergunta da Sexta. A Sexta faz o combinado e diz o que responder. */
async function tratarPergunta(msg, texto, isGroup, reply) {
  if (isGroup || !acesso.podeCasa(msg)) return false;
  const eu = donoDe(msg);
  if (!perguntas.temAberta(eu)) return false;
  const r = perguntas.responder(eu, texto);
  if (!r) return false;
  const base = String(process.env.SEXTA_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/api/resposta`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sexta-Token': String(process.env.SEXTA_TOKEN || '') },
      body: JSON.stringify({ id: r.id, resposta: r.resposta, pessoa: nomeDe(msg) || msg.pushName || '' }),
      signal: AbortSignal.timeout(20000),
    });
    const j = await res.json().catch(() => ({}));
    await reply({ text: j.texto || (res.ok ? (r.resposta ? '👍 Combinado.' : '👌 Tudo bem, não faço.') : '😕 A Sexta não conseguiu agora. Tenta pelo painel.') });
  } catch {
    await reply({ text: '😕 A Sexta (painel do PC) não respondeu. Ela está ligada?' });
  }
  return true;
}

/** !alertaclima / !alertacripto: só os donos (CASA_NUMEROS). */
async function tratarAlertasAuto(msg, texto, reply) {
  const pc = climaAlertas.entender(texto);
  const pk = !pc && criptoAlertas.entender(texto);
  if (!pc && !pk) return false;
  if (!acesso.podeCasa(msg)) return false;
  await reply({ text: pc ? vigiaClima.comando(pc) : vigiaCripto.comando(pk) });
  return true;
}
/** Alertas automáticos de clima e cripto: privado dos donos e tela da Sexta-feira (SEXTA_URL/SEXTA_TOKEN). */
let alertasAutoTimer = null;
function iniciarAlertasAuto(sock) {
  clearInterval(alertasAutoTimer);
  if (!acesso.numeros.length) return;
  const enviar = async (texto) => {
    for (const n of acesso.numeros) await sock.sendMessage(await jidDe(sock, n), { text: texto }).catch((e) => console.error('Alerta automático falhou:', e.message));
  };
  let rodando = false;
  alertasAutoTimer = setInterval(async () => {
    if (rodando) return;
    rodando = true;
    try {
      await vigiaClima.passo({ enviar, painel: (a) => climaAlertas.mandarParaPainel(a) });
      await vigiaCripto.passo({ enviar, painel: (a) => criptoAlertas.mandarParaPainel(a) });
    } catch (e) { console.error('Alertas automáticos falharam:', e.message); } finally { rodando = false; }
  }, 60000);
}
// Diagnóstico da manhã e aviso de login (Blink/Bluelink): só para DIAGNOSTICO_NUMEROS
let diagTimer = null;
function iniciarDiagnostico(sock) {
  clearInterval(diagTimer);
  const numeros = String(process.env.DIAGNOSTICO_NUMEROS || '').split(/[,;\s]+/).map((n) => n.replace(/\D/g, '')).filter((n) => n.length >= 10);
  if (!numeros.length) return;
  diagTimer = diagnostico.iniciar(async (texto) => {
    for (const n of numeros) await sock.sendMessage(await jidDe(sock, n), { text: texto }).catch((e) => console.error('Aviso do diagnóstico falhou:', e.message));
  }, () => ({ sock, ...estado, numerosAlerta: acesso.numeros.length, numeros: acesso.numeros }));
}
// O WhatsApp diz o id certo do número (no Brasil, às vezes com ou sem o 9 da frente).
// Desde 12/2026 ele recusa ("bad-request") abrir conversa nova pelo número: tem que ser pelo id "@lid".
const jids = new Map();
const numeroDoLid = new Map(); // id "@lid" → número, só de quem o bot conhece (donos e contatos)
const conhecidos = () => [...new Set([...acesso.numeros, ...recados.contatos().map((c) => c.numero)])];
/** Mensagem que veio só com o id "@lid": põe o número junto, para as permissões funcionarem. */
function completarNumero(msg) {
  const k = msg.key;
  if (k.senderPn || k.participantPn) return;
  const de = String(k.participant || k.remoteJid || '');
  const n = de.endsWith('@lid') && numeroDoLid.get(digitos(de));
  if (n) k.senderPn = `${n}@s.whatsapp.net`;
}
async function jidDe(sock, n) {
  if (!jids.has(n)) {
    const [r] = (await seg.comTempoLimite(sock.onWhatsApp(n), 15000).catch(() => null)) || [];
    if (!r?.exists) return `${n}@s.whatsapp.net`; // não guarda a falha: tenta de novo no próximo envio
    jids.set(n, r.lid || r.jid);
    if (r.lid) numeroDoLid.set(digitos(r.lid), n);
  }
  return jids.get(n);
}
/** Troca "número@s.whatsapp.net" pelo id "@lid"; grupos e ids "@lid" passam direto. */
async function paraLid(sock, jid) {
  const n = /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(jid)?.[1];
  return n ? jidDe(sock, n) : jid;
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
        // Nomes e recado são escritos por quem tem conta no app (o cadastro é aberto): nunca repetir links no grupo.
        for (const p of [r.from, r.to]) if (p) p.display_name = seg.textoDeFora(String(p.display_name || '').replace(/\./g, ' '), 40) || 'alguém';
        for (const c of [r.wanted, r.offered]) if (c) c.name = seg.textoDeFora(c.name, 80) || 'carta';
        const recado = seg.textoDeFora(r.message);
        const chave = `${r.id}:${r.status}`;
        if (avisados.has(chave)) {
          // Já foi mandado, só faltou marcar no banco: tenta marcar de novo, sem mandar outra vez.
          await db.markNotified(r.id, r.status).catch(() => {});
          continue;
        }
        if (avisosPorHora('grupo') !== 'ok') break;
        const wanted = r.wanted ? `*${r.wanted.name}* (${usd(r.wanted.price_usd)})` : 'uma carta';
        const offered = r.offered ? ` oferecendo *${r.offered.name}* (${usd(r.offered.price_usd)})` : '';
        const text =
          r.status === 'pendente'
            ? `🔄 *Novo pedido de troca*\n${r.from.display_name} quer ${wanted} de ${r.to.display_name}${offered}.` +
              (recado ? `\n💬 “${recado}”` : '') +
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

const ligar = () => start().catch((err) => {
  console.error('Não consegui ligar o bot:', err?.message || err);
  process.exit(1);
});

// Um bot por vez: ele liga com o Windows, e um segundo bot na mesma conta derrubaria a conexão do primeiro.
if (process.env.BOT_SEM_TRAVA) ligar(); // testes
else {
  require('net').createServer().once('error', (err) => {
    console.log(err.code === 'EADDRINUSE' ? '🤖 O bot já está ligado em outra janela. Esta vai fechar.' : `Trava do bot: ${err.message}`);
    process.exit(err.code === 'EADDRINUSE' ? 3 : 1); // 3: o iniciar-bot.bat fecha em vez de tentar de novo
  }).listen(47821, '127.0.0.1', () => {
    // Ponte com o painel Sexta-feira (iPad): só liga com PAINEL_TOKEN no .env, e só no bot que pegou a trava
    require('./painel').iniciar();
    ligar();
  });
}
