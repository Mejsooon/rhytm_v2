begin;
select plan(19);

insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-00000000000a', 'a@test.pl', '{"display_name":"A"}');

select results_eq(
  $$select p.plan from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000000a'$$,
  $$values ('free'::text)$$,
  'nowe konto jest na Free'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select throws_ok(
  $$update public.profiles set plan = 'pro' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'użytkownik nie nada sobie Pro'
);

-- Bazy danych w Stronach: 3 mieszczą się, 4. nie. Stron bez baz jest dowolnie dużo.
insert into public.pages (title, icon, position, template_key) select 's' || n, '', n, 'sites' from generate_series(1, 6) as n;
insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title in ('s1', 's2', 's3');
select throws_ok(
  $$insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title = 's6'$$,
  'P0001', 'limit_free:pages', '4. baza odrzucona'
);
select lives_ok($$select public.ensure_passwords_page()$$, 'strona Hasła przy 3 bazach powstaje');
select lives_ok($$update public.pages set title = 'inna' where title = 's1'$$, 'edycja przy pełnym limicie działa');

update public.pages set deleted_at = now() where title = 's1' or title = 'inna';
insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title = 's6';
select throws_ok(
  $$update public.pages set deleted_at = null where title = 'inna'$$,
  'P0001', 'limit_free:pages', 'przywrócenie z kosza ponad limit odrzucone'
);

-- Nawyki: 10 aktywnych
insert into public.habits (user_id, name)
select '00000000-0000-0000-0000-00000000000a', 'n' || n from generate_series(1, 10) as n;
insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
select h.id, h.user_id, date '2026-11-01', 'daily' from public.habits as h;
select throws_ok(
  $$insert into public.habits (user_id, name) values ('00000000-0000-0000-0000-00000000000a', 'n11')$$,
  'P0001', 'limit_free:habits', '11. nawyk odrzucony'
);

-- Archiwizacja n1 zwalnia miejsce, które zajmuje n11
insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
select h.id, h.user_id, date '2026-11-10', 'paused' from public.habits as h where h.name = 'n1';
insert into public.habits (user_id, name) values ('00000000-0000-0000-0000-00000000000a', 'n11');

select throws_ok(
  $$insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
    select h.id, h.user_id, date '2026-11-20', 'daily' from public.habits as h where h.name = 'n1'$$,
  'P0001', 'limit_free:habits', 'przywrócenie z archiwum ponad limit odrzucone'
);
select throws_ok(
  $$delete from public.habit_schedules as s using public.habits as h
    where h.id = s.habit_id and h.name = 'n1' and s.valid_from = date '2026-11-10'$$,
  'P0001', 'limit_free:habits', 'cofnięcie archiwizacji (usunięcie wersji) ponad limit odrzucone'
);
select lives_ok(
  $$insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
    select h.id, h.user_id, date '2026-11-20', 'daily' from public.habits as h where h.name = 'n2'$$,
  'zmiana harmonogramu aktywnego nawyku działa'
);
select lives_ok($$delete from public.habits where name = 'n1'$$, 'usunięcie zarchiwizowanego przy 10 aktywnych działa');

-- Szablony: 3
insert into public.workout_templates (user_id, name)
select '00000000-0000-0000-0000-00000000000a', 't' || n from generate_series(1, 3) as n;
select throws_ok(
  $$insert into public.workout_templates (user_id, name) values ('00000000-0000-0000-0000-00000000000a', 't4')$$,
  'P0001', 'limit_free:templates', '4. szablon odrzucony'
);
select lives_ok($$update public.workout_templates set name = 'x' where name = 't1'$$, 'edycja szablonu działa');

-- Pro: bez limitów
reset role;
update public.profiles set plan = 'pro' where user_id = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;

select lives_ok($$insert into public.pages (title, icon, position, template_key) values ('s7', '', 7, 'subscriptions')$$, 'Pro: kolejna strona');
select lives_ok($$insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title = 's7'$$, 'Pro: 4. baza');
select lives_ok(
  $$insert into public.habits (user_id, name) values ('00000000-0000-0000-0000-00000000000a', 'n12')$$,
  'Pro: 11. nawyk'
);
select lives_ok(
  $$insert into public.workout_templates (user_id, name) values ('00000000-0000-0000-0000-00000000000a', 't4')$$,
  'Pro: 4. szablon'
);

-- Powrót na Free ponad limitem: edycja nadal działa
reset role;
update public.profiles set plan = 'free' where user_id = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
select lives_ok($$update public.pages set title = 'po' where title = 's7'$$, 'ponad limitem edycja działa');

-- Usunięcie konta na Free z zarchiwizowanym nawykiem i kompletem aktywnych przechodzi
reset role;
insert into public.habit_schedules (habit_id, user_id, valid_from, schedule_type)
select h.id, h.user_id, date '2026-11-25', 'paused' from public.habits as h where h.name = 'n3';
select set_config('request.jwt.claims', '', true);
select lives_ok(
  $$delete from auth.users where id = '00000000-0000-0000-0000-00000000000a'$$,
  'usunięcie konta nie trafia na limit'
);

select * from finish();
rollback;
