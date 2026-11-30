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
} = require('@whiskeysockets/baileys');

const { handleCommand, handlePhoto } = require('./commands');
const db = require('./db');
const { usd } = require('./cards');

const logger = pino({ level: 'warn' });
const GROUP_IDS = (process.env.GROUP_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const NOTIFY_GROUP_ID = (process.env.NOTIFY_GROUP_ID || '').trim();
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');
const AUTH_DIR = process.env.AUTH_DIR || path.join(__dirname, '..', 'auth');

let notifyTimer = null;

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

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  const sock = makeWASocket({ auth: state, logger, version, browser: ['Fichario TCG', 'Chrome', '1.0'] });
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
      console.log('✅ Bot conectado ao WhatsApp');
      startNotifier(sock);
    }
    if (connection === 'close') {
      clearInterval(notifyTimer);
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.log('❌ O WhatsApp desconectou o bot. Apague a pasta "auth" e conecte de novo.');
        process.exit(1);
      }
      console.log('Conexão caiu, reconectando…');
      setTimeout(start, 3000);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        await onMessage(sock, msg);
      } catch (err) {
        console.error('Erro ao responder:', err);
        await sock.sendMessage(msg.key.remoteJid, { text: '⚠️ Deu um erro aqui, tenta de novo em instantes.' }, { quoted: msg });
      }
    }
  });
}

async function onMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe) return;
  const jid = msg.key.remoteJid;
  if (jid === 'status@broadcast') return;

  const m = unwrap(msg.message);
  const text = textOf(m).trim();
  if (!text.startsWith('!')) return;

  const isGroup = jid.endsWith('@g.us');
  const [cmd] = text.slice(1).split(/\s+/);

  // !grupo funciona em qualquer lugar, para descobrir o id
  if (cmd.toLowerCase() === 'grupo') {
    return sock.sendMessage(jid, { text: isGroup ? `Id deste grupo:\n${jid}` : 'Mande isso dentro de um grupo.' }, { quoted: msg });
  }
  if (isGroup && GROUP_IDS.length && !GROUP_IDS.includes(jid)) return;

  const reply = (content) => sock.sendMessage(jid, content, { quoted: msg });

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

/** A cada 30s, avisa no grupo os pedidos de troca novos e aceitos */
function startNotifier(sock) {
  clearInterval(notifyTimer);
  if (!NOTIFY_GROUP_ID || !db.supabase) return;

  notifyTimer = setInterval(async () => {
    try {
      const list = await db.pendingNotifications();
      for (const r of list) {
        const wanted = r.wanted ? `*${r.wanted.name}* (${usd(r.wanted.price_usd)})` : 'uma carta';
        const offered = r.offered ? ` oferecendo *${r.offered.name}* (${usd(r.offered.price_usd)})` : '';
        const text =
          r.status === 'pendente'
            ? `🔄 *Novo pedido de troca*\n${r.from.display_name} quer ${wanted} de ${r.to.display_name}${offered}.` +
              (r.message ? `\n💬 “${r.message}”` : '') +
              (SITE_URL ? `\n\nResponder: ${SITE_URL}/trocas` : '')
            : `🤝 *Troca aceita!*\n${r.to.display_name} aceitou trocar ${wanted} com ${r.from.display_name}${offered}. Agora é só combinar a entrega.`;
        await sock.sendMessage(NOTIFY_GROUP_ID, { text });
        await db.markNotified(r.id, r.status);
      }
    } catch (err) {
      console.error('Erro nos avisos de troca:', err.message);
    }
  }, 30000);
}

start();
