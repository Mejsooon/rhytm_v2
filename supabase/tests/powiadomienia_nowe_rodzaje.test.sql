begin;
select plan(39);

-- Nowe rodzaje powiadomień: trening w planie (sesje i szablony), odnowione, rekord i seria.
-- A: Europe/Warsaw, urządzenie włączone, rekordy wyłączone, odnowione włączone (reszta domyślna).
-- B: Europe/Warsaw, urządzenie włączone, trening w planie wyłączony.
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000008a1', 'a81@test.pl', '{"display_name":"A"}'),
       ('00000000-0000-0000-0000-0000000008b1', 'b81@test.pl', '{"display_name":"B"}');
-- Wszystkie moduły na koncie: powiadomienia usuniętego modułu sprawdza moduly_konta.test.sql
update public.profiles set modules = array['pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie'];
update public.profiles as p set timezone = 'Europe/Warsaw', currency = 'PLN'
where p.user_id in ('00000000-0000-0000-0000-0000000008a1', '00000000-0000-0000-0000-0000000008b1');
insert into public.notification_settings (user_id, records_enabled, renewed_enabled, sport_enabled)
values ('00000000-0000-0000-0000-0000000008a1', false, true, true),
       ('00000000-0000-0000-0000-0000000008b1', true, false, false)
on conflict (user_id) do update
  set records_enabled = excluded.records_enabled, renewed_enabled = excluded.renewed_enabled,
      sport_enabled = excluded.sport_enabled;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, label, enabled)
values ('00000000-0000-0000-0000-0000000008a1', 'https://fcm.googleapis.com/fcm/send/a81', 'k', 'x', 'Chrome', true),
       ('00000000-0000-0000-0000-0000000008b1', 'https://fcm.googleapis.com/fcm/send/b81', 'k', 'x', 'Chrome', true);

-- Szablony A (czwartek = 4): 01 Push → wpis; 02 Pull z pominięciem na 2026-12-03; 03 Nogi z sesją na 2026-12-03
insert into public.workout_templates (id, user_id, name, weekdays, start_time)
values ('82000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1', 'Push', '{4}', '17:00'),
       ('82000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000008a1', 'Pull', '{4}', '18:00'),
       ('82000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000008a1', 'Nogi', '{4}', '19:00');
insert into public.template_skips (template_id, user_id, date)
values ('82000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000008a1', '2026-12-03');

-- Sesje czwartku 2026-12-03: 01 bieg bez wiersza runs → wpis; 02 siłownia zakończona; 03 bieg z czasem;
-- 04 bieg z wierszem runs bez czasu → wpis; 05 pominięta; 06 B (trening w planie wyłączony);
-- 07 siłownia z szablonu Nogi, niezakończona → wpis jako sesja
insert into public.sport_sessions (id, user_id, type, title, start_local, completed, skipped_at, template_id, template_date)
values
  ('81000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1', 'run', 'Bieg 8 km', '2026-12-03 16:00', false, null, null, null),
  ('81000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000008a1', 'gym', 'Siłownia', '2026-12-03 10:00', true, null, null, null),
  ('81000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000008a1', 'run', 'Bieg z czasem', '2026-12-03 07:00', false, null, null, null),
  ('81000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000008a1', 'run', 'Bieg bez czasu', '2026-12-03 20:00', false, null, null, null),
  ('81000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000008a1', 'gym', 'Pominięta', '2026-12-03 12:00', false, now(), null, null),
  ('81000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000008b1', 'gym', 'Trening B', '2026-12-03 12:00', false, null, null, null),
  ('81000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000008a1', 'gym', 'Nogi', '2026-12-03 19:00', false, null,
    '82000000-0000-0000-0000-000000000003', '2026-12-03');
insert into public.runs (session_id, user_id, distance_km, duration_s)
values ('81000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000008a1', 5, 1800),
       ('81000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000008a1', 10, null);

-- Subskrypcja A: Netflix miesięcznie od 2026-11-03 → odnowienie 2026-12-03 (Nazwa, Kwota, Aktywna, Odnowienie)
insert into public.pages (id, user_id, title, template_key)
values ('83000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1', 'Subskrypcje', 'subscriptions');
insert into public.page_blocks (id, page_id, user_id, type)
values ('84000000-0000-0000-0000-000000000001', '83000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1', 'table');
insert into public.page_fields (id, block_id, user_id, name, type, config, position, is_title)
values
  ('85000000-0000-0000-0000-000000000001', '84000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1', 'Nazwa', 'text', '{}', 0, true),
  ('85000000-0000-0000-0000-000000000002', '84000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1', 'Kwota', 'recurring', '{"default_cycle":"month"}', 1, false),
  ('85000000-0000-0000-0000-000000000003', '84000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1', 'Aktywna', 'checkbox', '{}', 2, false),
  ('85000000-0000-0000-0000-000000000004', '84000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1', 'Odnowienie', 'renewal',
    '{"cycle_field_id":"85000000-0000-0000-0000-000000000002","active_field_id":"85000000-0000-0000-0000-000000000003"}', 3, false);
