-- Assistant, stage 2: permission to change the plan, the changes themselves, and undoing changes of blocks.
-- Removes nothing and runs BEFORE the code: the current code does not read the new columns, and their defaults fit its writes.

-- 1. Permission ---------------------------------------------------------------------------------------------------------

alter table public.assistant_settings
  add column change_modules text[] not null default '{}' check (
    change_modules <@ array['calendar', 'sport', 'habits', 'projects']
    and cardinality(change_modules) <= 4
  );
alter table public.assistant_consents add column change_modules text[] not null default '{}';

create or replace function public.log_assistant_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.assistant_consents (user_id, consented_at, consent_version, read_modules, change_modules)
  values (new.user_id, new.consented_at, new.consent_version, new.read_modules, new.change_modules);
  return null;
end;
$$;
revoke execute on function public.log_assistant_consent() from public, anon, authenticated;

drop trigger assistant_settings_log_update on public.assistant_settings;
create trigger assistant_settings_log_update
  after update on public.assistant_settings
  for each row when (
    (old.consented_at, old.consent_version, old.read_modules, old.change_modules)
      is distinct from (new.consented_at, new.consent_version, new.read_modules, new.change_modules)
  )
  execute function public.log_assistant_consent();

-- 2. Changes ------------------------------------------------------------------------------------------------------------

alter table public.assistant_messages add unique (id, user_id);

-- A change outlives its conversation, so that it can still be undone. The composite keys keep one owner.
create table public.assistant_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conversation_id uuid,
  message_id uuid,
  kind text not null check (kind in ('request', 'proposal', 'choice')),
  state text not null default 'open' check (
    state in ('open', 'applying', 'applied', 'declined', 'undoing', 'undone', 'failed')
  ),
  -- What the card shows
  card jsonb not null check (octet_length(card::text) <= 20000),
  -- The resolved operations
  ops jsonb not null check (octet_length(ops::text) <= 20000),
  -- The state before the change, and right after it (to notice later manual edits)
  undo jsonb check (octet_length(undo::text) <= 500000),
  after jsonb check (octet_length(after::text) <= 500000),
  created_at timestamptz not null default now(),
  -- When the state last changed
  state_at timestamptz not null default now(),
  applied_at timestamptz,
  foreign key (conversation_id, user_id)
    references public.assistant_conversations (id, user_id) on delete set null (conversation_id),
  foreign key (message_id, user_id)
    references public.assistant_messages (id, user_id) on delete set null (message_id)
);
create index assistant_changes_user_id_applied_at_idx on public.assistant_changes (user_id, applied_at desc);
create index assistant_changes_conversation_id_idx on public.assistant_changes (conversation_id);
create index assistant_changes_message_id_idx on public.assistant_changes (message_id);

alter table public.assistant_changes enable row level security;
create policy "assistant_changes_select_own" on public.assistant_changes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "assistant_changes_insert_own" on public.assistant_changes
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "assistant_changes_update_own" on public.assistant_changes
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.assistant_changes from anon, authenticated;
grant select, insert, update on public.assistant_changes to authenticated;
grant all on public.assistant_changes to service_role;

-- 3. Thirty days --------------------------------------------------------------------------------------------------------

