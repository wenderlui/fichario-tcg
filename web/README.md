# Site de trocas (Next.js)

Cada um cria a conta, cadastra as cartas que tem para troca, vê o perfil dos outros e manda pedidos de troca.
Usa o mesmo banco do app e do bot (veja [`../supabase`](../supabase)).

Páginas: `/cartas` (consulta de preços, **aberta sem conta**), `/` (galera e busca "quem tem"), `/entrar`, `/perfil/[usuario]`, `/minhas-cartas` e `/trocas`. Sem conta, só `/cartas` e `/entrar` abrem; `/` leva para `/cartas` e o resto para `/entrar`.

## Colocar no ar (Vercel, grátis)

1. Em [vercel.com](https://vercel.com), importe este repositório.
2. Em **Root Directory**, escolha `web`.
3. Em **Environment Variables**, adicione:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = chave anon
4. Deploy. O link (ex: `https://fichario-tcg-three.vercel.app`) é o que vai no `SITE_URL` do bot.

## Rodar no computador

`cp .env.example .env.local` (preencha) e `npm install && npm run dev`.
