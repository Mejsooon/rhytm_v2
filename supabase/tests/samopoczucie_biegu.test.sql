begin;
select plan(5);

-- Migracja 20261217100000_samopoczucie_biegu dodaje runs.feeling (nullable, 4 dozwolone wartości)
select has_column('public', 'runs', 'feeling', 'runs.feeling istnieje');
select col_is_null('public', 'runs', 'feeling', 'feeling jest nullable');

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-0000000000e1', 'sb1@test.pl');

insert into public.sport_sessions (id, user_id, type, title, start_local)
values
  ('00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-0000000000e1', 'run', 'Bieg 1', '2026-12-01 07:00'),
  ('00000000-0000-0000-0000-00000000e102', '00000000-0000-0000-0000-0000000000e1', 'run', 'Bieg 2', '2026-12-02 07:00'),
  ('00000000-0000-0000-0000-00000000e103', '00000000-0000-0000-0000-0000000000e1', 'run', 'Bieg 3', '2026-12-03 07:00');

select lives_ok(
  $$insert into public.runs (session_id, user_id, feeling)
    values ('00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-0000000000e1', 'great')$$,
  'dozwolone samopoczucie przechodzi'
);
select lives_ok(
  $$insert into public.runs (session_id, user_id)
    values ('00000000-0000-0000-0000-00000000e102', '00000000-0000-0000-0000-0000000000e1')$$,
  'bieg bez samopoczucia przechodzi'
);
select throws_ok(
  $$insert into public.runs (session_id, user_id, feeling)
    values ('00000000-0000-0000-0000-00000000e103', '00000000-0000-0000-0000-0000000000e1', 'swietnie')$$,
  '23514',
  null,
  'nieznane samopoczucie jest odrzucone'
);

select * from finish();
rollback;
