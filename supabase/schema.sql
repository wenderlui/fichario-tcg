-- Fichário TCG — esquema do banco (Supabase / Postgres)
-- Rode este arquivo inteiro no SQL Editor do Supabase.

-- ============ PERFIS ============
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null,
  whatsapp text,                -- opcional, só números com DDI (ex: 15085551234)
  created_at timestamptz not null default now()
);

-- Cria o perfil automaticamente quando alguém se cadastra no site
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Quem entra com Google ou Apple (pelo app) não escolhe username no cadastro:
  -- geramos um a partir do e-mail, que a pessoa pode trocar depois.
  insert into public.profiles (id, username, display_name, whatsapp)
  values (
    new.id,
    coalesce(
      lower(new.raw_user_meta_data ->> 'username'),
      left(coalesce(nullif(regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9_]', '', 'g'), ''), 'treinador'), 13)
        || '_' || substr(md5(new.id::text), 1, 6)
    ),
    left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Treinador'
    ), 60),
    -- WhatsApp fora do padrão (só dígitos, 8 a 15) não trava o cadastro: fica vazio
    case when regexp_replace(coalesce(new.raw_user_meta_data ->> 'whatsapp', ''), '\D', '', 'g') ~ '^[0-9]{8,15}$'
      then regexp_replace(new.raw_user_meta_data ->> 'whatsapp', '\D', '', 'g') end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ CARTAS PARA TROCA ============
create table if not exists public.trade_cards (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  card_id text not null,          -- id da carta na TCGdex (ex: swsh3-136)
  name text not null,
  number text,
  set_name text,
  rarity text,
  image text,
  price_usd numeric(10, 2),       -- preço de mercado (TCGplayer) quando foi adicionada
  condition text not null default 'NM'
    check (condition in ('NM', 'LP', 'MP', 'HP', 'DMG')),
  quantity int not null default 1 check (quantity > 0),
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists trade_cards_owner_idx on public.trade_cards (owner_id);
create index if not exists trade_cards_name_idx on public.trade_cards (lower(name));
create index if not exists trade_cards_card_idx on public.trade_cards (card_id); -- "da sua lista de desejos" no app

-- ============ PEDIDOS DE TROCA ============
create table if not exists public.trade_requests (
  id bigint generated always as identity primary key,
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  wanted_card_id bigint not null references public.trade_cards (id) on delete cascade,
  offered_card_id bigint references public.trade_cards (id) on delete set null,
  message text,
  status text not null default 'pendente'
    check (status in ('pendente', 'aceita', 'recusada', 'cancelada')),
  notified_status text,           -- último status que o bot já avisou no grupo
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_user <> to_user)
);
create index if not exists trade_requests_to_idx on public.trade_requests (to_user);
create index if not exists trade_requests_from_idx on public.trade_requests (from_user);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trade_requests_touch on public.trade_requests;
create trigger trade_requests_touch
  before update on public.trade_requests
  for each row execute function public.touch_updated_at();

-- Quem pode mudar o quê num pedido: quem recebe aceita ou recusa, quem pediu cancela,
-- só enquanto está pendente, e o resto do pedido não muda. O bot (service_role, sem
-- usuário logado) passa direto, porque só marca o que já avisou no grupo.
create or replace function public.check_trade_request_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.from_user <> old.from_user or new.to_user <> old.to_user or new.wanted_card_id <> old.wanted_card_id
     or (new.offered_card_id is distinct from old.offered_card_id and new.offered_card_id is not null)
     or new.message is distinct from old.message or new.created_at <> old.created_at
     or new.notified_status is distinct from old.notified_status then
    raise exception 'Só o status do pedido pode mudar.' using errcode = '42501';
  end if;
  if new.status = old.status then
    return new;
  end if;
  if old.status <> 'pendente' then
    raise exception 'Este pedido já foi respondido.' using errcode = '42501';
  end if;
  if (new.status in ('aceita', 'recusada') and auth.uid() = old.to_user)
     or (new.status = 'cancelada' and auth.uid() = old.from_user) then
    return new;
  end if;
  raise exception 'Você não pode mudar este pedido para %.', new.status using errcode = '42501';
end;
$$;

drop trigger if exists trade_requests_check on public.trade_requests;
create trigger trade_requests_check
  before update on public.trade_requests
  for each row execute function public.check_trade_request_update();

-- Pedido novo: confere quem é quem. A carta pedida tem que ser de quem recebe, a carta oferecida
-- tem que ser de quem pede, ninguém pede a própria carta e cada pessoa tem no máximo 30 pedidos
-- esperando resposta (evita spam). O bot (sem usuário logado) não cria pedidos.
create or replace function public.check_trade_request_insert()
returns trigger language plpgsql set search_path = public as $$
declare dono uuid;
begin
  select owner_id into dono from public.trade_cards where id = new.wanted_card_id;
  if dono is null or dono <> new.to_user then
    raise exception 'A carta pedida não é de quem vai receber o pedido.' using errcode = 'P0001';
  end if;
  if new.from_user = new.to_user then
    raise exception 'Você não pode pedir a sua própria carta.' using errcode = 'P0001';
  end if;
  if new.offered_card_id is not null and not exists (
    select 1 from public.trade_cards where id = new.offered_card_id and owner_id = new.from_user) then
    raise exception 'Você só pode oferecer uma carta sua.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.trade_requests where from_user = new.from_user and status = 'pendente') >= 30 then
    raise exception 'Você já tem 30 pedidos esperando resposta. Espere alguns serem respondidos.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trade_requests_check_insert on public.trade_requests;
create trigger trade_requests_check_insert
  before insert on public.trade_requests
  for each row execute function public.check_trade_request_insert();

-- Um pedido pendente por carta e por pessoa (clicar duas vezes não duplica)
create unique index if not exists trade_requests_um_pendente
  on public.trade_requests (from_user, wanted_card_id) where status = 'pendente';

-- Limites de tamanho (protege a tela e o banco de textos gigantes). "not valid": valem para o que
-- entrar ou mudar daqui em diante, sem travar a instalação por algum dado antigo.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'trade_requests_message_tamanho') then
    alter table public.trade_requests add constraint trade_requests_message_tamanho check (char_length(message) <= 500) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'trade_cards_textos_tamanho') then
    alter table public.trade_cards add constraint trade_cards_textos_tamanho
      check (char_length(name) <= 120 and char_length(coalesce(notes, '')) <= 500 and char_length(card_id) <= 60 and quantity <= 999) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_textos_tamanho') then
    alter table public.profiles add constraint profiles_textos_tamanho
      check (char_length(display_name) between 1 and 60 and (whatsapp is null or whatsapp ~ '^[0-9]{8,15}$')) not valid;
  end if;
