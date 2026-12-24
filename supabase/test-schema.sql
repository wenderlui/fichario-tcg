-- Teste local do schema.sql num Postgres comum, simulando o que o Supabase oferece
-- (esquema auth, função auth.uid() e o papel "authenticated").
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/test-schema.sql  (num banco vazio)
\set QUIET on
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}',
  email_confirmed_at timestamptz default now()
);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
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
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \gset
insert into public.fichario_state (user_id, state) values (auth.uid(), '{"owned":{}}');
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \gset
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
-- Trocas: as regras que o app e o site usam.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \gset
insert into public.trade_cards (owner_id, card_id, name, price_usd) values (auth.uid(), 'sv03.5-199', 'Charizard ex', 240.5);
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \gset
insert into public.trade_cards (owner_id, card_id, name, price_usd) values (auth.uid(), 'sv03.5-6', 'Charmander', 0.3);
do $$
declare wanted bigint; offered bigint; rid bigint;
begin
  select id into wanted from public.trade_cards where name = 'Charizard ex';
  select id into offered from public.trade_cards where name = 'Charmander';
  assert (select count(*) from public.trade_cards) = 2, 'todo mundo logado vê as cartas de troca';
  begin
    insert into public.trade_cards (owner_id, card_id, name) values ('11111111-1111-1111-1111-111111111111', 'x', 'Falsa');
    assert false, 'não pode pôr carta em nome de outra pessoa';
  exception when insufficient_privilege then null;
  end;
  update public.trade_cards set price_usd = 1 where id = wanted;
  assert not found, 'não pode mudar a carta de outra pessoa';
  begin
    insert into public.trade_requests (from_user, to_user, wanted_card_id) values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', offered);
    assert false, 'não pode pedir em nome de outra pessoa';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.trade_requests (from_user, to_user, wanted_card_id, status) values (auth.uid(), '11111111-1111-1111-1111-111111111111', wanted, 'aceita');
    assert false, 'pedido novo não pode nascer aceito';
  exception when insufficient_privilege then null;
  end;
  insert into public.trade_requests (from_user, to_user, wanted_card_id, offered_card_id, message)
    values (auth.uid(), '11111111-1111-1111-1111-111111111111', wanted, offered, 'Topa?') returning id into rid;
  begin
    update public.trade_requests set status = 'aceita' where id = rid;
    assert false, 'quem pediu não pode aceitar o próprio pedido';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.trade_requests set wanted_card_id = offered where id = rid;
    assert false, 'não pode trocar a carta de um pedido já feito';
  exception when insufficient_privilege then null;
  end;
  update public.profiles set whatsapp = '5511900000000' where id = '11111111-1111-1111-1111-111111111111';
  assert not found, 'não pode mudar o WhatsApp de outra pessoa';
  update public.profiles set whatsapp = '5511988887777' where id = auth.uid();
  assert found, 'muda o próprio WhatsApp';
  raise notice 'ok: pedir troca e regras de quem pede';
end $$;

select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false) \gset
do $$
begin
  assert (select count(*) from public.trade_requests) = 0, 'quem não participa não vê o pedido';
  update public.trade_requests set status = 'cancelada';
  assert not found, 'quem não participa não mexe no pedido';
  raise notice 'ok: pedido invisível para quem não participa';
end $$;

select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \gset
do $$
declare rid bigint;
begin
  select id into rid from public.trade_requests;
  assert rid is not null, 'quem recebe vê o pedido';
  -- O app busca o pedido com as cartas e os perfis juntos, pelos nomes destas chaves.
  assert (select count(*) from pg_constraint where conname in ('trade_requests_from_user_fkey', 'trade_requests_to_user_fkey',
    'trade_requests_wanted_card_id_fkey', 'trade_requests_offered_card_id_fkey')) = 4, 'nomes das chaves estrangeiras usados pelo app';
  begin
    update public.trade_requests set status = 'cancelada' where id = rid;
    assert false, 'quem recebe recusa, não cancela';
  exception when insufficient_privilege then null;
  end;
  update public.trade_requests set status = 'aceita' where id = rid;
  assert (select status from public.trade_requests where id = rid) = 'aceita', 'quem recebe aceita';
  begin
    update public.trade_requests set status = 'recusada' where id = rid;
    assert false, 'pedido aceito não volta atrás';
  exception when insufficient_privilege then null;
  end;
  delete from public.trade_cards where name = 'Charizard ex';
  assert (select count(*) from public.trade_requests) = 0, 'tirar a carta apaga os pedidos dela';
  raise notice 'ok: aceitar, regras de status e carta removida';
end $$;
reset role;

