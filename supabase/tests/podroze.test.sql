begin;
select plan(118);

-- Podróże: pominięcia stałych zajęć, zakładanie, zmiana, cofanie i Kosz wyjazdu, rezerwacje z wpłatami, „poza Pieniędzmi”.
-- Dni liczymy od dziś w strefie profilu: pg_temp.d(10) = za 10 dni. Pominięcia liczą się na końcu transakcji, więc przed
-- sprawdzeniem wymuszamy je przez set constraints.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
-- Test nie dotyczy limitów planu Free
update public.profiles set plan = 'pro';

create function pg_temp.d(p_n int)
returns date language sql stable as $$
  select (now() at time zone 'Europe/Warsaw')::date + p_n;
$$;
-- Pominięte dni bloku albo szablonu o tej nazwie, jako numery od dziś
create function pg_temp.pominiete(p_title text)
returns int[] language sql stable as $$
  select array(
    select e.occurrence_date - pg_temp.d(0) from public.block_exceptions as e
    join public.blocks as b on b.id = e.block_id where b.title = p_title and e.trip_id is not null
    union all
    select s.date - pg_temp.d(0) from public.template_skips as s
    join public.workout_templates as w on w.id = s.template_id where w.name = p_title and s.trip_id is not null
    order by 1
  );
$$;
create function pg_temp.wyjazd(p_from int, p_to int, p_extra jsonb default '{}')
returns uuid language sql as $$
  select (public.create_trip(jsonb_build_object('title', 'Lizbona', 'budget', 3000,
    'start_date', pg_temp.d(p_from), 'end_date', pg_temp.d(p_to)) || p_extra) ->> 'id')::uuid;
$$;
create function pg_temp.lot(p_trip uuid, p_fields jsonb)
returns uuid language sql as $$
  select public.save_trip_booking(jsonb_build_object('trip_id', p_trip, 'kind', 'flight', 'title', 'Lot') || p_fields);
$$;

-- Uprawnienia
select is(
  (select count(*) from unnest(array['trips', 'trip_points', 'trip_bookings', 'trip_items']) as n (tabela)
   cross join unnest(array['select', 'insert', 'update', 'delete']) as u (prawo)
   where has_table_privilege('anon', 'public.' || n.tabela, u.prawo)),
  0::bigint, 'anon nie ma żadnych praw do tabel Podróży'
);
select is(
  (select count(*) from unnest(array['trips', 'trip_points', 'trip_bookings', 'trip_items']) as n (tabela)
   cross join unnest(array['select', 'insert', 'update', 'delete']) as u (prawo)
   where has_table_privilege('authenticated', 'public.' || n.tabela, u.prawo)),
  16::bigint, 'authenticated zarządza tabelami Podróży'
);
select results_eq(
  $$select count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')),
           count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))
    from pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'trip_today', 'sync_trip_skips', 'trip_snapshot', 'trip_restore', 'create_trip', 'undo_create_trip', 'update_trip',
      'delete_trip', 'restore_trip', 'save_trip_booking', 'delete_trip_booking')$$,
  $$values (11::bigint, 0::bigint)$$,
  'funkcje Podróży tylko dla authenticated'
);
select is(
  (select count(*) from pg_proc as p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('trip_skips_changed', 'trip_gone', 'trip_booking_back', 'block_exception_taken_over', 'money_refund_has_trip', 'money_booking_not_negative')
     and has_function_privilege('authenticated', p.oid, 'execute')),
  0::bigint, 'funkcji wyzwalaczy nikt nie woła wprost'
);

-- Zajęcia A: serie każdego rodzaju, blok jednorazowy i szablon treningu (60 min bez ćwiczeń)
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Rutyna', pg_temp.d(-30) + time '08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'Czytanie', pg_temp.d(-30) + time '21:00', 30, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000a', 'Tydzień', pg_temp.d(-10) + time '10:00', 60, 'Europe/Warsaw', '{"freq":"weekly"}'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-00000000000a', 'Praca', pg_temp.d(-30) + time '10:00', 60, 'Europe/Warsaw', '{"freq":"weekdays"}'),
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-00000000000a', 'Wybrane', pg_temp.d(-30) + time '10:00', 60, 'Europe/Warsaw',
    jsonb_build_object('freq', 'custom', 'byWeekday', jsonb_build_array(extract(isodow from pg_temp.d(12))::int))),
  ('00000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-00000000000a', 'Do końca', pg_temp.d(-30) + time '10:00', 60, 'Europe/Warsaw',
    jsonb_build_object('freq', 'daily', 'until', pg_temp.d(11))),
  ('00000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-00000000000a', 'Dentysta', pg_temp.d(12) + time '09:00', 30, 'Europe/Warsaw', null),
  ('00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-00000000000a', 'Kino', pg_temp.d(13) + time '19:00', 120, 'Europe/Warsaw', null),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', 'Blok B', pg_temp.d(-30) + time '08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}');
insert into public.workout_templates (id, user_id, name, weekdays, start_time, plan_since) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', 'Trening', '{1,2,3,4,5,6,7}', '17:00', pg_temp.d(-30));
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date) values
  ('00000000-0000-0000-0000-00000000000a', 'Bilety', '00000000-0000-0000-0000-0000000000a8', pg_temp.d(13), pg_temp.d(13));
-- Zmienione ręcznie, odwołane wcześniej, rozliczone i szablon z treningiem na ten dzień
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', pg_temp.d(11), 'modified', pg_temp.d(11) + time '09:00'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', pg_temp.d(12), 'cancelled', null);
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', pg_temp.d(13), 'done', now());
insert into public.sport_sessions (user_id, type, title, start_local, template_id, template_date) values
  ('00000000-0000-0000-0000-00000000000a', 'gym', 'Trening', pg_temp.d(12) + time '17:00', '00000000-0000-0000-0000-0000000000c1', pg_temp.d(12));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- r. 5: co pomijamy, a co zostaje
