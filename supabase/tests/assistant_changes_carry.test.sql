begin;
select plan(7);

-- What src/features/assistant/changes/block-undo.ts sends to undo_block_changes: not the old snapshot alone, but the
-- present block with only the changed pieces put back, and the work added to a second half that disappears.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@test.pl');
create function pg_temp.on_old(p_row jsonb) returns jsonb language sql as $$
  select p_row || jsonb_build_object('block_id', 'b0000000-0000-0000-0000-000000000001') $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- A daily series; 2026-12-01 is a Tuesday
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence)
values ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Series', '2026-12-01 18:00', 60, 'Europe/Warsaw', '{"freq":"daily"}');
insert into public.tasks (id, user_id, title, block_id, occurrence_date, due_date) values
  ('f0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Old', 'b0000000-0000-0000-0000-000000000001', '2026-12-12', '2026-12-12');
select set_config('test.before', public.block_snapshot('b0000000-0000-0000-0000-000000000001')::text, true);

-- 1. The series was split, and the user has worked in the second half since
select set_config('test.new', public.split_block_series(
  'b0000000-0000-0000-0000-000000000001', '2026-12-08', '{"start_time":"07:00"}', false)::text, true);
insert into public.tasks (id, user_id, title, block_id, occurrence_date, due_date) values
  ('f0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Added', current_setting('test.new')::uuid, '2026-12-13', '2026-12-13');
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at)
values (current_setting('test.new')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-14', 'done', '2026-12-14 20:00+00');
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind)
values (current_setting('test.new')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-15', 'cancelled');

select lives_ok($test$
  select public.undo_block_changes(
    jsonb_build_array(current_setting('test.before')::jsonb || jsonb_build_object(
      'tasks', (select jsonb_agg(pg_temp.on_old(to_jsonb(t))) from public.tasks as t),
      'statuses', (select jsonb_agg(pg_temp.on_old(to_jsonb(s))) from public.block_statuses as s),
      'exceptions', (select jsonb_agg(pg_temp.on_old(to_jsonb(e))) from public.block_exceptions as e)
    )),
    array[current_setting('test.new')::uuid]
  )
$test$, 'a split is undone together with the later work');
select results_eq(
  $$select b.id::text, b.start_local::text, b.recurrence from public.blocks as b$$,
  $$values ('b0000000-0000-0000-0000-000000000001'::text, '2026-12-01 18:00:00'::text, '{"freq":"daily"}'::jsonb)$$,
  'there is one whole series again'
);
select results_eq(
  $$select t.title, t.block_id::text, t.occurrence_date, t.due_date from public.tasks as t order by t.title$$,
  $$values ('Added'::text, 'b0000000-0000-0000-0000-000000000001'::text, '2026-12-13'::date, '2026-12-13'::date),
    ('Old', 'b0000000-0000-0000-0000-000000000001', '2026-12-12', '2026-12-12')$$,
  'the task added to the second half stays'
);
select results_eq(
  $$select s.block_id::text, s.occurrence_date, s.status from public.block_statuses as s$$,
  $$values ('b0000000-0000-0000-0000-000000000001'::text, '2026-12-14'::date, 'done'::text)$$,
  'the day done in the second half stays done'
);
select results_eq(
  $$select e.block_id::text, e.occurrence_date, e.kind from public.block_exceptions as e$$,
  $$values ('b0000000-0000-0000-0000-000000000001'::text, '2026-12-15'::date, 'cancelled'::text)$$,
  'the day deleted from the second half stays deleted'
);

-- 2. One day was moved; later the user moved another one and added a task to the first
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-12', 'modified', '2026-12-16 07:00'),
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '2026-12-20', 'modified', '2026-12-21 09:00');
update public.tasks set due_date = '2026-12-16' where id = 'f0000000-0000-0000-0000-000000000001';
insert into public.tasks (id, user_id, title, block_id, occurrence_date, due_date) values
  ('f0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Later', 'b0000000-0000-0000-0000-000000000001', '2026-12-12', '2026-12-16');
select public.undo_block_changes(
  jsonb_build_array(public.block_snapshot('b0000000-0000-0000-0000-000000000001') || jsonb_build_object(
    'exceptions', (select jsonb_agg(to_jsonb(e)) from public.block_exceptions as e where e.occurrence_date <> '2026-12-12'),
    'tasks', (select jsonb_agg(to_jsonb(t) || case when t.title = 'Old' then '{"due_date":"2026-12-12"}'::jsonb else '{}'::jsonb end)
      from public.tasks as t where t.title <> 'Later')
  )), '{}');
select results_eq(
  $$select e.occurrence_date, e.new_start_local::text from public.block_exceptions as e order by e.occurrence_date$$,
  $$values ('2026-12-15'::date, null::text), ('2026-12-20', '2026-12-21 09:00:00')$$,
  'only the moved day returns, the other one stays where the user put it'
);
select results_eq(
  $$select t.title, t.due_date from public.tasks as t where t.occurrence_date = '2026-12-12' order by t.title$$,
  $$values ('Later'::text, '2026-12-12'::date), ('Old', '2026-12-12')$$,
  'and its tasks are due on their day, also the one added later'
);

select * from finish();
rollback;
