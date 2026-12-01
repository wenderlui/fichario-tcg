import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addCard, toggleWish } from '../src/core/collection';
import { AppData, Card, CardSet, emptyData } from '../src/core/models';

export const fixture = (name: string) => JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8'));

export const set151: CardSet = { id: 'sv03.5', name: '151', code: 'MEW', official: 165, total: 207, year: 2023 };
export const setBase: CardSet = { id: 'base1', name: 'Base Set', code: 'BS', official: 102, total: 102, year: 1999 };

export const mk = (id: string, setId: string, number: string, name: string, o: Partial<Card> = {}, usd?: number, variant: 'normal' | 'holo' = 'normal'): Card => ({
  id, setId, number, name, type: 'fire', rarity: 'C', image: null, verified: true,
  prices: usd != null ? { usd: { [variant]: usd } } : null, ...o,
});

export const charizardSIR = mk('sv03.5-199', 'sv03.5', '199', 'Charizard ex', { rarity: 'SIR' }, 281.26, 'holo');
export const bulbasaur = mk('sv03.5-001', 'sv03.5', '001', 'Bulbasaur', { type: 'grass' }, 0.25);
export const bulbasaurIR = mk('sv03.5-166', 'sv03.5', '166', 'Bulbasaur', { type: 'grass', rarity: 'IR' }, 18, 'holo');
export const charizardBase = mk('base1-4', 'base1', '4', 'Charizard', { rarity: 'H' }, 350, 'holo');
export const pikachu = mk('sv03.5-025', 'sv03.5', '025', 'Pikachu', { type: 'lightning' }, 1.1);
export const allCards = [charizardSIR, bulbasaur, bulbasaurIR, charizardBase, pikachu];

export function sample(): AppData {
  let d = emptyData();
  d = addCard(d, bulbasaur, set151);
  d = addCard(d, bulbasaurIR, set151, { quantity: 1, condition: 'NM', variant: 'holo', grade: 'psa10', lang: 'EN' });
  d = addCard(d, pikachu, set151, { quantity: 3 });
  d = addCard(d, charizardBase, setBase, { quantity: 1, condition: 'LP', variant: 'holo' });
  d = toggleWish(d, charizardSIR, set151);
  return d;
}

/** fetch falso: responde em sequência e guarda as URLs pedidas. */
export function fakeFetch(responses: Array<[number, any]>) {
  const calls: string[] = [];
  const fn = async (url: string) => {
    calls.push(url);
    const [status, body] = responses.length ? responses.shift()! : [500, null];
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { fn, calls };
}
