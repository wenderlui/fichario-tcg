// Comandos de casa: !luz (Philips Hue), !tv (Samsung), !pc (este PC) e !cam (Blink).
// Só os números de CASA_NUMEROS (no .env) podem usar. Por padrão, só no privado com o bot.
const hue = require('./hue');
const tv = require('./tv');
const pc = require('./pc');
const blink = require('./blink');
const carro = require('./carro');
const fotos = require('./fotos');
const { semAcento, CasaErro } = require('./util');
const { criarAcesso, idsDe } = require('./acesso');

const COMANDOS = {
  luz: 'luz', luzes: 'luz', hue: 'luz', lampada: 'luz', govee: 'luz',
  tv: 'tv', televisao: 'tv',
  pc: 'pc', computador: 'pc',
  cam: 'cam', camera: 'cam', cameras: 'cam', blink: 'cam',
  carro: 'carro', car: 'carro', hyundai: 'carro', bluelink: 'carro',
  casa: 'casa',
  bomdia: 'bomdia', alertas: 'bomdia', tempo: 'bomdia', dolar: 'bomdia',
  noite: 'noite', resumo: 'noite', noticias: 'noite',
  painel: 'painel', sexta: 'painel', ipad: 'painel',
};

const AJUDA = `🏠 *Comandos da casa* (só para os donos)

💡 *!luz* — ver as luzes · *!luz sala liga* · *!luz quarto 30%* · *!luz tv azul* (Govee) · *!luz desliga tudo*
📺 *!tv liga* · *!tv desliga* · *!tv volume +5* · *!tv mudo* · *!tv canal 5* · *!tv netflix* · *!tv pausa*
🖥️ *!pc* — status · *!pc travar* · *!pc desligar* · *!pc cancelar* · *!pc volume +10* · *!pc tela*
📷 *!cam* — câmeras · *!cam foto sala* · *foto da sala de ontem às 14h* (guardo 15 dias) · *!cam armar* · *!cam desarmar*
🚗 *!carro* — status completo · *!carro atualizar* · *!carro ligar 20 graus* · *!carro desligar* · *!carro travar* · *!carro destravar* · *!carro buzina* · *!carro piscar* · *!carro onde* (ligar e destravar pedem confirmação: responda *sim*). Os donos também podem escrever normal, sem "!": "ligar o carro", "status do carro", "apaga a luz da sala"
⏰ *!bomdia* — tempo e dólar agora. Sozinho, o bot manda: bom dia às 6h, fotos das câmeras às 8h, 11h, 14h, 17h e 20h, aviso se o carro ficar aberto, com pouco combustível ou pneu baixo, lembrete de revisão e resumo da noite às 22h com notícias
💌 *manda pra mãe: já cheguei* — recado para um contato da família (lista CONTATOS no .env; pede *sim* antes)
🌙 *!noite* — resumo da noite agora · *!carro revisão* · *revisão feita*
📺 *!painel comprar leite* — aparece na hora no iPad (painel Sexta-feira). Foto com a legenda *!painel* também vai. Ou escreva: _manda pro painel: dentista quinta 15h_

🎤 Também vale falar normal ou mandar áudio: _apaga a luz da sala_, _liga a tv_, _trava o pc_, _foto da câmera da garagem_, _liga o carro_.`;

/** "!Luz sala" → "luz"; null se não for comando de casa. */
function qualComando(texto) {
  const m = String(texto).match(/^!\s*([a-zà-ú]+)/i);
  return m ? COMANDOS[semAcento(m[1])] || null : null;
}

const ACAO = /\b(liga|ligar|ligue|desliga|desligar|desligue|apaga|apagar|apague|acende|acender|acenda|trava|travar|bloqueia|reinicia|reiniciar|cancela|volume|som|mudo|abre|abrir|coloca|poe|bota|foto|mostra|ver|olha|arma|armar|desarma|desarmar|pausa|pausar|play|aumenta|abaixa|diminui|dormir|destrava|destravar|onde|cade|esquenta|esfria|buzina|buzinar|pisca|piscar|status|atualiza)\b|\d+%/;

// Verbos que só fazem sentido com o carro ("fecha o carro", "tranca o carro", "localiza o carro").
const ACAO_CARRO = /\b(tranca|trancar|tranque|destranca|destrancar|fecha|fechar|feche|localiza|localizar|localizacao|para|parar|desligue|ligue)\b/;

