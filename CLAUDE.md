# Fichário TCG — contexto para o Claude Code

Projeto do Wender: fichário de cartas Pokémon com app (web, iOS e Android), site de trocas entre amigos e bot de WhatsApp para o grupo.
Responda e escreva textos de interface em **português do Brasil**.

## Estrutura
- `supabase/schema.sql` — tabelas `profiles`, `trade_cards`, `trade_requests`, `fichario_state`, RLS e triggers (inclusive a trava de status dos pedidos). Teste em `supabase/test-schema.sql`. Mudanças no banco: edite este arquivo de forma idempotente (`if not exists`, `drop policy if exists`).
- `web/` — Next.js 15 (App Router, TypeScript), `@supabase/ssr`. Páginas: `/cartas` (consulta aberta sem conta), `/` (galera + busca "quem tem"), `/entrar`, `/perfil/[username]`, `/minhas-cartas`, `/trocas`. API: `/api/cartas?q=` (busca na TCGdex).
- `app/` — app Expo SDK 58 (web, iOS e Android), expo-router em `src/app/`. Abas: Álbum, Preços, Escanear, Trocas, Perfil. A lógica pura fica em `src/core/` (com testes em `test/`, vitest); o banco e o login em `src/lib/` (`store.tsx`, `trades.ts`). A coleção vai para a tabela `fichario_state`; as trocas usam `trade_cards` e `trade_requests`, iguais ao site.
- `docs/` — GitHub Pages: `index.html` (início), `app/` (build web do app, gerado — veja `app/README.md`), `prototipos/`.
- `legado/ios-swiftui/` — primeira versão, só iPhone (SwiftUI + Firebase). Guardada como referência; o app principal é o `app/`.
- `bot/` — Node 20+, CommonJS, Baileys (`@whiskeysockets/baileys` 6.x). `src/index.js` (conexão e mensagens), `src/commands.js` (comandos), `src/cards.js` (TCGdex, com cache e plano B), `src/lorcana.js` (Lorcana na Lorcast: `!lorcana`), `src/voz.js` (áudio: Groq transcreve, voz do Edge responde, ffmpeg converte), `src/lojas.js` (links de compra do `!carta`, iguais ao `storeLinks` do app), `src/vision.js` (Claude identifica carta por foto), `src/conversa.js` (conversa normal: Claude com ferramentas só de leitura), `src/chamada.js` (quando o bot é chamado no grupo), `src/conversaLivre.js` (modo grátis por palavras-chave), `src/seguranca.js` (tempo-limite, anti-spam, sugestão de comando, mensagens de erro), `src/db.js` (Supabase com service_role). `src/sexta.js` (cérebro único: no privado, a conversa dos donos vai para a Sexta-feira em `SEXTA_URL/api/conversa`; cartas ficam com o Claude; `SEXTA_CEREBRO=0` desliga). Testes: `npm test` (node:test, API do Claude falsa). No Windows: `iniciar-bot.bat`.

## Fonte de cartas
TCGdex `https://api.tcgdex.net/v2/en`: `GET /cards?name=` (lista resumida) e `GET /cards/{id}` (detalhe com `pricing.tcgplayer` em USD e `pricing.cardmarket` em EUR). Imagens: `{image}/high.webp` (site) ou `{image}/high.png` (bot).
A lógica de busca está duplicada em `web/lib/tcgdex.ts`, `bot/src/cards.js` e `app/src/core/tcgdex.ts` — ao mudar uma, mude as outras.
Os comandos do bot aparecem também na tela `app/src/app/bot.tsx`: ao mudar um comando em `bot/src/commands.js`, atualize essa lista. Os links de compra estão em `app/src/core/pricing.ts` (`storeLinks`) e `bot/src/lojas.js`: ao mudar um, mude o outro.
As trocas são todas pelo app (Supabase direto); o bot manda para `APP_URL`, e o site `web/` é opcional.

## Comandos úteis
- Site: `cd web && npm run dev` / `npm run build`
- App: `cd app && npx expo start` / `npm test` / `npm run typecheck` / `npm run lint` / `npm run e2e`
- Banco: `psql -v ON_ERROR_STOP=1 -f supabase/test-schema.sql` (num Postgres vazio)
- Bot: `cd bot && npm start` / `npm run teste -- "!carta pikachu 25"`

## Cuidados
- Nunca colocar a chave `service_role` no site nem no app; ela só fica no `.env` do bot.
- No app, a chave do Claude é de cada usuário e fica só no aparelho (expo-secure-store).
- A pasta `bot/auth/` guarda a sessão do WhatsApp — não versionar.
- Sem conta, app e site só consultam cartas: nada do álbum é salvo (`change()` no `app/src/lib/store.tsx`, `middleware.ts` no site).
- Ao mudar o app, gere de novo `docs/app` com `npm run build:pages` (ele roda `scripts/ajustar-pages.js`: o GitHub Pages não publica pastas `node_modules`, e sem o ajuste os ícones somem).
