begin;
select plan(4);

-- „Plan na dziś” o 7:30 liczy posiłki tylko z Odżywianiem na koncie.
-- A: ma Odżywianie. B: usunął je, ale zaplanowane posiłki zostały w bazie.
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-00000000bba1', 'p1@test.pl', '{"display_name":"A"}'),
       ('00000000-0000-0000-0000-00000000bbb1', 'p2@test.pl', '{"display_name":"B"}');
update public.profiles as p set timezone = 'Europe/Warsaw', modules = array['odzywianie']
where p.user_id = '00000000-0000-0000-0000-00000000bba1';
update public.profiles as p set timezone = 'Europe/Warsaw', modules = array['nauka']
where p.user_id = '00000000-0000-0000-0000-00000000bbb1';

insert into public.food_products (id, user_id, name, kcal, protein, fat, carbs)
values ('00000000-0000-0000-0000-00000000bba2', '00000000-0000-0000-0000-00000000bba1', 'Owsianka', 370, 13, 7, 60),
       ('00000000-0000-0000-0000-00000000bbb2', '00000000-0000-0000-0000-00000000bbb1', 'Owsianka', 370, 13, 7, 60);
insert into public.food_entries (user_id, date, meal, product_id, qty)
values ('00000000-0000-0000-0000-00000000bba1', '2026-12-03', 'br', '00000000-0000-0000-0000-00000000bba2', 80),
       ('00000000-0000-0000-0000-00000000bbb1', '2026-12-03', 'br', '00000000-0000-0000-0000-00000000bbb2', 80);

select public.add_module_notifications('2026-12-03 06:31+00', '00000000-0000-0000-0000-00000000bba1');
select public.add_module_notifications('2026-12-03 06:31+00', '00000000-0000-0000-0000-00000000bbb1');
select results_eq(
  $$select n.body from public.notifications as n where n.user_id = '00000000-0000-0000-0000-00000000bba1' and n.kind = 'today'$$,
  $$values ('1 posiłek'::text)$$, 'z Odżywianiem posiłek się liczy');
select is((select count(*)::int from public.notifications as n where n.user_id = '00000000-0000-0000-0000-00000000bbb1' and n.kind = 'today'),
  0, 'bez Odżywiania sam zaplanowany posiłek nie daje powiadomienia');

insert into public.blocks (user_id, title, start_local, duration_min, timezone)
values ('00000000-0000-0000-0000-00000000bbb1', 'Praca', '2026-12-03 09:00', 60, 'Europe/Warsaw');
select public.add_module_notifications('2026-12-03 06:32+00', '00000000-0000-0000-0000-00000000bbb1');
select results_eq(
  $$select n.body from public.notifications as n where n.user_id = '00000000-0000-0000-0000-00000000bbb1' and n.kind = 'today'$$,
  $$values ('1 blok'::text)$$, 'bez Odżywiania w planie jest sam blok');

select ok(not has_function_privilege('authenticated', 'public.add_module_notifications(timestamptz, uuid)', 'execute'),
  'klient nadal nie woła crona');

select * from finish();
rollback;
