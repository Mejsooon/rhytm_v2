begin;
select plan(81);

-- Nauka: założenie modułu, zapis kursu z dziennikiem i blokami, cofanie, limit stron i czyszczenie Kosza.
-- „Teraz” dla bloków podajemy wprost; 2026-12-16 to środa.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.pl');
-- Limity Free sprawdza tylko konto C
update public.profiles set plan = 'pro' where user_id <> '00000000-0000-0000-0000-00000000000c';

-- Stara tabela Książek A
insert into public.pages (id, user_id, title, icon, template_key, position) values
  ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000000a', 'Książki', '', 'books', 0);
insert into public.page_blocks (id, user_id, page_id, type, position, content) values
  ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a001', 'table', 0, '{}');
insert into public.page_rows (id, user_id, block_id, values, position) values
  ('00000000-0000-0000-0000-00000000a004', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a003', '{"f1":"Diuna"}', 0);

insert into public.categories (id, user_id, name, color, position, hidden) values
  ('00000000-0000-0000-0000-00000000a0c1', '00000000-0000-0000-0000-00000000000a', 'Praca', '#3b82f6', 4, false),
  ('00000000-0000-0000-0000-00000000b0c1', '00000000-0000-0000-0000-00000000000b', ' kursy', '#3b82f6', 0, true);
insert into public.habits (id, user_id, name) values
  ('00000000-0000-0000-0000-00000000a010', '00000000-0000-0000-0000-00000000000a', 'Notatki');

-- Zapis kursu na jego bieżącej wersji
create function pg_temp.zapisz(p_id uuid, p_course jsonb, p_log jsonb, p_blocks jsonb)
returns jsonb language sql as $$
  select public.save_learn_course(p_id, (select c.updated_at from public.learn_courses as c where c.id = p_id), p_course, p_log, p_blocks);
$$;
-- Wszystko, co „Cofnij” ma oddać: kurs z dziennikiem i każdy jego blok z zawartością
create function pg_temp.stan(p_id uuid)
returns jsonb language sql as $$
  select jsonb_build_object(
    'kurs', (select to_jsonb(c) from public.learn_courses as c where c.id = p_id),
    'dziennik', (select jsonb_agg(to_jsonb(l) order by l.id) from public.learn_lesson_log as l where l.course_id = p_id),
    'bloki', (select jsonb_agg(jsonb_build_object(
        'blok', to_jsonb(b),
        'zadania', (select jsonb_agg(to_jsonb(t) order by t.id) from public.tasks as t where t.block_id = b.id),
        'wyjatki', (select jsonb_agg(to_jsonb(e) order by e.occurrence_date) from public.block_exceptions as e where e.block_id = b.id),
        'decyzje', (select jsonb_agg(to_jsonb(s) order by s.occurrence_date) from public.block_statuses as s where s.block_id = b.id),
        'nawyki', (select jsonb_agg(to_jsonb(hb) order by hb.habit_id) from public.habit_blocks as hb where hb.block_id = b.id)
      ) order by b.id)
      from public.blocks as b join public.learn_course_blocks as cb on cb.block_id = b.id where cb.course_id = p_id)
  );
$$;

-- Uprawnienia
select is(
  (select count(*) from unnest(array['learn_settings', 'learn_genres', 'learn_books', 'learn_courses', 'learn_lesson_log', 'learn_course_blocks', 'learn_terms']) as n(tabela)
   cross join unnest(array['select', 'insert', 'update', 'delete']) as u(prawo)
   where has_table_privilege('anon', 'public.' || n.tabela, u.prawo)),
  0::bigint, 'anon nie czyta ani nie zapisuje tabel learn_*'
);
select is(
  (select count(*) from unnest(array['learn_settings', 'learn_genres', 'learn_books', 'learn_courses', 'learn_lesson_log', 'learn_course_blocks', 'learn_terms']) as n(tabela)
   cross join unnest(array['select', 'insert', 'update', 'delete']) as u(prawo)
   where has_table_privilege('authenticated', 'public.' || n.tabela, u.prawo)
     and has_table_privilege('service_role', 'public.' || n.tabela, u.prawo)),
  28::bigint, 'authenticated i service_role zarządzają tabelami learn_*'
);
select results_eq(
  $$select count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')),
           count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))
    from pg_catalog.pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'ensure_learn', 'save_learn_course', 'undo_learn_course', 'end_learn_blocks', 'start_learn_blocks')$$,
  $$values (5::bigint, 0::bigint)$$,
  '5 funkcji wykonuje authenticated, a anon żadnej'
);
select results_eq(
  $$select p.learn_goal_hours::int, h.counts_reading from public.profiles as p join public.habits as h on h.user_id = p.user_id
    where p.user_id = '00000000-0000-0000-0000-00000000000a'$$,
  $$values (5, false)$$,
  'cel to 5 godzin, a nawyk domyślnie nie liczy się jako czytanie'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select throws_ok(
  $$select public.start_learn_blocks(gen_random_uuid(), '{}')$$,
  'P0002', 'learn_not_ready', 'bez założonego modułu bloków nie ma'
);

-- Założenie modułu
select set_config('test.ksiazki', '[
  {"title":"Diuna","author":"Frank Herbert","status":"read","pages":712,"page":712,"rating":5,"finished_on":"2026-06-15","source_row_id":"00000000-0000-0000-0000-00000000a004","created_at":"2026-01-02T10:00:00Z"},
  {"title":"Deep Work","status":"now","progress_pct":40,"source_row_id":"00000000-0000-0000-0000-00000000a005"},
  {"title":"Stara","status":"want","source_row_id":"00000000-0000-0000-0000-00000000a006","deleted_at":"2026-12-01T10:00:00Z"}
]', true);
select is(public.ensure_learn(40, current_setting('test.ksiazki')::jsonb), true, 'pierwsze wejście zakłada moduł');
select is(public.ensure_learn(7, current_setting('test.ksiazki')::jsonb), false, 'drugie nic nie robi');
select results_eq(
  $$select s.book_goal, s.category_id from public.learn_settings as s$$,
  $$values (40, null::uuid)$$,
  'cel roczny z pierwszego wejścia'
);
select results_eq(
  $$select g.name, g.color from public.learn_genres as g order by g.position$$,
  $$values ('Rozwój'::text, '#6b9a78'::text), ('Bezpieczeństwo', '#2f5239'), ('Finanse', '#e2b53c'), ('Biznes', '#8ea3e0'),
           ('Fantastyka', '#c9b3e6'), ('Programowanie', '#e9a46b'), ('Historia', '#a8a29e'), ('Kryminał', '#b4534b'),
           ('Biografia', '#4b86a6'), ('Powieść', '#d58bb0')$$,
  '10 gatunków z makiety'
);
select results_eq(
  $$select b.title, b.author, b.status, b.pages, b.page, b.progress_pct, b.rating::int, b.finished_on, b.note, b.created_at, b.deleted_at
    from public.learn_books as b order by b.source_row_id$$,
  $$values ('Diuna'::text, 'Frank Herbert'::text, 'read'::text, 712, 712, null::int, 5, '2026-06-15'::date, ''::text, '2026-01-02T10:00:00Z'::timestamptz, null::timestamptz),
           ('Deep Work', '', 'now', null, 0, 40, 0, null, '', now(), null),
           ('Stara', '', 'want', null, 0, null, 0, null, '', now(), '2026-12-01T10:00:00Z')$$,
  'książki raz, z brakami wypełnionymi domyślnie'
);
delete from public.page_rows where id = '00000000-0000-0000-0000-00000000a004';
select is(
  (select count(*) from public.learn_books as b where b.source_row_id = '00000000-0000-0000-0000-00000000a004'),
  1::bigint, 'trwałe usunięcie starego wiersza nie rusza książki'
);
select throws_ok(
  $$insert into public.learn_genres (name, color) values (' rozwój ', '#2f5239')$$,
  '23505', null, 'gatunek o tej samej nazwie odrzucony'
);

-- Nowy kurs z blokami i dwiema lekcjami od razu
select set_config('test.lekcje', to_jsonb(array(select 'L' || n from generate_series(1, 10) as n))::text, true);
select set_config('test.linux', jsonb_build_object(
  'title', 'Linux', 'platform', 'TryHackMe', 'lessons', current_setting('test.lekcje')::jsonb, 'done', 2, 'status', 'active')::text, true);
select set_config('test.undo', public.save_learn_course(null, null, current_setting('test.linux')::jsonb,
  '{"op":"add","from":1,"to":2,"date":"2026-12-16","minutes":30}',
  '{"op":"start","start_local":"2026-12-17T08:30","duration_min":45,"days":[1,4],"timezone":"Europe/Warsaw","title":"Linux"}')::text, true);
select results_eq(
  $$select b.title, b.start_local, b.duration_min, b.timezone, b.recurrence, b.remind, c.name, c.color, c.position, c.hidden,
      s.category_id = c.id, b.id = (current_setting('test.undo')::jsonb ->> 'block_created')::uuid
    from public.learn_course_blocks as cb
    join public.blocks as b on b.id = cb.block_id
    join public.categories as c on c.id = b.category_id
    join public.learn_settings as s on s.user_id = b.user_id
    where cb.course_id = (current_setting('test.undo')::jsonb ->> 'id')::uuid$$,
  $$values ('Linux'::text, '2026-12-17 08:30'::timestamp, 45, 'Europe/Warsaw'::text, '{"freq":"custom","byWeekday":[1,4]}'::jsonb, true,
    'Kursy'::text, '#0e7490'::text, 5, false, true, true)$$,
  'nowy kurs ma jeden blok w nowej kategorii Kursy na końcu listy'
);
select results_eq(
  $$select c.done, c.lesson_min, (select count(*) from public.learn_lesson_log as l where l.course_id = c.id) from public.learn_courses as c$$,
  $$values (2, 30, 2::bigint)$$,
  'i dwa wpisy dziennika'
);
select lives_ok($$select public.undo_learn_course(current_setting('test.undo')::jsonb)$$, 'cofnięcie nowego kursu');
select results_eq(
  $$select (select count(*) from public.learn_courses), (select count(*) from public.learn_lesson_log),
      (select count(*) from public.learn_course_blocks), (select count(*) from public.blocks)$$,
  $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'kurs, dziennik i blok znikają na stałe'
);
select throws_ok(
  $$select public.save_learn_course(null, null, current_setting('test.linux')::jsonb || '{"done":10}', null, null)$$,
  '23514', null, 'wszystkie lekcje bez statusu Ukończone odrzucone'
);

-- Lekcje: dopisanie, cofnięcie, stara wersja
select set_config('test.kurs', public.save_learn_course(null, null, current_setting('test.linux')::jsonb || '{"done":0}', null, null) ->> 'id', true);
select set_config('test.przed', pg_temp.stan(current_setting('test.kurs')::uuid)::text, true);
select set_config('test.wersja', (select c.updated_at::text from public.learn_courses as c), true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":3}',
  '{"op":"add","from":1,"to":3,"date":"2026-12-16","minutes":30}', null)::text, true);
