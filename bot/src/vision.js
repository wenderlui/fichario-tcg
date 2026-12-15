// Identifica uma carta de Pokémon ou de Lorcana a partir de uma foto, usando o Claude.
const { client, VISION_MODEL, fallbackFor, textOf } = require('./claude');

const PROMPT = `Esta é uma foto de uma carta de Pokémon TCG ou de Disney Lorcana. Identifique a carta.
- game: "pokemon", "lorcana" ou "nenhum".
- name: nome oficial em INGLÊS. Pokémon: como na base TCGdex (ex.: "Charizard ex"). Lorcana: só o nome do personagem, sem a versão (ex.: "Elsa"). Se a carta estiver em português, japonês ou outro idioma, traduza para o nome oficial em inglês.
- version: só Lorcana, o subtítulo da carta (ex.: "Spirit of Winter"); null no Pokémon.
- number: número de coleção antes da barra (ex.: "199").
- set_total: número depois da barra, ou null.
- set_hint: nome ou sigla da coleção se estiver visível, ou null.
- language: idioma impresso na carta.
A carta pode estar graduada: dentro de uma caixa de plástico rígido (slab) com uma etiqueta da empresa no topo.
- grade_company: empresa da etiqueta: "psa", "cgc", "bgs" (Beckett), "sgc", "tag" ou "ace"; "outra" se for de outra empresa; "nenhuma" se a carta não estiver em slab. Nunca deduza a nota pelo estado da carta: só vale o que está escrito na etiqueta.
  Como reconhecer: PSA = etiqueta branca com borda vermelha e "PSA"; CGC = "CGC" ou "Certified Guaranty Company"; BGS = "Beckett"; SGC = etiqueta preta com "SGC"; TAG = "TAG" e QR code, caixa transparente; ACE = etiqueta colorida com o desenho da própria carta ao fundo, nota grande à direita e um logo pequeno da ACE. Se não der para saber a empresa, use "outra": não chute.
- grade: a nota da etiqueta, só o número (ex.: "10", "9.5"), ou null. Não confunda com as subnotas (centering, corners, edges, surface).
- grade_label: as palavras da etiqueta junto da nota (ex.: "PRISTINE", "GEM MINT", "PERFECT", "MINT"), ou null. Na Beckett, use "BLACK LABEL" se a etiqueta for preta ou se as quatro subnotas forem 10.
- Numa carta graduada, name, number e set_hint vêm da carta e da etiqueta (ex.: "#107", "4/102"). Nunca use a nota nem o número do certificado (o número comprido do código de barras) como number. Se não houver número de coleção visível, responda null: o número da Pokédex (ex.: "No. 115") não serve.
Se não for uma carta de Pokémon nem de Lorcana, ou estiver ilegível, responda found = false, game = "nenhum" e deixe o resto null.`;

const SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean' },
    game: { type: 'string', enum: ['pokemon', 'lorcana', 'nenhum'] },
    name: { type: ['string', 'null'] },
    version: { type: ['string', 'null'] },
    number: { type: ['string', 'null'] },
    set_total: { type: ['string', 'null'] },
    set_hint: { type: ['string', 'null'] },
    language: { type: ['string', 'null'] },
    grade_company: { type: 'string', enum: ['psa', 'cgc', 'bgs', 'sgc', 'tag', 'ace', 'outra', 'nenhuma'] },
    grade: { type: ['string', 'null'] },
    grade_label: { type: ['string', 'null'] },
  },
  required: ['found', 'game', 'name', 'version', 'number', 'set_total', 'set_hint', 'language', 'grade_company', 'grade', 'grade_label'],
  additionalProperties: false,
};

/** Tipo real da foto pelos primeiros bytes: o Claude recusa a foto se o tipo avisado pelo WhatsApp estiver errado. */
function tipoDaImagem(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 3) === 'GIF') return 'image/gif';
  return null;
}

async function identifyCard(buffer, mimetype = 'image/jpeg') {
  if (!client) return { found: false };
  const media = tipoDaImagem(buffer) || (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mimetype) ? mimetype : 'image/jpeg');
  const res = await client.beta.messages.create({
    model: VISION_MODEL,
    // O modelo pensa antes de responder e o pensamento conta aqui: com pouco espaço a resposta era cortada.
    max_tokens: 4000,
    ...fallbackFor(VISION_MODEL),
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: media, data: buffer.toString('base64') } },
          { type: 'text', text: PROMPT },
        ],
      },
    ],
  }, { timeout: 45000, maxRetries: 0 }); // foto demora mais; uma tentativa só, para caber no limite de 1 min
  if (res.stop_reason !== 'end_turn') return { found: false };
  try {
    return JSON.parse(textOf(res));
  } catch {
    return { found: false };
  }
}

module.exports = { identifyCard };
