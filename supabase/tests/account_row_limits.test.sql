begin;
select plan(26);

-- A: Free account at the limits, B: somebody else
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000117a1', 'rows-a@test.pl', '{"display_name":"A"}'),
       ('00000000-0000-0000-0000-0000000117b1', 'rows-b@test.pl', '{"display_name":"B"}');
-- Files can be uploaded only after the age is confirmed
update public.profiles set age_confirmed_at = now();
update public.profiles set timezone = 'UTC' where user_id::text like '00000000-0000-0000-0000-0000000117__';

select ok(not has_function_privilege('authenticated', 'public.stale_account_files(int)', 'execute')
  and not has_function_privilege('anon', 'public.stale_account_files(int)', 'execute'), 'only the server lists files of deleted accounts');
select ok(has_function_privilege('service_role', 'public.stale_account_files(int)', 'execute'), 'and the server may');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000117a1","role":"authenticated"}', true);

-- Rows
insert into public.categories (user_id, name, color, position)
select '00000000-0000-0000-0000-0000000117a1', 'k' || n, '#6b9a78', 100 + n
from generate_series(1, 100 - (select count(*)::int from public.categories)) as n;
select is((select count(*)::int from public.categories), 100, '100 categories fit');
select throws_ok(
  $$insert into public.categories (user_id, name, color, position) values ('00000000-0000-0000-0000-0000000117a1', 'x', '#6b9a78', 999)$$,
  'P0001', 'row_limit:categories', 'the next one does not');
select lives_ok(
  $$insert into public.categories as x (id, user_id, name, color, position)
    select c.id, c.user_id, c.name, c.color, c.position from public.categories as c where c.name = 'k1'
    on conflict (id) do update set name = 'k1 again'$$, 'writing an existing row back is not a new row');
insert into public.food_products (name, kcal, protein, fat, carbs) select 'p' || n, 1, 1, 1, 1 from generate_series(1, 2000) as n;
update public.food_products set deleted_at = now() where name = 'p1';
select throws_ok($$insert into public.food_products (name, kcal, protein, fat, carbs) values ('x', 1, 1, 1, 1)$$,
  'P0001', 'row_limit:food_products', 'deleted products count too');
insert into public.feedback (kind, message) select 'idea', 'm' || n from generate_series(1, 20) as n;
select throws_ok($$insert into public.feedback (kind, message) values ('idea', 'x')$$, 'P0001', 'row_limit:feedback', '20 messages a day');
reset role;
update public.feedback set created_at = now() - interval '25 hours' where user_id = '00000000-0000-0000-0000-0000000117a1';
set local role authenticated;
select lives_ok($$insert into public.feedback (kind, message) values ('idea', 'x')$$, 'and again the next day');

-- Dates
insert into public.habits (id, user_id, name)
select ('11700000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000117a1', 'n' || n
from generate_series(1, 10) as n;
insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
select h.id, h.user_id, current_date - 30, 'daily' from public.habits as h;
select throws_ok(
  $$insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
    values ('11700000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000117a1', 'infinity', 'daily')$$,
  '23514', null, 'a schedule from an infinite date');
select throws_ok(
  $$insert into public.habit_checks (habit_id, user_id, date)
    values ('11700000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000117a1', '1999-12-31')$$,
  '23514', null, 'a check before 2000');
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence)
values ('11700000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000117a1', 'Block', '2026-01-01 12:00', 60, 'UTC', '{"freq":"daily"}');
select throws_ok(
  $$insert into public.block_exceptions (block_id, user_id, occurrence_date, kind)
    values ('11700000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000117a1', '2100-01-01', 'cancelled')$$,
  '23514', null, 'an exception after 2099');
select throws_ok(
  $$insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at)
    values ('11700000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000117a1', '5000-01-01', 'done', now())$$,
  '23514', null, 'a status after 2099');
select throws_ok(
  $$insert into public.tasks (user_id, title, block_id, occurrence_date)
    values ('00000000-0000-0000-0000-0000000117a1', 'T', '11700000-0000-0000-0000-0000000000b1', '5000-01-01')$$,
  '23514', null, 'a task after 2099');
