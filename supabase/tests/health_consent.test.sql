begin;
select plan(34);

-- Age and consent to health data. A: withdraws and gives back. B: refuses and loses the data after 30 days. C: not asked.
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000be001', 'hc1@test.pl', '{"display_name":"A"}'),
       ('00000000-0000-0000-0000-0000000be002', 'hc2@test.pl', '{"display_name":"B"}'),
       ('00000000-0000-0000-0000-0000000be003', 'hc3@test.pl', '{"display_name":"C"}');
update public.profiles as p set weight_kg = 72.5, height_cm = 180, modules = array['odzywianie'], timezone = 'UTC'
where p.user_id in ('00000000-0000-0000-0000-0000000be001', '00000000-0000-0000-0000-0000000be002', '00000000-0000-0000-0000-0000000be003');

insert into public.sleep_logs (user_id, date, slept_at, woke_at)
select p.user_id, date '2026-12-01', time '23:00', time '07:00' from public.profiles as p
where p.user_id::text like '00000000-0000-0000-0000-0000000be00%';
insert into public.workout_templates (id, user_id, name)
values ('00000000-0000-0000-0000-0000000bf001', '00000000-0000-0000-0000-0000000be001', 'A'),
       ('00000000-0000-0000-0000-0000000bf002', '00000000-0000-0000-0000-0000000be002', 'B');
insert into public.sport_sessions (id, user_id, type, title, start_local, template_id)
values ('00000000-0000-0000-0000-0000000bf011', '00000000-0000-0000-0000-0000000be001', 'gym', 'A', '2026-12-01 17:00', '00000000-0000-0000-0000-0000000bf001'),
       ('00000000-0000-0000-0000-0000000bf012', '00000000-0000-0000-0000-0000000be002', 'gym', 'B', '2026-12-01 17:00', '00000000-0000-0000-0000-0000000bf002');
insert into public.food_products (id, user_id, name, kcal, protein, fat, carbs)
values ('00000000-0000-0000-0000-0000000bef01', '00000000-0000-0000-0000-0000000be001', 'Owsianka', 370, 13, 7, 60),
       ('00000000-0000-0000-0000-0000000bef02', '00000000-0000-0000-0000-0000000be002', 'Owsianka', 370, 13, 7, 60),
       ('00000000-0000-0000-0000-0000000bef03', '00000000-0000-0000-0000-0000000be003', 'Owsianka', 370, 13, 7, 60);
insert into public.food_entries (user_id, date, meal, product_id, qty, status)
values ('00000000-0000-0000-0000-0000000be001', date '2026-12-02', 'br', '00000000-0000-0000-0000-0000000bef01', 1, 'plan'),
       ('00000000-0000-0000-0000-0000000be002', date '2026-12-02', 'br', '00000000-0000-0000-0000-0000000bef02', 1, 'plan'),
       ('00000000-0000-0000-0000-0000000be003', date '2026-12-02', 'br', '00000000-0000-0000-0000-0000000bef03', 1, 'plan');
insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
values ('00000000-0000-0000-0000-0000000be001', 'sport', 'hc-old', current_date, 'T', 'B', '/sport'),
       ('00000000-0000-0000-0000-0000000be001', 'habit', 'hc-habit', current_date, 'T', 'B', '/nawyki');

select ok(not has_function_privilege('authenticated', 'public.purge_withdrawn_health()', 'execute'), 'a client cannot run the purge');
select ok(not has_table_privilege('authenticated', 'public.health_consents', 'INSERT, UPDATE, DELETE'), 'a client cannot write the log');
select ok(not has_table_privilege('anon', 'public.health_consents', 'SELECT'), 'a guest cannot read the log');
select is((select count(*)::int from cron.job as j where j.jobname = 'rhytm-purge-health'), 1, 'the purge is scheduled');
select is(
  (select count(*)::int from pg_policies as p where p.schemaname = 'public' and p.permissive = 'RESTRICTIVE' and p.policyname like '%_health_consent'),
  11, 'ten tables and notifications are closed by the consent');

-- ---------- Client A ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000be001","role":"authenticated"}', true);

select is((select count(*)::int from public.sport_sessions), 1, 'not asked yet: data is visible');
select throws_ok(
  $$update public.profiles set health_consent = true, health_consent_version = 1 where user_id = '00000000-0000-0000-0000-0000000be001'$$,
  '23514', null, 'no answer without the age');
select throws_ok(
  $$update public.profiles set age_confirmed_at = now(), health_consent = true where user_id = '00000000-0000-0000-0000-0000000be001'$$,
  'P0001', 'health_consent_version_required', 'no answer without the version of the text');
select lives_ok(
  $$update public.profiles set age_confirmed_at = '2000-01-01', health_consent = true, health_consent_version = 1
    where user_id = '00000000-0000-0000-0000-0000000be001'$$, 'age and consent');
select ok((select p.age_confirmed_at = now() and p.health_consent_at = now() from public.profiles as p
  where p.user_id = '00000000-0000-0000-0000-0000000be001'), 'the database sets the dates');
update public.profiles set age_confirmed_at = null, health_consent = null, health_consent_at = '2000-01-01'
where user_id = '00000000-0000-0000-0000-0000000be001';
select ok((select p.age_confirmed_at = now() and p.health_consent and p.health_consent_at = now() from public.profiles as p
  where p.user_id = '00000000-0000-0000-0000-0000000be001'), 'the answers cannot be erased or moved in time');

update public.profiles set health_consent = false, health_consent_version = 1 where user_id = '00000000-0000-0000-0000-0000000be001';
select ok((select p.weight_kg is null and p.height_cm is null from public.profiles as p
  where p.user_id = '00000000-0000-0000-0000-0000000be001'), 'withdrawal: weight and height disappear');
