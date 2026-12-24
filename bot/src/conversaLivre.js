// Conversa grátis, sem IA: entende as perguntas mais comuns por palavras-chave e
// transforma num comando (!carta, !quemtem, !troca, !galera, !app).
// É usada quando não há chave do Claude, ou quando o Claude falha (sem crédito, fora do ar).

const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Tira artigos, "pra trocar", pontuação e palavras de enchimento do nome da carta. */
function limparNome(s) {
  return s
    .replace(/[?!;:]+|[.,]+(?!\d)/g, ' ') // "cgc 9.5" continua com o ponto
    .replace(/\b(pra|para|p\/)\s+(troca|trocar)\b.*$/i, ' ')
    .replace(/\b(ai|aqui|hoje|agora|por favor|pf|pfv|mano|galera|gente)\b/gi, ' ')
    .replace(/^\s*(o|a|os|as|um|uma|uns|umas|do|da|dos|das|de)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pergunta em português → comando do bot, ou null se não entendeu.
 * Ex.: "quanto vale um charizard ex 199?" → "!carta charizard ex 199"
 */
function entender(texto) {
  const t0 = semAcento(String(texto).toLowerCase()).replace(/\s+/g, ' ').trim();
  if (!t0) return null;
  // "quanto vale a elsa do lorcana?" → busca de Lorcana
  if (/\blorcana\b/.test(t0)) {
    const sem = t0.replace(/\b(d[oae]s?|n[oa]s?|em|de)?\s*lorcana\b/g, ' ').replace(/\s+/g, ' ').trim();
    const r = entenderTexto(sem);
    if (r && r.startsWith('!carta ')) return '!lorcana ' + r.slice(7);
    if (r) return r;
    return null;
  }
  return entenderTexto(t0);
}

function entenderTexto(t) {
  if (!t) return null;
  let m;

  // Quem tem uma carta para troca
  if ((m = t.match(/\b(?:quem|alguem|algm|ninguem)\s+(?:ai\s+)?(?:tem|teria|tiver|possui|troca)\s+(?:um|uma|o|a)?\s*(.+)$/))) {
    const nome = limparNome(m[1]);
    if (nome.length >= 2) return `!quemtem ${nome}`;
  }
  // Cartas de troca de alguém: "cartas da ana", "o que o @wender tem", "trocas do joao"
  if ((m = t.match(/\b(?:cartas|trocas|fichario|colecao)\s+d[oae]s?\s+@?([a-z0-9_]{3,20})\b/)) ||
      (m = t.match(/\bo que (?:o|a)?\s*@?([a-z0-9_]{3,20})\s+tem\b/))) {
    return `!troca ${m[1]}`;
  }
  // Quem está cadastrado
  if (/\b(galera|membros|participantes|quem (?:esta|ta) (?:cadastrad\w*|no fichario|no app)|quem usa)\b/.test(t)) return '!galera';
  // Preço de uma carta
  if ((m = t.match(/\b(?:quanto|qto|qnt)\s+(?:vale|custa|ta|esta|sai|paga[mr]?|e)\s+(?:um|uma|o|a|os|as|meu|minha)?\s*(.+)$/)) ||
      (m = t.match(/\b(?:preco|valor|cotacao)\s+(?:d[oae]s?|de um|de uma)?\s*(.+)$/)) ||
      (m = t.match(/\b(?:procura|busca|pesquisa|mostra|ver)\s+(?:a carta|o card|a)?\s*(.+)$/))) {
    const nome = limparNome(m[1]);
    if (nome.length >= 2) return `!carta ${nome}`;
  }
  // Pedido para personalizar o app (cor, tema, fichário, tela de início…): o bot explica onde fazer
  if (/\b(personaliz\w*|tema|layout|fonte|papel de parede|modo escuro|cor d[oa] app|cores? d[oa]|mud(a|e|ar) (a )?cor|deix(a|e) (o app |tudo )?(azul|vermelho|verde|amarelo|roxo|rosa|preto|escuro|claro)|fichario (3|4) ?x ?(3|4)|tela de inicio)\b/.test(t)) return '!personalizar';
  // Link do app (o antigo "site" também cai aqui)
  if (/\b(site|link|app|aplicativo|baixar)\b/.test(t)) return '!app';
  // Ajuda
  if (/^(oi|ola|eai|e ai|opa|bom dia|boa tarde|boa noite|ajuda|help|comandos|o que voce faz|como funciona)\b/.test(t)) return '!ajuda';
  return null;
}

const NAO_ENTENDI =
  'Não entendi 😅 Tente assim:\n' +
  '• _quanto vale um charizard ex 199?_\n' +
  '• _quanto vale a elsa 207 do lorcana?_\n' +
  '• _alguém tem pikachu pra trocar?_\n' +
  '• _cartas da ana_\n' +
  '• _quem está cadastrado?_\n' +
  'Ou mande *!ajuda* para ver os comandos.';

module.exports = { entender, limparNome, NAO_ENTENDI };
