begin;
select plan(6);

-- Podróże: sposób dojazdu i trasa przy punkcie planu wracają z „Cofnij” i są tylko właściciela.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
-- Test nie dotyczy limitów planu Free
update public.profiles set plan = 'pro';
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';

create temp table t as
select (public.create_trip(jsonb_build_object('title', 'Lizbona', 'budget', 3000,
  'start_date', current_date + 10, 'end_date', current_date + 14)) ->> 'id')::uuid as id;
insert into public.trip_points (trip_id, day, title, travel, route)
select t.id, 1, 'Belém', 'walk', '{"key": "k", "km": 1.2, "min": 15, "line": "abc"}' from t;

select throws_ok($$update public.trip_points set travel = 'samolot'$$, '23514', null, 'nieznany sposób dojazdu odpada');
select throws_ok($$update public.trip_points set route = jsonb_build_object('line', repeat('a', 200001))$$, '23514', null, 'za duża trasa odpada');

create temp table s as select public.trip_snapshot(t.id) as v from t;
update public.trip_points set travel = 'car', route = null;
select lives_ok($$select public.trip_restore(s.v) from s$$, '„Cofnij” przechodzi');
select is((select p.travel from public.trip_points as p), 'walk', '„Cofnij” przywraca sposób dojazdu');
select is((select p.route ->> 'line' from public.trip_points as p), 'abc', '„Cofnij” przywraca trasę');

set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select is((select count(*)::int from public.trip_points), 0, 'cudzych tras nie widać');

select * from finish();
rollback;