select set_config('test.w', pg_temp.wyjazd(10, 14, '{"keep": ["  CZYTANIE "], "items": [{"grp":"Dokumenty","title":"Paszport"},{"grp":"Ubrania","title":"Sweter"}]}')::text, true);
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Rutyna'), array[10, 14], 'daily: pominięte poza zmienionym, odwołanym i rozliczonym');
select is(pg_temp.pominiete('Czytanie'), '{}'::int[], 'zabrane zajęcie zostaje (bez wielkości liter i spacji)');
select is(pg_temp.pominiete('Tydzień'), array[11], 'weekly: dzień tygodnia startu');
select is(
  pg_temp.pominiete('Praca'),
  array(select n from generate_series(10, 14) as g (n) where extract(isodow from pg_temp.d(n)) <= 5),
  'weekdays: pn–pt'
);
select is(pg_temp.pominiete('Wybrane'), array[12], 'custom: byWeekday');
select is(pg_temp.pominiete('Do końca'), array[10, 11], 'until kończy serię');
select is(pg_temp.pominiete('Dentysta'), '{}'::int[], 'blok jednorazowy zostaje');
select is(pg_temp.pominiete('Trening'), array[10, 11, 13, 14], 'szablon pominięty poza dniem z treningiem');
select results_eq(
  $$select e.occurrence_date - pg_temp.d(0), e.kind, e.trip_id from public.block_exceptions as e
    where e.block_id = '00000000-0000-0000-0000-0000000000a1' and e.occurrence_date in (pg_temp.d(11), pg_temp.d(12)) order by 1$$,
  $$values (11, 'modified'::text, null::uuid), (12, 'cancelled', null)$$,
  'wcześniejsze wyjątki bez zmian'
);
select results_eq(
  $$select i.grp, i.title, i.from_template, i.done from public.trip_items as i where i.trip_id = current_setting('test.w')::uuid order by i.position$$,
  $$values ('Dokumenty'::text, 'Paszport'::text, true, false), ('Ubrania', 'Sweter', true, false)$$,
  'rzeczy z szablonu'
);
select lives_ok('select public.sync_trip_skips()', 'sync_trip_skips da się wywołać bez argumentów');
select is(pg_temp.pominiete('Rutyna'), array[10, 14], 'powtórka nic nie zmienia');

-- Pojedynczo przywrócone
select public.update_trip(current_setting('test.w')::uuid, jsonb_build_object('restored', jsonb_build_array(
  'b:00000000-0000-0000-0000-0000000000a1:' || pg_temp.d(10), 't:00000000-0000-0000-0000-0000000000c1:' || pg_temp.d(11))), null);
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Rutyna') || pg_temp.pominiete('Trening'), array[14, 10, 13, 14], 'przywrócone bloki i treningi wracają');

-- Ręczny zapis na pominiętym: upsert jak z Kalendarza, bez trip_id
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', pg_temp.d(14), 'modified', pg_temp.d(14) + time '07:00')
on conflict (block_id, occurrence_date) do update set kind = excluded.kind, new_start_local = excluded.new_start_local;
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind)
values ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-00000000000a', pg_temp.d(12), 'cancelled')
on conflict (block_id, occurrence_date) do update set kind = excluded.kind;
select public.sync_trip_skips();
select results_eq(
  $$select e.kind, e.new_start_local::time, e.trip_id from public.block_exceptions as e
    where (e.block_id, e.occurrence_date) in (
      ('00000000-0000-0000-0000-0000000000a1'::uuid, pg_temp.d(14)), ('00000000-0000-0000-0000-0000000000a5', pg_temp.d(12)))
    order by e.kind$$,
  $$values ('cancelled'::text, null::time, null::uuid), ('modified', '07:00', null)$$,
  'ręczna zmiana i ręczne odwołanie zostają po synchronizacji'
);
select public.update_trip(current_setting('test.w')::uuid, '{"restored": []}', null);

-- Zmiana cyklu, tytułu i godziny bloku albo szablonu
update public.blocks set title = 'Czytanie wieczorem' where id = '00000000-0000-0000-0000-0000000000a2';
update public.workout_templates set name = 'Czytanie' where id = '00000000-0000-0000-0000-0000000000c1';
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Czytanie wieczorem'), array[10, 11, 12, 13, 14], 'nazwa spoza zabranych: blok pominięty');
select is(pg_temp.pominiete('Czytanie'), '{}'::int[], 'nazwa z zabranych: szablon wraca');
update public.blocks set title = 'Czytanie' where id = '00000000-0000-0000-0000-0000000000a2';
update public.workout_templates set name = 'Trening' where id = '00000000-0000-0000-0000-0000000000c1';

-- Podział serii „to i następne” w trakcie wyjazdu
select set_config('test.nowa', public.split_block_series('00000000-0000-0000-0000-0000000000a6', pg_temp.d(10), '{"title":"Nowa seria"}', false)::text, true);
select set_config('test.czyt', public.split_block_series('00000000-0000-0000-0000-0000000000a2', pg_temp.d(12), '{"start_time":"22:00"}', false)::text, true);
select lives_ok('set constraints all immediate', 'podział serii w dniach wyjazdu przechodzi');
set constraints all deferred;
select is(pg_temp.pominiete('Nowa seria') || pg_temp.pominiete('Do końca'), array[10, 11], 'nowa seria też jest pominięta, stara już nie');
select is(pg_temp.pominiete('Czytanie'), '{}'::int[], 'zabrane zajęcie nadal zostaje po podziale');
select set_config('test.srodek', public.split_block_series('00000000-0000-0000-0000-0000000000a4', pg_temp.d(12), '{"start_time":"11:00","recurrence":{"freq":"daily"}}', false)::text, true);
set constraints all immediate;
set constraints all deferred;
select is(
  array(select e.occurrence_date - pg_temp.d(0) from public.block_exceptions as e
        where e.block_id = current_setting('test.srodek')::uuid and e.trip_id is not null order by 1),
  array[12, 13, 14], 'nowy cykl nowej serii pominięty w dni wyjazdu'
);

-- Przywrócone wystąpienie zostaje przywrócone, gdy seria zmieni id
update public.trips set restored = array['b:' || current_setting('test.srodek') || ':' || pg_temp.d(12), 'b:' || current_setting('test.srodek') || ':' || pg_temp.d(14)]
where id = current_setting('test.w')::uuid;
select set_config('test.srodek2', public.split_block_series(current_setting('test.srodek')::uuid, pg_temp.d(13), '{"start_time":"12:00"}', false)::text, true);
set constraints all immediate;
set constraints all deferred;
select is(
  array(select e.occurrence_date - pg_temp.d(0) from public.block_exceptions as e
        where e.block_id in (current_setting('test.srodek')::uuid, current_setting('test.srodek2')::uuid) and e.trip_id is not null order by 1),
  array[13], 'przywrócone dni zostają przywrócone po podziale serii'
);
select is(
  (select t.restored from public.trips as t where t.id = current_setting('test.w')::uuid),
  array['b:' || current_setting('test.srodek') || ':' || pg_temp.d(12), 'b:' || current_setting('test.srodek') || ':' || pg_temp.d(14),
    'b:' || current_setting('test.srodek2') || ':' || pg_temp.d(14)],
  'nowa seria dostaje tylko klucze od dnia podziału'
);
update public.trips set restored = '{}' where id = current_setting('test.w')::uuid;
set constraints all immediate;
set constraints all deferred;

