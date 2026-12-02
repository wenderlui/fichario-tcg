// Acesso às trocas no Supabase. O RLS do schema garante que cada um só mexe no que é seu
// e só vê os pedidos em que participa. O bot do WhatsApp lê as mesmas tabelas e avisa o grupo.
import { cleanWhatsapp, countByOwner, Member, requestError, searchTerm, Status, TradeCard, TradeRequest } from '../core/trades';
import { supabase } from './supabase';

const CARD = 'id, owner_id, card_id, name, number, set_name, rarity, image, price_usd, condition, quantity';
const MEMBER = 'id, username, display_name, whatsapp';
const REQUEST = `id, from_user, to_user, wanted_card_id, offered_card_id, message, status, created_at,
  from:profiles!trade_requests_from_user_fkey(${MEMBER}),
  to:profiles!trade_requests_to_user_fkey(${MEMBER}),
  wanted:trade_cards!trade_requests_wanted_card_id_fkey(${CARD}),
  offered:trade_cards!trade_requests_offered_card_id_fkey(${CARD})`;

const num = (c: any): TradeCard => ({ ...c, price_usd: c.price_usd == null ? null : Number(c.price_usd) });
const fixReq = (r: any): TradeRequest => ({ ...r, wanted: r.wanted ? num(r.wanted) : null, offered: r.offered ? num(r.offered) : null });

export type Galera = { members: Member[]; counts: Record<string, number>; all: TradeCard[] };

/** Todo mundo cadastrado, quantas cartas cada um tem e as cartas (para cruzar com a lista de desejos). */
/**
 * Galera, quantas cartas cada um tem e as cartas da galera que estão na minha lista de desejos.
 * Leve: para contar, só baixa dono e quantidade; cartas completas só as da lista de desejos.
 */
export async function loadGalera(wishlist: string[] = []): Promise<Galera | null> {
  if (!supabase) return null;
  const wish = [...new Set(wishlist)].slice(0, 200);
  const [p, c, w] = await Promise.all([
    supabase.from('profiles').select(MEMBER).order('display_name'),
    supabase.from('trade_cards').select('owner_id, quantity').limit(5000),
    wish.length ? supabase.from('trade_cards').select(CARD).in('card_id', wish).limit(300) : Promise.resolve({ data: [], error: null }),
  ]);
  if (p.error || c.error || w.error) return null;
  return { members: (p.data as Member[]) ?? [], counts: countByOwner((c.data ?? []) as { owner_id: string; quantity: number }[]), all: (w.data ?? []).map(num) };
}

/** "Quem tem": cartas da galera pelo nome. */
export async function whoHas(q: string): Promise<(TradeCard & { owner: Member | null })[]> {
  const t = searchTerm(q);
  if (!supabase || !t) return [];
  const { data } = await supabase.from('trade_cards').select(`${CARD}, owner:profiles(${MEMBER})`).ilike('name', `%${t}%`)
    .order('price_usd', { ascending: false, nullsFirst: false }).limit(48);
  return (data ?? []).map((r: any) => ({ ...num(r), owner: r.owner ?? null }));
}

export async function memberByUsername(username: string): Promise<Member | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('profiles').select(MEMBER).eq('username', username.toLowerCase()).maybeSingle();
  return (data as Member) ?? null;
}

export async function cardsOf(ownerId: string): Promise<TradeCard[]> {
  if (!supabase) return [];
  const { data } = await supabase.from('trade_cards').select(CARD).eq('owner_id', ownerId).order('price_usd', { ascending: false, nullsFirst: false });
  return (data ?? []).map(num);
}

export async function tradeCard(id: number): Promise<(TradeCard & { owner: Member | null }) | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('trade_cards').select(`${CARD}, owner:profiles(${MEMBER})`).eq('id', id).maybeSingle();
  return data ? { ...num(data), owner: (data as any).owner ?? null } : null;
}

export async function myRequests(): Promise<TradeRequest[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('trade_requests').select(REQUEST).order('created_at', { ascending: false }).limit(200);
  return error ? null : (data ?? []).map(fixReq);
}

export async function sendRequest(me: string, wanted: TradeCard, offered: number | null, message: string): Promise<string | null> {
  if (!supabase) return 'Entre na sua conta para pedir trocas.';
  if (wanted.owner_id === me) return 'Essa carta é sua.';
  const { error } = await supabase.from('trade_requests').insert({
    from_user: me, to_user: wanted.owner_id, wanted_card_id: wanted.id, offered_card_id: offered, message: message.trim().slice(0, 500) || null,
  });
  return error ? requestError(error) : null;
}

export async function setStatus(id: number, status: Status): Promise<string | null> {
  if (!supabase) return 'Sem conexão com o banco.';
  const { error } = await supabase.from('trade_requests').update({ status }).eq('id', id);
  if (!error) return null;
  return error.message && error.code === '42501' ? error.message : 'Não consegui mudar o pedido agora. Confira a internet e tente de novo.';
}

/** Quantos pedidos recebidos esperam minha resposta (só conta, não baixa os pedidos). */
export async function pendingCount(me: string): Promise<number | null> {
  if (!supabase) return null;
  const { count, error } = await supabase.from('trade_requests').select('id', { count: 'exact', head: true })
    .eq('to_user', me).eq('status', 'pendente');
  return error ? null : count ?? 0;
}

export async function myWhatsapp(me: string): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('profiles').select('whatsapp').eq('id', me).maybeSingle();
  return (data as any)?.whatsapp ?? null;
}

export async function saveWhatsapp(me: string, raw: string): Promise<string | null> {
  if (!supabase) return 'Sem conexão com o banco.';
  const w = raw.trim() ? cleanWhatsapp(raw) : null;
  if (raw.trim() && !w) return 'Número inválido. Use DDD + número, ex: 11 99999-0000.';
  const { error } = await supabase.from('profiles').update({ whatsapp: w }).eq('id', me);
  return error ? 'Não consegui salvar o número.' : null;
}
