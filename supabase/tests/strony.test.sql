begin;
select plan(116);

-- A: strony, podwiersze i treść. B: próbuje ruszyć dane A. C (Free): limit 3 baz.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.pl');
-- Files can be uploaded only after the age is confirmed
update public.profiles set age_confirmed_at = now();
update public.profiles set plan = 'pro' where user_id <> '00000000-0000-0000-0000-00000000000c';

-- Id wiersza po numerze (e0000000-…-<nr>) i wartość komórki jako tekst
create function pg_temp.w(p_nr int) returns uuid language sql immutable as $$
  select ('e0000000-0000-0000-0000-' || lpad(p_nr::text, 12, '0'))::uuid $$;
create function pg_temp.v(p_nr int, p_pole text) returns text language sql as $$
  select r.values ->> p_pole from public.page_rows as r where r.id = pg_temp.w(p_nr) $$;

-- ---------- Uprawnienia ----------
select ok((select bool_and(has_function_privilege('authenticated', n.f, 'execute')) from unnest(array[
  'public.create_page(text, text, text, jsonb, text, text)', 'public.save_row_body(uuid, jsonb, int, uuid[], uuid[])',
  'public.delete_page_rows(uuid[])', 'public.restore_page_rows(uuid[])', 'public.insert_page_rows(uuid, jsonb)',
  'public.purge_page_rows(uuid, uuid[], uuid[])', 'public.set_row_values(uuid, jsonb)',
  'public.add_field_option(uuid, jsonb, uuid[])', 'public.trash_page_rows()',
  'public.restore_field(uuid, jsonb, jsonb, jsonb)']) as n (f)), 'authenticated wykonuje funkcje Stron');
select ok((select not bool_or(has_function_privilege('anon', n.f, 'execute')) from unnest(array[
  'public.create_page(text, text, text, jsonb, text, text)', 'public.save_row_body(uuid, jsonb, int, uuid[], uuid[])',
  'public.delete_page_rows(uuid[])', 'public.restore_page_rows(uuid[])', 'public.insert_page_rows(uuid, jsonb)',
  'public.purge_page_rows(uuid, uuid[], uuid[])', 'public.set_row_values(uuid, jsonb)',
  'public.add_field_option(uuid, jsonb, uuid[])', 'public.trash_page_rows()',
  'public.restore_field(uuid, jsonb, jsonb, jsonb)', 'public.stale_page_images(int)', 'public.dispatch_image_cleanup()',
  'public.page_rows_parent_guard()', 'public.page_rows_children_follow()']) as n (f)), 'anon nie wykonuje żadnej');
select ok((select not bool_or(p.prosecdef) from pg_proc as p where p.pronamespace = 'public'::regnamespace and p.proname in (
  'create_page', 'save_row_body', 'delete_page_rows', 'restore_page_rows', 'insert_page_rows', 'purge_page_rows',
  'set_row_values', 'add_field_option', 'trash_page_rows', 'restore_field')), 'funkcje użytkownika działają z jego uprawnieniami');
select hasnt_function('public', 'create_page', array['text', 'text', 'text', 'jsonb'], 'stara wersja create_page usunięta');
select ok(has_function_privilege('service_role', 'public.stale_page_images(int)', 'execute')
  and not has_function_privilege('authenticated', 'public.stale_page_images(int)', 'execute'),
  'stale_page_images tylko dla service_role');
select ok(not has_function_privilege('authenticated', 'public.dispatch_image_cleanup()', 'execute')
  and not has_function_privilege('service_role', 'public.dispatch_image_cleanup()', 'execute'),
  'dispatch_image_cleanup tylko dla crona');
select ok(not has_table_privilege('authenticated', 'public.page_images_unused', 'SELECT')
  and not has_table_privilege('anon', 'public.page_images_unused', 'SELECT'), 'klient nie czyta page_images_unused');
select is((select count(*)::int from cron.job as j where j.jobname = 'rhytm-zdjecia'), 1, 'sprzątanie zdjęć w cronie');
select ok((select bool_and(p.calendar_show_pages) from public.profiles as p), 'daty ze Stron domyślnie widoczne w Kalendarzu');

-- ---------- create_page ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- Wdrożony kod: cztery nazwane argumenty
select set_config('test.stara', public.create_page(p_title => 'Strony WWW', p_icon => 'lucide:globe', p_template_key => 'websites',
  p_blocks => '[{"type":"table","content":{},"fields":[{"name":"Nazwa","type":"text","config":{},"is_title":true}],"rows":[{"values":{"x":1}},{"values":{}}]}]'::jsonb)::text, true);
select results_eq($$select p.color, p.description, p.template_key from public.pages as p where p.id = current_setting('test.stara')::uuid$$,
  $$values ('#71717a'::text, ''::text, 'websites'::text)$$, 'stare wywołanie create_page działa');
select results_eq($$select r.position, r.values from public.page_rows as r join public.page_blocks as b on b.id = r.block_id
    where b.page_id = current_setting('test.stara')::uuid order by r.position$$,
  $$values (0, '{"x":1}'::jsonb), (1, '{}'::jsonb)$$, 'i zakłada wiersze po kolei');

