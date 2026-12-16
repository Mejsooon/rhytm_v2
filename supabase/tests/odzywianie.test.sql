begin;
select plan(46);

-- Odżywianie: uprawnienia, RLS, zapis talerza i przepisu, Kosz oraz jednorazowe przeliczenie kcal w Sporcie.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
-- Test nie dotyczy limitów planu Free
update public.profiles set plan = 'pro';

create function pg_temp.pozycja(p_id uuid, p jsonb)
returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'date', '2026-12-14', 'meal', 'lu', 'position', 0, 'qty', 1, 'status', 'plan') || p;
$$;

-- Uprawnienia
select is(
  (select count(*) from unnest(array['food_goals', 'food_products', 'food_recipes', 'food_recipe_items', 'food_entries', 'food_shopping']) as n (tabela)
   where has_table_privilege('authenticated', 'public.' || n.tabela, 'select, insert, update, delete')),
  6::bigint, 'authenticated ma pełny dostęp do sześciu tabel');
select is(
  (select count(*) from unnest(array['food_goals', 'food_products', 'food_recipes', 'food_recipe_items', 'food_entries', 'food_shopping']) as n (tabela)
   where has_table_privilege('anon', 'public.' || n.tabela, 'select')),
  0::bigint, 'anon nie czyta żadnej');
select results_eq(
  $$select count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')),
           count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))
    from pg_catalog.pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'food_apply_entries', 'save_food_recipe', 'delete_food_recipe', 'undo_delete_food_recipe', 'delete_food_product')$$,
  $$values (5::bigint, 0::bigint)$$, 'pięć funkcji wykonuje authenticated, a anon żadnej');
select is(has_function_privilege('authenticated', 'public.sport_kcal_ponad_spoczynek()', 'execute'), false,
  'authenticated nie przelicza kcal');

-- Konto B: produkt i przepis, których A nie może użyć
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
insert into public.food_products (id, name, kcal, protein, fat, carbs)
values ('b0000000-0000-0000-0000-000000000001', 'Ryż B', 352, 7, 0.6, 79);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
insert into public.food_products (id, library_key, name, unit, kcal, protein, fat, carbs, measure, measure_weight, aisle) values
  ('a0000000-0000-0000-0000-000000000001', 'banan', 'Banan', 'g', 89, 1.1, 0.3, 22.8, 'szt.', 120, 'warzywa'),
  ('a0000000-0000-0000-0000-000000000002', 'ryz', 'Ryż jaśminowy', 'g', 352, 7, 0.6, 79, null, null, 'zboza'),
  ('a0000000-0000-0000-0000-000000000003', null, 'Twaróg', 'g', 133, 18, 4.7, 3.7, null, null, 'nabial');
select is((select count(*) from public.food_products), 3::bigint, 'A widzi tylko swoje produkty');

-- Produkty: ograniczenia
select throws_ok($$insert into public.food_products (name, kcal, protein, fat, carbs) values (' banan ', 1, 1, 1, 1)$$,
  '23505', null, 'nazwa bez względu na wielkość liter i spacje jest jedna');
select throws_ok($$insert into public.food_products (library_key, name, kcal, protein, fat, carbs) values ('banan', 'Inny', 1, 1, 1, 1)$$,
  '23505', null, 'produkt z biblioteki wchodzi raz');
select throws_ok($$insert into public.food_products (name, kcal, protein, fat, carbs, measure) values ('X', 1, 1, 1, 1, 'szt.')$$,
  '23514', null, 'miara bez wagi');
select throws_ok($$insert into public.food_products (name, kcal, protein, fat, carbs) values ('X', 901, 1, 1, 1)$$,
  '23514', null, 'kcal ponad 900');
select throws_ok(
  $$insert into public.food_products (user_id, name, kcal, protein, fat, carbs) values ('00000000-0000-0000-0000-00000000000b', 'X', 1, 1, 1, 1)$$,
  '42501', null, 'A nie doda produktu na konto B');

-- Cele
select lives_ok($$insert into public.food_goals (valid_from, base_kcal, goal, protein_g, fat_g) values ('2026-12-01', 2400, 'keep', 130, 70)$$, 'cele');
select throws_ok($$insert into public.food_goals (valid_from, own) values ('2026-12-02', true)$$, '23514', null, 'własne makro bez liczb');

