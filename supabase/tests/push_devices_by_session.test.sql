begin;
select plan(11);

insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000115a1', 'push-session@test.pl', '{}');
insert into auth.sessions (id, user_id, created_at, updated_at)
values
  ('00000000-0000-0000-0000-0000000515a1', '00000000-0000-0000-0000-0000000115a1', now(), now()),
  ('00000000-0000-0000-0000-0000000515a2', '00000000-0000-0000-0000-0000000115a1', now(), now()),
  ('00000000-0000-0000-0000-0000000515a3', '00000000-0000-0000-0000-0000000115a1', now(), now());

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000115a1","session_id":"00000000-0000-0000-0000-0000000515a1","role":"authenticated"}', true);
select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/s1', 'k', 'x', 'Chrome');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000115a1","session_id":"00000000-0000-0000-0000-0000000515a2","role":"authenticated"}', true);
select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/s2', 'k', 'x', 'Chrome');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000115a1","session_id":"00000000-0000-0000-0000-0000000515a3","role":"authenticated"}', true);
select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/s3', 'k', 'x', 'Chrome');
select is((select ps.session_id from public.push_subscriptions as ps where ps.endpoint like '%/s1'), '00000000-0000-0000-0000-0000000515a1'::uuid, 'the device belongs to the session that saved it');

-- One session signed out from the list
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000115a1","session_id":"00000000-0000-0000-0000-0000000515a1","role":"authenticated"}', true);
select ok(public.revoke_my_session('00000000-0000-0000-0000-0000000515a2'), 'the second session is signed out');
select results_eq(
  $$select ps.endpoint from public.push_subscriptions as ps order by ps.endpoint$$,
  $$values ('https://fcm.googleapis.com/fcm/send/s1'), ('https://fcm.googleapis.com/fcm/send/s3')$$,
  'its device is gone and the others stay');

-- The token of the ended session still works for up to an hour, but adds no device
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000115a1","session_id":"00000000-0000-0000-0000-0000000515a2","role":"authenticated"}', true);
select throws_ok(
  $$select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/s4', 'k', 'x', 'Chrome')$$,
  '23503', null, 'an ended session cannot add a device');
select throws_ok(
  $$select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/s1', 'k', 'x', 'Chrome')$$,
  '23503', null, 'an ended session cannot take over a device');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000115a1","role":"authenticated"}', true);
select throws_ok(
  $$select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/s4', 'k', 'x', 'Chrome')$$,
  'P0001', 'unauthorized', 'a token without a session cannot add a device');

-- The same browser after signing in again
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000115a1","session_id":"00000000-0000-0000-0000-0000000515a1","role":"authenticated"}', true);
select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/s3', 'k', 'x', 'Chrome');
reset role;
delete from auth.sessions as s where s.user_id = '00000000-0000-0000-0000-0000000115a1' and s.id <> '00000000-0000-0000-0000-0000000515a1';
select is((select count(*) from public.push_subscriptions as ps where ps.user_id = '00000000-0000-0000-0000-0000000115a1'), 2::bigint, 'a device saved again moves to the new session');
delete from auth.sessions as s where s.user_id = '00000000-0000-0000-0000-0000000115a1';
select is((select count(*) from public.push_subscriptions as ps where ps.user_id = '00000000-0000-0000-0000-0000000115a1'), 0::bigint, 'signing out everywhere removes all devices');

-- Notification addresses
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000115a1","role":"authenticated"}', true);
select ok(not public.add_event_notification('record', 'r1', 'T', 'B', '/.//evil.example/login'), 'a dot segment before // is refused');
select ok(not public.add_event_notification('record', 'r2', 'T', 'B', '/x/%2E%2e//evil.example'), 'an encoded dot segment is refused');
select ok(public.add_event_notification('record', 'r3', 'T', 'B', '/sport/silownia?data=2026-12-23'), 'an ordinary address is accepted');

select * from finish();
rollback;
