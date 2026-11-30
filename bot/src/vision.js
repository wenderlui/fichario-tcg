// Identifica uma carta Pokémon a partir de uma foto, usando o Claude
const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic(); // lê ANTHROPIC_API_KEY do ambiente
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

const PROMPT = `Esta é uma foto de uma carta de Pokémon TCG. Identifique a carta.
Responda APENAS com um JSON, sem texto antes ou depois, neste formato:
{"found": true, "name": "nome oficial em INGLÊS como aparece na base TCGdex, ex: Charizard ex", "number": "número de coleção antes da barra, ex: 199", "set_total": "número depois da barra ou null", "set_hint": "nome ou sigla do set se visível, ou null", "language": "idioma impresso na carta"}
Se a carta estiver em português, japonês ou outro idioma, traduza o nome para o nome oficial em inglês.
Se não for uma carta Pokémon ou estiver ilegível, responda {"found": false}.`;

async function identifyCard(buffer, mimetype = 'image/jpeg') {
  const media = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mimetype) ? mimetype : 'image/jpeg';
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 300,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: media, data: buffer.toString('base64') } },
          { type: 'text', text: PROMPT },
        ],
      },
    ],
  });
  const text = (res.content.find((b) => b.type === 'text') || {}).text || '';
  const json = text.match(/\{[\s\S]*\}/);
  if (!json) return { found: false };
  try {
    return JSON.parse(json[0]);
  } catch {
    return { found: false };
  }
}

module.exports = { identifyCard };
