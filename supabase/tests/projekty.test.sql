begin;
select plan(118);

-- Projekty: przejęcie, zapis z kamieniami, zadaniami i blokami, wspólne odhaczanie, cofanie, obszary, limit i Kosz.
-- „Teraz” dla bloków podajemy wprost; 2026-12-16 to środa. Operacja „until” bierze je z zegara, więc ma daty z 2036.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.pl');
-- Limity Free sprawdza tylko konto C
update public.profiles set plan = 'pro' where user_id <> '00000000-0000-0000-0000-00000000000c';

insert into public.categories (id, user_id, name, color, position, hidden) values
  ('00000000-0000-0000-0000-00000000a0c1', '00000000-0000-0000-0000-00000000000a', 'Praca', '#3b82f6', 4, false),
  ('00000000-0000-0000-0000-00000000b0c1', '00000000-0000-0000-0000-00000000000b', ' projekty', '#3b82f6', 0, true);
insert into public.habits (id, user_id, name) values
  ('00000000-0000-0000-0000-00000000a010', '00000000-0000-0000-0000-00000000000a', 'Notatki');

-- Zapis projektu na jego bieżącej wersji
create function pg_temp.zapisz(p_id uuid, p_change jsonb)
returns jsonb language sql as $$
  select public.save_project(p_id, (select p.updated_at from public.projects as p where p.id = p_id), p_change);
$$;
-- Projekt „W toku” w obszarze „Własne”, od razu z blokami
create function pg_temp.nowy(p_title text, p_blocks jsonb)
returns uuid language sql as $$
  select (public.save_project(null, null, jsonb_build_object(
    'project', jsonb_build_object('title', p_title, 'status', 'wip',
      'area_id', (select a.id from public.project_areas as a where a.name = 'Własne')),
    'blocks', p_blocks)) ->> 'id')::uuid;
$$;
-- Wszystko, co „Cofnij” ma oddać: projekt z kamieniami, zadaniami, dziennikiem i każdy jego blok z zawartością
create function pg_temp.stan(p_id uuid)
returns jsonb language sql as $$
  select jsonb_build_object(
    'projekt', (select to_jsonb(p) from public.projects as p where p.id = p_id),
    'kamienie', (select jsonb_agg(to_jsonb(m) order by m.id) from public.project_milestones as m where m.project_id = p_id),
    'zadania', (select jsonb_agg(to_jsonb(t) order by t.id) from public.project_tasks as t where t.project_id = p_id),
    'dziennik', (select jsonb_agg(to_jsonb(l) order by l.id) from public.project_log as l where l.project_id = p_id),
    'bloki', (select jsonb_agg(public.block_snapshot(b.id) - array['tasks', 'exceptions', 'statuses', 'habit_blocks'] || jsonb_build_object(
        'tasks', (select jsonb_agg(to_jsonb(t) order by t.id) from public.tasks as t where t.block_id = b.id),
        'exceptions', (select jsonb_agg(to_jsonb(e) order by e.occurrence_date) from public.block_exceptions as e where e.block_id = b.id),
        'statuses', (select jsonb_agg(to_jsonb(s) order by s.occurrence_date) from public.block_statuses as s where s.block_id = b.id),
        'habit_blocks', (select jsonb_agg(to_jsonb(hb) order by hb.habit_id) from public.habit_blocks as hb where hb.block_id = b.id)
      ) order by b.id)
      from public.blocks as b join public.project_blocks as pb on pb.block_id = b.id where pb.project_id = p_id)
  );
$$;

-- Sam termin serii test.seria w projekcie test.termin
create function pg_temp.termin(p_until text)
returns jsonb language sql as $$
  select pg_temp.zapisz(current_setting('test.termin')::uuid, jsonb_build_object('blocks', jsonb_build_array(
    jsonb_build_object('op', 'until', 'block', current_setting('test.seria'), 'until', p_until))));
$$;

-- Uprawnienia
select is(
  (select count(*) from unnest(array['project_settings', 'project_areas', 'projects', 'project_milestones', 'project_tasks', 'project_blocks', 'project_log']) as n (tabela)
   cross join unnest(array['select', 'insert', 'update', 'delete']) as u (prawo)
   where has_table_privilege('anon', 'public.' || n.tabela, u.prawo)),
  0::bigint, 'anon nie czyta ani nie zapisuje tabel project_*'
);
select is(
  (select count(*) from unnest(array['project_settings', 'project_areas', 'projects', 'project_milestones', 'project_tasks', 'project_blocks', 'project_log']) as n (tabela)
   cross join unnest(array['select', 'insert', 'update', 'delete']) as u (prawo)
   where has_table_privilege('authenticated', 'public.' || n.tabela, u.prawo)
     and has_table_privilege('service_role', 'public.' || n.tabela, u.prawo)),
  28::bigint, 'authenticated i service_role zarządzają tabelami project_*'
);
select results_eq(
  $$select count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')),
           count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))
    from pg_catalog.pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'project_now', 'project_today', 'project_category', 'block_snapshot', 'end_future_blocks', 'restore_blocks', 'ensure_projects',
      'save_project', 'undo_project', 'set_block_project', 'delete_project_area', 'undo_delete_project_area')$$,
  $$values (12::bigint, 0::bigint)$$,
  '12 funkcji wykonuje authenticated, a anon żadnej'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select throws_ok($$select public.project_category()$$, 'P0002', 'projects_not_ready', 'bez założonego modułu bloków nie ma');

-- Przejęcie
select set_config('test.stare', '[
  {"title":"Rhytm","area":" firma","status":"wip","resumed_on":"2026-12-13","due_on":"2027-01-31","repo":"github.com/x/y","source_row_id":"00000000-0000-0000-0000-00000000a004","created_at":"2026-01-02T10:00:00Z"},
  {"title":"Drony","area":"Nieznany","status":"plan","color":2,"source_row_id":"00000000-0000-0000-0000-00000000a005"},
  {"title":"Stary","status":"done","source_row_id":"00000000-0000-0000-0000-00000000a006","deleted_at":"2026-12-01T10:00:00Z"}
]', true);
select is(public.ensure_projects(array['Firma', 'studia', 'FIRMA'], current_setting('test.stare')::jsonb), true, 'pierwsze wejście zakłada moduł');
select is(public.ensure_projects(array['Inny'], current_setting('test.stare')::jsonb), false, 'drugie nic nie robi');
select results_eq(
  $$select a.name from public.project_areas as a order by a.position$$,
  $$values ('Studia'::text), ('Własne'), ('Klient'), ('Praca'), ('Firma')$$,
  'cztery obszary i jeden ze starej tabeli, bez powtórzeń'
);
select results_eq(
  $$select p.title, a.name, p.status, p.resumed_on, p.due_on, p.finished_on, p.repo, p.plan_hours::int, p.plan_history, p.color::int, p.created_at, p.deleted_at
    from public.projects as p join public.project_areas as a on a.id = p.area_id order by p.source_row_id$$,
  $$values ('Rhytm'::text, 'Firma'::text, 'wip'::text, '2026-12-13'::date, '2027-01-31'::date, null::date, 'github.com/x/y'::text, 3, '[]'::jsonb, 0, '2026-01-02T10:00:00Z'::timestamptz, null::timestamptz),
           ('Drony', 'Własne', 'plan', null, null, null, '', 3, '[]', 2, now(), null),
           ('Stary', 'Własne', 'done', null, null, null, '', 3, '[]', 0, now(), '2026-12-01T10:00:00Z')$$,
  'projekty raz, nieznany obszar to Własne'
);
select throws_ok($$insert into public.project_areas (name) values (' KLIENT ')$$, '23505', null, 'obszar o tej samej nazwie odrzucony');
select throws_ok($$insert into public.project_areas (name) values ('Wszystkie')$$, '23514', null, 'nazwa Wszystkie jest zajęta');

