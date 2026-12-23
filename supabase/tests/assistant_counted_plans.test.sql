begin;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');

set local role service_role;
select lives_ok(
  $$insert into public.assistant_requests (user_id, kind, status, plan_kind, plan_dates) values
    ('00000000-0000-0000-0000-00000000000a', 'plan', 'done', 'run', array['2026-11-23', '2026-11-24']::date[]),
    ('00000000-0000-0000-0000-00000000000b', 'plan', 'done', 'week', array['2026-11-23']::date[]),
    ('00000000-0000-0000-0000-00000000000a', 'plan', 'done', null, null)$$,
  'the server writes down a counted plan, and one without its days stays valid'
);
reset role;
select throws_ok(
  $$insert into public.assistant_requests (user_id, kind, plan_kind, plan_dates) values ('00000000-0000-0000-0000-00000000000a', 'plan', 'other', '{}')$$,
  '23514', null, 'only the known kinds'
);
select throws_ok(
  $$insert into public.assistant_requests (user_id, kind, plan_kind) values ('00000000-0000-0000-0000-00000000000a', 'plan', 'run')$$,
  '23514', null, 'a kind comes with its days'
);
select throws_ok(
  $$insert into public.assistant_requests (user_id, kind, plan_kind, plan_dates) values ('00000000-0000-0000-0000-00000000000a', 'question', 'run', '{}')$$,
  '23514', null, 'a question is no plan'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select is(
  (select array_agg(r.plan_kind) from public.assistant_requests as r where r.plan_kind is not null),
  array['run'], 'a user reads only the own counted plans'
);
select throws_ok(
  $$insert into public.assistant_requests (user_id, kind, plan_kind, plan_dates) values ('00000000-0000-0000-0000-00000000000a', 'plan', 'week', '{}')$$,
  '42501', null, 'a user writes none'
);
select throws_ok($$update public.assistant_requests set plan_dates = '{}'$$, '42501', null, 'a user changes none');
select is((public.assistant_usage() ->> 'plan')::integer, 2, 'the plans are counted as before');

select * from finish();
rollback;
