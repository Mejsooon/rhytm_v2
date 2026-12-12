begin;
select plan(39);

-- Nawyki wg Rhytm Data Design: ikona, kolor, pobudki, powiązanie nawyku z blokiem (habit_blocks)
-- i przepinanie powiązań w split_block_series.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');

-- Plan Pro: A ma więcej nawyków niż limit Free (10)
update public.profiles set plan = 'pro';

insert into public.habits (id, user_id, name) values
  ('d1000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N1'),
  ('d2000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N2'),
  ('d3000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N3'),
  ('d4000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N4'),
  ('d5000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N4b'),
  ('d6000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N5'),
  ('d7000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N6'),
  ('d8000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N7'),
  ('d9000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N8'),
  ('da000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N9'),
  ('db000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'N10'),
  ('d1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'NB');

insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence) values
  ('c1000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S1',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('c2000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S2',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('c3000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S3',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('c4000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S4',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('c5000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S5',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"weekly","byWeekday":[2]}'),
  ('c6000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S6',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('c7000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S7',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('c8000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S8',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('c9000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'S9',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}'),
  ('c1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Blok B',
    '2026-12-01 08:00', 60, 'Europe/Warsaw', '{"freq":"daily"}');

-- Powiązania startowe (jako superuser, żeby RLS nie przeszkadzał w przygotowaniu).
insert into public.habit_blocks (habit_id, user_id, block_id, valid_from, valid_to) values
  ('d1000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000a', '2026-12-01', null),
  ('d2000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-00000000000a', '2026-12-08', null),
  ('d3000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c3000000-0000-0000-0000-00000000000a', '2026-12-01', null),
  ('d4000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c4000000-0000-0000-0000-00000000000a', '2026-12-01', null),
  ('d5000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c4000000-0000-0000-0000-00000000000a', '2026-12-12', null),
  ('d6000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c5000000-0000-0000-0000-00000000000a', '2026-12-01', null),
  ('d7000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c6000000-0000-0000-0000-00000000000a', '2026-12-01', null),
  ('d8000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c7000000-0000-0000-0000-00000000000a', '2026-12-01', null),
  ('da000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c8000000-0000-0000-0000-00000000000a', '2026-12-01', '2026-12-20'),
  ('db000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c9000000-0000-0000-0000-00000000000a', '2026-12-01', null);

-- Kolumny: wartości domyślne i ograniczenia.
select results_eq(
  $$select icon, color from public.habits where id = 'd1000000-0000-0000-0000-00000000000a'$$,
  $$values ('act'::text, 'szalwia'::text)$$,
  'nowy nawyk ma ikonę act i kolor szalwia'
);
select throws_ok(
  $$update public.habits set icon = 'rakieta' where id = 'd1000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'zła ikona odrzucona'
);
select throws_ok(
  $$update public.habits set color = 'fiolet' where id = 'd1000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'zły kolor odrzucony'
);
select throws_ok(
  $$insert into public.sleep_logs (user_id, date, slept_at, woke_at, wakeups)
    values ('00000000-0000-0000-0000-00000000000a', '2026-12-10', '23:00', '07:00', 10)$$,
  '23514', null, 'wakeups = 10 odrzucone'
);
select lives_ok(
  $$insert into public.sleep_logs (user_id, date, slept_at, woke_at, wakeups)
    values ('00000000-0000-0000-0000-00000000000a', '2026-12-10', '23:00', '07:00', 3)$$,
  'wakeups = 3 przechodzi'
);

select ok(
  not has_function_privilege('authenticated', 'public.blocks_unlink_habits()', 'execute'),
  'funkcji wyzwalacza nie da się wywołać wprost'
);

-- RLS: własne wiersze, własny nawyk i własny blok.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.habit_blocks (habit_id, user_id, block_id, valid_from)
    values ('d9000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'c7000000-0000-0000-0000-00000000000a', '2026-12-01')$$,
  'A wiąże własny nawyk z własnym blokiem'
);
select throws_ok(
  $$update public.habit_blocks set block_id = 'c1000000-0000-0000-0000-00000000000b'
    where habit_id = 'd9000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A nie przepnie własnego nawyku na cudzy blok'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);

select is_empty($$select 1 from public.habit_blocks$$, 'B nie widzi powiązań A');
select throws_ok(
  $$insert into public.habit_blocks (habit_id, user_id, block_id, valid_from)
    values ('d1000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'c1000000-0000-0000-0000-00000000000b', '2026-12-20')$$,
  '42501', null, 'B nie utworzy powiązania z cudzym nawykiem'
);
select throws_ok(
  $$insert into public.habit_blocks (habit_id, user_id, block_id, valid_from)
    values ('d1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'c1000000-0000-0000-0000-00000000000a', '2026-12-20')$$,
  '42501', null, 'własny nawyk z cudzym blokiem odrzucony'
);
select results_eq(
  $$with u as (update public.habit_blocks set valid_to = '2026-12-31' returning 1) select count(*) from u$$,
  $$values (0::bigint)$$,
  'update B nie rusza cudzych powiązań (0 wierszy)'
);
select results_eq(
  $$with d as (delete from public.habit_blocks returning 1) select count(*) from d$$,
  $$values (0::bigint)$$,
  'delete B nie rusza cudzych powiązań (0 wierszy)'
);

-- split_block_series. Od teraz jako A.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- S1: podział od przyszłej daty daje dwa powiązania stykające się na p_from.
select lives_ok(
  $$select public.split_block_series('c1000000-0000-0000-0000-00000000000a', '2026-12-10', '{"title":"S1 nowa"}', false)$$,
  'podział serii od 10.12'
);
select results_eq(
  $$select hb.valid_from, hb.valid_to, b.start_local::date
    from public.habit_blocks as hb join public.blocks as b on b.id = hb.block_id
    where hb.habit_id = 'd1000000-0000-0000-0000-00000000000a' order by hb.valid_from$$,
  $$values ('2026-12-01'::date, '2026-12-09'::date, '2026-12-01'::date),
           ('2026-12-10'::date, null::date, '2026-12-10'::date)$$,
  'stare powiązanie zamknięte dzień przed zmianą, nowe otwarte na nowej serii'
);
select is(
  (select count(*) from public.habit_blocks as a
   join public.habit_blocks as b on b.habit_id = a.habit_id and b.valid_from > a.valid_from
   where a.habit_id = 'd1000000-0000-0000-0000-00000000000a'
     and coalesce(a.valid_to, 'infinity'::date) >= b.valid_from),
  0::bigint, 'powiązania się nie nakładają'
);

-- S1 cd.: ten sam dzień zmieniony drugi raz (cała nowa seria), potem kolejny dzień.
select lives_ok(
  $$select public.split_block_series(
      (select b.id from public.blocks as b where b.title = 'S1 nowa'), '2026-12-10', '{"title":"S1 nowa 2"}', false)$$,
  'druga zmiana tego samego dnia'
);
select results_eq(
  $$select hb.valid_from, hb.valid_to, b.start_local::date
    from public.habit_blocks as hb join public.blocks as b on b.id = hb.block_id
    where hb.habit_id = 'd1000000-0000-0000-0000-00000000000a' order by hb.valid_from$$,
  $$values ('2026-12-01'::date, '2026-12-09'::date, '2026-12-01'::date),
           ('2026-12-10'::date, null::date, '2026-12-10'::date)$$,
  'po drugiej zmianie tego samego dnia nadal dwa powiązania'
);
select lives_ok(
  $$select public.split_block_series(
      (select b.id from public.blocks as b where b.title = 'S1 nowa 2'), '2026-12-15', '{"title":"S1 nowa 3"}', false)$$,
  'trzecia zmiana od 15.12'
);
select results_eq(
  $$select hb.valid_from, hb.valid_to, b.start_local::date
    from public.habit_blocks as hb join public.blocks as b on b.id = hb.block_id
    where hb.habit_id = 'd1000000-0000-0000-0000-00000000000a' order by hb.valid_from$$,
  $$values ('2026-12-01'::date, '2026-12-09'::date, '2026-12-01'::date),
           ('2026-12-10'::date, '2026-12-14'::date, '2026-12-10'::date),
           ('2026-12-15'::date, null::date, '2026-12-15'::date)$$,
  'trzy powiązania w ciągu, każde na swojej serii'
);
select is(
  (select count(*) from public.habit_blocks as a
   join public.habit_blocks as b on b.habit_id = a.habit_id and b.valid_from > a.valid_from
   where a.habit_id = 'd1000000-0000-0000-0000-00000000000a'
     and coalesce(a.valid_to, 'infinity'::date) >= b.valid_from),
  0::bigint, 'po trzech zmianach powiązania się nie nakładają'
);

-- S2: podział od daty sprzed valid_from przepina istniejące powiązanie.
select lives_ok(
  $$select public.split_block_series('c2000000-0000-0000-0000-00000000000a', '2026-12-05', '{"title":"S2 nowa"}', false)$$,
  'podział od 5.12, przed valid_from powiązania'
);
select results_eq(
  $$select hb.valid_from, hb.valid_to, b.start_local::date
    from public.habit_blocks as hb join public.blocks as b on b.id = hb.block_id
    where hb.habit_id = 'd2000000-0000-0000-0000-00000000000a'$$,
  $$values ('2026-12-08'::date, null::date, '2026-12-05'::date)$$,
  'powiązanie przepięte na nową serię, daty bez zmian'
);

-- S3: usunięcie „ten i następne” nie rusza powiązania.
select lives_ok(
  $$select public.split_block_series('c3000000-0000-0000-0000-00000000000a', '2026-12-10', null, true)$$,
  'usunięcie serii od 10.12'
);
select results_eq(
  $$select hb.valid_from, hb.valid_to, hb.block_id = 'c3000000-0000-0000-0000-00000000000a'
    from public.habit_blocks as hb where hb.habit_id = 'd3000000-0000-0000-0000-00000000000a'$$,
  $$values ('2026-12-01'::date, null::date, true)$$,
  'powiązanie bez zmian po usunięciu „ten i następne”'
);

-- S4: podział z recurrence null zamyka powiązanie i nie tworzy nowego.
select lives_ok(
  $$select public.split_block_series('c4000000-0000-0000-0000-00000000000a', '2026-12-10', '{"recurrence":null,"title":"S4 jednorazowy"}', false)$$,
  'podział od 10.12 z recurrence null'
);
select results_eq(
  $$select hb.valid_from, hb.valid_to, hb.block_id = 'c4000000-0000-0000-0000-00000000000a'
    from public.habit_blocks as hb where hb.habit_id = 'd4000000-0000-0000-0000-00000000000a'$$,
  $$values ('2026-12-01'::date, '2026-12-09'::date, true)$$,
  'powiązanie zamknięte dzień przed zmianą'
);
select is_empty(
  $$select 1 from public.habit_blocks where habit_id = 'd5000000-0000-0000-0000-00000000000a'$$,
  'powiązanie zaczynające się po p_from znika'
);
select is_empty(
  $$select 1 from public.habit_blocks as hb join public.blocks as b on b.id = hb.block_id
    where b.title = 'S4 jednorazowy'$$,
  'blok jednorazowy po podziale nie ma powiązań'
);

-- S5: zmiana serii w blok jednorazowy kasuje powiązania (wyzwalacz).
select lives_ok(
  $$update public.blocks set recurrence = null where id = 'c5000000-0000-0000-0000-00000000000a'$$,
  'seria zmieniona w blok jednorazowy'
);
select is_empty(
  $$select 1 from public.habit_blocks where habit_id = 'd6000000-0000-0000-0000-00000000000a'$$,
  'wyzwalacz skasował powiązania bloku'
);

-- S6: usunięcie bloku kasuje powiązania.
select lives_ok(
  $$delete from public.blocks where id = 'c6000000-0000-0000-0000-00000000000a'$$,
  'usunięcie bloku'
);
select is_empty(
  $$select 1 from public.habit_blocks where habit_id = 'd7000000-0000-0000-0000-00000000000a'$$,
  'usunięcie bloku kasuje powiązania'
);

-- S7: usunięcie nawyku kasuje powiązania.
select lives_ok(
  $$delete from public.habits where id = 'd8000000-0000-0000-0000-00000000000a'$$,
  'usunięcie nawyku'
);
select is_empty(
  $$select 1 from public.habit_blocks where habit_id = 'd8000000-0000-0000-0000-00000000000a'$$,
  'usunięcie nawyku kasuje powiązania'
);

-- S8: powiązanie z datą końca po obu stronach podziału; nowa część zachowuje ten koniec.
select lives_ok(
  $$select public.split_block_series('c8000000-0000-0000-0000-00000000000a', '2026-12-10', '{"title":"S8 nowa"}', false)$$,
  'podział serii w środku powiązania z datą końca'
);
select results_eq(
  $$select hb.valid_from, hb.valid_to, b.start_local::date
    from public.habit_blocks as hb join public.blocks as b on b.id = hb.block_id
    where hb.habit_id = 'da000000-0000-0000-0000-00000000000a' order by hb.valid_from$$,
  $$values ('2026-12-01'::date, '2026-12-09'::date, '2026-12-01'::date),
           ('2026-12-10'::date, '2026-12-20'::date, '2026-12-10'::date)$$,
  'powiązanie na nowej serii kończy się tego samego dnia co przed podziałem'
);

-- S9: podział od pierwszego dnia z recurrence null: cała seria staje się jednym blokiem, bez powiązań.
select lives_ok(
  $$select public.split_block_series('c9000000-0000-0000-0000-00000000000a', '2026-12-01', '{"recurrence":null,"title":"S9 jednorazowy"}', false)$$,
  'podział od pierwszego dnia z recurrence null'
);
select is_empty(
  $$select 1 from public.habit_blocks where habit_id = 'db000000-0000-0000-0000-00000000000a'$$,
  'powiązanie znika razem z serią'
);

reset role;
select * from finish();
rollback;
