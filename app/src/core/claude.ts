// IA do app: o Claude identifica a carta pela foto e interpreta pedidos de personalização.
// A chave é do próprio usuário (Perfil) e fica só no aparelho. Usa o SDK oficial da Anthropic.
import type AnthropicType from '@anthropic-ai/sdk';

import { AppData, Card, CardSet, ENERGY_TYPES, HOME_BLOCKS, LANGS, RARITIES } from './models';
import { headlineUSD } from './pricing';

// O SDK é carregado só na primeira vez que alguém usa o Claude (escanear ou personalizar com a chave).
// Assim o app abre bem mais leve para todo mundo (o SDK é a maior parte do JavaScript do app).
type SDK = typeof AnthropicType;
let sdkPromise: Promise<SDK> | null = null;
const loadSdk = (): Promise<SDK> => (sdkPromise ??= import('@anthropic-ai/sdk').then((m) => m.default));

export const CLAUDE_MODEL = 'claude-opus-5-5';
/** Ler a carta na foto é simples (nome e número impressos): o Haiku faz isso por uma fração do preço do Opus. */
export const SCAN_MODEL = 'claude-haiku-5-5';
// O Haiku não tem o modelo reserva (fallbacks) da API: só os outros modelos mandam esse pedido.
const hasFallback = (model: string) => !model.startsWith('claude-haiku');

export type ClaudeErrorCode = 'no_key' | 'bad_key' | 'refused' | 'truncated' | 'invalid' | 'network' | 'rate_limited';
export class ClaudeError extends Error {
  constructor(public code: ClaudeErrorCode, message: string) { super(message); }
}

/** O que o Claude leu na foto. */
export type Identification = {
  is_card: boolean; name: string; number: string; set_total: string; set_name: string;
  rarity: string; type: string; language: string; confidence: number;
  /** Etiqueta da carta graduada (slab): empresa, nota e selo. Vazio se não for graduada. */
  grade_company: string; grade: string; grade_label: string;
};

export type PersonalizeReply = { reply: string; actions: Record<string, any>[] };

export const IDENTIFY_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['is_card', 'name', 'number', 'set_total', 'set_name', 'rarity', 'type', 'language', 'confidence', 'grade_company', 'grade', 'grade_label'],
  properties: {
    is_card: { type: 'boolean' },
    name: { type: 'string', description: 'Nome impresso na carta, em inglês quando houver. Ex.: Charizard ex' },
    number: { type: 'string', description: 'Número antes da barra. Ex.: 006' },
    set_total: { type: 'string', description: 'Número depois da barra, ou vazio' },
    set_name: { type: 'string', description: 'Nome da coleção em inglês, se reconhecer; senão vazio' },
    rarity: { type: 'string', enum: [...RARITIES] },
    type: { type: 'string', enum: [...ENERGY_TYPES] },
    language: { type: 'string', enum: [...LANGS] },
    confidence: { type: 'number', description: 'De 0 a 1' },
    grade_company: { type: 'string', enum: ['psa', 'cgc', 'bgs', 'sgc', 'tag', 'ace', 'outra', 'nenhuma'], description: 'Empresa da etiqueta do slab; nenhuma se a carta não estiver em slab' },
    grade: { type: 'string', description: 'Nota da etiqueta, só o número. Ex.: 10, 9.5. Vazio se não houver' },
    grade_label: { type: 'string', description: 'Palavras junto da nota. Ex.: PRISTINE, GEM MINT, BLACK LABEL. Vazio se não houver' },
  },
} as const;

export const IDENTIFY_PROMPT = `A imagem é uma foto tirada pelo usuário de um app de coleção de cartas Pokémon TCG. Identifique a carta.
Leia o nome, o número no canto inferior (antes e depois da barra) e, se der, o símbolo da coleção.
Diferencie versões parecidas pelo número e pela arte: reimpressões têm números e totais diferentes.
A carta pode estar graduada: dentro de uma caixa de plástico rígido (slab) com uma etiqueta da empresa no topo. Isso continua sendo uma carta: identifique-a normalmente.
- grade_company: PSA = etiqueta branca com borda vermelha e "PSA"; CGC = "CGC" ou "Certified Guaranty Company"; bgs = "Beckett"; SGC = etiqueta preta com "SGC"; TAG = "TAG" e QR code, caixa transparente; ACE = etiqueta colorida com o desenho da própria carta ao fundo, nota grande à direita e um logo pequeno da ACE. Se não der para saber a empresa, use "outra": não chute. Sem slab, use "nenhuma". Nunca deduza a nota pelo estado da carta.
- grade: a nota principal da etiqueta. Não confunda com as subnotas (centering, corners, edges, surface).
- grade_label: as palavras junto da nota. Na Beckett, use "BLACK LABEL" se a etiqueta for preta ou se as quatro subnotas forem 10.
- Nome, número e coleção vêm da carta e da etiqueta (ex.: "#107", "4/102"). Nunca use a nota nem o número do certificado (o número comprido do código de barras) como número da carta. Se não houver número de coleção visível, deixe vazio: o número da Pokédex (ex.: "No. 115") não serve.
Se a foto não mostrar uma carta Pokémon, responda is_card=false e deixe os outros campos vazios.`;

const filterSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    name: { type: 'string' }, type: { type: 'string', enum: [...ENERGY_TYPES] },
    rarity: { type: 'array', items: { type: 'string', enum: [...RARITIES] } },
    minPrice: { type: 'number' }, maxPrice: { type: 'number' }, set: { type: 'string' },
    owned: { type: 'string', enum: ['have', 'miss'] }, lang: { type: 'string', enum: [...LANGS] },
  },
};

export const PERSONALIZE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply', 'actions'],
  properties: {
    reply: { type: 'string' },
    actions: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['op'],
        properties: {
          op: { type: 'string', enum: ['set_home', 'set_theme', 'set_grid', 'set_br', 'create_smart_album', 'delete_smart_album', 'set_goal', 'set_favorite', 'set_name', 'reset', 'feature_request'] },
          blocks: { type: 'array', items: { type: 'string', enum: [...HOME_BLOCKS] } },
          type: { type: 'string', enum: [...ENERGY_TYPES] },
          cols: { type: 'integer', enum: [3, 4] },
          on: { type: 'boolean' }, name: { type: 'string' }, filter: filterSchema,
          set: { type: 'string' }, deadline: { type: 'string' }, card: { type: 'string' }, text: { type: 'string' },
        },
      },
    },
  },
} as const;

export function personalizePrompt(request: string, d: AppData, cards: Card[], sets: CardSet[]): string {
  const state = { home: d.layout.home, theme: d.layout.theme, grid: d.layout.grid, br: d.settings.showBRL,
    smart_albums: d.smart.map((s) => s.name), goal: d.goal, favorite: d.favorite };
  const setLines = sets.slice(0, 60).map((s) => `${s.id}: ${s.name}${s.custom ? ' (personalizada, não serve para meta)' : ''}`).join('\n');
  const cardLines = cards.slice(0, 300).map((c) => {
    const p = headlineUSD(c);
    return `${c.id}: ${c.name} | ${c.type} | ${c.rarity} | ${p != null ? 'US$ ' + p.toFixed(2) : 'sem preço'}${d.owned[c.id] ? ' | tenho' : ''}`;
  }).join('\n');
  return `Você é o assistente de personalização do app "Fichário TCG", um álbum de cartas Pokémon. O usuário pede mudanças em português.
Responda com JSON: "reply" (uma ou duas frases curtas em português do Brasil, sem markdown, dizendo o que vai mudar) e "actions".
O app confere cada ação e mostra a lista para o usuário confirmar antes de aplicar.

Ações (campo "op"):
- set_home: "blocks" com a lista FINAL e completa da tela de início, em ordem, partindo do estado atual. Blocos: value (valor da coleção), alerts (alertas de preço), collections (minhas coleções), wish (lista de desejos), recent (últimas adicionadas), goal (meta), favorite (carta em destaque). Só use se o usuário pedir mudança nos blocos.
- set_theme: "type" muda a cor do app pelo tipo de energia.
- set_grid: "cols" 3 ou 4 cartas por linha no fichário.
- set_br: "on" mostra ou esconde preços em reais e lojas do Brasil.
- create_smart_album: "name" e "filter" (só os campos necessários: name = trecho do nome, type, rarity, minPrice e maxPrice em US$, set = id da coleção, owned = have|miss, lang). Valores em reais: divida por ${d.settings.usdToBRL.toFixed(2)} para ter US$. Raridades: C comum, U incomum, R rara, H holo, RR rara dupla, UR ultra rara, IR ilustração rara, SIR ilustração rara especial, HR hiper rara (dourada), ACE, P promo.
- delete_smart_album: "name" de um álbum existente.
- set_goal: "set" (id) e "deadline" (texto curto, ex.: dezembro).
- set_favorite: "card" com o id de uma carta da lista. "Minha carta mais valiosa" = a de maior preço entre as que o usuário tem.
- set_name: "name" de treinador(a).
- reset: volta tela de início, cor e fichário ao padrão.
- feature_request: "text" quando o pedido não cabe em nenhuma ação (ex.: modo de batalha, mudar a fonte, editar o código do app). No reply, diga que ainda não existe e que foi anotado como sugestão.
Nunca invente ids: use só os das listas.

Estado atual: ${JSON.stringify(state)}
Coleções:
${setLines || '(nenhuma)'}
Cartas conhecidas (id: nome | tipo | raridade | preço | se o usuário tem):
${cardLines || '(nenhuma)'}

Pedido do usuário, entre <pedido> e </pedido>:
<pedido>${request.replace(/<\/?pedido>/g, '')}</pedido>`;
}

