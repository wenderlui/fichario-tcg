import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fichário TCG',
  description: 'Trocas de cartas Pokémon entre amigos',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let username: string | null = null;
  if (user) {
    const { data } = await supabase.from('profiles').select('username').eq('id', user.id).single();
    username = data?.username ?? null;
  }

  return (
    <html lang="pt-BR">
      <body>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="logo">
              Fichário <span>TCG</span>
            </Link>
            {user ? (
              <nav>
                <Link href="/">Galera</Link>
                <Link href="/cartas">Consultar</Link>
                <Link href="/minhas-cartas">Minhas cartas</Link>
                <Link href="/trocas">Trocas</Link>
                {username && <Link href={`/perfil/${username}`}>Meu perfil</Link>}
                <form action="/sair" method="post">
                  <button className="btn small" type="submit">Sair</button>
                </form>
              </nav>
            ) : (
              <nav>
                <Link href="/cartas">Consultar cartas</Link>
                <Link href="/entrar">Entrar</Link>
              </nav>
            )}
          </div>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
