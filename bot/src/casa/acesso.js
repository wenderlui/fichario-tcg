// Quem pode usar os comandos de casa (e, se quiser, o bot inteiro).
// Os números ficam no .env (CASA_NUMEROS), nunca no código. Tudo aqui é puro, para testar sem WhatsApp.

const digitos = (s) => String(s || '').split('@')[0].split(':')[0].replace(/\D/g, '');

/**
 * Formas do mesmo número. No Brasil o WhatsApp às vezes guarda o celular sem o 9 da frente
 * (55 11 9xxxx-xxxx vira 55 11 xxxx-xxxx), então os dois jeitos valem.
 */
function variantes(numero) {
  const d = digitos(numero);
  if (!d) return [];
  const v = new Set([d]);
  if (/^55\d{2}9\d{8}$/.test(d)) v.add(d.slice(0, 4) + d.slice(5)); // tira o 9
  if (/^55\d{2}[6-9]\d{7}$/.test(d)) v.add(d.slice(0, 4) + '9' + d.slice(4)); // põe o 9
  return [...v];
}

/** "5511999998888, 5511977776666" → Set com todas as formas. Aceita também ids do WhatsApp (…@lid). */
function lerLista(texto) {
  const s = new Set();
  for (const parte of String(texto || '').split(/[,;\n]+/)) for (const v of variantes(parte)) s.add(v);
  return s;
}

/** Todos os ids de quem mandou a mensagem (número e o id "lid" que o WhatsApp usa em grupos). */
function idsDe(msg) {
  const k = msg?.key || {};
  const isGroup = String(k.remoteJid || '').endsWith('@g.us');
  const brutos = [k.participant, k.participantPn, k.participantLid, k.senderPn, k.senderLid, msg?.participant];
  if (!isGroup) brutos.push(k.remoteJid, k.remoteJidAlt);
  return [...new Set(brutos.filter(Boolean).map(digitos).filter(Boolean))];
}

function criarAcesso(env = process.env) {
  const lista = lerLista(env.CASA_NUMEROS);
  const botInteiro = env.BOT_SO_NUMEROS === '1';
  const noGrupo = env.CASA_NO_GRUPO === '1';
  const pode = (msg) => lista.size > 0 && idsDe(msg).some((id) => lista.has(id));
  // Os números como foram escritos (para mandar os avisos das câmeras no privado)
  const numeros = String(env.CASA_NUMEROS || '').split(/[,;\n]+/).map(digitos).filter((d) => d.length >= 10);
  return {
    numeros,
    configurado: lista.size > 0,
    botInteiro,
    noGrupo,
    /** Pode mandar na casa (luz, TV, PC, câmeras)? */
    podeCasa: pode,
    /** Pode usar o bot? (só restringe quando BOT_SO_NUMEROS=1) */
    podeBot: (msg) => !botInteiro || pode(msg),
  };
}

/**
 * Nome de quem mandou, pelo número (PESSOAS_NOMES=5517999990000=Rafaela; 5511988887777=Wender).
 * null se o número não estiver na lista.
 */
function nomeDe(msg, env = process.env) {
  const ids = idsDe(msg);
  for (const par of String(env.PESSOAS_NOMES || '').split(/[;\n]+/)) {
    const [num, ...resto] = par.split('=');
    const nome = resto.join('=').trim();
    if (nome && variantes(num).some((v) => ids.includes(v))) return nome;
  }
  return null;
}

module.exports = { digitos, variantes, lerLista, idsDe, criarAcesso, nomeDe };
