begin;
select plan(25);

-- A owns the database with rows 1 (children 2 and 3), 4, 5 and 6; B tries to touch it.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
update public.profiles set plan = 'pro';

create function pg_temp.w(p_nr int) returns uuid language sql immutable as $$
  select ('e0000000-0000-0000-0000-' || lpad(p_nr::text, 12, '0'))::uuid $$;
-- Live rows in order, children after a slash: '1/2 1/3 4 5 6'
create function pg_temp.tree() returns text language sql as $$
  select string_agg(coalesce(right(r.parent_id::text, 1) || '/', '') || right(r.id::text, 1), ' ' order by r.position, r.id)
  from public.page_rows as r
  where r.block_id = 'b0000000-0000-0000-0000-000000000001' and r.deleted_at is null $$;
create function pg_temp.move(p_positions jsonb, p_parents jsonb, p_values jsonb default '{}', p_settings jsonb default null)
returns void language sql as $$
  select public.move_page_rows('b0000000-0000-0000-0000-000000000001', p_positions, p_parents, p_values, p_settings) $$;

select ok(has_function_privilege('authenticated', 'public.move_page_rows(uuid, jsonb, jsonb, jsonb, jsonb)', 'execute'), 'authenticated runs move_page_rows');
select ok(not has_function_privilege('anon', 'public.move_page_rows(uuid, jsonb, jsonb, jsonb, jsonb)', 'execute'), 'anon does not');
select ok((select not p.prosecdef from pg_proc as p where p.proname = 'move_page_rows'), 'it works with the rights of the user');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select set_config('test.page', public.create_page('Zakupy', '', 'shop', '[{"id":"b0000000-0000-0000-0000-000000000001","type":"table",
  "content":{"name":"x","settings":{"old":1,"views":[{"id":"v1","sort":[{"field_id":"f","dir":"asc"}]}]}},
  "fields":[{"id":"f0000000-0000-0000-0000-000000000001","name":"Nazwa","type":"text","is_title":true},
            {"id":"f0000000-0000-0000-0000-000000000002","name":"Kwota","type":"number"}],
  "rows":[{"id":"e0000000-0000-0000-0000-000000000001","values":{"f0000000-0000-0000-0000-000000000001":"Remont"}},
          {"id":"e0000000-0000-0000-0000-000000000002","parent_id":"e0000000-0000-0000-0000-000000000001","values":{}},
          {"id":"e0000000-0000-0000-0000-000000000003","parent_id":"e0000000-0000-0000-0000-000000000001","values":{}},
          {"id":"e0000000-0000-0000-0000-000000000004","values":{"f0000000-0000-0000-0000-000000000001":"Rower"}},
          {"id":"e0000000-0000-0000-0000-000000000005","values":{}},
          {"id":"e0000000-0000-0000-0000-000000000006","values":{}}]}]'::jsonb)::text, true);
select is(pg_temp.tree(), '1 1/2 1/3 4 5 6', 'the starting order');

-- Place, parent, value and settings together
select lives_ok($$select pg_temp.move('{"e0000000-0000-0000-0000-000000000006":3,"e0000000-0000-0000-0000-000000000004":4,"e0000000-0000-0000-0000-000000000005":5}', '{}')$$, 'a new place');
select is(pg_temp.tree(), '1 1/2 1/3 6 4 5', 'the row stands in the new place');
select lives_ok($$select pg_temp.move('{}', '{"e0000000-0000-0000-0000-000000000004":"e0000000-0000-0000-0000-000000000001"}',
  '{"e0000000-0000-0000-0000-000000000004":{"f0000000-0000-0000-0000-000000000002":7}}', '{"views":[{"id":"v1","sort":[]}]}')$$, 'parent, value and settings');
select is(pg_temp.tree(), '1 1/2 1/3 6 1/4 5', 'a plain row became a child');
select is((select r.values from public.page_rows as r where r.id = pg_temp.w(4)),
  '{"f0000000-0000-0000-0000-000000000001":"Rower","f0000000-0000-0000-0000-000000000002":7}'::jsonb, 'the value is saved, the others stay');
