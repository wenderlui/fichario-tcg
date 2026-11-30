import { notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { formatUsd } from '@/lib/tcgdex';
import { CONDITIONS, type TradeCard } from '@/lib/types';
import PedirTroca from './PedirTroca';

export const dynamic = 'force-dynamic';

export default async function Perfil({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, username, display_name, whatsapp')
    .eq('username', username.toLowerCase())
    .single();
  if (!profile) notFound();

  const { data: cards } = await supabase
    .from('trade_cards')
    .select('*')
    .eq('owner_id', profile.id)
    .order('price_usd', { ascending: false, nullsFirst: false });

  const isMe = user?.id === profile.id;
  const list = (cards ?? []) as TradeCard[];
  const total = list.reduce((s, c) => s + (c.price_usd ?? 0) * c.quantity, 0);

  return (
    <>
      <h1>{profile.display_name}</h1>
      <p className="muted">
        @{profile.username} · {list.length} carta(s) para troca · total aprox. {formatUsd(total)}
        {profile.whatsapp && !isMe && (
          <>
            {' · '}
            <a href={`https://wa.me/${profile.whatsapp}`} target="_blank" rel="noreferrer">
              chamar no WhatsApp
            </a>
          </>
        )}
      </p>

      {isMe && (
        <p>
          <Link className="btn primary" href="/minhas-cartas">
            Adicionar cartas
          </Link>
        </p>
      )}

      {list.length === 0 ? (
        <p className="muted">Nenhuma carta para troca ainda.</p>
      ) : (
        <div className="grid">
          {list.map((c) => (
            <div key={c.id} className="card">
              {c.image && <img src={c.image} alt={c.name} loading="lazy" />}
              <div className="name">{c.name}</div>
              <div className="meta">
                {c.set_name} · #{c.number}
              </div>
              <div className="meta">
                {CONDITIONS[c.condition] ?? c.condition}
                {c.quantity > 1 && ` · ${c.quantity}x`}
              </div>
              {c.notes && <div className="meta">“{c.notes}”</div>}
              <div className="price">{formatUsd(c.price_usd)}</div>
              {!isMe && user && <PedirTroca wanted={c} toUser={profile.id} />}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
