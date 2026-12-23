begin;
select plan(24);

-- A: ordinary account, B: account at the limits, C: account whose data makes the shared query fail
insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-0000000112a1', 'limits-a@test.pl', '{"display_name":"A"}'),
  ('00000000-0000-0000-0000-0000000112b1', 'limits-b@test.pl', '{"display_name":"B"}'),
  ('00000000-0000-0000-0000-0000000112c1', 'limits-c@test.pl', '{"display_name":"C"}');
update public.profiles set timezone = 'UTC' where user_id::text like '00000000-0000-0000-0000-0000000112__';
insert into public.notification_settings (user_id, before_block_min)
select p.user_id, 5 from public.profiles as p where p.user_id::text like '00000000-0000-0000-0000-0000000112__'
on conflict (user_id) do update set before_block_min = 5, quiet_enabled = false;
-- Kinds that depend on the time of day would change the counts below
update public.notification_settings set today_enabled = false, ask_enabled = false
where user_id::text like '00000000-0000-0000-0000-0000000112__';
insert into public.blocks (id, user_id, title, start_local, duration_min, timezone, recurrence, remind)
values ('11200000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000112c1', 'Block', '2026-01-01 12:00', 60,
  'UTC', '{"freq":"daily"}', true);

-- Value ranges, written as the signed-in user
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000112c1","role":"authenticated"}', true);
select throws_ok($$update public.notification_settings set renewal_hour = -2147483648$$, '23514', null, 'hour below the range');
select throws_ok($$update public.notification_settings set renewal_hour = 24$$, '23514', null, 'hour above the range');
select throws_ok($$update public.notification_settings set renewal_days_before = 2147483647$$, '23514', null, 'days above the range');
select throws_ok($$update public.notification_settings set renewal_days_before = -1$$, '23514', null, 'days below the range');
select lives_ok($$update public.notification_settings set renewal_hour = 23, renewal_days_before = 30$$, 'range ends are allowed');
select throws_ok(
  $$insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local)
    values ('11200000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000112c1', current_date, 'modified', '4714-11-24 00:00 BC')$$,
  '23514', null, 'start far in the past');
select throws_ok(
  $$insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local)
    values ('11200000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000112c1', current_date, 'modified', 'infinity')$$,
  '23514', null, 'infinite start');
select throws_ok(
  $$insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_duration_min)
    values ('11200000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000112c1', current_date, 'modified', 2147483647)$$,
  '23514', null, 'duration above the range');
select lives_ok(
  $$insert into public.block_exceptions (block_id, user_id, occurrence_date, kind)
    values ('11200000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000112c1', current_date + 5, 'modified')$$,
  'a change without a new time is allowed');

-- Devices: the eleventh replaces the one used longest ago
reset role;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, label, last_seen_at)
select '00000000-0000-0000-0000-0000000112b1', 'https://fcm.googleapis.com/fcm/send/b' || n, 'k', 'x', 'Chrome',
  now() - make_interval(days => n)
from generate_series(1, 10) as g (n);
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, label)
values ('00000000-0000-0000-0000-0000000112a1', 'https://fcm.googleapis.com/fcm/send/limits-a', 'k', 'x', 'Chrome');
insert into auth.sessions (id, user_id, created_at, updated_at)
values ('00000000-0000-0000-0000-0000000512b1', '00000000-0000-0000-0000-0000000112b1', now(), now());
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000112b1","session_id":"00000000-0000-0000-0000-0000000512b1","role":"authenticated"}', true);
select isnt(public.save_push_subscription('https://fcm.googleapis.com/fcm/send/b-new', 'k', 'x', 'Chrome'), null, 'a new device is saved');
select is((select count(*)::int from public.push_subscriptions), 10, 'ten devices stay');
select is((select count(*)::int from public.push_subscriptions where endpoint like '%/b10'), 0, 'the oldest device is gone');
select is((select count(*)::int from public.push_subscriptions where endpoint like '%/b-new'), 1, 'the new device is on the list');

-- Records and streaks: 100 in 24 hours
select is(
  (select count(*)::int from generate_series(1, 105) as g (n)
   where public.add_event_notification('record', 'r:' || n, repeat('t', 200), 'b', '/sport')),
  100, 'the limit of records in 24 hours');
reset role;
update public.notifications set created_at = now() - interval '25 hours' where user_id = '00000000-0000-0000-0000-0000000112b1';
set local role authenticated;
select is(public.add_event_notification('record', 'r:next', 't', 'b', '/sport'), true, 'older records do not count');
reset role;
delete from public.notifications where user_id = '00000000-0000-0000-0000-0000000112b1';

-- Sending: C's data makes the shared query fail (possible here only without the constraint)
alter table public.block_exceptions drop constraint block_exceptions_new_start_local_check;
insert into public.block_exceptions (block_id, user_id, occurrence_date, kind, new_start_local)
values ('11200000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000112c1',
  (now() at time zone 'UTC')::date, 'modified', '4714-11-24 00:00 BC');
insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
values ('00000000-0000-0000-0000-0000000112a1', 'record', 'limits-a:1', current_date, 't', repeat('b', 5000), '/sport');
-- B: 60 notifications on 10 devices
insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
select '00000000-0000-0000-0000-0000000112b1', 'record', 'limits-b:' || n, current_date, 't', 'b', '/sport'
from generate_series(1, 60) as g (n);

select throws_ok($$select * from public.claim_due_notifications(now())$$, '22008', null, 'the shared query fails');
select is((select count(*)::int from public.claim_due_notifications(now(), false, '00000000-0000-0000-0000-0000000112a1')), 0,
  'one account can be asked for alone');

select vault.create_secret('test-secret', 'rhytm_cron_secret');
select vault.create_secret('http://localhost:1', 'rhytm_app_url');
create temp table queue_before as select coalesce(max(q.id), 0) as id from net.http_request_queue as q;
select is(public.dispatch_notifications(), 501, 'A gets 1, B at most 50 on each of 10 devices');
create temp table sent as
  select r.item, q.id as request
  from net.http_request_queue as q
  cross join lateral jsonb_array_elements(convert_from(q.body, 'UTF8')::jsonb -> 'notifications') as r (item)
  where q.id > (select b.id from queue_before as b);
select is((select count(distinct s.request)::int from sent as s), 6, 'six requests');
select is((select max(c.n)::int from (select count(*) as n from sent as s group by s.request) as c), 100, 'at most 100 in a request');
select is((select length(s.item ->> 'body') from sent as s where s.item ->> 'endpoint' like '%/limits-a'), 1000,
  'A gets its notification, with the text cut');
select is((select max(c.n)::int from (select count(*) as n from sent as s group by s.item ->> 'endpoint') as c), 50, 'at most 50 per device');
select is((select count(*)::int from public.push_log where user_id = '00000000-0000-0000-0000-0000000112b1'), 60, 'all are marked as handled');
select is(public.dispatch_notifications(), 0, 'nothing goes out twice');

select * from finish();
rollback;
