'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { formatUsd } from '@/lib/tcgdex';
import type { TradeCard } from '@/lib/types';

export default function PedirTroca({ wanted, toUser }: { wanted: TradeCard; toUser: string }) {
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<TradeCard[] | null>(null);
  const [offered, setOffered] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [errorText, setErrorText] = useState('');

  async function openDialog() {
    setOpen(true);
    if (mine) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data } = await supabase
      .from('trade_cards')
      .select('*')
      .eq('owner_id', user!.id)
      .order('price_usd', { ascending: false, nullsFirst: false });
    setMine((data as TradeCard[]) ?? []);
  }

  async function send() {
    setState('sending');
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error } = await supabase.from('trade_requests').insert({
      from_user: user!.id,
      to_user: toUser,
      wanted_card_id: wanted.id,
      offered_card_id: offered,
      message: message.trim() || null,
    });
    if (error) {
      setErrorText(
        error.code === '23505' ? 'Você já pediu essa carta. Espere a resposta da pessoa.'
        : error.code === '23514' ? 'A mensagem está grande demais. Use até 500 letras.'
        : error.code === 'P0001' && error.message ? error.message
        : 'Não deu pra enviar. Confira a internet e tente de novo.'
      );
    }
    setState(error ? 'error' : 'sent');
  }

  if (state === 'sent') return <span className="badge pendente">Pedido enviado</span>;

  return (
    <>
      <button className="btn small primary" onClick={openDialog}>
        Pedir troca
      </button>
      {open && (
        <div className="dialog-backdrop" onClick={() => setOpen(false)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>Trocar por {wanted.name}</h2>
            <p className="muted">
              Vale aprox. {formatUsd(wanted.price_usd)}. Escolha uma carta sua para oferecer (opcional).
            </p>

            {mine === null ? (
              <p className="muted">Carregando suas cartas…</p>
            ) : mine.length === 0 ? (
              <p className="muted">Você ainda não tem cartas de troca cadastradas — dá pra mandar só a mensagem.</p>
            ) : (
              <div className="pick">
                {mine.map((c) => (
                  <button
                    key={c.id}
                    className={offered === c.id ? 'on' : ''}
                    onClick={() => setOffered(offered === c.id ? null : c.id)}
                    title={`${c.name} · ${formatUsd(c.price_usd)}`}
                  >
                    {c.image ? <img src={c.image} alt={c.name} /> : c.name}
                    <div className="meta">{formatUsd(c.price_usd)}</div>
                  </button>
                ))}
              </div>
            )}

            <label>Mensagem</label>
            <textarea rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Ex: topa essa + uma comum?" />
            {state === 'error' && <p className="error">{errorText}</p>}
            <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setOpen(false)}>
                Cancelar
              </button>
              <button className="btn primary" disabled={state === 'sending'} onClick={send}>
                {state === 'sending' ? 'Enviando…' : 'Enviar pedido'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
