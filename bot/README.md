# Bot do WhatsApp

O "plus" do Fichário: fica no grupo dos amigos, responde preço (Pokémon e Disney Lorcana) e "quem tem", entende áudio e responde por voz, e avisa quando chega ou é aceito um pedido de troca feito no app.
Lê o mesmo banco (veja [`../supabase`](../supabase)) com a chave `service_role`, que fica **só** no `.env` deste bot.

## Comandos

| Comando | O que faz |
|---|---|
| `!carta charizard ex 199` | Preço (com a fonte e a data), raridade, foto e links de compra: TCGplayer, Cardmarket, Liga Pokémon e Mercado Livre |
| `!lorcana elsa 207` (ou `!lor 1-207`) | Carta de Disney Lorcana (Lorcast): preço Normal e Foil no TCGplayer, raridade, tinta, foto e links (TCGplayer, Cardmarket, Mercado Livre) |
| Foto com legenda `!carta` | Identifica a carta pela foto (Claude), Pokémon ou Lorcana, e mostra o preço |
| 🎤 Mensagem de voz | No privado, ou respondendo uma mensagem do bot no grupo: o bot transcreve, responde por escrito e também em áudio |
| Responder uma foto com `!carta` | Mesma coisa, para fotos já enviadas |
| `!troca wender` | Lista as cartas de troca de alguém |
| `!quemtem pikachu` | Quem tem essa carta para trocar |
| `!galera` | Quem está cadastrado |
| `!app` (ou `!site`) | Link do app, onde ficam as trocas |
| `!grupo` | Mostra o id do grupo (para configurar) |
| `!personalizar` | Explica que a personalização é no app (cor, fichário, tela de início) e manda o link |
| `!status` | Mostra se o bot, a base de cartas (TCGdex) e o banco estão funcionando |
| `!ajuda` | Lista os comandos |

Comando errado não fica sem resposta: o bot avisa e sugere o mais parecido (ex.: `!cartaa` → "Você quis dizer !carta?").

## O que o bot faz quando algo dá errado

- **Base de cartas (TCGdex) ou banco fora do ar:** tenta de novo uma vez. Se continuar, avisa "não respondeu agora, tenta em 1 minuto", em vez de dizer "não achei" ou "ninguém tem".
- **Demora:** nenhuma resposta passa de 1 minuto. Passou disso, ele avisa que demorou.
- **Imagem da carta não carregou:** manda só o texto com o preço.
- **Muitas mensagens seguidas da mesma pessoa** (mais de 8 por minuto, `LIMITE_POR_MINUTO`): avisa uma vez e espera.
- **Mensagens antigas** (mais de 10 min, por exemplo depois de o PC ficar desligado) e **mensagens repetidas** são ignoradas, para não responder tudo de uma vez.
- **Aviso de troca:** nunca sai duas vezes, mesmo se o banco falhar na hora de marcar.
- **Conexão caiu:** reconecta sozinho, esperando cada vez mais entre as tentativas. Se o WhatsApp desconectar o aparelho, o bot guarda a sessão antiga e mostra um QR novo.
- **Erro inesperado:** o bot sai e o `iniciar-bot.bat` liga de novo em 10 segundos.
- **Claude sem crédito ou fora do ar:** a conversa volta para o modo grátis.

Os comandos também aparecem no app, na tela "Bot do WhatsApp" (`app/src/app/bot.tsx`). Mudou um comando aqui? Mude lá também.

## Voz (áudio do WhatsApp)