-- Nowy projekt ze stałym blokiem
select set_config('test.nowy', jsonb_build_object(
  'project', jsonb_build_object('title', 'Apka', 'area_id', (select a.id from public.project_areas as a where a.name = 'Studia'),
    'status', 'wip', 'start_on', '2026-12-01', 'due_on', '2027-01-31', 'plan_hours', 4),
  'milestones', '[{"id":null,"name":"Szkic","start_on":"2026-12-01","end_on":"2026-12-20","position":0},
                  {"id":null,"name":"Wydanie","start_on":"2026-12-21","end_on":"2027-01-31","position":1}]'::jsonb,
  'blocks', '[{"op":"series","start_local":"2026-12-08T18:00","duration_min":120,"days":[2,4],"until":"2027-01-31","timezone":"Europe/Warsaw","skip":["2026-12-24","2026-12-25"],"from":null}]'::jsonb,
  'log', '["projekt dodany"]'::jsonb)::text, true);
select set_config('test.undo', public.save_project(null, null, current_setting('test.nowy')::jsonb)::text, true);
select results_eq(
  $$select b.title, b.start_local, b.duration_min, b.recurrence, b.remind, pb.origin, c.name, c.color, c.position, s.category_id = c.id,
      (select array_agg(e.occurrence_date) from public.block_exceptions as e where e.block_id = b.id and e.kind = 'cancelled')
    from public.project_blocks as pb
    join public.blocks as b on b.id = pb.block_id
    join public.categories as c on c.id = b.category_id
    join public.project_settings as s on s.user_id = b.user_id
    where pb.project_id = (current_setting('test.undo')::jsonb ->> 'id')::uuid$$,
  $$values ('Apka'::text, '2026-12-08 18:00'::timestamp, 120, '{"freq":"custom","byWeekday":[2,4],"until":"2027-01-31"}'::jsonb, true,
    'series'::text, 'Projekty'::text, '#7c3aed'::text, 5, true, array['2026-12-24']::date[])$$,
  'stały blok w nowej kategorii Projekty, z odwołanym tylko tym dniem skip, który jest w serii'
);
select results_eq(
  $$select (select count(*) from public.project_milestones), (select array_agg(l.text) from public.project_log as l),
      (select l.day = public.project_today() from public.project_log as l)$$,
  $$values (2::bigint, array['projekt dodany'], true)$$,
  'kamienie i wpis dziennika z dzisiejszą datą'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select results_eq(
  $$select (select count(*) from public.projects as p where p.title = 'Apka'), (select count(*) from public.project_milestones),
      (select count(*) from public.project_log), (select count(*) from public.blocks)$$,
  $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'cofnięcie nowego projektu kasuje go na stałe z kamieniami, dziennikiem i blokiem'
);
select throws_ok(
  $$select pg_temp.nowy('X', '[{"op":"cos"}]')$$,
  '22023', 'unknown_block_op', 'nieznana operacja odrzucona'
);
select is((select count(*) from public.projects as p where p.title = 'X'), 0::bigint, 'i nic się nie zapisuje');

-- Zadania z blokami. Sam zapis zadań nie patrzy na wersję projektu.
select set_config('test.apka', public.save_project(null, null, current_setting('test.nowy')::jsonb - 'blocks') ->> 'id', true);
select set_config('test.wersja', (select p.updated_at::text from public.projects as p where p.title = 'Apka'), true);
select set_config('test.undo', public.save_project(current_setting('test.apka')::uuid, null, jsonb_build_object(
  'tasks', jsonb_build_array(
    jsonb_build_object('id', '00000000-0000-0000-0000-00000000a101', 'title', 'Ekran',
      'milestone_id', (select m.id from public.project_milestones as m where m.name = 'Szkic')),
    '{"id":"00000000-0000-0000-0000-00000000a102","title":"Testy","status":"doing","priority":"hi","due_on":"2026-12-20","note":"n"}'::jsonb,
    '{"id":null,"title":"Gotowe","status":"done"}'::jsonb),
  'blocks', '[{"op":"add","task_id":"00000000-0000-0000-0000-00000000a101","start_local":"2026-12-17T10:00","duration_min":60,"timezone":"Europe/Warsaw"},
              {"op":"add","task_id":"00000000-0000-0000-0000-00000000a101","start_local":"2026-12-18T10:00","duration_min":60,"timezone":"Europe/Warsaw"},
              {"op":"add","task_id":null,"start_local":"2026-12-19T10:00","duration_min":60,"timezone":"Europe/Warsaw"}]'::jsonb))::text, true);
select results_eq(
  $$select t.title, t.status, t.priority, t.due_on, t.done_on = public.project_today(), t.note, t.milestone_id is not null
    from public.project_tasks as t order by t.title$$,
  $$values ('Ekran'::text, 'todo'::text, 'mid'::text, null::date, null::boolean, ''::text, true),
           ('Gotowe', 'done', 'mid', null, true, '', false), ('Testy', 'doing', 'hi', '2026-12-20', null, 'n', false)$$,
  'zadania z domyślnymi wartościami, a zrobione ma dzisiejszy dzień'
);
select results_eq(
  $$select b.title, b.start_local, pb.origin, t.title, t.occurrence_date, t.due_date, t.project_task_id
    from public.blocks as b join public.project_blocks as pb on pb.block_id = b.id left join public.tasks as t on t.block_id = b.id
    order by b.start_local$$,
  $$values ('Apka'::text, '2026-12-17 10:00'::timestamp, 'project'::text, 'Ekran'::text, '2026-12-17'::date, '2026-12-17'::date, '00000000-0000-0000-0000-00000000a101'::uuid),
           ('Apka', '2026-12-18 10:00', 'project', 'Ekran', '2026-12-18', '2026-12-18', '00000000-0000-0000-0000-00000000a101'),
           ('Apka', '2026-12-19 10:00', 'project', null, null, null, null)$$,
  'bloki jednorazowe z zadaniem na liście'
);
select is((select count(*) from public.categories as c where c.name = 'Projekty'), 1::bigint, 'kategoria jest jedna');
select is((select p.updated_at::text from public.projects as p where p.title = 'Apka'), current_setting('test.wersja'), 'wersja projektu bez zmian');
select throws_ok(
  $$select pg_temp.zapisz(current_setting('test.apka')::uuid, '{"blocks":[{"op":"add","task_id":"00000000-0000-0000-0000-00000000a1ff","start_local":"2026-12-17T10:00","duration_min":60,"timezone":"Europe/Warsaw"}]}')$$,
  'P0002', 'task_not_found', 'blok z zadaniem spoza projektu odrzucony'
);

-- Wspólne odhaczanie
update public.tasks set done = true, done_at = now() where occurrence_date = '2026-12-17';
select results_eq(
  $$select pt.status, pt.done_on = public.project_today(), (select array_agg(t.done and t.done_at is not null) from public.tasks as t where t.project_task_id = pt.id)
    from public.project_tasks as pt where pt.id = '00000000-0000-0000-0000-00000000a101'$$,
  $$values ('done'::text, true, array[true, true])$$,
  'odhaczenie w jednym bloku kończy zadanie projektu i odhacza je w drugim'
);
select results_eq($$select array_agg(l.text order by l.created_at) from public.project_log as l where l.text like '%Ekran'$$,
  $$values (array['zrobione: Ekran'])$$, 'z jednym wpisem w dzienniku');
update public.tasks set done = false, done_at = null where occurrence_date = '2026-12-18';
select results_eq(
  $$select pt.status, pt.done_on, (select array_agg(t.done or t.done_at is not null) from public.tasks as t where t.project_task_id = pt.id)
    from public.project_tasks as pt where pt.id = '00000000-0000-0000-0000-00000000a101'$$,
  $$values ('todo'::text, null::date, array[false, false])$$,
  'odznaczenie wraca do „Do zrobienia” wszędzie'
);
select results_eq($$select array_agg(l.text order by l.created_at) from public.project_log as l where l.text like '%Ekran'$$,
  $$values (array['zrobione: Ekran', 'do zrobienia: Ekran'])$$, 'i ma swój jeden wpis');
update public.project_tasks set status = 'done', done_on = '2026-12-10' where id = '00000000-0000-0000-0000-00000000a101';
select results_eq(
  $$select array_agg(t.done), array_agg(distinct t.done_at), (select count(*) from public.project_log as l where l.text like '%Ekran')
    from public.tasks as t where t.project_task_id = '00000000-0000-0000-0000-00000000a101'$$,
  $$values (array[true, true], array[least(now(), '2026-12-10T12:00Z'::timestamptz)], 2::bigint)$$,
  'odhaczenie w projekcie odhacza każdy wiersz w Kalendarzu, bez wpisu z wyzwalacza'
);
update public.project_tasks set status = 'doing', done_on = null where id = '00000000-0000-0000-0000-00000000a101';
update public.tasks set title = 'Ekran A' where occurrence_date = '2026-12-17';
select results_eq(
  $$select pt.title, pt.status, (select array_agg(t.title) from public.tasks as t where t.project_task_id = pt.id)
    from public.project_tasks as pt where pt.id = '00000000-0000-0000-0000-00000000a101'$$,
  $$values ('Ekran A'::text, 'doing'::text, array['Ekran A', 'Ekran A'])$$,
  'nazwa z Kalendarza idzie do projektu i drugiego bloku, a „W toku” zostaje'
);
update public.project_tasks set title = 'Ekran B' where id = '00000000-0000-0000-0000-00000000a101';
select results_eq($$select distinct t.title from public.tasks as t where t.project_task_id is not null$$, $$values ('Ekran B'::text)$$, 'i z projektu do Kalendarza');
select is((select count(*) from public.project_log as l where l.text like '%Ekran%'), 2::bigint, 'zmiana nazwy nie dopisuje do dziennika');

-- Strefa z profilu
update public.profiles set timezone = 'Mars/Baza' where user_id = '00000000-0000-0000-0000-00000000000a';
select lives_ok($$update public.tasks set done = true, done_at = now() where occurrence_date = '2026-12-17'$$, 'zła strefa nie blokuje odhaczenia');
select is((select pt.done_on from public.project_tasks as pt where pt.title = 'Ekran B'), (now() at time zone 'UTC')::date, 'wtedy liczy się dzień UTC');
update public.tasks set done = false, done_at = null where occurrence_date = '2026-12-17';
update public.profiles set timezone = 'Pacific/Kiritimati' where user_id = '00000000-0000-0000-0000-00000000000a';
update public.tasks set done = true, done_at = now() where occurrence_date = '2026-12-17';
select is((select pt.done_on from public.project_tasks as pt where pt.title = 'Ekran B'), (now() at time zone 'Pacific/Kiritimati')::date, 'dzień zrobienia w strefie z profilu');
update public.profiles set timezone = 'Europe/Warsaw' where user_id = '00000000-0000-0000-0000-00000000000a';
update public.tasks set done = false, done_at = null where occurrence_date = '2026-12-17';

-- Zadanie projektu wpisane na listę bloku z Kalendarza
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone) values
  ('00000000-0000-0000-0000-00000000a040', '00000000-0000-0000-0000-00000000000a', 'Bez projektu', '2026-12-28 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a041', '00000000-0000-0000-0000-00000000000a', 'Inny projekt', '2026-12-28 09:00', 30, 'Europe/Warsaw');
select public.set_block_project('00000000-0000-0000-0000-00000000a041', (select p.id from public.projects as p where p.title = 'Drony'), 'calendar');
update public.project_tasks set status = 'done', done_on = '2026-12-10' where title = 'Testy';
insert into public.tasks (id, user_id, title, block_id, occurrence_date, due_date, project_task_id) values
  ('00000000-0000-0000-0000-00000000a201', '00000000-0000-0000-0000-00000000000a', 'stara nazwa', '00000000-0000-0000-0000-00000000a040', '2026-12-28', '2026-12-28', '00000000-0000-0000-0000-00000000a102'),
  ('00000000-0000-0000-0000-00000000a202', '00000000-0000-0000-0000-00000000000a', 'stara nazwa', '00000000-0000-0000-0000-00000000a041', '2026-12-28', '2026-12-28', '00000000-0000-0000-0000-00000000a102'),
  ('00000000-0000-0000-0000-00000000a203', '00000000-0000-0000-0000-00000000000a', 'bez zadania', '00000000-0000-0000-0000-00000000a041', '2026-12-28', '2026-12-28', '00000000-0000-0000-0000-00000000a1ff');
select results_eq(
  $$select t.title, t.done, t.project_task_id, p.title, pb.origin
    from public.tasks as t join public.project_blocks as pb on pb.block_id = t.block_id join public.projects as p on p.id = pb.project_id
    where t.occurrence_date = '2026-12-28' order by t.id$$,
  $$values ('Testy'::text, true, '00000000-0000-0000-0000-00000000a102'::uuid, 'Apka'::text, 'calendar'::text),
           ('Testy', true, '00000000-0000-0000-0000-00000000a102', 'Drony', 'calendar'), ('bez zadania', false, null, 'Drony', 'calendar')$$,
  'wiersz bierze stan zadania, przypina wolny blok, cudzego projektu nie rusza, a nieznane zadanie pomija'
);
select public.set_block_project('00000000-0000-0000-0000-00000000a041', current_setting('test.apka')::uuid, 'project');
select is((select pb.origin from public.project_blocks as pb where pb.block_id = '00000000-0000-0000-0000-00000000a041' and pb.project_id = current_setting('test.apka')::uuid),
  'project', 'zmiana projektu bloku razem z pochodzeniem');
select public.set_block_project('00000000-0000-0000-0000-00000000a041', null, null);
select is((select count(*) from public.project_blocks as pb where pb.block_id = '00000000-0000-0000-0000-00000000a041'), 0::bigint, 'i odpięcie');
delete from public.blocks where id in ('00000000-0000-0000-0000-00000000a040', '00000000-0000-0000-0000-00000000a041');
select is((select count(*) from public.project_tasks as pt where pt.title = 'Testy'), 1::bigint, 'usunięcie bloku nie usuwa zadania projektu');

-- Wersje
select throws_ok(
  $$select public.undo_project(current_setting('test.undo')::jsonb)$$,
  'P0001', 'project_changed', 'cofnięcie po odhaczeniu zadania odrzucone'
);
select lives_ok(
  $$select public.save_project(current_setting('test.apka')::uuid, current_setting('test.wersja')::timestamptz, '{"project":{"description":"opis"}}')$$,
  'odhaczenie w Kalendarzu nie psuje zapisu z okna projektu'
);
select throws_ok(
  $$select public.save_project(current_setting('test.apka')::uuid, current_setting('test.wersja')::timestamptz, '{"project":{"description":"inny"}}')$$,
  'P0001', 'project_changed', 'zapis ze starej wersji projektu odrzucony'
);
select throws_ok(
  $$select public.save_project(current_setting('test.apka')::uuid, null, '{"milestones":[]}')$$,
  'P0001', 'project_changed', 'i zapis kamieni bez wersji'
);

-- Dwa zapisy cofane kolejno, z kamieniem usuniętym spod zadania
select set_config('test.przed', pg_temp.stan(current_setting('test.apka')::uuid)::text, true);
select set_config('test.undo1', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object(
  'milestones', (select jsonb_agg(to_jsonb(m) || '{"name":"Premiera","position":0}') from public.project_milestones as m where m.name = 'Wydanie') || '[{"id":null,"name":"Nowy"}]'))::text, true);
select results_eq(
  $$select m.name, (select t.milestone_id from public.project_tasks as t where t.title = 'Ekran B') from public.project_milestones as m order by m.name$$,
  $$values ('Nowy'::text, null::uuid), ('Premiera', null)$$,
  'pełna lista kamieni: brakujący znika, a jego zadanie zostaje bez kamienia'
);
select set_config('test.undo2', pg_temp.zapisz(current_setting('test.apka')::uuid,
  '{"tasks":[{"id":"00000000-0000-0000-0000-00000000a101","status":"done"}],"delete_tasks":["00000000-0000-0000-0000-00000000a102"],"log":["usunięto: Testy"]}')::text, true);
select results_eq(
  $$select t.title, t.status, t.done_on = public.project_today(), t.deleted_at is not null from public.project_tasks as t where t.id in ('00000000-0000-0000-0000-00000000a101', '00000000-0000-0000-0000-00000000a102') order by t.id$$,
  $$values ('Ekran B'::text, 'done'::text, true, false), ('Testy', 'done', false, true)$$,
  'zmieniają się tylko podane kolumny, a usunięte zadanie trafia do Kosza'
);
select throws_ok($$select public.undo_project(current_setting('test.undo1')::jsonb)$$, 'P0001', 'project_changed', 'starszego zapisu nie da się cofnąć przed nowszym');
select public.undo_project(current_setting('test.undo2')::jsonb);
select public.undo_project(current_setting('test.undo1')::jsonb);
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'cofnięte po kolei oddają kamienie, zadania i dziennik');

