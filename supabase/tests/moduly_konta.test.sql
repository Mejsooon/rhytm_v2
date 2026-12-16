begin;
select plan(17);

-- Moduły na koncie: limit 3 w planie Free, usuwanie bez limitu, cisza powiadomień usuniętego modułu.
-- A: Free. B: Pro. C: Free ze wszystkimi modułami (konto sprzed zmiany).
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-00000000aaa1', 'm1@test.pl', '{"display_name":"A"}'),
       ('00000000-0000-0000-0000-00000000aab1', 'm2@test.pl', '{}'),
       ('00000000-0000-0000-0000-00000000aac1', 'm3@test.pl', '{"display_name":"C"}');
select is((select p.modules from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000aaa1'),
  '{}'::text[], 'nowe konto nie ma jeszcze modułów');
update public.profiles as p set plan = 'pro' where p.user_id = '00000000-0000-0000-0000-00000000aab1';
update public.profiles as p set modules = array['pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie']
where p.user_id = '00000000-0000-0000-0000-00000000aac1';
select ok(not has_function_privilege('authenticated', 'public.skip_removed_module()', 'execute'), 'klient nie woła wyzwalacza');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000aaa1","role":"authenticated"}', true);

select lives_ok(
  $$update public.profiles set modules = array['projekty', 'nauka', 'nauka', 'pieniadze'] where user_id = '00000000-0000-0000-0000-00000000aaa1'$$,
  'Free: 3 moduły');
select is((select p.modules from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000aaa1'),
  array['pieniadze', 'nauka', 'projekty'], 'bez powtórzeń, w stałej kolejności');
select throws_ok(
  $$update public.profiles set modules = array_append(modules, 'podroze') where user_id = '00000000-0000-0000-0000-00000000aaa1'$$,
  'P0001', 'limit_free:modules', 'Free: 4. moduł odrzucony');
select lives_ok(
  $$update public.profiles set modules = array['nauka', 'projekty', 'podroze'] where user_id = '00000000-0000-0000-0000-00000000aaa1'$$,
  'Free: wymiana modułu na inny');
select throws_ok(
  $$update public.profiles set modules = array['hasla'] where user_id = '00000000-0000-0000-0000-00000000aaa1'$$,
  '23514', null, 'nieznany moduł odrzucony');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000aab1","role":"authenticated"}', true);
select lives_ok(
  $$update public.profiles set modules = array['pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie']
    where user_id = '00000000-0000-0000-0000-00000000aab1'$$, 'Pro: wszystkie moduły');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000aac1","role":"authenticated"}', true);
select is((select cardinality(p.modules) from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000aac1'),
  5, 'stare konto Free zachowuje pięć modułów');
select lives_ok(
  $$update public.profiles set modules = array_remove(modules, 'podroze') where user_id = '00000000-0000-0000-0000-00000000aac1'$$,
  'stare konto Free usuwa moduł, choć zostają 4');
select throws_ok(
  $$update public.profiles set modules = array_append(modules, 'podroze') where user_id = '00000000-0000-0000-0000-00000000aac1'$$,
  'P0001', 'limit_free:modules', 'i nie doda go z powrotem, dopóki ma ich 3 albo więcej');

-- Powiadomienia -----------------------------------------------------------------------------------------------------------
reset role;
insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
values ('00000000-0000-0000-0000-00000000aaa1', 'renewal', 'm-a', current_date, 'T', 'B', '/pieniadze'),
       ('00000000-0000-0000-0000-00000000aaa1', 'risk', 'm-b', current_date, 'T', 'B', '/projekty'),
       ('00000000-0000-0000-0000-00000000aaa1', 'habit', 'm-c', current_date, 'T', 'B', '/nawyki');
select is((select count(*)::int from public.notifications as n where n.ref = 'm-a'), 0, 'odnowienie bez Pieniędzy nie powstaje');
select is((select count(*)::int from public.notifications as n where n.ref = 'm-b'), 1, 'projekt na koncie: powiadomienie jest');
select is((select count(*)::int from public.notifications as n where n.ref = 'm-c'), 1, 'nawyk nie zależy od modułów');
insert into public.push_log (user_id, kind, ref, for_date)
values ('00000000-0000-0000-0000-00000000aaa1', 'meal', 'm-d', current_date),
       ('00000000-0000-0000-0000-00000000aaa1', 'flight', 'm-e', current_date);
select is((select count(*)::int from public.push_log as l where l.ref = 'm-d'), 0, 'posiłek bez Odżywiania: bez pusha');
select is((select count(*)::int from public.push_log as l where l.ref = 'm-e'), 1, 'wylot z Podróżami: push jest');
select ok(
  (select bool_and(p.modules <@ array['pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie']) from public.profiles as p),
  'same znane moduły');

select * from finish();
rollback;