/** Frase normal → comando de casa, sem gastar o Claude. Ex.: "apaga a luz da sala" → "!luz apaga a luz da sala". */
function entenderCasa(texto, pessoa) {
  // "manda pro painel: comprar leite" (mantém o texto original, com acento e maiúscula)
  const recado = require('../painel').pedidoDePainel(texto);
  if (recado) return `!painel ${recado}`;
  const t = semAcento(texto).replace(/[?!.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  // "sim" / "não" logo depois de "!carro ligar" ou "!carro destravar"
  if (pessoa && carro.esperando(pessoa) && /^(sim|s|confirmo|confirma|pode|isso|nao|n|cancela)( pode)?$/.test(t)) return `!carro ${t}`;
  // Carro primeiro (para "pisca a luz do carro" não ir para as luzes da casa). Sem verbo de ação,
  // perguntas sobre o carro viram status: "status carro", "o carro tá ligado?", "gasolina do carro".
  // "revisão feita", "quando é a revisão?"
  if (/\brevisao\b/.test(t)) return `!carro ${t}`;
  const CARRO = /\b(carro|santa fe|hyundai)\b/;
  const INFO_CARRO = /\b(status|estado|como|esta|ta|ligado|desligado|trancado|travado|aberto|fechado|temperatura|gasolina|combustivel|tanque|bateria|porta|portas|autonomia|km|quilometragem|info|situacao)\b/;
  if (CARRO.test(t)) {
    const resto = t.replace(/\b(o|no|do|meu|nosso)?\s*(carro|santa fe|hyundai)\b/g, ' ').replace(/\b(por favor|pfv|pf)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (ACAO.test(t) || ACAO_CARRO.test(t)) return `!carro ${resto}`;
    if (!resto || INFO_CARRO.test(resto)) return '!carro status';
    return null;
  }
  // Resposta ao aviso de carro aberto: só "trava" já basta (travar não pede confirmação)
  if (/^(sim |pode |ok )?(trava|travar|tranca|trancar|tranque|trave)( ele| tudo| agora| por favor| pfv)*$/.test(t)) return '!carro trava';
  // Fotos antigas: "fotos de ontem", "imagens de 10/12"
  if (/\b(fotos?|imagem|imagens)\b/.test(t) && !/\bcartas?\b/.test(t) && fotos.entenderData(t)) return `!cam ${t}`;
  // Câmeras: não precisa de verbo. "câmeras" (todas), "câmeras da janela", "janelas", "foto da sala".
  const lugares = Object.keys(blink.apelidos());
  const ehLugar = (x) => lugares.some((l) => new RegExp(`\\b${l}s?\\b`).test(x));
  const curto = t.replace(/\b(a|o|as|os|da|do|das|dos|na|no|de|me|manda|mande|mostra|ver|foto|fotos|imagem|por favor|todas?|agora)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/\b(luz|luzes|lampadas?|tv|televisao|pc|computador)\b/.test(t)) {
    if (/\b(cameras?|cam|blink)\b/.test(t)) return `!cam ${t}`;
    if (curto && curto.split(' ').length <= 2 && ehLugar(curto)) return `!cam ${t}`;
  }
  if (!ACAO.test(t)) return null;
  if (/\b(luz|luzes|lampada|lampadas|abajur|luminaria)\b/.test(t)) return `!luz ${t}`;
  if (/\b(tv|televisao|televisor|netflix|youtube)\b/.test(t)) return `!tv ${t.replace(/\b(a|o|na|no|da|do)?\s*(tv|televisao|televisor)\b/g, ' ').replace(/\s+/g, ' ').trim()}`;
  if (/\b(pc|computador|notebook)\b/.test(t)) return `!pc ${t.replace(/\b(o|no|do)?\s*(pc|computador|notebook)\b/g, ' ').replace(/\s+/g, ' ').trim()}`;
  // "foto da sala", "mostra a garagem": foto + um apelido de câmera (sala, garagem, quintal…)
  if (/\b(fotos?|imagem|mostra|ver|olha)\b/.test(t) && ehLugar(t)) return `!cam ${t}`;
  return null;
}

// Plano B: quando as palavras-chave não entendem, mas a frase fala de algo da casa, o Haiku traduz
// para um comando (~US$ 0,0005 por vez). Só para os donos. CASA_IA=0 desliga.
const FALA_DE_CASA = /\b(carro|santa fe|hyundai|cameras?|cam|blink|janelas?|sala|quarto|cozinha|garagem|quintal|varanda|porta|luz|luzes|lampadas?|abajur|tv|televisao|netflix|youtube|pc|computador)\b/;
const PROMPT_IA = `Converta o pedido (em português, às vezes transcrito de áudio) num comando do bot da casa. Responda só o comando, ou "" se não for pedido de casa.
Comandos:
!carro (status) | !carro atualizar | !carro ligar [N graus] | !carro desligar | !carro travar | !carro destravar | !carro buzina | !carro piscar | !carro onde
!cam foto <lugares separados por " e ", ou vazio para todas> [de ontem|de DD/MM] [às Nh] | !cam armar | !cam desarmar | !cam (lista)
!luz <liga|apaga|N%|cor> <lugar ou tudo> | !tv <liga|desliga|volume +N|mudo|netflix|youtube|pausa> | !pc <travar|desligar|reiniciar|cancelar|volume +N|tela>
Exemplos: "quero imagens das câmeras do quarto e sala" → "!cam foto quarto e sala"; "como tá o carro" → "!carro"; "deixa a sala mais escura" → "!luz 30% sala"; "qual o preço do charizard" → "".`;

async function entenderComIA(texto) {
  if (process.env.CASA_IA === '0') return null;
  const t = semAcento(texto);
  if (!FALA_DE_CASA.test(t)) return null;
  const { client, textOf } = require('../claude');
  if (!client) return null;
  try {
    const res = await client.beta.messages.create({
      model: process.env.CASA_IA_MODELO || 'claude-haiku-5-5',
      max_tokens: 200,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: {
        type: 'object', properties: { comando: { type: 'string' } }, required: ['comando'], additionalProperties: false } } },
      system: PROMPT_IA,
      messages: [{ role: 'user', content: String(texto).slice(0, 300) }],
    }, { timeout: 15000, maxRetries: 0 });
    const cmd = String(JSON.parse(textOf(res)).comando || '').trim();
    return qualComando(cmd) ? cmd : null;
  } catch (err) {
    console.error('IA da casa falhou:', err.message);
    return null;
  }
}

async function estado() {
  const ok = (x) => (x ? '✅' : '⚪ falta configurar');
  return [
    '🏠 *Casa*',
    `• Luzes Hue: ${ok(hue.configurado())}`,
    `• Luzes Govee: ${ok(require('./govee').configurado())}`,
    `• TV Samsung: ${ok(tv.configurado())}`,
    `• PC: ${pc.WINDOWS ? '✅' : '⚪ só no Windows'}`,
    `• Câmeras Blink: ${ok(blink.configurado())}`,
    `• Carro (Bluelink): ${ok(carro.configurado())}`,
    `• Painel Sexta-feira: ${ok(Boolean(process.env.SEXTA_TOKEN))}`,
    '',
    AJUDA,
  ].join('\n');
}

/** Roda um comando de casa e responde. Erros conhecidos viram mensagem simples. */
async function rodar(texto, reply, { pessoa, nome, imagem } = {}) {
  const qual = qualComando(texto);
  const arg = String(texto).replace(/^!\s*\S+\s*/, '').slice(0, qual === 'painel' ? 2000 : 120);
  try {
    let r;
    if (qual === 'luz') r = await hue.mandar(arg);
    else if (qual === 'tv') r = await tv.mandar(arg);
    else if (qual === 'pc') r = await pc.mandar(arg);
    else if (qual === 'cam') r = fotos.buscar(arg) || (await blink.mandar(arg));
    else if (qual === 'carro') r = await carro.mandar(arg, { pessoa, reply });
    else if (qual === 'bomdia') r = await require('../alertas').bomDia();
    else if (qual === 'noite') r = await require('../alertas').resumoNoite();
    else if (qual === 'painel') r = await require('../painel').enviarRecado({ texto: arg, de: nome || '', imagem });
    else r = await estado();
    for (const parte of Array.isArray(r) ? r : [r]) await reply(typeof parte === 'string' ? { text: parte } : parte);
    return;
  } catch (err) {
    if (err instanceof CasaErro) return reply({ text: err.message });
    console.error(`Erro no comando de casa (${qual}):`, err?.message || err);
    return reply({ text: '⚠️ Não consegui fazer isso agora. Tenta de novo em instantes.' });
  }
}

/**
 * Decide o que fazer com um comando de casa: 'rodar', 'privado' (pedir para mandar no privado)
 * ou 'negado'. `isGroup` vem do index.js.
 */
function permissao(acesso, msg, isGroup) {
  if (!acesso.podeCasa(msg)) return 'negado';
  if (isGroup && !acesso.noGrupo) return 'privado';
  return 'rodar';
}

const RESPOSTAS = {
  negado: '🔒 Esse comando é só para os donos da casa.',
  privado: '🔒 Comandos da casa só no privado com o bot. Me manda lá 🙂',
};

/** !meuid: mostra os ids de quem mandou (para pôr em CASA_NUMEROS se o número não funcionar). */
const meuId = (msg) => `🪪 Seus ids no WhatsApp:\n${idsDe(msg).join('\n') || '(não achei)'}\n\nPara liberar os comandos da casa, ponha um deles em *CASA_NUMEROS* no .env do bot.`;

module.exports = { qualComando, entenderCasa, entenderComIA, rodar, permissao, RESPOSTAS, meuId, criarAcesso, AJUDA };
