// Do que o Claude leu na foto até a carta no fichário.
import { AppData, Card, CardSet, ENERGY_TYPES, EnergyType, RARITIES, Rarity } from './models';
import { Identification } from './claude';
import { cardById, setById, CustomDraft } from './collection';
import { codigoNota, Grade, outrosNomes } from './grades';
import { fold, sanitizeCode } from './text';

export type ScanOutcome =
  | { kind: 'found'; card: Card; set: CardSet; isNewSet: boolean; confidence: number; grade: Grade }
  | { kind: 'unknown'; draft: CustomDraft & { note: string } }
  | { kind: 'not_card' };

/** Nota lida na etiqueta da foto: "cgc10pristine", "psa10"... ou "none". */
export function gradeFrom(id: Identification): Grade {
  if (!id.grade || !id.grade_company || ['outra', 'nenhuma'].includes(id.grade_company)) return 'none';
  return codigoNota({ empresa: id.grade_company, nota: id.grade, rotulo: id.grade_label }) ?? 'none';
}

const num = (s: string) => s.split('/')[0].replace(/^0+(?=\d)/, '').toLowerCase();

export function draftFrom(id: Identification): CustomDraft & { note: string } {
  const setName = id.set_name.trim();
  let read = id.name || 'carta';
  if (id.number) read += ` nº ${id.number}${id.set_total ? '/' + id.set_total : ''}`;
  if (setName) read += ` · ${setName}`;
  return {
    setName: setName.slice(0, 40) || 'Minhas cartas extras',
    setCode: sanitizeCode(setName.replace(/\s/g, ''), 3).toUpperCase(),
    name: id.name.slice(0, 30),
    number: sanitizeCode(id.number, 12),
    type: (ENERGY_TYPES as readonly string[]).includes(id.type) ? (id.type as EnergyType) : 'colorless',
    rarity: (RARITIES as readonly string[]).includes(id.rarity) ? (id.rarity as Rarity) : 'P',
    grade: gradeFrom(id),
    note: `A IA leu: ${read}. Esta carta não está no catálogo.`,
  };
}

/** Procura primeiro nas cartas que o app já conhece (sem internet), depois na TCGdex. */
export async function resolveScan(
  id: Identification, d: AppData,
  lookup: (name: string, number: string, official: number | null) => Promise<{ card: Card; set: CardSet } | null>,
): Promise<ScanOutcome> {
  if (!id.is_card || !id.name.trim()) return { kind: 'not_card' };
  const grade = gradeFrom(id);
  const official = /^\d+$/.test(id.set_total.trim()) ? Number(id.set_total.trim()) : null;
  const local = Object.values(d.knownCards).find((c) =>
    outrosNomes(id.name).some((n) => fold(c.name) === fold(n)) && num(c.number) === num(id.number) && (official == null || setById(d, c.setId)?.official === official));
  if (local) {
    const set = setById(d, local.setId)!;
    return { kind: 'found', card: cardById(d, local.id)!, set, isNewSet: !d.followedSets.includes(set.id), confidence: id.confidence, grade };
  }
  try {
    const hit = await lookup(id.name, id.number, official);
    if (hit) return { kind: 'found', card: hit.card, set: hit.set, isNewSet: !d.followedSets.includes(hit.set.id), confidence: id.confidence, grade };
  } catch { /* sem internet: oferece a coleção personalizada */ }
  return { kind: 'unknown', draft: draftFrom(id) };
}
