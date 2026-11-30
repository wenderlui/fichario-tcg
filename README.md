# fichario-tcg

Fichário inteligente de Pokémon TCG para um grupo de amigos:

- **Site de trocas** (`web/`): cada um cria a conta, cadastra as cartas que tem para troca, vê o perfil dos outros e manda pedidos de troca.
- **Bot de WhatsApp** (`bot/`): fica no grupo e consulta o preço das cartas por **texto** ou **foto**, mostra as cartas de troca de cada um e avisa no grupo quando chega um pedido.

Os preços vêm da [TCGdex](https://tcgdex.dev) (grátis, sem chave): TCGplayer em dólar e Cardmarket em euro.

```
fichario-tcg/
├── supabase/schema.sql   # banco de dados (rode no Supabase)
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

---

## Como funciona

- **Site** → Next.js 15 + Supabase Auth. O banco tem regras (RLS): todo mundo logado vê perfis e cartas; cada um só mexe nas próprias cartas; pedidos de troca só aparecem para quem participa.
- **Bot** → lê o mesmo banco com a chave `service_role`. A cada 30s procura pedidos novos ou aceitos e avisa no grupo.
- **Foto** → o bot baixa a imagem, o Claude lê nome e número da carta, e o bot busca o preço na TCGdex.
