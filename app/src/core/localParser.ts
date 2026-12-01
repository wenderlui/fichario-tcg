// Entende pedidos simples de personalização sem IA. Usado quando o usuário não tem chave do
// Claude ou a chamada falha, para a personalização nunca parar de funcionar.
import { AppData, Card, EnergyType, HomeBlock, TYPE_NAME } from './models';
import { RawAction } from './personalization';
import { cardById, setById } from './collection';
import { valueOf } from './pricing';
import { fold } from './text';

/** Apelidos que o pessoal usa para coleções conhecidas (ids da TCGdex). */
export const SET_ALIASES: [RegExp, string][] = [
  [/\b151\b/, 'sv03.5'], [/colecao basica|base set|\bbasica\b/, 'base1'], [/prismat/, 'sv08.5'],
  [/surging|fagulhas/, 'sv08'], [/evolving skies|ceus em evolucao/, 'swsh7'], [/obsidian|obsidiana/, 'sv03'],
  [/paldean fates|destinos de paldea/, 'sv04.5'], [/paldea evolved|evolucoes em paldea/, 'sv02'],
];
export const setFromAlias = (t: string) => SET_ALIASES.find(([re]) => re.test(t))?.[1] ?? null;

const TYPE_WORDS: [EnergyType, RegExp][] = [
  ['water', /\b(agua|azul)\b/], ['fire', /\b(fogo|vermelh[oa])\b/], ['grass', /\b(planta|grama|verde)\b/],
  ['lightning', /\b(eletric[oa]|amarel[oa]|raio)\b/], ['psychic', /\b(psiquic[oa]|rox[oa]|lilas)\b/],
  ['dark', /\b(sombri[oa]|escur[oa]|noturn[oa]|pret[oa])\b/], ['fighting', /\b(lutador|marrom|luta)\b/],
  ['metal', /\b(metal|prata|metalic[oa])\b/], ['dragon', /\bdragao\b/], ['fairy', /\b(fada|rosa)\b/],
  ['colorless', /\b(incolor|cinza|neutr[oa])\b/],
];
const BLOCK_WORDS: [HomeBlock, RegExp][] = [
  ['value', /\bvalor\b/], ['alerts', /\balertas?\b/], ['collections', /\bcolec(ao|oes)\b/], ['wish', /\b(desejos?|wishlist)\b/],
  ['recent', /\b(recentes?|ultimas)\b/], ['goal', /\bmetas?\b/], ['favorite', /\b(destaque|favorit[ao])\b/],
];

const baseName = (n: string) => n.replace(/ (ex|EX|GX|V|VMAX|VSTAR)$/, '');

export type ParseResult = { reply: string; actions: RawAction[] };

