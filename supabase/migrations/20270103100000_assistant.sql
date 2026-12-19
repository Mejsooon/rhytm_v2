-- Assistant, stage 1: consents, conversations, messages and the request limit; the 'ultra' plan.
-- Removes nothing and runs BEFORE the code: the current code never reads these objects and keeps working.

alter table public.profiles drop constraint profiles_plan_check;
alter table public.profiles
  add constraint profiles_plan_check check (plan in ('free', 'pro', 'ultra'));

-- Who may use the assistant. Users cannot insert profiles (no grant, no policy), so guarding UPDATE is enough.
alter table public.profiles add column assistant_enabled boolean not null default false;

create function public.guard_assistant_enabled()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.assistant_enabled is distinct from old.assistant_enabled and current_user in ('anon', 'authenticated') then
    raise exception 'assistant_enabled is changed only by an administrator' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_assistant_enabled() from public, anon, authenticated;
create trigger profiles_assistant_enabled_guard
  before update of assistant_enabled on public.profiles
  for each row execute function public.guard_assistant_enabled();

-- consented_at null = no consent
create table public.assistant_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  consented_at timestamptz,
  consent_version smallint,
  read_modules text[] not null default '{}' check (
    read_modules <@ array['calendar', 'projects', 'sport', 'habits', 'money', 'learn', 'travel', 'food']
    and cardinality(read_modules) <= 8
  )
);

-- Append-only evidence. consented_at is copied so that a withdrawal (null) differs from a consent.
create table public.assistant_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  consented_at timestamptz,
  consent_version smallint,
  read_modules text[] not null
);
create index assistant_consents_user_id_idx on public.assistant_consents (user_id);

create function public.log_assistant_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.assistant_consents (user_id, consented_at, consent_version, read_modules)
  values (new.user_id, new.consented_at, new.consent_version, new.read_modules);
  return null;
end;
$$;
revoke execute on function public.log_assistant_consent() from public, anon, authenticated;
create trigger assistant_settings_log_insert
  after insert on public.assistant_settings
  for each row execute function public.log_assistant_consent();
create trigger assistant_settings_log_update
  after update on public.assistant_settings
  for each row when (
    (old.consented_at, old.consent_version, old.read_modules)
      is distinct from (new.consented_at, new.consent_version, new.read_modules)
  )
  execute function public.log_assistant_consent();

create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  sources text[] not null default '{}' check (
    sources <@ array['calendar', 'projects', 'sport', 'sleep', 'habits', 'money', 'learn', 'travel', 'food']
    and cardinality(sources) <= 9
  ),
  last_message_at timestamptz not null default now(),
  opened_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index assistant_conversations_user_id_last_message_at_idx
  on public.assistant_conversations (user_id, last_message_at desc);

-- The composite key keeps a message and its conversation with the same owner.
create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  conversation_id uuid not null,
  user_id uuid not null default auth.uid(),
  role text not null check (role in ('user', 'assistant')),
  status text not null default 'done' check (status in ('pending', 'done', 'stopped', 'error')),
  text text not null default '' check (char_length(text) <= 20000),
  deep boolean not null default false,
  sources text[] not null default '{}' check (
    sources <@ array['calendar', 'projects', 'sport', 'sleep', 'habits', 'money', 'learn', 'travel', 'food']
    and cardinality(sources) <= 9
  ),
  details jsonb not null default '{}' check (octet_length(details::text) <= 200000),
  rating text check (rating in ('up', 'down')),
  created_at timestamptz not null default now(),
  foreign key (conversation_id, user_id)
    references public.assistant_conversations (id, user_id) on delete cascade
);
create index assistant_messages_conversation_id_seq_idx on public.assistant_messages (conversation_id, seq);
create index assistant_messages_user_id_idx on public.assistant_messages (user_id);

-- The usage counter. Deleting a conversation keeps the row, so it does not renew the limit.
create table public.assistant_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid,
  kind text not null check (kind in ('question', 'deep', 'plan')),
  status text not null default 'reserved' check (status in ('reserved', 'done', 'refunded')),
  model text,
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  foreign key (conversation_id, user_id)
    references public.assistant_conversations (id, user_id) on delete set null (conversation_id)
);
create index assistant_requests_user_id_created_at_idx on public.assistant_requests (user_id, created_at);
create index assistant_requests_conversation_id_idx on public.assistant_requests (conversation_id);

