'use client';

// Consulta de cartas e preços: aberta para todo mundo, sem conta.
// Para cadastrar cartas para troca, pedir trocas e ver a galera, precisa entrar.
import { useState } from 'react';
import Link from 'next/link';
import { formatUsd, type Card } from '@/lib/tcgdex';

export default function Consulta() {
  const [q, setQ] = useState('');
  const [busca, setBusca] = useState('');
  const [cards, setCards] = useState<Card[] | null>(null);
  const [estado, setEstado] = useState<'parado' | 'buscando' | 'erro'>('parado');

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    const termo = q.trim();
    if (termo.length < 2) return;
    setEstado('buscando');
    setBusca(termo);
    try {
      const res = await fetch(`/api/cartas?q=${encodeURIComponent(termo)}`);
      const data = await res.json();
      if (!res.ok || !Array.isArray(data)) throw new Error('falhou');
      setCards(data);
      setEstado('parado');
    } catch {
      setEstado('erro');
    }
  }

  return (
    <>
      <h1>Consultar cartas</h1>
      <p className="muted">Preço de mercado do TCGplayer (US$) e do Cardmarket (€). Não precisa de conta.</p>
      <form className="row" onSubmit={buscar}>
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} placeholder="Nome da carta, ex: Charizard ex 199" aria-label="Nome da carta" />
        <button className="btn primary" type="submit" disabled={estado === 'buscando'}>
          {estado === 'buscando' ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      {estado === 'erro' && <p className="error">A base de cartas não respondeu agora. Tente de novo em instantes.</p>}
      {cards && estado !== 'erro' && (
        <>
          <h2>{cards.length ? `${cards.length} carta(s) para “${busca}”` : `Não achei “${busca}”. Tente o nome em inglês e o número, ex: pikachu 25`}</h2>
          <div className="grid">
            {cards.map((c) => (
              <div key={c.id} className="card">
                {c.image && <img src={c.image} alt={c.name} loading="lazy" />}
                <div className="name">{c.name}</div>
                <div className="meta">
                  {c.setName} · #{c.number}{c.setTotal ? `/${c.setTotal}` : ''}
                </div>
                {c.rarity && <div className="meta">{c.rarity}</div>}
                <div className="price">{formatUsd(c.priceUsd)}</div>
                {c.priceEur != null && <div className="meta">Cardmarket: € {c.priceEur.toFixed(2).replace('.', ',')}</div>}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="panel" style={{ marginTop: 24 }}>
        <strong>Quer guardar suas cartas e trocar com a galera?</strong>
        <p className="muted" style={{ margin: '6px 0 12px' }}>Com uma conta você cadastra cartas para troca, vê quem tem a carta que você procura e pede trocas.</p>
        <Link href="/entrar" className="btn primary">Entrar ou criar conta</Link>
      </div>
    </>
  );
}