export function localParse(text: string, d: AppData, cards: Card[]): ParseResult {
  const t = fold(text);
  const has = (re: RegExp) => re.test(t);
  if (has(/\b(padrao|resetar|reset|original)\b/)) return { reply: 'Vou voltar a tela de início, a cor e o fichário ao padrão.', actions: [{ op: 'reset' }] };
  const typeFound = TYPE_WORDS.find(([, re]) => re.test(t))?.[0] ?? null;

  if (has(/\balbum\b/)) {
    const f: Record<string, any> = {};
    const names = [...new Set(cards.map((c) => baseName(c.name)))].filter(Boolean).sort((a, b) => b.length - a.length);
    const nameHit = names.find((n) => t.includes(fold(n)));
    if (nameHit) f.name = nameHit; else if (typeFound) f.type = typeFound;
    const rar: string[] = [];
    if (has(/\bholo/)) rar.push('H');
    if (has(/ilustra/)) rar.push('IR', 'SIR'); else if (has(/\bsir\b|especial/)) rar.push('SIR');
    if (has(/dourad|\bgold\b|hiper/)) rar.push('HR');
    if (has(/\bpromo/)) rar.push('P');
    if (rar.length) f.rarity = rar;
    const rate = d.settings.usdToBRL;
    const mMin = t.match(/(acima de|mais de|maior que|a partir de|valendo mais de)\s*(us\$|\$|r\$)?\s*(\d+)\s*(reais)?/);
    const minBRL = !!mMin && (mMin[2] === 'r$' || !!mMin[4]);
    if (mMin) f.minPrice = minBRL ? Math.round(+mMin[3] / rate) : +mMin[3];
    const mMax = t.match(/(abaixo de|menos de|ate)\s*(us\$|\$|r\$)?\s*(\d+)\s*(reais)?/);
    if (mMax) f.maxPrice = mMax[2] === 'r$' || mMax[4] ? Math.round(+mMax[3] / rate) : +mMax[3];
    const s = setFromAlias(t); if (s) f.set = s;
    if (has(/japon/)) f.lang = 'JP';
    if (has(/\bfalta/)) f.owned = 'miss'; else if (!nameHit && has(/\b(tenho|minhas|meus)\b/)) f.owned = 'have';
    if (Object.keys(f).length) {
      const RN: Record<string, string> = { H: 'Holos', IR: 'Ilustrações', SIR: 'Ilustrações especiais', HR: 'Douradas', P: 'Promos' };
      let name = nameHit ? `Meus ${nameHit}s`
        : f.type ? `Tipo ${TYPE_NAME[f.type as EnergyType]}`
        : f.minPrice != null ? (minBRL ? `Acima de R$ ${mMin![3]}` : `Acima de US$ ${f.minPrice}`)
        : f.rarity ? RN[f.rarity[0]] ?? 'Meu álbum'
        : f.lang === 'JP' ? 'Japonesas' : f.owned === 'miss' ? 'O que falta' : 'Meu álbum';
      if (f.owned === 'miss' && f.set && !nameHit) name = `Falta em ${setById(d, f.set)?.name ?? f.set}`;
      return { reply: `Vou criar o álbum “${name}”. Ele se atualiza sozinho quando você adiciona cartas.`, actions: [{ op: 'create_smart_album', name, filter: f }] };
    }
  }

  const acts: RawAction[] = [];
  if (typeFound && has(/\b(tema|cor|cores|visual|deix|mud|troc|estilo|app)/)) acts.push({ op: 'set_theme', type: typeFound });
  if (has(/4\s*(x|×|por)\s*4|quatro (por|cartas)/)) acts.push({ op: 'set_grid', cols: 4 });
  else if (has(/3\s*(x|×|por)\s*3|tres (por|cartas)/)) acts.push({ op: 'set_grid', cols: 3 });
  if (has(/\b(reais|real|brasil)\b|r\$/)) acts.push({ op: 'set_br', on: !has(/\b(sem|tir\w*|escond\w*|deslig\w*|remov\w*)\b/) });
  if (has(/\b(meta|completar)\b/)) {
    const s = setFromAlias(t);
    const dl = t.match(/\bate\s+(o fim d[eo] |o final d[eo] )?([a-z0-9]+( de [0-9]{4})?)/)?.[2] ?? '';
    if (s) acts.push({ op: 'set_goal', set: s, deadline: dl });
  }
  if (has(/\b(destaque|favorit)/)) {
    let pick: Card | null = null;
    if (has(/valios|mais cara|\bcara\b/)) {
      let best = -1;
      for (const [id, o] of Object.entries(d.owned)) {
        const c = cardById(d, id); const v = c ? valueOf(c, o)?.unitUSD ?? 0 : -1;
        if (c && v > best) { best = v; pick = c; }
      }
    }
    if (!pick) {
      const cands = cards.filter((c) => t.includes(fold(baseName(c.name))));
      const rw = (c: Card) => new RegExp(`\\b${fold(c.rarity)}\\b`).test(t);
      pick = cands.find((c) => rw(c) && d.owned[c.id]) ?? cands.find(rw) ?? cands.find((c) => d.owned[c.id]) ?? cands[0] ?? null;
    }
    if (pick) acts.push({ op: 'set_favorite', card: pick.id });
  }

  let home = [...d.layout.home], touched = false;
  const hide = has(/\b(escond\w*|tir\w*|remov\w*|ocult\w*|sem|nao quero)\b/);
  const top = has(/\b(comec\w*|primeiro|topo|em cima|antes|inicio com)\b/);
  const show = has(/\b(mostr\w*|adicion\w*|coloc\w*|inclu\w*|bot\w*|quero ver|volt\w*)\b/);
  for (const [b, re] of BLOCK_WORDS) {
    if (!re.test(t)) continue;
    if (b === 'goal' && acts.some((a) => a.op === 'set_goal')) continue;
    if (b === 'favorite' && acts.some((a) => a.op === 'set_favorite')) continue;
    if (b === 'collections' && has(/valor d[ao]s? colec/) && !has(/\b(minhas|as) colec/)) continue;
    if (top) { home = [b, ...home.filter((x) => x !== b)]; touched = true; }
    else if (hide && !show) { if (home.includes(b)) { home = home.filter((x) => x !== b); touched = true; } }
    else if (!home.includes(b)) { home.push(b); touched = true; }
  }
  if (touched) acts.push({ op: 'set_home', blocks: home });

  if (!acts.length) return { reply: 'Isso ainda não dá para fazer no app. Anotei como sugestão para as próximas versões.', actions: [{ op: 'feature_request', text: text.trim().slice(0, 200) }] };
  return { reply: 'Preparei estas mudanças. Confira e toque em Aplicar.', actions: acts };
}
