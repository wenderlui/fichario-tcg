// Personalização: a IA (ou a leitura local) propõe ações; o app confere cada uma, mostra
// "o que vai mudar" e só aplica quando o usuário confirma. A IA nunca mexe no código do app.
import { AppData, BLOCK_NAME, Card, DEFAULT_HOME, ENERGY_TYPES, EnergyType, Goal, HOME_BLOCKS, HomeBlock, LANG_NAME, RARITY_NAME, SmartAlbum, SmartFilter, TYPE_NAME } from './models';
import { clone } from './collection';
import * as N from './normalize';
import { headlineUSD } from './pricing';
import { fold, money } from './text';

export type Action =
  | { op: 'set_home'; blocks: HomeBlock[] }
  | { op: 'set_theme'; type: EnergyType }
  | { op: 'set_grid'; cols: 3 | 4 }
  | { op: 'set_br'; on: boolean }
  | { op: 'create_smart_album'; album: SmartAlbum }
  | { op: 'delete_smart_album'; name: string }
  | { op: 'set_goal'; goal: Goal }
  | { op: 'set_favorite'; card: string }
  | { op: 'set_name'; name: string }
  | { op: 'reset' }
  | { op: 'feature_request'; text: string };

/** Formato JSON das ações (o mesmo que o Claude devolve). */
export type RawAction = Record<string, any> & { op: string };

export const isRequest = (a: Action) => a.op === 'feature_request';

/** Confere as ações: só passa o que existe no app e tem valores válidos. */
export function validate(raw: unknown, d: AppData, cardExists: (id: string) => boolean, setExists: (id: string) => boolean): Action[] {
  if (!Array.isArray(raw)) return [];
  const out: Action[] = [];
  for (const a of raw.slice(0, 8)) {
    if (!a || typeof a !== 'object') continue;
    switch (a.op) {
      case 'set_home':
        if (Array.isArray(a.blocks)) out.push({ op: 'set_home', blocks: [...new Set(a.blocks.filter((b: unknown) => HOME_BLOCKS.includes(b as HomeBlock)))] as HomeBlock[] });
        break;
      case 'set_theme': if (ENERGY_TYPES.includes(a.type)) out.push({ op: 'set_theme', type: a.type }); break;
      case 'set_grid': if (+a.cols === 3 || +a.cols === 4) out.push({ op: 'set_grid', cols: +a.cols as 3 | 4 }); break;
      case 'set_br': if (typeof a.on === 'boolean') out.push({ op: 'set_br', on: a.on }); break;
      // Aceita o formato da IA ({name, filter}) e o já conferido ({album}): conferir de novo não perde nada.
      case 'create_smart_album': { const s = N.smartAlbum(a.album ?? a, setExists); if (s) out.push({ op: 'create_smart_album', album: s }); break; }
      case 'delete_smart_album': {
        const hit = typeof a.name === 'string' && d.smart.find((s) => fold(s.name) === fold(a.name));
        if (hit) out.push({ op: 'delete_smart_album', name: hit.name }); break;
      }
      case 'set_goal': { const g = N.goal(a.goal ?? a, setExists); if (g) out.push({ op: 'set_goal', goal: g }); break; }
      case 'set_favorite': if (typeof a.card === 'string' && cardExists(a.card)) out.push({ op: 'set_favorite', card: a.card }); break;
      case 'set_name': if (typeof a.name === 'string' && a.name.trim()) out.push({ op: 'set_name', name: a.name.trim().slice(0, 30) }); break;
      case 'reset': out.push({ op: 'reset' }); break;
      case 'feature_request': if (typeof a.text === 'string' && a.text.trim()) out.push({ op: 'feature_request', text: a.text.trim().slice(0, 200) }); break;
    }
  }
  return out;
}

export function describeFilter(f: SmartFilter, setName: (id: string) => string | null | undefined): string {
  const p: string[] = [];
  if (f.name) p.push(`nome com “${f.name}”`);
  if (f.type) p.push(`tipo ${TYPE_NAME[f.type]}`);
  if (f.rarity?.length) p.push(f.rarity.map((r) => RARITY_NAME[r]).join(' ou '));
  if (f.minPrice != null) p.push(`acima de ${money.usd(f.minPrice)}`);
  if (f.maxPrice != null) p.push(`até ${money.usd(f.maxPrice)}`);
  if (f.set) p.push(setName(f.set) ?? f.set);
  if (f.owned === 'have') p.push('que você tem');
  if (f.owned === 'miss') p.push('que faltam');
  if (f.lang) p.push(`em ${LANG_NAME[f.lang].toLowerCase()}`);
  return p.length ? p.join(', ') : 'todas as cartas';
}

