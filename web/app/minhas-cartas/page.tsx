'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { formatUsd, type Card } from '@/lib/tcgdex';
import { CONDITIONS, type TradeCard } from '@/lib/types';

export default function MinhasCartas() {
  const supabase = createClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [mine, setMine] = useState<TradeCard[]>([]);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Card[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [condition, setCondition] = useState('NM');
  const [added, setAdded] = useState<string | null>(null);

  async function loadMine(uid: string) {
    const { data } = await supabase
      .from('trade_cards')
      .select('*')
      .eq('owner_id', uid)
      .order('created_at', { ascending: false });
    setMine((data as TradeCard[]) ?? []);
  }

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUserId(data.user.id);
        loadMine(data.user.id);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setSearching(true);
    const res = await fetch(`/api/cartas?q=${encodeURIComponent(q)}`);
    setResults(res.ok ? await res.json() : []);
    setSearching(false);
  }

  async function add(card: Card) {
    if (!userId) return;
    const { error } = await supabase.from('trade_cards').insert({
      owner_id: userId,
      card_id: card.id,
      name: card.name,
      number: card.number,
      set_name: card.setName,
      rarity: card.rarity,
      image: card.image,
      price_usd: card.priceUsd,
      condition,
    });
    if (!error) {
      setAdded(card.id);
      loadMine(userId);
    }
  }

  async function changeQty(c: TradeCard, delta: number) {
    const quantity = c.quantity + delta;
    if (quantity < 1) {
      if (!confirm(`Tirar ${c.name} da sua lista de troca?`)) return;
      await supabase.from('trade_cards').delete().eq('id', c.id);
    } else {
      await supabase.from('trade_cards').update({ quantity }).eq('id', c.id);
    }
    if (userId) loadMine(userId);
  }

  return (
    <>
      <h1>Minhas cartas de troca</h1>
      <p className="muted">Busque pelo nome em inglês. Dica: coloque o número para achar direto, ex: “charizard ex 199”.</p>

      <form className="row" onSubmit={search}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome da carta" />
        <button className="btn primary" disabled={searching}>
          {searching ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      <label>Estado das cartas que eu adicionar</label>
      <select value={condition} onChange={(e) => setCondition(e.target.value)} style={{ maxWidth: 260 }}>
        {Object.entries(CONDITIONS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>

      {results && (
        <>
          <h2>{results.length ? 'Resultados' : 'Nada encontrado'}</h2>
          <div className="grid">
            {results.map((c) => (
              <div key={c.id} className="card">
                {c.image && <img src={c.image} alt={c.name} loading="lazy" />}
                <div className="name">{c.name}</div>
                <div className="meta">
                  {c.setName} · #{c.number}
                  {c.setTotal ? `/${c.setTotal}` : ''}
                </div>
                {c.rarity && <div className="meta">{c.rarity}</div>}
                <div className="price">{formatUsd(c.priceUsd)}</div>
                <button className="btn small primary" onClick={() => add(c)}>
                  {added === c.id ? 'Adicionada ✓' : 'Adicionar'}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <h2>Na minha lista ({mine.length})</h2>
      {mine.length === 0 ? (
        <p className="muted">Nenhuma carta ainda.</p>
      ) : (
        <div className="grid">
          {mine.map((c) => (
            <div key={c.id} className="card">
              {c.image && <img src={c.image} alt={c.name} loading="lazy" />}
              <div className="name">{c.name}</div>
              <div className="meta">
                {c.set_name} · {c.condition}
              </div>
              <div className="price">{formatUsd(c.price_usd)}</div>
              <div className="row">
                <button className="btn small" onClick={() => changeQty(c, -1)}>
                  −
                </button>
                <span>{c.quantity}x</span>
                <button className="btn small" onClick={() => changeQty(c, 1)}>
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
