begin;
select plan(7);

-- Potwierdzanie bloków w profilu: domyślne wartości, zapis przez RLS i siatka godziny podsumowania.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-00000000c0a1', 'c0a1@test.pl'),
  ('00000000-0000-0000-0000-00000000c0a2', 'c0a2@test.pl');

select results_eq(
  $$select p.confirm_ask, p.evening_summary, p.evening_summary_min::int, p.auto_routines
    from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000c0a1'$$,
  $$values (true, true, 1260, true)$$,
  'nowy profil ma domyślne potwierdzanie bloków'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c0a1","role":"authenticated"}', true);

select lives_ok(
  $$update public.profiles set confirm_ask = false, evening_summary = false,
      evening_summary_min = 1200, auto_routines = false
    where user_id = '00000000-0000-0000-0000-00000000c0a1'$$,
  'A zapisuje swoje ustawienia potwierdzania'
);
select throws_ok(
  $$update public.profiles set evening_summary_min = 1150 where user_id = '00000000-0000-0000-0000-00000000c0a1'$$,
  '23514', null, 'godzina spoza siatki 30 min odrzucona'
);
select throws_ok(
  $$update public.profiles set evening_summary_min = 1110 where user_id = '00000000-0000-0000-0000-00000000c0a1'$$,
  '23514', null, 'godzina przed 19:00 odrzucona (wielokrotność 30)'
);
select throws_ok(
  $$update public.profiles set evening_summary_min = 1400 where user_id = '00000000-0000-0000-0000-00000000c0a1'$$,
  '23514', null, 'godzina po 23:00 odrzucona'
);

-- A nie zmieni profilu B (RLS: zero wierszy)
update public.profiles set auto_routines = false where user_id = '00000000-0000-0000-0000-00000000c0a2';

reset role;
select results_eq(
  $$select p.confirm_ask, p.evening_summary, p.evening_summary_min::int, p.auto_routines
    from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000c0a1'$$,
  $$values (false, false, 1200, false)$$,
  'zapis A widoczny w bazie'
);
select is(
  (select p.auto_routines from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000c0a2'),
  true, 'A nie zmienia profilu B'
);

select * from finish();
rollback;