-- Projekt: zmiana planu zakłada nową serię z wyjątkami starej; pominięcia wyjazdu nie mogą zostać zwykłymi odwołaniami
select public.ensure_projects(array['Własne'], '[]'::jsonb);
select set_config('test.projekt', public.save_project(null, null, jsonb_build_object(
  'project', jsonb_build_object('title', 'Projekt', 'status', 'wip', 'area_id', (select a.id from public.project_areas as a limit 1)),
  'blocks', jsonb_build_array(jsonb_build_object('op', 'series', 'start_local', pg_temp.d(1) + time '12:00', 'duration_min', 60,
    'days', '[1,2,3,4,5,6,7]'::jsonb, 'until', null, 'timezone', 'Europe/Warsaw', 'skip', '[]'::jsonb, 'from', null)))) ->> 'id', true);
set constraints all immediate;
set constraints all deferred;
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind)
select b.id, b.user_id, pg_temp.d(5), 'cancelled' from public.blocks as b where b.title = 'Projekt';
-- Dzień 12 przywrócony pod id starej serii
update public.trips set restored = array['b:' || (select b.id from public.blocks as b where b.title = 'Projekt') || ':' || pg_temp.d(12)]
where id = current_setting('test.w')::uuid;
select public.save_project(current_setting('test.projekt')::uuid, (select p.updated_at from public.projects as p where p.id = current_setting('test.projekt')::uuid),
  jsonb_build_object('blocks', jsonb_build_array(
    jsonb_build_object('op', 'end', 'now', pg_temp.d(0) + time '12:00', 'origins', '["series"]'::jsonb, 'keep_foreign', true, 'after', null),
    jsonb_build_object('op', 'series', 'start_local', pg_temp.d(2) + time '13:00', 'duration_min', 60, 'days', '[1,2,3,4,5,6,7]'::jsonb,
      'until', null, 'timezone', 'Europe/Warsaw', 'skip', '[]'::jsonb, 'from', (select b.id from public.blocks as b where b.title = 'Projekt')))));
select lives_ok('set constraints all immediate', 'zmiana planu projektu w dniach wyjazdu przechodzi');
set constraints all deferred;
select results_eq(
  $$select e.occurrence_date - pg_temp.d(0), e.trip_id is not null from public.block_exceptions as e join public.blocks as b on b.id = e.block_id
    where b.title = 'Projekt' order by 1$$,
  $$values (5, false), (10, true), (11, true), (13, true), (14, true)$$,
  'nowa seria: odwołanie zostaje odwołaniem, pominięcia należą do wyjazdu, przywrócony dzień zostaje'
);
update public.trips set restored = '{}' where id = current_setting('test.w')::uuid;
set constraints all immediate;
set constraints all deferred;
insert into public.tasks (user_id, title, block_id, occurrence_date, due_date)
select b.user_id, 'Obce', b.id, pg_temp.d(13), pg_temp.d(13) from public.blocks as b where b.title = 'Projekt';
delete from public.block_exceptions as e using public.blocks as b where b.id = e.block_id and b.title = 'Projekt' and e.occurrence_date = pg_temp.d(13);
select public.end_future_blocks(array(select b.id from public.blocks as b where b.title = 'Projekt'), pg_temp.d(11) + time '20:00', true);
select is(
  (select e.trip_id from public.block_exceptions as e join public.blocks as b on b.id = e.block_id
   where b.title = 'Projekt' and e.occurrence_date = pg_temp.d(12)),
  null::uuid, 'dzień odwołany przez koniec projektu nie wróci po usunięciu wyjazdu'
);
delete from public.blocks where title = 'Projekt';

-- r. 6: dzień wylotu i powrotu. Rutyna 08:00–09:00, Wczesne 05:00–05:30, Trening 17:00–18:00, Późne 21:00
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence) values
  ('00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-00000000000a', 'Wczesne', pg_temp.d(20) + time '05:00', 30, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-00000000000a', 'Późne', pg_temp.d(20) + time '21:00', 30, 'Europe/Warsaw', '{"freq":"daily"}');
select set_config('test.l', pg_temp.wyjazd(20, 22)::text, true);
select set_config('test.lot', pg_temp.lot(current_setting('test.l')::uuid, jsonb_build_object(
  'date', pg_temp.d(20), 'start_min', 660, 'end_min', 800, 'date2', pg_temp.d(22), 'start2', 900, 'end2', 1020))::text, true);
set constraints all immediate;
set constraints all deferred;
select is(
  array(select n from unnest(pg_temp.pominiete('Rutyna')) as p (n) where n >= 20), array[21, 22],
  'koniec dokładnie 2 h przed wylotem zostaje'
);
select is(
  array(select n from unnest(pg_temp.pominiete('Trening')) as p (n) where n >= 20), array[20, 21],
  'start dokładnie o lądowaniu zostaje'
);
select is(pg_temp.pominiete('Wczesne') || pg_temp.pominiete('Późne'), array[21, 22, 20, 21], 'przed wylotem i po lądowaniu zostają');
update public.trip_bookings set start_min = 659, end2 = 1021 where id = current_setting('test.lot')::uuid;
set constraints all immediate;
set constraints all deferred;
select is(
  array(select n from unnest(pg_temp.pominiete('Rutyna') || pg_temp.pominiete('Trening')) as p (n) where n >= 20),
  array[20, 21, 22, 20, 21, 22], 'minutę bliżej lotu: oba pominięte'
);
update public.trip_bookings set start_min = null, end2 = 35 where id = current_setting('test.lot')::uuid;
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Wczesne') || pg_temp.pominiete('Późne'), array[20, 21, 22, 20, 21, 22],
  'bez godziny wylotu i z lądowaniem po północy cały dzień pominięty');
-- Drugi lot: liczy się pierwszy wylot i ostatnie lądowanie; lot nocny ląduje w dniu powrotu
update public.trip_bookings set start_min = 900, date2 = pg_temp.d(21), start2 = 1380, end2 = 360 where id = current_setting('test.lot')::uuid;
select pg_temp.lot(current_setting('test.l')::uuid, jsonb_build_object('date', pg_temp.d(20), 'start_min', 700, 'end_min', 800));
set constraints all immediate;
set constraints all deferred;
select is(
  array(select n from unnest(pg_temp.pominiete('Rutyna')) as p (n) where n >= 20) || pg_temp.pominiete('Wczesne'),
  array[21, 21, 22], 'pierwszy wylot 11:40, lądowanie nocnego lotu 06:00 w dniu powrotu'
);
delete from public.trip_bookings where trip_id = current_setting('test.l')::uuid;
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Wczesne'), array[20, 21, 22], 'bez lotu pominięte całe dni');

-- Dwa nakładające się wyjazdy: usunięcie jednego nie oddaje zajęć drugiego
select set_config('test.l2', pg_temp.wyjazd(21, 24)::text, true);
set constraints all immediate;
set constraints all deferred;
select public.delete_trip(current_setting('test.l')::uuid, null);
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Wczesne'), array[21, 22, 23, 24], 'dni drugiego wyjazdu dalej pominięte');
select is(
  (select count(*) from public.block_exceptions as e where e.trip_id = current_setting('test.l')::uuid), 0::bigint,
  'po usunięciu żadne pominięcie nie wskazuje wyjazdu z Kosza'
);
select public.delete_trip(current_setting('test.l2')::uuid, null);