-- O bot (service_role, sem usuário) só marca o que já avisou no grupo.
select set_config('request.jwt.claim.sub', '', false) \gset
do $$
declare rid bigint;
begin
  insert into public.trade_cards (owner_id, card_id, name) values ('11111111-1111-1111-1111-111111111111', 'base1-4', 'Charizard') ;
  insert into public.trade_requests (from_user, to_user, wanted_card_id)
    values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', (select id from public.trade_cards where card_id = 'base1-4')) returning id into rid;
  update public.trade_requests set notified_status = 'pendente' where id = rid;
  assert (select notified_status from public.trade_requests where id = rid) = 'pendente', 'bot marca o aviso';
  raise notice 'ok: bot marca os avisos';
end $$;

-- Quem pediu tira a carta que tinha oferecido: o pedido continua, sem a oferta.
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false) \gset
insert into public.trade_cards (owner_id, card_id, name) values (auth.uid(), 'sv03.5-25', 'Pikachu');
update public.trade_requests set status = 'cancelada' where status = 'pendente';
insert into public.trade_requests (from_user, to_user, wanted_card_id, offered_card_id)
  values (auth.uid(), '11111111-1111-1111-1111-111111111111', (select id from public.trade_cards where card_id = 'base1-4'),
          (select id from public.trade_cards where card_id = 'sv03.5-25'));
delete from public.trade_cards where card_id = 'sv03.5-25';
do $$
begin
  assert (select offered_card_id from public.trade_requests where status = 'pendente') is null, 'oferta sai do pedido';
  raise notice 'ok: tirar a carta oferecida não quebra o pedido';
end $$;
reset role;
-- Travas novas: pedido forjado, duplicado, excesso, textos gigantes e cadastro tolerante.
insert into auth.users (id, email, raw_user_meta_data) values
  ('44444444-4444-4444-4444-444444444444', 'dani@exemplo.com', ('{"username":"dani","whatsapp":"123","full_name":"' || repeat('D', 80) || '"}')::jsonb);
do $$
begin
  assert (select whatsapp from public.profiles where id = '44444444-4444-4444-4444-444444444444') is null, 'WhatsApp inválido não trava o cadastro';
  assert (select char_length(display_name) from public.profiles where id = '44444444-4444-4444-4444-444444444444') = 60, 'nome longo é cortado em 60';
  raise notice 'ok: cadastro tolerante (WhatsApp inválido e nome longo)';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \gset
insert into public.trade_cards (owner_id, card_id, name) values (auth.uid(), 'sv03.5-150', 'Mewtwo');
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false) \gset
insert into public.trade_cards (owner_id, card_id, name) values (auth.uid(), 'sv03.5-1', 'Bulbasaur');
do $$
declare mewtwo bigint; bulba bigint; pika bigint;
begin
  select id into mewtwo from public.trade_cards where card_id = 'sv03.5-150';
  select id into bulba from public.trade_cards where card_id = 'sv03.5-1';
  select id into pika from public.trade_cards where card_id = 'base1-4';
  begin
    insert into public.trade_requests (from_user, to_user, wanted_card_id) values (auth.uid(), '22222222-2222-2222-2222-222222222222', mewtwo);
    assert false, 'pedido para a pessoa errada (a carta é de outra)';
  exception when raise_exception then null;
  end;
  begin
    insert into public.trade_requests (from_user, to_user, wanted_card_id) values (auth.uid(), auth.uid(), bulba);
    assert false, 'pedir a própria carta';
  exception when raise_exception then null;
  end;
  begin
    insert into public.trade_requests (from_user, to_user, wanted_card_id, offered_card_id) values (auth.uid(), '11111111-1111-1111-1111-111111111111', mewtwo, pika);
    assert false, 'oferecer carta que não é sua';
  exception when raise_exception then null;
  end;
  begin
    insert into public.trade_requests (from_user, to_user, wanted_card_id, message) values (auth.uid(), '11111111-1111-1111-1111-111111111111', mewtwo, repeat('x', 501));
    assert false, 'mensagem gigante';
  exception when check_violation then null;
  end;
  insert into public.trade_requests (from_user, to_user, wanted_card_id, offered_card_id, message)
    values (auth.uid(), '11111111-1111-1111-1111-111111111111', mewtwo, bulba, 'Troca justa?');
  begin
    insert into public.trade_requests (from_user, to_user, wanted_card_id) values (auth.uid(), '11111111-1111-1111-1111-111111111111', mewtwo);
    assert false, 'pedido pendente repetido';
  exception when unique_violation then null;
  end;
  begin
    insert into public.trade_cards (owner_id, card_id, name) values (auth.uid(), 'x', repeat('N', 121));
    assert false, 'nome de carta gigante';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set whatsapp = '12ab' where id = auth.uid();
    assert false, 'WhatsApp com letras';
  exception when check_violation then null;
  end;
  raise notice 'ok: pedido forjado, repetido, mensagem e textos gigantes barrados';
end $$;

