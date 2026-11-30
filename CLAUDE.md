# Fichário TCG — contexto para o Claude Code

Projeto do Wender: site de trocas de cartas Pokémon entre amigos + bot de WhatsApp para o grupo.
Responda e escreva textos de interface em **português do Brasil**.

## Estrutura
- `supabase/schema.sql` — tabelas `profiles`, `trade_cards`, `trade_requests`, RLS e triggers. Mudanças no banco: edite este arquivo de forma idempotente (`if not exists`, `drop policy if exists`).
- `web/` — Next.js 15 (App Router, TypeScript), `@supabase/ssr`. Páginas: `/` (galera + busca "quem tem"), `/entrar`, `/perfil/[username]`, `/minhas-cartas`, `/trocas`. API: `/api/cartas?q=` (busca na TCGdex).
- `bot/` — Node 20+, CommonJS, Baileys (`@whiskeysockets/baileys` 6.x). `src/index.js` (conexão e mensagens), `src/commands.js` (comandos), `src/cards.js` (TCGdex), `src/vision.js` (Claude identifica carta por foto), `src/db.js` (Supabase com service_role).

## Fonte de cartas
TCGdex `https://api.tcgdex.net/v2/en`: `GET /cards?name=` (lista resumida) e `GET /cards/{id}` (detalhe com `pricing.tcgplayer` em USD e `pricing.cardmarket` em EUR). Imagens: `{image}/high.webp` (site) ou `{image}/high.png` (bot).
A lógica de busca está duplicada em `web/lib/tcgdex.ts` e `bot/src/cards.js` — ao mudar uma, mude a outra.

## Comandos úteis
- Site: `cd web && npm run dev` / `npm run build`
- Bot: `cd bot && npm start` / `npm run teste -- "!carta pikachu 25"`

## Cuidados
- Nunca colocar a chave `service_role` no site; ela só fica no `.env` do bot.
- A pasta `bot/auth/` guarda a sessão do WhatsApp — não versionar.
