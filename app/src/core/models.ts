// Modelos do Fichário TCG. Tudo que é do usuário fica em `AppData`, salvo no aparelho e,
// com login, na tabela `fichario_state` do Supabase.

export const ENERGY_TYPES = ['fire', 'water', 'grass', 'lightning', 'psychic', 'fighting', 'dark', 'metal', 'dragon', 'fairy', 'colorless'] as const;
export type EnergyType = (typeof ENERGY_TYPES)[number];

export const TYPE_NAME: Record<EnergyType, string> = {
  fire: 'Fogo', water: 'Água', grass: 'Planta', lightning: 'Elétrico', psychic: 'Psíquico', fighting: 'Lutador',
  dark: 'Sombrio', metal: 'Metal', dragon: 'Dragão', fairy: 'Fada', colorless: 'Incolor',
};

/** Converte o tipo da TCGdex ("Fire", "Darkness"...). */
export function energyFromApi(t?: string | null): EnergyType {
  switch ((t ?? '').toLowerCase()) {
    case 'fire': return 'fire';
    case 'water': return 'water';
    case 'grass': return 'grass';
    case 'lightning': return 'lightning';
    case 'psychic': return 'psychic';
    case 'fighting': return 'fighting';
    case 'darkness': case 'dark': return 'dark';
    case 'metal': return 'metal';
    case 'dragon': return 'dragon';
    case 'fairy': return 'fairy';
    default: return 'colorless';
  }
}

export const RARITIES = ['C', 'U', 'R', 'H', 'RR', 'UR', 'IR', 'SIR', 'HR', 'ACE', 'P'] as const;
export type Rarity = (typeof RARITIES)[number];

export const RARITY_NAME: Record<Rarity, string> = {
  C: 'Comum', U: 'Incomum', R: 'Rara', H: 'Rara Holo', RR: 'Rara Dupla', UR: 'Ultra Rara', IR: 'Ilustração Rara',
  SIR: 'Ilustração Rara Especial', HR: 'Hiper Rara', ACE: 'ACE SPEC', P: 'Promo',
};
export const RARITY_SYMBOL: Record<Rarity, string> = {
  C: '●', U: '◆', R: '★', H: '★H', RR: '★★', UR: 'UR', IR: 'IR', SIR: 'SIR', HR: 'HR', ACE: 'ACE', P: 'PR',
};
export const isFoil = (r: Rarity) => ['H', 'IR', 'SIR', 'HR', 'UR'].includes(r);

/** Converte a raridade da TCGdex ("Special illustration rare", "Holo Rare V"...). */
export function rarityFromApi(s?: string | null): Rarity {
  const r = (s ?? '').toLowerCase().trim();
  if (r === 'common') return 'C';
  if (r === 'uncommon') return 'U';
  if (r === 'rare') return 'R';
  if (r === 'rare holo' || r === 'holo rare') return 'H';
  if (r.includes('special illustration')) return 'SIR';
  if (r.includes('illustration')) return 'IR';
  if (r.includes('hyper') || r.includes('secret') || r.includes('rainbow') || r.includes('gold')) return 'HR';
  if (r.includes('ace spec')) return 'ACE';
  if (r.includes('ultra')) return 'UR';
  if (r.includes('double') || /\b(ex|gx|v|vmax|vstar)\b/.test(r)) return 'RR';
  if (r.includes('promo')) return 'P';
  if (r.startsWith('holo') || r.startsWith('rare holo')) return 'H';
  return 'R';
}

export type Variant = 'normal' | 'holo' | 'reverse' | 'first';
export const VARIANT_NAME: Record<Variant, string> = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse Holo', first: '1ª edição' };

/** Preços de referência: TCGplayer (US$) por variante e Cardmarket (€). */
export type Prices = {
  usd: Partial<Record<Variant, number>>;
  eur?: number | null;
  updatedAt?: string | null;
  /** Códigos do produto nas lojas (para o link abrir a carta exata). */
  tcgplayerId?: number;
  cardmarketId?: number;
};

export type Card = {
  id: string; // id da TCGdex (ex.: sv03.5-199) ou de coleção personalizada (c…-EVT01)
  setId: string;
  number: string;
  name: string;
  type: EnergyType;
  rarity: Rarity;
  /** Base da imagem da TCGdex; acrescente /low.webp ou /high.webp. */
  image?: string | null;
  prices?: Prices | null;
  /** false = carta criada pelo usuário a partir do scan, fora do catálogo. */
  verified: boolean;
  /** true = veio da lista resumida da coleção (sem tipo, raridade e preço ainda). */
  partial?: boolean;
};

