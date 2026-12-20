// Comandos do bot. Cada função recebe `reply(conteudo)` para responder.
const { searchCards, cardCaption, usd } = require('./cards');
const { searchLorcana, captionLorcana } = require('./lorcana');
const db = require('./db');
const { comandoDesconhecido } = require('./seguranca');
const { separarNota, codigoNota, nomeNota } = require('./graduacao');
const { precosGraduadas, ORDEM } = require('./precosGraduadas');
const { linkVendasNota } = require('./lojas');

const INICIO = Date.now();

// Trocas são pelo app (web, iPhone e Android). O site da Vercel é opcional: só aparece no !site se SITE_URL existir.
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');
const APP_URL = (process.env.APP_URL || 'https://wenderlui.github.io/fichario-tcg/app').replace(/\/$/, '');

const APP_TEXTO = `📱 *App Fichário TCG* (álbum, preços, escanear e trocas)\n${APP_URL}\n\nAbre no navegador do celular ou do computador. No celular, use *Adicionar à tela de início* para virar app.\nCrie a conta em ${APP_URL}/entrar e pronto: suas cartas para troca já aparecem aqui no grupo.` +
  (SITE_URL ? `\n\nSite antigo (opcional): ${SITE_URL}` : '');

const PERSONALIZAR = `🎨 *Personalizar é no app*, cada um no seu: cor, fichário 3×3 ou 4×4, tela de início, álbuns e meta.\nAbra ${APP_URL}/personalizar (ou *Perfil › Personalizar com IA*) e peça do seu jeito, ex.: _deixa tudo azul e começa pela lista de desejos_.\nO app mostra o que vai mudar antes de aplicar e dá para desfazer.\nAqui no grupo eu não mudo o app de ninguém 🙂`;

const AJUDA = `🃏 *Fichário TCG — comandos*

*!carta charizard ex 199* — preço e raridade (Pokémon)
*!carta charizard ex 199 pristine 10* — valor da carta graduada (PSA, CGC, BGS, SGC, TAG, ACE)
*!lorcana elsa 207* — carta de Disney Lorcana (ou *!lor 1-207*)
📷 Foto da carta com legenda *!carta* — identifica pela foto (Pokémon ou Lorcana) e lê a nota se ela for graduada
↩️ Ou responda uma foto com *!carta*
🎤 *Mande um áudio* (no privado, ou respondendo uma mensagem do bot no grupo) que eu entendo e respondo também por áudio

*!troca wender* — cartas de troca de alguém
*!quemtem pikachu* — quem tem essa carta pra trocar
*!galera* — quem está cadastrado
*!app* — link do app (trocas, álbum e preços)
*!personalizar* — como mudar a cor e o visual do seu app
*!status* — ver se o bot, a base de cartas e o banco estão funcionando
*!menu* — menu em enquete: é só tocar na opção (ou mande só o nome do bot)

💬 *Ou só converse comigo:* comece com "bot" ou me marque com @. Ex.: _bot, quanto vale um charizard ex 199?_ ou _bot, alguém tem pikachu pra trocar?_
No privado, é só mandar a mensagem ou a foto.`;

/** Bloco das cartas graduadas: a nota pedida em destaque e as outras numa linha. Sem preço real, diz isso e dá o link das vendas. */
async function textoGraduada(c, nota) {
  const precos = (await precosGraduadas(c)) || {};
  const linhas = [];
  if (nota) {
    const p = precos[nota];
    linhas.push(p
      ? `🏅 *${nomeNota(nota)}: ${usd(p.usd)}* (${p.vendas} venda${p.vendas === 1 ? '' : 's'})`
      : `🏅 *${nomeNota(nota)}*: ainda sem preço aqui. Vendas no eBay: ${linkVendasNota(c, nomeNota(nota))}`);
  }
  const outras = ORDEM.filter((n) => n !== nota && precos[n]).slice(0, 8);
  if (outras.length) linhas.push(`🏅 ${nota ? 'Outras notas' : 'Graduada'}: ${outras.map((n) => `${nomeNota(n)} *${usd(precos[n].usd)}*`).join(' · ')}`);
  if (Object.keys(precos).length) linhas.push('_Graduadas: vendas do eBay e Fanatics, via PokemonPriceTracker_');
  return linhas.join('\n');
}

