begin;
select plan(50);

-- A uses the assistant; B owns one row of everything and A tries to reach it.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
insert into public.assistant_conversations (id, user_id, title) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A talk'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B talk');
insert into public.assistant_messages (id, conversation_id, user_id, role) values
  ('d0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'assistant'),
  ('d0000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'assistant');
insert into public.assistant_changes (id, user_id, conversation_id, message_id, kind, card, ops)
values ('e0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b',
  'c0000000-0000-0000-0000-00000000000b', 'd0000000-0000-0000-0000-00000000000b', 'request', '{"title":"B"}', '[]');
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone)
values ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B block', '2026-12-09 10:00', 60, 'Europe/Warsaw');

-- Privileges
select ok((select c.relrowsecurity from pg_class as c where c.oid = 'public.assistant_changes'::regclass), 'RLS is on');
select is(
  (select string_agg(p.name, ' ' order by p.nr)
    from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) with ordinality as p (name, nr)
    where has_table_privilege('authenticated', 'public.assistant_changes', p.name)),
  'SELECT INSERT UPDATE', 'authenticated has exactly the listed grants'
);
select ok(not has_table_privilege('anon', 'public.assistant_changes', 'SELECT, INSERT, UPDATE, DELETE'), 'anon has no grants');
select ok(not has_function_privilege('anon', 'public.undo_block_changes(jsonb, uuid[])', 'execute'), 'anon does not undo');
select ok(has_function_privilege('authenticated', 'public.undo_block_changes(jsonb, uuid[])', 'execute'), 'a user undoes');
select ok(not has_function_privilege('authenticated', 'public.purge_trash()', 'execute'), 'a user does not purge');

-- The snapshots of all visible blocks in a fixed order; also a valid p_restore
create function pg_temp.sorted(p jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_agg(i.value order by i.value::text), '[]'::jsonb) from jsonb_array_elements(p) as i (value) $$;
create function pg_temp.state() returns jsonb language sql as $$
  select jsonb_agg(s.snapshot || jsonb_build_object(
    'exceptions', pg_temp.sorted(s.snapshot -> 'exceptions'), 'tasks', pg_temp.sorted(s.snapshot -> 'tasks'),
    'statuses', pg_temp.sorted(s.snapshot -> 'statuses'), 'habit_blocks', pg_temp.sorted(s.snapshot -> 'habit_blocks')
  ) order by s.id)
  from (select b.id, public.block_snapshot(b.id) as snapshot from public.blocks as b) as s $$;
create function pg_temp.keep(p_name text) returns void language sql as $$
  select set_config('test.' || p_name, pg_temp.state()::text, true) $$;
create function pg_temp.kept(p_name text) returns jsonb language sql as $$
  select current_setting('test.' || p_name)::jsonb $$;
create function pg_temp.undo(p_remove uuid[] default '{}') returns void language sql as $$
  select public.undo_block_changes(pg_temp.kept('before'), p_remove) $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select pg_temp.keep('foreign');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- A against the change of B
select is((select count(*) from public.assistant_changes), 0::bigint, 'A does not see the change of B');
update public.assistant_changes set state = 'undone' where id = 'e0000000-0000-0000-0000-00000000000b';
select throws_ok(
  $$insert into public.assistant_changes (user_id, kind, card, ops) values ('00000000-0000-0000-0000-00000000000b', 'request', '{}', '[]')$$,
  '42501', null, 'A does not write a change for B'
);
select throws_ok(
  $$insert into public.assistant_changes (message_id, kind, card, ops) values ('d0000000-0000-0000-0000-00000000000b', 'request', '{}', '[]')$$,
  '23503', null, 'a message of another owner is refused'
);
select throws_ok(
  $$insert into public.assistant_changes (conversation_id, kind, card, ops) values ('c0000000-0000-0000-0000-00000000000b', 'request', '{}', '[]')$$,
  '23503', null, 'a conversation of another owner is refused'
);
select throws_ok($$delete from public.assistant_changes$$, '42501', null, 'a user does not delete changes');
select throws_ok(
  $$insert into public.assistant_changes (kind, card, ops) values ('request', jsonb_build_object('x', repeat('a', 20000)), '[]')$$,
  '23514', null, 'a card over 20 kB is refused'
);

