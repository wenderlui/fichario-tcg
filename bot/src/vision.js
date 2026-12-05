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
  },
  required: ['found', 'game', 'name', 'version', 'number', 'set_total', 'set_hint', 'language'],
  additionalProperties: false,
};

async function identifyCard(buffer, mimetype = 'image/jpeg') {
  if (!client) return { found: false };
  const media = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mimetype) ? mimetype : 'image/jpeg';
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