-- Przesunięcie dat, usunięcie i przywrócenie
select public.update_trip(current_setting('test.w')::uuid, jsonb_build_object('start_date', pg_temp.d(15), 'end_date', pg_temp.d(16)), null);
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Rutyna'), array[15, 16], 'przesunięcie dat przenosi pominięcia');
select public.delete_trip(current_setting('test.w')::uuid, null);
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Rutyna') || pg_temp.pominiete('Trening'), '{}'::int[], 'wyjazd w Koszu: zajęcia wracają');
select public.restore_trip(current_setting('test.w')::uuid);
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Rutyna') || pg_temp.pominiete('Trening'), array[15, 16, 15, 16], 'przywrócony wyjazd znowu pomija');

-- Wyjazd trwający i miniony: dni sprzed dziś bez zmian
select set_config('test.t', pg_temp.wyjazd(-3, 1)::text, true);
select pg_temp.wyjazd(-20, -15);
set constraints all immediate;
set constraints all deferred;
select is(array(select n from unnest(pg_temp.pominiete('Rutyna') || pg_temp.pominiete('Trening')) as p (n) where n < 10),
  array[0, 1, 0, 1], 'utworzenie nie zmienia dni sprzed dziś');
-- Dwa pominięte dni już minęły
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, trip_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', pg_temp.d(-1), 'cancelled', current_setting('test.t')::uuid);
insert into public.template_skips (template_id, user_id, date, trip_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', pg_temp.d(-1), current_setting('test.t')::uuid);
select public.delete_trip(current_setting('test.t')::uuid, null);
set constraints all immediate;
set constraints all deferred;
select results_eq(
  $$select e.occurrence_date - pg_temp.d(0), e.kind, e.trip_id from public.block_exceptions as e
    where e.block_id = '00000000-0000-0000-0000-0000000000a1' and e.occurrence_date < pg_temp.d(10)
    union all select s.date - pg_temp.d(0), 'szablon', s.trip_id from public.template_skips as s where s.date < pg_temp.d(10)$$,
  $$values (-1, 'cancelled'::text, null::uuid), (-1, 'szablon', null)$$,
  'po usunięciu minione zostają zwykłymi odwołaniami, przyszłe wracają'
);
-- Trwałe usunięcie z pominięciem Kosza
select set_config('test.t', pg_temp.wyjazd(-3, 1)::text, true);
set constraints all immediate;
set constraints all deferred;
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, trip_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', pg_temp.d(-2), 'cancelled', current_setting('test.t')::uuid);
delete from public.trips where id = current_setting('test.t')::uuid;
set constraints all immediate;
set constraints all deferred;
select results_eq(
  $$select e.occurrence_date - pg_temp.d(0), e.trip_id from public.block_exceptions as e
    where e.block_id = '00000000-0000-0000-0000-0000000000a1' and e.occurrence_date between pg_temp.d(-2) and pg_temp.d(5) order by 1$$,
  $$values (-2, null::uuid), (-1, null)$$,
  'trwałe usunięcie: minione zostają, przyszłe znikają'
);

-- Migawka bloku pamięta wyjazd, którego już nie ma
select set_config('test.t', pg_temp.wyjazd(-3, 1)::text, true);
set constraints all immediate;
set constraints all deferred;
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, trip_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', pg_temp.d(-3), 'cancelled', current_setting('test.t')::uuid);
select set_config('test.blok', jsonb_build_array(public.block_snapshot('00000000-0000-0000-0000-0000000000a1'))::text, true);
delete from public.trips where id = current_setting('test.t')::uuid;
select lives_ok($$select public.restore_blocks(current_setting('test.blok')::jsonb)$$, 'cofnięcie bloku po trwałym usunięciu wyjazdu');
set constraints all immediate;
set constraints all deferred;
select results_eq(
  $$select e.occurrence_date - pg_temp.d(0), e.trip_id from public.block_exceptions as e
    where e.block_id = '00000000-0000-0000-0000-0000000000a1' and e.occurrence_date between pg_temp.d(-3) and pg_temp.d(5) order by 1$$,
  $$values (-3, null::uuid), (-2, null), (-1, null)$$,
  'minione pominięcie zostaje odwołaniem, przyszłe nie wraca'
);

-- r. 9: bloki jednorazowe nowego wyjazdu i cofnięcie utworzenia
select set_config('test.n', public.create_trip(jsonb_build_object('title', 'Oslo', 'budget', 1000, 'start_date', pg_temp.d(12), 'end_date', pg_temp.d(13),
  'one_off', jsonb_build_array(
    jsonb_build_object('id', '00000000-0000-0000-0000-0000000000a7', 'action', 'delete'),
    jsonb_build_object('id', '00000000-0000-0000-0000-0000000000a8', 'action', 'move'),
    -- seria i cudzy blok zostają nietknięte
    jsonb_build_object('id', '00000000-0000-0000-0000-0000000000a1', 'action', 'delete'),
    jsonb_build_object('id', '00000000-0000-0000-0000-0000000000b1', 'action', 'delete'))))::text, true);
select results_eq(
  $$select b.title, b.start_local, t.title, t.occurrence_date from public.blocks as b left join public.tasks as t on t.block_id = b.id
    where b.title in ('Dentysta', 'Kino') or b.id = '00000000-0000-0000-0000-0000000000a1' order by b.title$$,
  $$values ('Kino'::text, pg_temp.d(14) + time '19:00', 'Bilety'::text, pg_temp.d(14)), ('Rutyna', pg_temp.d(-30) + time '08:00', null, null)$$,
  'usunięty i przeniesiony na dzień po powrocie razem z zadaniem'
);
select lives_ok($$select public.undo_create_trip(current_setting('test.n')::jsonb -> 'undo')$$, 'cofnięcie utworzenia');
set constraints all immediate;
set constraints all deferred;
select results_eq(
  $$select b.title, b.start_local, t.occurrence_date from public.blocks as b left join public.tasks as t on t.block_id = b.id
    where b.title in ('Dentysta', 'Kino') order by b.title$$,
  $$values ('Dentysta'::text, pg_temp.d(12) + time '09:00', null::date), ('Kino', pg_temp.d(13) + time '19:00', pg_temp.d(13))$$,
  'bloki jednorazowe wracają na swoje miejsca'
);
select is((select count(*) from public.trips as t where t.title = 'Oslo'), 0::bigint, 'a wyjazdu nie ma');
select throws_ok(
  $$select public.create_trip(jsonb_build_object('title', 'X', 'budget', 1, 'start_date', '2027-01-01', 'end_date', '2027-02-01'))$$,
  '23514', null, 'najwyżej 30 nocy'
);

-- Pieniądze: kategoria „Podróże” i zapłata, zanim ktoś otworzy Pieniądze
select is((select count(*) from public.money_settings), 0::bigint, 'A nie otwierał jeszcze Pieniędzy');
select set_config('test.hotel', public.save_trip_booking(jsonb_build_object(
  'trip_id', current_setting('test.w'), 'kind', 'stay', 'title', 'Casa Alfama', 'price', 920,
  'payments', jsonb_build_array(jsonb_build_object('amount', 300, 'date', '2026-12-01', 'description', 'Casa Alfama, zaliczka'))))::text, true);
select results_eq(
  $$select t.kind, t.date, t.description, t.amount, c.system_key, a.name, t.trip_id = current_setting('test.w')::uuid, t.outside
    from public.money_transactions as t join public.money_categories as c on c.id = t.category_id
    join public.money_accounts as a on a.id = t.account_id where t.booking_id = current_setting('test.hotel')::uuid$$,
  $$values ('expense'::text, '2026-12-01'::date, 'Casa Alfama, zaliczka'::text, 300::numeric, 'trip'::text, 'Karta'::text, true, false)$$,
  'zaliczka to wydatek w kategorii Podróże z konta domyślnego'
);
select set_config('test.podroze', (select c.id::text from public.money_categories as c where c.system_key = 'trip'), true);
select set_config('test.karta', (select s.default_account_id::text from public.money_settings as s), true);
select set_config('test.osobiste', (select a.id::text from public.money_accounts as a where a.kind = 'own'), true);
select throws_ok(
  $$select public.delete_money_category(current_setting('test.podroze')::uuid, (select c.id from public.money_categories as c where c.system_key = 'other'))$$,
  '22023', 'category_not_deletable', 'kategorii Podróże nie da się usunąć'
);
select throws_ok(
  $$select public.delete_money_category((select c.id from public.money_categories as c where c.name = 'Transport'), current_setting('test.podroze')::uuid)$$,
  '22023', 'category_target', 'ani przenieść do niej innej'
);

-- r. 13: edycja zachowuje wpłaty
select set_config('test.p1', (select t.id::text from public.money_transactions as t where t.booking_id = current_setting('test.hotel')::uuid), true);
select public.save_trip_booking(jsonb_build_object('id', current_setting('test.hotel'), 'title', 'Casa Alfama · 4 noce', 'price', 800));
select results_eq(
  $$select b.title, b.price, b.kind, (select count(*) from public.money_transactions as t where t.booking_id = b.id and t.deleted_at is null)
    from public.trip_bookings as b where b.id = current_setting('test.hotel')::uuid$$,
  $$values ('Casa Alfama · 4 noce'::text, 800::numeric, 'stay'::text, 1::bigint)$$,
  'bez klucza payments wpłaty zostają, a reszta pól bez zmian'
);
select public.save_trip_booking(jsonb_build_object('id', current_setting('test.hotel'), 'price', 920, 'payments', jsonb_build_array(
  jsonb_build_object('id', current_setting('test.p1'), 'amount', 310),
  jsonb_build_object('amount', 620, 'date', '2026-12-10', 'account_id', current_setting('test.osobiste')))));
select results_eq(
  $$select t.description, t.amount, t.date, t.account_id = current_setting('test.osobiste')::uuid
    from public.money_transactions as t where t.booking_id = current_setting('test.hotel')::uuid and t.deleted_at is null order by t.date$$,
  $$values ('Casa Alfama, zaliczka'::text, 310::numeric, '2026-12-01'::date, false), ('Casa Alfama · 4 noce', 620, '2026-12-10', true)$$,
  'wpłata z id zmieniona, reszta dopisana'
);
-- r. 14: zwrot
select throws_ok(
  $$select public.save_trip_booking(jsonb_build_object('id', current_setting('test.hotel'), 'payments',
    (select jsonb_agg(jsonb_build_object('id', t.id)) from public.money_transactions as t where t.booking_id = current_setting('test.hotel')::uuid)
    || jsonb_build_array(jsonb_build_object('amount', -930.01, 'date', '2026-12-11'))))$$,
  '22023', 'refund_too_big', 'zwrot większy niż wpłaty odrzucony'
);
select lives_ok(
  $$select public.save_trip_booking(jsonb_build_object('id', current_setting('test.hotel'), 'payments',
    (select jsonb_agg(jsonb_build_object('id', t.id)) from public.money_transactions as t where t.booking_id = current_setting('test.hotel')::uuid)
    || jsonb_build_array(jsonb_build_object('amount', -130, 'date', '2026-12-11'))))$$,
  'zwrot do sumy wpłat przechodzi'
);
select throws_ok(
  $$insert into public.money_transactions (kind, date, amount, category_id, account_id)
    values ('expense', '2026-12-10', -1, current_setting('test.podroze')::uuid, current_setting('test.karta')::uuid)$$,
  '23514', 'refund_without_trip', 'ujemny wydatek bez wyjazdu odrzucony'
);
select throws_ok(
  $$select public.save_trip_booking(jsonb_build_object('id', current_setting('test.hotel'), 'payments', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'amount', 1))))$$,
  'P0002', 'payment_not_found', 'nieznana wpłata odrzucona'
);