select is(
  (select count(*)::int from public.sport_sessions) + (select count(*)::int from public.workout_templates)
    + (select count(*)::int from public.sleep_logs) + (select count(*)::int from public.food_entries),
  0, 'withdrawal: health data disappears');
select is((select array_agg(n.ref) from public.notifications as n), array['hc-habit'], 'withdrawal: only health notifications disappear');
select throws_ok(
  $$insert into public.sleep_logs (user_id, date, slept_at, woke_at)
    values ('00000000-0000-0000-0000-0000000be001', '2026-12-05', '23:00', '07:00')$$,
  '42501', null, 'without the consent nothing new is saved');
select throws_ok(
  $$update public.profiles set weight_kg = 70 where user_id = '00000000-0000-0000-0000-0000000be001'$$,
  'P0001', 'health_consent_required', 'without the consent the weight is not saved');
select lives_ok(
  $$update public.profiles set display_name = 'A2', health_hold = '{"weight_kg": 200}' where user_id = '00000000-0000-0000-0000-0000000be001'$$,
  'the rest of the profile works');
select is((select (p.health_hold ->> 'weight_kg')::numeric from public.profiles as p
  where p.user_id = '00000000-0000-0000-0000-0000000be001'), 72.5, 'a client cannot change what was put aside');

update public.profiles set health_consent = true, health_consent_version = 1 where user_id = '00000000-0000-0000-0000-0000000be001';
select ok((select p.weight_kg = 72.5 and p.height_cm = 180 and p.health_hold is null from public.profiles as p
  where p.user_id = '00000000-0000-0000-0000-0000000be001'), 'consent again: weight and height come back');
select is(
  (select count(*)::int from public.sport_sessions) + (select count(*)::int from public.sleep_logs) + (select count(*)::int from public.food_entries),
  3, 'consent again: data comes back');
select is((select array_agg(c.granted order by c.granted) from public.health_consents as c), array[false, true, true], 'every answer is in the log');

-- ---------- Client B refuses at once ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000be002","role":"authenticated"}', true);
update public.profiles set age_confirmed_at = now(), health_consent = false, health_consent_version = 1
where user_id = '00000000-0000-0000-0000-0000000be002';
select is((select count(*)::int from public.sport_sessions), 0, 'refusal: data disappears');
select is((select count(*)::int from public.health_consents), 1, 'the log shows only own answers');

-- ---------- Notifications ----------
reset role;
insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
values ('00000000-0000-0000-0000-0000000be001', 'bedtime', 'hc-a', current_date, 'T', 'B', '/nawyki'),
       ('00000000-0000-0000-0000-0000000be002', 'bedtime', 'hc-b', current_date, 'T', 'B', '/nawyki'),
       ('00000000-0000-0000-0000-0000000be002', 'habit', 'hc-b2', current_date, 'T', 'B', '/nawyki');
insert into public.push_log (user_id, kind, ref, for_date)
values ('00000000-0000-0000-0000-0000000be002', 'sport', 'hc-p', current_date);
select is((select array_agg(n.ref order by n.ref) from public.notifications as n where n.ref in ('hc-a', 'hc-b', 'hc-b2')),
  array['hc-a', 'hc-b2'], 'without the consent no health notification is created');
select is((select count(*)::int from public.push_log as l where l.ref = 'hc-p'), 0, 'and no push');
select public.add_module_notifications('2026-12-02 07:31:00+00'::timestamptz, p.user_id)
from public.profiles as p where p.user_id::text like '00000000-0000-0000-0000-0000000be00%';
select is((select count(*)::int from public.notifications as n where n.kind = 'today' and n.user_id = '00000000-0000-0000-0000-0000000be002'),
  0, 'the plan of the day does not count meals without the consent');
select is((select count(*)::int from public.notifications as n where n.kind = 'today' and n.user_id = '00000000-0000-0000-0000-0000000be003'),
  1, 'and counts them for others');

-- ---------- Purge ----------
select is(public.purge_withdrawn_health(), 0, 'nothing is deleted before 30 days');
alter table public.profiles disable trigger profiles_health_consent_guard;
update public.profiles as p set health_consent_at = now() - interval '31 days'
where p.user_id in ('00000000-0000-0000-0000-0000000be001', '00000000-0000-0000-0000-0000000be002');
alter table public.profiles enable trigger profiles_health_consent_guard;
select is(public.purge_withdrawn_health(), 1, 'after 30 days: only the account without the consent');
select is(
  (select count(*)::int from public.sport_sessions as s where s.user_id = '00000000-0000-0000-0000-0000000be002')
    + (select count(*)::int from public.workout_templates as t where t.user_id = '00000000-0000-0000-0000-0000000be002')
    + (select count(*)::int from public.sleep_logs as l where l.user_id = '00000000-0000-0000-0000-0000000be002')
    + (select count(*)::int from public.food_entries as e where e.user_id = '00000000-0000-0000-0000-0000000be002'),
  0, 'its health data is gone');
select ok((select p.health_hold is null and p.health_consent is false from public.profiles as p
  where p.user_id = '00000000-0000-0000-0000-0000000be002'), 'so are the weight and height');
select is((select count(*)::int from public.sport_sessions as s where s.user_id = '00000000-0000-0000-0000-0000000be001'), 1,
  'data of an account with the consent stays');
select is((select count(*)::int from public.sleep_logs as l where l.user_id = '00000000-0000-0000-0000-0000000be003'), 1,
  'data of an account that was not asked stays');
select is(public.purge_withdrawn_health(), 0, 'a second run has nothing to do');

select * from finish();
rollback;
