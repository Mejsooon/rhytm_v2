begin;
select plan(52);

-- A uses the assistant; B owns one row in every table and A tries to reach them.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
insert into public.assistant_settings (user_id, consented_at, consent_version, read_modules)
values ('00000000-0000-0000-0000-00000000000b', now(), 1, '{money}');
insert into public.assistant_conversations (id, user_id, title)
values ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'B talk');
insert into public.assistant_messages (conversation_id, user_id, role, text)
values ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'user', 'B secret');
insert into public.assistant_requests (user_id, conversation_id, kind)
values ('00000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'question');

-- Privileges
select is(
  (select count(*) from pg_class as c where c.relnamespace = 'public'::regnamespace
    and c.relname in ('assistant_settings', 'assistant_consents', 'assistant_conversations', 'assistant_messages', 'assistant_requests')
    and c.relrowsecurity),
  5::bigint, 'RLS is on for all five tables'
);
create function pg_temp.grants(p_role text) returns text language sql as $$
  select coalesce(string_agg(t.name || ':' || p.name, ' ' order by t.nr, p.nr), '')
  from unnest(array['settings', 'consents', 'conversations', 'messages', 'requests']) with ordinality as t (name, nr)
  cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) with ordinality as p (name, nr)
  where has_table_privilege(p_role, 'public.assistant_' || t.name, p.name) $$;
select is(
  pg_temp.grants('authenticated'),
  'settings:SELECT settings:INSERT settings:UPDATE consents:SELECT '
  || 'conversations:SELECT conversations:INSERT conversations:UPDATE conversations:DELETE '
  || 'messages:SELECT messages:INSERT messages:UPDATE messages:DELETE requests:SELECT',
  'authenticated has exactly the listed grants'
);
select is(pg_temp.grants('anon'), '', 'anon has no grants');
select ok(has_function_privilege('service_role', 'public.reserve_assistant_request(uuid, text, uuid)', 'execute'), 'service_role reserves');
select ok(not has_function_privilege('anon', 'public.reserve_assistant_request(uuid, text, uuid)', 'execute'), 'anon does not reserve');
select ok(not has_function_privilege('anon', 'public.assistant_usage()', 'execute'), 'anon does not read usage');
select is(
  (select string_agg(public.assistant_limit(p.name, k.name)::text, ' ' order by k.nr, p.nr)
    from unnest(array['question', 'deep', 'plan']) with ordinality as k (name, nr)
    cross join unnest(array['free', 'pro', 'ultra']) with ordinality as p (name, nr)),
  '30 300 1000 0 30 100 1 8 30', 'the nine limits'
);
select is(public.assistant_limit('free', 'other'), 0, 'an unknown kind has no requests');

-- A against the data of B
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select is((select count(*) from public.assistant_settings), 0::bigint, 'A does not see the settings of B');
select is((select count(*) from public.assistant_consents), 0::bigint, 'A does not see the consents of B');
select is((select count(*) from public.assistant_conversations), 0::bigint, 'A does not see the conversations of B');
select is((select count(*) from public.assistant_messages), 0::bigint, 'A does not see the messages of B');
select is((select count(*) from public.assistant_requests), 0::bigint, 'A does not see the requests of B');
select is(public.assistant_used('00000000-0000-0000-0000-00000000000b', 'question'), 0, 'A does not read the usage of B');

-- Filtered by RLS without an error; the state of B is checked below
update public.assistant_settings set read_modules = '{}' where user_id = '00000000-0000-0000-0000-00000000000b';
update public.assistant_conversations set title = 'HACK' where id = 'c0000000-0000-0000-0000-00000000000b';
update public.assistant_messages set text = 'HACK' where conversation_id = 'c0000000-0000-0000-0000-00000000000b';
delete from public.assistant_messages where conversation_id = 'c0000000-0000-0000-0000-00000000000b';
delete from public.assistant_conversations where id = 'c0000000-0000-0000-0000-00000000000b';

select throws_ok(
  $$insert into public.assistant_settings (user_id) values ('00000000-0000-0000-0000-00000000000b')$$,
  '42501', null, 'A does not write settings for B'
);
select throws_ok(
  $$insert into public.assistant_conversations (user_id, title) values ('00000000-0000-0000-0000-00000000000b', 'x')$$,
  '42501', null, 'A does not start a conversation for B'
);
select throws_ok(
  $$insert into public.assistant_messages (conversation_id, role, text) values ('c0000000-0000-0000-0000-00000000000b', 'user', 'x')$$,
  '23503', null, 'A does not write into the conversation of B'
);
select throws_ok(
  $$insert into public.assistant_messages (conversation_id, user_id, role, text)
    values ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'user', 'x')$$,
  '42501', null, 'A does not write as B'
);

