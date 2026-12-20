begin;
select plan(3);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@test.pl');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.assistant_settings (user_id, change_modules) values ('00000000-0000-0000-0000-00000000000a', '{calendar,sport,habits,projects,food,money,learn,travel}')$$,
  'all eight modules may be changed'
);
select throws_ok($$update public.assistant_settings set change_modules = '{passwords}'$$, '23514', null, 'passwords may not');
select throws_ok(
  $$update public.assistant_settings set change_modules = '{money,money,money,money,money,money,money,money,money}'$$,
  '23514', null, 'the list has an end'
);

select * from finish();
rollback;
