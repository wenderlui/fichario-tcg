'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { formatUsd } from '@/lib/tcgdex';
import type { Profile, TradeCard, TradeRequest } from '@/lib/types';

type Full = TradeRequest & {
  from: Pick<Profile, 'id' | 'username' | 'display_name' | 'whatsapp'>;
  to: Pick<Profile, 'id' | 'username' | 'display_name' | 'whatsapp'>;
  wanted: TradeCard | null;
  offered: TradeCard | null;
};

const SELECT = `*,
  from:profiles!trade_requests_from_user_fkey(id, username, display_name),
  to:profiles!trade_requests_to_user_fkey(id, username, display_name),
  wanted:trade_cards!trade_requests_wanted_card_id_fkey(*),
  offered:trade_cards!trade_requests_offered_card_id_fkey(*)`;

export default function Trocas() {
  const supabase = createClient();
  const [me, setMe] = useState<string | null>(null);
  const [list, setList] = useState<Full[] | null>(null);

  async function load() {
    // O WhatsApp só vem para quem tem troca aceita (função contatos_das_trocas no banco).
    const [{ data }, { data: contatos }] = await Promise.all([
      supabase.from('trade_requests').select(SELECT).order('created_at', { ascending: false }),
      supabase.rpc('contatos_das_trocas'),
    ]);
    const wa = new Map<string, string>(((contatos ?? []) as { user_id: string; whatsapp: string }[]).map((c) => [c.user_id, c.whatsapp]));
    const comNumero = (p: any) => (p ? { ...p, whatsapp: wa.get(p.id) ?? null } : p);
    setList(((data as any[]) ?? []).map((r) => ({ ...r, from: comNumero(r.from), to: comNumero(r.to) })));
  }

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null));
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function setStatus(id: number, status: TradeRequest['status']) {
    await supabase.from('trade_requests').update({ status }).eq('id', id);
    load();
  }

  if (!list || !me) return <p className="muted">Carregando…</p>;

  const received = list.filter((r) => r.to_user === me);
  const sent = list.filter((r) => r.from_user === me);

  const Thumb = ({ c }: { c: TradeCard | null }) =>
    c?.image ? <img src={c.image} alt={c.name} title={`${c.name} · ${formatUsd(c.price_usd)}`} /> : <div className="muted">—</div>;

  const Item = ({ r, incoming }: { r: Full; incoming: boolean }) => {
    const other = incoming ? r.from : r.to;
    return (
      <div className="request">
        <Thumb c={r.offered} />
        <div>
          <div>
            {incoming ? (
              <>
                <Link href={`/perfil/${r.from.username}`}>{r.from.display_name}</Link> quer sua{' '}
                <strong>{r.wanted?.name ?? 'carta removida'}</strong>
                {r.offered ? (
                  <> e oferece <strong>{r.offered.name}</strong></>
                ) : null}
              </>
            ) : (
              <>
                Você pediu <strong>{r.wanted?.name ?? 'carta removida'}</strong> de{' '}
                <Link href={`/perfil/${r.to.username}`}>{r.to.display_name}</Link>
                {r.offered ? (
                  <> oferecendo <strong>{r.offered.name}</strong></>
                ) : null}
              </>
            )}
          </div>
          <div className="meta muted">
            {formatUsd(r.offered?.price_usd ?? null)} ⇄ {formatUsd(r.wanted?.price_usd ?? null)}
          </div>
          {r.message && <div className="muted">“{r.message}”</div>}
          <div className="row" style={{ marginTop: 6, flexWrap: 'wrap' }}>
            <span className={`badge ${r.status}`}>{r.status}</span>
            {r.status === 'pendente' && incoming && (
              <>
                <button className="btn small primary" onClick={() => setStatus(r.id, 'aceita')}>
                  Aceitar
                </button>
                <button className="btn small" onClick={() => setStatus(r.id, 'recusada')}>
                  Recusar
                </button>
              </>
            )}
            {r.status === 'pendente' && !incoming && (
              <button className="btn small" onClick={() => setStatus(r.id, 'cancelada')}>
                Cancelar
              </button>
            )}
            {r.status === 'aceita' && other.whatsapp && (
              <a className="btn small" href={`https://wa.me/${other.whatsapp}`} target="_blank" rel="noreferrer">
                Combinar no WhatsApp
              </a>
            )}
          </div>
        </div>
        <Thumb c={r.wanted} />
      </div>
    );
  };

  return (
    <>
      <h1>Trocas</h1>
      <h2>Recebidas ({received.filter((r) => r.status === 'pendente').length} pendentes)</h2>
      <div className="panel">
        {received.length ? received.map((r) => <Item key={r.id} r={r} incoming />) : <p className="muted">Nenhum pedido ainda.</p>}
      </div>
      <h2>Enviadas</h2>
      <div className="panel">
        {sent.length ? sent.map((r) => <Item key={r.id} r={r} incoming={false} />) : <p className="muted">Você ainda não pediu nenhuma troca.</p>}
      </div>
    </>
  );
}
