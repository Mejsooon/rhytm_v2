begin;
select plan(6);

-- A withdrew the consent, B has data of its own
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000bd001', 'he1@test.pl', '{"display_name":"A"}'),
       ('00000000-0000-0000-0000-0000000bd002', 'he2@test.pl', '{"display_name":"B"}');
insert into public.sleep_logs (user_id, date, slept_at, woke_at)
values ('00000000-0000-0000-0000-0000000bd001', date '2026-12-01', time '23:00', time '07:00'),
       ('00000000-0000-0000-0000-0000000bd002', date '2026-12-01', time '22:00', time '06:00');
update public.profiles as p set age_confirmed_at = now(), health_consent = false, health_consent_version = 1
where p.user_id = '00000000-0000-0000-0000-0000000bd001';

select ok(not has_function_privilege('anon', 'public.export_health_data()', 'execute'), 'not for a signed-out client');
-- Every table hidden by a policy has to be in the export
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000bd001","role":"authenticated"}';
select is(
  (select array_agg(k.key order by k.key collate "C") from jsonb_object_keys(public.export_health_data()) as k(key)),
  (select array_agg(p.tablename::text order by p.tablename::text collate "C") from pg_policies as p
    where p.schemaname = 'public' and p.policyname = p.tablename || '_health_consent' and p.tablename <> 'notifications'),
  'the same tables as the ones closed without the consent');

set local role authenticated;
select is((select count(*)::int from public.sleep_logs), 0, 'without the consent the table is closed');
select is(jsonb_array_length(public.export_health_data() -> 'sleep_logs'), 1, 'the export has the own night and nobody else''s');
select is(public.export_health_data() -> 'sleep_logs' -> 0 ->> 'user_id', '00000000-0000-0000-0000-0000000bd001', 'it is the own one');
select is(public.export_health_data() -> 'food_entries', '[]'::jsonb, 'an empty table is an empty list');

select * from finish();
rollback;