end $$;

-- ============ FICHÁRIO DO APP (coleção pessoal) ============
-- O app (web, iOS e Android) guarda aqui a coleção inteira de cada pessoa: cartas,
-- estado, variantes, desejos, álbuns inteligentes e personalização. É um documento JSON
-- por usuário, conferido pelo app ao ler. Só o dono lê e grava.
create table if not exists public.fichario_state (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  state jsonb not null,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  check (pg_column_size(state) < 900000)
);

drop trigger if exists fichario_state_touch on public.fichario_state;
create trigger fichario_state_touch
  before update on public.fichario_state
  for each row execute function public.touch_updated_at();

-- ============ REGRAS DE ACESSO (RLS) ============
alter table public.profiles enable row level security;
alter table public.trade_cards enable row level security;
alter table public.trade_requests enable row level security;
alter table public.fichario_state enable row level security;

drop policy if exists "ve o proprio fichario" on public.fichario_state;
create policy "ve o proprio fichario" on public.fichario_state
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "cria o proprio fichario" on public.fichario_state;
create policy "cria o proprio fichario" on public.fichario_state
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "edita o proprio fichario" on public.fichario_state;
create policy "edita o proprio fichario" on public.fichario_state
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "apaga o proprio fichario" on public.fichario_state;
create policy "apaga o proprio fichario" on public.fichario_state
  for delete to authenticated using (auth.uid() = user_id);

-- Só conta com e-mail confirmado vê e mexe nas trocas. Quem entra com Google já vem confirmado.
-- (No painel do Supabase: Authentication > Sign In / Providers > Email > "Confirm email" ligado;
-- sem isso o Supabase confirma qualquer e-mail sozinho e esta trava não segura ninguém.)
create or replace function public.email_confirmado()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select u.email_confirmed_at is not null from auth.users u where u.id = auth.uid()), false)
$$;
revoke execute on function public.email_confirmado() from public, anon;
grant execute on function public.email_confirmado() to authenticated;

-- Perfis e cartas de troca: quem está logado (com e-mail confirmado) vê; cada um edita só o seu.
-- O WhatsApp NÃO fica nos perfis: veja "CONTATOS" abaixo.
drop policy if exists "perfis visiveis" on public.profiles;
create policy "perfis visiveis" on public.profiles
  for select to authenticated using ((select public.email_confirmado()));
drop policy if exists "edita o proprio perfil" on public.profiles;
create policy "edita o proprio perfil" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "cartas visiveis" on public.trade_cards;
create policy "cartas visiveis" on public.trade_cards
  for select to authenticated using ((select public.email_confirmado()));
drop policy if exists "adiciona as proprias cartas" on public.trade_cards;
create policy "adiciona as proprias cartas" on public.trade_cards
  for insert to authenticated with check (auth.uid() = owner_id and (select public.email_confirmado()));