-- Depois de cancelar, dá para pedir a mesma carta de novo
update public.trade_requests set status = 'cancelada' where from_user = auth.uid() and status = 'pendente';
insert into public.trade_requests (from_user, to_user, wanted_card_id)
  values (auth.uid(), '11111111-1111-1111-1111-111111111111', (select id from public.trade_cards where card_id = 'sv03.5-150'));
reset role;

-- No máximo 30 pedidos esperando resposta por pessoa
insert into public.trade_cards (owner_id, card_id, name)
  select '11111111-1111-1111-1111-111111111111', 'lote-' || i, 'Carta ' || i from generate_series(1, 30) i;
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false) \gset
do $$
declare c record; n int := 0;
begin
  for c in select id from public.trade_cards where card_id like 'lote-%' order by id loop
    begin
      insert into public.trade_requests (from_user, to_user, wanted_card_id) values (auth.uid(), '11111111-1111-1111-1111-111111111111', c.id);
      n := n + 1;
    exception when raise_exception then
      assert n = 29, 'limite deveria parar no 30º pendente (já havia 1), parou em ' || n;
      raise notice 'ok: limite de 30 pedidos pendentes por pessoa';
      return;
    end;
  end loop;
  assert false, 'passou do limite de 30 pedidos pendentes';
end $$;
reset role;
-- WhatsApp: ninguém baixa o número dos outros; só quem tem troca aceita recebe o contato.
insert into auth.users (id, email, raw_user_meta_data) values
  ('55555555-5555-5555-5555-555555555555', 'eva@exemplo.com', '{"username":"eva","whatsapp":"+1 978 555 0101"}');
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('66666666-6666-6666-6666-666666666666', 'falso@exemplo.com', '{"username":"falso"}', null);
do $$
begin
  assert (select count(*) from public.profiles where whatsapp is not null) = 0, 'profiles não guarda mais WhatsApp';
  assert (select whatsapp from public.profile_contacts where user_id = '55555555-5555-5555-5555-555555555555') = '19785550101', 'número do cadastro foi para os contatos';
  assert (select whatsapp from public.profile_contacts where user_id = '22222222-2222-2222-2222-222222222222') = '5511988887777', 'número salvo pelo perfil foi para os contatos';
  raise notice 'ok: WhatsApp fora de profiles';
end $$;

set role authenticated;
-- Conta nova sem troca nenhuma (o caso do estranho que se cadastra só para baixar números).
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false) \gset
do $$
begin
  assert (select count(*) from public.profiles) > 1, 'continua vendo a galera';
  assert (select count(*) from public.profiles where whatsapp is not null) = 0, 'não vê WhatsApp nos perfis';
  assert (select count(*) from public.profile_contacts) = 0, 'não lê a tabela de contatos dos outros';
  assert (select count(*) from public.contatos_das_trocas()) = 0, 'sem troca aceita, nenhum contato';
  begin
    insert into public.profile_contacts (user_id, whatsapp) values ('22222222-2222-2222-2222-222222222222', '5511900000000');
    assert false, 'não grava contato de outra pessoa';
  exception when insufficient_privilege then null;
  end;
  perform public.salvar_whatsapp('(17) 99999-0000');
  assert public.meu_whatsapp() = '17999990000', 'salva e lê o próprio número';
  assert (select count(*) from public.profile_contacts) = 1, 'vê só o próprio contato';
  perform public.salvar_whatsapp('');
  assert public.meu_whatsapp() is null, 'apaga o próprio número';
  raise notice 'ok: estranho não baixa números';
end $$;

-- Troca aceita entre 5 (Eva) e 1 (Wender): só os dois veem o número um do outro.
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false) \gset
insert into public.trade_requests (from_user, to_user, wanted_card_id)
  values (auth.uid(), '11111111-1111-1111-1111-111111111111', (select id from public.trade_cards where card_id = 'base1-4'));
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \gset
do $$
begin
  assert (select count(*) from public.contatos_das_trocas()) = 0, 'pedido pendente ainda não mostra o número';
  update public.trade_requests set status = 'aceita' where from_user = '55555555-5555-5555-5555-555555555555';
  assert (select whatsapp from public.contatos_das_trocas() where user_id = '55555555-5555-5555-5555-555555555555') = '19785550101', 'troca aceita mostra o número';
  assert (select count(*) from public.contatos_das_trocas()) = 1, 'só o número de quem tem troca aceita';
  raise notice 'ok: contato só com troca aceita';
end $$;

-- E-mail não confirmado: não vê nada da galera nem pede troca.
select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', false) \gset
do $$
begin
  assert (select count(*) from public.profiles) = 0, 'sem e-mail confirmado não vê perfis';
  assert (select count(*) from public.trade_cards) = 0, 'sem e-mail confirmado não vê cartas';
  begin
    insert into public.trade_cards (owner_id, card_id, name) values (auth.uid(), 'x', 'Falsa');
    assert false, 'sem e-mail confirmado não põe carta';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: e-mail não confirmado fica de fora';
end $$;
reset role;
\echo TUDO OK
