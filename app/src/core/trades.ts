// Regras das trocas entre amigos (mesmas tabelas do site e do bot: profiles, trade_cards, trade_requests).
// Aqui só tem lógica pura, sem banco, para dar para testar.

export type Member = { id: string; username: string; display_name: string; whatsapp: string | null };
export type TradeCard = {
  id: number; owner_id: string; card_id: string; name: string; number: string | null; set_name: string | null;
  rarity?: string | null; image: string | null; price_usd: number | null; condition: string; quantity: number;
};
export type Status = 'pendente' | 'aceita' | 'recusada' | 'cancelada';
export type TradeRequest = {
  id: number; from_user: string; to_user: string; wanted_card_id: number; offered_card_id: number | null;
  message: string | null; status: Status; created_at: string;
  from: Member | null; to: Member | null; wanted: TradeCard | null; offered: TradeCard | null;
};

export const STATUS_NAME: Record<Status, string> = { pendente: 'Pendente', aceita: 'Aceita', recusada: 'Recusada', cancelada: 'Cancelada' };

/** Total de cartas (somando quantidades) de cada pessoa. */
export function countByOwner(rows: { owner_id: string; quantity: number }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.owner_id] = (out[r.owner_id] ?? 0) + (r.quantity || 1);
  return out;
}

/** Galera em ordem: quem tem mais cartas para troca primeiro, depois pelo nome. Eu fico de fora. */
export function sortMembers(members: Member[], counts: Record<string, number>, me?: string | null): Member[] {
  return members.filter((m) => m.id !== me).sort((a, b) =>
    (counts[b.id] ?? 0) - (counts[a.id] ?? 0) || a.display_name.localeCompare(b.display_name, 'pt-BR'));
}

/** Pedidos que recebi e que enviei; os pendentes primeiro, depois os mais novos. */
export function splitRequests(list: TradeRequest[], me: string) {
  const order = (a: TradeRequest, b: TradeRequest) =>
    Number(b.status === 'pendente') - Number(a.status === 'pendente') || b.created_at.localeCompare(a.created_at);
  const received = list.filter((r) => r.to_user === me).sort(order);
  const sent = list.filter((r) => r.from_user === me).sort(order);
  return { received, sent, waiting: received.filter((r) => r.status === 'pendente').length };
}

/** O que cada lado pode fazer com um pedido. */
export function actionsFor(r: TradeRequest, me: string): Status[] {
  if (r.status !== 'pendente') return [];
  if (r.to_user === me) return ['aceita', 'recusada'];
  if (r.from_user === me) return ['cancelada'];
  return [];
}

/** Número de WhatsApp só com dígitos e DDI. Sem “+”, DDD + número vira Brasil (55). */
export function cleanWhatsapp(raw: string): string | null {
  const d = raw.replace(/\D/g, '');
  if (!d) return null;
  if (!raw.trim().startsWith('+') && (d.length === 10 || d.length === 11)) return '55' + d;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** Link para combinar a troca no WhatsApp depois de aceita. */
export function whatsappLink(r: TradeRequest, me: string): string | null {
  if (r.status !== 'aceita') return null;
  const other = r.from_user === me ? r.to : r.from;
  if (!other?.whatsapp) return null;
  const text = `Oi ${other.display_name}! Sobre a troca da ${r.wanted?.name ?? 'carta'}${r.offered ? ` pela ${r.offered.name}` : ''} no Fichário TCG.`;
  return `https://wa.me/${other.whatsapp}?text=${encodeURIComponent(text)}`;
}

/** Diferença de valor da troca, do ponto de vista de quem recebe a carta pedida (positivo = ganha). */
export function balance(r: Pick<TradeRequest, 'wanted' | 'offered'>): number | null {
  const w = r.wanted?.price_usd, o = r.offered?.price_usd;
  if (w == null) return null;
  return Number(o ?? 0) - Number(w);
}

/** Cartas da galera que estão na minha lista de desejos (mesmo id da TCGdex). Uma por carta: a mais barata. */
export function wishMatches(wishIds: string[], cards: TradeCard[], me?: string | null): TradeCard[] {
  const want = new Set(wishIds);
  const best = new Map<string, TradeCard>();
  for (const c of cards) {
    if (c.owner_id === me || !want.has(c.card_id)) continue;
    const cur = best.get(c.card_id);
    if (!cur || (c.price_usd ?? Infinity) < (cur.price_usd ?? Infinity)) best.set(c.card_id, c);
  }
  return wishIds.map((id) => best.get(id)).filter((c): c is TradeCard => !!c);
}

/** Repetidas minhas que ainda não estão no site (para sugerir pôr para troca). */
export function notListed<T extends { card: { id: string } }>(dups: T[], mine: TradeCard[]): T[] {
  const listed = new Set(mine.map((t) => t.card_id));
  return dups.filter((d) => !listed.has(d.card.id));
}

/** Texto curto de busca: o banco usa ilike, então tiramos os curingas que a pessoa digitou. */
export function searchTerm(q: string): string | null {
  const t = q.replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length >= 2 ? t : null;
}

/** Mensagem clara para o que o banco recusou (as travas ficam no supabase/schema.sql). */
export function requestError(error: { code?: string; message?: string }): string {
  if (error.code === '23505') return 'Você já pediu essa carta. Espere a resposta da pessoa.';
  if (error.code === '23514') return 'A mensagem está grande demais. Use até 500 letras.';
  if (error.code === 'P0001' && error.message) return error.message; // texto em português vindo do banco
  if (error.code === '42501') return 'Esse pedido não pode ser mudado por você.';
  return 'Não deu para enviar o pedido. Confira a internet e tente de novo.';
}
