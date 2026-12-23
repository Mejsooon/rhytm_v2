begin;
select plan(55);

-- Ustawienia i Kosz: limity Free w modułach, Kosz dla nawyków i bloków, nowe powiadomienia.
-- A: Free, Europe/Warsaw. B: cudze konto. C: Pro (bez limitów).
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000009a1', 'a91@test.pl', '{"display_name":"A"}'),
       ('00000000-0000-0000-0000-0000000009b1', 'b91@test.pl', '{"display_name":"B"}'),
       ('00000000-0000-0000-0000-0000000009c1', 'c91@test.pl', '{"display_name":"C"}');
-- Wszystkie moduły na koncie: powiadomienia usuniętego modułu sprawdza moduly_konta.test.sql
update public.profiles set modules = array['pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie'];
update public.profiles as p set timezone = 'Europe/Warsaw', currency = 'PLN', week_start = 'mon'
where p.user_id in ('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009b1', '00000000-0000-0000-0000-0000000009c1');
update public.profiles as p set plan = 'pro' where p.user_id = '00000000-0000-0000-0000-0000000009c1';

-- Uprawnienia
select ok(not has_function_privilege('authenticated', 'public.add_module_notifications(timestamptz, uuid)', 'execute'), 'klient nie woła crona');
select ok(not has_function_privilege('authenticated', 'public.block_occurrences(uuid, date, date)', 'execute'), 'klient nie czyta cudzych bloków funkcją crona');
select ok(not has_function_privilege('anon', 'public.trash_habit(uuid)', 'execute'), 'anon nie usuwa nawyków');
select ok(has_function_privilege('authenticated', 'public.restore_trash_item(uuid)', 'execute'), 'użytkownik przywraca z Kosza');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009a1","role":"authenticated"}', true);

-- Nowe wartości ustawień
select lives_ok(
  $$update public.profiles set calendar_block_min = 45, vault_lock_min = 30, learn_goal_hours = 40
    where user_id = '00000000-0000-0000-0000-0000000009a1'$$, '45 min, blokada 30 min i 40 h nauki');
select throws_ok(
  $$update public.profiles set learn_goal_hours = 41 where user_id = '00000000-0000-0000-0000-0000000009a1'$$,
  '23514', null, '41 h nauki odrzucone');

-- Limity ------------------------------------------------------------------------------------------------------------------

-- Nauka: 10 nieukończonych książek i kursów razem; przeczytane się nie liczą
insert into public.learn_books (title, status, finished_on) select 'Przeczytana ' || n, 'read', date '2026-01-01' from generate_series(1, 12) as n;
insert into public.learn_books (title, status) select 'Chcę ' || n, 'want' from generate_series(1, 9) as n;
insert into public.learn_courses (title, platform, lessons, status) values ('Kurs', 'Inna', array['a', 'b'], 'plan');
select throws_ok(
  $$insert into public.learn_books (title, status) values ('Nadmiar', 'now')$$, 'P0001', 'limit_free:learn', '11. pozycja Nauki odrzucona');
select throws_ok(
  $$update public.learn_books set status = 'now', finished_on = null where title = 'Przeczytana 1'$$,
  'P0001', 'limit_free:learn', 'powrót przeczytanej do czytanych ponad limit odrzucony');
insert into public.pages (id, title, template_key) values ('94000000-0000-0000-0000-0000000000f1', 'Dawne książki', 'books');
insert into public.page_blocks (id, page_id, type) values ('94000000-0000-0000-0000-0000000000f2', '94000000-0000-0000-0000-0000000000f1', 'table');
insert into public.page_rows (id, block_id) values ('94000000-0000-0000-0000-0000000000f3', '94000000-0000-0000-0000-0000000000f2');
select lives_ok(
  $$insert into public.learn_books (title, status, source_row_id) values ('Ze starej tabeli', 'want', '94000000-0000-0000-0000-0000000000f3')$$,
  'przeniesienie ze starej tabeli nie trafia na limit');
select throws_ok(
  $$insert into public.learn_books (title, status, source_row_id) values ('Zmyślona', 'want', gen_random_uuid())$$,
  'P0001', 'limit_free:learn', 'książka z numerem wiersza, którego nie ma, trafia na limit');
