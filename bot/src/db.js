// Acesso ao Supabase (mesmo banco do site)
const { createClient } = require('@supabase/supabase-js');

const supabase =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      })
    : null;

const REQUEST_SELECT = `id, status, notified_status, message,
  from:profiles!trade_requests_from_user_fkey(username, display_name),
  to:profiles!trade_requests_to_user_fkey(username, display_name),
  wanted:trade_cards!trade_requests_wanted_card_id_fkey(name, price_usd),
  offered:trade_cards!trade_requests_offered_card_id_fkey(name, price_usd)`;

async function profileCards(username) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, username, display_name')
    .eq('username', username.toLowerCase().replace(/^@/, ''))
    .maybeSingle();
  if (!profile) return null;
  const { data: cards } = await supabase
    .from('trade_cards')
    .select('name, number, set_name, condition, quantity, price_usd')
    .eq('owner_id', profile.id)
    .order('price_usd', { ascending: false, nullsFirst: false });
  return { profile, cards: cards || [] };
}

async function whoHas(name) {
  const { data } = await supabase
    .from('trade_cards')
    .select('name, number, set_name, condition, price_usd, profiles(username, display_name)')
    .ilike('name', `%${name}%`)
    .order('price_usd', { ascending: false, nullsFirst: false })
    .limit(15);
  return data || [];
}

async function listMembers() {
  const { data } = await supabase.from('profiles').select('username, display_name').order('display_name');
  return data || [];
}

/** Pedidos com status ainda não avisado no grupo */
async function pendingNotifications() {
  const since = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  const { data } = await supabase
    .from('trade_requests')
    .select(REQUEST_SELECT)
    .gte('updated_at', since)
    .in('status', ['pendente', 'aceita'])
    .order('created_at');
  return (data || []).filter((r) => r.notified_status !== r.status);
}

async function markNotified(id, status) {
  await supabase.from('trade_requests').update({ notified_status: status }).eq('id', id);
}

module.exports = { supabase, profileCards, whoHas, listMembers, pendingNotifications, markNotified };