-- Zapis i usuwanie w Pieniądzach nie zostawią zwrotów większych niż wpłaty; pilnuje tego koniec transakcji
select throws_ok(
  $q$do $x$ begin
    update public.money_transactions set deleted_at = now() where booking_id = current_setting('test.hotel')::uuid and amount > 0;
    set constraints all immediate;
  end $x$$q$,
  '22023', 'refund_too_big', 'usunięcie wpłat ze zwrotem odrzucone'
);
select throws_ok(
  $q$do $x$ begin
    update public.money_transactions set amount = 10 where booking_id = current_setting('test.hotel')::uuid and amount > 0;
    set constraints all immediate;
  end $x$$q$,
  '22023', 'refund_too_big', 'obniżenie wpłat poniżej zwrotu odrzucone'
);
select throws_ok(
  $$select public.save_trip_booking(jsonb_build_object('id', current_setting('test.hotel'), 'payments', (
    select jsonb_agg(jsonb_build_object('id', t.id, 'amount', least(t.amount, 10))) from public.money_transactions as t
    where t.booking_id = current_setting('test.hotel')::uuid and t.deleted_at is null)))$$,
  '22023', 'refund_too_big', 'zmniejszona zaliczka nie zejdzie poniżej zwrotów'
);
select lives_ok(
  $q$do $x$ begin
    update public.money_transactions set deleted_at = now() where booking_id = current_setting('test.hotel')::uuid and deleted_at is null;
    set constraints all immediate;
    update public.money_transactions set deleted_at = null where booking_id = current_setting('test.hotel')::uuid;
    set constraints all immediate;
  end $x$$q$,
  'wpłaty razem ze zwrotem da się usunąć i przywrócić'
);
set constraints all deferred;

