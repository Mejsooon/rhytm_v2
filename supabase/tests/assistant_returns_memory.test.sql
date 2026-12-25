begin;
select plan(51);

-- A uses the assistant and owns the rows that the tests change; B is a foreign account with one row in every table.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
update public.profiles set assistant_enabled = true where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.assistant_settings (user_id) values ('00000000-0000-0000-0000-00000000000a');

insert into public.assistant_conversations (id, user_id, title) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A talk'),
  ('c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'A second talk'),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B talk');
insert into public.assistant_messages (id, conversation_id, user_id, role, text) values
  ('d0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'assistant', 'A answer'),
  ('d0000000-0000-0000-0000-0000000000a2', 'c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'assistant', 'A second answer');
insert into public.habits (id, user_id, name) values
  ('f0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A habit'),
  ('f0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B habit');
-- 'dropped': a foreign conversation then fails on its key, not on the one open return of a conversation
insert into public.assistant_returns (user_id, conversation_id, kind, text, due_on, state) values
  ('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'agreement', 'B return', current_date + 1, 'dropped');
insert into public.assistant_memories (user_id, text) values ('00000000-0000-0000-0000-00000000000b', 'B memory');
insert into public.assistant_habit_reviews (user_id, habit_id, reviewed_on)
values ('00000000-0000-0000-0000-00000000000b', 'f0000000-0000-0000-0000-00000000000b', current_date);

-- Privileges
select is(
  (select count(*) from pg_class as c where c.relnamespace = 'public'::regnamespace
    and c.relname in ('assistant_returns', 'assistant_memories', 'assistant_habit_reviews') and c.relrowsecurity),
  3::bigint, 'RLS is on for the three tables'
);
create function pg_temp.grants(p_role text) returns text language sql as $$
  select coalesce(string_agg(t.name || ':' || p.name, ' ' order by t.nr, p.nr), '')
  from unnest(array['returns', 'memories', 'habit_reviews']) with ordinality as t (name, nr)
  cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) with ordinality as p (name, nr)
  where has_table_privilege(p_role, 'public.assistant_' || t.name, p.name) $$;
select is(
  pg_temp.grants('authenticated'),
  'returns:SELECT returns:INSERT returns:UPDATE returns:DELETE memories:SELECT memories:INSERT memories:UPDATE memories:DELETE '
  || 'habit_reviews:SELECT habit_reviews:INSERT habit_reviews:UPDATE habit_reviews:DELETE',
  'authenticated has exactly the listed grants'
);
select is(pg_temp.grants('anon'), '', 'anon has no grants');
select ok(has_function_privilege('service_role', 'public.reserve_assistant_return(uuid, uuid)', 'execute'), 'service_role reserves a return');
select ok(not has_function_privilege('anon', 'public.reserve_assistant_return(uuid, uuid)', 'execute'), 'anon does not reserve a return');
select ok(not has_function_privilege('authenticated', 'public.reserve_assistant_return(uuid, uuid)', 'execute'), 'a user does not reserve a return');
select throws_ok(
  $$insert into public.assistant_requests (user_id, kind) values ('00000000-0000-0000-0000-00000000000a', 'other')$$,
  '23514', null, 'only the known kinds of request'
);
select is(
  (select s.returns_on and s.habit_review_on and s.memory_on and s.last_card_on is null
    from public.assistant_settings as s where s.user_id = '00000000-0000-0000-0000-00000000000a'),
  true, 'the three switches start on and no card was prepared'
);

-- A against the data of B
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select is((select count(*) from public.assistant_returns), 0::bigint, 'A does not see the returns of B');
select is((select count(*) from public.assistant_memories), 0::bigint, 'A does not see the memories of B');
select is((select count(*) from public.assistant_habit_reviews), 0::bigint, 'A does not see the reviews of B');
select throws_ok(
  $$insert into public.assistant_returns (user_id, conversation_id, kind, due_on) values ('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'agreement', current_date + 1)$$,
  '42501', null, 'A does not write a return for B'
);
select throws_ok(
  $$insert into public.assistant_memories (user_id, text) values ('00000000-0000-0000-0000-00000000000b', 'planted')$$,
  '42501', null, 'A does not write a memory for B'
);
select throws_ok(
  $$insert into public.assistant_habit_reviews (user_id, habit_id, reviewed_on) values ('00000000-0000-0000-0000-00000000000b', 'f0000000-0000-0000-0000-00000000000b', current_date)$$,
  '42501', null, 'A does not write a review for B'
);
-- Filtered by RLS without an error; the state of B is checked below
select lives_ok($$update public.assistant_returns set text = 'hijacked' where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A updates no return of B');
select lives_ok($$update public.assistant_memories set text = 'hijacked' where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A updates no memory of B');
select lives_ok($$update public.assistant_habit_reviews set skip = true where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A updates no review of B');
select lives_ok($$delete from public.assistant_returns where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A deletes no return of B');
select lives_ok($$delete from public.assistant_memories where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A deletes no memory of B');
select lives_ok($$delete from public.assistant_habit_reviews where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'A deletes no review of B');

-- A with the own data
select lives_ok(
  $$insert into public.assistant_returns (conversation_id, message_id, kind, text, due_on, needs, sources)
    values ('c0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000a', 'agreement', 'Back to the plan', current_date + 1, '{blocks}', '{calendar,sleep}')$$,
  'A writes a return'
);
select throws_ok(
  $$insert into public.assistant_returns (conversation_id, kind, due_on) values ('c0000000-0000-0000-0000-00000000000a', 'agreement', current_date + 2)$$,
  '23505', null, 'a conversation has one open return'
);
select throws_ok(
  $$insert into public.assistant_returns (conversation_id, kind, due_on, state, text) values ('c0000000-0000-0000-0000-00000000000a', 'agreement', current_date + 2, 'done', repeat('a', 201))$$,
  '23514', null, 'a text of a return has 200 characters at most'
);
select throws_ok(
  $$insert into public.assistant_returns (conversation_id, kind, state) values ('c0000000-0000-0000-0000-00000000000a', 'agreement', 'done')$$,
  '23514', null, 'only a return waiting for data has no date'
);
select throws_ok(
  $$insert into public.assistant_returns (conversation_id, kind, state, needs) values ('c0000000-0000-0000-0000-00000000000a', 'data', 'done', '{money}')$$,
  '23514', null, 'a return waits only for nights and blocks'
);
select throws_ok(
  $$insert into public.assistant_returns (conversation_id, kind, due_on, state, sources) values ('c0000000-0000-0000-0000-00000000000a', 'agreement', current_date + 2, 'done', '{passwords}')$$,
  '23514', null, 'a return is made only from the sources of the assistant'
);
select lives_ok(
  $$update public.assistant_returns set state = 'done' where conversation_id = 'c0000000-0000-0000-0000-00000000000a'$$,
  'a closed return makes room for the next one'
);
select lives_ok(
  $$insert into public.assistant_returns (conversation_id, kind, needs) values ('c0000000-0000-0000-0000-00000000000a', 'data', '{nights}')$$,
  'a return waiting for data needs no date'
);
select throws_ok(
  $$update public.assistant_returns set card = jsonb_build_object('x', repeat('a', 8001)) where kind = 'data'$$,
  '23514', null, 'a card has 8000 bytes at most'
);
select throws_ok(
  $$insert into public.assistant_returns (conversation_id, kind, due_on) values ('c0000000-0000-0000-0000-00000000000b', 'agreement', current_date + 1)$$,
  '23503', null, 'a return of A in the conversation of B breaks the composite key'
);
select lives_ok(
  $$insert into public.assistant_memories (conversation_id, message_id, text)
    values ('c0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000a', 'Works on Wednesday mornings')$$,
  'A writes a memory'
);
select throws_ok($$insert into public.assistant_memories (text) values ('')$$, '23514', null, 'a memory is not empty');
select throws_ok($$insert into public.assistant_memories (text) values (repeat('a', 161))$$, '23514', null, 'a memory has 160 characters at most');
select lives_ok(
  $$insert into public.assistant_habit_reviews (habit_id, reviewed_on) values ('f0000000-0000-0000-0000-00000000000a', current_date)$$,
  'A writes a review'
);
select throws_ok(
  $$insert into public.assistant_habit_reviews (habit_id, reviewed_on) values ('f0000000-0000-0000-0000-00000000000a', current_date)$$,
  '23505', null, 'a habit has one review row'
);

reset role;
select is(
  (select count(*) from public.assistant_returns as r where r.user_id = '00000000-0000-0000-0000-00000000000b' and r.text = 'B return')
  + (select count(*) from public.assistant_memories as m where m.user_id = '00000000-0000-0000-0000-00000000000b' and m.text = 'B memory')
  + (select count(*) from public.assistant_habit_reviews as v where v.user_id = '00000000-0000-0000-0000-00000000000b' and not v.skip),
  3::bigint, 'the rows of B are untouched'
);

-- What happens to the rows with their conversation, message and habit
insert into public.assistant_returns (user_id, conversation_id, message_id, kind, due_on)
values ('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-0000000000a2', 'd0000000-0000-0000-0000-0000000000a2', 'agreement', current_date + 1);
delete from public.assistant_messages where id = 'd0000000-0000-0000-0000-0000000000a2';
select is(
  (select count(*) from public.assistant_returns as r where r.conversation_id = 'c0000000-0000-0000-0000-0000000000a2'),
  0::bigint, 'deleting the message deletes the return it made'
);
delete from public.assistant_conversations where id = 'c0000000-0000-0000-0000-00000000000a';
select is(
  (select count(*) from public.assistant_returns as r where r.conversation_id = 'c0000000-0000-0000-0000-00000000000a'),
  0::bigint, 'deleting the conversation deletes its returns'
);
select is(
  (select count(*) from public.assistant_memories as m
    where m.user_id = '00000000-0000-0000-0000-00000000000a' and m.conversation_id is null and m.text = 'Works on Wednesday mornings'),
  1::bigint, 'and keeps the memory without a conversation'
);
delete from public.habits where id = 'f0000000-0000-0000-0000-00000000000a';
select is(
  (select count(*) from public.assistant_habit_reviews as v where v.user_id = '00000000-0000-0000-0000-00000000000a'),
  0::bigint, 'deleting the habit deletes its review'
);

-- The reservation, as the server
create function pg_temp.reserve() returns jsonb language sql as $$
  select public.reserve_assistant_return('00000000-0000-0000-0000-00000000000a', null) $$;
set local role service_role;

select throws_ok(
  $$select public.reserve_assistant_return('00000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000b')$$,
  '23503', null, 'a foreign conversation breaks the composite key'
);
select is(pg_temp.reserve() ->> 'ok', 'true', 'the first preparation of the day starts');
select ok(
  exists (select 1 from public.assistant_requests as r
    where r.user_id = '00000000-0000-0000-0000-00000000000a' and r.kind = 'return' and r.status = 'done'
      and r.cost_usd = 0.1 and r.finished_at is not null),
  'and books 0.10 USD at once, already finished'
);
select is(
  public.reserve_assistant_request('00000000-0000-0000-0000-00000000000a', 'question', null) ->> 'ok',
  'true', 'a question asked meanwhile is not busy'
);
update public.assistant_requests set status = 'done' where user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'question';
select is(pg_temp.reserve(), '{"ok":false,"reason":"today"}'::jsonb, 'the second preparation of the day does not');
update public.assistant_requests set status = 'refunded' where user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'return';
select is(pg_temp.reserve() ->> 'reason', 'today', 'also after the first one was given back');
select is(
  public.reserve_assistant_return('00000000-0000-0000-0000-00000000000b', null) ->> 'reason',
  'disabled', 'an account without the assistant gets nothing'
);

-- A day earlier, so that only the month counts. On the first of the month there is no such moment: the day masks it.
delete from public.assistant_requests where user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'return';
insert into public.assistant_requests (user_id, kind, status, cost_usd, created_at)
values ('00000000-0000-0000-0000-00000000000a', 'return', 'done', 0.9, date_trunc('month', now(), 'Europe/Warsaw'));
select case when date_trunc('day', now(), 'Europe/Warsaw') = date_trunc('month', now(), 'Europe/Warsaw')
  then skip('the first day of the month: today masks the month', 1)
  else is(pg_temp.reserve() ->> 'ok', 'true', 'below 1 USD of the month a return starts') end;
delete from public.assistant_requests where user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'return';
insert into public.assistant_requests (user_id, kind, status, cost_usd, created_at)
values ('00000000-0000-0000-0000-00000000000a', 'return', 'done', 1, date_trunc('month', now(), 'Europe/Warsaw'));
select case when date_trunc('day', now(), 'Europe/Warsaw') = date_trunc('month', now(), 'Europe/Warsaw')
  then skip('the first day of the month: today masks the month', 1)
  else is(pg_temp.reserve() ->> 'reason', 'cost', '1 USD of the month ends the returns') end;

-- The limit of the plan holds for returns too: the free plan has 1 USD of all answers
delete from public.assistant_requests where user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'return';
insert into public.assistant_requests (user_id, kind, status, cost_usd) values ('00000000-0000-0000-0000-00000000000a', 'question', 'done', 1);
select is(pg_temp.reserve() ->> 'reason', 'cost', 'the cost limit of the plan ends them too');
select is(
  (select count(*) from public.assistant_requests as r where r.user_id = '00000000-0000-0000-0000-00000000000a' and r.kind = 'return'),
  0::bigint, 'a refused preparation books nothing'
);

select * from finish();
rollback;