-- Nazwa projektu zmienia tytuły bloków, które mają starą (tytuł bloku mieści 120 znaków)
update public.blocks set title = 'Własna' where start_local = '2026-12-18 10:00';
select set_config('test.przed', pg_temp.stan(current_setting('test.apka')::uuid)::text, true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object('project', jsonb_build_object('title', repeat('a', 130))))::text, true);
select results_eq(
  $$select b.title from public.blocks as b order by b.start_local$$,
  $$values (repeat('a', 120)), ('Własna'), (repeat('a', 120))$$,
  'nowa nazwa przycięta, własna nazwa bloku zostaje'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie oddaje stare nazwy');

-- Przesunięcie, usunięcie i zdjęcie zadania z bloku
select set_config('test.blok', (select b.id::text from public.blocks as b where b.start_local = '2026-12-17 10:00'), true);
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date) values
  ('00000000-0000-0000-0000-00000000000a', 'obce', current_setting('test.blok')::uuid, '2026-12-17', '2026-12-18');
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-17', 'modified', '2026-12-18 12:00');
insert into public.block_statuses (block_id, user_id, occurrence_date, moves, moved_at) values
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-17', 1, '2026-12-08T10:00:00.123456Z');
select set_config('test.przed', pg_temp.stan(current_setting('test.apka')::uuid)::text, true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  jsonb_build_object('op', 'move', 'block', current_setting('test.blok'), 'start_local', '2026-12-21T09:00', 'duration_min', 30))))::text, true);
select results_eq(
  $$select b.start_local, b.duration_min, (select array_agg(distinct t.occurrence_date) || array_agg(distinct t.due_date) from public.tasks as t where t.block_id = b.id),
      (select s.occurrence_date from public.block_statuses as s where s.block_id = b.id), (select count(*) from public.block_exceptions as e where e.block_id = b.id)
    from public.blocks as b where b.id = current_setting('test.blok')::uuid$$,
  $$values ('2026-12-21 09:00'::timestamp, 30, array['2026-12-21', '2026-12-21']::date[], '2026-12-21'::date, 0::bigint)$$,
  'przesunięcie zabiera zadania i licznik na nowy dzień'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie przesunięcia oddaje dzień, zadania i wyjątek');

select set_config('test.undo', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  jsonb_build_object('op', 'detach', 'task_row', (select t.id from public.tasks as t where t.block_id = current_setting('test.blok')::uuid and t.project_task_id is not null)),
  jsonb_build_object('op', 'detach', 'task_row', (select t.id from public.tasks as t where t.title = 'obce')),
  jsonb_build_object('op', 'delete', 'block', (select b.id from public.blocks as b where b.start_local = '2026-12-19 10:00')))))::text, true);