alter table public.assistant_settings enable row level security;
alter table public.assistant_consents enable row level security;
alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.assistant_requests enable row level security;

create policy "assistant_settings_select_own" on public.assistant_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "assistant_settings_insert_own" on public.assistant_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "assistant_settings_update_own" on public.assistant_settings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "assistant_consents_select_own" on public.assistant_consents
  for select to authenticated using (user_id = (select auth.uid()));

create policy "assistant_conversations_select_own" on public.assistant_conversations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "assistant_conversations_insert_own" on public.assistant_conversations
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "assistant_conversations_update_own" on public.assistant_conversations
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "assistant_conversations_delete_own" on public.assistant_conversations
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "assistant_messages_select_own" on public.assistant_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy "assistant_messages_insert_own" on public.assistant_messages
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "assistant_messages_update_own" on public.assistant_messages
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "assistant_messages_delete_own" on public.assistant_messages
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "assistant_requests_select_own" on public.assistant_requests
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.assistant_settings, public.assistant_consents, public.assistant_conversations,
  public.assistant_messages, public.assistant_requests from anon, authenticated;
grant select, insert, update on public.assistant_settings to authenticated;
grant select on public.assistant_consents to authenticated;
grant select, insert, update, delete on public.assistant_conversations to authenticated;
grant select, insert, update, delete on public.assistant_messages to authenticated;
grant select on public.assistant_requests to authenticated;
grant all on public.assistant_settings, public.assistant_consents, public.assistant_conversations,
  public.assistant_messages, public.assistant_requests to service_role;

-- Requests per month. An unknown plan or kind gets 0.
create function public.assistant_limit(p_plan text, p_kind text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_kind
    when 'question' then case p_plan when 'free' then 30 when 'pro' then 300 when 'ultra' then 1000 end
    when 'deep' then case p_plan when 'free' then 0 when 'pro' then 0 when 'ultra' then 100 end
    when 'plan' then case p_plan when 'free' then 1 when 'pro' then 8 when 'ultra' then 30 end
  end, 0);
$$;
revoke execute on function public.assistant_limit(text, text) from public, anon, authenticated;

-- The only counting rule. Runs with the caller's rights, so for another account a user always gets 0.
create function public.assistant_used(p_user uuid, p_kind text)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer from public.assistant_requests as r
  where r.user_id = p_user and r.kind = p_kind and r.status <> 'refunded'
    and r.created_at >= date_trunc('month', now(), 'Europe/Warsaw');
$$;
revoke execute on function public.assistant_used(uuid, text) from public, anon, authenticated;
grant execute on function public.assistant_used(uuid, text) to authenticated;

create function public.assistant_usage()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'question', public.assistant_used((select auth.uid()), 'question'),
    'deep', public.assistant_used((select auth.uid()), 'deep'),
    'plan', public.assistant_used((select auth.uid()), 'plan')
  );
$$;
revoke execute on function public.assistant_usage() from public, anon, authenticated;
grant execute on function public.assistant_usage() to authenticated;

-- p_user comes from the server after it checks the session. A foreign conversation breaks the composite key (23503).
create function public.reserve_assistant_request(p_user uuid, p_kind text, p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_max integer;
  v_used integer;
  v_id uuid;
begin
  -- One at a time per account: two parallel requests cannot pass the limit
  perform pg_advisory_xact_lock(hashtextextended('assistant:' || p_user::text, 0));

  select p.plan into v_plan from public.profiles as p
  where p.user_id = p_user and p.assistant_enabled and p.deletion_requested_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  if exists (
    select 1 from public.assistant_requests as r
    where r.user_id = p_user and r.status = 'reserved' and r.created_at > now() - interval '5 minutes'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;

  v_max := public.assistant_limit(v_plan, p_kind);
  v_used := public.assistant_used(p_user, p_kind);
  if v_used >= v_max then
    return jsonb_build_object('ok', false, 'reason', 'limit', 'used', v_used, 'max', v_max);
  end if;

  insert into public.assistant_requests (user_id, conversation_id, kind)
  values (p_user, p_conversation, p_kind)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'used', v_used + 1, 'max', v_max);
end;
$$;
revoke execute on function public.reserve_assistant_request(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.reserve_assistant_request(uuid, text, uuid) to service_role;