select results_eq(
  $$select l.lesson_no, l.date, l.minutes, (current_setting('test.undo')::jsonb -> 'log_ids') ? l.id::text
    from public.learn_lesson_log as l order by l.lesson_no$$,
  $$values (1, '2026-12-16'::date, 30, true), (2, '2026-12-16', 30, true), (3, '2026-12-16', 30, true)$$,
  'trzy lekcje to trzy wpisy z id w log_ids'
);
select results_eq(
  $$select c.title, c.done, c.status, cardinality(c.lessons), c.updated_at > current_setting('test.wersja')::timestamptz from public.learn_courses as c$$,
  $$values ('Linux'::text, 3, 'active'::text, 10, true)$$,
  'zmieniają się tylko podane kolumny'
);
select throws_ok(
  $$select public.save_learn_course(current_setting('test.kurs')::uuid, current_setting('test.wersja')::timestamptz, '{"done":1}',
      '{"op":"add","from":1,"to":1,"date":"2026-12-16","minutes":30}', null)$$,
  'P0001', 'course_changed', 'zapis ze starej wersji kursu odrzucony'
);
select throws_ok(
  $$select public.save_learn_course(current_setting('test.kurs')::uuid, null, '{"done":1}', null, null)$$,
  'P0001', 'course_changed', 'i zapis bez wersji'
);
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.kurs')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie lekcji oddaje dokładny stan');
select is((select count(*) from public.learn_lesson_log), 0::bigint, 'bez wpisów w dzienniku');

