begin;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
update public.profiles set plan = 'pro', assistant_enabled = true
where user_id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');

-- Limits and privileges
select is(
  (select string_agg(public.assistant_limit(p.name, 'deep')::text, ' ' order by p.nr)
    from unnest(array['free', 'pro', 'ultra']) with ordinality as p (name, nr)),
  '0 30 100', 'stronger answers: none on Free, 30 on Pro, 100 on Ultra'
);
select ok(has_function_privilege('service_role', 'public.upgrade_assistant_request(uuid, uuid)', 'execute'), 'service_role upgrades');
select ok(not has_function_privilege('authenticated', 'public.upgrade_assistant_request(uuid, uuid)', 'execute'), 'a user does not upgrade');
select ok(not has_function_privilege('anon', 'public.upgrade_assistant_request(uuid, uuid)', 'execute'), 'anon does not upgrade');
select ok(not has_function_privilege('authenticated', 'public.log_assistant_consent()', 'execute'), 'a user does not write the log');

-- Moving a reservation to the other counter
insert into public.assistant_requests (id, user_id, kind, status) values
  ('f0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'question', 'reserved'),
  ('f0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'question', 'reserved'),
  ('f0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'question', 'done'),
  ('f0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'plan', 'reserved');
create function pg_temp.upgrade(p_nr integer) returns jsonb language sql as $$
  select public.upgrade_assistant_request('00000000-0000-0000-0000-00000000000a', ('f0000000-0000-0000-0000-00000000000' || p_nr)::uuid) $$;
create function pg_temp.kind(p_nr integer) returns text language sql as $$
  select r.kind from public.assistant_requests as r where r.id = ('f0000000-0000-0000-0000-00000000000' || p_nr)::uuid $$;
create function pg_temp.used() returns text language sql as $$
  select public.assistant_used('00000000-0000-0000-0000-00000000000a', 'question') || ' ' || public.assistant_used('00000000-0000-0000-0000-00000000000a', 'deep') $$;

select is(pg_temp.used(), '2 0', 'two questions before');
select is(pg_temp.upgrade(1), '{"ok":true,"used":1,"max":30}'::jsonb, 'a reserved question becomes a stronger one');
select is(pg_temp.kind(1), 'deep', 'its kind is changed');
select is(pg_temp.used(), '1 1', 'it left one counter for the other');
select is(pg_temp.upgrade(1), '{"ok":true,"used":1,"max":30}'::jsonb, 'again: the same answer');
select is(pg_temp.used(), '1 1', 'and it is not counted twice');
select is(pg_temp.upgrade(2), '{"ok":false}'::jsonb, 'not the request of another account');
select is(pg_temp.kind(2), 'question', 'which stays as it was');
select is(pg_temp.upgrade(3), '{"ok":false}'::jsonb, 'not a finished one');
select is(pg_temp.upgrade(4), '{"ok":false}'::jsonb, 'not a plan');

-- The last one of the month
update public.assistant_requests set status = 'done' where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.assistant_requests (user_id, kind, status)
select '00000000-0000-0000-0000-00000000000a', 'deep', 'done' from generate_series(1, 29);
insert into public.assistant_requests (id, user_id, kind, status) values
  ('f0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000a', 'question', 'reserved');
select is(pg_temp.upgrade(5), '{"ok":false}'::jsonb, 'no stronger answer is left');
select is(pg_temp.kind(5), 'question', 'so it stays an ordinary question');
update public.profiles set plan = 'free' where user_id = '00000000-0000-0000-0000-00000000000b';
select is(
  public.upgrade_assistant_request('00000000-0000-0000-0000-00000000000b', 'f0000000-0000-0000-0000-000000000002'),
  '{"ok":false}'::jsonb, 'none on Free'
);

-- The consent for the web and the form of address, as a user
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
insert into public.assistant_settings (consented_at, consent_version, read_modules) values (now(), 1, '{calendar}');
select is((select s.web_search from public.assistant_settings as s), false, 'the web is off by default');
select is((select c.web_search from public.assistant_consents as c), false, 'and the log says so');
update public.assistant_settings set web_search = true;
select is(
  (select string_agg(c.web_search::text, ' ' order by c.web_search) from public.assistant_consents as c),
  'false true', 'switching it on is logged once'
);
update public.assistant_settings set web_search = true;
select is((select count(*) from public.assistant_consents), 2::bigint, 'saving the same adds nothing');
select is((select p.address_form from public.profiles as p), 'neutral', 'the form of address is neutral by default');
select lives_ok($$update public.profiles set address_form = 'f'$$, 'a user chooses the form');
select throws_ok($$update public.profiles set address_form = 'x'$$, '23514', null, 'only the three forms');
select throws_ok($$update public.profiles set address_form = null$$, '23502', null, 'never empty');
select is((select p.address_form from public.profiles as p), 'f', 'the choice stays');

select * from finish();
rollback;
