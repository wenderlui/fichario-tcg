# fichario-tcg

Fichário inteligente de Pokémon TCG para um grupo de amigos:

- **Site de trocas** (`web/`): cada um cria a conta, cadastra as cartas que tem para troca, vê o perfil dos outros e manda pedidos de troca.
- **App Fichário TCG** (`mobile/`): um só código para **web, iPhone e Android** (Expo). Escaneia cartas, monta o álbum por coleção, mostra preços e tem a aba **Trocas** com a galera, ligada ao mesmo banco do site.
- **Bot de WhatsApp** (`bot/`), o *plus* do app: fica no grupo e consulta o preço das cartas por **texto** ou **foto**, mostra as cartas de troca de cada um e avisa no grupo quando chega um pedido.

Os preços vêm da [TCGdex](https://tcgdex.dev) (grátis, sem chave): TCGplayer em dólar e Cardmarket em euro.

```
fichario-tcg/
├── supabase/schema.sql   # banco de dados (rode no Supabase)
├── mobile/               # app Expo: web, iOS e Android
├── web/                  # site Next.js (deploy na Vercel)
└── bot/                  # bot WhatsApp com Baileys (servidor 24h)
```

## Comandos do bot

| Comando | O que faz |
|---|---|
| `!carta charizard ex 199` | Preço, raridade e foto da carta |
| Foto com legenda `!carta` | Identifica a carta pela foto (Claude) e mostra o preço |
| Responder uma foto com `!carta` | Mesma coisa, para fotos já enviadas |
| `!troca wender` | Lista as cartas de troca de alguém |
| `!quemtem pikachu` | Quem tem essa carta para trocar |
| `!galera` | Quem está cadastrado |
| `!site` | Link do site |
| `!grupo` | Mostra o id do grupo (para configurar) |
| `!ajuda` | Lista os comandos |

---

## Passo a passo para colocar no ar

### 1. Banco de dados (Supabase, grátis)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Abra **SQL Editor**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Authentication > Sign In / Providers > Email**, desligue **Confirm email** (assim os amigos entram direto, sem precisar confirmar por e-mail).
4. Em **Project Settings > API**, anote: `Project URL`, a chave `anon` e a chave `service_role`.

### 2. Site (Vercel, grátis)

1. Em [vercel.com](https://vercel.com), importe este repositório.
2. Em **Root Directory**, escolha `web`.
3. Em **Environment Variables**, adicione:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = chave anon
4. Deploy. O link (ex: `https://fichario-tcg.vercel.app`) é o que vai no `SITE_URL` do bot.

Para rodar no seu computador: `cd web && cp .env.example .env.local` (preencha) e `npm install && npm run dev`.

### 3. Bot de WhatsApp

> ⚠️ Use um **chip separado** só para o bot. Ele usa uma biblioteca não oficial (Baileys), porque a API oficial do WhatsApp não funciona em grupos de amigos. Existe risco de o número ser banido — por isso, nunca use o seu número pessoal.

1. Pegue uma chave da API do Claude em [console.anthropic.com](https://console.anthropic.com) (para a consulta por foto; cada foto custa poucos centavos).
2. Configure:
   ```bash
   cd bot
   cp .env.example .env   # preencha as chaves
   npm install
   npm start
   ```
3. Escaneie o QR que aparece no terminal com o WhatsApp do chip do bot (**Aparelhos conectados > Conectar um aparelho**).
   Em servidor sem tela, preencha `PAIRING_NUMBER` no `.env` e use o código de 8 dígitos que aparece no log.
4. Adicione o número do bot no grupo e mande `!grupo`. Copie o id (termina em `@g.us`) para `GROUP_IDS` e `NOTIFY_GROUP_ID` no `.env` e reinicie.

Teste rápido sem WhatsApp: `npm run teste -- "!carta pikachu 25"`.

#### Deixar o bot ligado 24h

- **Railway** (~$5/mês): crie um serviço a partir deste repositório com **Root Directory** = `bot`, coloque as variáveis do `.env` e adicione um **Volume** montado em `/data` com `AUTH_DIR=/data/auth` (senão o bot perde a conexão a cada deploy).
- **PC ou notebook velho em casa**: `npm install -g pm2 && pm2 start src/index.js --name fichario-bot && pm2 save`.

### 4. App (web, iPhone e Android)

1. Rode de novo o `supabase/schema.sql` no SQL Editor (ele é seguro para rodar mais de uma vez). Ele cria a tabela `fichario_state`, que guarda a coleção de cada um na nuvem, e a trava dos pedidos de troca: só quem recebe aceita ou recusa, só quem pediu cancela.
2. Configure o app:
   ```bash
   cd mobile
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

**Abas do app**: Álbum · Preços · Escanear · **Trocas** · Perfil. Na aba Trocas:

- **Galera**: busca “quem tem” a carta, cartas da galera que estão na sua lista de desejos, e o perfil de cada amigo.
- **Pedidos**: os que você recebeu (aceitar ou recusar) e os que enviou (cancelar). Depois de aceita, o botão “Combinar no WhatsApp” abre a conversa.
- **Minhas**: suas cartas para troca, as repetidas que ainda dá para pôr, e o seu WhatsApp.
- **Bot do WhatsApp (plus)**: os comandos do grupo, para copiar. Pedidos feitos pelo app aparecem no site, e o bot avisa no grupo como sempre.

Testes do app (`cd mobile`):

- `npm test`: regras do app (coleção, preços, personalização, trocas).
- `npm run typecheck` e `npm run lint`.
- `npm run e2e`: abre o app num navegador e faz uma troca inteira contra um Supabase falso, sem internet.
- `npm run e2e:album`: álbum, preços, personalização e scan com a TCGdex de verdade (precisa de internet).

Teste do banco: `psql -v ON_ERROR_STOP=1 -f supabase/test-schema.sql` num Postgres vazio. Ele roda o schema duas vezes e confere quem pode ver e mudar cada coisa.

---

## Como funciona

- **Site** → Next.js 15 + Supabase Auth. O banco tem regras (RLS): todo mundo logado vê perfis e cartas; cada um só mexe nas próprias cartas; pedidos de troca só aparecem para quem participa.
- **App** → Expo (React Native) com o mesmo Supabase do site (chave anon e RLS). A coleção fica no aparelho e, com conta, também na tabela `fichario_state`.
- **Bot** → lê o mesmo banco com a chave `service_role`. A cada 30s procura pedidos novos ou aceitos e avisa no grupo.
- **Foto** → o bot baixa a imagem, o Claude lê nome e número da carta, e o bot busca o preço na TCGdex.

---

## App para iPhone (SwiftUI) e protótipo

Além do site e do bot, este repositório tem o app nativo para iPhone (pastas `App/`, `Core/`, `Tests/`, `project.yml`) e o protótipo navegável em `docs/`. Ele usa o Firebase para login e nuvem; o site e o bot usam o Supabase.

Fichário inteligente de cartas **Pokémon TCG** para iPhone, com visual de Pokédex.
Você escaneia uma carta, ela entra no álbum da coleção certa, o app mostra quanto a coleção vale
e onde comprar o que falta. A IA (Claude) identifica as cartas pela foto e personaliza o app
conforme você pede, sempre com prévia e Desfazer.

O protótipo navegável que serviu de base está em [`docs/prototipo.html`](docs/prototipo.html).

### O que o app faz

| Aba | O que tem |
|---|---|
| **Álbum** | Valor da coleção num visor de LCD, cartas que mais valem, coleções como fichário de 3×3 ou 4×4 bolsos, álbuns inteligentes, meta e carta em destaque. **Editar** tira (−) ou põe (+) cartas e coleções. |
| **Escanear** (Pokébola) | Foto pela câmera ou da galeria. O Claude lê nome, número e coleção, e o app acha a carta no catálogo. **Modo lote** para várias cartas. Coleção nova é criada sozinha; carta fora do catálogo vira uma **coleção personalizada** marcada como "não verificada". |
| **Preços** | Busca qualquer carta. Preço de mercado da TCGplayer (US$) com data, Cardmarket (€), tabela por estado e links para TCGplayer, eBay, PriceCharting e Cardmarket. Com "preços do Brasil" ligado: R$, Liga Pokémon e Mercado Livre. |
| **Trocas** | Lista de desejos, repetidas e o que falta, com botão para mandar a lista a um amigo. |
| **Perfil** | Login com **Google, Apple ou e-mail**, sincronização na nuvem, personalização com IA, versões anteriores, preços do Brasil, estado e idioma padrão, chave do Claude, exportar CSV, apagar dados e excluir conta. |

Toda carta pode ser **editada** (estado NM/LP/MP/HP/DMG, variante Normal/Holo/Reverse/1ª edição,
graduação PSA/CGC, idioma, quantidade) e **removida**, com Desfazer.

#### Personalizar com IA
Você escreve, por exemplo, "comece pela lista de desejos e deixe tudo azul". O app mostra
**o que vai mudar** e só aplica quando você toca em Aplicar. A IA não mexe no código do app:
ela escolhe entre ações prontas (ordem dos blocos da tela de início, cor pelo tipo de energia,
fichário 3×3 ou 4×4, preços em R$, álbuns inteligentes, meta, carta em destaque, nome).
Pedidos que não cabem viram **sugestões anotadas**. As últimas 10 versões ficam salvas.
Sem a chave do Claude, uma leitura simples no próprio aparelho entende os pedidos mais comuns.

### Estrutura

```
Core/    Lógica sem iPhone (modelos, preços, catálogo, coleção, personalização, cliente do Claude).
         Testada com `swift test`, inclusive em Linux.
App/     Telas em SwiftUI e serviços do iPhone (Firebase Auth, Firestore, câmera, Keychain).
Tests/   Testes do Core, com uma resposta real da API de cartas.
docs/    Protótipo navegável em HTML.
project.yml       Projeto do Xcode (XcodeGen).
firestore.rules   Regras de segurança do banco: cada pessoa só acessa a própria coleção.
```

Fontes de dados:
- **Catálogo, imagens e preços:** [pokemontcg.io](https://pokemontcg.io) (API v2). A API às vezes
  responde 500/502, então o app repete a chamada automaticamente.
- **IA:** API de Mensagens do Claude (modelo `claude-opus-5-5`), chamada por HTTP, com resposta em
  JSON validado por esquema e nova tentativa automática em outro modelo se este recusar.

### Como rodar

#### 1. Testes da lógica (qualquer computador com Swift 5.9+)
```bash
swift test
```

#### 2. App no iPhone (precisa de um Mac com Xcode 16)
```bash
brew install xcodegen
xcodegen generate
open FicharioTCG.xcodeproj
```
No Xcode, em **Signing & Capabilities**, escolha o seu time (ou preencha `DEVELOPMENT_TEAM` no
`project.yml`) e rode no iPhone. Sem os passos abaixo o app já abre e funciona **sem conta**,
com a coleção salva no aparelho.

#### 3. Firebase (login e nuvem)
1. Crie um projeto em [console.firebase.google.com](https://console.firebase.google.com) e
   adicione um app iOS com o bundle id `com.wenderlui.fichariotcg`.
2. Baixe o **GoogleService-Info.plist** e coloque em `App/` (ele fica fora do git de propósito).
3. Em **Authentication › Sign-in method**, ative **Google**, **Apple** e **E-mail/senha**.
4. Copie o `REVERSED_CLIENT_ID` do plist para `GOOGLE_REVERSED_CLIENT_ID` no `project.yml`
   e rode `xcodegen generate` de novo.
5. Em **Firestore Database**, crie o banco e publique as regras de [`firestore.rules`](firestore.rules).
6. **Entrar com Apple** precisa de uma conta Apple Developer: ative "Sign in with Apple" no
   App ID (o `project.yml` já pede essa permissão).

A coleção fica no documento `users/{uid}` do Firestore e também num arquivo no aparelho,
então o app abre sem internet e envia as mudanças quando a conexão volta.

#### 4. Claude (scan e personalização)
- **Para testar:** crie uma chave em [platform.claude.com](https://platform.claude.com) e cole
  em **Perfil › Inteligência artificial**. Ela fica no Keychain do iPhone, nunca no código.
- **Para publicar na App Store:** não coloque a chave no app. Crie um servidor (por exemplo, uma
  Cloud Function do Firebase) que recebe o pedido, confere o token de login do usuário e chama a
  API do Claude com a sua chave. Coloque o endereço em `CLAUDE_PROXY_URL` no `project.yml`.
  O app então manda o token do Firebase no cabeçalho `Authorization` e não pede chave.

#### 5. Opcional: chave da pokemontcg.io
Sem chave a API funciona com limite menor. Para aumentar, crie uma chave gratuita no site e
coloque em `POKEMON_TCG_API_KEY` no `project.yml`.

### Teste automático no GitHub
O workflow [`.github/workflows/testes.yml`](.github/workflows/testes.yml) roda os testes do Core
em Linux e compila o app iOS num Mac a cada envio.

### Avisos
Pokémon é marca da Nintendo, Creatures e Game Freak. Este app não é oficial nem afiliado.
Os preços vêm das fontes informadas e servem de referência; preços por estado (LP, MP...) e de
cartas graduadas são estimativas sobre o preço NM, e o app mostra isso na tela.