insert into public.page_rows (id, block_id, user_id, values)
values ('86000000-0000-0000-0000-000000000001', '84000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a1',
  '{"85000000-0000-0000-0000-000000000001":"Netflix","85000000-0000-0000-0000-000000000002":{"amount":43.5,"cycle":"month"},"85000000-0000-0000-0000-000000000003":true,"85000000-0000-0000-0000-000000000004":"2026-11-03"}');

-- Schemat
select col_default_is('public', 'notification_settings', 'sport_enabled', 'true', 'trening w planie domyślnie włączony');
select col_default_is('public', 'notification_settings', 'records_enabled', 'true', 'rekordy domyślnie włączone');
select col_default_is('public', 'notification_settings', 'streaks_enabled', 'true', 'serie domyślnie włączone');
select col_default_is('public', 'notification_settings', 'renewed_enabled', 'false', 'odnowione domyślnie wyłączone');
select lives_ok(
  $$insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
    values ('00000000-0000-0000-0000-0000000008a1', 'sport', 'test', '2026-11-01', 't', 'b', '/sport')$$,
  'nowy rodzaj sport przechodzi check');
select throws_ok(
  $$insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
    values ('00000000-0000-0000-0000-0000000008a1', 'x', 'test', '2026-11-01', 't', 'b', '/')$$,
  '23514', null, 'nieznany rodzaj odrzucony');

-- Trening w planie. 06:55 UTC = 07:55 w Warszawie (przed oknem), 07:05 = 08:05, 07:06 = 08:06 (to samo okno)
create temp table w0 as select * from public.claim_due_notifications('2026-12-03 06:55:00+00');
create temp table w1 as select * from public.claim_due_notifications('2026-12-03 07:05:00+00');
create temp table w2 as select * from public.claim_due_notifications('2026-12-03 07:06:00+00');

select is((select count(*) from w0 as w where w.kind = 'sport'), 0::bigint, 'o 07:55 czasu lokalnego trening nie wychodzi');
select results_eq(
  $$select n.kind, n.title, n.body, n.url from public.notifications as n
    where n.ref = '81000000-0000-0000-0000-000000000001'$$,
  $$values ('sport'::text, 'Dziś w planie: Bieg 8 km'::text, 'Sport · start 16:00'::text, '/sport'::text)$$,
  'bieg bez wiersza runs: wpis o 08:00 lokalnie');
select results_eq(
  $$select n.kind, n.title, n.body from public.notifications as n
    where n.ref = 't:82000000-0000-0000-0000-000000000001'$$,
  $$values ('sport'::text, 'Dziś w planie: Push'::text, 'Sport · start 17:00'::text)$$,
  'szablon w dniu z weekdays: wpis z godziną szablonu');
select is((select count(*) from public.notifications as n where n.ref = '81000000-0000-0000-0000-000000000002'),
  0::bigint, 'zakończony trening siłowy bez wpisu');
select is((select count(*) from public.notifications as n where n.ref = '81000000-0000-0000-0000-000000000003'),
  0::bigint, 'bieg z czasem bez wpisu');
select is((select count(*) from public.notifications as n where n.ref = '81000000-0000-0000-0000-000000000004'),
  1::bigint, 'bieg z wierszem runs bez czasu: wpis');
select is((select count(*) from public.notifications as n where n.ref = '81000000-0000-0000-0000-000000000005'),
  0::bigint, 'pominięta sesja bez wpisu');
select is((select count(*) from public.notifications as n where n.user_id = '00000000-0000-0000-0000-0000000008b1'),
  0::bigint, 'B z wyłączonym treningiem w planie bez wpisu');
select is((select count(*) from public.notifications as n where n.ref = 't:82000000-0000-0000-0000-000000000002'),
  0::bigint, 'szablon pominięty na dziś bez wpisu');
select results_eq(
  $$select n.ref from public.notifications as n
    where n.ref in ('t:82000000-0000-0000-0000-000000000003', '81000000-0000-0000-0000-000000000007')$$,
  $$values ('81000000-0000-0000-0000-000000000007'::text)$$,
  'szablon z sesją na dziś: wpis tylko za sesję, bez duplikatu z szablonu');
select results_eq(
  $$select w.tag from w1 as w where w.kind = 'sport' order by w.tag$$,
  $$values ('sport-81000000-0000-0000-0000-000000000001'::text), ('sport-81000000-0000-0000-0000-000000000004'),
           ('sport-81000000-0000-0000-0000-000000000007'), ('sport-t-82000000-0000-0000-0000-000000000001-2026-12-03')$$,
  'push A: cztery treningi z tagami');
select is((select count(*) from w2 as w where w.kind = 'sport'), 0::bigint, 'drugie wywołanie w oknie nie wysyła drugi raz');
select is((select count(*) from public.notifications as n where n.kind = 'sport' and n.for_date = '2026-12-03'),
  4::bigint, 'drugie wywołanie nie dodaje wpisów');

-- Piątek 2026-12-04 08:05 w Warszawie: szablony z weekdays {4} nie wychodzą
create temp table w3 as select * from public.claim_due_notifications('2026-12-04 07:05:00+00');
select is((select count(*) from public.notifications as n where n.kind = 'sport' and n.for_date = '2026-12-04'),
  0::bigint, 'w piątek szablon czwartkowy bez wpisu');