async function sendCardResults(cards, reply, intro = '', nota = null) {
  if (!cards.length) {
    return reply({ text: `${intro}Não achei essa carta 😕\nTente o nome em inglês e o número, ex: *!carta pikachu 25*` });
  }
  const [best, ...others] = cards;
  const lorcana = best.jogo === 'lorcana';
  let caption = intro + (lorcana ? captionLorcana(best) : cardCaption(best, { graduada: await textoGraduada(best, nota) }));
  if (others.length) {
    caption +=
      '\n\n_Outras versões:_\n' +
      others.slice(0, 4).map((c) => `• ${c.name} — ${c.setName} #${c.number}${lorcana ? ` (!lor ${c.id})` : ''} · ${usd(c.priceUsd)}`).join('\n');
  }
  if (best.image) {
    // Se a imagem não carregar (site de imagens fora do ar), manda só o texto.
    try {
      return await reply({ image: { url: best.image }, caption });
    } catch (err) {
      console.error('Imagem da carta falhou, mandando só o texto:', err.message);
    }
  }
  return reply({ text: caption });
}

async function handleCommand(text, reply) {
  const [rawCmd, ...rest] = text.slice(1).trim().split(/\s+/);
  const cmd = rawCmd.toLowerCase();
  const arg = rest.join(' ').trim().slice(0, 80);
  if (!cmd) return reply({ text: 'Faltou o comando depois do *!*. Mande *!ajuda* para ver os comandos.' });

  switch (cmd) {
    case 'ajuda':
    case 'help':
    case 'comandos':
      return reply({ text: AJUDA });

    case 'carta':
    case 'preco':
    case 'preço': {
      if (!arg) return reply({ text: 'Manda o nome da carta, ex: *!carta charizard ex 199*\nOu uma foto com a legenda *!carta*' });
      const cards = await searchCards(arg);
      return sendCardResults(cards, reply, '', separarNota(arg).nota);
    }

    case 'lorcana':
    case 'lor': {
      if (!arg) return reply({ text: 'Manda o nome da carta de Lorcana em inglês, ex: *!lorcana elsa 207* ou *!lor 1-207*' });
      const cards = await searchLorcana(arg);
      if (!cards.length) return reply({ text: 'Não achei essa carta de Lorcana 😕\nTente o nome em inglês, com a versão ou o número, ex: *!lorcana elsa spirit of winter* ou *!lor 1-207*' });
      return sendCardResults(cards, reply);
    }

    case 'app':
    case 'site':
    case 'link':
      return reply({ text: APP_TEXTO });

    case 'troca':
    case 'trocas': {
      if (!db.supabase) return reply({ text: 'Banco de dados não configurado.' });
      if (!arg) return reply({ text: 'Manda o usuário, ex: *!troca wender*' });
      const res = await db.profileCards(arg);
      if (!res) return reply({ text: `Não achei o usuário *${arg}*. Veja quem está cadastrado com *!galera*.` });
      const { profile, cards } = res;
      if (!cards.length) return reply({ text: `${profile.display_name} ainda não adicionou cartas de troca.` });
      const total = cards.reduce((s, c) => s + (Number(c.price_usd) || 0) * c.quantity, 0);
      const lines = cards
        .slice(0, 25)
        .map((c) => `• ${c.name} #${c.number} (${c.condition})${c.quantity > 1 ? ` ${c.quantity}x` : ''} — ${usd(c.price_usd == null ? null : Number(c.price_usd))}`);
      return reply({
        text:
          `📒 *Trocas de ${profile.display_name}* (${cards.length} cartas · ~${usd(total)})\n\n` +
          lines.join('\n') +
          (cards.length > 25 ? `\n… e mais ${cards.length - 25}` : '') +
          `\n\nPedir troca no app: ${APP_URL}/galera/${encodeURIComponent(profile.username)}`,
      });
    }

    case 'quemtem': {
      if (!db.supabase) return reply({ text: 'Banco de dados não configurado.' });
      if (arg.length < 2) return reply({ text: 'Manda o nome, ex: *!quemtem charizard*' });
      const rows = await db.whoHas(arg);
      if (!rows.length) return reply({ text: `Ninguém tem *${arg}* pra troca ainda.\nQuer ser avisado? Ponha na sua lista de desejos no app: ${APP_URL}/desejos` });
      return reply({
        text:
          `🔎 *Quem tem “${arg}”*\n\n` +
          rows
            .map((r) => `• ${r.name} #${r.number} — ${r.profiles.display_name} (${r.condition}) · ${usd(r.price_usd == null ? null : Number(r.price_usd))}`)
            .join('\n') +
          `\n\nPedir troca no app: ${APP_URL}/trocas`,
      });
    }

    case 'galera': {
      if (!db.supabase) return reply({ text: 'Banco de dados não configurado.' });
      const members = await db.listMembers();
      if (!members.length) return reply({ text: `Ninguém cadastrado ainda. Crie sua conta no app: ${APP_URL}/entrar` });
      return reply({ text: '👥 *Galera cadastrada*\n\n' + members.map((p) => `• ${p.display_name} — !troca ${p.username}`).join('\n') });
    }

    case 'personalizar':
    case 'personalizacao':
      return reply({ text: PERSONALIZAR });

    case 'status':
      return reply({ text: await statusText() });

    default:
      return reply({ text: comandoDesconhecido(cmd) });
  }
}