export type CardSet = {
  id: string;
  name: string;
  code?: string | null; // sigla impressa (ex.: MEW)
  official?: number | null; // número depois da barra (ex.: 165)
  total?: number | null; // com as secretas
  year?: number | null;
  serie?: string | null;
  logo?: string | null;
  symbol?: string | null;
  custom?: boolean;
};

export const collectible = (s: CardSet) => s.total ?? s.official ?? null;

export const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const;
export type Condition = (typeof CONDITIONS)[number];
export const CONDITION_NAME: Record<Condition, string> = {
  NM: 'Quase nova', LP: 'Pouco jogada', MP: 'Moderadamente jogada', HP: 'Muito jogada', DMG: 'Danificada',
};
export const CONDITION_MULT: Record<Condition, number> = { NM: 1, LP: 0.85, MP: 0.7, HP: 0.5, DMG: 0.3 };

export const GRADES = ['none', 'psa9', 'psa10', 'cgc95'] as const;
export type Grade = (typeof GRADES)[number];
export const GRADE_NAME: Record<Grade, string> = { none: 'Sem graduação', psa9: 'PSA 9', psa10: 'PSA 10', cgc95: 'CGC 9.5' };
export const GRADE_MULT: Record<Grade, number> = { none: 1, psa9: 1.8, psa10: 3.6, cgc95: 2.2 };

export const LANGS = ['PT', 'EN', 'JP'] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_NAME: Record<Lang, string> = { PT: 'Português', EN: 'Inglês', JP: 'Japonês' };

export type OwnedCard = {
  quantity: number;
  condition: Condition;
  variant: Variant;
  grade: Grade;
  lang: Lang;
  addedAt?: string;
};

export type CustomSet = { id: string; name: string; code: string; cards: Card[] };

export type Settings = {
  showBRL: boolean;
  usdToBRL: number;
  priceAlerts: boolean;
  defaultCondition: Condition;
  defaultLang: Lang;
};

export type Profile = { trainerName: string; favoriteType: EnergyType };

export const HOME_BLOCKS = ['value', 'alerts', 'collections', 'wish', 'recent', 'goal', 'favorite'] as const;
export type HomeBlock = (typeof HOME_BLOCKS)[number];
export const BLOCK_NAME: Record<HomeBlock, string> = {
  value: 'Valor da coleção', alerts: 'Alertas de preço', collections: 'Minhas coleções', wish: 'Lista de desejos',
  recent: 'Últimas adicionadas', goal: 'Meta', favorite: 'Carta em destaque',
};
export const DEFAULT_HOME: HomeBlock[] = ['value', 'alerts', 'collections'];

export type Layout = { home: HomeBlock[]; theme: EnergyType; grid: 3 | 4 };

export type SmartFilter = {
  name?: string;
  type?: EnergyType;
  rarity?: Rarity[];
  minPrice?: number;
  maxPrice?: number;
  set?: string;
  owned?: 'have' | 'miss';
  lang?: Lang;
};
export type SmartAlbum = { name: string; filter: SmartFilter };
export type Goal = { set: string; deadline: string };
export type LayoutVersion = { at: string; layout: Layout; smart: SmartAlbum[]; goal: Goal | null; favorite: string | null; showBRL: boolean };

export type AppData = {
  version: number;
  followedSets: string[];
  owned: Record<string, OwnedCard>;
  wishlist: string[];
  settings: Settings;
  profile: Profile;
  layout: Layout;
  smart: SmartAlbum[];
  goal: Goal | null;
  favorite: string | null;
  customSets: CustomSet[];
  recent: string[];
  requests: string[];
  history: LayoutVersion[];
  /** Cópia das cartas e coleções que o usuário tem ou deseja, para abrir sem internet. */
  knownCards: Record<string, Card>;
  knownSets: Record<string, CardSet>;
};

export const DATA_VERSION = 1;

export function emptyData(): AppData {
  return {
    version: DATA_VERSION, followedSets: [], owned: {}, wishlist: [],
    settings: { showBRL: false, usdToBRL: 5.8, priceAlerts: true, defaultCondition: 'NM', defaultLang: 'PT' },
    profile: { trainerName: '', favoriteType: 'fire' },
    layout: { home: [...DEFAULT_HOME], theme: 'fire', grid: 3 },
    smart: [], goal: null, favorite: null, customSets: [], recent: [], requests: [], history: [],
    knownCards: {}, knownSets: {},
  };
}
