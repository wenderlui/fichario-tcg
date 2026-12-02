// Links de compra da carta: as mesmas lojas do app (app/src/core/pricing.ts › storeLinks).
// Não inventamos preço de loja: o preço mostrado vem da TCGdex (TCGplayer e Cardmarket),
// e os links levam à página da carta (quando a fonte dá o id) ou à busca dela na loja.

/** Links de lojas para a carta já no formato do bot (veja cards.js › getCard). */
function storeLinks(c, { brasil = true } = {}) {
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
    out.push({ nome: 'Liga Pokémon', fonte: false, detalhe: 'lojas do Brasil', url: `https://www.ligapokemon.com.br/?view=cards/search&card=${e(curto)}` });
    out.push({
      nome: 'Mercado Livre',
      fonte: false,
      detalhe: 'anúncios no Brasil',
      url: `https://lista.mercadolivre.com.br/${e(completo.replace(/\//g, ' ').replace(/\s+/g, '-'))}`,
    });
  }
  return out;
}

/** Bloco de texto para o WhatsApp. */
function linksTexto(c, opts) {
  const links = storeLinks(c, opts);
  return ['🛒 *Onde ver e comprar*', ...links.map((l) => `• ${l.nome}${l.fonte ? ' (fonte do preço)' : ''}: ${l.url}`)].join('\n');
}

module.exports = { storeLinks, linksTexto };