-- The consent log
insert into public.assistant_settings (consented_at, consent_version, read_modules, change_modules)
values (now(), 1, '{calendar,sport}', '{calendar}');
update public.assistant_settings set change_modules = '{calendar}';
update public.assistant_settings set change_modules = '{calendar,sport}';
select is(
  (select string_agg(c.change_modules::text, ' | ' order by cardinality(c.change_modules)) from public.assistant_consents as c),
  '{calendar} | {calendar,sport}', 'every change of the permission is logged once, with its modules'
);
select throws_ok($$update public.assistant_settings set change_modules = '{vault}'$$, '23514', null, 'the vault is not a module to change');
insert into public.assistant_settings (user_id) values ('00000000-0000-0000-0000-00000000000a')
on conflict (user_id) do update set change_modules = default;
select is((select s.change_modules from public.assistant_settings as s), '{}'::text[], 'nothing may be changed by default');

-- Deleting the conversation
insert into public.assistant_changes (id, conversation_id, message_id, kind, state, card, ops, undo, after, applied_at)
values ('e0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000a',
  'request', 'applied', '{"title":"A"}', '[1]', '{}', '{}', now());
delete from public.assistant_conversations where id = 'c0000000-0000-0000-0000-00000000000a';
select results_eq(
  $$select c.user_id, c.conversation_id, c.message_id, c.state, c.undo from public.assistant_changes as c$$,
  $$values ('00000000-0000-0000-0000-00000000000a'::uuid, null::uuid, null::uuid, 'applied'::text, '{}'::jsonb)$$,
  'deleting a conversation keeps its change'
);