select set_config('test.strona', public.create_page('Zakupy', '', 'shop', '[{"id":"b0000000-0000-0000-0000-000000000001","type":"table",
  "content":{"settings":{"sort":[{"field_id":"f0000000-0000-0000-0000-000000000002","dir":"asc"}],"filters":[],"views":[{"id":"v1"}]}},
  "fields":[{"id":"f0000000-0000-0000-0000-000000000001","name":"Nazwa","type":"text","is_title":true},
            {"id":"f0000000-0000-0000-0000-000000000002","name":"Kwota","type":"number","config":{"number_format":"pln"}},
            {"id":"f0000000-0000-0000-0000-000000000003","name":"Notatka","type":"text"}],
  "rows":[{"id":"e0000000-0000-0000-0000-000000000002","parent_id":"e0000000-0000-0000-0000-000000000001","values":{"f0000000-0000-0000-0000-000000000001":"Płytki","f0000000-0000-0000-0000-000000000002":100}},
          {"id":"e0000000-0000-0000-0000-000000000001","values":{"f0000000-0000-0000-0000-000000000001":"Remont","f0000000-0000-0000-0000-000000000002":7}},
          {"id":"e0000000-0000-0000-0000-000000000003","parent_id":"e0000000-0000-0000-0000-000000000001","values":{"f0000000-0000-0000-0000-000000000001":"Farba","f0000000-0000-0000-0000-000000000002":200}},
          {"id":"e0000000-0000-0000-0000-000000000004","values":{"f0000000-0000-0000-0000-000000000001":"Rower","f0000000-0000-0000-0000-000000000002":300}}]}]'::jsonb,
  '#9a3412', 'Na co zbieram')::text, true);
select results_eq($$select p.color, p.description, p.template_key from public.pages as p where p.id = current_setting('test.strona')::uuid$$,
  $$values ('#9a3412'::text, 'Na co zbieram'::text, 'shop'::text)$$, 'kolor, opis i nowy szablon');
select is((select array_agg(r.id order by r.position) from public.page_rows as r where r.parent_id = pg_temp.w(1)),
  array[pg_temp.w(2), pg_temp.w(3)], 'podwiersze z create_page, także podane przed nadrzędnym');
select throws_ok($$select public.create_page('x', '', null, '[]'::jsonb, 'red')$$, '23514', null, 'kolor musi być w hex');
select throws_ok($$select public.create_page('x', '', null, '[]'::jsonb, null, repeat('x', 301))$$, '23514', null, 'opis do 300 znaków');
select throws_ok($$select public.create_page('x', '', 'empty', '[]'::jsonb)$$, 'P0001', 'modul_spoza_katalogu', 'nieznany szablon odrzucony');
select lives_ok($$select public.create_page('x', '', 'shop', '[]'::jsonb)$$, 'druga strona z tego samego szablonu powstaje');

-- ---------- Podwiersze: jeden poziom ----------
select throws_ok($$insert into public.page_rows (block_id, parent_id) values ('b0000000-0000-0000-0000-000000000001', pg_temp.w(2))$$,
  'P0001', 'Podwiersz nie może mieć podwierszy', 'podwiersz podwiersza odrzucony');
select throws_ok($$update public.page_rows set parent_id = pg_temp.w(4) where id = pg_temp.w(1)$$,
  'P0001', 'Podwiersz nie może mieć podwierszy', 'wiersz z podwierszami nie zostaje podwierszem');
select throws_ok($$update public.page_rows set parent_id = pg_temp.w(2) where id = pg_temp.w(4)$$,
  'P0001', 'Podwiersz nie może mieć podwierszy', 'podwiersz nie zostaje nadrzędnym');
select throws_ok($$insert into public.page_rows (block_id, parent_id)
    select b.id, pg_temp.w(1) from public.page_blocks as b where b.page_id = current_setting('test.stara')::uuid$$,
  'P0002', null, 'nadrzędny z innego bloku odrzucony');
select throws_ok($$update public.page_rows set block_id = (select b.id from public.page_blocks as b where b.page_id = current_setting('test.stara')::uuid)
    where id = pg_temp.w(2)$$, '23503', null, 'podwiersz nie przechodzi do innego bloku bez nadrzędnego');

-- ---------- Treść ----------
select is(public.save_row_body(pg_temp.w(1), '[{"id":"1","t":"text","v":"Ala"}]'::jsonb, 0), 1, 'zapis treści podnosi wersję');
select is(public.save_row_body(pg_temp.w(1), '[{"id":"1","t":"text","v":"Ala"}]'::jsonb, 0), 1, 'ponowiony ten sam zapis nie jest konfliktem');
select throws_ok($$select public.save_row_body(pg_temp.w(1), '[]'::jsonb, 0)$$, 'P0001', 'body_conflict', 'zapis ze starą wersją odrzucony');
-- Komórka i treść nie odrzucają się nawzajem
select is(public.set_row_values('b0000000-0000-0000-0000-000000000001',
  '{"e0000000-0000-0000-0000-000000000001":{"f0000000-0000-0000-0000-000000000003":"pilne"}}'::jsonb), 1, 'zapis komórki po zapisie treści');
