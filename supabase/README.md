# Banco de dados (Supabase)

O site, o app e o bot usam o mesmo banco. Tudo fica em `schema.sql`, que pode ser rodado mais de uma vez.

| Tabela | O que guarda |
|---|---|
| `profiles` | Perfil de cada pessoa (usuário e nome). Criado sozinho no cadastro. |
| `profile_contacts` | O WhatsApp de cada pessoa. Só o dono lê; quem tem troca **aceita** com ela recebe o número pela função `contatos_das_trocas()`. |
| `trade_cards` | Cartas que cada um pôs para troca. |
| `trade_requests` | Pedidos de troca. Só quem participa vê. Quem recebe aceita ou recusa, quem pediu cancela. |
| `fichario_state` | A coleção do app de cada pessoa. Só o dono vê. |

## Como configurar

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Abra **SQL Editor**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Authentication > Sign In / Providers > Email**, deixe **Confirm email** LIGADO. Sem isso o Supabase dá qualquer e-mail como confirmado, e qualquer pessoa cria uma conta falsa pela API para ver a galera. Quem entra com Google já chega confirmado. Em **Authentication > URL Configuration**, ponha o endereço do app em **Site URL** (para o link do e-mail de confirmação abrir o app). Se o app só usa Google, dá também para desligar o provedor Email.
4. Em **Project Settings > API**, anote: `Project URL`, a chave `anon` e a chave `service_role`.

Quando mudar alguma coisa, rode de novo o `schema.sql` inteiro no SQL Editor.

Regras importantes:
- Só conta com e-mail confirmado vê perfis, cartas e pedidos (função `email_confirmado()`).
- O WhatsApp nunca fica em `profiles`: o banco move qualquer número gravado lá para `profile_contacts` (versões antigas do app continuam funcionando, só não mostram o número).

## Teste

Num Postgres vazio (16 ou mais novo):

```bash
psql -v ON_ERROR_STOP=1 -f test-schema.sql
```

Ele simula o Supabase, roda o schema duas vezes e confere com vários usuários quem pode ver e mudar cada coisa (inclusive que uma conta nova não consegue baixar o WhatsApp de ninguém). No fim aparece `TUDO OK`.