-- Undoing changes of blocks -----------------------------------------------------------------------------------------------
-- b1: a daily series with a habit, a course and a project; b2: a one-off block. 2026-12-01 is a Tuesday.
insert into public.project_areas (id, name) values ('a1000000-0000-0000-0000-000000000001', 'Area');
insert into public.projects (id, title, area_id, status)
values ('a2000000-0000-0000-0000-000000000001', 'Project', 'a1000000-0000-0000-0000-000000000001', 'wip');
insert into public.project_tasks (id, project_id, title)
values ('a3000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'Project task');
insert into public.learn_courses (id, title, platform, lessons, status)
values ('a4000000-0000-0000-0000-000000000001', 'Course', 'Udemy', array['a', 'b'], 'active');
insert into public.habits (id, user_id, name)
values ('a5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Habit');
insert into public.blocks (id, user_id, title, note, start_local, duration_min, timezone, recurrence) values
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Series', 'Note', '2026-12-01 18:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('b0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'One-off', null, '2026-12-09 10:00', 60, 'Europe/Warsaw', null);
insert into public.learn_course_blocks (block_id, course_id)
values ('b0000000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000001');
insert into public.project_blocks (block_id, project_id, origin)
values ('b0000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'series');
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from)
values ('a5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-000000000001', '2026-12-01');
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local, new_duration_min, new_title) values
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-05', 'cancelled', null, null, null),
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-10', 'modified', '2026-12-11 07:00', 30, 'Moved');
insert into public.tasks (id, user_id, title, block_id, occurrence_date, due_date, position, project_task_id) values
  ('f0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'On a moved day', 'b0000000-0000-0000-0000-000000000001', '2026-12-10', '2026-12-11', 0, null),
  ('f0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Plain', 'b0000000-0000-0000-0000-000000000001', '2026-12-12', '2026-12-12', 0, null),
  ('f0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Project task', 'b0000000-0000-0000-0000-000000000001', '2026-12-12', '2026-12-12', 1, 'a3000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'Other day', 'b0000000-0000-0000-0000-000000000001', '2026-12-13', '2026-12-13', 0, null),
  ('f0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000a', 'One-off task', 'b0000000-0000-0000-0000-000000000002', '2026-12-09', '2026-12-09', 0, null);
insert into public.block_statuses (block_id, user_id, occurrence_date, status, reason, moves, moved_at, decided_at) values
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-03', 'done', null, 0, null, '2026-12-03 20:00+00'),
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-12', 'missed', 'tired', 1, '2026-12-11 20:00+00', '2026-12-12 20:00+00'),
  ('b0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', '2026-12-09', 'partial', null, 2, '2026-12-08 20:00+00', '2026-12-09 20:00+00');
select pg_temp.keep('before');

-- A one-off block moved to another day, as the app does it: its status and tasks follow and the decision is cleared
update public.blocks set start_local = '2026-12-14 08:00', duration_min = 45, updated_at = '2026-12-20 10:00+00'
where id = 'b0000000-0000-0000-0000-000000000002';
update public.block_statuses
set occurrence_date = '2026-12-14', status = null, decided_at = null, moves = 3, moved_at = '2026-12-20 10:00+00'
where block_id = 'b0000000-0000-0000-0000-000000000002';
update public.tasks set occurrence_date = '2026-12-14', due_date = '2026-12-14'
where block_id = 'b0000000-0000-0000-0000-000000000002';
select pg_temp.keep('after');
select isnt(pg_temp.kept('after'), pg_temp.kept('before'), 'the one-off block is moved');
select lives_ok($$select pg_temp.undo()$$, 'undoing a moved one-off block');
select is(pg_temp.state(), pg_temp.kept('before'), 'a moved one-off block returns exactly');
select public.undo_block_changes(pg_temp.kept('after'), '{}');
select is(pg_temp.state(), pg_temp.kept('after'), 'the change can be brought back');
select pg_temp.undo();
select is(pg_temp.state(), pg_temp.kept('before'), 'and undone again');

-- One occurrence of the series moved: an exception, due dates and a new row with the counter
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local)
values ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-13', 'modified', '2026-12-15 07:00');
update public.block_exceptions set new_start_local = '2026-12-16 07:00'
where block_id = 'b0000000-0000-0000-0000-000000000001' and occurrence_date = '2026-12-10';
update public.tasks set due_date = '2026-12-15' where id = 'f0000000-0000-0000-0000-000000000004';
update public.tasks set due_date = '2026-12-16' where id = 'f0000000-0000-0000-0000-000000000001';
insert into public.block_statuses (block_id, user_id, occurrence_date, moves, moved_at)
values ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-13', 1, now());
update public.block_statuses set status = null, reason = null, decided_at = null, moves = 2, moved_at = now()
where block_id = 'b0000000-0000-0000-0000-000000000001' and occurrence_date = '2026-12-12';
select pg_temp.undo();
select is(pg_temp.state(), pg_temp.kept('before'), 'moved occurrences return exactly, with due dates and counters');

-- One occurrence cancelled: its tasks are deleted
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind)
values ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-12', 'cancelled');
delete from public.tasks where block_id = 'b0000000-0000-0000-0000-000000000001' and occurrence_date = '2026-12-12';
select pg_temp.undo();
select is(pg_temp.state(), pg_temp.kept('before'), 'a cancelled occurrence returns with its tasks');

-- The series split in the middle: tasks, statuses and the habit go to the new block
select set_config('test.new', public.split_block_series(
  'b0000000-0000-0000-0000-000000000001', '2026-12-08', '{"start_time":"07:00"}', false)::text, true);
update public.block_statuses set block_id = current_setting('test.new')::uuid
where block_id = 'b0000000-0000-0000-0000-000000000001' and occurrence_date >= '2026-12-08';
select pg_temp.keep('after');
select is(
  (select count(*) from public.tasks as t where t.block_id = current_setting('test.new')::uuid), 4::bigint,
  'the split moved the tasks to the new block'
);
update public.tasks set done = true, done_at = now() where id = 'f0000000-0000-0000-0000-000000000002';
select pg_temp.undo(array[current_setting('test.new')::uuid]);
select is(
  (select t.done from public.tasks as t where t.id = 'f0000000-0000-0000-0000-000000000002'), true,
  'a task ticked after the split stays ticked'
);
update public.tasks set done = false, done_at = null where id = 'f0000000-0000-0000-0000-000000000002';
select is(pg_temp.state(), pg_temp.kept('before'), 'a split series is one block again, with everything it had');
select public.undo_block_changes(pg_temp.kept('after'), '{}');
select is(pg_temp.state(), pg_temp.kept('after'), 'the split can be brought back');
select pg_temp.undo(array[current_setting('test.new')::uuid]);
select is(pg_temp.state(), pg_temp.kept('before'), 'and undone again');

-- Split from its first day: the old block is gone
select set_config('test.new', public.split_block_series(
  'b0000000-0000-0000-0000-000000000001', '2026-12-01', '{"start_time":"07:00"}', false)::text, true);
select is(
  (select count(*) from public.blocks as b where b.id = 'b0000000-0000-0000-0000-000000000001'), 0::bigint,
  'a split from the first day replaces the block'
);
select pg_temp.undo(array[current_setting('test.new')::uuid]);
select is(pg_temp.state(), pg_temp.kept('before'), 'the replaced series returns exactly');

-- The whole series in the Trash
select public.trash_block('b0000000-0000-0000-0000-000000000001');
select is((select count(*) from public.trash_items), 1::bigint, 'the series is in the Trash');
select pg_temp.undo();
select is(pg_temp.state(), pg_temp.kept('before'), 'a series from the Trash returns exactly');
select is((select count(*) from public.trash_items), 0::bigint, 'and leaves the Trash');

-- The second half of a split series was put in the Trash by hand
select set_config('test.new', public.split_block_series(
  'b0000000-0000-0000-0000-000000000001', '2026-12-08', '{"start_time":"07:00"}', false)::text, true);
select public.trash_block(current_setting('test.new')::uuid);
select pg_temp.undo(array[current_setting('test.new')::uuid]);
select is(pg_temp.state(), pg_temp.kept('before'), 'the series returns although its second half was in the Trash');
select is((select count(*) from public.trash_items), 0::bigint, 'the second half cannot come back from the Trash');

-- Links changed in both directions
delete from public.habit_blocks;
delete from public.learn_course_blocks;
update public.project_blocks set origin = 'calendar';
insert into public.learn_course_blocks (block_id, course_id)
values ('b0000000-0000-0000-0000-000000000002', 'a4000000-0000-0000-0000-000000000001');
insert into public.project_blocks (block_id, project_id, origin)
values ('b0000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000001', 'calendar');
select pg_temp.undo();
select is(pg_temp.state(), pg_temp.kept('before'), 'the habit, course and project links return exactly');

-- A block added by the change
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone)
values ('b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Added', '2026-12-20 10:00', 60, 'Europe/Warsaw');
select public.undo_block_changes('[]', array['b0000000-0000-0000-0000-000000000003']::uuid[]);
select is(pg_temp.state(), pg_temp.kept('before'), 'an added block is removed, the others stay');

