begin;
select plan(12);

-- Sport: samopoczucie po biegu, powód niezrobionego treningu, szkic wpisu, początek liczenia dni szablonu.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-0000000050a1', 's0a1@test.pl'),
  ('00000000-0000-0000-0000-0000000050a2', 's0a2@test.pl');

insert into public.sport_sessions (id, user_id, type, title, start_local)
values
  ('00000000-0000-0000-0000-0000000051a1', '00000000-0000-0000-0000-0000000050a1', 'run', 'Bieg', '2026-12-19 07:00'),
  ('00000000-0000-0000-0000-0000000051a2', '00000000-0000-0000-0000-0000000050a1', 'gym', 'Siłownia', '2026-12-19 18:00'),
  ('00000000-0000-0000-0000-0000000051a3', '00000000-0000-0000-0000-0000000050a1', 'gym', 'Siłownia 2', '2026-12-20 18:00');
insert into public.runs (session_id, user_id)
values ('00000000-0000-0000-0000-0000000051a1', '00000000-0000-0000-0000-0000000050a1');
insert into public.workout_templates (id, user_id, name)
values ('00000000-0000-0000-0000-0000000052a1', '00000000-0000-0000-0000-0000000050a1', 'Push');

select is(
  (select s.draft from public.sport_sessions as s where s.id = '00000000-0000-0000-0000-0000000051a2'),
  false, 'draft domyślnie false'
);
select is(
  (select t.plan_since from public.workout_templates as t where t.id = '00000000-0000-0000-0000-0000000052a1'),
  current_date, 'plan_since domyślnie dzień migracji/wstawienia'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000050a1","role":"authenticated"}', true);

select lives_ok(
  $$update public.runs set feeling = 'great' where session_id = '00000000-0000-0000-0000-0000000051a1'$$,
  'samopoczucie great przechodzi'
);
select throws_ok(
  $$update public.runs set feeling = 'super' where session_id = '00000000-0000-0000-0000-0000000051a1'$$,
  '23514', null, 'samopoczucie spoza listy odrzucone'
);
select throws_ok(
  $$update public.sport_sessions set skip_reason = 'tired' where id = '00000000-0000-0000-0000-0000000051a2'$$,
  '23514', null, 'powód bez skipped_at odrzucony'
);
select lives_ok(
  $$update public.sport_sessions set skip_reason = 'tired', skipped_at = now() where id = '00000000-0000-0000-0000-0000000051a2'$$,
  'powód ze skipped_at przechodzi'
);
select throws_ok(
  $$update public.sport_sessions set draft = true, completed = true where id = '00000000-0000-0000-0000-0000000051a3'$$,
  '23514', null, 'szkic ukończonego treningu odrzucony'
);
select lives_ok(
  $$update public.sport_sessions set draft = true where id = '00000000-0000-0000-0000-0000000051a3'$$,
  'szkic otwartej siłowni przechodzi'
);
select throws_ok(
  $$update public.sport_sessions set draft = true where id = '00000000-0000-0000-0000-0000000051a2'$$,
  '23514', null, 'szkic niezrobionego treningu odrzucony'
);
select throws_ok(
  $$update public.sport_sessions set draft = true where id = '00000000-0000-0000-0000-0000000051a1'$$,
  '23514', null, 'szkic biegu odrzucony'
);

-- B nie zmieni wierszy A (RLS: zero wierszy)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000050a2","role":"authenticated"}', true);
update public.runs set feeling = 'pain' where session_id = '00000000-0000-0000-0000-0000000051a1';
update public.sport_sessions set skip_reason = 'injury' where id = '00000000-0000-0000-0000-0000000051a2';

reset role;
select is(
  (select r.feeling from public.runs as r where r.session_id = '00000000-0000-0000-0000-0000000051a1'),
  'great', 'B nie zmienia biegu A'
);
select is(
  (select s.skip_reason from public.sport_sessions as s where s.id = '00000000-0000-0000-0000-0000000051a2'),
  'tired', 'B nie zmienia treningu A'
);

select * from finish();
rollback;
