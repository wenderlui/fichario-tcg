# Banco de dados (Supabase)

O site, o app e o bot usam o mesmo banco. Tudo fica em `schema.sql`, que pode ser rodado mais de uma vez.

| Tabela | O que guarda |
|---|---|
| `profiles` | Perfil de cada pessoa (usuário, nome, WhatsApp). Criado sozinho no cadastro. |
| `trade_cards` | Cartas que cada um pôs para troca. |
| `trade_requests` | Pedidos de troca. Só quem participa vê. Quem recebe aceita ou recusa, quem pediu cancela. |
| `fichario_state` | A coleção do app de cada pessoa. Só o dono vê. |

## Como configurar

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Abra **SQL Editor**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Authentication > Sign In / Providers > Email**, desligue **Confirm email** (assim os amigos entram direto, sem precisar confirmar por e-mail).
4. Em **Project Settings > API**, anote: `Project URL`, a chave `anon` e a chave `service_role`.

Quando mudar alguma coisa, rode de novo o `schema.sql` inteiro no SQL Editor.

## Teste

Num Postgres vazio (16 ou mais novo):

```bash
psql -v ON_ERROR_STOP=1 -f test-schema.sql
```

Ele simula o Supabase, roda o schema duas vezes e confere com três usuários quem pode ver e mudar cada coisa. No fim aparece `TUDO OK`.