- **Ouvir:** o áudio vai para o **Groq** (Whisper large v3 turbo), que tem plano **grátis** (cerca de 2 h de áudio por hora e 8 h por dia; o pago custa US$ 0,04 por hora de áudio). Crie a chave em https://console.groq.com (API Keys, começa com `gsk_`) e ponha em `GROQ_API_KEY`. Opcional: `OPENAI_API_KEY` (pago, ~US$ 0,003 por minuto) como reserva.
- **Entender:** o texto do áudio segue o mesmo caminho da conversa: com a chave do Claude ele entende tudo; sem ela, o modo grátis por palavras-chave.
- **Falar:** a resposta também vai como mensagem de voz, com a voz neural do Microsoft Edge (grátis, sem chave). O `ffmpeg-static`, instalado junto, converte para o formato de voz do WhatsApp; sem ele, vai um arquivo MP3. `VOZ_RESPONDER=0` desliga.
- **No grupo** o bot só escuta áudio que **responde uma mensagem dele** (`VOZ_GRUPO=responder`), para não mandar os áudios da galera para fora. Com `VOZ_GRUPO=todos` ele ouve todos e responde quando o áudio começa com o nome do bot ("bot", "fichário" ou "Sexta").
- **Nome e voz:** o bot se apresenta como `BOT_NOME` (padrão "Visão") e chama cada pessoa pelo nome de `PESSOAS_NOMES` (número=nome). A voz padrão é grave, calma e com eco (`VOZ_NOME`, `VOZ_VELOCIDADE`, `VOZ_TOM`, `VOZ_EFEITO`; `VOZ_EFEITO=0` tira o eco).
- Testar: `npm run teste -- --voz "!lorcana elsa 207"` grava `teste-voz.ogg`. `npm run teste -- --ouvir audio.ogg` transcreve um áudio.

## Lorcana

`!lorcana` (ou `!lor`) busca na **Lorcast** (grátis, sem chave), a mesma fonte do app de Lorcana. Os nomes vão em inglês: `!lorcana elsa`, `!lorcana elsa spirit of winter`, `!lorcana elsa 207` ou pelo id `!lor 1-207` (coleção-número). Preço só em US$ (TCGplayer), atualizado uma vez por dia. A foto vem do TCGplayer, porque a da Lorcast é AVIF e o WhatsApp não mostra. As trocas e o `!quemtem` continuam sendo do app de Pokémon.

## Conversa normal (com o Claude)

Além dos comandos com `!`, dá para conversar:
- **No grupo:** comece com o nome do bot: "Visão", "Jarvis", "Sexta-feira", "Karen", "Edith", "bot" ou "fichário" (lista em `BOT_NOMES` no .env), marque o bot com @ ou responda uma mensagem dele. Ex.: _bot, quanto vale um charizard ex 199?_ ou _bot, alguém tem pikachu pra trocar?_
- **No privado:** é só mandar a mensagem ou a foto da carta.

**Modo grátis (sem chave do Claude):** o bot entende as perguntas mais comuns por palavras-chave e responde com os mesmos dados dos comandos: _quanto vale…_, _alguém tem…_, _cartas da ana_, _quem está cadastrado_, _link do app_. Pergunta fora disso recebe a lista de exemplos. Foto precisa do Claude.
**Com a chave do Claude:** a conversa fica livre, ele entende qualquer jeito de perguntar e identifica a carta pela foto. Se o Claude falhar (sem crédito, fora do ar), o bot volta sozinho para o modo grátis.

O Claude usa ferramentas que só **leem** dados: a busca de cartas na TCGdex e na Lorcast (Lorcana) e as consultas de troca (quem tem, cartas de alguém, galera). Pela conversa o bot não cadastra, não pede e não aceita trocas: isso é no app.
Para proteger o seu crédito, cada pessoa tem um limite por hora (`CONVERSA_LIMITE_HORA`) e o bot tem um limite por dia (`CONVERSA_LIMITE_DIA`). 

## Casa: luzes, TV, PC e câmeras (só para os donos)

Comandos que mexem na casa. **Só os números de `CASA_NUMEROS`** (no `.env`) conseguem usar, e por padrão **só no privado** com o bot (`CASA_NO_GRUPO=0`), para as fotos das câmeras não irem para o grupo. Cartas e trocas continuam para todo mundo. (Quer o bot inteiro só para esses números? `BOT_SO_NUMEROS=1`.) Esses comandos não aparecem no `!ajuda` nem no app: mande `!casa` para ver.