-- Dwa zapisy: starszego nie da się cofnąć przed nowszym, po kolei tak
select set_config('test.undo1', pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":1}',
  '{"op":"add","from":1,"to":1,"date":"2026-12-16","minutes":30}', null)::text, true);
select set_config('test.undo2', pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":2}',
  '{"op":"add","from":2,"to":2,"date":"2026-12-16","minutes":30}', null)::text, true);
select set_config('test.po', pg_temp.stan(current_setting('test.kurs')::uuid)::text, true);
select throws_ok(
  $$select public.undo_learn_course(current_setting('test.undo1')::jsonb)$$,
  'P0001', 'course_changed', 'cofnięcie starszego zapisu po nowszym odrzucone'
);
select is(pg_temp.stan(current_setting('test.kurs')::uuid), current_setting('test.po')::jsonb, 'i niczego nie zmienia');
select public.undo_learn_course(current_setting('test.undo2')::jsonb);
select public.undo_learn_course(current_setting('test.undo1')::jsonb);
select is(pg_temp.stan(current_setting('test.kurs')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie drugiego, potem pierwszego oddaje początek');

-- Kurs ukończony lekcjami → „W trakcie” → ostatnia lekcja jeszcze raz
select pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":10,"status":"fin","finished_on":"2026-12-10"}',
  '{"op":"add","from":1,"to":10,"date":"2026-12-10","minutes":30}', null);
select pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":9,"status":"active","finished_on":null}', null, null);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":10,"status":"fin","finished_on":"2026-12-16"}',
  '{"op":"add","from":10,"to":10,"date":"2026-12-16","minutes":30}', null)::text, true);
select results_eq(
  $$select l.date, current_setting('test.undo')::jsonb -> 'log_ids' from public.learn_lesson_log as l where l.lesson_no = 10$$,
  $$values ('2026-12-10'::date, '[]'::jsonb)$$,
  'lekcja, która ma już wpis, nie liczy się drugi raz'
);
select pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":8,"status":"active","finished_on":null}', '{"op":"cut","above":8}', null);
select is((select max(l.lesson_no) from public.learn_lesson_log as l), 8, 'cofnięcie postępu zabiera wpisy powyżej');
select pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":10,"status":"fin","finished_on":"2026-12-16"}',
  '{"op":"add","from":9,"to":10,"date":"2026-12-16","minutes":45}', null);