select throws_ok(
  $$insert into public.workout_templates (user_id, name, plan_since) values ('00000000-0000-0000-0000-0000000117a1', 'T', '-infinity')$$,
  '23514', null, 'a template plan without a start');

-- Courses
select throws_ok(
  $$select public.save_learn_course(null, null, '{"title":"K","platform":"Inna","lessons":["a"]}',
    '{"op":"add","from":1,"to":2000000000,"date":"2026-12-01","minutes":30}', null)$$,
  '22023', 'lesson_range', 'a huge range of lessons');
select lives_ok(
  $$select public.save_learn_course(null, null, '{"title":"K","platform":"Inna","lessons":["a","b"],"done":1}',
    '{"op":"add","from":1,"to":1,"date":"2026-12-01","minutes":30}', null)$$, 'an ordinary one works');

-- Habits on the Free plan
insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
values ('11700000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000117a1', current_date + 300, 'paused');
select throws_ok(
  $$insert into public.habits (user_id, name) values ('00000000-0000-0000-0000-0000000117a1', 'n11')$$,
  'P0001', 'limit_free:habits', 'a pause planned for later does not free a place');
insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
values ('11700000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000117a1', current_date, 'paused');
select lives_ok(
  $$insert into public.habits (user_id, name) values ('00000000-0000-0000-0000-0000000117a1', 'n11')$$, 'a pause from today does');
select throws_ok(
  $$insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
    values ('11700000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000117a1', current_date + 1, 'daily')$$,
  'P0001', 'limit_free:habits', 'a return planned for tomorrow takes a place');
select throws_ok(
  $$update public.habit_schedules set valid_from = current_date + 400
    where habit_id = '11700000-0000-0000-0000-000000000002' and schedule_type = 'paused'$$,
  '42501', 'habit_schedule_key', 'the pause cannot be moved');

-- Files
insert into storage.objects (bucket_id, name)
select 'avatars', '00000000-0000-0000-0000-0000000117a1/' || n || '.png' from generate_series(1, 20) as n;
select throws_ok($$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-0000000117a1/x.png')$$,
  '42501', null, 'a full folder takes no more files');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000117b1","role":"authenticated"}', true);
select lives_ok($$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-0000000117b1/b.png')$$,
  'the folder of another account has its own room');
reset role;
select set_config('request.jwt.claims', '', true);
update public.profiles set avatar_path = '00000000-0000-0000-0000-0000000117a1/1.png' where user_id = '00000000-0000-0000-0000-0000000117a1';
insert into storage.objects (bucket_id, name) values ('page-icons', '00000000-0000-0000-0000-0000000117a1/i.png'),
  ('page-icons', '00000000-0000-0000-0000-0000000117ff/i.png');
select is((select count(*)::int from public.stale_account_files(100)), 0, 'fresh files wait a day');
update storage.objects set created_at = now() - interval '2 days' where name like '00000000-0000-0000-0000-0000000117%';
select is((select count(*)::int from public.stale_account_files(100) as f where f.path like '%117a1/%'), 19, 'the photo in use and the icon of a live account stay');
select ok((select bool_or(f.bucket = 'page-icons' and f.path like '%117ff/i.png') from public.stale_account_files(100) as f), 'the icon of a missing account goes');

-- Images: accounts take turns
insert into storage.objects (bucket_id, name)
select 'page-images', '00000000-0000-0000-0000-0000000117a1/' || n || '.png' from generate_series(1, 5) as n
union all select 'page-images', '00000000-0000-0000-0000-0000000117b1/b.png';
select public.stale_page_images(1);
update public.page_images_unused set since = now() - case when path like '%117a1/%' then interval '3 days' else interval '2 days' end;
select ok((select bool_or(s.path like '%117b1/%') from public.stale_page_images(2) as s (path)), 'one account does not hold up another');

select * from finish();
rollback;