-- Odnowione: 2026-12-03 09:05 w Warszawie (okno renewal_hour 9), termin = dziś
create temp table w4 as select * from public.claim_due_notifications('2026-12-03 08:05:00+00');
select results_eq(
  $$select n.title, n.body, n.for_date from public.notifications as n where n.kind = 'renewed'$$,
  $$values ('Odnowiono: Netflix'::text, 'Subskrypcje · 43,50 zł'::text, '2026-12-03'::date)$$,
  'odnowiona subskrypcja w dniu odnowienia');
select is((select w.tag from w4 as w where w.kind = 'renewed'),
  'renewed-86000000-0000-0000-0000-000000000001:85000000-0000-0000-0000-000000000004',
  'push odnowionej z własnym tagiem');

-- Zdarzenia z aplikacji jako A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a1","role":"authenticated"}', true);

select is(public.add_event_notification('streak', 'h1:7', 'Woda: 7 dni z rzędu', 'Nawyki · seria', '/nawyki/h1'),
  true, 'seria: wpis powstaje');
select is(public.add_event_notification('streak', 'h1:7', 'Woda: 7 dni z rzędu', 'Nawyki · seria', '/nawyki/h1'),
  false, 'ta sama seria tego dnia drugi raz: bez wpisu');
select results_eq(
  $$select n.user_id, n.ref, n.for_date from public.notifications as n where n.kind = 'streak'$$,
  $$values ('00000000-0000-0000-0000-0000000008a1'::uuid, '00000000-0000-0000-0000-0000000008a1:h1:7'::text, (now() at time zone 'Europe/Warsaw')::date)$$,
  'wpis należy do wołającego, ref z prefiksem użytkownika, dzień w strefie profilu');
select throws_ok(
  $$select public.add_event_notification('habit', 'h1', 't', 'b', '/nawyki')$$,
  '22023', null, 'inne rodzaje odrzucone');
select is(public.add_event_notification('record', 'r:a1', 'Nowy rekord', 'Sport', '/sport'),
  false, 'rekordy wyłączone: bez wpisu');
select is(public.add_event_notification('streak', 'h1:10', 'Woda', 'Nawyki', '//evil.example'),
  false, 'adres spoza aplikacji odrzucony');
select is(public.add_event_notification('streak', 'h1:10', 'Woda', 'Nawyki', '/' || chr(92) || 'evil.example'),
  false, 'adres z odwrotnym ukośnikiem odrzucony');
select is(public.add_event_notification('streak', 'h1:10', 'Woda', 'Nawyki', '/nawyki' || chr(10)),
  false, 'adres ze znakiem sterującym odrzucony');
select throws_ok(
  $$insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
    values ('00000000-0000-0000-0000-0000000008b1', 'streak', 'h9:7', '2026-12-03', 't', 'b', '/')$$,
  '42501', null, 'A nie wpisze powiadomienia za B');

-- B: rekord i push z crona
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008b1","role":"authenticated"}', true);
select is((select count(*) from public.notifications as n where n.kind = 'streak'), 0::bigint, 'B nie widzi serii A');
select is(public.add_event_notification('streak', 'h1:7', 'Bieganie: 7 dni z rzędu', 'Nawyki · seria', '/nawyki/h1'),
  true, 'B z tym samym p_ref co A: własny wpis, bez blokady');
select is(public.add_event_notification('record', 'r:b1', 'Nowy rekord: Przysiad 100 kg', 'Siłownia · rekord', '/sport'),
  true, 'B: rekord zapisany');

set local role anon;
select throws_ok(
  $$select public.add_event_notification('streak', 'h1:14', 't', 'b', '/')$$,
  '42501', null, 'anon nie wywołuje add_event_notification');

reset role;
create temp table w5 as select * from public.claim_due_notifications(now());
create temp table w6 as select * from public.claim_due_notifications(now());
select results_eq(
  $$select w.endpoint, w.title, w.body, w.tag, w.url from w5 as w where w.kind = 'record'$$,
  $$values ('https://fcm.googleapis.com/fcm/send/b81'::text, 'Nowy rekord: Przysiad 100 kg'::text, 'Siłownia · rekord'::text,
            'record-00000000-0000-0000-0000-0000000008b1:r:b1'::text, '/sport'::text)$$,
  'rekord B idzie pushem');
select is((select count(*) from public.push_log as pl where pl.kind = 'record' and pl.ref = '00000000-0000-0000-0000-0000000008b1:r:b1'), 1::bigint,
  'push_log: rekord zapisany');
select is((select w.endpoint from w5 as w where w.tag = 'streak-00000000-0000-0000-0000-0000000008a1:h1:7'), 'https://fcm.googleapis.com/fcm/send/a81',
  'seria A idzie pushem na urządzenie A');
select is((select count(*) from w6 as w where w.kind in ('record', 'streak')), 0::bigint,
  'drugie wywołanie nie wysyła zdarzeń drugi raz');

select * from finish();
rollback;