select results_eq(
  $$select count(*), sum(l.minutes) from public.learn_lesson_log as l$$,
  $$values (10::bigint, 330::bigint)$$,
  'po zabraniu wpisu ta sama lekcja liczy się od nowa'
);

-- Usunięcie lekcji 3 z 10, potem dopisana i ukończona nowa dziesiąta
select set_config('test.przed', pg_temp.stan(current_setting('test.kurs')::uuid)::text, true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.kurs')::uuid,
  jsonb_build_object('lessons', current_setting('test.lekcje')::jsonb - 2, 'done', 9),
  '{"op":"map","map":{"3":null,"4":3,"5":4,"6":5,"7":6,"8":7,"9":8,"10":9}}', null)::text, true);
select results_eq(
  $$select l.lesson_no, l.minutes from public.learn_lesson_log as l order by l.lesson_no nulls last$$,
  $$values (1, 30), (2, 30), (3, 30), (4, 30), (5, 30), (6, 30), (7, 30), (8, 45), (9, 45), (null, 30)$$,
  'wpisy przenumerowane, a czas usuniętej lekcji zostaje'
);
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.kurs')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie usunięcia lekcji oddaje numery');
select pg_temp.zapisz(current_setting('test.kurs')::uuid,
  jsonb_build_object('lessons', current_setting('test.lekcje')::jsonb - 2, 'done', 9),
  '{"op":"map","map":{"3":null,"4":3,"5":4,"6":5,"7":6,"8":7,"9":8,"10":9}}', null);
select pg_temp.zapisz(current_setting('test.kurs')::uuid,
  jsonb_build_object('lessons', current_setting('test.lekcje')::jsonb, 'done', 9, 'status', 'active', 'finished_on', null), null, null);
select lives_ok(
  $$select pg_temp.zapisz(current_setting('test.kurs')::uuid, '{"done":10,"status":"fin","finished_on":"2026-12-16"}',
      '{"op":"add","from":10,"to":10,"date":"2026-12-16","minutes":30}', null)$$,
  'lekcja 10 po przenumerowaniu nie wpada na unikat'
);
select is((select count(*) from public.learn_lesson_log), 11::bigint, 'i ma swój wpis');

-- Bloki: codziennie o 18:00 od środy 9.12
select set_config('test.zapis', public.save_learn_course(null, null,
  jsonb_build_object('title', 'SQL', 'platform', 'Udemy', 'lessons', current_setting('test.lekcje')::jsonb, 'status', 'active'), null,
  '{"op":"start","start_local":"2026-12-09T18:00","duration_min":60,"days":[1,2,3,4,5,6,7],"timezone":"Europe/Warsaw","title":"SQL"}')::text, true);
select set_config('test.sql', current_setting('test.zapis')::jsonb ->> 'id', true);
select set_config('test.blok', current_setting('test.zapis')::jsonb ->> 'block_created', true);
select is((select count(*) from public.categories as c where c.name = 'Kursy'), 1::bigint, 'kolejny kurs używa tej samej kategorii');

insert into public.tasks (user_id, title, block_id, occurrence_date, due_date)
select '00000000-0000-0000-0000-00000000000a', 'z' || d.dt, current_setting('test.blok')::uuid, d.dt, d.dt
from unnest(array['2026-12-10', '2026-12-14', '2026-12-17', '2026-12-19']::date[]) as d (dt);
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-20', 'modified', '2026-12-21 10:00'),
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-22', 'cancelled', null);
-- wpis bez decyzji: sam licznik przeniesień
insert into public.block_statuses (block_id, user_id, occurrence_date, moves, moved_at) values
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-20', 1, '2026-12-08T10:00:00.123456Z');
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from) values
  ('00000000-0000-0000-0000-00000000a010', '00000000-0000-0000-0000-00000000000a', current_setting('test.blok')::uuid, '2026-12-09');
select set_config('test.przed', pg_temp.stan(current_setting('test.sql')::uuid)::text, true);

-- Seria, która się jeszcze nie zaczęła
select set_config('test.undo', pg_temp.zapisz(current_setting('test.sql')::uuid, '{"status":"plan"}', null, '{"op":"end","now":"2026-12-09T17:59"}')::text, true);
select results_eq(
  $$select (select count(*) from public.blocks), (select count(*) from public.tasks), (select count(*) from public.habit_blocks),
      jsonb_array_length(current_setting('test.undo')::jsonb -> 'blocks_before')$$,
  $$values (0::bigint, 0::bigint, 0::bigint, 1)$$,
  'seria, która się nie zaczęła, znika w całości'
);
select lives_ok($$select public.undo_learn_course(current_setting('test.undo')::jsonb)$$, 'cofnięcie usunięcia serii');
select is(pg_temp.stan(current_setting('test.sql')::uuid), current_setting('test.przed')::jsonb,
  'seria wraca z tym samym id, zadaniami, wyjątkami, decyzją i nawykiem');

