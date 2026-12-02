import { describe, expect, it } from 'vitest';
import * as T from '../src/core/trades';

const m = (id: string, name: string, whatsapp: string | null = null): T.Member => ({ id, username: id, display_name: name, whatsapp });
const card = (id: number, owner: string, cardId: string, price: number | null = 10): T.TradeCard => ({
  id, owner_id: owner, card_id: cardId, name: 'Carta ' + id, number: '1', set_name: '151', image: null, price_usd: price, condition: 'NM', quantity: 1,
});
const req = (id: number, from: string, to: string, status: T.Status, created: string, extra: Partial<T.TradeRequest> = {}): T.TradeRequest => ({
  id, from_user: from, to_user: to, wanted_card_id: 1, offered_card_id: null, message: null, status, created_at: created,
  from: m(from, from.toUpperCase(), from === 'ana' ? '5511999990000' : null), to: m(to, to.toUpperCase(), to === 'ana' ? '5511999990000' : null),
  wanted: card(1, to, 'sv03.5-199', 300), offered: null, ...extra,
});

describe('trocas', () => {
  it('conta cartas e ordena a galera sem mim', () => {
    const counts = T.countByOwner([{ owner_id: 'a', quantity: 2 }, { owner_id: 'b', quantity: 1 }, { owner_id: 'a', quantity: 1 }]);
    expect(counts).toEqual({ a: 3, b: 1 });
    const list = T.sortMembers([m('b', 'Bia'), m('eu', 'Eu'), m('c', 'Caio'), m('a', 'Ana')], counts, 'eu');
    expect(list.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('separa recebidos e enviados, pendentes primeiro', () => {
    const list = [req(1, 'ana', 'eu', 'recusada', '2026-11-03'), req(2, 'bia', 'eu', 'pendente', '2026-11-01'), req(3, 'eu', 'ana', 'pendente', '2026-11-02')];
    const s = T.splitRequests(list, 'eu');
    expect(s.received.map((r) => r.id)).toEqual([2, 1]);
    expect(s.sent.map((r) => r.id)).toEqual([3]);
    expect(s.waiting).toBe(1);
  });

  it('quem recebe aceita ou recusa; quem pediu cancela', () => {
    expect(T.actionsFor(req(1, 'ana', 'eu', 'pendente', ''), 'eu')).toEqual(['aceita', 'recusada']);
    expect(T.actionsFor(req(1, 'eu', 'ana', 'pendente', ''), 'eu')).toEqual(['cancelada']);
    expect(T.actionsFor(req(1, 'eu', 'ana', 'aceita', ''), 'eu')).toEqual([]);
  });

  it('WhatsApp: limpa número e só dá link depois de aceita', () => {
    expect(T.cleanWhatsapp('(11) 99999-0000')).toBe('5511999990000');
    expect(T.cleanWhatsapp('+1 508 555 1234')).toBe('15085551234');
    expect(T.cleanWhatsapp('123')).toBeNull();
    expect(T.whatsappLink(req(1, 'eu', 'ana', 'pendente', ''), 'eu')).toBeNull();
    const link = T.whatsappLink(req(1, 'eu', 'ana', 'aceita', ''), 'eu')!;
    expect(link.startsWith('https://wa.me/5511999990000?text=')).toBe(true);
    expect(T.whatsappLink(req(1, 'bia', 'eu', 'aceita', ''), 'eu')).toBeNull(); // Bia não tem WhatsApp
  });

  it('balanço da troca', () => {
    expect(T.balance({ wanted: card(1, 'a', 'x', 300), offered: card(2, 'b', 'y', 250) })).toBe(-50);
    expect(T.balance({ wanted: card(1, 'a', 'x', null), offered: null })).toBeNull();
  });

  it('acha na galera as cartas da minha lista de desejos, a mais barata de cada', () => {
    const cards = [card(1, 'a', 'sv03.5-199', 300), card(2, 'b', 'sv03.5-199', 280), card(3, 'eu', 'base1-4', 1), card(4, 'a', 'base1-4', 500), card(5, 'a', 'z', 1)];
    expect(T.wishMatches(['base1-4', 'sv03.5-199', 'nada'], cards, 'eu').map((c) => c.id)).toEqual([4, 2]);
  });

  it('repetidas que ainda não estão no site e busca segura', () => {
    const dups = [{ card: { id: 'x' }, extra: 1 }, { card: { id: 'y' }, extra: 2 }];
    expect(T.notListed(dups, [card(1, 'eu', 'x')]).map((d) => d.card.id)).toEqual(['y']);
    expect(T.searchTerm(' char%_izard ')).toBe('char izard');
    expect(T.searchTerm('a')).toBeNull();
  });

  it('explica o que o banco recusou', () => {
    expect(T.requestError({ code: '23505' })).toMatch(/já pediu essa carta/);
    expect(T.requestError({ code: '23514' })).toMatch(/500 letras/);
    expect(T.requestError({ code: 'P0001', message: 'Você não pode pedir a sua própria carta.' })).toBe('Você não pode pedir a sua própria carta.');
    expect(T.requestError({ code: 'XX000' })).toMatch(/Confira a internet/);
  });
});
