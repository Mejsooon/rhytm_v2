begin;
select plan(30);

-- A: open. B: the age not confirmed. C: marked for deletion.
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-0000000ac001', 'as1@test.pl'),
       ('00000000-0000-0000-0000-0000000ac002', 'as2@test.pl'),
       ('00000000-0000-0000-0000-0000000ac003', 'as3@test.pl');
update public.profiles as p set age_confirmed_at = now()
where p.user_id in ('00000000-0000-0000-0000-0000000ac001', '00000000-0000-0000-0000-0000000ac003');
update public.profiles as p set deletion_requested_at = now() where p.user_id = '00000000-0000-0000-0000-0000000ac003';
insert into storage.objects (bucket_id, name)
values ('page-icons', '00000000-0000-0000-0000-0000000ac003/i.png');

create function pg_temp.ask(p_user text, p_method text, p_path text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p_user is null then '' else json_build_object('sub', '00000000-0000-0000-0000-0000000ac00' || p_user, 'role', 'authenticated')::text end, true);
  perform set_config('request.method', p_method, true);
  perform set_config('request.path', p_path, true);
  perform public.check_request();
end;
$$;
grant execute on function pg_temp.ask(text, text, text) to anon, authenticated;

select ok((select bool_and(has_function_privilege(r.name, 'public.check_request()', 'execute')) from unnest(array['anon', 'authenticated', 'service_role']) as r (name)),
  'every role of the API may run the check');
select ok(not has_function_privilege('anon', 'public.account_open()', 'execute'), 'a guest has no account to ask about');
select is(
  (select count(*)::int from pg_db_role_setting as s, unnest(s.setconfig) as c (setting)
   where s.setrole = 'authenticator'::regrole and c.setting = 'pgrst.db_pre_request=public.check_request'),
  1, 'PostgREST runs the check');

set local role authenticated;

select lives_ok($$select pg_temp.ask('1', 'POST', '/pages')$$, 'an open account saves');
select lives_ok($$select pg_temp.ask('1', 'POST', '/rpc/create_page')$$, 'an open account runs functions');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('page-icons', '00000000-0000-0000-0000-0000000ac001/i.png')$$, 'an open account uploads');

select throws_ok($$select pg_temp.ask('2', 'POST', '/pages')$$, 'PT403', 'account_closed', 'before the age: no saving');
select throws_ok($$select pg_temp.ask('2', 'POST', '/rpc/create_page')$$, 'PT403', 'account_closed', 'before the age: no functions');
select throws_ok($$select pg_temp.ask('2', 'POST', '/rpc/graphql')$$, 'PT403', 'account_closed', 'before the age: no GraphQL');
select lives_ok($$select pg_temp.ask('2', 'PATCH', '/profiles')$$, 'before the age: it can be confirmed');
select lives_ok($$select pg_temp.ask('2', 'PATCH', '/rest/v1/profiles')$$, 'before the age: also with the prefix of the gateway');
select throws_ok($$update public.profiles set display_name = 'X' where user_id = '00000000-0000-0000-0000-0000000ac002'$$, 'PT403', 'account_closed', 'before the age: the rest of the profile does not change');
select lives_ok($$select pg_temp.ask('2', 'GET', '/pages')$$, 'before the age: the export reads');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-0000000ac002/a.png')$$, '42501', null, 'before the age: no files');

-- With the consent, as the app does it
select pg_temp.ask('2', 'PATCH', '/profiles');
select lives_ok($$update public.profiles set age_confirmed_at = now(), health_consent = false, health_consent_version = 1 where user_id = '00000000-0000-0000-0000-0000000ac002'$$, 'the age is confirmed');
select lives_ok($$update public.profiles set display_name = 'X' where user_id = '00000000-0000-0000-0000-0000000ac002'$$, 'after the age: the profile changes');

select throws_ok($$select pg_temp.ask('3', 'POST', '/pages')$$, 'PT403', 'account_closed', 'marked for deletion: no saving');
select throws_ok($$select pg_temp.ask('3', 'DELETE', '/pages')$$, 'PT403', 'account_closed', 'marked for deletion: no deleting');
select throws_ok($$select pg_temp.ask('3', 'PATCH', '/pages')$$, 'PT403', 'account_closed', 'marked for deletion: no changes');
select throws_ok($$select pg_temp.ask('3', null, null)$$, 'PT403', 'account_closed', 'marked for deletion: an unknown request is refused');
select lives_ok($$select pg_temp.ask('3', 'PATCH', '/profiles')$$, 'marked for deletion: the account can be restored');
select lives_ok($$select pg_temp.ask('3', 'DELETE', '/push_subscriptions')$$, 'marked for deletion: signing out works');
select lives_ok($$select pg_temp.ask('3', 'POST', '/rpc/export_health_data')$$, 'marked for deletion: the export works');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-0000000ac003/a.png')$$, '42501', null, 'marked for deletion: no files');
select is((select count(*)::int from storage.objects as o where o.bucket_id = 'page-icons'), 1, 'marked for deletion: own files are visible');
update storage.objects set name = '00000000-0000-0000-0000-0000000ac003/j.png' where bucket_id = 'page-icons';
select is((select max(o.name) from storage.objects as o where o.bucket_id = 'page-icons'), '00000000-0000-0000-0000-0000000ac003/i.png', 'marked for deletion: files do not change');

select throws_ok($$update public.profiles set avatar_path = '00000000-0000-0000-0000-0000000ac003/a.png' where user_id = '00000000-0000-0000-0000-0000000ac003'$$, 'PT403', 'account_closed', 'marked for deletion: no new photo');
select lives_ok($$update public.profiles set avatar_path = null where user_id = '00000000-0000-0000-0000-0000000ac003'$$, 'marked for deletion: the photo is forgotten');
update public.profiles set deletion_requested_at = null where user_id = '00000000-0000-0000-0000-0000000ac003';
select lives_ok($$select pg_temp.ask('3', 'POST', '/pages')$$, 'a restored account saves again');

reset role;
set local role anon;
select lives_ok($$select pg_temp.ask(null, 'POST', '/rpc/anything')$$, 'a guest is not asked');

reset role;
select * from finish();
rollback;