-- Nawyk usunięty albo przepięty w międzyczasie nie blokuje cofnięcia
select set_config('test.undo', pg_temp.zapisz(current_setting('test.sql')::uuid, '{}', null, '{"op":"end","now":"2026-12-09T17:59"}')::text, true);
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence) values
  ('00000000-0000-0000-0000-00000000a020', '00000000-0000-0000-0000-00000000000a', 'Inny', '2026-12-01 07:00', 30, 'Europe/Warsaw', '{"freq":"daily"}');
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from) values
  ('00000000-0000-0000-0000-00000000a010', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a020', '2026-12-08');
select lives_ok($$select public.undo_learn_course(current_setting('test.undo')::jsonb)$$, 'cofnięcie przy nawyku w innym bloku');
select results_eq(
  $$select hb.block_id from public.habit_blocks as hb$$,
  $$values ('00000000-0000-0000-0000-00000000a020'::uuid)$$,
  'nowsze powiązanie nawyku zostaje jedyne'
);
delete from public.blocks where id = '00000000-0000-0000-0000-00000000a020';

-- Seria z przeszłością, dzisiejsza godzina jeszcze przed nami
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at) values
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-10', 'done', now());
select set_config('test.przed', pg_temp.stan(current_setting('test.sql')::uuid)::text, true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.sql')::uuid, '{}', null, '{"op":"end","now":"2026-12-16T12:00"}')::text, true);
select results_eq(
  $$select b.start_local, b.recurrence ->> 'until',
      (select array_agg(t.occurrence_date order by t.occurrence_date) from public.tasks as t where t.block_id = b.id),
      (select count(*) from public.block_exceptions as e where e.block_id = b.id),
      (select count(*) from public.block_statuses as s where s.block_id = b.id)
    from public.blocks as b$$,
  $$values ('2026-12-09 18:00'::timestamp, '2026-12-15'::text, array['2026-12-10', '2026-12-14']::date[], 0::bigint, 2::bigint)$$,
  'zostaje przeszłość, a dzisiejsza przyszła godzina znika'
);
select is(
  public.end_learn_blocks(current_setting('test.sql')::uuid, '2026-12-16 12:00'),
  '[]'::jsonb, 'zakończona seria zostaje nietknięta'
);
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.sql')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie oddaje serię bez końca, zadania i wyjątki');

-- Dzisiejsza godzina już się zaczęła
select set_config('test.undo', pg_temp.zapisz(current_setting('test.sql')::uuid, '{}', null, '{"op":"end","now":"2026-12-16T18:00"}')::text, true);
select is((select b.recurrence ->> 'until' from public.blocks as b), '2026-12-16', 'dzisiejsze zaczęte wystąpienie zostaje');
select public.undo_learn_course(current_setting('test.undo')::jsonb);

-- 19.12 przeniesione na dziś rano i zrobione; 14.12 przeniesione na jutro i bez decyzji
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-19', 'modified', '2026-12-16 09:00'),
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-14', 'modified', '2026-12-17 10:00');
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at) values
  (current_setting('test.blok')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-19', 'partial', now());
select set_config('test.przed', pg_temp.stan(current_setting('test.sql')::uuid)::text, true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.sql')::uuid, '{}', null, '{"op":"end","now":"2026-12-16T12:00"}')::text, true);
select results_eq(
  $$select e.occurrence_date, e.kind, e.new_start_local from public.block_exceptions as e order by e.occurrence_date$$,
  $$values ('2026-12-14'::date, 'cancelled'::text, null::timestamp), ('2026-12-16', 'cancelled', null), ('2026-12-17', 'cancelled', null),
           ('2026-12-18', 'cancelled', null), ('2026-12-19', 'modified', '2026-12-16 09:00')$$,
  'rozliczone wystąpienie zostaje, a dni przed nim i przeniesione na później są odwołane'
);
select results_eq(
  $$select b.recurrence ->> 'until', (select array_agg(t.occurrence_date order by t.occurrence_date) from public.tasks as t where t.block_id = b.id),
      (select count(*) from public.block_statuses as s where s.block_id = b.id and s.status is not null)
    from public.blocks as b$$,
  $$values ('2026-12-19'::text, array['2026-12-10', '2026-12-19']::date[], 2::bigint)$$,
  'seria kończy się po nim, jego zadanie i decyzje zostają'
);
select is(
  public.end_learn_blocks(current_setting('test.sql')::uuid, '2026-12-16 12:00'),
  '[]'::jsonb, 'drugie zakończenie nic nie zmienia'
);
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.sql')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie oddaje przeniesienia i odwołania');

-- Zmiana terminu razem ze zmianą nazwy i cofnięcie
select set_config('test.undo', pg_temp.zapisz(current_setting('test.sql')::uuid, '{"title":"SQL od zera"}', null,
  '{"op":"replace","now":"2026-12-16T18:30","start_local":"2026-12-17T07:00","duration_min":30,"days":[4],"timezone":"Europe/Warsaw","title":"SQL od zera"}')::text, true);
select results_eq(
  $$select b.title, b.start_local, b.recurrence from public.blocks as b join public.learn_course_blocks as cb on cb.block_id = b.id
    where cb.course_id = current_setting('test.sql')::uuid order by b.start_local$$,
  $$values ('SQL od zera'::text, '2026-12-09 18:00'::timestamp, '{"freq":"custom","until":"2026-12-19","byWeekday":[1,2,3,4,5,6,7]}'::jsonb),
           ('SQL od zera', '2026-12-17 07:00', '{"freq":"custom","byWeekday":[4]}')$$,
  'stara seria zakończona i pod nową nazwą, nowa założona'
);
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.sql')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie zmiany terminu oddaje jedną serię i starą nazwę');