-- Rezerwacja z id z przeglądarki, dopisywanie wpłat i ponowienie po zerwanej odpowiedzi
select public.save_trip_booking(jsonb_build_object('id', '00000000-0000-0000-0000-0000000000e1', 'trip_id', current_setting('test.w'),
  'kind', 'ticket', 'title', 'Bilet', 'price', g.cena, 'payments', '[{"amount": 40, "date": "2026-12-01"}]'::jsonb))
from generate_series(90, 100, 10) as g (cena);
select results_eq(
  $$select b.price, (select count(*) from public.money_transactions as t where t.booking_id = b.id and t.deleted_at is null)
    from public.trip_bookings as b where b.title = 'Bilet'$$,
  $$values (100::numeric, 1::bigint)$$, 'drugi zapis z tym samym id zmienia tę samą rezerwację'
);
select public.save_trip_booking('{"id": "00000000-0000-0000-0000-0000000000e1", "add": [{"up_to": 100, "date": "2026-12-02", "description": "Bilet, reszta"}]}')
from generate_series(1, 2);
select public.save_trip_booking(jsonb_build_object('id', '00000000-0000-0000-0000-0000000000e1', 'add', jsonb_build_array(jsonb_build_object(
  'id', '00000000-0000-0000-0000-0000000000e2', 'amount', g.kwota, 'date', '2026-12-03', 'description', 'Bilet, zwrot'))))
from generate_series(-30, -20, 10) as g (kwota);
select results_eq(
  $$select t.description, t.amount from public.money_transactions as t
    where t.booking_id = '00000000-0000-0000-0000-0000000000e1' and t.deleted_at is null order by t.date$$,
  $$values ('Bilet'::text, 40::numeric), ('Bilet, reszta', 60), ('Bilet, zwrot', -20)$$,
  'dopisanie nie rusza innych wpłat i nie powtarza się'
);
select throws_ok(
  $$select public.save_trip_booking('{"id": "00000000-0000-0000-0000-0000000000e1", "add": [{"amount": -80.01, "date": "2026-12-03"}]}')$$,
  '22023', 'refund_too_big', 'dopisany zwrot też najwyżej do sumy wpłat'
);
select throws_ok(
  $$select public.save_trip_booking('{"id": "00000000-0000-0000-0000-0000000000e9", "add": [{"amount": 1, "date": "2026-12-03"}]}')$$,
  'P0002', 'booking_not_found', 'dopłata nie zakłada rezerwacji'
);
-- r. 15: zostawiona zapłata wraca do przywróconej rezerwacji, a w Koszu nie daje się jej zapisać
-- now() stoi przez cały test: wpłata zastąpiona wcześniej ma mieć inną godzinę niż usunięcie rezerwacji
update public.money_transactions set deleted_at = now() - interval '1 hour' where booking_id = '00000000-0000-0000-0000-0000000000e1' and deleted_at is not null;
select public.delete_trip_booking('00000000-0000-0000-0000-0000000000e1', true);
select throws_ok(
  $$select public.save_trip_booking(jsonb_build_object('id', '00000000-0000-0000-0000-0000000000e1', 'trip_id', current_setting('test.w'), 'title', 'x'))$$,
  'P0002', 'booking_not_found', 'rezerwacja z Kosza nie wraca przez zapis'
);
update public.trip_bookings set deleted_at = null where id = '00000000-0000-0000-0000-0000000000e1';
select is(
  (select sum(t.amount) from public.money_transactions as t where t.booking_id = '00000000-0000-0000-0000-0000000000e1' and t.deleted_at is null),
  80::numeric, 'przywrócona rezerwacja ma swoje zapłaty, każdą raz'
);
delete from public.money_transactions where booking_id = '00000000-0000-0000-0000-0000000000e1';
delete from public.trip_bookings where id = '00000000-0000-0000-0000-0000000000e1';

-- Cofnięcie ze snapshotu. Przed zmianą jest wydatek dodany w Pieniądzach (inny wydatek wyjazdu).
insert into public.trip_points (trip_id, day, start_min, title, cost) values
  (current_setting('test.w')::uuid, 1, 540, 'Belém', 36), (current_setting('test.w')::uuid, 2, null, 'Fado', 0);
insert into public.money_transactions (kind, date, description, amount, category_id, account_id, trip_id)
values ('expense', '2026-12-05', 'Karta SIM', 39, current_setting('test.podroze')::uuid, current_setting('test.karta')::uuid, current_setting('test.w')::uuid);
select set_config('test.snap', public.trip_snapshot(current_setting('test.w')::uuid)::text, true);
select is(
  (select array_agg(jsonb_array_length(current_setting('test.snap')::jsonb -> k.k) order by k.k) from unnest(array['bookings', 'items', 'payments', 'points']) as k (k)),
  array[1, 2, 4, 2], 'snapshot ma rezerwacje, rzeczy, płatności i punkty'
);
select public.save_trip_booking(jsonb_build_object('id', current_setting('test.hotel'), 'title', 'Inna', 'payments', '[]'::jsonb));
select pg_temp.lot(current_setting('test.w')::uuid, '{"payments": [{"amount": 100, "date": "2026-12-12"}]}');
update public.money_transactions set amount = 40 where description = 'Karta SIM';
update public.trip_items set done = true where title = 'Sweter';
delete from public.trip_items where title = 'Paszport';
insert into public.trip_items (trip_id, grp, title) values (current_setting('test.w')::uuid, 'Dokumenty', 'Wiza');
update public.trip_points set day = 1, deleted_at = now() where title = 'Fado';
update public.trips set title = 'Porto', people = 3 where id = current_setting('test.w')::uuid;
select lives_ok($$select public.trip_restore(current_setting('test.snap')::jsonb)$$, 'cofnięcie ze snapshotu');
select is(
  (select jsonb_set(public.trip_snapshot(current_setting('test.w')::uuid), '{payments}', (
    select jsonb_agg(p.value) from jsonb_array_elements(public.trip_snapshot(current_setting('test.w')::uuid) -> 'payments') as p (value) where p.value ->> 'amount' <> '100.00'))),
  current_setting('test.snap')::jsonb, 'stan dokładnie ze snapshotu'
);
select results_eq(
  $$select t.amount, t.deleted_at is null from public.money_transactions as t where t.trip_id = current_setting('test.w')::uuid order by t.date$$,
  $$values (310::numeric, true), (39, true), (620, true), (-130, true), (100, false)$$,
  'wydatek sprzed zmiany zostaje, dodany później usunięty miękko, nic się nie dubluje'
);
select public.trip_restore(current_setting('test.snap')::jsonb);
select is(
  (select count(*) from public.money_transactions as t where t.trip_id = current_setting('test.w')::uuid and t.deleted_at is null), 4::bigint,
  'drugie cofnięcie nic nie dokłada'
);
-- Snapshot nie podpina innych wierszy
insert into public.money_transactions (id, kind, date, description, amount, category_id, account_id)
values ('00000000-0000-0000-0000-0000000000d1', 'expense', '2026-12-05', 'Obcy', 5, current_setting('test.podroze')::uuid, current_setting('test.karta')::uuid);
select public.trip_restore(jsonb_set(current_setting('test.snap')::jsonb, '{payments,0,id}', '"00000000-0000-0000-0000-0000000000d1"'));
select results_eq(
  $$select t.description, t.amount, t.trip_id from public.money_transactions as t where t.id = '00000000-0000-0000-0000-0000000000d1'$$,
  $$values ('Obcy'::text, 5::numeric, null::uuid)$$,
  'transakcji spoza wyjazdu snapshot nie zmienia'
);
select public.trip_restore(current_setting('test.snap')::jsonb);
select throws_ok(
  $$select public.trip_restore(jsonb_set(current_setting('test.snap')::jsonb, '{points,0,trip_id}', to_jsonb(current_setting('test.l'))))$$,
  '22023', 'snapshot_invalid', 'wiersz innego wyjazdu odrzucony'
);
select throws_ok(
  $$select public.trip_restore(jsonb_set(current_setting('test.snap')::jsonb, '{payments,0,booking_id}', to_jsonb(gen_random_uuid())))$$,
  '22023', 'snapshot_invalid', 'płatność przy obcej rezerwacji odrzucona'
);