select is(public.save_row_body(pg_temp.w(1), '[{"id":"1","t":"text","v":"Ala ma"}]'::jsonb, 1), 2, 'treść zapisuje się po zmianie komórki');
select results_eq($$select r.body -> 0 ->> 'v', r.values ->> 'f0000000-0000-0000-0000-000000000001', r.values ->> 'f0000000-0000-0000-0000-000000000003'
    from public.page_rows as r where r.id = pg_temp.w(1)$$,
  $$values ('Ala ma'::text, 'Remont'::text, 'pilne'::text)$$, 'obie zmiany zostały, reszta wiersza bez zmian');
select throws_ok($$select public.save_row_body(pg_temp.w(1), '{"a":1}'::jsonb, 2)$$, '23514', null, 'treść musi być tablicą');
select throws_ok($$select public.save_row_body(pg_temp.w(1), (select jsonb_agg(n) from generate_series(1, 2501) as n), 2)$$,
  '23514', null, 'najwyżej 2500 bloków');
select throws_ok($$select public.save_row_body(pg_temp.w(1), jsonb_build_array(repeat('x', 650000)), 2)$$, '23514', null, 'najwyżej 650 KB');
select throws_ok($$select public.save_row_body(gen_random_uuid(), '[]'::jsonb, 0)$$, 'P0002', null, 'brak wiersza');

-- ---------- Komórki ----------
select is(public.set_row_values('b0000000-0000-0000-0000-000000000001', '{
  "e0000000-0000-0000-0000-000000000001":{"f0000000-0000-0000-0000-000000000003":null},
  "e0000000-0000-0000-0000-000000000004":{"f0000000-0000-0000-0000-000000000002":350,"f0000000-0000-0000-0000-000000000003":"gravel"}}'::jsonb),
  2, 'set_row_values liczy zapisane wiersze');
select ok((select not (r.values ? 'f0000000-0000-0000-0000-000000000003') and r.values ->> 'f0000000-0000-0000-0000-000000000002' = '7'
  from public.page_rows as r where r.id = pg_temp.w(1)), 'null usuwa klucz, inne zostają');
select is(pg_temp.v(4, 'f0000000-0000-0000-0000-000000000002') || pg_temp.v(4, 'f0000000-0000-0000-0000-000000000003')
  || pg_temp.v(4, 'f0000000-0000-0000-0000-000000000001'), '350gravelRower', 'kilka komórek wiersza naraz');
select throws_ok($$select public.set_row_values((select b.id from public.page_blocks as b where b.page_id = current_setting('test.stara')::uuid),
  '{"e0000000-0000-0000-0000-000000000004":{"a":1}}'::jsonb)$$, 'P0002', 'row_missing', 'wiersz z innego bloku odrzucony');
