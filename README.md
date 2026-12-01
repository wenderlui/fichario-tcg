# Fichário TCG

Fichário de cartas **Pokémon TCG** para um grupo de amigos: escaneie suas cartas, monte o álbum por coleção, veja quanto vale e troque com a galera.

**Testar agora no navegador:** https://wenderlui.github.io/fichario-tcg/app/

## O que tem aqui

```
fichario-tcg/
├── app/        App Fichário TCG: web, iPhone e Android (Expo)
├── web/        Site de trocas (Next.js, na Vercel)
├── bot/        Bot do WhatsApp do grupo, o "plus" do app
├── supabase/   Banco de dados que os três usam (schema e teste)
├── docs/       Páginas do GitHub Pages: início, app/ (versão web) e prototipos/
└── legado/     Primeira versão do app, só para iPhone (SwiftUI)
```

Cada pasta tem um README com o passo a passo:

| Pasta | Para quê | Passo a passo |
|---|---|---|
| `app/` | Álbum, preços, escanear com o Claude, trocas e perfil | [app/README.md](app/README.md) |
| `web/` | Cadastrar cartas para troca e pedir trocas pelo computador | [web/README.md](web/README.md) |
| `bot/` | Preço e "quem tem" no grupo, aviso de cada pedido de troca | [bot/README.md](bot/README.md) |
| `supabase/` | Contas, cartas para troca, pedidos e a coleção de cada um | [supabase/README.md](supabase/README.md) |

## Ordem para colocar no ar

1. **Banco**: crie o projeto no Supabase e rode o `schema.sql` ([supabase/README.md](supabase/README.md)).
2. **Site**: publique a pasta `web` na Vercel ([web/README.md](web/README.md)).
3. **App**: preencha o `app/.env` com a URL e a chave anon do Supabase ([app/README.md](app/README.md)).
4. **Bot** (opcional): ligue o bot num chip separado ([bot/README.md](bot/README.md)).

Os preços vêm da [TCGdex](https://tcgdex.dev) (grátis, sem chave): TCGplayer em dólar e Cardmarket em euro. O Claude (para escanear e personalizar) usa a chave de cada pessoa, salva só no aparelho dela.

## Como funciona

- **Site** → Next.js 15 + Supabase Auth. O banco tem regras (RLS): todo mundo logado vê perfis e cartas; cada um só mexe nas próprias cartas; pedidos de troca só aparecem para quem participa.
- **App** → Expo (React Native) com o mesmo Supabase do site (chave anon e RLS). A coleção fica no aparelho e, com conta, também na tabela `fichario_state`.
- **Bot** → lê o mesmo banco com a chave `service_role`. A cada 30s procura pedidos novos ou aceitos e avisa no grupo.
- **Foto** → o bot baixa a imagem, o Claude lê nome e número da carta, e o bot busca o preço na TCGdex.

## Testes

O CI ([`.github/workflows/testes.yml`](.github/workflows/testes.yml)) roda a cada envio:

- **App**: testes, tipos, lint, compilação para web, Android e iPhone, e uma troca inteira no navegador.
- **Banco**: o schema e as regras de acesso num Postgres 16.
- **Legado**: testes do app SwiftUI e compilação no Mac.

---

Pokémon é marca da Nintendo, Creatures e Game Freak. Este projeto não é oficial nem afiliado.
