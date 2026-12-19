begin;
select plan(16);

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
insert into public.habits (id, user_id, name)
values ('a5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Habit');
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from)
values ('a5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-000000000001', '2026-12-01');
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
select results_eq(
  $$select right(hb.block_id::text, 1), hb.valid_from, hb.valid_to from public.habit_blocks as hb$$,
  $$values ('1'::text, '2026-12-01'::date, null::date)$$,
  'the habit has its one link without an end again'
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

-- 3. The due date of a project moved earlier, the way the app saves it. A decided day after the new date keeps the series
-- alive up to it. The user then works on the series in the Calendar, which does not change the version of the project.
delete from public.blocks;
delete from public.habit_blocks;
insert into public.project_areas (id, name) values ('a1000000-0000-0000-0000-000000000001', 'Area');
insert into public.projects (id, title, area_id, status, due_on)
values ('a2000000-0000-0000-0000-000000000001', 'Project', 'a1000000-0000-0000-0000-000000000001', 'wip', current_date + 20);
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence)
values ('b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Project', current_date + 1 + time '18:00', 60, 'Europe/Warsaw',
  jsonb_build_object('freq', 'daily', 'until', to_char(current_date + 20, 'YYYY-MM-DD')));
insert into public.project_blocks (block_id, project_id, origin)
values ('b0000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000001', 'series');
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from)
values ('a5000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-000000000003', current_date + 1);
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date)
select '00000000-0000-0000-0000-00000000000a', 'Day ' || d.nr, 'b0000000-0000-0000-0000-000000000003', current_date + d.nr, current_date + d.nr
from unnest(array[5, 12, 18]) as d (nr);
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  ('b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', current_date + 13, 'modified', current_date + 13 + time '07:00'),
  ('b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', current_date + 19, 'cancelled', null);
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at)
values ('b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', current_date + 15, 'done', now());
select set_config('test.before', public.block_snapshot('b0000000-0000-0000-0000-000000000003')::text, true);
select set_config('test.version', (select p.updated_at::text from public.projects as p), true);

select set_config('test.undo', public.save_project('a2000000-0000-0000-0000-000000000001', current_setting('test.version')::timestamptz, jsonb_build_object(
  'project', jsonb_build_object('due_on', current_date + 10),
  'blocks', jsonb_build_array(jsonb_build_object('op', 'until', 'block', 'b0000000-0000-0000-0000-000000000003', 'until', to_char(current_date + 10, 'YYYY-MM-DD')))
))::text, true);
select results_eq(
  $$select (b.recurrence ->> 'until')::date, (select count(*) from public.block_exceptions as e where e.kind = 'cancelled') from public.blocks as b$$,
  $$values (current_date + 15, 4::bigint)$$,
  'the series ends with the decided day, and the days before it are cancelled'
);

insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  ('b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', current_date + 3, 'cancelled', null),
  ('b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', current_date + 5, 'modified', current_date + 6 + time '07:00');
update public.tasks set due_date = current_date + 6 where title = 'Day 5';
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date)
values ('00000000-0000-0000-0000-00000000000a', 'Later', 'b0000000-0000-0000-0000-000000000003', current_date + 4, current_date + 4);

select lives_ok($test$
  select public.undo_project(current_setting('test.undo')::jsonb || '{"blocks_before":[]}'),
    public.undo_block_changes((
      select jsonb_build_array(n.snapshot || jsonb_build_object(
        'block', n.snapshot -> 'block' || jsonb_build_object('recurrence', o.snapshot #> '{block,recurrence}'),
        'exceptions', (select jsonb_agg(to_jsonb(e)) from public.block_exceptions as e where e.occurrence_date <= current_date + 10)
          || (o.snapshot -> 'exceptions'),
        'tasks', (select jsonb_agg(to_jsonb(t)) from public.tasks as t where t.title <> 'Later')
          || (select jsonb_agg(x.value) from jsonb_array_elements(o.snapshot -> 'tasks') as x (value) where x.value ->> 'title' <> 'Day 5')
      ))
      from (select public.block_snapshot('b0000000-0000-0000-0000-000000000003') as snapshot) as n,
        (select current_setting('test.before')::jsonb as snapshot) as o
    ), '{}')
$test$, 'the date and the series are undone');
select results_eq(
  $$select p.due_on, p.updated_at from public.projects as p$$,
  $$select current_date + 20, current_setting('test.version')::timestamptz$$,
  'the project has its old date and version'
);
select is(
  (select b.recurrence from public.blocks as b), current_setting('test.before')::jsonb #> '{block,recurrence}',
  'the series lasts as long as before'
);
select results_eq(
  $$select e.occurrence_date - current_date, e.kind from public.block_exceptions as e order by e.occurrence_date$$,
  $$values (3, 'cancelled'::text), (5, 'modified'), (13, 'modified'), (19, 'cancelled')$$,
  'the old days return next to the ones changed in the Calendar later'
);
select results_eq(
  $$select t.title, t.due_date - current_date from public.tasks as t order by t.title$$,
  $$values ('Day 12'::text, 12), ('Day 18', 18), ('Day 5', 6), ('Later', 4)$$,
  'the lost tasks return, the later ones stay'
);
select results_eq(
  $$select s.occurrence_date - current_date, s.status from public.block_statuses as s$$,
  $$values (15, 'done'::text)$$,
  'the decided day stays decided'
);
select results_eq(
  $$select hb.valid_from - current_date, hb.valid_to from public.habit_blocks as hb$$,
  $$values (1, null::date)$$,
  'the habit keeps its link'
);

select * from finish();
rollback;