select is((select b.content from public.page_blocks as b where b.id = 'b0000000-0000-0000-0000-000000000001'),
  '{"name":"x","settings":{"old":1,"views":[{"id":"v1","sort":[]}]}}'::jsonb, 'the settings change, other keys stay');
select lives_ok($$select pg_temp.move('{}', '{"e0000000-0000-0000-0000-000000000004":null}')$$, 'back to a plain row');
select is(pg_temp.tree(), '1 1/2 1/3 6 4 5', 'the child became a plain row');

-- One level
select throws_ok($$select pg_temp.move('{}', '{"e0000000-0000-0000-0000-000000000001":"e0000000-0000-0000-0000-000000000004"}')$$,
  'P0001', 'Podwiersz nie może mieć podwierszy', 'a row with children does not become a child');
select throws_ok($$select pg_temp.move('{}', '{"e0000000-0000-0000-0000-000000000004":"e0000000-0000-0000-0000-000000000002"}')$$,
  'P0001', 'Podwiersz nie może mieć podwierszy', 'a child does not become a parent');
select throws_ok($$select pg_temp.move('{}', '{"e0000000-0000-0000-0000-000000000004":"e0000000-0000-0000-0000-000000000004"}')$$,
  null, null, 'a row is not its own parent');

-- All or nothing
select public.delete_page_rows(array[pg_temp.w(5)]);
select throws_ok($$select pg_temp.move('{"e0000000-0000-0000-0000-000000000006":99}', '{"e0000000-0000-0000-0000-000000000005":"e0000000-0000-0000-0000-000000000001"}')$$,
  'P0002', 'row_missing', 'a row from the trash does not move');
select is((select r.position from public.page_rows as r where r.id = pg_temp.w(6)), 3, 'and nothing is saved');
select throws_ok($$select pg_temp.move('{}', '{"e0000000-0000-0000-0000-000000000006":"e0000000-0000-0000-0000-000000000005"}')$$,
  'P0001', 'parent_in_trash', 'a deleted row takes no children');

-- A child in the trash does not stop its parent from becoming a child, and returns one level up
select public.delete_page_rows(array[pg_temp.w(2)]);
select public.delete_page_rows(array[pg_temp.w(3)]);
select lives_ok($$select pg_temp.move('{}', '{"e0000000-0000-0000-0000-000000000001":"e0000000-0000-0000-0000-000000000006"}')$$, 'children in the trash do not count');
select lives_ok($$select public.restore_page_rows(array[pg_temp.w(2)])$$, 'the child returns');
select is(pg_temp.tree(), '6/1 6/2 6 4', 'under the row that its parent went to');
select pg_temp.move('{}', '{"e0000000-0000-0000-0000-000000000001":null}');
select public.restore_page_rows(array[pg_temp.w(3)]);
select is((select r.parent_id from public.page_rows as r where r.id = pg_temp.w(3)), pg_temp.w(1), 'after undoing the move it returns to its own parent');

-- System pages
select set_config('test.vault', (select public.ensure_passwords_page())::text, true);
reset role;
insert into public.page_rows (id, block_id, user_id)
  select n.id, b.id, b.user_id from public.page_blocks as b, (values (pg_temp.w(8)), (pg_temp.w(9))) as n (id)
  where b.page_id = current_setting('test.vault')::uuid;
set local role authenticated;
select throws_ok($$update public.page_rows set parent_id = pg_temp.w(8) where id = pg_temp.w(9)$$,
  'P0001', 'Wiersz strony systemowej nie ma podwierszy ani treści', 'no children in the vault');

-- Somebody else
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select throws_ok($$select pg_temp.move('{"e0000000-0000-0000-0000-000000000006":0}', '{}')$$, 'P0002', 'Nie znaleziono bloku', 'a foreign database is out of reach');
reset role;
select is((select r.position from public.page_rows as r where r.id = pg_temp.w(6)), 3, 'its rows stay in place');

select * from finish();
rollback;
