begin;
select plan(16);

-- Blok należący naraz do kursu i projektu: kończenie i „Cofnij” w jednym module nie gubi powiązania z drugim.
-- „Teraz” podajemy wprost; 2026-12-16 to środa.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@test.pl');
-- Test nie dotyczy limitów planu Free
update public.profiles set plan = 'pro';

create function pg_temp.kurs(p_course jsonb, p_blocks jsonb)
returns jsonb language sql as $$
  select public.save_learn_course(c.id, c.updated_at, p_course, null, p_blocks) from public.learn_courses as c where c.title = 'Linux';
$$;
create function pg_temp.projekt(p_change jsonb)
returns jsonb language sql as $$
  select public.save_project(p.id, p.updated_at, p_change) from public.projects as p where p.title = 'Apka';
$$;
create function pg_temp.bloki()
returns jsonb language sql as $$
  select jsonb_agg(public.block_snapshot(b.id) - 'tasks' || jsonb_build_object(
    'tasks', (select jsonb_agg(to_jsonb(t) order by t.occurrence_date) from public.tasks as t where t.block_id = b.id)) order by b.start_local)
  from public.blocks as b;
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select public.ensure_learn(null, null);
select public.ensure_projects(null, null);
select public.save_learn_course(null, null, '{"title":"Linux","platform":"Udemy","lessons":["a","b"],"status":"active"}', null,
  '{"op":"start","start_local":"2026-12-08T18:00","duration_min":60,"days":[1,2,3,4,5,6,7],"timezone":"Europe/Warsaw","title":"Linux"}');
select set_config('test.blok', (select b.id::text from public.blocks as b), true);
insert into public.projects (title, status, area_id) select 'Apka', 'wip', a.id from public.project_areas as a where a.name = 'Studia';
insert into public.project_tasks (id, project_id, title)
select v.id::uuid, p.id, v.title from public.projects as p
cross join (values ('00000000-0000-0000-0000-00000000a101', 'Pierwsze'), ('00000000-0000-0000-0000-00000000a102', 'Drugie')) as v (id, title);
select public.set_block_project(current_setting('test.blok')::uuid, (select p.id from public.projects as p), 'calendar');
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date, project_task_id) values
  ('00000000-0000-0000-0000-00000000000a', 'x', current_setting('test.blok')::uuid, '2026-12-17', '2026-12-17', '00000000-0000-0000-0000-00000000a101'),
  ('00000000-0000-0000-0000-00000000000a', 'x', current_setting('test.blok')::uuid, '2026-12-18', '2026-12-18', '00000000-0000-0000-0000-00000000a102');
select set_config('test.przed', pg_temp.bloki()::text, true);

-- Koniec kursu: seria, która się nie zaczęła, znika w całości i wraca z oboma powiązaniami
select set_config('test.undo', pg_temp.kurs('{"status":"plan"}', '{"op":"end","now":"2026-12-08T12:00"}')::text, true);
select is((select count(*) from public.blocks), 0::bigint, 'koniec kursu usuwa blok');
select is((select count(*) from public.project_tasks), 2::bigint, 'zadania projektu zostają');
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select is(pg_temp.bloki(), current_setting('test.przed')::jsonb, 'cofnięcie w Nauce oddaje też projekt, pochodzenie i zadania projektu');

-- To samo z Projektów
select set_config('test.undo', pg_temp.projekt(
  '{"project":{"deleted_at":"2026-12-08T11:00:00Z"},"blocks":[{"op":"end","now":"2026-12-08T12:00","origins":["series","project","calendar"],"keep_foreign":false,"after":null}]}')::text, true);
select is((select count(*) from public.learn_course_blocks), 0::bigint, 'usunięcie projektu z przypiętymi usuwa blok kursu');
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.bloki(), current_setting('test.przed')::jsonb, 'cofnięcie w Projektach oddaje też kurs');

-- Nowy termin kursu przejmuje projekt
select set_config('test.undo', pg_temp.kurs('{}',
  '{"op":"replace","now":"2026-12-16T12:00","start_local":"2026-12-17T07:00","duration_min":30,"days":[4],"timezone":"Europe/Warsaw","title":"Linux"}')::text, true);
