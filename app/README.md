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
3. Login com Google (Apple é opcional e precisa da conta de desenvolvedor da Apple):
   - No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), crie um **ID do cliente OAuth** do tipo **Aplicativo da Web**. Em **URIs de redirecionamento autorizados**, coloque `https://SEU-PROJETO.supabase.co/auth/v1/callback`.
   - No Supabase, em **Authentication > Sign In / Providers > Google**, ligue e cole o Client ID e o Client Secret.
   - Em **Authentication > URL Configuration > Redirect URLs**, adicione:
     - `https://wenderlui.github.io/fichario-tcg/app/**` (app no navegador)
     - `fichariotcg://**` (app instalado)
     - `exp://**` (testes pelo Expo Go)
     - `http://localhost:8081/**` (testes no computador)
   - No `.env`, `EXPO_PUBLIC_LOGIN_PROVIDERS` diz quais botões aparecem (`google`, ou `google,apple`).
4. Publicar:
   - **Web**: `npm run build:web` gera a pasta `dist/`; suba na Vercel ou Netlify como site estático.
   - **GitHub Pages** (versão de teste em `docs/app`): rode `npm run build:pages`. Ele também roda `scripts/ajustar-pages.js`, que tira os assets da pasta `node_modules` (o GitHub Pages não publica pastas com esse nome, e sem isso os ícones somem). Comando completo: `EXPO_BASE_URL=/fichario-tcg/app npx expo export --platform web --output-dir ../docs/app && cp ../docs/app/index.html ../docs/app/404.html && cp ../docs/app/index.html ../docs/404.html` (ou só `npm run build:pages`). O `docs/404.html` faz os endereços internos do app, como `/app/entrar` (volta do login com Google), abrirem o app em vez do 404 do GitHub. Fica em `https://wenderlui.github.io/fichario-tcg/app/`.
   - **Lojas**: `npx eas-cli build -p ios` e `-p android` (precisa de conta no Expo, e de conta de desenvolvedor da Apple para o iPhone).

A chave do Claude (para escanear e personalizar) é de cada pessoa: ela salva a própria chave no Perfil, e a chave fica só no aparelho.

## Cartas graduadas

O scanner lê a etiqueta do slab (PSA, CGC, BGS, SGC, TAG, ACE) e a busca entende a nota escrita ("charizard ex 199 pristine 10"). Os códigos das notas e a leitura ficam em `src/core/grades.ts`.
O preço real vem do PokemonPriceTracker, com a chave grátis de cada pessoa (Perfil, só no aparelho). Sem chave, PSA 9, PSA 10 e CGC 9.5 são estimativas marcadas e as outras notas levam às vendas do eBay.

## Sem conta: só consulta

Sem conta, a pessoa busca cartas e vê preços (aba Preços e a tela da carta). Álbum, escanear, desejos, personalização e trocas pedem para entrar: as telas mostram "Precisa de uma conta" e nada do álbum é salvo. A regra fica no `change()` do `src/lib/store.tsx`; só ajustes de consulta, como preços em reais, passam (`{ semConta: true }`).
Sem Supabase configurado (testes locais), o app funciona inteiro no aparelho.

## Abas

Álbum · Preços · Escanear · **Trocas** · Perfil. Na aba Trocas:

- **Galera**: busca “quem tem” a carta, cartas da galera que estão na sua lista de desejos, e o perfil de cada amigo.
- **Pedidos**: os que você recebeu (aceitar ou recusar) e os que enviou (cancelar). Depois de aceita, o botão “Combinar no WhatsApp” abre a conversa.
- **Minhas**: suas cartas para troca, as repetidas que ainda dá para pôr, e o seu WhatsApp.
- **Bot do WhatsApp (plus)**: os comandos do grupo, para copiar. O bot avisa no grupo os pedidos feitos pelo app.

As trocas são todas pelo app, direto no Supabase: não precisa do site da Vercel. Pedidos esperando resposta aparecem como número na aba Trocas (confere ao abrir e a cada 2 minutos), e o botão **Convidar amigos** manda o link do app e do seu perfil.

## Aparência e plano B

- **Perfil › Aparência**: Automático (segue o celular), Claro ou Escuro. Fica salvo no aparelho, vale até sem conta.
- **Sem internet ou TCGdex fora do ar**: o app guarda no aparelho as últimas respostas da TCGdex (até 120, por 30 dias) e mostra a versão salva com o aviso “mostrando os preços salvos em …”. Cada busca tem tempo-limite de 12 s e tenta de novo 3 vezes (`src/core/offlineCache.ts`, `src/core/tcgdex.ts`).

## Testes

- `npm test`: regras do app (coleção, preços, personalização, trocas) e a redundância (`test/redundancia.test.ts`: TCGdex fora, rede travada, aparelho cheio).
- `npm run typecheck` e `npm run lint`.
- `npm run e2e`: no navegador, contra um Supabase falso: troca inteira (com o número de pedidos na aba), nuvem fora do ar sem perder cartas, personalização (pedidos estranhos, desfazer, Claude travado), o modo sem conta (só consulta) e o modo escuro com a TCGdex fora do ar (`e2e/tema.js`).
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
