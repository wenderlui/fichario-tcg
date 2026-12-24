// Links de compra da carta: as mesmas lojas do app (app/src/core/pricing.ts › storeLinks).
// Não inventamos preço de loja: o preço mostrado vem da TCGdex (TCGplayer e Cardmarket),
// e os links levam à página da carta (quando a fonte dá o id) ou à busca dela na loja.

/** Links de lojas para a carta já no formato do bot (veja cards.js › getCard). */
function storeLinks(c, { brasil = true } = {}) {
  if (c.jogo === 'lorcana') return storeLinksLorcana(c, { brasil });
  // Como as lojas escrevem: "Charizard ex 199/165" + nome da coleção
  const numero = c.setTotal && /^\d+$/.test(c.number) ? `${c.number}/${c.setTotal}` : c.number;
  const curto = [c.name, numero].filter(Boolean).join(' ');
  const completo = [c.name, numero, c.setName].filter(Boolean).join(' ');
  const e = encodeURIComponent;
  const out = [
    {
      nome: 'TCGplayer',
      fonte: true,
      detalhe: 'preço em US$ (EUA)',
      url: c.tcgplayerUrl ? c.tcgplayerUrl : c.tcgplayerId
        ? `https://www.tcgplayer.com/product/${c.tcgplayerId}`
        : `https://www.tcgplayer.com/search/pokemon/product?productLineName=pokemon&q=${e(curto)}`,
    },
    {
      nome: 'Cardmarket',
      fonte: true,
      detalhe: 'preço em € (Europa)',
      url: c.cardmarketUrl ? c.cardmarketUrl : c.cardmarketId
        ? `https://www.cardmarket.com/en/Pokemon/Products?idProduct=${c.cardmarketId}`
        : `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${e(curto)}`,
    },
  ];
  if (brasil) {
    out.push({ nome: 'Liga Pokémon', fonte: false, detalhe: 'lojas do Brasil', url: `https://www.ligapokemon.com.br/?view=cards/search&card=${e(curto).replace(/%20/g, '+')}` });
    out.push({
      nome: 'Mercado Livre',
      fonte: false,
      detalhe: 'anúncios no Brasil',
      url: `https://lista.mercadolivre.com.br/${e(completo.replace(/\//g, ' ').replace(/\s+/g, '-'))}`,
    });
  }
  return out;
}

/**
 * Lorcana (só no bot; o app é de Pokémon): TCGplayer é a fonte do preço da Lorcast.
 * A Liga não tem Lorcana, então no Brasil fica só o Mercado Livre.
 */
function storeLinksLorcana(c, { brasil = true } = {}) {
  const curto = [c.name, c.number].filter(Boolean).join(' ');
  const e = encodeURIComponent;
  const out = [
    {
      nome: 'TCGplayer',
      fonte: true,
      detalhe: 'preço em US$ (EUA)',
      url: c.tcgplayerUrl || (c.tcgplayerId
        ? `https://www.tcgplayer.com/product/${c.tcgplayerId}`
        : `https://www.tcgplayer.com/search/lorcana-tcg/product?productLineName=lorcana-tcg&q=${e(curto)}`),
    },
    {
      nome: 'Cardmarket',
      fonte: false,
      detalhe: 'preço em € (Europa)',
      url: `https://www.cardmarket.com/en/Lorcana/Products/Search?searchString=${e(c.nomeBase || c.name)}`,
    },
  ];
  if (brasil) {
    const busca = ['lorcana', c.nomeBase || c.name, c.versao].filter(Boolean).join(' ');
    out.push({ nome: 'Mercado Livre', fonte: false, detalhe: 'anúncios no Brasil', url: `https://lista.mercadolivre.com.br/${e(busca.replace(/\s+/g, '-'))}` });
  }
  return out;
}

const APP_URL = () => (process.env.APP_URL || 'https://wenderlui.github.io/fichario-tcg/app').replace(/\/$/, '');

/**
 * Bloco curto para o WhatsApp: a loja de onde veio o preço, uma do Brasil e um link do app com
 * todas as lojas (eBay, PriceCharting, Cardmarket, Mercado Livre…). LINKS_COMPLETOS=1 mostra todas aqui.
 */
function linksTexto(c, opts = {}) {
  const links = storeLinks(c, opts);
  if (/^(1|true|sim)$/i.test(process.env.LINKS_COMPLETOS || '')) {
    return ['🛒 *Onde comprar*', ...links.map((l) => `• ${l.nome}: ${l.url}`)].join('\n');
  }
  const tp = links.find((l) => l.nome === 'TCGplayer');
  // Lorcana não tem Liga: no Brasil vai o Mercado Livre.
  const br = links.find((l) => l.nome === 'Liga Pokémon') || (c.jogo === 'lorcana' && links.find((l) => l.nome === 'Mercado Livre'));
  const out = [`🛒 TCGplayer: ${tp.url}`];
  if (br) out.push(`🇧🇷 ${br.nome === 'Liga Pokémon' ? 'Liga' : br.nome}: ${br.url}`);
  // A página da carta no app tem todas as lojas; só existe para cartas da TCGdex (id do app).
  if (!c.fonte) out.push(`➕ Mais lojas: ${APP_URL()}/carta/${encodeURIComponent(c.id)}`);
  else {
    const cm = links.find((l) => l.nome === 'Cardmarket');
    out.push(`🇪🇺 Cardmarket: ${cm.url}`);
  }
  return out.join('\n');
}

/** Vendas concluídas no eBay desta carta nesta nota ("Charizard ex 199/165 CGC Pristine 10"). */
function linkVendasNota(c, nomeDaNota) {
  const numero = c.setTotal && /^\d+$/.test(c.number) ? `${c.number}/${c.setTotal}` : c.number;
  const busca = [c.name, numero, nomeDaNota].filter(Boolean).join(' ');
  return `https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=${encodeURIComponent(busca).replace(/%20/g, '+')}`;
}

module.exports = { linkVendasNota, storeLinks, linksTexto };
