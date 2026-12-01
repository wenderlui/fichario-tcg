// Cliente do Claude usado pelo bot (foto e conversa).
const Anthropic = require('@anthropic-ai/sdk');

const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null; // lê ANTHROPIC_API_KEY do ambiente
const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

// Se o modelo principal recusar um pedido, a API tenta de novo em outro modelo na mesma chamada.
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };

const textOf = (msg) => msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();

module.exports = { client, MODEL, FALLBACK, textOf, Anthropic };
