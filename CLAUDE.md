# Fichário TCG — contexto para o Claude Code

Projeto do Wender: site de trocas de cartas Pokémon entre amigos + bot de WhatsApp para o grupo.
Responda e escreva textos de interface em **português do Brasil**.

## Estrutura
- `supabase/schema.sql` — tabelas `profiles`, `trade_cards`, `trade_requests`, RLS e triggers. Mudanças no banco: edite este arquivo de forma idempotente (`if not exists`, `drop policy if exists`).
- `web/` — Next.js 15 (App Router, TypeScript), `@supabase/ssr`. Páginas: `/` (galera + busca "quem tem"), `/entrar`, `/perfil/[username]`, `/minhas-cartas`, `/trocas`. API: `/api/cartas?q=` (busca na TCGdex).
- `mobile/` — app Expo SDK 58 (web, iOS e Android), expo-router em `src/app/`. Abas: Álbum, Preços, Escanear, Trocas, Perfil. A lógica pura fica em `src/core/` (com testes em `test/`, vitest); o banco e o login em `src/lib/` (`store.tsx`, `trades.ts`). A coleção vai para a tabela `fichario_state`; as trocas usam `trade_cards` e `trade_requests`, iguais ao site.
- `bot/` — Node 20+, CommonJS, Baileys (`@whiskeysockets/baileys` 6.x). `src/index.js` (conexão e mensagens), `src/commands.js` (comandos), `src/cards.js` (TCGdex), `src/vision.js` (Claude identifica carta por foto), `src/db.js` (Supabase com service_role).

## Fonte de cartas
TCGdex `https://api.tcgdex.net/v2/en`: `GET /cards?name=` (lista resumida) e `GET /cards/{id}` (detalhe com `pricing.tcgplayer` em USD e `pricing.cardmarket` em EUR). Imagens: `{image}/high.webp` (site) ou `{image}/high.png` (bot).
A lógica de busca está duplicada em `web/lib/tcgdex.ts`, `bot/src/cards.js` e `mobile/src/core/tcgdex.ts` — ao mudar uma, mude as outras.
Os comandos do bot aparecem também na tela `mobile/src/app/bot.tsx`: ao mudar um comando em `bot/src/commands.js`, atualize essa lista.

## Comandos úteis
- Site: `cd web && npm run dev` / `npm run build`
- App: `cd mobile && npx expo start` / `npm test` / `npm run typecheck` / `npm run build:web`
- Bot: `cd bot && npm start` / `npm run teste -- "!carta pikachu 25"`

## Cuidados
- Nunca colocar a chave `service_role` no site nem no app; ela só fica no `.env` do bot.
- No app, a chave do Claude é de cada usuário e fica só no aparelho (expo-secure-store).
- A pasta `bot/auth/` guarda a sessão do WhatsApp — não versionar.