-- r. 15: usunięcie opłaconej rezerwacji
select public.delete_trip_booking(current_setting('test.hotel')::uuid, true);
select results_eq(
  $$select t.description, t.booking_id from public.money_transactions as t
    where t.trip_id = current_setting('test.w')::uuid and t.deleted_at is null and t.amount in (310, 39) order by t.amount$$,
  $$values ('Karta SIM'::text, null::uuid), ('Casa Alfama, zaliczka', current_setting('test.hotel')::uuid)$$,
  'zostawione zapłaty pamiętają rezerwację, a opis się nie zmienia'
);
select public.trip_restore(current_setting('test.snap')::jsonb);
select public.delete_trip_booking(current_setting('test.hotel')::uuid, false);
select is(
  (select sum(t.amount) from public.money_transactions as t where t.trip_id = current_setting('test.w')::uuid and t.deleted_at is null),
  39::numeric, 'usunięte zapłaty znikają z rezerwacją'
);
update public.trip_bookings set deleted_at = null where id = current_setting('test.hotel')::uuid;
select is(
  (select sum(t.amount) from public.money_transactions as t where t.trip_id = current_setting('test.w')::uuid and t.deleted_at is null),
  839::numeric, 'i wracają razem z nią z Kosza'
);

-- r. 1: skrócenie i zmiana szablonu
select throws_ok(
  $$select public.update_trip(current_setting('test.w')::uuid, jsonb_build_object('end_date', pg_temp.d(15)), null)$$,
  '22023', 'points_out_of_range', 'skrócenie z punktami wymaga zgody'
);
select public.update_trip(current_setting('test.w')::uuid, jsonb_build_object('end_date', pg_temp.d(15), 'drop_points', true), null);
select results_eq(
  $$select p.title, p.day, p.deleted_at is null from public.trip_points as p where p.trip_id = current_setting('test.w')::uuid order by p.day$$,
  $$values ('Belém'::text, 1, true), ('Fado', 2, false)$$,
  'punkt spoza zakresu w Koszu, reszta w swoim dniu'
);
update public.trip_items set done = true where title = 'Paszport';
insert into public.trip_items (trip_id, grp, title, position) values (current_setting('test.w')::uuid, 'Sprzęt', 'Aparat', 9);
select public.update_trip(current_setting('test.w')::uuid, '{"template": "mountain"}',
  '[{"grp":"Dokumenty","title":"paszport"},{"grp":"Ubrania","title":"Czapka"}]');
select results_eq(
  $$select i.title, i.done from public.trip_items as i where i.trip_id = current_setting('test.w')::uuid order by i.position$$,
  $$values ('Paszport'::text, true), ('Aparat', false), ('Czapka', false)$$,
  'zmiana szablonu: odhaczone i własne zostają, nazwa się nie powtarza'
);

-- r. 17: poza Pieniędzmi
-- now() stoi przez cały test, a usunięcia sprzed wyjazdu mają mieć inną godzinę
update public.money_transactions set deleted_at = now() - interval '1 hour' where amount = 100;
select public.save_money_account(current_setting('test.karta')::uuid, 'Karta', 'card', '', true, 5000, '2026-11-30', '2026-12-14');
select is((select b.balance from public.money_balances('2026-12-31') as b where b.account_id = current_setting('test.karta')::uuid),
  5000 - 310 - 39 + 130 - 5::numeric, 'wpłaty i zwrot są w saldzie');
select public.update_trip(current_setting('test.w')::uuid, '{"in_money": false}', null);
select is((select b.balance from public.money_balances('2026-12-31') as b where b.account_id = current_setting('test.karta')::uuid),
  4995::numeric, 'poza Pieniędzmi: saldo bez wyjazdu');
select results_eq(
  $$select m.total, m.n from public.money_months() as m$$, $$values (5::numeric, 1)$$, 'miesiące bez wyjazdu'
);
select is((select u.n from public.money_account_use() as u where u.account_id = current_setting('test.karta')::uuid), 1, 'liczba transakcji konta bez wyjazdu');
select pg_temp.lot(current_setting('test.w')::uuid, '{"payments": [{"amount": 50, "date": "2026-12-12"}]}');
select is(
  (select count(*) from public.money_transactions as t where t.trip_id = current_setting('test.w')::uuid and not t.outside), 0::bigint,
  'nowa wpłata też jest poza Pieniędzmi'
);
select public.delete_trip(current_setting('test.w')::uuid, 'keep');
select is(
  (select count(*) from public.money_transactions as t where t.trip_id = current_setting('test.w')::uuid and t.deleted_at is null), 0::bigint,
  'płatności poza Pieniędzmi idą do Kosza zawsze'
);
select public.restore_trip(current_setting('test.w')::uuid);
select public.update_trip(current_setting('test.w')::uuid, '{"in_money": true}', null);
select is((select b.balance from public.money_balances('2026-12-31') as b where b.account_id = current_setting('test.karta')::uuid),
  5000 - 310 - 39 + 130 - 5 - 50::numeric, 'powrót do Pieniędzy przywraca saldo');