-- A trip added after the change, then one deleted after the snapshot. The skips come from deferred triggers.
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local)
values ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-13', 'modified', '2026-12-15 07:00');
insert into public.trips (title, start_date, end_date, budget) values ('Trip', current_date + 20, current_date + 22, 100);
set constraints all immediate;
set constraints all deferred;
select pg_temp.undo();
select results_eq(
  $$select count(*) filter (where e.trip_id is not null), count(*) filter (where e.trip_id is null) from public.block_exceptions as e$$,
  $$values (3::bigint, 2::bigint)$$, 'the skips of a later trip stay, only the moved occurrence returns'
);
select pg_temp.keep('trip');
update public.trips set deleted_at = now();
set constraints all immediate;
set constraints all deferred;
select public.undo_block_changes(pg_temp.kept('trip'), '{}');
select is(pg_temp.state(), pg_temp.kept('before'), 'the skips of a deleted trip do not come back');

-- Work done after the change
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local)
values ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-13', 'modified', '2026-12-15 07:00');
insert into public.tasks (id, user_id, title, block_id, occurrence_date, due_date)
values ('f0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000a', 'Added later',
  'b0000000-0000-0000-0000-000000000001', '2026-12-13', '2026-12-15');
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at, moves, moved_at)
values ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-13', 'done', now(), 1, now());
update public.habit_blocks set valid_to = '2026-12-15';
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from)
values ('a5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-000000000002', '2026-12-16');
select pg_temp.undo();
select is(
  (select t.due_date from public.tasks as t where t.id = 'f0000000-0000-0000-0000-000000000006'), '2026-12-13'::date,
  'a task added later stays and follows its occurrence'
);
select results_eq(
  $$select s.status, s.moves::int from public.block_statuses as s
    where s.block_id = 'b0000000-0000-0000-0000-000000000001' and s.occurrence_date = '2026-12-13'$$,
  $$values ('done'::text, 0)$$, 'a later decision stays without the counter of the undone move'
);
select results_eq(
  $$select right(hb.block_id::text, 1), hb.valid_from, hb.valid_to from public.habit_blocks as hb order by hb.valid_from$$,
  $$values ('1'::text, '2026-12-01'::date, '2026-12-15'::date), ('2', '2026-12-16', null)$$,
  'a habit linked elsewhere later keeps its new link, and the old one ends before it'
);

