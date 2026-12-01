# Bot do WhatsApp

O "plus" do Fichário: fica no grupo dos amigos, responde preço e "quem tem", e avisa quando chega ou é aceito um pedido de troca feito no app ou no site.
Lê o mesmo banco (veja [`../supabase`](../supabase)) com a chave `service_role`, que fica **só** no `.env` deste bot.

## Comandos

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

Os comandos também aparecem no app, na tela "Bot do WhatsApp" (`app/src/app/bot.tsx`). Mudou um comando aqui? Mude lá também.

## Como configurar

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

## Deixar o bot ligado 24h

- **Railway** (~$5/mês): crie um serviço a partir deste repositório com **Root Directory** = `bot`, coloque as variáveis do `.env` e adicione um **Volume** montado em `/data` com `AUTH_DIR=/data/auth` (senão o bot perde a conexão a cada deploy).
- **PC ou notebook velho em casa**: `npm install -g pm2 && pm2 start src/index.js --name fichario-bot && pm2 save`.