-- purge_trash: the body from 20261230100000_ustawienia_kosz.sql plus the changes of the assistant
create or replace function public.purge_trash()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.page_rows as r where r.deleted_at < now() - interval '30 days';
  delete from public.page_blocks as b where b.deleted_at < now() - interval '30 days';
  delete from public.pages as p where p.deleted_at < now() - interval '30 days';
  delete from public.money_transactions as t
  where t.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_settings as s
                    where s.user_id = t.user_id and t.renewal_date >= s.renewals_from);
  delete from public.money_accounts as a
  where a.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_transactions as t where a.id in (t.account_id, t.to_account_id));
  delete from public.money_categories as c
  where c.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_transactions as t where t.category_id = c.id);
  delete from public.learn_terms as t where t.deleted_at < now() - interval '30 days';
  delete from public.learn_books as b where b.deleted_at < now() - interval '30 days';
  delete from public.learn_courses as c where c.deleted_at < now() - interval '30 days';
  delete from public.learn_genres as g where g.deleted_at < now() - interval '30 days';
  delete from public.project_tasks as t where t.deleted_at < now() - interval '30 days';
  delete from public.projects as p where p.deleted_at < now() - interval '30 days';
  delete from public.food_recipes as r where r.deleted_at < now() - interval '30 days';
  delete from public.food_products as p
  where p.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.food_recipe_items as i where i.product_id = p.id)
    and not exists (select 1 from public.food_entries as e where e.product_id = p.id and e.status = 'plan');
  -- After the transactions: those deleted with their trip have the same deleted_at
  delete from public.trip_points as p where p.deleted_at < now() - interval '30 days';
  delete from public.trip_bookings as b where b.deleted_at < now() - interval '30 days';
  delete from public.trips as t where t.deleted_at < now() - interval '30 days';
  delete from public.trash_items as t where t.deleted_at < now() - interval '30 days';
  delete from public.trash_restores as t where t.restored_at < now() - interval '60 days';
  -- The card stays as long as its conversation
  delete from public.assistant_changes as c
  where c.conversation_id is null
    -- Without a conversation nobody can see a card that was never applied
    and ((c.applied_at is null and c.state <> 'applying') or coalesce(c.applied_at, c.created_at) < now() - interval '30 days');
  update public.assistant_changes as c set undo = null, after = null, ops = '[]'
  where coalesce(c.applied_at, c.created_at) < now() - interval '30 days'
    and (c.undo is not null or c.after is not null or c.ops <> '[]');
$$;
revoke execute on function public.purge_trash() from public, anon, authenticated;

-- 4. Undoing changes of blocks --------------------------------------------------------------------------------------------