| Comando | O que faz |
|---|---|
| `!casa` | O que está configurado e a lista de comandos |
| `!luz` · `!luz sala liga` · `!luz quarto 30%` · `!luz tv azul` · `!luz desliga tudo` | Philips Hue (cômodos e lâmpadas com os nomes do app Hue) e Govee |
| `!tv liga` · `!tv desliga` · `!tv volume +5` · `!tv mudo` · `!tv canal 5` · `!tv netflix` · `!tv pausa` | TV Samsung |
| `!pc` · `!pc travar` · `!pc desligar` · `!pc reiniciar` · `!pc cancelar` · `!pc volume +10` · `!pc tela` | O PC onde o bot roda (Windows). Desligar e reiniciar esperam 1 minuto: dá para cancelar |
| `!cam` · `!cam foto garagem` · `!cam armar` · `!cam desarmar` | Câmeras Blink. Entende apelidos em português para os nomes em inglês (sala = Living Room, garagem = Garage…; outros em `CAMERA_APELIDOS` no .env). Os donos podem escrever ou falar normal: "foto da sala", "câmeras" (foto de todas), "janelas" (todas as câmeras de janela) |
| `!carro` · `!carro atualizar` · `!carro ligar 20 graus` · `!carro desligar` · `!carro travar` · `!carro destravar` · `!carro buzina` · `!carro piscar` · `!carro onde` | Hyundai com Bluelink dos EUA. `!carro` mostra o status completo (motor, travas, ar, portas, janelas, combustível, autonomia, hodômetro, bateria 12 V, pneus) do último envio do carro; `!carro atualizar` pede ao carro agora (gasta um pouco a bateria e a Hyundai limita quantas vezes por dia). `!carro onde` manda a localização do WhatsApp. O Bluelink não informa a temperatura de dentro do carro, só a do ar ligado. **Ligar e destravar pedem confirmação**: o bot pergunta e só faz se a mesma pessoa responder `sim` em até 1 minuto. Os donos também podem escrever normal, sem `!`: "ligar o carro", "desligar o carro", "status do carro", "o carro tá ligado?", "tranca o carro" |
| `!menu` (ou só o nome do bot, ou "oi") | Menu em **enquete** do WhatsApp: toque na opção em vez de digitar. Os donos veem carro, câmeras, luzes, TV, PC, cartas e alertas; os outros, só cartas e trocas. Os comandos por texto e voz continuam valendo |
| `!bomdia` | Previsão do tempo e dólar na hora. **Alertas automáticos** (só no privado dos donos, sem Claude): bom dia às 6h com tempo e dólar, fotos das câmeras às 8h, 11h, 14h, 17h e 20h, aviso quando o carro fica destravado/aberto, com combustível abaixo de 33% ou pneu baixo, lembrete de revisão (`!carro revisão`, `revisão feita`), resumo da noite às 22h com carro, luzes, TV e notícias (`!noite`), e aviso de quando o bot ficou fora do ar. Horários e limites no `.env` (`ALERTA_*`) |
| `!meuid` | Mostra o seu id no WhatsApp (se o número não for reconhecido, ponha esse id em `CASA_NUMEROS`) |

Também dá para **falar normal ou mandar áudio**: _apaga a luz da sala_, _liga a tv_, _coloca netflix na tv_, _trava o pc_, _foto da câmera da garagem_. Isso é entendido por palavras-chave, **sem gastar o Claude**.

### Configurar (uma vez, no PC do bot)

Abra a pasta `bot`, clique na barra de endereço, digite `cmd` e Enter. Na janela preta:

