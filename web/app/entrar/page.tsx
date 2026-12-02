'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

export default function Entrar() {
  const supabase = createClient();
  const [mode, setMode] = useState<'login' | 'cadastro'>('login');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email'));
    const password = String(f.get('password'));

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError('E-mail ou senha errados.');
      // Recarrega a página inteira: com router.push o Next usaria a versão da página inicial
      // guardada antes do login (que manda para /entrar) e a pessoa ficaria presa aqui.
      else return window.location.assign('/');
    } else {
      const username = String(f.get('username')).toLowerCase().trim();
      if (!/^[a-z0-9_]{3,20}$/.test(username)) {
        setError('Usuário: 3 a 20 letras minúsculas, números ou _.');
        setBusy(false);
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            username,
            display_name: String(f.get('display_name')).trim() || username,
            whatsapp: String(f.get('whatsapp')).replace(/\D/g, ''),
          },
        },
      });
      if (error)
        setError(
          error.message.includes('Database error') ? 'Esse usuário já existe, escolha outro.' : error.message
        );
      else if (!data.session) setError('Conta criada! Confirme pelo link que chegou no seu e-mail e depois entre.');
      else return window.location.assign('/minhas-cartas');
    }
    setBusy(false);
  }

  return (
    <div style={{ maxWidth: 420, margin: '0 auto' }}>
      <h1>{mode === 'login' ? 'Entrar' : 'Criar conta'}</h1>
      <form className="panel" onSubmit={onSubmit}>
        {mode === 'cadastro' && (
          <>
            <label>Usuário (aparece no link do seu perfil)</label>
            <input name="username" placeholder="wender" required />
            <label>Nome</label>
            <input name="display_name" placeholder="Wender" />
            <label>WhatsApp com DDI (opcional)</label>
            <input name="whatsapp" placeholder="1 978 555 1234" inputMode="tel" />
          </>
        )}
        <label>E-mail</label>
        <input name="email" type="email" required />
        <label>Senha</label>
        <input name="password" type="password" minLength={6} required />
        {error && <p className="error">{error}</p>}
        <p>
          <button className="btn primary" disabled={busy} type="submit" style={{ width: '100%' }}>
            {busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta'}
          </button>
        </p>
        <button
          type="button"
          className="btn small"
          onClick={() => {
            setMode(mode === 'login' ? 'cadastro' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? 'Não tenho conta' : 'Já tenho conta'}
        </button>
        <p className="muted" style={{ marginTop: 16 }}>
          Só quer ver preços? <Link href="/cartas">Consultar cartas sem conta</Link>
        </p>
      </form>
    </div>
  );
}
