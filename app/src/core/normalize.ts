// Confere dados salvos (aparelho, nuvem ou IA) antes de usar. Campos faltando ou inválidos
// viram o padrão, para versões novas abrirem dados antigos e nada estranho entrar no app.
import {
  AppData, Card, CardSet, CONDITIONS, CustomSet, DEFAULT_HOME, emptyData, ENERGY_TYPES, Goal, HOME_BLOCKS,
  HomeBlock, LANGS, Layout, LayoutVersion, OwnedCard, RARITIES, SmartAlbum, SmartFilter, Variant,
} from './models';
import { GradedPrices, isGrade } from './grades';
import { sanitizeCode } from './text';

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (list.includes(v as T) ? (v as T) : def);
const VARIANTS: Variant[] = ['normal', 'holo', 'reverse', 'first'];
/** Tira campos vazios (null/undefined) para os dados salvos voltarem iguais. */
const compact = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) as T;

export function layout(v: unknown): Layout {
  const l = isObj(v) ? v : {};
  const home = Array.isArray(l.home) ? [...new Set(l.home.filter((b: unknown) => HOME_BLOCKS.includes(b as HomeBlock)))] as HomeBlock[] : [...DEFAULT_HOME];
  return { home, theme: oneOf(l.theme, ENERGY_TYPES, 'fire'), grid: l.grid === 4 ? 4 : 3 };
}

export function smartFilter(v: unknown, setExists: (id: string) => boolean = () => true): SmartFilter {
  const f = isObj(v) ? v : {};
  const out: SmartFilter = {};
  const name = str(f.name, 30); if (name) out.name = name;
  if (ENERGY_TYPES.includes(f.type)) out.type = f.type;
  if (Array.isArray(f.rarity)) { const r = [...new Set(f.rarity.filter((x: unknown) => RARITIES.includes(x as any)))]; if (r.length) out.rarity = r as any; }
  if (typeof f.minPrice === 'number' && f.minPrice >= 0 && isFinite(f.minPrice)) out.minPrice = f.minPrice;
  if (typeof f.maxPrice === 'number' && f.maxPrice > 0 && isFinite(f.maxPrice)) out.maxPrice = f.maxPrice;
  if (typeof f.set === 'string' && setExists(f.set)) out.set = f.set;
  if (f.owned === 'have' || f.owned === 'miss') out.owned = f.owned;
  if (LANGS.includes(f.lang)) out.lang = f.lang;
  return out;
}

export function smartAlbum(v: unknown, setExists?: (id: string) => boolean): SmartAlbum | null {
  if (!isObj(v)) return null;
  const name = str(v.name, 40);
  return name ? { name, filter: smartFilter(v.filter, setExists) } : null;
}

export function goal(v: unknown, setExists: (id: string) => boolean = () => true): Goal | null {
  if (!isObj(v) || typeof v.set !== 'string' || !setExists(v.set)) return null;
  return { set: v.set, deadline: str(v.deadline, 30) };
}

function owned(v: unknown): OwnedCard | null {
  if (!isObj(v)) return null;
  const q = Math.floor(Number(v.quantity));
  if (!(q > 0)) return null;
  return {
    quantity: Math.min(999, q),
    condition: oneOf(v.condition, CONDITIONS, 'NM'),
    variant: oneOf(v.variant, VARIANTS, 'normal'),
    grade: isGrade(v.grade) ? v.grade : 'none',
    lang: oneOf(v.lang, LANGS, 'PT'),
    ...(typeof v.addedAt === 'string' ? { addedAt: v.addedAt } : {}),
  };
}

function graded(v: unknown): GradedPrices | null {
  if (!isObj(v) || typeof v.at !== 'string' || !isObj(v.by)) return null;
  const by: GradedPrices['by'] = {};
  for (const [g, p] of Object.entries(v.by)) if (g !== 'none' && isGrade(g) && isObj(p) && typeof p.usd === 'number' && p.usd > 0) by[g] = { usd: p.usd, sales: Math.max(0, Math.floor(Number(p.sales) || 0)) };
  return { at: v.at, by };
}

function card(v: unknown): Card | null {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.setId !== 'string') return null;
  const usd: Record<string, number> = {};
  if (isObj(v.prices) && isObj(v.prices.usd)) for (const k of VARIANTS) { const n = v.prices.usd[k]; if (typeof n === 'number' && n > 0) usd[k] = n; }
  return {
    id: v.id.slice(0, 60), setId: v.setId.slice(0, 40), number: str(v.number, 16), name: str(v.name, 40) || 'Carta',
    type: oneOf(v.type, ENERGY_TYPES, 'colorless'), rarity: oneOf(v.rarity, RARITIES, 'R'),
    image: typeof v.image === 'string' && v.image.startsWith('https://') ? v.image : null,
    prices: isObj(v.prices) ? compact({ usd, eur: typeof v.prices.eur === 'number' ? v.prices.eur : null, updatedAt: typeof v.prices.updatedAt === 'string' ? v.prices.updatedAt : null,
      tcgplayerId: Number.isFinite(v.prices.tcgplayerId) ? v.prices.tcgplayerId : null, cardmarketId: Number.isFinite(v.prices.cardmarketId) ? v.prices.cardmarketId : null, ...(isObj(v.prices.graded) ? { graded: graded(v.prices.graded) ?? undefined } : {}) }) : null,
    verified: v.verified !== false,
    ...(v.partial ? { partial: true } : {}),
  };
}