/** !status: o que está funcionando agora. */
async function statusText() {
  const { hasClaude, MODEL, VISION_MODEL } = require('./claude');
  // Mesma busca dos comandos, que já tenta de novo se a primeira falhar.
  let motivo = null;
  const tcgdex = await require('./cards').getCard('base1-4').then(Boolean).catch((e) => { motivo = e.motivo; return false; });
  const reserva = tcgdex ? null : await require('./reserva').searchCards({ name: 'charizard', number: '4' }, 1).then((r) => r.length > 0).catch(() => false);
  const lorcast = await searchLorcana('1-1').then((r) => r.length > 0).catch(() => false);
  const voz = require('./voz');
  const banco = await db.ping().catch(() => false);
  const min = Math.round((Date.now() - INICIO) / 60000);
  const ligado = min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
  return [
    '🩺 *Status do bot*',
    `• Ligado há ${ligado}`,
    `• Base de cartas (TCGdex): ${tcgdex ? '✅' : `❌ fora do ar${motivo === 'CERT_HAS_EXPIRED' ? ' (certificado do site vencido)' : motivo ? ` (${motivo})` : ''}`}`,
    ...(tcgdex ? [] : [`• Base reserva (Pokémon TCG API): ${reserva ? '✅ usando ela' : '❌ fora do ar'}`]),
    `• Lorcana (Lorcast): ${lorcast ? '✅' : '❌ fora do ar'}`,
    `• Banco de trocas: ${db.supabase ? (banco ? '✅' : '❌ fora do ar') : '⚪ não configurado'}`,
    `• Claude: ${hasClaude ? `✅ foto ${VISION_MODEL}, conversa ${MODEL}` : '⚪ modo grátis'}`,
    `• Voz: ${voz.statusTexto()}`,
  ].join('\n');
}

/** Nota lida na etiqueta da foto → código ("cgc10pristine"), ou null se a carta não é graduada. */
function codigoDaFoto(id) {
  if (!id.grade_company || !id.grade || ['nenhuma', 'outra'].includes(id.grade_company)) return null;
  return codigoNota({ empresa: id.grade_company, nota: id.grade, rotulo: id.grade_label });
}

async function handlePhoto(buffer, mimetype, reply) {
  if (!require('./claude').hasClaude) {
    return reply({ text: '📷 Identificar pela foto precisa do Claude, que ainda não está ligado neste bot.\nMande o nome e o número da carta: *!carta charizard ex 199*' });
  }
  const { identifyCard } = require('./vision');
  const id = await identifyCard(buffer, mimetype);
  if (!id.found || !id.name) {
    return reply({ text: 'Não consegui ler a carta 😕 Tenta uma foto mais de perto, reta e com boa luz.' });
  }
  const nota = codigoDaFoto(id);
  const graduada = nota ? ` · 🏅 *${nomeNota(nota)}*` : id.grade_company === 'outra' ? ` · graduada${id.grade ? `, nota ${id.grade}` : ''} (não reconheci a empresa)` : '';
  if (id.game === 'lorcana') {
    const nome = [id.name, id.version].filter(Boolean).join(' - ');
    const intro = `📷 Identifiquei (Lorcana): _${nome}${id.number ? ` #${id.number}` : ''}_${graduada}\n\n`;
    // Primeiro pelo nome + número; se não achar, pelo nome + versão.
    let cards = id.number ? await searchLorcana(`${id.name} ${id.number}`) : [];
    if (!cards.length) cards = await searchLorcana([id.name, id.version].filter(Boolean).join(' '));
    if (!cards.length) return reply({ text: `${intro}Não achei essa carta na Lorcast 😕 Tente *!lorcana ${id.name}*` });
    return sendCardResults(cards, reply, intro);
  }
  const query = id.number ? `${id.name} ${id.number}` : id.name;
  const cards = await searchCards(query, { total: id.set_total });
  const semZeros = (s) => String(s).replace(/^0+(?=\d)/, '').toLowerCase();
  const aviso = !id.number ? '⚠️ Não consegui ler o número: confira se é esta versão.'
    : cards.length && semZeros(cards[0].number) !== semZeros(id.number) ? `⚠️ Não achei a nº ${id.number} na base em inglês. A mais parecida é esta, então o preço pode ser outro.` : '';
  const intro = `📷 Identifiquei: _${id.name}${id.number ? ` #${id.number}${id.set_total ? `/${id.set_total}` : ''}` : ''}_${graduada}\n${aviso ? `${aviso}\n` : ''}\n`;
  return sendCardResults(cards, reply, intro, nota);
}

module.exports = { codigoDaFoto, textoGraduada, handleCommand, handlePhoto, PERSONALIZAR, APP_URL };