select results_eq(
  $$select b.start_local, (select array_agg(t.title) from public.tasks as t where t.block_id = b.id) from public.blocks as b order by b.start_local$$,
  $$values ('2026-12-17 10:00'::timestamp, array['obce']), ('2026-12-18 10:00', array['Ekran B'])$$,
  'zdjęte samo zadanie projektu, a wskazany blok usunięty'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie oddaje jedno i drugie');

select set_config('test.undo', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  jsonb_build_object('op', 'detach', 'task_row', (select t.id from public.tasks as t where t.block_id = current_setting('test.blok')::uuid and t.project_task_id is not null)),
  jsonb_build_object('op', 'delete', 'block', current_setting('test.blok')))))::text, true);
select is((select count(*) from public.blocks as b where b.id = current_setting('test.blok')::uuid), 0::bigint, 'zdjęcie zadania i usunięcie tego samego bloku');
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'cofa się do stanu sprzed obu');

-- Blok jednorazowy powstały z serii ma decyzje z dawnych dni
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at) values
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-08', 'done', now()),
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-10', 'missed', now());
select set_config('test.przed', pg_temp.stan(current_setting('test.apka')::uuid)::text, true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  jsonb_build_object('op', 'detach', 'task_row', (select t.id from public.tasks as t where t.block_id = current_setting('test.blok')::uuid and t.project_task_id is not null)))))::text, true);
select lives_ok($$select public.undo_project(current_setting('test.undo')::jsonb)$$, 'cofnięcie zdjęcia zadania z bloku z dawnymi decyzjami');
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'decyzje zostają w swoich dniach');
select set_config('test.undo', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  jsonb_build_object('op', 'move', 'block', current_setting('test.blok'), 'start_local', '2026-12-21T09:00', 'duration_min', 30))))::text, true);
select results_eq(
  $$select s.occurrence_date, s.status from public.block_statuses as s where s.block_id = current_setting('test.blok')::uuid order by s.occurrence_date$$,
  $$values ('2026-12-08'::date, 'done'::text), ('2026-12-10', 'missed'), ('2026-12-21', null)$$,
  'przesunięcie zabiera tylko wpis z dnia bloku'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'a cofnięcie go oddaje');
-- Przesunięcie na dzień, który ma już dawną decyzję
select set_config('test.undo', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  jsonb_build_object('op', 'move', 'block', current_setting('test.blok'), 'start_local', '2026-12-10T09:00', 'duration_min', 30))))::text, true);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'dzień z dawną decyzją nie łamie klucza i też się cofa');

-- Zapis samych bloków, potem zmiana stanu projektu: starsze „Cofnij” nie może przywrócić bloku
select set_config('test.undo1', pg_temp.zapisz(current_setting('test.apka')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  jsonb_build_object('op', 'delete', 'block', current_setting('test.blok')))))::text, true);
select set_config('test.undo2', pg_temp.zapisz(current_setting('test.apka')::uuid, '{"project":{"status":"done","finished_on":"2026-12-16"}}')::text, true);
select throws_ok($$select public.undo_project(current_setting('test.undo1')::jsonb)$$, 'P0001', 'project_changed', 'cofnięcie zapisu bloków po zmianie stanu projektu odrzucone');
select public.undo_project(current_setting('test.undo2')::jsonb);
select public.undo_project(current_setting('test.undo1')::jsonb);
select is(pg_temp.stan(current_setting('test.apka')::uuid), current_setting('test.przed')::jsonb, 'po kolei od najnowszego cofa się wszystko');

-- Blok odpięty w Kalendarzu, mimo zadania projektu na liście, wraca odpięty
select public.set_block_project(current_setting('test.blok')::uuid, null, null);
select set_config('test.migawka', public.block_snapshot(current_setting('test.blok')::uuid)::text, true);
delete from public.blocks where id = current_setting('test.blok')::uuid;
select public.restore_blocks(jsonb_build_array(current_setting('test.migawka')::jsonb));
select results_eq(
  $$select (select count(*) from public.tasks as t where t.block_id = current_setting('test.blok')::uuid and t.project_task_id is not null),
      (select count(*) from public.project_blocks as pb where pb.block_id = current_setting('test.blok')::uuid)$$,
  $$values (1::bigint, 0::bigint)$$,
  'odtworzony blok zostaje bez projektu, z zadaniem projektu na liście'
);