select results_eq(
  $$select b.start_local, p.title, pb.origin, c.title
    from public.blocks as b
    join public.project_blocks as pb on pb.block_id = b.id join public.projects as p on p.id = pb.project_id
    join public.learn_course_blocks as cb on cb.block_id = b.id join public.learn_courses as c on c.id = cb.course_id order by b.start_local$$,
  $$values ('2026-12-08 18:00'::timestamp, 'Apka'::text, 'calendar'::text, 'Linux'::text), ('2026-12-17 07:00', 'Apka', 'calendar', 'Linux')$$,
  'stara i nowa seria mają projekt i kurs'
);
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select is(pg_temp.bloki(), current_setting('test.przed')::jsonb, 'cofnięcie zmiany terminu oddaje jedną serię');

-- Seria projektu, która jest też blokiem kursu: nowa seria dostaje kurs starej
select set_config('test.undo', pg_temp.projekt(jsonb_build_object('blocks', jsonb_build_array(
  '{"op":"end","now":"2026-12-16T12:00","origins":["calendar"],"keep_foreign":false,"after":null}'::jsonb,
  jsonb_build_object('op', 'series', 'start_local', '2026-12-17T19:00', 'duration_min', 30, 'days', '[4]'::jsonb, 'until', null,
    'timezone', 'Europe/Warsaw', 'skip', '[]'::jsonb, 'from', current_setting('test.blok')))))::text, true);
select is((select count(*) from public.learn_course_blocks), 2::bigint, 'zmiana serii w Projektach nie gubi kursu');
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.bloki(), current_setting('test.przed')::jsonb, 'i cofa się dokładnie');

-- Zadanie projektu zmienione między usunięciem bloku a „Cofnij”: wygrywa jego obecny stan
select set_config('test.undo', pg_temp.kurs('{"status":"plan"}', '{"op":"end","now":"2026-12-08T12:00"}')::text, true);
update public.project_tasks set status = 'done', done_on = '2026-12-10', title = 'Pierwsze B' where id = '00000000-0000-0000-0000-00000000a101';
delete from public.project_tasks where id = '00000000-0000-0000-0000-00000000a102';
select lives_ok($$select public.undo_learn_course(current_setting('test.undo')::jsonb)$$, 'cofnięcie przy skasowanym na stałe zadaniu projektu przechodzi');
select results_eq(
  $$select t.title, t.done, t.done_at is not null, t.project_task_id from public.tasks as t order by t.occurrence_date$$,
  $$values ('Pierwsze B'::text, true, true, '00000000-0000-0000-0000-00000000a101'::uuid), ('Drugie', false, false, null)$$,
  'zrobione wraca jako zrobione, a skasowane jako zwykłe zadanie'
);
select is((select count(*) from public.project_log), 0::bigint, 'odtwarzanie nie dopisuje do dziennika');

-- Projekt albo kurs usunięty na stałe w międzyczasie nie blokuje cofnięcia w drugim module
select set_config('test.undo', pg_temp.kurs('{}', '{"op":"end","now":"2026-12-08T12:00"}')::text, true);
delete from public.projects;
select lives_ok($$select public.undo_learn_course(current_setting('test.undo')::jsonb)$$, 'cofnięcie w Nauce po trwałym usunięciu projektu');
select results_eq(
  $$select (select count(*) from public.blocks), (select count(*) from public.learn_course_blocks), (select count(*) from public.project_blocks)$$,
  $$values (1::bigint, 1::bigint, 0::bigint)$$, 'blok wraca tylko z kursem'
);

-- Wynik zapisu kursu sprzed tej migracji (karta otwarta w trakcie wdrożenia) nie ma powiązań w migawce
select set_config('test.undo', pg_temp.kurs('{}', '{"op":"end","now":"2026-12-08T12:00"}')::text, true);
select lives_ok(
  $$select public.undo_learn_course(jsonb_set(current_setting('test.undo')::jsonb, '{blocks_before,0}',
      (current_setting('test.undo')::jsonb #> '{blocks_before,0}') - 'course_link' - 'project_link'))$$,
  'stara migawka też się cofa'
);
select is((select count(*) from public.learn_course_blocks), 1::bigint, 'z powiązaniem z kursem');

select * from finish();
rollback;