drop policy if exists "edita as proprias cartas" on public.trade_cards;
create policy "edita as proprias cartas" on public.trade_cards
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "remove as proprias cartas" on public.trade_cards;
create policy "remove as proprias cartas" on public.trade_cards
  for delete to authenticated using (auth.uid() = owner_id);

-- Pedidos: só quem participa vê; quem pede cria; os dois podem mudar o status
drop policy if exists "ve os proprios pedidos" on public.trade_requests;
create policy "ve os proprios pedidos" on public.trade_requests
  for select to authenticated using (auth.uid() in (from_user, to_user) and (select public.email_confirmado()));
drop policy if exists "cria pedido" on public.trade_requests;
create policy "cria pedido" on public.trade_requests
  for insert to authenticated with check (auth.uid() = from_user and status = 'pendente' and (select public.email_confirmado()));
drop policy if exists "atualiza pedido" on public.trade_requests;
create policy "atualiza pedido" on public.trade_requests
  for update to authenticated using (auth.uid() in (from_user, to_user) and (select public.email_confirmado()));

-- ============ CONTATOS (WhatsApp) ============
-- O número de cada pessoa fica numa tabela à parte, que só o dono lê. Os outros só recebem o
-- número de quem tem uma troca ACEITA com eles, pela função contatos_das_trocas(). Antes o número
-- ficava em profiles e qualquer conta nova conseguia baixar o de todo mundo.
-- (A chave aponta para auth.users para o cadastro poder gravar o número antes do perfil existir.)
create table if not exists public.profile_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  whatsapp text not null check (whatsapp ~ '^[0-9]{8,15}$'),
  updated_at timestamptz not null default now()
);
alter table public.profile_contacts enable row level security;
drop policy if exists "ve o proprio contato" on public.profile_contacts;
create policy "ve o proprio contato" on public.profile_contacts
  for select to authenticated using (auth.uid() = user_id);
-- Gravar só pelas funções abaixo (ou pelo cadastro).
revoke insert, update, delete, truncate on public.profile_contacts from anon, authenticated;

-- Quem ainda grava o WhatsApp em profiles (cadastro, versões antigas do app e do site): o número
-- vai para profile_contacts e a coluna de profiles fica sempre vazia.
create or replace function public.guarda_whatsapp()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.whatsapp is not null then
    insert into public.profile_contacts (user_id, whatsapp) values (new.id, new.whatsapp)
      on conflict (user_id) do update set whatsapp = excluded.whatsapp, updated_at = now();
    new.whatsapp := null;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guarda_whatsapp on public.profiles;
create trigger profiles_guarda_whatsapp
  before insert or update of whatsapp on public.profiles
  for each row execute function public.guarda_whatsapp();

-- Números que já estavam em profiles passam para a tabela nova (rodar de novo não faz nada).
update public.profiles set whatsapp = whatsapp where whatsapp is not null;

-- O próprio número (tela de Perfil do app).
create or replace function public.meu_whatsapp()
returns text language sql stable security definer set search_path = '' as $$
  select whatsapp from public.profile_contacts where user_id = auth.uid()
$$;

-- Salvar ou apagar (vazio) o próprio número.
create or replace function public.salvar_whatsapp(numero text)
returns void language plpgsql security definer set search_path = '' as $$
declare n text := nullif(regexp_replace(coalesce(numero, ''), '\D', '', 'g'), '');
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta.' using errcode = '42501';
  end if;
  if n is null then
    delete from public.profile_contacts where user_id = auth.uid();
  else
    insert into public.profile_contacts (user_id, whatsapp) values (auth.uid(), n)
      on conflict (user_id) do update set whatsapp = excluded.whatsapp, updated_at = now();
  end if;
end;
$$;

-- Números das pessoas com quem eu tenho troca aceita (para o botão "Combinar no WhatsApp").
create or replace function public.contatos_das_trocas()
returns table (user_id uuid, whatsapp text) language sql stable security definer set search_path = '' as $$
  select c.user_id, c.whatsapp
  from public.profile_contacts c
  where public.email_confirmado()
    and exists (
      select 1 from public.trade_requests r
      where r.status = 'aceita'
        and ((r.from_user = auth.uid() and r.to_user = c.user_id) or (r.to_user = auth.uid() and r.from_user = c.user_id)))
$$;

revoke execute on function public.meu_whatsapp() from public, anon;
revoke execute on function public.salvar_whatsapp(text) from public, anon;
revoke execute on function public.contatos_das_trocas() from public, anon;
revoke execute on function public.guarda_whatsapp() from public, anon, authenticated;
grant execute on function public.meu_whatsapp() to authenticated;
grant execute on function public.salvar_whatsapp(text) to authenticated;
grant execute on function public.contatos_das_trocas() to authenticated;

-- O bot usa a chave "service_role", que ignora o RLS — guarde essa chave só no servidor do bot.
