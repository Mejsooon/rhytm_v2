begin;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
update public.profiles set assistant_enabled = true where user_id = '00000000-0000-0000-0000-00000000000a';

select is(
  (select string_agg(public.assistant_cost_limit(p.name)::text, ' ' order by p.nr)
    from unnest(array['free', 'pro', 'ultra', 'other']) with ordinality as p (name, nr)),
  '1 5 10 0', 'USD a month: 1 on Free, 5 on Pro, 10 on Ultra, 0 on an unknown one'
);
select ok(not has_function_privilege('anon', 'public.assistant_spent(uuid)', 'execute'), 'anon does not read the cost');
select ok(not has_function_privilege('authenticated', 'public.assistant_cost_limit(text)', 'execute'), 'a user does not call the limit');
select ok(not has_function_privilege('authenticated', 'public.reserve_assistant_request(uuid, text, uuid)', 'execute'), 'a user still does not reserve');
select ok(has_function_privilege('service_role', 'public.reserve_assistant_request(uuid, text, uuid)', 'execute'), 'service_role still reserves');

-- A: 0.99 this month, partly in a question that was given back; more in the month before. B: one answer.
insert into public.assistant_requests (user_id, kind, status, cost_usd, created_at) values
  ('00000000-0000-0000-0000-00000000000a', 'question', 'done', 0.49, now()),
  ('00000000-0000-0000-0000-00000000000a', 'question', 'refunded', 0.5, now()),
  ('00000000-0000-0000-0000-00000000000a', 'question', 'done', null, now()),
  ('00000000-0000-0000-0000-00000000000a', 'question', 'done', 5, date_trunc('month', now(), 'Europe/Warsaw') - interval '1 second'),
  ('00000000-0000-0000-0000-00000000000b', 'question', 'done', 2, now());
select throws_ok(
  $$insert into public.assistant_requests (user_id, kind, cost_usd) values ('00000000-0000-0000-0000-00000000000a', 'question', -1)$$,
  '23514', null, 'a cost is never negative'
);

create function pg_temp.reserve() returns jsonb language sql as $$
  select public.reserve_assistant_request('00000000-0000-0000-0000-00000000000a', 'question', null) $$;

-- As the user: reads the own sum, changes nothing
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select is((public.assistant_usage() ->> 'spent')::numeric, 0.99, 'the month counts, with the refunded question and without the month before');
select is((public.assistant_usage() ->> 'question')::integer, 2, 'the questions are counted as before');
select is(public.assistant_spent('00000000-0000-0000-0000-00000000000b'), 0::numeric, 'the cost of another account is not shown');
select throws_ok($$update public.assistant_requests set cost_usd = 0$$, '42501', null, 'a user does not reset the cost');
select throws_ok($$delete from public.assistant_requests$$, '42501', null, 'a user does not delete the rows');

-- As the server
reset role;
set local role service_role;
select is(pg_temp.reserve() ->> 'ok', 'true', 'below the limit the question starts');
update public.assistant_requests set status = 'done', cost_usd = 0.01 where user_id = '00000000-0000-0000-0000-00000000000a' and status = 'reserved';
select is(pg_temp.reserve() - 'spent', '{"ok":false,"reason":"cost"}'::jsonb, 'at the limit the next one does not');
select is((pg_temp.reserve() ->> 'spent')::numeric, 1::numeric, 'and the refusal tells what was used');
select is(
  (select count(*) from public.assistant_requests as r where r.user_id = '00000000-0000-0000-0000-00000000000a' and r.status = 'reserved'),
  0::bigint, 'a refused question leaves no reservation'
);
update public.profiles set plan = 'pro' where user_id = '00000000-0000-0000-0000-00000000000a';
select is(pg_temp.reserve() ->> 'ok', 'true', 'a paid plan has more');
update public.assistant_requests set status = 'done', cost_usd = 4 where user_id = '00000000-0000-0000-0000-00000000000a' and status = 'reserved';
select is(pg_temp.reserve() ->> 'reason', 'cost', 'and an end too');
update public.assistant_requests set created_at = date_trunc('month', now(), 'Europe/Warsaw') - interval '1 second'
where user_id = '00000000-0000-0000-0000-00000000000a';
select is(pg_temp.reserve() ->> 'ok', 'true', 'a new month starts from zero');

select * from finish();
rollback;