/** Junta os blocos de texto da resposta e lê o JSON (aceita também ```json). */
export function readJSON<T>(msg: { stop_reason?: string | null; content: { type: string; text?: string }[] }): T {
  if (msg.stop_reason === 'refusal') throw new ClaudeError('refused', 'A IA não conseguiu analisar este pedido.');
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('').trim();
  if (!text) throw new ClaudeError(msg.stop_reason === 'max_tokens' ? 'truncated' : 'invalid', 'A IA não respondeu.');
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  try { return JSON.parse(s >= 0 && e > s ? text.slice(s, e + 1) : text) as T; }
  catch { throw new ClaudeError(msg.stop_reason === 'max_tokens' ? 'truncated' : 'invalid', 'A resposta da IA veio incompleta.'); }
}

function mapError(e: unknown, Anthropic?: SDK): ClaudeError {
  if (e instanceof ClaudeError) return e;
  if (!Anthropic) return new ClaudeError('network', 'O Claude não respondeu agora. Tente de novo.');
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new ClaudeError('bad_key', 'A chave do Claude não foi aceita. Confira em Perfil.');
  if (e instanceof Anthropic.RateLimitError) return new ClaudeError('rate_limited', 'Muitos pedidos seguidos. Espere um pouco e tente de novo.');
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new ClaudeError('network', 'O Claude demorou demais para responder. Tente de novo.');
  if (e instanceof Anthropic.APIConnectionError) return new ClaudeError('network', 'Sem conexão com o Claude. Confira a internet.');
  return new ClaudeError('network', 'O Claude não respondeu agora. Tente de novo.');
}

/** Tamanho máximo do pedido de personalização. */
export const MAX_PEDIDO = 500;

export class ClaudeClient {
  private client: AnthropicType | null = null;
  private apiKey: string;
  private fetchFn?: any;
  constructor(apiKey: string, opts: { fetch?: any; model?: string; scanModel?: string; timeoutMs?: number } = {}) {
    if (!apiKey) throw new ClaudeError('no_key', 'Salve a chave do Claude em Perfil.');
    this.apiKey = apiKey;
    this.fetchFn = opts.fetch;
    this.model = opts.model ?? CLAUDE_MODEL;
    this.scanModel = opts.scanModel ?? SCAN_MODEL;
    this.timeoutMs = opts.timeoutMs;
  }

  private async sdk(): Promise<[SDK, AnthropicType]> {
    const Anthropic = await loadSdk();
    // A chave é do próprio usuário e fica no aparelho dele; por isso o uso no navegador é permitido.
    this.client ??= new Anthropic({ apiKey: this.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, ...(this.fetchFn ? { fetch: this.fetchFn } : {}) });
    return [Anthropic, this.client];
  }
  private model: string;
  private scanModel: string;
  private timeoutMs?: number;

  /** `timeoutMs`: tempo-limite de cada tentativa (o padrão do SDK, 10 min, deixava a tela "pensando" demais). */
  private async ask<T>(model: string, content: any[], schema: object, effort: 'low' | 'medium', timeoutMs: number, maxRetries = 1): Promise<T> {
    let Anthropic: SDK | undefined;
    try {
      const [A, client] = await this.sdk();
      Anthropic = A;
      const msg = await client.beta.messages.create({
        model,
        max_tokens: 16000,
        messages: [{ role: 'user', content }],
        output_config: { effort, format: { type: 'json_schema', schema: schema as any } },
        // Se o modelo recusar por segurança, a API tenta de novo num modelo compatível.
        ...(hasFallback(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      }, { timeout: this.timeoutMs ?? timeoutMs, maxRetries });
      return readJSON<T>(msg as any);
    } catch (e) {
      throw mapError(e, Anthropic);
    }
  }

  /** `base64Jpeg` deve ter no máximo ~1.000 px de largura (o app reduz antes). Usa o modelo barato (Haiku). */
  async identify(base64Jpeg: string): Promise<Identification> {
    const r = await this.ask<Partial<Identification>>(this.scanModel, [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64Jpeg } },
      { type: 'text', text: IDENTIFY_PROMPT },
    ], IDENTIFY_SCHEMA, 'medium', 45000);
    return {
      is_card: !!r.is_card, name: String(r.name ?? ''), number: String(r.number ?? ''), set_total: String(r.set_total ?? ''),
      set_name: String(r.set_name ?? ''), rarity: String(r.rarity ?? ''), type: String(r.type ?? ''), language: String(r.language ?? ''),
      confidence: Math.max(0, Math.min(1, Number(r.confidence) || 0)),
      grade_company: String(r.grade_company ?? ''), grade: String(r.grade ?? ''), grade_label: String(r.grade_label ?? ''),
    };
  }

  async personalize(request: string, d: AppData, cards: Card[], sets: CardSet[]): Promise<PersonalizeReply> {
    const r = await this.ask<Partial<PersonalizeReply>>(this.model, [{ type: 'text', text: personalizePrompt(request.slice(0, MAX_PEDIDO), d, cards, sets) }], PERSONALIZE_SCHEMA, 'low', 25000, 0); // sem repetir: se o Claude não responder, o app usa a leitura local
    return { reply: String(r.reply ?? '').slice(0, 400), actions: Array.isArray(r.actions) ? r.actions : [] };
  }
}