-- Przepis
select set_config('test.przepis', public.save_food_recipe(null,
  '{"name":"Ryż z bananem","meal":"lu","time_min":20,"servings":2,"steps":["Ugotuj ryż.","Dodaj banana."]}',
  '[{"product_id":"a0000000-0000-0000-0000-000000000002","qty":160},{"product_id":"a0000000-0000-0000-0000-000000000001","qty":1,"in_measure":true}]')::text, true);
select results_eq(
  $$select r.name, r.servings::int, cardinality(r.steps), (select array_agg(i.qty order by i.position) from public.food_recipe_items as i where i.recipe_id = r.id)
    from public.food_recipes as r$$,
  $$values ('Ryż z bananem'::text, 2, 2, array[160, 1]::numeric[])$$, 'przepis ze składnikami w kolejności');
select lives_ok(
  $$select public.save_food_recipe(current_setting('test.przepis')::uuid,
    '{"name":"Ryż z bananem","meal":"sn","time_min":15,"servings":1,"steps":[]}',
    '[{"product_id":"a0000000-0000-0000-0000-000000000002","qty":80}]')$$, 'zmiana przepisu');
select results_eq(
  $$select r.meal, (select count(*) from public.food_recipe_items as i) from public.food_recipes as r$$,
  $$values ('sn'::text, 1::bigint)$$, 'stare składniki znikają');
select throws_ok(
  $$select public.save_food_recipe(null, '{"name":"Zły","meal":"lu","time_min":5,"servings":1}', '[{"product_id":"b0000000-0000-0000-0000-000000000001","qty":10}]')$$,
  'P0002', 'food_product_missing', 'cudzy produkt w przepisie');
select throws_ok($$select public.save_food_recipe(null, '{"name":"Pusty","meal":"lu","time_min":5,"servings":1}', '[]')$$,
  '22023', 'food_items_required', 'przepis bez składników');
select is((select count(*) from public.food_recipes), 1::bigint, 'nieudany zapis nie zostawia przepisu');

-- Talerz
select results_eq(
  $$select w -> 'before', jsonb_array_length(w -> 'added') from public.food_apply_entries(jsonb_build_array(
      pg_temp.pozycja('a1000000-0000-0000-0000-000000000001', jsonb_build_object('recipe_id', current_setting('test.przepis'))),
      pg_temp.pozycja('a1000000-0000-0000-0000-000000000002', '{"product_id":"a0000000-0000-0000-0000-000000000003","qty":200,"position":1}')
    ), '{}') as w$$,
  $$values ('[]'::jsonb, 2)$$, 'dodanie dwóch pozycji');
select set_config('test.zjedz', public.food_apply_entries(jsonb_build_array(
  pg_temp.pozycja('a1000000-0000-0000-0000-000000000001', jsonb_build_object('recipe_id', current_setting('test.przepis'), 'status', 'eaten',
    'eaten_at', '2026-12-14T12:00:00Z', 'snap_name', 'Ryż z bananem', 'snap_kcal', 282, 'snap_protein', 6, 'snap_fat', 1, 'snap_carbs', 63))
), '{a1000000-0000-0000-0000-000000000002}')::text, true);
select results_eq($$select e.status, e.snap_kcal::int from public.food_entries as e$$, $$values ('eaten'::text, 282)$$,
  'zjedzone z migawką, a druga pozycja usunięta tym samym zapisem');
select is(jsonb_array_length(current_setting('test.zjedz')::jsonb -> 'before'), 2, 'zwraca oba wiersze sprzed zmiany');
select lives_ok($$select public.food_apply_entries(current_setting('test.zjedz')::jsonb -> 'before', '{}')$$, 'cofnięcie');
select results_eq($$select e.status, e.qty::int, e.snap_name from public.food_entries as e order by e.position$$,
  $$values ('plan'::text, 1, null::text), ('plan', 200, null)$$, 'cofnięcie oddaje dokładnie obie pozycje');