- **Philips Hue:** `npm run casa -- hue`. Ele acha a ponte e pede para **apertar o botão redondo da ponte**. Grátis e pela rede de casa.
- **Govee:** no app Govee, em cada luz: ⚙️ › **LAN Control** ligado. Depois `npm run casa -- govee` e dê um nome para cada luz (ex.: `tv`). Se o modelo não tiver LAN Control, o configurador pede a **chave grátis da Govee** (app Govee › Perfil › ⚙️ › Apply for API Key).
- **TV Samsung** (Smart TV 2016 ou mais nova): com a TV ligada, `npm run casa -- tv`, digite o IP da TV e escolha **Permitir** no aviso que aparece na TV. Para **ligar** a TV pelo bot, ative na TV: Configurações › Geral › Rede › Configurações avançadas › **Ligar com dispositivo móvel**. Não usa a nuvem do SmartThings, porque a chave pessoal dele agora vence em 24 horas.
- **PC:** nada a configurar.
- **Blink:** `npm run casa -- blink`, com e-mail e senha da Blink e o **código** que ela manda por SMS ou e-mail. A senha não é salva; o bot guarda só o acesso e renova sozinho. A Blink não tem API oficial: o bot usa o mesmo caminho do app (como o blinkpy do Home Assistant). Se a Blink mudar o login, pode parar até atualizarmos.
- **Carro Hyundai (Bluelink dos EUA):** ponha no `.env` o login do app Bluelink (`BLUELINK_USUARIO`, `BLUELINK_SENHA`) e o PIN de 4 dígitos (`BLUELINK_PIN`) e reabra o bot. Usa a biblioteca não oficial [bluelinky](https://github.com/Hacksore/bluelinky), o mesmo caminho do app; a Hyundai pode mudar e parar até atualizarmos. A temperatura vai em °C (o bot converte para °F); o motor desliga sozinho em 10 min.
- `npm run casa` mostra o que já está configurado. As chaves ficam em `bot/casa.json` (fora do GitHub; não mande para ninguém).

### Painel Sexta-feira (iPad)

O bot conversa com o [painel Sexta-feira](https://github.com/wenderlui/sexta-feira), que roda no mesmo PC:

- **Recados do celular para o iPad:** `!painel comprar leite`, `!painel https://link…`, uma **foto com a legenda `!painel`** (ou respondendo uma foto com `!painel`), ou escreva normal: _manda pro painel: dentista quinta 15h_. Aparece na hora no iPad. Só para os donos (`CASA_NUMEROS`).
- **Dados para o painel:** o painel lê do bot o **carro** (último estado que o carro mandou, sem acordar o carro nem gastar a cota da Hyundai), as **câmeras Blink** (última foto de cada uma, foto nova quando você toca, armar e desarmar) e o **valor das coleções** de Pokémon e Lorcana do app (`fichario_state`).

Configurar: no `.env` ponha `SEXTA_TOKEN` (o painel mostra em **Ajustes › RECADOS**), invente uma senha longa para `PAINEL_TOKEN` e ponha a mesma no painel em **Ajustes › CONEXÕES › Bot do WhatsApp**, e `PAINEL_USUARIO` com o seu usuário do app. Para Lorcana, `LORCANA_SUPABASE_URL` e `LORCANA_SUPABASE_SERVICE_ROLE_KEY` do projeto do Fichário Lorcana. A ponte só escuta em `127.0.0.1:8787` (nada sai do PC).

### Câmeras Blink sem plano ("vigia")

Sem o plano pago, a Blink não guarda os vídeos na nuvem. Com um **Sync Module 2 com pen drive**, ela grava os vídeos de movimento no pen drive, e o bot:
1. a cada `CAMERA_VIGIA_MIN` minutos (padrão 5) vê se tem vídeo novo;
2. copia para o PC (`CAMERA_PASTA`, padrão `bot/cameras/AAAA-MM-DD/`);
3. manda no privado dos donos uma foto do vídeo: "Movimento: Garagem · 14:32";
4. opcional, `CAMERA_IA=1`: o Claude Haiku olha a foto e diz se tem pessoa (~US$ 0,0006 por vídeo, menos de R$ 1 por mês com 50 vídeos por dia). Com `CAMERA_SO_PESSOAS=1` ele só avisa quando tem gente.

As câmeras só gravam quando o sistema está **armado** (`!cam armar`). Sem o Sync Module 2 com pen drive, a vigia não tem de onde tirar os vídeos (o bot avisa isso uma vez no console); `!cam foto` continua funcionando.

## Como configurar no Windows (no seu PC)

> ⚠️ Use um **número separado** só para o bot (por exemplo, um chip no WhatsApp Business). Ele usa uma biblioteca não oficial (Baileys), porque a API oficial do WhatsApp não funciona em grupos de amigos. Existe risco de o número ser banido — nunca use o seu número pessoal.

1. **Instale o Node.js**: baixe a versão **LTS** em https://nodejs.org e instale (Avançar, Avançar, Concluir).
2. **Baixe o projeto**: em https://github.com/wenderlui/fichario-tcg clique em **Code › Download ZIP** e extraia, por exemplo em `C:\fichario-tcg`.
3. **Pegue as chaves:**
   - **Supabase**: em https://supabase.com/dashboard/project/jvqqomtyhastgeqwlgvr/settings/api-keys copie a **secret key** (`sb_secret_...`) ou, nas chaves antigas, a **service_role**. Ela é de administrador: só vai no `.env` do bot, nunca no app, no site ou numa mensagem.
   - **Claude** (opcional, para foto e conversa livre): em https://console.anthropic.com crie uma conta, coloque crédito em **Billing** e crie uma chave em **API Keys** (`sk-ant-...`). Sem ela, o bot funciona no modo grátis.
4. **Abra a pasta `bot`** e dê dois cliques em **`iniciar-bot.bat`**. Na primeira vez ele cria o arquivo `.env` e abre no Bloco de Notas. Preencha:
   - `SUPABASE_SERVICE_ROLE_KEY` = a chave secreta do Supabase
   - `ANTHROPIC_API_KEY` = a chave do Claude (ou deixe vazio para o modo grátis)
   - (`SUPABASE_URL` e `SITE_URL` já vêm preenchidos)
   Salve e feche.
5. **Dê dois cliques em `iniciar-bot.bat` de novo.** Ele instala o bot e mostra um **QR code**.
6. **Conecte o WhatsApp do bot**: no celular com o número do bot, abra o **WhatsApp Business › ⋮ › Aparelhos conectados › Conectar um aparelho** e escaneie o QR.
   Se o QR aparecer quebrado na tela, feche a janela, ponha `PAIRING_NUMBER=` com o número do bot (só dígitos, com o código do país) no `.env` e rode de novo: vai aparecer um código de 8 letras para digitar em **Conectar com número de telefone**.
7. **Adicione o número do bot no grupo** e mande `!grupo`. Copie o id que ele responder (termina em `@g.us`) para `GROUP_IDS` e `NOTIFY_GROUP_ID` no `.env`. Feche a janela do bot e abra o `iniciar-bot.bat` de novo.

Pronto: mande `!ajuda` ou _bot, oi_ no grupo.

**Para ele ligar junto com o PC:** aperte **Win + R**, digite `shell:startup`, Enter, e crie ali um atalho para o `iniciar-bot.bat`. Em **Configurações › Sistema › Energia**, deixe o PC **nunca suspender** quando estiver na tomada.
Se o bot cair, a janela liga ele de novo sozinha em 10 segundos. O celular com o número do bot precisa entrar na internet pelo menos a cada 14 dias, senão o WhatsApp desconecta o bot.

**Testar sem WhatsApp** (no Prompt de Comando, dentro da pasta `bot`): `npm run teste -- "!carta pikachu 25"` ou `npm run teste -- "quanto vale um charizard ex?"`.

## Como configurar no Linux ou Mac

1. Pegue as chaves como no passo 3 acima.
2. Configure:
   ```bash
   cd bot
   cp .env.example .env   # preencha as chaves
   npm install
   npm start
   ```
3. Escaneie o QR que aparece no terminal com o WhatsApp do número do bot (**Aparelhos conectados › Conectar um aparelho**).
   Em servidor sem tela, preencha `PAIRING_NUMBER` no `.env` e use o código de 8 dígitos que aparece no log.
4. Adicione o número do bot no grupo e mande `!grupo`. Copie o id (termina em `@g.us`) para `GROUP_IDS` e `NOTIFY_GROUP_ID` no `.env` e reinicie.

Testes do bot: `npm test`.

## Deixar o bot ligado 24h

- **Railway** (~$5/mês): crie um serviço a partir deste repositório com **Root Directory** = `bot`, coloque as variáveis do `.env` e adicione um **Volume** montado em `/data` com `AUTH_DIR=/data/auth` (senão o bot perde a conexão a cada deploy).
- **PC ou notebook velho em casa**: `npm install -g pm2 && pm2 start src/index.js --name fichario-bot && pm2 save`.