-- Podział serii w Kalendarzu: oba bloki należą do kursu; nazwa kursu zmienia tylko bloki ze starą nazwą
select public.split_block_series(current_setting('test.blok')::uuid, '2026-12-23', '{"title":"SQL powtórka"}', false);
select results_eq(
  $$select b.title, cb.user_id from public.blocks as b join public.learn_course_blocks as cb on cb.block_id = b.id
    where cb.course_id = current_setting('test.sql')::uuid order by b.start_local$$,
  $$values ('SQL'::text, '00000000-0000-0000-0000-00000000000a'::uuid), ('SQL powtórka', '00000000-0000-0000-0000-00000000000a')$$,
  'po podziale oba bloki są powiązane z kursem'
);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.sql')::uuid, '{"title":"Bazy"}', null, null)::text, true);
select results_eq(
  $$select b.title from public.blocks as b order by b.start_local$$,
  $$values ('Bazy'::text), ('SQL powtórka')$$,
  'zmiana nazwy kursu zmienia tytuł tylko tam, gdzie był stary'
);
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select results_eq(
  $$select b.title from public.blocks as b order by b.start_local$$,
  $$values ('SQL'::text), ('SQL powtórka')$$,
  'i wraca po cofnięciu'
);

-- Bloki jednorazowe: przyszły znika, przyszły z decyzją i przeniesiony w przeszłość zostają, miniony przeniesiony na jutro znika
select set_config('test.jeden', public.save_learn_course(null, null,
  jsonb_build_object('title', 'Jednorazowe', 'platform', 'Inna', 'lessons', current_setting('test.lekcje')::jsonb, 'status', 'active'), null, null) ->> 'id', true);
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone) values
  ('00000000-0000-0000-0000-00000000a031', '00000000-0000-0000-0000-00000000000a', 'przyszły', '2026-12-17 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a032', '00000000-0000-0000-0000-00000000000a', 'z decyzją', '2026-12-17 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a033', '00000000-0000-0000-0000-00000000000a', 'na wczoraj', '2026-12-17 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a034', '00000000-0000-0000-0000-00000000000a', 'na jutro', '2026-12-15 08:00', 30, 'Europe/Warsaw'),
  ('00000000-0000-0000-0000-00000000a035', '00000000-0000-0000-0000-00000000000a', 'miniony', '2026-12-15 08:00', 30, 'Europe/Warsaw');
insert into public.learn_course_blocks (block_id, course_id)
select b.id, current_setting('test.jeden')::uuid from public.blocks as b where b.recurrence is null;
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at) values
  ('00000000-0000-0000-0000-00000000a032', '00000000-0000-0000-0000-00000000000a', '2026-12-17', 'missed', now());
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  ('00000000-0000-0000-0000-00000000a033', '00000000-0000-0000-0000-00000000000a', '2026-12-17', 'modified', '2026-12-15 08:00'),
  ('00000000-0000-0000-0000-00000000a034', '00000000-0000-0000-0000-00000000000a', '2026-12-15', 'modified', '2026-12-17 08:00');
select set_config('test.przed', pg_temp.stan(current_setting('test.jeden')::uuid)::text, true);
select set_config('test.undo', pg_temp.zapisz(current_setting('test.jeden')::uuid, '{"deleted_at":"2026-12-16T11:00:00Z"}', null, '{"op":"end","now":"2026-12-16T12:00"}')::text, true);
select results_eq(
  $$select b.title from public.blocks as b where b.recurrence is null order by b.id$$,
  $$values ('z decyzją'::text), ('na wczoraj'), ('miniony')$$,
  'z bloków jednorazowych znikają tylko przyszłe bez decyzji'
);
select public.undo_learn_course(current_setting('test.undo')::jsonb);
select is(pg_temp.stan(current_setting('test.jeden')::uuid), current_setting('test.przed')::jsonb, 'cofnięcie usunięcia kursu oddaje kurs i bloki jednorazowe');

-- Seria w poniedziałki i czwartki: czwartek 24.12 przeniesiony na dziś rano i zrobiony
select set_config('test.undo1', public.save_learn_course(null, null,
  jsonb_build_object('title', 'Dwa dni', 'platform', 'Inna', 'lessons', current_setting('test.lekcje')::jsonb, 'status', 'active'), null,
  '{"op":"start","start_local":"2026-12-07T18:00","duration_min":60,"days":[1,4],"timezone":"Europe/Warsaw","title":"Dwa dni"}')::text, true);