select throws_ok($$select public.set_row_values('b0000000-0000-0000-0000-000000000001', '{
  "e0000000-0000-0000-0000-000000000004":{"f0000000-0000-0000-0000-000000000002":1},
  "e0000000-0000-0000-0000-0000000000ff":{"f0000000-0000-0000-0000-000000000002":1}}'::jsonb)$$, 'P0002', 'row_missing', 'brak jednego wiersza');
select is(pg_temp.v(4, 'f0000000-0000-0000-0000-000000000002'), '350', 'i nic się nie zapisuje');

-- ---------- Opcje ----------
insert into public.page_fields (id, block_id, name, type, config, position) values
  ('f0000000-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000001', 'Etap', 'status', '{"role":"status","options":[{"id":"o1","label":"Nowy","color":"#000"}]}', 9);
select is(public.add_field_option('f0000000-0000-0000-0000-000000000008', '{"id":"o2","label":"Pilne","color":"#111"}', array[pg_temp.w(1)]) ->> 'id', 'o2', 'nowa opcja');
-- Druga karta nie zna o2: jej opcja dochodzi obok, a powtórzona nazwa wskazuje istniejącą
select is(public.add_field_option('f0000000-0000-0000-0000-000000000008', '{"id":"o3","label":"Później","color":"#222"}', '{}') ->> 'id', 'o3', 'opcja z drugiej karty');
select is(public.add_field_option('f0000000-0000-0000-0000-000000000008', '{"id":"o4","label":" pilne ","color":"#333"}', array[pg_temp.w(4)]) ->> 'id', 'o2', 'bez powtórzonej nazwy');
select is((select f.config ->> 'role' || (select string_agg(o ->> 'id', ',') from jsonb_array_elements(f.config -> 'options') as o)
  from public.page_fields as f where f.id = 'f0000000-0000-0000-0000-000000000008'), 'statuso1,o2,o3', 'żadna opcja nie ginie, reszta ustawień zostaje');
select is(pg_temp.v(1, 'f0000000-0000-0000-0000-000000000008') || pg_temp.v(4, 'f0000000-0000-0000-0000-000000000008'), 'o2o2', 'wiersze mają wybraną opcję');
select throws_ok($$select public.add_field_option('f0000000-0000-0000-0000-000000000008', '{"id":"o5","label":"X","color":""}', array[pg_temp.w(99)])$$,
  'P0002', 'row_missing', 'brak wiersza cofa też opcję');
select is((select jsonb_array_length(f.config -> 'options') from public.page_fields as f where f.id = 'f0000000-0000-0000-0000-000000000008'), 3, 'opcji dalej trzy');
select throws_ok($$select public.add_field_option('f0000000-0000-0000-0000-000000000003', '{"id":"o5","label":"X","color":""}', '{}')$$,
  'P0002', 'field_changed', 'opcja tylko w Wyborze i Statusie');
select public.delete_field('f0000000-0000-0000-0000-000000000008');

-- ---------- Kosz z podwierszami ----------
select is(public.delete_page_rows(array[pg_temp.w(2)]), array[pg_temp.w(2)], 'usunięty sam podwiersz');
select set_config('test.usuniete', public.delete_page_rows(array[pg_temp.w(1), pg_temp.w(4), pg_temp.w(2)])::text, true);
select is((select array_agg(u.id order by u.id) from unnest(current_setting('test.usuniete')::uuid[]) as u (id)),
  array[pg_temp.w(1), pg_temp.w(3), pg_temp.w(4)], 'zwraca faktycznie usunięte, z żywymi podwierszami');
select is((select count(distinct r.deleted_at)::int from public.page_rows as r where r.id in (pg_temp.w(1), pg_temp.w(3), pg_temp.w(4))),
  1, 'jeden deleted_at dla całej grupy');
select throws_ok($$select public.set_row_values('b0000000-0000-0000-0000-000000000001',
  '{"e0000000-0000-0000-0000-000000000004":{"f0000000-0000-0000-0000-000000000002":1}}'::jsonb)$$, 'P0002', 'row_missing', 'komórka wiersza z Kosza się nie zapisuje');
select results_eq($$select t.id, t.title, t.page_title, t.children from public.trash_page_rows() as t order by t.id$$,
  $$values (pg_temp.w(1), 'Remont', 'Zakupy', 1), (pg_temp.w(2), 'Płytki', 'Zakupy', 0), (pg_temp.w(4), 'Rower', 'Zakupy', 0)$$,
  'Kosz: grupa to jeden wpis z liczbą podwierszy, podwiersz usunięty sam ma swój');
select throws_ok($$select public.restore_page_rows(array[pg_temp.w(2)])$$, 'P0001', 'parent_in_trash', 'podwiersz nie wraca bez nadrzędnego');
select throws_ok($$update public.page_rows set deleted_at = null where id = pg_temp.w(2)$$, 'P0001', 'parent_in_trash', 'także zwykłym zapisem');
select throws_ok($$insert into public.page_rows (block_id, parent_id) values ('b0000000-0000-0000-0000-000000000001', pg_temp.w(1))$$,
  'P0001', 'parent_in_trash', 'nie ma nowego podwiersza pod wierszem z Kosza');
select public.restore_page_rows(current_setting('test.usuniete')::uuid[]);
select is((select array_agg(r.id order by r.id) from public.page_rows as r
  where r.block_id = 'b0000000-0000-0000-0000-000000000001' and r.deleted_at is null),
  array[pg_temp.w(1), pg_temp.w(3), pg_temp.w(4)], 'Cofnij oddaje tę grupę bez podwiersza usuniętego wcześniej');
select lives_ok($$select public.restore_page_rows(array[pg_temp.w(2)])$$, 'podwiersz wraca, gdy nadrzędny jest na miejscu');

-- Wdrożony kod: zwykły update deleted_at, też z samym nadrzędnym
update public.page_rows set deleted_at = '2026-12-15 10:00:00+00' where id = pg_temp.w(2);
update public.page_rows set deleted_at = '2026-12-15 10:00:01+00' where id = pg_temp.w(1);
select is((select r.deleted_at from public.page_rows as r where r.id = pg_temp.w(3)), '2026-12-15 10:00:01+00'::timestamptz,
  'zwykłe usunięcie nadrzędnego zabiera podwiersz');
update public.page_rows set deleted_at = null where id = pg_temp.w(1);
select results_eq($$select r.id, r.deleted_at is null from public.page_rows as r where r.id in (pg_temp.w(1), pg_temp.w(2), pg_temp.w(3)) order by r.id$$,
  $$values (pg_temp.w(1), true), (pg_temp.w(2), false), (pg_temp.w(3), true)$$, 'zwykłe przywrócenie oddaje tę samą grupę');
select public.restore_page_rows(array[pg_temp.w(2)]);

-- ---------- insert_page_rows ----------
-- Przed: Płytki 0, Remont 1, Farba 2, Rower 3. Kopia Remontu z podwierszem staje za Farbą.
select public.insert_page_rows('b0000000-0000-0000-0000-000000000001', '[
  {"id":"e0000000-0000-0000-0000-000000000012","parent_id":"e0000000-0000-0000-0000-000000000011","values":{"n":"Farba"},"position":4},
  {"id":"e0000000-0000-0000-0000-000000000011","values":{"n":"Remont (kopia)"},"body":[{"id":"1","t":"h","v":"Plan"}],"position":3},
  {"id":"e0000000-0000-0000-0000-000000000013","values":null}]'::jsonb);
select is((select array_agg(r.id order by r.position) from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000001'),
  array[pg_temp.w(2), pg_temp.w(1), pg_temp.w(3), pg_temp.w(11), pg_temp.w(12), pg_temp.w(4), pg_temp.w(13)],
  'kopia staje na swoim miejscu, a wiersz bez miejsca na końcu');
select is((select count(distinct r.position)::int from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000001'),
  7, 'bez dwóch wierszy na tym samym miejscu');
select results_eq($$select r.parent_id, r.body -> 0 ->> 'v' from public.page_rows as r where r.id in (pg_temp.w(11), pg_temp.w(12)) order by r.id$$,
  $$values (null::uuid, 'Plan'::text), (pg_temp.w(11), null)$$, 'kopia niesie treść i podwiersze');
-- Ponowienie po zerwanej odpowiedzi: te same id, nic się nie dubluje ani nie przesuwa
select public.insert_page_rows('b0000000-0000-0000-0000-000000000001', '[
  {"id":"e0000000-0000-0000-0000-000000000012","parent_id":"e0000000-0000-0000-0000-000000000011","values":{"n":"inna"},"position":4},
  {"id":"e0000000-0000-0000-0000-000000000011","values":{"n":"inna"},"position":3}]'::jsonb);
select is((select string_agg(r.position || coalesce(r.values ->> 'n', ''), ',' order by r.position) from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000001'),
  '0,1,2,3Remont (kopia),4Farba,5,8', 'ponowiona paczka niczego nie zmienia');
select throws_ok($$select public.insert_page_rows('b0000000-0000-0000-0000-000000000001', '{"a":1}'::jsonb)$$, 'P0001', null, 'lista musi być tablicą');
select throws_ok($$select public.insert_page_rows('b0000000-0000-0000-0000-000000000001', (select jsonb_agg('{}'::jsonb) from generate_series(1, 5001)))$$,
  'P0001', null, 'najwyżej 5000 wierszy');

-- ---------- Cofnięcie importu ----------
insert into public.page_fields (id, block_id, name, type, position) values
  ('f0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000001', 'Z pliku', 'text', 3);
select public.set_row_values('b0000000-0000-0000-0000-000000000001',
  '{"e0000000-0000-0000-0000-000000000004":{"f0000000-0000-0000-0000-000000000009":"x"}}'::jsonb);
select public.purge_page_rows('b0000000-0000-0000-0000-000000000001', array[pg_temp.w(11), pg_temp.w(13)],
  array['f0000000-0000-0000-0000-000000000009']::uuid[]);
select is((select count(*)::int from public.page_rows as r where r.id in (pg_temp.w(11), pg_temp.w(12), pg_temp.w(13))), 0,
  'wiersze z importu znikają na zawsze, z podwierszami');
select ok(not exists (select 1 from public.page_fields as f where f.id = 'f0000000-0000-0000-0000-000000000009')
  and (select not (r.values ? 'f0000000-0000-0000-0000-000000000009') from public.page_rows as r where r.id = pg_temp.w(4)),
  'kolumna z importu znika ze śladami');
select throws_ok($$select public.purge_page_rows('b0000000-0000-0000-0000-000000000001', '{}', array['f0000000-0000-0000-0000-000000000001']::uuid[])$$,
  'P0001', 'Pola tytułowego nie można usunąć', 'kolumna nazwy zostaje');

-- Duża grupa: podwiersze nie wypychają innych wpisów z Kosza
select public.insert_page_rows('b0000000-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object('id', pg_temp.w(2000)))
  || (select jsonb_agg(jsonb_build_object('id', pg_temp.w(2000 + n), 'parent_id', pg_temp.w(2000))) from generate_series(1, 1200) as n));
select public.delete_page_rows(array[pg_temp.w(4)]);
select public.delete_page_rows(array[pg_temp.w(2000)]);
select results_eq('select t.id, t.children from public.trash_page_rows() as t', $$values (pg_temp.w(2000), 1200), (pg_temp.w(4), 0)$$,
  'grupa z 1200 podwierszami to jeden wpis i nie zasłania pozostałych');
select public.purge_page_rows('b0000000-0000-0000-0000-000000000001', array[pg_temp.w(2000)], '{}');
select public.restore_page_rows(array[pg_temp.w(4)]);

-- ---------- Cofnięcie zmian kolumny ----------
select public.delete_page_rows(array[pg_temp.w(4)]);
select set_config('test.kwoty', (select jsonb_object_agg(r.id, r.values -> 'f0000000-0000-0000-0000-000000000002')::text
  from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000001'), true);
select set_config('test.ust', (select (b.content -> 'settings')::text from public.page_blocks as b
  where b.id = 'b0000000-0000-0000-0000-000000000001'), true);

-- Zmiana typu: Farba (podwiersz) i Rower (Kosz) tracą wartość, Remont dostaje nową
select public.change_field_type('f0000000-0000-0000-0000-000000000002', 'text', '{}'::jsonb,
  '{"e0000000-0000-0000-0000-000000000001":"siedem","e0000000-0000-0000-0000-000000000003":null}'::jsonb);
select ok(pg_temp.v(3, 'f0000000-0000-0000-0000-000000000002') is null and pg_temp.v(4, 'f0000000-0000-0000-0000-000000000002') is null,
  'zmiana typu czyści wartości, także w Koszu');
select public.restore_field('b0000000-0000-0000-0000-000000000001',
  '{"id":"f0000000-0000-0000-0000-000000000002","name":"Kwota","type":"number","config":{"number_format":"pln"},"position":1}'::jsonb,
  current_setting('test.kwoty')::jsonb, current_setting('test.ust')::jsonb);
select results_eq($$select f.name, f.type, f.config, f.position from public.page_fields as f where f.id = 'f0000000-0000-0000-0000-000000000002'$$,
  $$values ('Kwota'::text, 'number'::text, '{"number_format":"pln"}'::jsonb, 1)$$, 'kolumna ma dawny typ i ustawienia');
select is((select jsonb_object_agg(r.id, r.values -> 'f0000000-0000-0000-0000-000000000002') from public.page_rows as r
  where r.block_id = 'b0000000-0000-0000-0000-000000000001'), current_setting('test.kwoty')::jsonb,
  'wszystkie wartości wracają, w podwierszach i w Koszu');

-- Usunięcie kolumny, potem inna zajmuje jej miejsce
select public.delete_field('f0000000-0000-0000-0000-000000000002');
select public.reorder_fields('b0000000-0000-0000-0000-000000000001',
  array['f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000003']::uuid[]);
select public.restore_field('b0000000-0000-0000-0000-000000000001',
  '{"id":"f0000000-0000-0000-0000-000000000002","name":"Kwota","type":"number","config":{"number_format":"pln"},"position":1}'::jsonb,
  current_setting('test.kwoty')::jsonb, current_setting('test.ust')::jsonb);
select is((select array_agg(f.name || f.position order by f.position) from public.page_fields as f
  where f.block_id = 'b0000000-0000-0000-0000-000000000001'), array['Nazwa0', 'Kwota1', 'Notatka2'], 'usunięta kolumna wraca na swoje miejsce');
select is((select jsonb_object_agg(r.id, r.values -> 'f0000000-0000-0000-0000-000000000002') from public.page_rows as r
  where r.block_id = 'b0000000-0000-0000-0000-000000000001'), current_setting('test.kwoty')::jsonb, 'ze wszystkimi wartościami');
select is((select b.content -> 'settings' from public.page_blocks as b where b.id = 'b0000000-0000-0000-0000-000000000001'),
  current_setting('test.ust')::jsonb, 'filtry, sortowanie i widoki wracają');
select public.restore_field('b0000000-0000-0000-0000-000000000001',
  '{"id":"f0000000-0000-0000-0000-000000000003","name":"Uwagi","type":"text","position":2}'::jsonb,
  '{"e0000000-0000-0000-0000-000000000004":null}'::jsonb, null);
select ok(pg_temp.v(4, 'f0000000-0000-0000-0000-000000000003') is null and pg_temp.v(4, 'f0000000-0000-0000-0000-000000000002') = '350'
  and (select b.content -> 'settings' = current_setting('test.ust')::jsonb from public.page_blocks as b where b.id = 'b0000000-0000-0000-0000-000000000001'),
  'null czyści wartość, a ustawienia null zostawiają tabelę bez zmian');
select throws_ok($$select public.restore_field('b0000000-0000-0000-0000-000000000001',
  '{"id":"f0000000-0000-0000-0000-000000000001","name":"Nazwa","type":"number","position":0}'::jsonb, null, null)$$,
  'P0001', 'Typu pola tytułowego nie można zmienić', 'kolumna nazwy zostaje Tekstem');
select throws_ok($$select public.restore_field('b0000000-0000-0000-0000-000000000001',
  '{"id":"f0000000-0000-0000-0000-00000000000e","name":"Hasło","type":"secret","position":3}'::jsonb, null, null)$$,
  'P0001', 'Pole Sekret jest dostępne tylko w module Hasła', 'Sekretu nie da się tak dodać');
select public.restore_page_rows(array[pg_temp.w(4)]);

-- ---------- Strona Hasła: strażnik Sekretu ----------
select set_config('test.hasla', public.ensure_passwords_page()::text, true);
select set_config('test.hasla_blok', (select b.id::text from public.page_blocks as b where b.page_id = current_setting('test.hasla')::uuid), true);
select set_config('test.haslo', (select f.id::text from public.page_fields as f
  where f.block_id = current_setting('test.hasla_blok')::uuid and f.name = 'Hasło'), true);
select set_config('test.serwis', (select f.id::text from public.page_fields as f
  where f.block_id = current_setting('test.hasla_blok')::uuid and f.name = 'Serwis'), true);
insert into public.vaults (status, generation) values ('active', 1);
select throws_ok($$select public.insert_page_rows(current_setting('test.hasla_blok')::uuid,
  jsonb_build_array(jsonb_build_object('values', jsonb_build_object(current_setting('test.haslo'), 'jawne'))))$$,
  'P0001', 'Pole Sekret przyjmuje tylko zaszyfrowaną wartość', 'insert_page_rows nie zapisze jawnego hasła');
select lives_ok($$select public.insert_page_rows(current_setting('test.hasla_blok')::uuid, jsonb_build_array(jsonb_build_object(
  'id', pg_temp.w(50), 'values', jsonb_build_object(current_setting('test.serwis'), 'GitHub', current_setting('test.haslo'),
    '{"v":1,"g":1,"iv":"AAAAAAAAAAAAAAAA","ct":"AAAAAAAAAAAAAAAAAAAAAAAA"}'::jsonb))))$$, 'szyfrogram przechodzi');
select throws_ok($$select public.set_row_values(current_setting('test.hasla_blok')::uuid,
  jsonb_build_object(pg_temp.w(50), jsonb_build_object(current_setting('test.haslo'), 'jawne')))$$,
  'P0001', 'Pole Sekret przyjmuje tylko zaszyfrowaną wartość', 'set_row_values nie zapisze jawnego hasła');
select throws_ok($$select public.set_row_values(current_setting('test.hasla_blok')::uuid, jsonb_build_object(pg_temp.w(50),
  jsonb_build_object(current_setting('test.haslo'), '{"v":1,"g":2,"iv":"AAAAAAAAAAAAAAAA","ct":"AAAAAAAAAAAAAAAAAAAAAAAA"}'::jsonb)))$$,
  'P0001', 'Sejf zmienił się albo jest zablokowany', 'ani szyfrogramu z innej generacji');
select throws_ok($$select public.save_row_body(pg_temp.w(50), '[{"t":"text","v":"hasło jawnie"}]'::jsonb, 0)$$,
  'P0001', 'Wiersz strony systemowej nie ma podwierszy ani treści', 'wiersz Haseł nie ma treści');
select throws_ok($$insert into public.page_rows (block_id, parent_id) values (current_setting('test.hasla_blok')::uuid, pg_temp.w(50))$$,
  'P0001', 'Wiersz strony systemowej nie ma podwierszy ani treści', 'ani podwierszy');
select throws_ok($$select public.purge_page_rows(current_setting('test.hasla_blok')::uuid, '{}', array[current_setting('test.haslo')]::uuid[])$$,
  'P0001', 'Kolumn modułu Hasła nie można usuwać', 'purge_page_rows nie usuwa kolumn Haseł');
select throws_ok($$select public.restore_field(current_setting('test.hasla_blok')::uuid, jsonb_build_object('id', current_setting('test.haslo'),
  'name', 'Hasło', 'type', 'text', 'position', 2), null, null)$$, 'P0001', null, 'restore_field nie zmienia kolumn Haseł');
select ok((select (r.values -> current_setting('test.haslo')) ->> 'g' = '1' from public.page_rows as r where r.id = pg_temp.w(50)),
  'szyfrogram bez zmian');

-- ---------- B: cudze id ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select throws_ok($$select public.save_row_body(pg_temp.w(1), '[]'::jsonb, 2)$$, 'P0002', null, 'B nie zapisze treści A');
select is(public.delete_page_rows(array[pg_temp.w(1)]), '{}'::uuid[], 'B nie usunie wierszy A');
select lives_ok($$select public.restore_page_rows(array[pg_temp.w(1)])$$, 'przywracanie cudzych pomija');
select throws_ok($$select public.set_row_values('b0000000-0000-0000-0000-000000000001',
  '{"e0000000-0000-0000-0000-000000000001":{"f0000000-0000-0000-0000-000000000001":"hack"}}'::jsonb)$$, 'P0002', 'row_missing', 'B nie zmieni komórek A');
select throws_ok($$select public.add_field_option('f0000000-0000-0000-0000-000000000002', '{"id":"o","label":"hack","color":""}', '{}')$$,
  'P0002', 'field_changed', 'ani opcji kolumn A');
select throws_ok($$select public.insert_page_rows('b0000000-0000-0000-0000-000000000001', '[{"values":{},"position":0}]'::jsonb)$$,
  '42501', null, 'B nie doda wierszy do bloku A');
select throws_ok($$select public.restore_field('b0000000-0000-0000-0000-000000000001',
  '{"id":"f0000000-0000-0000-0000-000000000002","name":"hack","type":"text","position":1}'::jsonb, null, null)$$, 'P0002', null, 'B nie zmieni kolumny A');
select lives_ok($$select public.purge_page_rows('b0000000-0000-0000-0000-000000000001', array[pg_temp.w(1)],
  array['f0000000-0000-0000-0000-000000000002']::uuid[])$$, 'purge_page_rows pomija cudze');
select public.create_page('B', '', null, '[{"id":"b0000000-0000-0000-0000-00000000000b","type":"table","fields":[],"rows":[]}]'::jsonb);
select throws_ok($$insert into public.page_rows (block_id, parent_id) values ('b0000000-0000-0000-0000-00000000000b', pg_temp.w(1))$$,
  'P0002', null, 'B nie podepnie wiersza pod wiersz A');
reset role;
select is((select array_agg(r.id::text || (r.deleted_at is null) order by r.position) from public.page_rows as r
    where r.block_id = 'b0000000-0000-0000-0000-000000000001'),
  array[pg_temp.w(2) || 'true', pg_temp.w(1) || 'true', pg_temp.w(3) || 'true', pg_temp.w(4) || 'true'], 'wiersze A bez zmian po próbach B');
select is((select array_agg(f.name order by f.position) from public.page_fields as f where f.block_id = 'b0000000-0000-0000-0000-000000000001'),
  array['Nazwa', 'Kwota', 'Uwagi'], 'kolumny A bez zmian');

-- ---------- C (Free): 3 bazy danych ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
insert into public.pages (title, template_key) values ('k', 'books'), ('p', 'projects'), ('w', 'websites');
insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title in ('k', 'p', 'w');
select public.ensure_passwords_page();
select lives_ok($$select public.create_page('c' || n, '', null, '[{"type":"table"}]'::jsonb) from generate_series(1, 3) as n$$,
  'trzy strony z bazą obok dawnych i systemowych');
select throws_ok($$select public.create_page('c4', '', 'ideas', '[{"type":"table"}]'::jsonb)$$, 'P0001', 'limit_free:pages', 'czwarta odrzucona');
select throws_ok($$update public.pages set template_key = null where title = 'w'$$, 'P0001', 'limit_free:pages', 'dawna strona nie omija limitu');
update public.pages set deleted_at = now() where title in ('c1', 'w');
select public.create_page('c5', '', null, '[{"type":"table"}]'::jsonb);
select throws_ok($$update public.pages set deleted_at = null where title = 'c1'$$, 'P0001', 'limit_free:pages', 'z Kosza nad limit nie wraca');
select lives_ok($$update public.pages set deleted_at = null where title = 'w'$$, 'dawna strona wraca z Kosza przy pełnym limicie');

-- ---------- Czyszczenie Kosza ----------
reset role;
select set_config('request.jwt.claims', '', true);
-- Farba i Rower 40 dni w Koszu, Remont z Płytkami 5 dni
update public.page_rows set deleted_at = now() - interval '40 days' where id in (pg_temp.w(3), pg_temp.w(4));
update public.page_rows set deleted_at = now() - interval '5 days' where id = pg_temp.w(1);
select public.purge_trash();
select is((select array_agg(r.id order by r.id) from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000001'),
  array[pg_temp.w(1), pg_temp.w(2)], 'purge_trash usuwa tylko wiersze starsze niż 30 dni');
update public.page_rows set deleted_at = now() - interval '31 days' where id = pg_temp.w(1);
select is((select r.deleted_at from public.page_rows as r where r.id = pg_temp.w(2)), now() - interval '31 days', 'podwiersz trzyma czas grupy');
select lives_ok($$select public.purge_trash()$$, 'kaskada nie przeszkadza w czyszczeniu');
select is((select count(*)::int from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000001'), 0, 'grupa znika razem');

-- ---------- Zdjęcia ----------
select results_eq($$select b.public, b.file_size_limit, b.allowed_mime_types from storage.buckets as b where b.id = 'page-images'$$,
  $$values (false, 5242880::bigint, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])$$, 'bucket prywatny, 5 MB, bez SVG');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select lives_ok($$insert into storage.objects (bucket_id, name) values
  ('page-images', '00000000-0000-0000-0000-00000000000b/uzyte.png'), ('page-images', '00000000-0000-0000-0000-00000000000b/kosz.png'),
  ('page-images', '00000000-0000-0000-0000-00000000000b/wolne.png')$$, 'B wgrywa do swojego folderu');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('page-images', '00000000-0000-0000-0000-00000000000a/x.png')$$,
  '42501', null, 'a do cudzego nie');
select public.insert_page_rows('b0000000-0000-0000-0000-00000000000b', '[
  {"body":[{"id":"1","t":"img","v":"","path":"00000000-0000-0000-0000-00000000000b/uzyte.png"}]},
  {"id":"e0000000-0000-0000-0000-000000000060","body":[{"id":"1","t":"img","v":"","path":"00000000-0000-0000-0000-00000000000b/kosz.png"}]}]'::jsonb);
select public.delete_page_rows(array[pg_temp.w(60)]);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects as o where o.bucket_id = 'page-images'), 0, 'A nie widzi zdjęć B');
reset role;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from public.stale_page_images(10)), 0, 'świeżo porzucony plik czeka dobę');
update public.page_images_unused set since = now() - interval '25 hours';
select results_eq($$select * from public.stale_page_images(10)$$, $$values ('00000000-0000-0000-0000-00000000000b/wolne.png'::text)$$,
  'po dobie na liście tylko nieużywany (Kosz też trzyma plik)');
update public.page_rows set body = '[{"id":"1","t":"img","v":"","path":"00000000-0000-0000-0000-00000000000b/wolne.png"}]'::jsonb where id = pg_temp.w(60);
select is((select count(*)::int from public.stale_page_images(10)), 0, 'plik, który wrócił do treści, schodzi z listy');
select lives_ok($$delete from auth.users where id = '00000000-0000-0000-0000-00000000000b'$$, 'usunięcie konta z treścią wierszy przechodzi');
select public.stale_page_images(1);
select is((select count(*)::int from public.page_images_unused), 3, 'zdjęcia usuniętego konta czekają na sprzątnięcie');
select is(public.dispatch_image_cleanup(), 0, 'bez sekretów w Vault nic nie wychodzi');

select * from finish();
rollback;
