begin;
select plan(17);

-- A: ordinary account, B: a system page with an old block in the trash, C: a flight moved between trips,
-- D: an error while deleting, E: the statement timeout while deleting
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000113' || x || '1')::uuid, 'purge-' || x || '@test.pl', '{"display_name":"P"}'
from unnest(array['a', 'b', 'c', 'd', 'e']) as u (x);
update public.profiles set timezone = 'UTC' where user_id::text like '00000000-0000-0000-0000-0000000113__';

-- Pages: an old, a fresh and a live one for A, one old for D and E
insert into public.pages (id, user_id, title, icon, position, deleted_at)
values
  ('11300000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000113a1', 'Old', '', 0, now() - interval '31 days'),
  ('11300000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000113a1', 'Fresh', '', 1, now() - interval '29 days'),
  ('11300000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000113a1', 'Live', '', 2, null),
  ('11300000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000113d1', 'Error', '', 0, now() - interval '31 days'),
  ('11300000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000113e1', 'Timeout', '', 0, now() - interval '31 days');

create function pg_temp.fail_delete() returns trigger language plpgsql as $$
begin
  if old.title = 'Error' then raise exception 'cannot delete'; end if;
  if old.title = 'Timeout' then raise exception 'canceled' using errcode = '57014'; end if;
  return old;
end;
$$;
create trigger test_fail_delete before delete on public.pages for each row execute function pg_temp.fail_delete();

-- B: the page became a system one when a block was already in the trash
insert into public.pages (id, user_id, title, icon, template_key, position)
values ('11300000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000113b1', 'Subscriptions', '', 'subscriptions', 0);
insert into public.page_blocks (id, user_id, page_id, type, position, content, deleted_at)
values
  ('11300000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000113b1', '11300000-0000-0000-0000-0000000000b1', 'table', 0, '{}', null),
  ('11300000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000113b1', '11300000-0000-0000-0000-0000000000b1', 'table', 1, '{}',
    now() - interval '31 days');
insert into public.page_fields (user_id, block_id, name, type, config, position, is_title)
values ('00000000-0000-0000-0000-0000000113b1', '11300000-0000-0000-0000-0000000000b3', 'Name', 'text', '{}', 0, true);
select set_config('rhytm.system_write', 'on', true);
update public.pages set is_system = true where id = '11300000-0000-0000-0000-0000000000b1';
select set_config('rhytm.system_write', '', true);

-- C: a flight with an extreme date goes from the trip in the trash to the live one
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence)
values ('11300000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000113c1', 'Routine', '2026-01-01 12:00', 60, 'UTC', '{"freq":"daily"}');
insert into public.trips (id, user_id, title, start_date, end_date, budget, deleted_at)
values
  ('11300000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000113c1', 'Live', current_date + 5, current_date + 7, 1, null),
  ('11300000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000113c1', 'Old', current_date + 5, current_date + 7, 1, now() - interval '31 days');
insert into public.trip_bookings (id, user_id, trip_id, kind, title, date, start_min, end_min)
values ('11300000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000113c1', '11300000-0000-0000-0000-0000000000c3',
  'flight', 'Flight', '5874897-12-31', 10, 5);
set constraints all immediate;
set constraints all deferred;
update public.trip_bookings set trip_id = '11300000-0000-0000-0000-0000000000c2' where id = '11300000-0000-0000-0000-0000000000c4';
select is((select count(*)::int from public.block_exceptions where trip_id = '11300000-0000-0000-0000-0000000000c2'), 3,
  'the live trip skips three days');

select throws_ok($$select public.sync_trip_skips('00000000-0000-0000-0000-0000000113c1')$$, '22008', null, 'the skips of C cannot be counted');
select lives_ok($$select public.purge_trash()$$, 'the cleaning finishes');
select lives_ok($$set constraints all immediate$$, 'nothing is left to fail at the end of the transaction');
set constraints all deferred;

select is((select count(*)::int from public.pages where id = '11300000-0000-0000-0000-0000000000a1'), 0, 'A: the old page is gone');
select is((select count(*)::int from public.pages where id = '11300000-0000-0000-0000-0000000000a2'), 1, 'A: the fresh one stays in the trash');
select is((select count(*)::int from public.pages where id = '11300000-0000-0000-0000-0000000000a3'), 1, 'A: the live one stays');
select is((select count(*)::int from public.page_blocks where id = '11300000-0000-0000-0000-0000000000b3'), 0, 'B: the old block is gone');
select is((select count(*)::int from public.page_fields where block_id = '11300000-0000-0000-0000-0000000000b3'), 0, 'B: with its columns');
select is((select count(*)::int from public.page_blocks where id = '11300000-0000-0000-0000-0000000000b2'), 1, 'B: the live block stays');
select is((select count(*)::int from public.trips where id = '11300000-0000-0000-0000-0000000000c3'), 0, 'C: the old trip is gone');
select is((select count(*)::int from public.block_exceptions where trip_id = '11300000-0000-0000-0000-0000000000c2'), 3, 'C: the skips stay');
select is((select count(*)::int from public.pages where id = '11300000-0000-0000-0000-0000000000d1'), 1, 'D: skipped after the error');
select is((select count(*)::int from public.pages where id = '11300000-0000-0000-0000-0000000000e1'), 1, 'E: skipped after the timeout');

-- Outside the cleaning everything works as before
select throws_ok($$delete from public.page_blocks where id = '11300000-0000-0000-0000-0000000000b2'$$, 'P0001', null,
  'a live block of a system page cannot be deleted');
delete from public.trip_bookings where id = '11300000-0000-0000-0000-0000000000c4';
delete from public.trips where id = '11300000-0000-0000-0000-0000000000c2';
select lives_ok($$set constraints all immediate$$, 'the skips are counted again after a delete');
select is((select count(*)::int from public.block_exceptions where user_id = '00000000-0000-0000-0000-0000000113c1'), 0,
  'C: without the trip the routine is back');

select * from finish();
rollback;