-- Blocks of another person
select pg_temp.keep('own');
select lives_ok(
  $$select public.undo_block_changes(pg_temp.kept('foreign'), array['b0000000-0000-0000-0000-00000000000b']::uuid[])$$,
  'blocks of another person are passed over'
);
select throws_ok(
  $$select public.undo_block_changes(
    jsonb_set(pg_temp.kept('foreign'), '{0,block,user_id}', '"00000000-0000-0000-0000-00000000000a"'), '{}')$$,
  '42501', null, 'a forged owner does not help'
);
select is(pg_temp.state(), pg_temp.kept('own'), 'the own blocks are untouched');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is(pg_temp.state(), pg_temp.kept('foreign'), 'the block of B is unchanged');
select is((select c.state from public.assistant_changes as c), 'open', 'the change of B is unchanged');

-- Thirty days, as pg_cron runs it -----------------------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '', true);
delete from public.assistant_changes;
insert into public.assistant_changes (user_id, conversation_id, kind, state, card, ops, undo, after, created_at, applied_at)
select '00000000-0000-0000-0000-00000000000b', v.conversation::uuid, 'request', v.state, jsonb_build_object('title', v.title),
  '[1]', '{}', '{}', now() - v.created, now() - v.applied
from (values
  ('old, in a conversation', 'c0000000-0000-0000-0000-00000000000b', interval '40 days', interval '31 days', 'applied'),
  ('old, alone', null, interval '40 days', interval '31 days', 'applied'),
  ('old, never applied', null, interval '31 days', null, 'open'),
  ('applied lately', null, interval '40 days', interval '29 days', 'applied'),
  ('new, alone, never applied', null, interval '1 hour', null, 'declined'),
  ('new, alone, running', null, interval '1 minute', null, 'applying'),
  ('new, open in a conversation', 'c0000000-0000-0000-0000-00000000000b', interval '1 hour', null, 'open')
) as v (title, conversation, created, applied, state);
select lives_ok($$select public.purge_trash()$$, 'the purge runs');
select results_eq(
  $$select c.card ->> 'title', c.ops, c.undo, c.after from public.assistant_changes as c order by 1$$,
  $$values ('applied lately'::text, '[1]'::jsonb, '{}'::jsonb, '{}'::jsonb), ('new, alone, running', '[1]', '{}', '{}'),
    ('new, open in a conversation', '[1]', '{}', '{}'), ('old, in a conversation', '[]', null, null)$$,
  'a card without a conversation stays only when it was applied within 30 days or is running'
);

delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
select is((select count(*) from public.assistant_changes), 0::bigint, 'deleting the account removes the changes');

select * from finish();
rollback;
