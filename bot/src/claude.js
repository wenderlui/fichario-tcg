// Cliente do Claude usado pelo bot (foto e conversa).
const Anthropic = require('@anthropic-ai/sdk');

// Chave vazia ou o exemplo do .env.example ("sk-ant-...") contam como "sem chave": o bot fica no modo grátis.
const KEY = (process.env.ANTHROPIC_API_KEY || '').trim();
const hasClaude = KEY.startsWith('sk-ant-') && !KEY.includes('...') && KEY.length > 20;

// Tempo-limite curto: se o Claude não responder em 20 s (2 tentativas, 40 s no máximo), o bot usa o modo grátis
// antes do limite de 1 min por mensagem.
const client = hasClaude ? new Anthropic({ apiKey: KEY, timeout: Number(process.env.CLAUDE_TIMEOUT_MS || 20000), maxRetries: 1, fetch: require('./uso').fetchQueConta }) : null;
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5'; // conversa: Haiku gasta ~40x menos que o Opus
// Ler a carta na foto é simples: o Haiku faz isso por uma fração do preço do Opus.
const VISION_MODEL = process.env.CLAUDE_VISION_MODEL || 'claude-haiku-5-5';

// Se o modelo principal recusar um pedido, a API tenta de novo em outro modelo na mesma chamada.
// O Haiku não tem esse modelo reserva: para ele não mandamos nada.
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
const fallbackFor = (model) => (String(model).startsWith('claude-haiku') ? {} : FALLBACK);

const textOf = (msg) => msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();

module.exports = { client, hasClaude, MODEL, VISION_MODEL, FALLBACK, fallbackFor, textOf, Anthropic };
