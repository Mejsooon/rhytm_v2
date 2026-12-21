-- Assistant, stage 4: returns to agreements, memory, the monthly review of a habit, and three switches.
-- Removes nothing and runs BEFORE the code: the current code never reads these objects, the new columns of
-- assistant_settings have defaults, and the existing consent keeps its version until the code that needs it arrives.

-- 1. Switches -----------------------------------------------------------------------------------------------------------

-- They only matter with a current consent (the code checks it), so they are not part of the consent log.
alter table public.assistant_settings
  add column returns_on boolean not null default true,
  add column habit_review_on boolean not null default true,
  add column memory_on boolean not null default true,
  -- The day the last card of Dziś was prepared: one card a day
  add column last_card_on date;

-- 2. Returns ------------------------------------------------------------------------------------------------------------

-- A return outlives neither its conversation nor its message (cascade), unlike a change: nobody can see it without them.
create table public.assistant_returns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conversation_id uuid not null,
  -- The answer that made it; null when set by hand
  message_id uuid,
  kind text not null check (kind in ('agreement', 'data', 'review', 'resume')),
  text text not null default '' check (char_length(text) <= 200),
  -- Only a return waiting for data has no date
  due_on date,
  needs text[] not null default '{}' check (needs <@ array['nights', 'blocks']),
  -- What the text was made from: it is used only while all of them may be read
  sources text[] not null default '{}' check (
    sources <@ array['calendar', 'projects', 'sport', 'sleep', 'habits', 'money', 'learn', 'travel', 'food']
  ),
  habit_id uuid references public.habits (id) on delete cascade,
  state text not null default 'waiting' check (state in ('waiting', 'ready', 'done', 'dropped', 'expired')),
  -- The message that the assistant wrote when it came back
  answer_message_id uuid,
  -- What the card shows; null until prepared
  card jsonb check (octet_length(card::text) <= 8000),
  days_shown smallint not null default 0,
  last_shown_on date,
  expires_on date,
  created_at timestamptz not null default now(),
  check (kind = 'data' or due_on is not null),
  foreign key (conversation_id, user_id)
    references public.assistant_conversations (id, user_id) on delete cascade,
  foreign key (message_id, user_id)
    references public.assistant_messages (id, user_id) on delete cascade,
  foreign key (answer_message_id, user_id)
    references public.assistant_messages (id, user_id) on delete cascade
);
-- One open return per conversation
create unique index assistant_returns_open_idx on public.assistant_returns (conversation_id) where state in ('waiting', 'ready');
create index assistant_returns_user_id_state_idx on public.assistant_returns (user_id, state);
create index assistant_returns_message_id_idx on public.assistant_returns (message_id);
create index assistant_returns_answer_message_id_idx on public.assistant_returns (answer_message_id);
create index assistant_returns_habit_id_idx on public.assistant_returns (habit_id);

-- 3. Memory -------------------------------------------------------------------------------------------------------------

-- Deleting a conversation keeps what the person said about themselves. message_id has no foreign key on purpose: it only
-- tells which message the quote came from, and the code deletes the memory when that message is edited.
create table public.assistant_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conversation_id uuid,
  message_id uuid,
  text text not null check (char_length(text) between 1 and 160),
  created_at timestamptz not null default now(),
  foreign key (conversation_id, user_id)
    references public.assistant_conversations (id, user_id) on delete set null (conversation_id)
);
create index assistant_memories_user_id_created_at_idx on public.assistant_memories (user_id, created_at);
create index assistant_memories_conversation_id_idx on public.assistant_memories (conversation_id);
create index assistant_memories_message_id_idx on public.assistant_memories (message_id);

-- 4. Review of a habit --------------------------------------------------------------------------------------------------

-- Independent of conversations: a habit is reviewed once a month, whatever happened to the talk about it.
create table public.assistant_habit_reviews (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  habit_id uuid not null references public.habits (id) on delete cascade,
  reviewed_on date not null,
  skip boolean not null default false,
  resume_on date,
  primary key (user_id, habit_id)
);
create index assistant_habit_reviews_habit_id_idx on public.assistant_habit_reviews (habit_id);

-- 5. Access -------------------------------------------------------------------------------------------------------------

alter table public.assistant_returns enable row level security;
alter table public.assistant_memories enable row level security;
alter table public.assistant_habit_reviews enable row level security;

create policy "assistant_returns_select_own" on public.assistant_returns
  for select to authenticated using (user_id = (select auth.uid()));
create policy "assistant_returns_insert_own" on public.assistant_returns
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "assistant_returns_update_own" on public.assistant_returns
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "assistant_returns_delete_own" on public.assistant_returns
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "assistant_memories_select_own" on public.assistant_memories
  for select to authenticated using (user_id = (select auth.uid()));
create policy "assistant_memories_insert_own" on public.assistant_memories
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "assistant_memories_update_own" on public.assistant_memories
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "assistant_memories_delete_own" on public.assistant_memories
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "assistant_habit_reviews_select_own" on public.assistant_habit_reviews
  for select to authenticated using (user_id = (select auth.uid()));
create policy "assistant_habit_reviews_insert_own" on public.assistant_habit_reviews
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "assistant_habit_reviews_update_own" on public.assistant_habit_reviews
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "assistant_habit_reviews_delete_own" on public.assistant_habit_reviews
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.assistant_returns, public.assistant_memories, public.assistant_habit_reviews from anon, authenticated;
grant select, insert, update, delete on public.assistant_returns, public.assistant_memories, public.assistant_habit_reviews to authenticated;
grant all on public.assistant_returns, public.assistant_memories, public.assistant_habit_reviews to service_role;

-- 6. The cost of returns ------------------------------------------------------------------------------------------------

alter table public.assistant_requests drop constraint assistant_requests_kind_check;
alter table public.assistant_requests
  add constraint assistant_requests_kind_check check (kind in ('question', 'deep', 'plan', 'return'));

-- One preparation a day and at most 1 USD a month. A return books 0.10 USD at once, and its real cost replaces it later.
-- The row is 'done' from the start, so a question asked meanwhile is not refused as busy. p_user comes from the server after
-- it checks the session. A foreign conversation breaks the composite key (23503).
create function public.reserve_assistant_return(p_user uuid, p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_id uuid;
begin
  -- The same lock as a question: the two never overlap for one account
  perform pg_advisory_xact_lock(hashtextextended('assistant:' || p_user::text, 0));

  select p.plan into v_plan from public.profiles as p
  where p.user_id = p_user and p.assistant_enabled and p.deletion_requested_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  -- Whatever the status: a refunded preparation does not give the day back
  if exists (
    select 1 from public.assistant_requests as r
    where r.user_id = p_user and r.kind = 'return' and r.created_at >= date_trunc('day', now(), 'Europe/Warsaw')
  ) then
    return jsonb_build_object('ok', false, 'reason', 'today');
  end if;

  if (
    select coalesce(sum(r.cost_usd), 0) from public.assistant_requests as r
    where r.user_id = p_user and r.kind = 'return' and r.created_at >= date_trunc('month', now(), 'Europe/Warsaw')
  ) >= 1 or public.assistant_spent(p_user) >= public.assistant_cost_limit(v_plan) then
    return jsonb_build_object('ok', false, 'reason', 'cost');
  end if;

  insert into public.assistant_requests (user_id, conversation_id, kind, status, cost_usd, finished_at)
  values (p_user, p_conversation, 'return', 'done', 0.10, now())
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;
revoke execute on function public.reserve_assistant_return(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_assistant_return(uuid, uuid) to service_role;