select set_config('test.dwa', current_setting('test.undo1')::jsonb ->> 'id', true);
select set_config('test.blok2', current_setting('test.undo1')::jsonb ->> 'block_created', true);
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  (current_setting('test.blok2')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-24', 'modified', '2026-12-16 09:00');
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at) values
  (current_setting('test.blok2')::uuid, '00000000-0000-0000-0000-00000000000a', '2026-12-24', 'done', now());
select throws_ok(
  $$select pg_temp.zapisz(current_setting('test.dwa')::uuid, '{}', null, '{"op":"end"}')$$,
  '22004', 'now_required', 'zakończenie bez chwili „teraz” odrzucone'
);
select set_config('test.undo2', pg_temp.zapisz(current_setting('test.dwa')::uuid, '{}', null, '{"op":"end","now":"2026-12-16T12:00"}')::text, true);
select results_eq(
  $$select e.occurrence_date, e.kind, b.recurrence ->> 'until', (select s.status from public.block_statuses as s where s.block_id = b.id)
    from public.block_exceptions as e join public.blocks as b on b.id = e.block_id
    where b.id = current_setting('test.blok2')::uuid order by e.occurrence_date$$,
  $$values ('2026-12-17'::date, 'cancelled'::text, '2026-12-24'::text, 'done'::text), ('2026-12-21', 'cancelled', '2026-12-24', 'done'),
           ('2026-12-24', 'modified', '2026-12-24', 'done')$$,
  'odwołane są tylko dni z planu serii przed rozliczonym wystąpieniem'
);
select throws_ok(
  $$select public.undo_learn_course(current_setting('test.undo1')::jsonb)$$,
  'P0001', 'course_changed', 'nowego kursu zmienionego później nie da się cofnąć'
);
select public.undo_learn_course(current_setting('test.undo2')::jsonb);
select public.undo_learn_course(current_setting('test.undo1')::jsonb);
select results_eq(
  $$select (select count(*) from public.learn_courses as c where c.id = current_setting('test.dwa')::uuid),
      (select count(*) from public.blocks as b where b.id = current_setting('test.blok2')::uuid)$$,
  $$values (0::bigint, 0::bigint)$$,
  'po kolei znika kurs i jego blok'
);
insert into public.learn_terms (course_id, name, date, start_min) values (current_setting('test.sql')::uuid, 'Egzamin', '2026-12-30', 600);
select set_config('test.gatunek', (select g.id::text from public.learn_genres as g where g.name = 'Historia'), true);

-- B: nie widzi danych A i niczego jego nie podepnie
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select results_eq(
  $$select (select count(*) from public.learn_settings), (select count(*) from public.learn_genres), (select count(*) from public.learn_books),
      (select count(*) from public.learn_courses), (select count(*) from public.learn_lesson_log),
      (select count(*) from public.learn_course_blocks), (select count(*) from public.learn_terms)$$,
  $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'B nie widzi danych A'
);
select is(public.ensure_learn(null, null), true, 'B zakłada moduł bez celu i książek');
select is((select s.book_goal from public.learn_settings as s), 12, 'bez celu jest 12 książek');
select set_config('test.b_zapis', public.save_learn_course(null, null, current_setting('test.linux')::jsonb, null,
  '{"op":"start","start_local":"2026-12-17T08:30","duration_min":45,"days":[4],"timezone":"Europe/Warsaw","title":"Linux"}')::text, true);
select results_eq(
  $$select c.id, c.hidden, s.category_id = c.id, b.category_id = c.id
    from public.categories as c cross join public.learn_settings as s cross join public.blocks as b$$,
  $$values ('00000000-0000-0000-0000-00000000b0c1'::uuid, false, true, true)$$,
  'istniejąca ukryta kategoria „kursy” jest użyta i odkryta'
);
select throws_ok(
  $$insert into public.learn_books (title, status, genre_id) values ('X', 'want', current_setting('test.gatunek')::uuid)$$,
  '23503', null, 'cudzy gatunek odrzucony'
);
select throws_ok(
  $$insert into public.learn_lesson_log (course_id, lesson_no, date, minutes) values (current_setting('test.sql')::uuid, 1, '2026-12-16', 30)$$,
  '23503', null, 'wpis do cudzego kursu odrzucony'
);
select throws_ok(
  $$insert into public.learn_terms (course_id, name, date) values (current_setting('test.sql')::uuid, 'X', '2026-12-16')$$,
  '23503', null, 'termin w cudzym kursie odrzucony'
);
select throws_ok(
  $$insert into public.learn_course_blocks (block_id, course_id)
    values ('00000000-0000-0000-0000-00000000a031', (current_setting('test.b_zapis')::jsonb ->> 'id')::uuid)$$,
  '42501', null, 'cudzy blok odrzucony'
);
select throws_ok(
  $$update public.learn_course_blocks set course_id = current_setting('test.sql')::uuid$$,
  '23503', null, 'własny blok w cudzym kursie odrzucony'
);
select throws_ok(
  $$update public.learn_settings set category_id = '00000000-0000-0000-0000-00000000a0c1'$$,
  '42501', null, 'cudza kategoria odrzucona'
);
select throws_ok(
  $$select public.save_learn_course(current_setting('test.sql')::uuid, now(), '{"done":1}', null, null)$$,
  'P0002', 'course_not_found', 'cudzego kursu nie da się zmienić'
);
select throws_ok(
  $$select public.undo_learn_course(current_setting('test.undo')::jsonb)$$,
  'P0002', 'course_not_found', 'ani cofnąć'
);
select is(public.end_learn_blocks(current_setting('test.sql')::uuid, '2026-12-01 00:00'), '[]'::jsonb, 'ani zakończyć jego bloków');
select results_eq(
  $$with k as (delete from public.learn_courses as c where c.id = current_setting('test.sql')::uuid returning 1),
      g as (update public.learn_genres set name = 'X' where id = current_setting('test.gatunek')::uuid returning 1)
    select (select count(*) from k), (select count(*) from g)$$,
  $$values (0::bigint, 0::bigint)$$,
  'update i delete B nie ruszają danych A'
);

