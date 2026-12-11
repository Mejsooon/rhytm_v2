begin;
select plan(4);

-- Status „częściowo” w block_statuses.
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-00000000c2e1', 'c2e1@test.pl');

insert into public.blocks (id, user_id, title, start_local, duration_min, timezone)
values ('a0000000-0000-0000-0000-00000000c2e1', '00000000-0000-0000-0000-00000000c2e1', 'Blok C',
  '2026-12-08 08:00', 60, 'Europe/Warsaw');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c2e1","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.block_statuses (block_id, user_id, occurrence_date, status, decided_at)
    values ('a0000000-0000-0000-0000-00000000c2e1', '00000000-0000-0000-0000-00000000c2e1', '2026-12-08', 'partial', now())$$,
  'zapis „częściowo”');

select is(
  (select s.status from public.block_statuses as s
    where s.block_id = 'a0000000-0000-0000-0000-00000000c2e1' and s.occurrence_date = '2026-12-08'),
  'partial', 'status „częściowo” zapisany');

select throws_ok(
  $$update public.block_statuses set reason = 'tired'
    where block_id = 'a0000000-0000-0000-0000-00000000c2e1' and occurrence_date = '2026-12-08'$$,
  '23514', null, 'powód nadal tylko przy „niezrobione”');

select throws_ok(
  $$update public.block_statuses set status = 'half'
    where block_id = 'a0000000-0000-0000-0000-00000000c2e1' and occurrence_date = '2026-12-08'$$,
  '23514', null, 'nieznany status nadal odrzucany');

select * from finish();
rollback;