-- Zakończenie: codzienna seria od 8.12 i bloki jednorazowe z każdym pochodzeniem
select set_config('test.koniec', pg_temp.nowy('Koniec', '[{"op":"series","start_local":"2026-12-08T18:00","duration_min":60,"days":[1,2,3,4,5,6,7],"until":null,"timezone":"Europe/Warsaw","skip":[],"from":null}]')::text, true);
select set_config('test.seria', (select pb.block_id::text from public.project_blocks as pb where pb.project_id = current_setting('test.koniec')::uuid), true);
select is((select b.recurrence from public.blocks as b where b.id = current_setting('test.seria')::uuid), '{"freq":"custom","byWeekday":[1,2,3,4,5,6,7]}'::jsonb, 'seria bez terminu nie ma końca');
insert into public.project_tasks (id, project_id, title, status, done_on) values
  ('00000000-0000-0000-0000-00000000a301', current_setting('test.koniec')::uuid, 'Moduł', 'todo', null),
  ('00000000-0000-0000-0000-00000000a302', current_setting('test.koniec')::uuid, 'Opis', 'doing', null),
  ('00000000-0000-0000-0000-00000000a303', current_setting('test.koniec')::uuid, 'Plan', 'done', '2026-12-09');
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone) values
  ('00000000-0000-0000-0000-00000000a051', '00000000-0000-0000-0000-00000000000a', 'przyszły', '2026-12-17 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a052', '00000000-0000-0000-0000-00000000000a', 'miniony', '2026-12-15 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a053', '00000000-0000-0000-0000-00000000000a', 'trwający', '2026-12-16 11:30', 60, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a054', '00000000-0000-0000-0000-00000000000a', 'z decyzją', '2026-12-17 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a055', '00000000-0000-0000-0000-00000000000a', 'z obcym', '2026-12-17 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a056', '00000000-0000-0000-0000-00000000000a', 'z Kalendarza', '2026-12-17 08:00', 30, 'Europe/Warsaw');
insert into public.project_blocks (block_id, project_id, origin)
select b.id, current_setting('test.koniec')::uuid, case when b.title = 'z Kalendarza' then 'calendar' else 'project' end
from public.blocks as b where b.id::text like '00000000-0000-0000-0000-00000000a05_';
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at) values
  ('00000000-0000-0000-0000-00000000a054', '00000000-0000-0000-0000-00000000000a', '2026-12-17', 'missed', now());
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date, project_task_id) values
  ('00000000-0000-0000-0000-00000000000a', 'Moduł', '00000000-0000-0000-0000-00000000a051', '2026-12-17', '2026-12-17', '00000000-0000-0000-0000-00000000a301'),
  ('00000000-0000-0000-0000-00000000000a', 'mleko', '00000000-0000-0000-0000-00000000a055', '2026-12-17', '2026-12-17', null),
  ('00000000-0000-0000-0000-00000000000a', 'Plan', current_setting('test.seria')::uuid, '2026-12-09', '2026-12-09', '00000000-0000-0000-0000-00000000a303'),
  ('00000000-0000-0000-0000-00000000000a', 'Moduł', current_setting('test.seria')::uuid, '2026-12-17', '2026-12-17', '00000000-0000-0000-0000-00000000a301'),
  ('00000000-0000-0000-0000-00000000000a', 'telefon', current_setting('test.seria')::uuid, '2026-12-18', '2026-12-18', null),
  ('00000000-0000-0000-0000-00000000000a', 'Opis', current_setting('test.seria')::uuid, '2026-12-20', '2026-12-20', '00000000-0000-0000-0000-00000000a302');
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  (current_setting('test.seria')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-21', 'modified', '2026-12-22 10:00'),
  (current_setting('test.seria')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-23', 'cancelled', null);
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from) values
  ('00000000-0000-0000-0000-00000000a010', '00000000-0000-0000-0000-00000000000a', current_setting('test.seria')::uuid, '2026-12-08');
select set_config('test.przed', pg_temp.stan(current_setting('test.koniec')::uuid)::text, true);

select set_config('test.undo', pg_temp.zapisz(current_setting('test.koniec')::uuid,
  '{"project":{"status":"done","finished_on":"2026-12-16","block_plan":null},"close_open":true,"log":["projekt zakończony"],
    "blocks":[{"op":"end","now":"2026-12-16T12:00","origins":["series","project"],"keep_foreign":true,"after":null}]}')::text, true);
select results_eq(
  $$select b.title from public.blocks as b join public.project_blocks as pb on pb.block_id = b.id
    where pb.project_id = current_setting('test.koniec')::uuid and b.recurrence is null order by b.id$$,
  $$values ('miniony'::text), ('trwający'), ('z decyzją'), ('z obcym'), ('z Kalendarza')$$,
  'znika tylko przyszły blok z projektu; minione, trwające, rozliczone, z obcym zadaniem i z Kalendarza zostają'
);
select results_eq(
  $$select b.recurrence ->> 'until', (select array_agg(t.title order by t.occurrence_date) from public.tasks as t where t.block_id = b.id),
      (select array_agg(e.occurrence_date order by e.occurrence_date) from public.block_exceptions as e where e.block_id = b.id and e.kind = 'cancelled')
    from public.blocks as b where b.id = current_setting('test.seria')::uuid$$,
  $$values ('2026-12-18'::text, array['Plan', 'telefon'], array['2026-12-16', '2026-12-17']::date[])$$,
  'z serii zostaje samo wystąpienie z obcym zadaniem, a dni przed nim są odwołane'
);
select results_eq(
  $$select t.title, t.status, t.done_on from public.project_tasks as t where t.project_id = current_setting('test.koniec')::uuid order by t.id$$,
  $$values ('Moduł'::text, 'done'::text, public.project_today()), ('Opis', 'done', public.project_today()), ('Plan', 'done', '2026-12-09')$$,
  'otwarte zadania zrobione dziś, zadania ze znikających bloków zostają'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.koniec')::uuid), current_setting('test.przed')::jsonb,
  'cofnięcie zakończenia oddaje statusy, dni, bloki, zadania, wyjątki, decyzje, nawyk i pochodzenie');

select set_config('test.undo', pg_temp.zapisz(current_setting('test.koniec')::uuid,
  '{"project":{"deleted_at":"2026-12-16T11:00:00Z"},"blocks":[{"op":"end","now":"2026-12-16T12:00","origins":["series","project","calendar"],"keep_foreign":false,"after":null}]}')::text, true);
select results_eq(
  $$select b.title, b.recurrence ->> 'until' from public.blocks as b join public.project_blocks as pb on pb.block_id = b.id
    where pb.project_id = current_setting('test.koniec')::uuid order by b.title$$,
  $$values ('Koniec'::text, '2026-12-15'::text), ('miniony', null), ('trwający', null), ('z decyzją', null)$$,
  'z calendar i bez keep_foreign znikają też przypięte i te z obcym zadaniem'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.koniec')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie usunięcia projektu oddaje wszystko');

select set_config('test.undo', pg_temp.zapisz(current_setting('test.koniec')::uuid,
  '{"blocks":[{"op":"end","now":"2026-12-16T12:00","origins":["series"],"keep_foreign":false,"after":"2026-12-21"}]}')::text, true);
select results_eq(
  $$select b.recurrence ->> 'until', (select count(*) from public.tasks as t where t.block_id = b.id),
      (select array_agg(e.kind || e.occurrence_date) from public.block_exceptions as e where e.block_id = b.id)
    from public.blocks as b where b.id = current_setting('test.seria')::uuid$$,
  $$values ('2026-12-21'::text, 4::bigint, array['modified2026-12-21'])$$,
  'after zostawia wystąpienia do tego dnia, także przesunięte na później'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.koniec')::uuid), current_setting('test.przed')::jsonb, 'i cofa się dokładnie');
select throws_ok(
  $$select pg_temp.zapisz(current_setting('test.koniec')::uuid, '{"blocks":[{"op":"end","origins":["series"]}]}')$$,
  '22004', 'now_required', 'zakończenie bez chwili „teraz” odrzucone'
);

-- Odznaczenie zadania między zakończeniem a „Cofnij”
select set_config('test.undo', pg_temp.zapisz(current_setting('test.koniec')::uuid, '{"project":{"status":"done"},"close_open":true}')::text, true);
update public.project_tasks set status = 'todo', done_on = null where id = '00000000-0000-0000-0000-00000000a301';
select throws_ok($$select public.undo_project(current_setting('test.undo')::jsonb)$$, 'P0001', 'project_changed', 'cofnięcie po zmianie jednego z zadań odrzucone');

-- Zmiana dni i godziny: wt i czw 18:00 → czw i pt 19:00
select set_config('test.dni', pg_temp.nowy('Dni', '[{"op":"series","start_local":"2026-12-08T18:00","duration_min":60,"days":[2,4],"until":"2027-01-31","timezone":"Europe/Warsaw","skip":["2026-12-24","2026-12-29"],"from":null}]')::text, true);
select set_config('test.seria', (select pb.block_id::text from public.project_blocks as pb where pb.project_id = current_setting('test.dni')::uuid), true);
update public.blocks set note = 'przy biurku', remind = false, category_id = '00000000-0000-0000-0000-00000000a0c1' where id = current_setting('test.seria')::uuid;
insert into public.habits (id, user_id, name) values
  ('00000000-0000-0000-0000-00000000a011', '00000000-0000-0000-0000-00000000000a', 'Od początku'),
  ('00000000-0000-0000-0000-00000000a012', '00000000-0000-0000-0000-00000000000a', 'Od stycznia');
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from, valid_to) values
  ('00000000-0000-0000-0000-00000000a011', '00000000-0000-0000-0000-00000000000a', current_setting('test.seria')::uuid, '2026-12-08', '2027-01-20'),
  ('00000000-0000-0000-0000-00000000a012', '00000000-0000-0000-0000-00000000000a', current_setting('test.seria')::uuid, '2027-01-05', null);
insert into public.project_tasks (id, project_id, title) values ('00000000-0000-0000-0000-00000000a401', current_setting('test.dni')::uuid, 'Wtorkowe');
insert into public.tasks (id, user_id, title, block_id, occurrence_date, due_date, project_task_id) values
  ('00000000-0000-0000-0000-00000000a411', '00000000-0000-0000-0000-00000000000a', 'czwartkowe', current_setting('test.seria')::uuid, '2026-12-17', '2026-12-18', null),
  ('00000000-0000-0000-0000-00000000a412', '00000000-0000-0000-0000-00000000000a', 'Wtorkowe', current_setting('test.seria')::uuid, '2026-12-22', '2026-12-22', '00000000-0000-0000-0000-00000000a401'),
  ('00000000-0000-0000-0000-00000000a413', '00000000-0000-0000-0000-00000000000a', 'minione', current_setting('test.seria')::uuid, '2026-12-10', '2026-12-10', null);
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  (current_setting('test.seria')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-17', 'modified', '2026-12-18 10:00');
select set_config('test.przed', pg_temp.stan(current_setting('test.dni')::uuid)::text, true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.dni')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  '{"op":"end","now":"2026-12-16T12:00","origins":["series"],"keep_foreign":false,"after":null}'::jsonb,
  jsonb_build_object('op', 'series', 'start_local', '2026-12-17T19:00', 'duration_min', 90, 'days', '[4,5]'::jsonb, 'until', '2027-01-31',
    'timezone', 'Europe/Warsaw', 'skip', '["2026-12-31"]'::jsonb, 'from', current_setting('test.seria')))))::text, true);