export function matches(f: SmartFilter, card: Card, d: AppData): boolean {
  const o = d.owned[card.id];
  if (f.name && !fold(card.name).includes(fold(f.name))) return false;
  if (f.type && card.type !== f.type) return false;
  if (f.rarity?.length && !f.rarity.includes(card.rarity)) return false;
  const p = headlineUSD(card);
  if (f.minPrice != null && !(p != null && p >= f.minPrice)) return false;
  if (f.maxPrice != null && !(p != null && p <= f.maxPrice)) return false;
  if (f.set && card.setId !== f.set) return false;
  if (f.owned === 'have' && !o) return false;
  if (f.owned === 'miss' && o) return false;
  if (f.lang && (!o || o.lang !== f.lang)) return false;
  return true;
}

export function describe(a: Action, cardName: (id: string) => string | null, setName: (id: string) => string | null | undefined): string {
  switch (a.op) {
    case 'set_home': return 'Tela de início: ' + (a.blocks.length ? a.blocks.map((b) => BLOCK_NAME[b]).join(' → ') : 'vazia');
    case 'set_theme': return `Cor do app: ${TYPE_NAME[a.type]}`;
    case 'set_grid': return `Fichário com ${a.cols} cartas por linha`;
    case 'set_br': return a.on ? 'Mostrar preços em R$ e lojas do Brasil' : 'Esconder os preços do Brasil';
    case 'create_smart_album': return `Novo álbum inteligente “${a.album.name}”: ${describeFilter(a.album.filter, setName)}`;
    case 'delete_smart_album': return `Apagar o álbum “${a.name}”`;
    case 'set_goal': return `Meta: completar ${setName(a.goal.set) ?? a.goal.set}${a.goal.deadline ? ' até ' + a.goal.deadline : ''}`;
    case 'set_favorite': return `Carta em destaque: ${cardName(a.card) ?? a.card}`;
    case 'set_name': return `Nome de treinador(a): ${a.name}`;
    case 'reset': return 'Voltar tela de início, cor e fichário ao padrão';
    case 'feature_request': return `Sugestão anotada: “${a.text}”`;
  }
}

/** Aplica as ações e guarda a versão anterior (menos quando só há sugestões). */
export function apply(d0: AppData, actions: Action[], findCard: (id: string) => Card | null = () => null, now = new Date()): AppData {
  if (!actions.length) return d0;
  const d = clone(d0);
  if (!actions.every(isRequest)) {
    d.history = [...d.history, { at: now.toISOString(), layout: clone(d.layout), smart: clone(d.smart), goal: d.goal, favorite: d.favorite, showBRL: d.settings.showBRL }].slice(-10);
  }
  const ensure: HomeBlock[] = [];
  for (const a of actions) {
    switch (a.op) {
      case 'set_home': d.layout.home = [...a.blocks]; break;
      case 'set_theme': d.layout.theme = a.type; break;
      case 'set_grid': d.layout.grid = a.cols; break;
      case 'set_br': d.settings.showBRL = a.on; break;
      case 'create_smart_album':
        d.smart = [...d.smart.filter((s) => fold(s.name) !== fold(a.album.name)), a.album]; ensure.push('collections'); break;
      case 'delete_smart_album': d.smart = d.smart.filter((s) => fold(s.name) !== fold(a.name)); break;
      case 'set_goal': d.goal = a.goal; ensure.push('goal'); break;
      case 'set_favorite': {
        d.favorite = a.card;
        const c = d.knownCards[a.card] ? null : findCard(a.card);
        if (c) { const { partial, ...rest } = c; d.knownCards[a.card] = rest; }
        ensure.push('favorite'); break;
      }
      case 'set_name': d.profile.trainerName = a.name; break;
      case 'reset': d.layout = { home: [...DEFAULT_HOME], theme: 'fire', grid: 3 }; break;
      case 'feature_request': d.requests = [...d.requests, a.text].slice(-20); break;
    }
  }
  // Blocos novos entram logo depois do valor, na ordem em que foram pedidos.
  let pos = d.layout.home[0] === 'value' ? 1 : 0;
  for (const b of ensure) if (!d.layout.home.includes(b)) { d.layout.home.splice(pos, 0, b); pos++; }
  return d;
}

export function restore(d0: AppData, index: number): AppData {
  const v = d0.history[index];
  if (!v) return d0;
  const d = clone(d0);
  d.layout = N.layout(v.layout); d.smart = clone(v.smart); d.goal = v.goal; d.favorite = v.favorite; d.settings.showBRL = v.showBRL;
  return d;
}