-- What no user may do, also on their own account
select throws_ok($$update public.profiles set assistant_enabled = true$$, '42501', null, 'a user does not enable the assistant');
select throws_ok($$update public.profiles set plan = 'ultra'$$, '42501', null, 'a user does not set the plan');
select throws_ok(
  $$insert into public.profiles (user_id, assistant_enabled) values ('00000000-0000-0000-0000-00000000000a', true)$$,
  '42501', null, 'a user does not insert a profile'
);
select throws_ok(
  $$insert into public.assistant_requests (user_id, kind) values ('00000000-0000-0000-0000-00000000000a', 'question')$$,
  '42501', null, 'a user does not add requests'
);
select throws_ok($$update public.assistant_requests set status = 'refunded'$$, '42501', null, 'a user does not refund requests');
select throws_ok($$delete from public.assistant_requests$$, '42501', null, 'a user does not delete requests');
select throws_ok(
  $$insert into public.assistant_consents (user_id, read_modules) values ('00000000-0000-0000-0000-00000000000a', '{}')$$,
  '42501', null, 'a user does not add consents'
);
select throws_ok($$update public.assistant_consents set consent_version = 9$$, '42501', null, 'a user does not change consents');
select throws_ok($$delete from public.assistant_consents$$, '42501', null, 'a user does not delete consents');
select throws_ok(
  $$select public.reserve_assistant_request('00000000-0000-0000-0000-00000000000a', 'question', null)$$,
  '42501', null, 'a user does not call reserve'
);

-- The consent log
insert into public.assistant_settings (consented_at, consent_version, read_modules) values (now(), 1, '{calendar}');
select is((select count(*) from public.assistant_consents), 1::bigint, 'the first consent is logged');
update public.assistant_settings set consented_at = now(), consent_version = 1, read_modules = '{calendar}';
select is((select count(*) from public.assistant_consents), 1::bigint, 'saving the same consent adds nothing');
update public.assistant_settings set read_modules = '{calendar,money}';
select is(
  (select string_agg(c.consent_version || ' ' || c.read_modules::text, ' | ' order by cardinality(c.read_modules))
    from public.assistant_consents as c),
  '1 {calendar} | 1 {calendar,money}', 'a change of modules is logged once, with its values'
);
update public.assistant_settings set consented_at = null;
select is(
  (select count(*) from public.assistant_consents as c where c.consented_at is null),
  1::bigint, 'a withdrawal is logged as a withdrawal'
);
select throws_ok($$update public.assistant_settings set read_modules = '{passwords}'$$, '23514', null, 'passwords are not a module to read');
select throws_ok(
  $$insert into public.assistant_conversations (title, sources) values ('x', '{passwords}')$$,
  '23514', null, 'passwords are not a source'
);

-- Own conversation; user_id comes from the session
insert into public.assistant_conversations (id, title, sources)
values ('c0000000-0000-0000-0000-00000000000a', 'A talk', '{calendar,sleep}');
insert into public.assistant_messages (conversation_id, role, text)
values ('c0000000-0000-0000-0000-00000000000a', 'user', 'How did I sleep?');
select is((select count(*) from public.assistant_messages), 1::bigint, 'A writes in their own conversation');

reset role;
select is(
  (select concat_ws(' | ', s.read_modules::text, c.title, m.text, r.status)
    from public.assistant_settings as s
    join public.assistant_conversations as c on c.user_id = s.user_id
    join public.assistant_messages as m on m.user_id = s.user_id
    join public.assistant_requests as r on r.user_id = s.user_id
    where s.user_id = '00000000-0000-0000-0000-00000000000b'),
  '{money} | B talk | B secret | reserved', 'the data of B is unchanged'
);

-- Reservations, as the server makes them. now() stands still in a transaction, so each one is finished before the next.
create function pg_temp.reserve(p_kind text, p_conversation uuid default null) returns jsonb language sql as $$
  select public.reserve_assistant_request('00000000-0000-0000-0000-00000000000a', p_kind, p_conversation) $$;
create function pg_temp.finish_all() returns void language sql as $$
  update public.assistant_requests set status = 'done', finished_at = now()
  where user_id = '00000000-0000-0000-0000-00000000000a' and status = 'reserved' $$;
set local role service_role;

select is(pg_temp.reserve('question'), '{"ok":false,"reason":"disabled"}'::jsonb, 'the assistant is off by default');
update public.profiles set assistant_enabled = true, deletion_requested_at = now()
where user_id = '00000000-0000-0000-0000-00000000000a';
select is(pg_temp.reserve('question'), '{"ok":false,"reason":"disabled"}'::jsonb, 'an account marked for deletion is disabled');
update public.profiles set deletion_requested_at = null where user_id = '00000000-0000-0000-0000-00000000000a';

