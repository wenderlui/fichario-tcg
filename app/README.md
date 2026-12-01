# App Fichário TCG (Expo)

Um só código para **web, iPhone e Android**. Escaneia cartas com o Claude, monta o álbum por coleção, mostra preços (TCGdex) e tem a aba **Trocas** com a galera, ligada ao mesmo banco do site e do bot.

Versão para testar no navegador: https://wenderlui.github.io/fichario-tcg/app/

## Como configurar

1. Rode de novo o [`supabase/schema.sql`](../supabase/schema.sql) no SQL Editor (ele é seguro para rodar mais de uma vez). Ele cria a tabela `fichario_state`, que guarda a coleção de cada um na nuvem, e a trava dos pedidos de troca: só quem recebe aceita ou recusa, só quem pediu cancela.
2. Configure o app:
   ```bash
   cd app
   cp .env.example .env   # Project URL e chave anon (a mesma do site)
   npm install
   npx expo start         # abra no celular com o app Expo Go, ou aperte w para o navegador
   ```
3. Login com Google e Apple: em **Authentication > Sign In / Providers**, ligue os provedores. Em **URL Configuration**, adicione `fichariotcg://**` (celular) e o endereço do app na web em **Redirect URLs**.
4. Publicar:
   - **Web**: `npm run build:web` gera a pasta `dist/`; suba na Vercel ou Netlify como site estático.
   - **GitHub Pages** (versão de teste em `docs/app`): `EXPO_BASE_URL=/fichario-tcg/app npx expo export --platform web --output-dir ../docs/app && cp ../docs/app/index.html ../docs/app/404.html`. Fica em `https://wenderlui.github.io/fichario-tcg/app/`.
   - **Lojas**: `npx eas-cli build -p ios` e `-p android` (precisa de conta no Expo, e de conta de desenvolvedor da Apple para o iPhone).

A chave do Claude (para escanear e personalizar) é de cada pessoa: ela salva a própria chave no Perfil, e a chave fica só no aparelho.

## Abas

Álbum · Preços · Escanear · **Trocas** · Perfil. Na aba Trocas:

- **Galera**: busca “quem tem” a carta, cartas da galera que estão na sua lista de desejos, e o perfil de cada amigo.
- **Pedidos**: os que você recebeu (aceitar ou recusar) e os que enviou (cancelar). Depois de aceita, o botão “Combinar no WhatsApp” abre a conversa.
- **Minhas**: suas cartas para troca, as repetidas que ainda dá para pôr, e o seu WhatsApp.
- **Bot do WhatsApp (plus)**: os comandos do grupo, para copiar. Pedidos feitos pelo app aparecem no site, e o bot avisa no grupo como sempre.

## Testes

- `npm test`: regras do app (coleção, preços, personalização, trocas).
- `npm run typecheck` e `npm run lint`.
- `npm run e2e`: abre o app num navegador e faz uma troca inteira contra um Supabase falso, sem internet.
- `npm run e2e:album`: álbum, preços, personalização e scan com a TCGdex de verdade (precisa de internet).

## Pastas

```
src/app/         telas (expo-router: cada arquivo é uma tela, (tabs)/ são as abas)
src/components/  peças de tela (carta, fichário, botões, trocas)
src/core/        regras sem tela: coleção, preços, TCGdex, Claude, personalização, trocas
src/lib/         login, banco (Supabase), chave do Claude, tema
test/            testes das regras (vitest), com respostas reais da TCGdex
e2e/             testes no navegador (Playwright) e o Supabase falso
```
