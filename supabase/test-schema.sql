-- Teste local do schema.sql num Postgres comum, simulando o que o Supabase oferece
-- (esquema auth, função auth.uid() e o papel "authenticated").
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/test-schema.sql  (num banco vazio)
\set QUIET on
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'
);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
grant usage on schema public, auth to authenticated;

\ir schema.sql
-- Rodar de novo precisa funcionar (idempotente).
\ir schema.sql
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Cadastro pelo site (com username) e pelo app com Google (sem username).
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'wender@exemplo.com', '{"username":"Wender","display_name":"Wender"}'),
  ('22222222-2222-2222-2222-222222222222', 'Ana.Maria+tcg@gmail.com', '{"full_name":"Ana Maria"}'),
  ('33333333-3333-3333-3333-333333333333', null, '{}');

do $$
declare u text; n text;
begin
  select username, display_name into u, n from public.profiles where id = '11111111-1111-1111-1111-111111111111';
  assert u = 'wender' and n = 'Wender', 'cadastro do site: ' || u;
  select username, display_name into u, n from public.profiles where id = '22222222-2222-2222-2222-222222222222';
  assert u ~ '^anamariatcg_[0-9a-f]{6}$' and n = 'Ana Maria', 'cadastro com Google: ' || u || ' / ' || n;
  select username into u from public.profiles where id = '33333333-3333-3333-3333-333333333333';
  assert u ~ '^treinador_[0-9a-f]{6}$', 'cadastro sem e-mail: ' || u;
  raise notice 'ok: perfis criados (%), username gerado: %', (select count(*) from public.profiles), u;
end $$;

-- Regras de acesso: cada um só vê e grava o próprio fichário.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.fichario_state (user_id, state) values (auth.uid(), '{"owned":{}}');
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
insert into public.fichario_state (user_id, state) values (auth.uid(), '{"owned":{"x":1}}');
do $$
begin
  assert (select count(*) from public.fichario_state) = 1, 'deveria ver só o próprio fichário';
  update public.fichario_state set state = '{"hack":true}' where user_id = '11111111-1111-1111-1111-111111111111';
  assert not found, 'não pode mexer no fichário de outra pessoa';
  begin
    insert into public.fichario_state (user_id, state) values ('11111111-1111-1111-1111-111111111111', '{}');
    assert false, 'não pode criar fichário em nome de outra pessoa';
  exception when insufficient_privilege or unique_violation then null;
  end;
  update public.fichario_state set state = '{"owned":{"y":2}}' where user_id = auth.uid();
  assert found, 'edita o próprio fichário';
  raise notice 'ok: regras de acesso do fichário';
end $$;
reset role;
\echo TUDO OK
