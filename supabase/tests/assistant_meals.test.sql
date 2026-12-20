begin;
select plan(22);

-- A saves a plan; B owns a product and a recipe that A tries to use.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
update public.profiles set plan = 'pro' where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.food_products (id, user_id, name, kcal, protein, fat, carbs) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Rice', 350, 7, 1, 79),
  ('10000000-0000-0000-0000-00000000001a', '00000000-0000-0000-0000-00000000000a', 'Egg', 143, 12, 10, 1),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Foreign', 100, 1, 1, 1);
insert into public.food_recipes (id, user_id, name, meal, time_min) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Foreign', 'lu', 10);

select ok(not has_function_privilege('anon', 'public.save_meal_plan(jsonb, jsonb)', 'execute'), 'anon does not save');
select ok(not has_function_privilege('anon', 'public.undo_meal_plan(uuid[], uuid[])', 'execute'), 'anon does not undo');

create function pg_temp.recipe(p_id text, p_name text, p_product text) returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'name', p_name, 'meal', 'lu', 'time_min', 20, 'items', jsonb_build_array(
    jsonb_build_object('product_id', p_product, 'qty', 100))) $$;
create function pg_temp.meal(p_id text, p_date text, p_recipe text, p_qty numeric default 1.25) returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'date', p_date, 'meal', 'lu', 'recipe_id', p_recipe, 'qty', p_qty) $$;
create function pg_temp.save() returns void language sql as $$
  select public.save_meal_plan(
    jsonb_build_array(
      pg_temp.recipe('30000000-0000-0000-0000-000000000001', 'Bowl', '10000000-0000-0000-0000-00000000000a'),
      pg_temp.recipe('30000000-0000-0000-0000-000000000002', 'Omelette', '10000000-0000-0000-0000-00000000001a')),
    jsonb_build_array(
      pg_temp.meal('40000000-0000-0000-0000-000000000001', '2027-01-11', '30000000-0000-0000-0000-000000000001'),
      pg_temp.meal('40000000-0000-0000-0000-000000000002', '2027-01-12', '30000000-0000-0000-0000-000000000002'))) $$;
create function pg_temp.undo() returns void language sql as $$
  select public.undo_meal_plan(
    array['40000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002']::uuid[],
    array['30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002']::uuid[]) $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- The permission
select lives_ok(
  $$insert into public.assistant_settings (user_id, change_modules) values ('00000000-0000-0000-0000-00000000000a', '{calendar,sport,habits,projects,food}')$$,
  'Food may be changed'
);
select throws_ok(
  $$update public.assistant_settings set change_modules = '{passwords}'$$, '23514', null, 'other modules may not'
);

-- Saving
select lives_ok('select pg_temp.save()', 'saves');
select is((select count(*) from public.food_recipes where deleted_at is null), 2::bigint, 'two recipes');
select is((select count(*) from public.food_recipe_items), 2::bigint, 'with their ingredients');
select is((select string_agg(e.status || ' ' || e.qty, ',') from public.food_entries as e), 'plan 1.25,plan 1.25', 'two planned meals');
select lives_ok('select pg_temp.save()', 'saves again');
select is((select count(*) from public.food_entries), 2::bigint, 'and adds nothing twice');

-- All or nothing, and only own things
select throws_ok(
  $$select public.save_meal_plan(jsonb_build_array(
      pg_temp.recipe('30000000-0000-0000-0000-000000000003', 'Good', '10000000-0000-0000-0000-00000000000a'),
      pg_temp.recipe('30000000-0000-0000-0000-000000000004', 'Bad', '10000000-0000-0000-0000-00000000000b')), '[]')$$,
  'P0002', 'food_product_missing', 'a foreign product is refused'
);
select is((select count(*) from public.food_recipes), 2::bigint, 'together with the good recipe');
select throws_ok(
  $$select public.save_meal_plan('[]', jsonb_build_array(
      pg_temp.meal('40000000-0000-0000-0000-000000000003', '2027-01-13', '20000000-0000-0000-0000-00000000000b')))$$,
  'P0002', 'food_recipe_missing', 'a foreign recipe is refused'
);
select throws_ok(
  $$select public.save_meal_plan(jsonb_build_array(
      pg_temp.recipe('30000000-0000-0000-0000-000000000005', ' bowl ', '10000000-0000-0000-0000-00000000000a')), '[]')$$,
  '23505', null, 'a taken name is refused'
);

-- Undoing: the eaten meal stays, the recipe used elsewhere too
update public.food_entries set status = 'eaten', eaten_at = now(), snap_name = 'Bowl', snap_kcal = 1, snap_protein = 1, snap_fat = 1, snap_carbs = 1
where id = '40000000-0000-0000-0000-000000000001';
insert into public.food_entries (id, date, meal, recipe_id, qty)
values ('40000000-0000-0000-0000-000000000009', '2027-01-20', 'di', '30000000-0000-0000-0000-000000000002', 1);
select lives_ok('select pg_temp.undo()', 'undoes');
select is(
  (select string_agg(right(e.id::text, 1), ',' order by e.id) from public.food_entries as e), '1,9',
  'the eaten meal and the one added by hand stay'
);
select is(
  (select string_agg(r.name, ',') from public.food_recipes as r where r.deleted_at is null), 'Omelette',
  'only the recipe that nothing needs goes to the Trash'
);
select lives_ok('select pg_temp.undo()', 'can be undone again');

-- Saving after undoing
delete from public.food_entries;
select lives_ok('select pg_temp.save()', 'saves after undoing');
select is((select count(*) from public.food_recipes where deleted_at is null), 2::bigint, 'the recipe is back from the Trash');

-- B cannot touch the plan of A
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select lives_ok('select pg_temp.undo()', 'B undoes nothing');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select is((select count(*) from public.food_entries), 2::bigint, 'the plan of A stays');

select * from finish();
rollback;
