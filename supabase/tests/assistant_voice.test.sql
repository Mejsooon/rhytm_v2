begin;
select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
update public.profiles set assistant_enabled = true where user_id = '00000000-0000-0000-0000-00000000000a';

select ok(not has_function_privilege('anon', 'public.reserve_assistant_voice(uuid, numeric)', 'execute'), 'anon does not reserve');
select ok(not has_function_privilege('authenticated', 'public.reserve_assistant_voice(uuid, numeric)', 'execute'), 'a user does not reserve');
select ok(has_function_privilege('service_role', 'public.reserve_assistant_voice(uuid, numeric)', 'execute'), 'service_role reserves');
select lives_ok(
  $$insert into public.assistant_requests (user_id, kind, status)
    select '00000000-0000-0000-0000-00000000000b', k.kind, 'done' from unnest(array['question', 'deep', 'plan', 'return', 'voice']) as k (kind)$$,
  'the older kinds are still accepted, next to the new one'
);
select throws_ok(
  $$insert into public.assistant_requests (user_id, kind) values ('00000000-0000-0000-0000-00000000000b', 'other')$$,
  '23514', null, 'an unknown kind is not'
);

create function pg_temp.reserve() returns jsonb language sql as $$
  select public.reserve_assistant_voice('00000000-0000-0000-0000-00000000000a', 0.012) $$;
create function pg_temp.complete() returns void language sql as $$
  update public.assistant_requests set status = 'done' where user_id = '00000000-0000-0000-0000-00000000000a' and status = 'reserved' $$;
set local role service_role;

select is(
  public.reserve_assistant_voice('00000000-0000-0000-0000-00000000000b', 0.012),
  '{"ok":false,"reason":"disabled"}'::jsonb, 'an account without the assistant gets nothing'
);
select is(pg_temp.reserve() ->> 'ok', 'true', 'the first transcription starts');
select ok(
  exists (select 1 from public.assistant_requests as r
    where r.user_id = '00000000-0000-0000-0000-00000000000a' and r.kind = 'voice' and r.status = 'reserved' and r.cost_usd = 0.012),
  'and stores its cost at once'
);
reset role;
select is(public.assistant_spent('00000000-0000-0000-0000-00000000000a'), 0.012, 'which counts for the month');
set local role service_role;
select is(pg_temp.reserve(), '{"ok":false,"reason":"busy"}'::jsonb, 'the second one waits for the first');
update public.assistant_requests set created_at = now() - interval '6 minutes'
where user_id = '00000000-0000-0000-0000-00000000000a' and status = 'reserved';
select is(pg_temp.reserve() ->> 'ok', 'true', 'an abandoned one does not block for ever');
select pg_temp.complete();
reset role;
select is(public.assistant_used('00000000-0000-0000-0000-00000000000a', 'question'), 0, 'a transcription takes no question');
set local role service_role;

-- A question in progress
insert into public.assistant_requests (user_id, kind) values ('00000000-0000-0000-0000-00000000000a', 'question');
select is(pg_temp.reserve() ->> 'ok', 'true', 'a question in progress does not block a transcription');

delete from public.assistant_requests where user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.reserve();
select is(
  public.reserve_assistant_request('00000000-0000-0000-0000-00000000000a', 'question', null) ->> 'ok',
  'true', 'a transcription in progress does not block a question'
);

-- 30 a month on the free plan
delete from public.assistant_requests where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.assistant_requests (user_id, kind, status)
select '00000000-0000-0000-0000-00000000000a', 'voice', 'done' from generate_series(1, 29);
select is(pg_temp.reserve() ->> 'ok', 'true', 'the 30th transcription of the month starts');
select pg_temp.complete();
select is(pg_temp.reserve(), '{"ok":false,"reason":"limit"}'::jsonb, 'the 31st does not');
delete from public.assistant_requests where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.assistant_requests (user_id, kind, status)
select '00000000-0000-0000-0000-00000000000a', 'question', 'done' from generate_series(1, 30);
select is(pg_temp.reserve() ->> 'reason', 'limit', 'nor any after 30 questions');

-- 3 USD a month on the free plan
delete from public.assistant_requests where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.assistant_requests (user_id, kind, status, cost_usd) values ('00000000-0000-0000-0000-00000000000a', 'question', 'done', 2.999);
select is(pg_temp.reserve() ->> 'ok', 'true', 'below 3 USD a transcription starts');
select pg_temp.complete();
select is(pg_temp.reserve(), '{"ok":false,"reason":"cost"}'::jsonb, 'at 3 USD it does not');
select is(
  (select count(*) from public.assistant_requests as r where r.user_id = '00000000-0000-0000-0000-00000000000a' and r.status = 'reserved'),
  0::bigint, 'a refusal leaves no reservation'
);

select * from finish();
rollback;