-- Kosz wyjazdu z zapłatami
select throws_ok($$select public.delete_trip(current_setting('test.w')::uuid, 'zostaw')$$, '22023', 'unknown_payments', 'nieznany wybór zapłat');
update public.money_transactions set deleted_at = now() - interval '1 hour' where description = 'Karta SIM';
select public.delete_trip(current_setting('test.w')::uuid, 'remove');
select is(
  (select count(*) from public.money_transactions as t where t.trip_id = current_setting('test.w')::uuid and t.deleted_at is null), 0::bigint,
  'zapłaty usunięte z wyjazdem'
);
select throws_ok($$select public.delete_trip(current_setting('test.w')::uuid, null)$$, 'P0002', 'trip_not_found', 'drugi raz się nie usunie');
select public.restore_trip(current_setting('test.w')::uuid);
select results_eq(
  $$select t.deleted_at is null, count(*) filter (where t.description = 'Karta SIM'), sum(t.amount) from public.money_transactions as t
    where t.trip_id = current_setting('test.w')::uuid and t.amount <> 100 group by 1 order by 1$$,
  $$values (false, 1::bigint, 39::numeric), (true, 0, 850)$$,
  'wracają tylko te usunięte razem z wyjazdem'
);
select public.delete_trip(current_setting('test.w')::uuid, 'keep');
select is(
  (select count(*) from public.money_transactions as t where t.trip_id = current_setting('test.w')::uuid and t.deleted_at is null), 4::bigint,
  'zostawione zapłaty dalej są w Pieniądzach'
);
select public.restore_trip(current_setting('test.w')::uuid);
set constraints all immediate;
set constraints all deferred;

-- B: cudze wiersze i funkcje
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select results_eq(
  $$select (select count(*) from public.trips), (select count(*) from public.trip_points), (select count(*) from public.trip_bookings),
           (select count(*) from public.trip_items), public.trip_snapshot(current_setting('test.w')::uuid)$$,
  $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint, null::jsonb)$$, 'B nie widzi wyjazdów A'
);
select throws_ok($$insert into public.trip_points (trip_id, day, title) values (current_setting('test.w')::uuid, 1, 'x')$$, '23503', null, 'punkt w cudzym wyjeździe');
select throws_ok($$insert into public.trip_items (trip_id, grp, title) values (current_setting('test.w')::uuid, 'Ubrania', 'x')$$, '23503', null, 'rzecz w cudzym wyjeździe');
select throws_ok($$insert into public.trip_bookings (trip_id, kind, title) values (current_setting('test.w')::uuid, 'other', 'x')$$, '23503', null, 'rezerwacja w cudzym wyjeździe');
select throws_ok(
  $$insert into public.trips (user_id, title, start_date, end_date, budget) values ('00000000-0000-0000-0000-00000000000a', 'x', '2027-01-01', '2027-01-02', 1)$$,
  '42501', null, 'wyjazd na cudze konto'
);
select throws_ok(
  $$insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, trip_id)
    values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '2027-01-01', 'cancelled', current_setting('test.w')::uuid)$$,
  '23503', null, 'pominięcie z cudzym wyjazdem'
);
select throws_ok($$select public.save_trip_booking(jsonb_build_object('trip_id', current_setting('test.w'), 'kind', 'other', 'title', 'x'))$$, 'P0002', 'trip_not_found', 'save_trip_booking w cudzym wyjeździe');
select throws_ok($$select public.save_trip_booking(jsonb_build_object('id', current_setting('test.hotel'), 'title', 'x'))$$, 'P0002', 'booking_not_found', 'save_trip_booking cudzej rezerwacji');
select throws_ok($$select public.delete_trip_booking(current_setting('test.hotel')::uuid, false)$$, 'P0002', 'booking_not_found', 'delete_trip_booking');
select throws_ok($$select public.update_trip(current_setting('test.w')::uuid, '{"title":"x"}', null)$$, 'P0002', 'trip_not_found', 'update_trip');
select throws_ok($$select public.delete_trip(current_setting('test.w')::uuid, null)$$, 'P0002', 'trip_not_found', 'delete_trip');
select throws_ok($$select public.restore_trip(current_setting('test.l')::uuid)$$, 'P0002', 'trip_not_found', 'restore_trip');
select throws_ok($$select public.trip_restore(current_setting('test.snap')::jsonb)$$, 'P0002', 'trip_not_found', 'trip_restore');
select throws_ok($$select public.undo_create_trip(jsonb_build_object('id', current_setting('test.w'), 'blocks', '[]'::jsonb))$$, 'P0002', 'trip_not_found', 'undo_create_trip');
select public.sync_trip_skips('00000000-0000-0000-0000-00000000000a');
select pg_temp.wyjazd(1, 2);
set constraints all immediate;
set constraints all deferred;
select is(pg_temp.pominiete('Blok B'), array[1, 2], 'B pomija tylko swoje');

-- purge_trash bez JWT, jak pg_cron
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.pominiete('Rutyna'), array[15], 'pominięcia A bez zmian po wywołaniu przez B');
update public.trips set deleted_at = now() - interval '31 days' where id = current_setting('test.w')::uuid;
update public.trip_points set deleted_at = now() - interval '29 days' where trip_id = current_setting('test.w')::uuid;
insert into public.trip_points (user_id, trip_id, day, title, deleted_at)
select t.user_id, t.id, 1, 'Stary punkt', now() - interval '31 days' from public.trips as t where t.id = current_setting('test.l')::uuid;
select lives_ok('select public.purge_trash()', 'purge_trash przechodzi, także ze zwrotem w saldzie');
set constraints all immediate;
set constraints all deferred;
select results_eq(
  $$select (select count(*) from public.trips as t where t.id = current_setting('test.w')::uuid),
           (select count(*) from public.trips as t where t.id = current_setting('test.l')::uuid),
           (select count(*) from public.trip_points), (select count(*) from public.trip_bookings as b where b.id = current_setting('test.hotel')::uuid),
           (select count(*) from public.trip_items)$$,
  $$values (0::bigint, 1::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'stary wyjazd znika ze wszystkim, świeży w Koszu zostaje'
);
select results_eq(
  $$select t.amount, t.trip_id, t.booking_id from public.money_transactions as t where t.deleted_at is null and t.amount < 0$$,
  $$values (-130::numeric, null::uuid, null::uuid)$$, 'zwrot zostaje w Pieniądzach bez wyjazdu'
);
select is(pg_temp.pominiete('Rutyna'), '{}'::int[], 'a zajęcia wracają');

-- Zła strefa w profilu i zapis bez auth.uid() nie blokują bloków
update public.profiles set timezone = 'Nie/Istnieje' where user_id = '00000000-0000-0000-0000-00000000000b';
update public.blocks set title = 'Blok B2' where user_id = '00000000-0000-0000-0000-00000000000b';
select lives_ok('set constraints all immediate', 'zła strefa profilu nie blokuje zapisu bloku');

select * from finish();
rollback;