select results_eq(
  $$select b.start_local, b.recurrence, pb.origin, (select array_agg(t.id order by t.id) from public.tasks as t where t.block_id = b.id),
      (select array_agg(e.kind || e.occurrence_date order by e.occurrence_date) from public.block_exceptions as e where e.block_id = b.id)
    from public.blocks as b join public.project_blocks as pb on pb.block_id = b.id where pb.project_id = current_setting('test.dni')::uuid order by b.start_local$$,
  $$values ('2026-12-08 18:00'::timestamp, '{"freq":"custom","byWeekday":[2,4],"until":"2026-12-15"}'::jsonb, 'series'::text,
      array['00000000-0000-0000-0000-00000000a413']::uuid[], null::text[]),
    ('2026-12-17 19:00', '{"freq":"custom","byWeekday":[4,5],"until":"2027-01-31"}', 'series',
      array['00000000-0000-0000-0000-00000000a411']::uuid[], array['cancelled2026-12-24', 'cancelled2026-12-31'])$$,
  'czwartkowe zadanie ma to samo id w nowej serii, odwołania czwartków przechodzą, skip nie ma wystąpienia'
);
select results_eq(
  $$select (select t.due_date from public.tasks as t where t.id = '00000000-0000-0000-0000-00000000a411'), (select count(*) from public.tasks as t where t.title = 'Wtorkowe'),
      (select pt.status from public.project_tasks as pt where pt.title = 'Wtorkowe')$$,
  $$values ('2026-12-17'::date, 0::bigint, 'todo'::text)$$,
  'termin wraca na dzień wystąpienia, a zadanie projektu z wtorku traci tylko blok'
);
select results_eq(
  $$select b.note, b.remind, b.category_id from public.blocks as b join public.project_blocks as pb on pb.block_id = b.id where pb.project_id = current_setting('test.dni')::uuid order by b.start_local$$,
  $$values ('przy biurku'::text, false, '00000000-0000-0000-0000-00000000a0c1'::uuid), ('przy biurku', false, '00000000-0000-0000-0000-00000000a0c1')$$,
  'nowa seria ma notatkę, przypomnienie i kategorię starej'
);
select results_eq(
  $$select h.name, hb.block_id::text = current_setting('test.seria'), hb.valid_from, hb.valid_to from public.habit_blocks as hb join public.habits as h on h.id = hb.habit_id
    where h.name like 'Od %' order by h.name, hb.valid_from$$,
  $$values ('Od początku'::text, true, '2026-12-08'::date, '2026-12-16'::date), ('Od początku', false, '2026-12-17', '2027-01-20'), ('Od stycznia', false, '2027-01-05', null)$$,
  'nawyk kończy się przy starej serii dzień przed nową, dalej jest przy nowej'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.dni')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie zmiany dni oddaje jedną serię z zadaniami i wyjątkami');
-- Nawyk przepięty w międzyczasie do innego bloku zostaje przy nim
select set_config('test.undo', pg_temp.zapisz(current_setting('test.dni')::uuid, jsonb_build_object('blocks', jsonb_build_array(
  '{"op":"end","now":"2026-12-16T12:00","origins":["series"],"keep_foreign":false,"after":null}'::jsonb,
  jsonb_build_object('op', 'series', 'start_local', '2026-12-17T19:00', 'duration_min', 90, 'days', '[4,5]'::jsonb, 'until', '2027-01-31',
    'timezone', 'Europe/Warsaw', 'skip', '[]'::jsonb, 'from', current_setting('test.seria')))))::text, true);
delete from public.habit_blocks where habit_id in ('00000000-0000-0000-0000-00000000a011', '00000000-0000-0000-0000-00000000a012') and block_id::text <> current_setting('test.seria');
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence) values
  ('00000000-0000-0000-0000-00000000a060', '00000000-0000-0000-0000-00000000000a', 'Inny', '2026-12-01 07:00', 30, 'Europe/Warsaw', '{"freq":"daily"}');
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from) values
  ('00000000-0000-0000-0000-00000000a011', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a060', '2026-12-17');
select public.undo_project(current_setting('test.undo')::jsonb);
select results_eq(
  $$select hb.block_id::text = current_setting('test.seria'), hb.valid_from, hb.valid_to from public.habit_blocks as hb
    where hb.habit_id = '00000000-0000-0000-0000-00000000a011' order by hb.valid_from$$,
  $$values (true, '2026-12-08'::date, '2026-12-16'::date), (false, '2026-12-17', null)$$,
  'cofnięcie nie nakłada nawyku na nowsze powiązanie'
);
delete from public.blocks where id = '00000000-0000-0000-0000-00000000a060';
update public.habit_blocks set valid_to = '2027-01-20' where habit_id = '00000000-0000-0000-0000-00000000a011';
select is(pg_temp.stan(current_setting('test.dni')::uuid), current_setting('test.przed')::jsonb, 'a resztę oddaje dokładnie');
select pg_temp.zapisz(current_setting('test.dni')::uuid,
  '{"blocks":[{"op":"series","start_local":"2026-12-17T19:00","duration_min":90,"days":[4],"until":"2026-12-16","timezone":"Europe/Warsaw","skip":[],"from":null}]}');
select is(pg_temp.stan(current_setting('test.dni')::uuid), current_setting('test.przed')::jsonb, 'seria z terminem przed pierwszym wystąpieniem nie powstaje');

-- Sam termin: codziennie od 7.01.2036
select set_config('test.termin', pg_temp.nowy('Termin', '[{"op":"series","start_local":"2036-01-07T18:00","duration_min":60,"days":[1,2,3,4,5,6,7],"until":"2036-01-31","timezone":"Europe/Warsaw","skip":[],"from":null}]')::text, true);
select set_config('test.seria', (select pb.block_id::text from public.project_blocks as pb where pb.project_id = current_setting('test.termin')::uuid), true);
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date) values
  ('00000000-0000-0000-0000-00000000000a', 'wcześniej', current_setting('test.seria')::uuid, '2036-01-15', '2036-01-15'),
  ('00000000-0000-0000-0000-00000000000a', 'później', current_setting('test.seria')::uuid, '2036-01-20', '2036-01-20');