select throws_ok(
  $$select public.food_apply_entries(jsonb_build_array(
      pg_temp.pozycja('a1000000-0000-0000-0000-000000000003', '{"product_id":"a0000000-0000-0000-0000-000000000001"}'),
      pg_temp.pozycja('a1000000-0000-0000-0000-000000000004', '{"product_id":"a0000000-0000-0000-0000-000000000001","status":"eaten","eaten_at":"2026-12-14T12:00:00Z"}')
    ), '{a1000000-0000-0000-0000-000000000001}')$$,
  '23514', null, 'zjedzone bez migawki');
select is((select count(*) from public.food_entries), 2::bigint, 'zły zapis niczego nie dodał ani nie usunął');
select throws_ok(
  $$select public.food_apply_entries(jsonb_build_array(pg_temp.pozycja('a1000000-0000-0000-0000-000000000003', '{"product_id":"b0000000-0000-0000-0000-000000000001"}')), '{}')$$,
  '23503', null, 'cudzy produkt na talerzu');

-- B nie rusza pozycji A
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select lives_ok($$select public.food_apply_entries('[]', '{a1000000-0000-0000-0000-000000000001}')$$, 'usunięcie cudzej pozycji nic nie robi');
select throws_ok(
  $$select public.food_apply_entries(jsonb_build_array(pg_temp.pozycja('a1000000-0000-0000-0000-000000000001', '{"product_id":"b0000000-0000-0000-0000-000000000001"}')), '{}')$$,
  '42501', null, 'nadpisanie cudzej pozycji');
select throws_ok($$select public.delete_food_recipe(current_setting('test.przepis')::uuid, '2026-12-14')$$, 'P0002', 'food_recipe_missing', 'cudzy przepis');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select is((select count(*) from public.food_entries), 2::bigint, 'pozycje A nietknięte');

-- Produkt używany w przepisie albo planie zostaje
select throws_ok($$select public.delete_food_product('a0000000-0000-0000-0000-000000000002')$$, '23503', 'food_product_used', 'produkt z przepisu');
select throws_ok($$select public.delete_food_product('a0000000-0000-0000-0000-000000000003')$$, '23503', 'food_product_used', 'produkt z planu');
select lives_ok($$select public.delete_food_product('a0000000-0000-0000-0000-000000000001')$$, 'nieużywany do Kosza');

-- Produkt z samą pominiętą pozycją: do Kosza i na zawsze, pozycja znika razem z nim
insert into public.food_products (id, name, kcal, protein, fat, carbs) values ('a0000000-0000-0000-0000-000000000009', 'Pominięty', 1, 1, 1, 1);
insert into public.food_entries (id, date, meal, product_id, qty, status)
values ('a1000000-0000-0000-0000-000000000009', '2026-12-13', 'sn', 'a0000000-0000-0000-0000-000000000009', 10, 'skipped');
select lives_ok($$select public.delete_food_product('a0000000-0000-0000-0000-000000000009')$$, 'pominięty do Kosza');
select lives_ok($$delete from public.food_products as p where p.id = 'a0000000-0000-0000-0000-000000000009'$$, 'i usunięty na zawsze');
select is((select count(*) from public.food_entries as e where e.id = 'a1000000-0000-0000-0000-000000000009'), 0::bigint, 'bez osieroconej pozycji');

-- Usunięcie przepisu zabiera niezjedzone pozycje od podanego dnia
select lives_ok(
  $$select public.food_apply_entries(jsonb_build_array(
      pg_temp.pozycja('a1000000-0000-0000-0000-000000000005', jsonb_build_object('recipe_id', current_setting('test.przepis'), 'date', '2026-12-12')),
      pg_temp.pozycja('a1000000-0000-0000-0000-000000000006', jsonb_build_object('recipe_id', current_setting('test.przepis'), 'date', '2026-12-14', 'status', 'eaten',
        'eaten_at', '2026-12-14T12:00:00Z', 'snap_name', 'Ryż', 'snap_kcal', 282, 'snap_protein', 6, 'snap_fat', 1, 'snap_carbs', 63))
    ), '{}')$$, 'pozycja z przedwczoraj i zjedzona dziś');
select set_config('test.usun', public.delete_food_recipe(current_setting('test.przepis')::uuid, '2026-12-14')::text, true);
select results_eq($$select array_agg(right(e.id::text, 1) order by e.id) from public.food_entries as e where e.recipe_id is not null$$,
  $$values (array['5', '6'])$$, 'zostaje miniona i zjedzona');