select throws_ok(
  $$select pg_temp.reserve('question', 'c0000000-0000-0000-0000-00000000000b')$$,
  '23503', null, 'a foreign conversation is an error'
);
select is(
  pg_temp.reserve('question', 'c0000000-0000-0000-0000-00000000000a') - 'id',
  '{"ok":true,"used":1,"max":30}'::jsonb, 'the first question'
);
select is(pg_temp.reserve('question'), '{"ok":false,"reason":"busy"}'::jsonb, 'one answer at a time');
update public.assistant_requests set created_at = now() - interval '5 minutes'
where user_id = '00000000-0000-0000-0000-00000000000a';
select is(pg_temp.reserve('question') ->> 'ok', 'true', 'after 5 minutes an abandoned reservation does not block');

-- 2 requests so far, moved to now() in case the test runs just after midnight on the 1st; 27 more make 29, one of them at
-- the very start of the Warsaw month
select pg_temp.finish_all();
update public.assistant_requests set created_at = now() where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.assistant_requests (user_id, kind, status)
select '00000000-0000-0000-0000-00000000000a', 'question', 'done' from generate_series(1, 26);
insert into public.assistant_requests (user_id, kind, status, created_at)
values ('00000000-0000-0000-0000-00000000000a', 'question', 'done',
  date_trunc('month', now(), 'Europe/Warsaw') - interval '1 second'),
  ('00000000-0000-0000-0000-00000000000a', 'question', 'done', date_trunc('month', now(), 'Europe/Warsaw'));
select is(
  pg_temp.reserve('question') - 'id', '{"ok":true,"used":30,"max":30}'::jsonb,
  'the 30th question passes: last month does not count'
);
select pg_temp.finish_all();
select is(
  pg_temp.reserve('question'), '{"ok":false,"reason":"limit","used":30,"max":30}'::jsonb,
  'the 31st question on Free is over the limit'
);
update public.assistant_requests set status = 'refunded'
where id = (select r.id from public.assistant_requests as r
  where r.user_id = '00000000-0000-0000-0000-00000000000a' and r.conversation_id is null and r.created_at = now() limit 1);
select is(pg_temp.reserve('question') - 'id', '{"ok":true,"used":30,"max":30}'::jsonb, 'a refund frees a slot');
select pg_temp.finish_all();
select is(
  pg_temp.reserve('deep'), '{"ok":false,"reason":"limit","used":0,"max":0}'::jsonb, 'no deep analysis on Free'
);

-- Deleting the conversation does not renew the limit
reset role;
set local role authenticated;
delete from public.assistant_conversations where id = 'c0000000-0000-0000-0000-00000000000a';
select is((select count(*) from public.assistant_messages), 0::bigint, 'the messages go with the conversation');
select is(public.assistant_usage(), '{"question":30,"deep":0,"plan":0,"spent":0}'::jsonb, 'the used questions stay');

-- Ultra
reset role;
select lives_ok(
  $$update public.profiles set plan = 'ultra' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  'an administrator sets Ultra'
);
insert into public.assistant_conversations (id, user_id, title)
values ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'A talk');
insert into public.assistant_messages (conversation_id, user_id, role)
values ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'user');
select is(
  pg_temp.reserve('deep', 'c0000000-0000-0000-0000-00000000000a') - 'id',
  '{"ok":true,"used":1,"max":100}'::jsonb, 'deep analysis on Ultra'
);
set local role authenticated;
select lives_ok(
  $$insert into public.workout_templates (user_id, name)
    select '00000000-0000-0000-0000-00000000000a', 't' || n from generate_series(1, 4) as n$$,
  'Ultra has no module limits'
);

reset role;
select set_config('request.jwt.claims', '', true);
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select count(*) from public.assistant_settings as s where s.user_id = '00000000-0000-0000-0000-00000000000a')
  + (select count(*) from public.assistant_consents as c where c.user_id = '00000000-0000-0000-0000-00000000000a')
  + (select count(*) from public.assistant_conversations as c where c.user_id = '00000000-0000-0000-0000-00000000000a')
  + (select count(*) from public.assistant_messages as m where m.user_id = '00000000-0000-0000-0000-00000000000a')
  + (select count(*) from public.assistant_requests as r where r.user_id = '00000000-0000-0000-0000-00000000000a'),
  0::bigint, 'deleting the account removes the assistant data'
);

select * from finish();
rollback;
