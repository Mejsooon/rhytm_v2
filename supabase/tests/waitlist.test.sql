begin;
select plan(9);

set local role anon;
select lives_ok($$select public.join_waitlist('  Ala@Example.com ', 'pl')$$, 'a guest joins the list');
select lives_ok($$select public.join_waitlist('ala@example.com', 'en')$$, 'the same address again gives the same answer');
select throws_ok($$select public.join_waitlist('not an address')$$, '23514', null, 'text that is not an address is rejected');
select throws_ok($$select public.join_waitlist(null)$$, '23502', null, 'an empty address is rejected');
select throws_ok($$select * from public.waitlist$$, '42501', null, 'a guest cannot read the list');
select throws_ok($$insert into public.waitlist (email) values ('b@example.com')$$, '42501', null, 'a guest cannot write around the function');

set local role authenticated;
select throws_ok($$select * from public.waitlist$$, '42501', null, 'a signed-in user cannot read the list');

reset role;
select results_eq($$select email, locale from public.waitlist$$, $$values ('ala@example.com', 'pl')$$, 'one clean row, the first language stays');

insert into public.waitlist (email) select 'x' || i || '@example.com' from generate_series(1, 299) as i;
set local role anon;
select throws_ok($$select public.join_waitlist('late@example.com')$$, 'P0001', 'waitlist_busy', 'a flood is stopped');

reset role;
select * from finish();
rollback;