select lives_ok($$select public.undo_delete_food_recipe(current_setting('test.przepis')::uuid, current_setting('test.usun')::jsonb)$$, 'cofnięcie usunięcia');
select results_eq(
  $$select (select r.deleted_at is null from public.food_recipes as r), (select count(*) from public.food_entries as e where e.recipe_id is not null)$$,
  $$values (true, 3::bigint)$$, 'przepis i pozycja wracają');

-- Kosz po 30 dniach: przepis, potem jego produkt; zjedzone zostaje
select public.delete_food_recipe(current_setting('test.przepis')::uuid, '2026-12-14');
reset role;
update public.food_recipes as r set deleted_at = now() - interval '31 days' where r.deleted_at is not null;
update public.food_products as p set deleted_at = now() - interval '31 days' where p.name in ('Ryż jaśminowy', 'Twaróg');
select lives_ok($$select public.purge_trash()$$, 'purge_trash');
select results_eq(
  $$select (select count(*) from public.food_recipes), (select count(*) from public.food_recipe_items),
      (select array_agg(p.name order by p.name) from public.food_products as p where p.user_id = '00000000-0000-0000-0000-00000000000a'),
      (select array_agg(right(e.id::text, 1) order by e.id) from public.food_entries as e)$$,
  $$values (0::bigint, 0::bigint, array['Banan', 'Twaróg'], array['2', '6'])$$,
  'znikają przepis, jego składnik i niezjedzona pozycja; produkt z planu i zjedzone zostają');

-- Kcal w Sporcie: stare liczby zamieniają się na „ponad spoczynek”
update public.profiles as p set weight_kg = 72 where p.user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.sport_sessions (id, user_id, type, title, start_local, end_local, completed, difficulty) values
  ('a2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'run', 'Bieg', '2026-12-01 18:00', '2026-12-01 19:00', true, null),
  ('a2000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'other', 'Tenis', '2026-12-02 18:00', '2026-12-02 19:15', true, null),
  ('a2000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'gym', 'Push', '2026-12-03 16:00', '2026-12-03 17:00', true, 8),
  ('a2000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'gym', 'Pull', '2026-12-04 16:00', '2026-12-04 17:00', false, null),
  ('a2000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000b', 'gym', 'Bez wagi', '2026-12-04 16:00', '2026-12-04 17:00', true, 5);
insert into public.runs (session_id, user_id, distance_km, duration_s, weight_kg_snapshot, kcal)
values ('a2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 10, 3500, 70, 760);
insert into public.activities (session_id, user_id, kind, duration_s, kcal)
values ('a2000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Tenis', 4500, 657);
select lives_ok($$select public.sport_kcal_ponad_spoczynek()$$, 'przeliczenie kcal');
select results_eq(
  $$select (select r.kcal from public.runs as r), (select a.kcal from public.activities as a),
      (select array_agg(s.kcal order by s.id) from public.sport_sessions as s)$$,
  $$values (700, 570, array[null, null, 360, null, null]::int[])$$,
  'bieg z wagi z dnia biegu, tenis bez znajomości wagi, siłownia tylko zrobiona i z wagą');

-- Usunięcie konta
insert into public.food_shopping (user_id, product_id, at_home)
values ('00000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000003', true);
insert into public.food_recipes (id, user_id, name, meal, time_min)
values ('a3000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Serek', 'br', 5);
insert into public.food_recipe_items (user_id, recipe_id, product_id, qty, position)
values ('00000000-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 100, 1);
select lives_ok($$delete from auth.users as u where u.id = '00000000-0000-0000-0000-00000000000a'$$, 'konto A usunięte mimo składników');
select is(
  (select count(*) from (
    select g.user_id from public.food_goals as g
    union all select p.user_id from public.food_products as p
    union all select r.user_id from public.food_recipes as r
    union all select i.user_id from public.food_recipe_items as i
    union all select e.user_id from public.food_entries as e
    union all select s.user_id from public.food_shopping as s
  ) as w where w.user_id = '00000000-0000-0000-0000-00000000000a'),
  0::bigint, 'dane Odżywiania A zniknęły');

select * from finish();
rollback;
