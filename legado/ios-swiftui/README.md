# App para iPhone em SwiftUI (versão antiga)

> **Esta é a primeira versão do app, só para iPhone.** O app principal agora é o de [`app/`](../../app), que faz web, iPhone e Android com um só código e usa o mesmo banco do site.
> Esta pasta fica guardada como referência. Os testes dela continuam rodando no CI. Para rodar os comandos abaixo, entre nesta pasta antes (`cd legado/ios-swiftui`).

Fichário inteligente de cartas **Pokémon TCG** para iPhone, com visual de Pokédex.
Você escaneia uma carta, ela entra no álbum da coleção certa, o app mostra quanto a coleção vale
e onde comprar o que falta. A IA (Claude) identifica as cartas pela foto e personaliza o app
conforme você pede, sempre com prévia e Desfazer.

O protótipo navegável que serviu de base está em [`docs/prototipos/prototipo.html`](../../docs/prototipos/prototipo.html).

## O que o app faz

| Aba | O que tem |
|---|---|
| **Álbum** | Valor da coleção num visor de LCD, cartas que mais valem, coleções como fichário de 3×3 ou 4×4 bolsos, álbuns inteligentes, meta e carta em destaque. **Editar** tira (−) ou põe (+) cartas e coleções. |
| **Escanear** (Pokébola) | Foto pela câmera ou da galeria. O Claude lê nome, número e coleção, e o app acha a carta no catálogo. **Modo lote** para várias cartas. Coleção nova é criada sozinha; carta fora do catálogo vira uma **coleção personalizada** marcada como "não verificada". |
| **Preços** | Busca qualquer carta. Preço de mercado da TCGplayer (US$) com data, Cardmarket (€), tabela por estado e links para TCGplayer, eBay, PriceCharting e Cardmarket. Com "preços do Brasil" ligado: R$, Liga Pokémon e Mercado Livre. |
| **Trocas** | Lista de desejos, repetidas e o que falta, com botão para mandar a lista a um amigo. |
| **Perfil** | Login com **Google, Apple ou e-mail**, sincronização na nuvem, personalização com IA, versões anteriores, preços do Brasil, estado e idioma padrão, chave do Claude, exportar CSV, apagar dados e excluir conta. |

Toda carta pode ser **editada** (estado NM/LP/MP/HP/DMG, variante Normal/Holo/Reverse/1ª edição,
graduação PSA/CGC, idioma, quantidade) e **removida**, com Desfazer.

### Personalizar com IA
Você escreve, por exemplo, "comece pela lista de desejos e deixe tudo azul". O app mostra
**o que vai mudar** e só aplica quando você toca em Aplicar. A IA não mexe no código do app:
ela escolhe entre ações prontas (ordem dos blocos da tela de início, cor pelo tipo de energia,
fichário 3×3 ou 4×4, preços em R$, álbuns inteligentes, meta, carta em destaque, nome).
Pedidos que não cabem viram **sugestões anotadas**. As últimas 10 versões ficam salvas.
Sem a chave do Claude, uma leitura simples no próprio aparelho entende os pedidos mais comuns.

## Estrutura

```
Core/    Lógica sem iPhone (modelos, preços, catálogo, coleção, personalização, cliente do Claude).
         Testada com `swift test`, inclusive em Linux.
App/     Telas em SwiftUI e serviços do iPhone (Firebase Auth, Firestore, câmera, Keychain).
Tests/   Testes do Core, com uma resposta real da API de cartas.
project.yml       Projeto do Xcode (XcodeGen).
firestore.rules   Regras de segurança do banco: cada pessoa só acessa a própria coleção.
```

Fontes de dados:
- **Catálogo, imagens e preços:** [pokemontcg.io](https://pokemontcg.io) (API v2). A API às vezes
  responde 500/502, então o app repete a chamada automaticamente.
- **IA:** API de Mensagens do Claude (modelo `claude-opus-5-5`), chamada por HTTP, com resposta em
  JSON validado por esquema e nova tentativa automática em outro modelo se este recusar.

## Como rodar

### 1. Testes da lógica (qualquer computador com Swift 5.9+)
```bash
swift test
```

### 2. App no iPhone (precisa de um Mac com Xcode 16)
```bash
brew install xcodegen
xcodegen generate
open FicharioTCG.xcodeproj
```
No Xcode, em **Signing & Capabilities**, escolha o seu time (ou preencha `DEVELOPMENT_TEAM` no
`project.yml`) e rode no iPhone. Sem os passos abaixo o app já abre e funciona **sem conta**,
com a coleção salva no aparelho.

### 3. Firebase (login e nuvem)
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

### 4. Claude (scan e personalização)
- **Para testar:** crie uma chave em [platform.claude.com](https://platform.claude.com) e cole
  em **Perfil › Inteligência artificial**. Ela fica no Keychain do iPhone, nunca no código.
- **Para publicar na App Store:** não coloque a chave no app. Crie um servidor (por exemplo, uma
  Cloud Function do Firebase) que recebe o pedido, confere o token de login do usuário e chama a
  API do Claude com a sua chave. Coloque o endereço em `CLAUDE_PROXY_URL` no `project.yml`.
  O app então manda o token do Firebase no cabeçalho `Authorization` e não pede chave.

### 5. Opcional: chave da pokemontcg.io
Sem chave a API funciona com limite menor. Para aumentar, crie uma chave gratuita no site e
coloque em `POKEMON_TCG_API_KEY` no `project.yml`.

## Teste automático no GitHub
O workflow [`.github/workflows/testes.yml`](../../.github/workflows/testes.yml) roda os testes do Core
em Linux e compila o app iOS num Mac a cada envio.

## Avisos
Pokémon é marca da Nintendo, Creatures e Game Freak. Este app não é oficial nem afiliado.
Os preços vêm das fontes informadas e servem de referência; preços por estado (LP, MP...) e de
cartas graduadas são estimativas sobre o preço NM, e o app mostra isso na tela.
