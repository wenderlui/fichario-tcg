import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { formatUsd } from '@/lib/tcgdex';
import type { Profile, TradeCard } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const supabase = await createClient();

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, username, display_name, whatsapp')
    .order('display_name');

  const { data: counts } = await supabase.from('trade_cards').select('owner_id, quantity');
  const total = new Map<string, number>();
  (counts ?? []).forEach((c) => total.set(c.owner_id, (total.get(c.owner_id) ?? 0) + c.quantity));

  let results: (TradeCard & { profiles: Pick<Profile, 'username' | 'display_name'> })[] = [];
  if (q.trim().length >= 2) {
    const { data } = await supabase
      .from('trade_cards')
      .select('*, profiles(username, display_name)')
      .ilike('name', `%${q.trim()}%`)
      .order('price_usd', { ascending: false, nullsFirst: false })
      .limit(48);
    results = (data as any) ?? [];
  }

  return (
    <>
      <h1>Quem tem pra trocar?</h1>
      <form className="row" action="/">
        <input name="q" defaultValue={q} placeholder="Nome da carta, ex: Charizard" />
        <button className="btn primary" type="submit">Buscar</button>
      </form>

      {q.trim().length >= 2 && (
        <>
          <h2>
            {results.length ? `${results.length} resultado(s) para “${q}”` : `Ninguém tem “${q}” pra troca ainda`}
          </h2>
          <div className="grid">
            {results.map((c) => (
              <Link key={c.id} href={`/perfil/${c.profiles.username}`} className="card" style={{ textDecoration: 'none' }}>
                {c.image && <img src={c.image} alt={c.name} loading="lazy" />}
                <div className="name">{c.name}</div>
                <div className="meta">
                  {c.set_name} · #{c.number}
                </div>
                <div className="price">{formatUsd(c.price_usd)}</div>
                <div className="meta">com {c.profiles.display_name}</div>
              </Link>
            ))}
          </div>
        </>
      )}

      <h2>A galera</h2>
      <div className="members">
        {(profiles ?? []).map((p) => (
          <Link key={p.id} href={`/perfil/${p.username}`} className="panel member">
            <div>
              <strong>{p.display_name}</strong>
              <div className="muted">@{p.username}</div>
            </div>
            <span className="badge">{total.get(p.id) ?? 0} cartas</span>
          </Link>
        ))}
      </div>
    </>
  );
}