-- C (Free): strona Książek nie zajmuje miejsca w limicie 3 baz
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
insert into public.pages (id, title, icon, position, template_key) values ('00000000-0000-0000-0000-00000000c001', 'Książki', '', 0, 'books');
insert into public.pages (title, icon, position, template_key) select 's' || n, '', n, 'subscriptions' from generate_series(1, 4) as n;
insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.template_key in ('books', 'projects');
select lives_ok(
  $$insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title in ('s1', 's2', 's3')$$,
  'obok Książek mieszczą się 3 bazy'
);
select throws_ok($$insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title = 's4'$$,
  'P0001', 'limit_free:pages', 'czwarta zwykła baza odrzucona');
update public.pages set deleted_at = now() where id = '00000000-0000-0000-0000-00000000c001';
select lives_ok($$update public.pages set deleted_at = null where id = '00000000-0000-0000-0000-00000000c001'$$, 'Książki wracają z Kosza przy pełnym limicie');

-- Czyszczenie po 30 dniach (jako właściciel, jak pg_cron)
reset role;
select set_config('request.jwt.claims', '', true);
update public.learn_genres set deleted_at = now() - interval '31 days' where id = current_setting('test.gatunek')::uuid;
update public.learn_books set genre_id = current_setting('test.gatunek')::uuid where title = 'Diuna';
update public.learn_books set deleted_at = now() - interval '31 days' where title = 'Stara';
update public.learn_books set deleted_at = now() - interval '29 days' where title = 'Deep Work';
update public.learn_courses set deleted_at = now() - interval '31 days' where id = current_setting('test.kurs')::uuid;
insert into public.learn_terms (user_id, course_id, name, date, deleted_at) values
  ('00000000-0000-0000-0000-00000000000a', current_setting('test.kurs')::uuid, 'Razem z kursem', '2026-12-30', null),
  ('00000000-0000-0000-0000-00000000000a', current_setting('test.sql')::uuid, 'Usunięty', '2026-12-30', now() - interval '31 days');
select lives_ok($$select public.purge_trash()$$, 'czyszczenie przechodzi mimo powiązań');
select results_eq(
  $$select b.title, b.genre_id from public.learn_books as b order by b.title$$,
  $$values ('Deep Work'::text, null::uuid), ('Diuna', null)$$,
  'znika stara książka, a usunięty gatunek zostawia książkę bez gatunku'
);
select results_eq(
  $$select (select count(*) from public.learn_genres as g where g.user_id = '00000000-0000-0000-0000-00000000000a'),
      (select array_agg(t.name) from public.learn_terms as t),
      (select count(*) from public.learn_courses as c where c.user_id = '00000000-0000-0000-0000-00000000000a')$$,
  $$values (9::bigint, array['Egzamin'], 2::bigint)$$,
  'znikają stare gatunki, terminy i kursy'
);
select results_eq(
  $$select count(*), count(l.course_id) from public.learn_lesson_log as l$$,
  $$values (11::bigint, 0::bigint)$$,
  'czas lekcji zostaje po trwałym usunięciu kursu'
);

-- Usunięcie użytkownika czyści wszystko
select lives_ok($$delete from auth.users where id = '00000000-0000-0000-0000-00000000000a'$$, 'usunięcie konta użytkownika');
select is(
  (select count(*) from (
    select s.user_id from public.learn_settings as s
    union all select g.user_id from public.learn_genres as g
    union all select b.user_id from public.learn_books as b
    union all select c.user_id from public.learn_courses as c
    union all select l.user_id from public.learn_lesson_log as l
    union all select cb.user_id from public.learn_course_blocks as cb
    union all select t.user_id from public.learn_terms as t
  ) as w where w.user_id = '00000000-0000-0000-0000-00000000000a'),
  0::bigint, 'po użytkowniku nic nie zostaje w learn_*'
);

select * from finish();
rollback;