-- Brings the caller's blocks back to their block_snapshot and deletes the blocks that the change created. restore_blocks
-- does most of it; the rest is what it leaves alone for the Trash and Projects: rows that still exist (move counters,
-- links, the end of a habit link) and tasks that went to another block.
-- On the restored blocks, work done after the change stays: added tasks, ticks and decisions. The plan itself (time,
-- exceptions, links) is replaced. What was added to a block in p_remove goes with it; the caller asks about that first.
create function public.undo_block_changes(p_restore jsonb, p_remove uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_items jsonb;
  v_ids uuid[];
begin
  select coalesce(jsonb_agg(i.value order by i.nr), '[]'::jsonb),
    coalesce(array_agg((i.value #>> '{block,id}')::uuid), '{}'::uuid[])
  into v_items, v_ids
  from jsonb_array_elements(p_restore) with ordinality as i (value, nr)
  where (i.value #>> '{block,user_id}')::uuid = auth.uid();

  -- First, because restore_blocks skips a habit link that overlaps an existing one, also its own shortened version
  delete from public.habit_blocks as hb
  where hb.block_id = any (p_remove)
    or (hb.block_id = any (v_ids) and v_items @> jsonb_build_array(jsonb_build_object('habit_blocks', jsonb_build_array(
      jsonb_build_object('habit_id', hb.habit_id, 'valid_from', hb.valid_from)))));

  perform public.restore_blocks(v_items);

  -- The habit got another block in the meantime: the old link returns up to that day
  insert into public.habit_blocks (habit_id, user_id, block_id, valid_from, valid_to)
  select o.habit_id, o.user_id, o.block_id, o.valid_from, least(o.valid_to, (
    select min(x.valid_from) - 1 from public.habit_blocks as x where x.habit_id = o.habit_id and x.valid_from > o.valid_from
  ))
  from jsonb_array_elements(v_items) as i (value)
  cross join lateral jsonb_populate_recordset(null::public.habit_blocks, i.value -> 'habit_blocks') as o
  where exists (select 1 from public.habits as h where h.id = o.habit_id)
    and not exists (
      select 1 from public.habit_blocks as x
      where x.habit_id = o.habit_id and x.valid_from <= o.valid_from
        and coalesce(x.valid_to, 'infinity'::date) >= o.valid_from
    );

  -- Tasks that a split moved to another block come back as they are now, so before that block is deleted
  update public.tasks as t
  set block_id = o.block_id, occurrence_date = o.occurrence_date, due_date = o.due_date
  from jsonb_array_elements(v_items) as i (value)
  cross join lateral jsonb_populate_recordset(null::public.tasks, i.value -> 'tasks') as o
  where t.id = o.id and t.block_id <> o.block_id;
  -- Tasks added after the change follow their occurrence to its restored day
  update public.tasks as t
  set due_date = coalesce((
    select e.new_start_local::date from public.block_exceptions as e
    where e.block_id = t.block_id and e.occurrence_date = t.occurrence_date
  ), t.occurrence_date)
  where t.block_id = any (v_ids)
    and not v_items @> jsonb_build_array(jsonb_build_object('tasks', jsonb_build_array(jsonb_build_object('id', t.id))));

  update public.block_statuses as s set moves = o.moves, moved_at = o.moved_at
  from jsonb_array_elements(v_items) as i (value)
  cross join lateral jsonb_populate_recordset(null::public.block_statuses, i.value -> 'statuses') as o
  where s.block_id = o.block_id and s.occurrence_date = o.occurrence_date;
  -- A move clears the decision, so it returns, but a decision newer than the snapshot row stays
  update public.block_statuses as s set status = o.status, reason = o.reason, decided_at = o.decided_at
  from jsonb_array_elements(v_items) as i (value)
  cross join lateral jsonb_populate_recordset(null::public.block_statuses, i.value -> 'statuses') as o
  where s.block_id = o.block_id and s.occurrence_date = o.occurrence_date
    and (s.decided_at > coalesce(greatest(o.decided_at, o.moved_at), '-infinity'::timestamptz)) is not true;
  -- Rows that the snapshot does not have: only a counter, or a decision that belongs to another restored block
  delete from public.block_statuses as s
  where s.block_id = any (v_ids)
    and not v_items @> jsonb_build_array(jsonb_build_object('statuses', jsonb_build_array(
      jsonb_build_object('block_id', s.block_id, 'occurrence_date', s.occurrence_date))))
    and (s.status is null or v_items @> jsonb_build_array(jsonb_build_object('statuses', jsonb_build_array(
      jsonb_build_object('occurrence_date', s.occurrence_date, 'decided_at', s.decided_at)))));
  update public.block_statuses as s set moves = 0, moved_at = null
  where s.block_id = any (v_ids) and (s.moves > 0 or s.moved_at is not null)
    and not v_items @> jsonb_build_array(jsonb_build_object('statuses', jsonb_build_array(
      jsonb_build_object('block_id', s.block_id, 'occurrence_date', s.occurrence_date))));

  -- After the tasks, because a project task links its block. A course or project deleted for good changes nothing.
  delete from public.learn_course_blocks as cb
  where cb.block_id = any (v_ids) and v_items @> jsonb_build_array(
    jsonb_build_object('block', jsonb_build_object('id', cb.block_id), 'course_link', null));
  update public.learn_course_blocks as cb set course_id = c.id
  from jsonb_array_elements(v_items) as i (value)
  join public.learn_courses as c on c.id = (i.value #>> '{course_link,course_id}')::uuid
  where cb.block_id = (i.value #>> '{block,id}')::uuid;
  delete from public.project_blocks as pb
  where pb.block_id = any (v_ids) and v_items @> jsonb_build_array(
    jsonb_build_object('block', jsonb_build_object('id', pb.block_id), 'project_link', null));
  update public.project_blocks as pb set project_id = p.id, origin = i.value #>> '{project_link,origin}'
  from jsonb_array_elements(v_items) as i (value)
  join public.projects as p on p.id = (i.value #>> '{project_link,project_id}')::uuid
  where pb.block_id = (i.value #>> '{block,id}')::uuid;

  delete from public.blocks as b where b.id = any (p_remove) and b.user_id = auth.uid();
  -- Also a created block that the user has put in the Trash: from there it would double the restored series
  delete from public.trash_items as t
  where t.id = any (v_ids || p_remove) and t.user_id = auth.uid() and t.kind = 'block';
  -- The snapshot has the trip skips of its time, and the deferred triggers do not see a change of exceptions alone
  perform public.sync_trip_skips();
end;
$$;
revoke execute on function public.undo_block_changes(jsonb, uuid[]) from public, anon;
grant execute on function public.undo_block_changes(jsonb, uuid[]) to authenticated;
