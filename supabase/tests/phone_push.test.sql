begin;
select plan(15);

insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000120a1', 'phone-a@test.pl', '{}'), ('00000000-0000-0000-0000-0000000120b1', 'phone-b@test.pl', '{}');
insert into auth.sessions (id, user_id, created_at, updated_at)
values ('00000000-0000-0000-0000-0000000520a1', '00000000-0000-0000-0000-0000000120a1', now(), now()),
       ('00000000-0000-0000-0000-0000000520b1', '00000000-0000-0000-0000-0000000120b1', now(), now());

-- Saving a phone ----------------------------------------------------------------------------------------------------------

select ok(not has_function_privilege('anon', 'public.save_phone_device(text, text)', 'execute'), 'anon saves no phone');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000120a1","session_id":"00000000-0000-0000-0000-0000000520a1","role":"authenticated"}', true);
select isnt(public.save_phone_device('ExponentPushToken[abcdefghij0123456789AB]', 'iPhone'), null, 'a phone is saved');
select isnt(public.save_phone_device('ExponentPushToken[abcdefghij0123456789AB]', 'iPhone'), null, 'and saved again');
select results_eq(
  $$select ps.label, ps.enabled, ps.session_id from public.push_subscriptions as ps$$,
  $$values ('iPhone'::text, true, '00000000-0000-0000-0000-0000000520a1'::uuid)$$, 'it is one device of the session');
select throws_ok($$select public.save_phone_device('https://evil.example/x', 'x')$$, 'P0001', 'invalid device', 'an address is not a phone');
select throws_ok($$select public.save_phone_device('ExponentPushToken[abcdefghij0123456789AB]/x', 'x')$$, 'P0001', 'invalid device', 'nothing after the token');
select throws_ok($$select public.save_push_subscription('ExponentPushToken[abcdefghij0123456789AB]', 'k', 'x', 'x')$$, 'P0001', 'invalid subscription', 'the browser way does not take a phone');

-- The same phone signed in to another account
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000120b1","session_id":"00000000-0000-0000-0000-0000000520b1","role":"authenticated"}', true);
select isnt(public.save_phone_device('ExponentPushToken[abcdefghij0123456789AB]', ''), null, 'the phone moves to the other account');
reset role;
select results_eq(
  $$select ps.user_id, ps.label from public.push_subscriptions as ps where ps.endpoint like 'ExponentPushToken%'$$,
  $$values ('00000000-0000-0000-0000-0000000120b1'::uuid, 'Telefon'::text)$$, 'and leaves the first one');

-- The quiet night, 23:00–07:00 in Warsaw (winter, UTC+1) --------------------------------------------------------------------

-- Without these modules a trigger skips their notifications
update public.profiles as p set timezone = 'Europe/Warsaw', modules = array['pieniadze', 'projekty', 'podroze'] where p.user_id = '00000000-0000-0000-0000-0000000120b1';
insert into public.notification_settings (user_id, habits_enabled, quiet_enabled, quiet_from, quiet_to)
values ('00000000-0000-0000-0000-0000000120b1', true, true, '23:00', '07:00')
on conflict (user_id) do update set habits_enabled = true, quiet_enabled = true, quiet_from = '23:00', quiet_to = '07:00';
insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at, read_at)
values
  ('00000000-0000-0000-0000-0000000120b1', 'ask', 'n0', '2026-12-02', 'Przed nocą', 'b', '/dzis', '2026-12-02 21:30+00', null),
  ('00000000-0000-0000-0000-0000000120b1', 'ask', 'n1', '2026-12-02', 'Jak poszło: Czytanie?', 'b', '/dzis', '2026-12-02 22:30+00', null),
  ('00000000-0000-0000-0000-0000000120b1', 'ask', 'n2', '2026-12-02', 'Przeczytane', 'b', '/dzis', '2026-12-02 22:40+00', now()),
  ('00000000-0000-0000-0000-0000000120b1', 'risk', 'n3', '2026-12-03', 'Projekt zagrożony: P', 'b', '/projekty', '2026-12-03 02:00+00', null),
  ('00000000-0000-0000-0000-0000000120b1', 'limit', 'n4', '2026-12-03', 'Limit przekroczony: L', 'b', '/pieniadze', '2026-12-03 03:00+00', null),
  ('00000000-0000-0000-0000-0000000120b1', 'flight', 'n5', '2026-12-03', 'Wylot', 'b', '/podroze', '2026-12-03 01:00+00', null);
-- Held back shortly before the end of the night, too late to still go out on its own
insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
values ('00000000-0000-0000-0000-0000000120b1', 'block', 'n6', '2026-12-03', 'Za 5 min: Trening', 'b', '/kalendarz', '2026-12-03 05:50+00');
-- The flight went out at night
insert into public.push_log (user_id, kind, ref, for_date) values ('00000000-0000-0000-0000-0000000120b1', 'flight', 'n5', '2026-12-03');

select is((select count(*) from public.claim_due_notifications('2026-12-03 05:59+00') as c where c.kind = 'night'), 0::bigint, 'no summary during the night');
create temp table morning as select * from public.claim_due_notifications('2026-12-03 06:00+00');
select results_eq(
  $$select m.endpoint, m.title, m.body from morning as m where m.kind = 'night'$$,
  $$values ('ExponentPushToken[abcdefghij0123456789AB]'::text, 'Z nocy: 4 powiadomienia'::text, 'Za 5 min: Trening, Limit przekroczony: L i jeszcze 2'::text)$$,
  'one summary of what waited, without what was read, sent or came before the night');
select is((select count(*) from public.claim_due_notifications('2026-12-03 06:01+00') as c where c.kind = 'night'), 0::bigint, 'only once');
select is((select count(*) from public.notifications as n where n.kind = 'night'), 0::bigint, 'it is not on the list in the app');

update public.notifications set read_at = now() where user_id = '00000000-0000-0000-0000-0000000120b1';
select is((select count(*) from public.claim_due_notifications('2026-12-04 06:00+00') as c where c.kind = 'night'), 0::bigint, 'nothing waited, no summary');

-- Signing out removes the phone
delete from auth.sessions as s where s.id = '00000000-0000-0000-0000-0000000520b1';
select is((select count(*) from public.push_subscriptions as ps where ps.endpoint like 'ExponentPushToken%'), 0::bigint, 'signing out removes the phone');

select * from finish();
rollback;