select set_config('test.przed', pg_temp.stan(current_setting('test.termin')::uuid)::text, true);
select set_config('test.undo', pg_temp.termin('2036-02-10')::text, true);
select results_eq(
  $$select b.recurrence ->> 'until', (select count(*) from public.tasks as t where t.block_id = b.id) from public.blocks as b where b.id = current_setting('test.seria')::uuid$$,
  $$values ('2036-02-10'::text, 2::bigint)$$, 'późniejszy termin wydłuża tę samą serię'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.termin')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie wydłużenia');
select set_config('test.undo', pg_temp.termin('2036-01-15')::text, true);
select results_eq(
  $$select b.recurrence ->> 'until', (select array_agg(t.title) from public.tasks as t where t.block_id = b.id) from public.blocks as b where b.id = current_setting('test.seria')::uuid$$,
  $$values ('2036-01-15'::text, array['wcześniej'])$$, 'wcześniejszy ją skraca, ostatni dzień zostaje'
);
select public.undo_project(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.termin')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie skrócenia oddaje zadanie');
select set_config('test.undo', pg_temp.termin(null)::text, true);
select is((select b.recurrence from public.blocks as b where b.id = current_setting('test.seria')::uuid), '{"freq":"custom","byWeekday":[1,2,3,4,5,6,7]}'::jsonb, 'bez terminu seria nie ma końca');
select public.undo_project(current_setting('test.undo')::jsonb);
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at) values
  (current_setting('test.seria')::uuid, '00000000-0000-0000-0000-00000000000a', '2036-01-18', 'done', now());
select pg_temp.termin('2036-01-15');
select results_eq(
  $$select b.recurrence ->> 'until', (select array_agg(e.occurrence_date order by e.occurrence_date) from public.block_exceptions as e where e.block_id = b.id)
    from public.blocks as b where b.id = current_setting('test.seria')::uuid$$,
  $$values ('2036-01-18'::text, array['2036-01-16', '2036-01-17']::date[])$$, 'rozliczone wystąpienie po nowym terminie zostaje samo'
);
select throws_ok(
  $$select pg_temp.zapisz(current_setting('test.dni')::uuid, jsonb_build_object('blocks', jsonb_build_array(
      jsonb_build_object('op', 'until', 'block', current_setting('test.seria'), 'until', '2036-03-01'))))$$,
  'P0002', 'block_not_found', 'blok innego projektu odrzucony'
);

-- Podział serii w Kalendarzu
select set_config('test.podzial', pg_temp.nowy('Podział', '[{"op":"series","start_local":"2026-12-08T18:00","duration_min":60,"days":[1,2,3,4,5,6,7],"until":null,"timezone":"Europe/Warsaw","skip":[],"from":null}]')::text, true);
select set_config('test.seria', (select pb.block_id::text from public.project_blocks as pb where pb.project_id = current_setting('test.podzial')::uuid), true);
select set_config('test.seria2', public.split_block_series(current_setting('test.seria')::uuid, '2026-12-20', '{"title":"Druga"}', false)::text, true);
select results_eq(
  $$select b.title, pb.origin from public.blocks as b join public.project_blocks as pb on pb.block_id = b.id where pb.project_id = current_setting('test.podzial')::uuid order by b.start_local$$,
  $$values ('Podział'::text, 'series'::text), ('Druga', 'series')$$, 'po podziale oba bloki mają projekt i pochodzenie'
);
select set_config('test.seria3', public.split_block_series(current_setting('test.seria2')::uuid, '2026-12-27',
  jsonb_build_object('project', jsonb_build_object('id', current_setting('test.apka'), 'origin', 'calendar')), false)::text, true);
select results_eq(
  $$select pb.block_id::text, p.title, pb.origin from public.project_blocks as pb join public.projects as p on p.id = pb.project_id
    join public.blocks as b on b.id = pb.block_id where b.id::text in (current_setting('test.seria2'), current_setting('test.seria3')) order by b.start_local$$,
  $$values (current_setting('test.seria2'), 'Podział'::text, 'series'::text), (current_setting('test.seria3'), 'Apka', 'calendar')$$,
  'projekt w zmianie dotyczy tylko nowej serii'
);
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date, project_task_id) values
  ('00000000-0000-0000-0000-00000000000a', 'x', current_setting('test.seria3')::uuid, '2027-01-05', '2027-01-05', '00000000-0000-0000-0000-00000000a101');
select set_config('test.seria4', public.split_block_series(current_setting('test.seria3')::uuid, '2027-01-03', '{"project":null}', false)::text, true);
select results_eq(
  $$select (select count(*) from public.project_blocks as pb where pb.block_id::text = current_setting('test.seria4')),
      (select count(*) from public.project_blocks as pb where pb.block_id::text = current_setting('test.seria3')),
      (select t.block_id::text from public.tasks as t where t.occurrence_date = '2027-01-05')$$,
  $$values (0::bigint, 1::bigint, current_setting('test.seria4'))$$,
  '„Bez projektu” odpina nową serię, mimo zadania projektu na liście'
);

-- Nowy projekt z zadaniem dopisanym później
select set_config('test.undo1', public.save_project(null, null, current_setting('test.nowy')::jsonb
  || jsonb_build_object('project', jsonb_build_object('title', 'Świeży', 'status', 'plan', 'area_id', (select a.id from public.project_areas as a where a.name = 'Studia'))))::text, true);
select set_config('test.undo2', public.save_project((current_setting('test.undo1')::jsonb ->> 'id')::uuid, null, '{"tasks":[{"id":null,"title":"Dopisane"}]}')::text, true);
select throws_ok($$select public.undo_project(current_setting('test.undo1')::jsonb)$$, 'P0001', 'project_changed', 'cofnięcie nowego projektu nie zabiera dopisanego zadania');
select public.undo_project(current_setting('test.undo2')::jsonb);
select lives_ok($$select public.undo_project(current_setting('test.undo1')::jsonb)$$, 'po cofnięciu zadania projekt też da się cofnąć');
select is((select count(*) from public.projects as p where p.title = 'Świeży'), 0::bigint, 'i znika');

-- Obszary: „Własne” ma żywe projekty i jeden w Koszu
select set_config('test.wlasne', (select a.id::text from public.project_areas as a where a.name = 'Własne'), true);
select set_config('test.klient', (select a.id::text from public.project_areas as a where a.name = 'Klient'), true);
select set_config('test.przed', (select jsonb_agg(to_jsonb(p) order by p.id)::text from public.projects as p), true);
select throws_ok($$delete from public.project_areas where id = current_setting('test.wlasne')::uuid$$, '23503', null, 'obszaru z projektami baza nie usunie');
select throws_ok($$select public.delete_project_area(current_setting('test.wlasne')::uuid, null)$$, 'P0001', 'area_not_empty', 'bez wskazania nowego też nie');
select set_config('test.undo', public.delete_project_area(current_setting('test.wlasne')::uuid, current_setting('test.klient')::uuid)::text, true);
select results_eq(
  $$select a.name, count(*), count(p.deleted_at) from public.projects as p join public.project_areas as a on a.id = p.area_id where a.name in ('Własne', 'Klient') group by a.name$$,
  $$values ('Klient'::text, 6::bigint, 1::bigint)$$, 'usunięcie przenosi projekty, także z Kosza'
);
select public.undo_delete_project_area(current_setting('test.undo')::jsonb);
select is((select jsonb_agg(to_jsonb(p) order by p.id) from public.projects as p), current_setting('test.przed')::jsonb, 'cofnięcie oddaje obszary i wersje projektów');
update public.projects set area_id = current_setting('test.klient')::uuid where title = 'Stary';
select public.delete_project_area(current_setting('test.klient')::uuid, null);
select is((select p.area_id::text from public.projects as p where p.title = 'Stary'), current_setting('test.wlasne'), 'z obszaru bez żywych projektów ten z Kosza idzie do Własne');