select lives_ok($$update public.learn_books set status = 'now' where title = 'Chcę 1'$$, 'zmiana wśród liczonych działa przy pełnym limicie');
select lives_ok($$update public.learn_books set status = 'read', finished_on = current_date where title = 'Chcę 2'$$, 'ukończenie działa przy pełnym limicie');

-- Projekty: 8 poza „Zrobiony”
insert into public.project_areas (name) values ('Limit');
insert into public.projects (title, area_id, status)
select 'P' || n, (select a.id from public.project_areas as a where a.name = 'Limit'), 'plan' from generate_series(1, 8) as n;
select throws_ok(
  $$insert into public.projects (title, area_id, status) select 'P9', a.id, 'plan' from public.project_areas as a where a.name = 'Limit'$$,
  'P0001', 'limit_free:projects', '9. projekt odrzucony');
update public.projects set deleted_at = now() where title = 'P1';
insert into public.projects (title, area_id, status) select 'P9', a.id, 'plan' from public.project_areas as a where a.name = 'Limit';
select throws_ok(
  $$update public.projects set deleted_at = null where title = 'P1'$$, 'P0001', 'limit_free:projects', 'przywrócenie projektu ponad limit odrzucone');
-- „Cofnij” zapisuje istniejący wiersz przez on conflict do update
select lives_ok(
  $$insert into public.projects as x (id, title, area_id, status) select p.id, p.title, p.area_id, p.status from public.projects as p where p.title = 'P2'
    on conflict (id) do update set title = 'P2 po cofnięciu'$$, 'zapis istniejącego projektu przez upsert nie trafia na limit');

-- Przepisy: 20
insert into public.food_recipes (name, meal, time_min) select 'Przepis ' || n, 'lu', 10 from generate_series(1, 20) as n;
select throws_ok(
  $$insert into public.food_recipes (name, meal, time_min) values ('Przepis 21', 'lu', 10)$$, 'P0001', 'limit_free:recipes', '21. przepis odrzucony');

-- Podróże: 3 nieskończone; minione się nie liczą
insert into public.trips (title, start_date, end_date, budget) select 'Dawna ' || n, current_date - 40, current_date - 35, 100 from generate_series(1, 4) as n;
insert into public.trips (title, start_date, end_date, budget) select 'Przyszła ' || n, current_date + 20, current_date + 22, 100 from generate_series(1, 3) as n;
select throws_ok(
  $$insert into public.trips (title, start_date, end_date, budget) values ('Czwarta', current_date + 20, current_date + 22, 100)$$,
  'P0001', 'limit_free:trips', '4. podróż odrzucona');
select throws_ok(
  $$update public.trips set end_date = current_date + 1, start_date = current_date where title = 'Dawna 1'$$,
  'P0001', 'limit_free:trips', 'przeniesienie minionej w przyszłość ponad limit odrzucone');

-- Hasła: 25, subskrypcje: 15
select public.ensure_passwords_page();
insert into public.page_rows (block_id)
select b.id from public.page_blocks as b join public.pages as p on p.id = b.page_id cross join generate_series(1, 25) as n
where p.template_key = 'passwords' and p.is_system and b.type = 'table';
select throws_ok(
  $$insert into public.page_rows (block_id) select b.id from public.page_blocks as b join public.pages as p on p.id = b.page_id
    where p.template_key = 'passwords' and p.is_system and b.type = 'table'$$, 'P0001', 'limit_free:passwords', '26. hasło odrzucone');

reset role;
-- Strony systemowej nie da się założyć ręcznie, więc tylko na chwilę zapis systemowy
select set_config('rhytm.system_write', 'on', true);
insert into public.pages (id, user_id, title, template_key, is_system)
values ('93000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', 'Subskrypcje', 'subscriptions', true);
insert into public.page_blocks (id, page_id, user_id, type)
values ('94000000-0000-0000-0000-000000000001', '93000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', 'table');
select set_config('rhytm.system_write', '', true);
insert into public.page_rows (block_id, user_id)
select '94000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1' from generate_series(1, 15);
select throws_ok(
  $$insert into public.page_rows (block_id, user_id) values ('94000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1')$$,
  'P0001', 'limit_free:subscriptions', '16. subskrypcja odrzucona');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009c1","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.food_recipes (name, meal, time_min) select 'Pro ' || n, 'lu', 10 from generate_series(1, 25) as n$$, 'Pro bez limitu przepisów');