function cardSet(v: unknown): CardSet | null {
  if (!isObj(v) || typeof v.id !== 'string') return null;
  const n = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : null);
  const url = (x: unknown) => (typeof x === 'string' && x.startsWith('https://') ? x : null);
  return compact({ id: v.id.slice(0, 40), name: str(v.name, 60) || v.id, code: str(v.code, 8) || null, official: n(v.official), total: n(v.total),
    year: n(v.year), serie: str(v.serie, 40) || null, logo: url(v.logo), symbol: url(v.symbol), ...(v.custom ? { custom: true } : {}) });
}

function customSet(v: unknown): CustomSet | null {
  if (!isObj(v) || typeof v.id !== 'string' || !/^c[a-z0-9]{1,20}$/.test(v.id) || !Array.isArray(v.cards)) return null;
  const cards = v.cards.map(card).filter((c): c is Card => !!c).slice(0, 300).map((c) => ({ ...c, setId: v.id, verified: false, prices: null }));
  return { id: v.id, name: str(v.name, 40) || 'Minha coleção', code: sanitizeCode(String(v.code ?? ''), 5).toUpperCase() || 'EXT', cards };
}

function version(v: unknown): LayoutVersion | null {
  if (!isObj(v)) return null;
  return { at: typeof v.at === 'string' ? v.at : new Date(0).toISOString(), layout: layout(v.layout),
    smart: Array.isArray(v.smart) ? v.smart.map((s) => smartAlbum(s)).filter((s): s is SmartAlbum => !!s) : [],
    goal: goal(v.goal), favorite: typeof v.favorite === 'string' ? v.favorite : null, showBRL: !!v.showBRL };
}

export function appData(v: unknown): AppData {
  const d = emptyData();
  if (!isObj(v)) return d;
  d.customSets = Array.isArray(v.customSets) ? v.customSets.map(customSet).filter((s): s is CustomSet => !!s).slice(0, 30) : [];
  if (isObj(v.knownCards)) for (const [k, c] of Object.entries(v.knownCards)) { const x = card(c); if (x && x.id === k) d.knownCards[k] = x; }
  if (isObj(v.knownSets)) for (const [k, s] of Object.entries(v.knownSets)) { const x = cardSet(s); if (x && x.id === k) d.knownSets[k] = x; }
  const known = (id: string) => !!d.knownCards[id] || d.customSets.some((s) => s.cards.some((c) => c.id === id));
  const setKnown = (id: string) => !!d.knownSets[id] || d.customSets.some((s) => s.id === id);
  if (isObj(v.owned)) for (const [k, o] of Object.entries(v.owned)) { const x = owned(o); if (x && known(k)) d.owned[k] = x; }
  d.followedSets = Array.isArray(v.followedSets) ? [...new Set(v.followedSets.filter((s: unknown) => typeof s === 'string' && setKnown(s)))] as string[] : [];
  d.wishlist = Array.isArray(v.wishlist) ? [...new Set(v.wishlist.filter((s: unknown) => typeof s === 'string' && known(s)))] as string[] : [];
  if (isObj(v.settings)) {
    const s = v.settings;
    d.settings = {
      showBRL: !!s.showBRL,
      usdToBRL: typeof s.usdToBRL === 'number' && s.usdToBRL > 0 && s.usdToBRL < 100 ? s.usdToBRL : 5.8,
      priceAlerts: s.priceAlerts !== false,
      defaultCondition: oneOf(s.defaultCondition, CONDITIONS, 'NM'),
      defaultLang: oneOf(s.defaultLang, LANGS, 'PT'),
    };
  }
  if (isObj(v.profile)) d.profile = { trainerName: str(v.profile.trainerName, 30), favoriteType: oneOf(v.profile.favoriteType, ENERGY_TYPES, 'fire') };
  d.layout = layout(v.layout);
  d.smart = Array.isArray(v.smart) ? v.smart.map((s) => smartAlbum(s)).filter((s): s is SmartAlbum => !!s).slice(0, 20) : [];
  d.goal = goal(v.goal, setKnown);
  d.favorite = typeof v.favorite === 'string' && known(v.favorite) ? v.favorite : null;
  d.recent = Array.isArray(v.recent) ? v.recent.filter((s: unknown) => typeof s === 'string' && known(s)).slice(0, 12) : [];
  d.requests = Array.isArray(v.requests) ? v.requests.filter((s: unknown) => typeof s === 'string').map((s: string) => s.slice(0, 200)).slice(-20) : [];
  d.history = Array.isArray(v.history) ? v.history.map(version).filter((x): x is LayoutVersion => !!x).slice(-10) : [];
  return d;
}