-- Trwałe usunięcie projektu
delete from public.projects where id = current_setting('test.dni')::uuid;
select results_eq(
  $$select (select count(*) from public.blocks as b where b.title = 'Dni'), (select count(*) from public.project_blocks as pb join public.blocks as b on b.id = pb.block_id where b.title = 'Dni'),
      (select array_agg(t.project_task_id) from public.tasks as t where t.title = 'Wtorkowe')$$,
  $$values (1::bigint, 0::bigint, array[null]::uuid[])$$, 'blok zostaje bez powiązania, a zadanie na jego liście jest zwykłym zadaniem'
);
insert into public.project_areas (name) values ('Tylko A');
select set_config('test.b', (select jsonb_build_object('area', (select a.id from public.project_areas as a where a.name = 'Tylko A'),
  'undo', pg_temp.zapisz(current_setting('test.koniec')::uuid, '{"log":["x"]}')))::text, true);

-- B: nie widzi danych A i niczego jego nie podepnie
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select results_eq(
  $$select (select count(*) from public.project_settings), (select count(*) from public.project_areas), (select count(*) from public.projects),
      (select count(*) from public.project_milestones), (select count(*) from public.project_tasks), (select count(*) from public.project_blocks), (select count(*) from public.project_log)$$,
  $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'B nie widzi danych A'
);
select is(public.ensure_projects(null, null), true, 'B zakłada moduł bez starych projektów');
select set_config('test.b_projekt', pg_temp.nowy('Projekt B', '[{"op":"add","task_id":null,"start_local":"2026-12-17T10:00","duration_min":60,"timezone":"Europe/Warsaw"}]')::text, true);
select results_eq(
  $$select c.id, c.hidden, b.category_id = c.id from public.categories as c cross join public.blocks as b$$,
  $$values ('00000000-0000-0000-0000-00000000b0c1'::uuid, false, true)$$,
  'istniejąca ukryta kategoria „projekty” jest użyta i odkryta'
);
select throws_ok(
  $$insert into public.projects (title, status, area_id) values ('X', 'plan', (current_setting('test.b')::jsonb ->> 'area')::uuid)$$,
  '23503', null, 'cudzy obszar odrzucony'
);
select throws_ok($$insert into public.project_tasks (project_id, title) values (current_setting('test.koniec')::uuid, 'X')$$, '23503', null, 'zadanie w cudzym projekcie odrzucone');
select throws_ok($$insert into public.project_milestones (project_id, name) values (current_setting('test.koniec')::uuid, 'X')$$, '23503', null, 'kamień w cudzym projekcie odrzucony');
select throws_ok($$insert into public.project_log (project_id, day, text) values (current_setting('test.koniec')::uuid, '2026-12-16', 'X')$$, '23503', null, 'wpis w cudzym projekcie odrzucony');
select throws_ok(
  $$select public.set_block_project('00000000-0000-0000-0000-00000000a052', current_setting('test.b_projekt')::uuid, 'calendar')$$,
  '42501', null, 'cudzy blok odrzucony'
);
select throws_ok(
  $$select public.set_block_project((select b.id from public.blocks as b), current_setting('test.koniec')::uuid, 'calendar')$$,
  '23503', null, 'własny blok w cudzym projekcie odrzucony'
);
select throws_ok($$update public.project_settings set category_id = '00000000-0000-0000-0000-00000000a0c1'$$, '42501', null, 'cudza kategoria odrzucona');
insert into public.tasks (user_id, title, block_id, occurrence_date, project_task_id)
select '00000000-0000-0000-0000-00000000000b', 'moje', b.id, '2026-12-17', '00000000-0000-0000-0000-00000000a301' from public.blocks as b;
select results_eq($$select t.title, t.project_task_id from public.tasks as t$$, $$values ('moje'::text, null::uuid)$$, 'cudze zadanie projektu nie trafia do wiersza');
select throws_ok($$update public.tasks set project_task_id = '00000000-0000-0000-0000-00000000a301'$$, '42501', null, 'ani przy zmianie');
select throws_ok($$select public.save_project(current_setting('test.koniec')::uuid, now(), '{"project":{"title":"X"}}')$$, 'P0002', 'project_not_found', 'cudzego projektu nie da się zmienić');
select throws_ok($$select public.undo_project(current_setting('test.b')::jsonb -> 'undo')$$, 'P0002', 'project_not_found', 'ani cofnąć');
select throws_ok($$select public.delete_project_area((current_setting('test.b')::jsonb ->> 'area')::uuid, null)$$, 'P0002', 'area_not_found', 'ani usunąć jego obszaru');
select results_eq(
  $$select public.end_future_blocks(array['00000000-0000-0000-0000-00000000a051']::uuid[], '2026-12-01 00:00'), public.block_snapshot('00000000-0000-0000-0000-00000000a051')$$,
  $$values ('[]'::jsonb, null::jsonb)$$, 'ani zakończyć lub odczytać jego bloku'
);

-- C (Free): strona Projektów nie zajmuje miejsca w limicie 3 baz
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
insert into public.pages (id, title, icon, position, template_key) values
  ('00000000-0000-0000-0000-00000000c001', 'Projekty', '', 0, 'projects'), ('00000000-0000-0000-0000-00000000c002', 'Książki', '', 1, 'books');
insert into public.pages (title, icon, position, template_key) select 's' || n, '', n, 'subscriptions' from generate_series(1, 4) as n;
insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.template_key in ('books', 'projects');
select lives_ok(
  $$insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title in ('s1', 's2', 's3')$$,
  'obok Projektów i Książek mieszczą się 3 bazy'
);
select throws_ok($$insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title = 's4'$$,
  'P0001', 'limit_free:pages', 'czwarta zwykła baza odrzucona');
update public.pages set deleted_at = now() where id = '00000000-0000-0000-0000-00000000c001';
select lives_ok($$update public.pages set deleted_at = null where id = '00000000-0000-0000-0000-00000000c001'$$, 'Projekty wracają z Kosza przy pełnym limicie');

-- Czyszczenie po 30 dniach (jako właściciel, jak pg_cron)
reset role;
select set_config('request.jwt.claims', '', true);
update public.projects set deleted_at = now() - interval '31 days' where id = current_setting('test.koniec')::uuid;
update public.projects set deleted_at = now() - interval '29 days' where title = 'Drony';
update public.project_tasks set deleted_at = now() - interval '31 days' where id = '00000000-0000-0000-0000-00000000a101';
update public.project_tasks set deleted_at = now() - interval '29 days' where id = '00000000-0000-0000-0000-00000000a102';
select lives_ok($$select public.purge_trash()$$, 'czyszczenie przechodzi mimo powiązań');
select results_eq(
  $$select (select count(*) from public.projects as p where p.id = current_setting('test.koniec')::uuid), (select count(*) from public.projects as p where p.title = 'Drony'),
      (select array_agg(t.title order by t.title) from public.project_tasks as t), (select count(*) from public.blocks as b where b.title = 'miniony')$$,
  $$values (0::bigint, 1::bigint, array['Gotowe', 'Testy'], 1::bigint)$$,
  'znikają projekty i zadania starsze niż 30 dni, a bloki zostają'
);

select * from finish();
rollback;