-- Kosz --------------------------------------------------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009a1","role":"authenticated"}', true);
insert into public.categories (id, user_id, name, color, position)
values ('90000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000009a1', 'Testowa', '#2643a8', 99);
insert into public.blocks (id, user_id, title, category_id, start_local, duration_min, timezone, recurrence)
values ('91000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', 'Rutyna', '90000000-0000-0000-0000-00000000000c',
  '2026-12-01 18:00', 60, 'Europe/Warsaw', '{"freq":"daily"}');
insert into public.tasks (block_id, user_id, occurrence_date, title, position, due_date)
values ('91000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-12-02', 'Zadanie', 0, '2026-12-02');
insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at)
values ('91000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-12-02', 'done', now());
insert into public.habits (id, user_id, name, icon, color)
values ('92000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', 'Woda', 'water', 'lupek');
insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
values ('92000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-11-01', 'daily');
insert into public.habit_checks (habit_id, user_id, date)
values ('92000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-12-01'),
       ('92000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-12-02');
insert into public.habit_progress (habit_id, user_id, date, qty)
values ('92000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-12-02', 2),
       ('92000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-12-03', 1.5);
insert into public.habit_notes (habit_id, user_id, date, text)
values ('92000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-12-02', 'Notatka');
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from)
values ('92000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '91000000-0000-0000-0000-000000000001', '2026-12-01');

-- Cudze konto niczego nie usunie ani nie przywróci
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b1","role":"authenticated"}', true);
select throws_ok($$select public.trash_habit('92000000-0000-0000-0000-000000000001')$$, 'P0002', 'habit_not_found', 'cudzy nawyk nietknięty');
select throws_ok($$select public.trash_block('91000000-0000-0000-0000-000000000001')$$, 'P0002', 'block_not_found', 'cudzy blok nietknięty');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009a1","role":"authenticated"}', true);
select lives_ok($$select public.trash_habit('92000000-0000-0000-0000-000000000001')$$, 'nawyk trafia do Kosza');
select is((select count(*)::int from public.habits as h where h.id = '92000000-0000-0000-0000-000000000001'), 0, 'nawyku nie ma w tabeli');
select results_eq(
  $$select t.kind, t.title, t.inside from public.trash_items as t where t.id = '92000000-0000-0000-0000-000000000001'$$,
  $$values ('habit'::text, 'Woda'::text, 4)$$, 'w Koszu z liczbą odhaczeń, dni w połowie i notatek');
select lives_ok($$select public.restore_trash_item('92000000-0000-0000-0000-000000000001')$$, 'nawyk wraca');
select is((select h.icon || h.color from public.habits as h where h.id = '92000000-0000-0000-0000-000000000001'), 'waterlupek', 'z ikoną i kolorem');
select is((select count(*)::int from public.habit_checks as c where c.habit_id = '92000000-0000-0000-0000-000000000001'), 2, 'z odhaczeniami');
select is((select sum(g.qty) from public.habit_progress as g where g.habit_id = '92000000-0000-0000-0000-000000000001'), 3.5, 'z częściowym postępem');
select is((select n.text from public.habit_notes as n where n.habit_id = '92000000-0000-0000-0000-000000000001'), 'Notatka', 'z notatką');
select is((select count(*)::int from public.habit_blocks as hb where hb.habit_id = '92000000-0000-0000-0000-000000000001'), 1, 'z powiązaniem z blokiem');
select is((select count(*)::int from public.trash_items), 0, 'Kosz pusty po przywróceniu');

select lives_ok($$select public.trash_block('91000000-0000-0000-0000-000000000001')$$, 'blok trafia do Kosza');
select results_eq(
  $$select t.kind, t.title, t.detail, t.inside from public.trash_items as t$$,
  $$values ('block'::text, 'Rutyna'::text, 'Testowa'::text, 1)$$, 'blok w Koszu z kategorią i liczbą zadań');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b1","role":"authenticated"}', true);
select is((select count(*)::int from public.trash_items), 0, 'cudzego Kosza nie widać');
select throws_ok($$select public.restore_trash_item('91000000-0000-0000-0000-000000000001')$$, 'P0002', 'trash_item_not_found', 'cudzego nie da się przywrócić');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009a1","role":"authenticated"}', true);
select lives_ok($$select public.restore_trash_item('91000000-0000-0000-0000-000000000001')$$, 'blok wraca');
select is((select s.status from public.block_statuses as s where s.block_id = '91000000-0000-0000-0000-000000000001'), 'done', 'ze statusem');
select is((select t.title from public.tasks as t where t.block_id = '91000000-0000-0000-0000-000000000001'), 'Zadanie', 'z zadaniem');

-- Opróżnianie: tylko swoje i tylko to, co było w Koszu przed wczytaniem ekranu
select public.trash_habit('92000000-0000-0000-0000-000000000001');
select lives_ok($$select public.empty_trash(now() - interval '1 hour')$$, 'opróżnienie sprzed usunięcia');
select is((select count(*)::int from public.trash_items), 1, 'świeżo usunięty nawyk zostaje');
select public.restore_trash_item('92000000-0000-0000-0000-000000000001');
select public.empty_trash(now());
select is(
  (select count(*)::int from public.projects as p where p.deleted_at is not null), 0, 'opróżnienie usuwa projekt z Kosza na stałe');

-- Powiadomienia -----------------------------------------------------------------------------------------------------------

reset role;
insert into public.notification_settings (user_id, summary_enabled, bedtime_enabled, quiet_enabled, quiet_from, quiet_to)
values ('00000000-0000-0000-0000-0000000009a1', true, true, true, '22:00', '07:00')
on conflict (user_id) do update
  set summary_enabled = true, bedtime_enabled = true, quiet_enabled = true, quiet_from = '22:00', quiet_to = '07:00';
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, label, enabled)
values ('00000000-0000-0000-0000-0000000009a1', 'https://fcm.googleapis.com/fcm/send/a91', 'k', 'x', 'Chrome', true);

