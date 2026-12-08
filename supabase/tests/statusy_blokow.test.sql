begin;
select plan(15);

-- Dziś v3: statusy wystąpień bloków i granica historii w profilu.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-00000000b5a1', 'b5a1@test.pl'),
  ('00000000-0000-0000-0000-00000000b5a2', 'b5a2@test.pl');

-- Blok A jednorazowy (użytkownik 1), blok B użytkownika 2 z jednym statusem.
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone)
values
  ('a0000000-0000-0000-0000-00000000b5a1', '00000000-0000-0000-0000-00000000b5a1', 'Blok A',
    '2026-12-08 08:00', 60, 'Europe/Warsaw'),
  ('b0000000-0000-0000-0000-00000000b5a2', '00000000-0000-0000-0000-00000000b5a2', 'Blok B',
    '2026-12-08 08:00', 60, 'Europe/Warsaw');

insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at)
values ('b0000000-0000-0000-0000-00000000b5a2', '00000000-0000-0000-0000-00000000b5a2', '2026-12-08', 'done', now());

select has_table('public', 'block_statuses', 'tabela block_statuses istnieje');
select col_default_is('public', 'profiles', 'block_status_since', 'CURRENT_DATE',
  'block_status_since domyślnie CURRENT_DATE');
select is(
  (select p.block_status_since from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000b5a1'),
  current_date,
  'nowy profil: granica historii = dzień założenia');

-- Od teraz jako zalogowany A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000b5a1","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.block_statuses (block_id, user_id, occurrence_date, status, reason, decided_at)
    values ('a0000000-0000-0000-0000-00000000b5a1', '00000000-0000-0000-0000-00000000b5a1', '2026-12-08', 'done', null, now())$$,
  'A zapisuje „zrobione” we własnym bloku');

select lives_ok(
  $$update public.block_statuses set status = 'missed', reason = 'tired'
    where block_id = 'a0000000-0000-0000-0000-00000000b5a1' and occurrence_date = '2026-12-08'$$,
  'A zmienia na „niezrobione” z powodem');

select throws_ok(
  $$update public.block_statuses set status = 'done', reason = 'tired'
    where block_id = 'a0000000-0000-0000-0000-00000000b5a1' and occurrence_date = '2026-12-08'$$,
  '23514', null, 'powód tylko przy „niezrobione”');

select throws_ok(
  $$update public.block_statuses set status = 'x', reason = null
    where block_id = 'a0000000-0000-0000-0000-00000000b5a1' and occurrence_date = '2026-12-08'$$,
  '23514', null, 'nieznany status jest odrzucany');

select throws_ok(
  $$insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at)
    values ('a0000000-0000-0000-0000-00000000b5a1', '00000000-0000-0000-0000-00000000b5a1', '2026-12-09', null, now())$$,
  '23514', null, 'data decyzji bez statusu jest odrzucana');

select throws_ok(
  $$update public.block_statuses set reason = 'lazy'
    where block_id = 'a0000000-0000-0000-0000-00000000b5a1' and occurrence_date = '2026-12-08'$$,
  '23514', null, 'nieznany powód jest odrzucany');

select throws_ok(
  $$insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at)
    values ('b0000000-0000-0000-0000-00000000b5a2', '00000000-0000-0000-0000-00000000b5a1', '2026-12-09', 'done', now())$$,
  '42501', null, 'A nie zapisze statusu w bloku B');

-- Inna data niż wiersz B, żeby odrzucenie szło z RLS, a nie z klucza głównego.
select throws_ok(
  $$update public.block_statuses
    set block_id = 'b0000000-0000-0000-0000-00000000b5a2', occurrence_date = '2026-12-20'
    where block_id = 'a0000000-0000-0000-0000-00000000b5a1' and occurrence_date = '2026-12-08'$$,
  '42501', null, 'A nie przepnie swojego statusu na blok B');

select is(
  (select count(*) from public.block_statuses as s where s.block_id = 'b0000000-0000-0000-0000-00000000b5a2'),
  0::bigint, 'A nie widzi statusów B');

-- Przeniesienie bez decyzji: status pusty, licznik od zera.
insert into public.block_statuses (block_id, user_id, occurrence_date)
values ('a0000000-0000-0000-0000-00000000b5a1', '00000000-0000-0000-0000-00000000b5a1', '2026-12-10');

select is(
  (select s.moves from public.block_statuses as s
   where s.block_id = 'a0000000-0000-0000-0000-00000000b5a1' and s.occurrence_date = '2026-12-10'),
  0::smallint, 'moves domyślnie 0');

select throws_ok(
  $$update public.block_statuses set moves = -1
    where block_id = 'a0000000-0000-0000-0000-00000000b5a1' and occurrence_date = '2026-12-10'$$,
  '23514', null, 'ujemny licznik przeniesień jest odrzucany');

-- Usunięcie bloku kasuje jego statusy.
reset role;
delete from public.blocks as b where b.id = 'a0000000-0000-0000-0000-00000000b5a1';

select is(
  (select count(*) from public.block_statuses as s where s.block_id = 'a0000000-0000-0000-0000-00000000b5a1'),
  0::bigint, 'usunięcie bloku kasuje jego statusy');

select * from finish();
rollback;