-- 7:30 w Warszawie (zima, UTC+1): 1 blok i 1 nawyk
select public.add_module_notifications('2026-12-03 06:31+00', '00000000-0000-0000-0000-0000000009a1');
select public.add_module_notifications('2026-12-03 06:32+00', '00000000-0000-0000-0000-0000000009a1');
select results_eq(
  $$select n.title, n.body from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000009a1' and n.kind = 'today'$$,
  $$values ('Plan na dziś'::text, '1 blok · 1 nawyk'::text)$$, 'plan dnia raz, z liczbami');

-- Blok 18:00–19:00 bez decyzji: pytanie o 19:02, a dzień z decyzją bez pytania
select public.add_module_notifications('2026-12-03 18:02+00', '00000000-0000-0000-0000-0000000009a1');
select public.add_module_notifications('2026-12-02 18:02+00', '00000000-0000-0000-0000-0000000009a1');
select results_eq(
  $$select n.title, n.for_date from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000009a1' and n.kind = 'ask'$$,
  $$values ('Jak poszło: Rutyna?'::text, date '2026-12-03')$$, 'pytanie tylko o blok bez decyzji');

-- 21:00 podsumowanie dnia
select public.add_module_notifications('2026-12-03 20:01+00', '00000000-0000-0000-0000-0000000009a1');
select is(
  (select n.body from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000009a1' and n.kind = 'summary'),
  'Zrobione 0 z 1 bloku · do potwierdzenia 1', 'podsumowanie dnia');

-- Limit kategorii: 120 z 100 zł, raz w miesiącu
insert into public.money_accounts (id, user_id, name, kind) values ('95000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', 'Konto testowe', 'own');
insert into public.money_categories (id, user_id, name, color) values ('96000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', 'Rozrywka testowa', '#3f7350');
insert into public.money_limits (category_id, user_id, month, amount) values ('96000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a1', '2026-11-01', 100);
insert into public.money_transactions (user_id, kind, date, amount, category_id, account_id)
values ('00000000-0000-0000-0000-0000000009a1', 'expense', '2026-12-03', 120, '96000000-0000-0000-0000-000000000001', '95000000-0000-0000-0000-000000000001');
select public.add_module_notifications('2026-12-03 12:15+00', '00000000-0000-0000-0000-0000000009a1');
select public.add_module_notifications('2026-12-04 12:15+00', '00000000-0000-0000-0000-0000000009a1');
select results_eq(
  $$select n.title, n.body from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000009a1' and n.kind = 'limit'$$,
  $$values ('Limit przekroczony: Rozrywka testowa'::text, '120 z 100 zł w tym miesiącu'::text)$$, 'limit raz w miesiącu');

-- Projekt po terminie i płatność jutro, 9:00
update public.projects set status = 'wip', start_on = '2026-11-01', due_on = '2026-12-01' where title = 'P3';
insert into public.project_tasks (user_id, project_id, title)
select p.user_id, p.id, 'Otwarte' from public.projects as p where p.title = 'P3';
insert into public.trip_bookings (id, user_id, trip_id, kind, title, price, per, due_date, date, start_min)
select '97000000-0000-0000-0000-000000000001', t.user_id, t.id, 'flight', 'Lot testowy', 500, 'group', '2026-12-04', '2026-12-05', 300
from public.trips as t where t.title = 'Przyszła 1';
select public.add_module_notifications('2026-12-03 08:01+00', '00000000-0000-0000-0000-0000000009a1');
select results_eq(
  $$select n.title from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000009a1' and n.kind in ('risk', 'payment') order by n.kind$$,
  $$values ('Jutro termin płatności: Lot testowy'::text), ('Projekt po terminie: P3')$$, 'projekt po terminie i płatność');

-- Wylot 5.12 o 5:00: odprawa dzień wcześniej o 5:00, wylot o 2:00 w cichą noc, a mimo to pushem
select public.add_module_notifications('2026-12-04 04:01+00', '00000000-0000-0000-0000-0000000009a1');
select public.add_module_notifications('2026-12-05 01:01+00', '00000000-0000-0000-0000-0000000009a1');
select results_eq(
  $$select n.kind, n.for_date from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000009a1' and n.kind in ('flight', 'checkin') order by n.kind$$,
  $$values ('checkin'::text, date '2026-12-04'), ('flight', date '2026-12-05')$$, 'odprawa 24 h i wylot 3 h przed');
select is(
  (select count(*)::int from public.claim_due_notifications('2026-12-05 01:02+00', true) as c where c.kind = 'flight'),
  1, 'wylot przychodzi pushem także w cichą noc');
select is(
  (select count(*)::int from public.claim_due_notifications('2026-12-05 01:03+00', true) as c where c.kind = 'flight'),
  0, 'push o wylocie wychodzi raz');
select is(
  (select count(*)::int from public.claim_due_notifications('2026-12-04 04:02+00', true) as c where c.kind = 'checkin'),
  0, 'odprawa w cichą noc zostaje tylko na liście');

-- Wylot 10.12 o 23:50: okno odprawy przechodzi przez północ, a przypomnienie jest jedno
insert into public.trip_bookings (id, user_id, trip_id, kind, title, per, date, start_min)
select '97000000-0000-0000-0000-000000000002', t.user_id, t.id, 'flight', 'Lot nocny', 'group', '2026-12-10', 1430
from public.trips as t where t.title = 'Przyszła 1';
select public.add_module_notifications('2026-12-09 22:51+00', '00000000-0000-0000-0000-0000000009a1');
select public.add_module_notifications('2026-12-09 23:01+00', '00000000-0000-0000-0000-0000000009a1');
select is(
  (select count(*)::int from public.notifications as n where n.kind = 'checkin' and n.ref = '97000000-0000-0000-0000-000000000002:1'),
  1, 'odprawa przez północ przychodzi raz');

-- Pora snu domyślnie 23:00
select public.add_module_notifications('2026-12-03 22:01+00', '00000000-0000-0000-0000-0000000009a1');
select is(
  (select count(*)::int from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000009a1' and n.kind = 'bedtime'),
  1, 'pora snu');
select is(
  (select count(*)::int from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000009b1'), 0, 'inne konta bez wpisów');

select * from finish();
rollback;
