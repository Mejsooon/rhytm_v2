begin;
select plan(124);

-- Id: a… strony, b… bazy, f… kolumny, e… wiersze, d… bloki dokumentu; końcówka to numer.
-- A: strona a1 z bazą b1 (wiersze e1 Remont z podwierszem e2, e3 Rower). W treści e1 baza b2, a w treści jej wiersza e4 baza b3.
-- Podstrony: a2 (na a1), a3 (na a2) i a4 (w treści e1). B: próbuje ruszyć dane A. C (Free): limit 3 baz.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.pl');
-- Files can be uploaded only after the age is confirmed
update public.profiles set age_confirmed_at = now();
update public.profiles set plan = 'pro' where user_id <> '00000000-0000-0000-0000-00000000000c';

-- Żywe z podanych stron i baz, np. 'a1 a2 b1'
create function pg_temp.zywe() returns text language sql as $$
  select string_agg(z.nazwa, ' ' order by z.nazwa) from (
    select 'a' || right(p.id::text, 1) as nazwa from public.pages as p where p.id::text like 'a0000000%' and p.deleted_at is null
    union all
    select 'b' || right(b.id::text, 1) from public.page_blocks as b where b.id::text like 'b0000000%' and b.deleted_at is null
  ) as z $$;

-- ---------- Uprawnienia i kształt ----------
select ok((select bool_and(has_function_privilege('authenticated', n.f, 'execute') and not has_function_privilege('anon', n.f, 'execute')) from unnest(array[
  'public.save_page_body(uuid, jsonb, int, uuid[], uuid[])', 'public.save_row_body(uuid, jsonb, int, uuid[], uuid[])',
  'public.create_page_database(uuid, uuid, uuid, jsonb, jsonb, jsonb)', 'public.set_page_database(uuid, jsonb, jsonb, jsonb)',
  'public.clone_page_database(uuid, uuid, uuid, uuid)', 'public.duplicate_page(uuid, text)', 'public.trash_page_databases()']) as n (f)),
  'funkcje Stron wykonuje authenticated, a anon nie');
select ok((select not bool_or(p.prosecdef) from pg_proc as p where p.pronamespace = 'public'::regnamespace and p.proname in (
  'save_page_body', 'save_row_body', 'create_page_database', 'set_page_database', 'clone_page_database', 'duplicate_page', 'trash_page_databases')),
  'i działają z uprawnieniami użytkownika');
select ok((select not bool_or(has_function_privilege('authenticated', n.f, 'execute') or has_function_privilege('anon', n.f, 'execute')) from unnest(array[
  'public.pages_tree_guard()', 'public.page_blocks_tree_guard()', 'public.pages_trash_follow()', 'public.page_rows_trash_follow()',
  'public.page_blocks_trash_follow()', 'public.page_rows_purge_follow()', 'public.page_blocks_plan_limit()', 'public.pages_plan_limit()',
  'public.check_plan_limit(uuid, text, int)']) as n (f)), 'funkcji wyzwalaczy i limitu nie wykonuje klient');
select hasnt_function('public', 'save_row_body', array['uuid', 'jsonb', 'integer'], 'stara wersja save_row_body usunięta');
select is((select count(*)::int from pg_constraint as c where c.contype = 'f' and c.conrelid = 'public.page_blocks'::regclass and c.confrelid = 'public.page_rows'::regclass),
  0, 'page_blocks nie ma klucza do page_rows (embed PostgREST zostaje jednoznaczny)');
select results_eq($$select b.public, b.file_size_limit, b.allowed_mime_types from storage.buckets as b where b.id = 'page-icons'$$,
  $$values (false, 262144::bigint, array['image/png'])$$, 'bucket ikon prywatny, 256 KB, tylko PNG');

-- ---------- Strona, bazy i podstrony ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

insert into public.pages (id, title, position, cover, narrow) values ('a0000000-0000-0000-0000-000000000001', 'Dokument', 0, 3, true);
select lives_ok($$select public.create_page_database('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', null,
  '{"title":"Zakupy","fresh":false,"settings":{"version":2,"active_view_id":"v1","column_widths":{"f0000000-0000-0000-0000-000000000002":120},"views":[{"id":"v1","layout":"table",
    "filters":[{"field_id":"f0000000-0000-0000-0000-000000000002","op":"gte","value":5}],"sort":[{"field_id":"f0000000-0000-0000-0000-000000000001","dir":"asc"}],"hidden_field_ids":["f0000000-0000-0000-0000-000000000004"],"group_by":"f0000000-0000-0000-0000-000000000003","date_field":null}]}}',
  '[{"id":"f0000000-0000-0000-0000-000000000001","name":"Nazwa","type":"text","is_title":true},
    {"id":"f0000000-0000-0000-0000-000000000002","name":"Kwota","type":"recurring"},
    {"id":"f0000000-0000-0000-0000-000000000003","name":"Status","type":"status","config":{"options":[{"id":"o1","label":"Nowe"}],"default_option":"o1"}},
    {"id":"f0000000-0000-0000-0000-000000000004","name":"Odnowienie","type":"renewal","config":{"cycle_field_id":"f0000000-0000-0000-0000-000000000002"}}]',
  '[{"id":"e0000000-0000-0000-0000-000000000002","parent_id":"e0000000-0000-0000-0000-000000000001","values":{"f0000000-0000-0000-0000-000000000001":"Płytki","f0000000-0000-0000-0000-000000000003":"o1"}},
    {"id":"e0000000-0000-0000-0000-000000000001","values":{"f0000000-0000-0000-0000-000000000001":"Remont","f0000000-0000-0000-0000-000000000002":{"amount":7,"cycle":"month"}},"icon":"emoji:🔨"},
    {"id":"e0000000-0000-0000-0000-000000000003","values":{"f0000000-0000-0000-0000-000000000001":"Rower"}}]')$$, 'baza na stronie');
select lives_ok($$select public.create_page_database('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', '{"title":"Faktury"}',
  '[{"id":"f0000000-0000-0000-0000-000000000005","name":"Nazwa","type":"text","is_title":true}]', '[{"id":"e0000000-0000-0000-0000-000000000004","values":{"f0000000-0000-0000-0000-000000000005":"Faktura 1"}}]')$$, 'baza w treści wiersza');
select public.create_page_database('b0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000004', '{"title":"Pozycje"}',
  '[{"id":"f0000000-0000-0000-0000-000000000006","name":"Nazwa","type":"text","is_title":true}]', '[{"id":"e0000000-0000-0000-0000-000000000005","values":{"f0000000-0000-0000-0000-000000000006":"Gwoździe"}}]');
select lives_ok($$select public.create_page_database('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', null, '{"title":"Inna"}', '[]', '[]')$$, 'ponowienie z tym samym id przechodzi');
select results_eq($$select b.content ->> 'title', (select count(*)::int from public.page_rows as r where r.block_id = b.id) from public.page_blocks as b where b.id = 'b0000000-0000-0000-0000-000000000001'$$,
  $$values ('Zakupy'::text, 3)$$, 'i nic nie zmienia');
select results_eq($$select f.name, f.position, f.is_title from public.page_fields as f where f.block_id = 'b0000000-0000-0000-0000-000000000001' order by f.position$$,
  $$values ('Nazwa'::text, 0, true), ('Kwota', 1, false), ('Status', 2, false), ('Odnowienie', 3, false)$$, 'kolumny po kolei');
select is((select r.icon from public.page_rows as r where r.id = 'e0000000-0000-0000-0000-000000000001'), 'emoji:🔨', 'insert_page_rows zapisuje ikonę wiersza');

select lives_ok($$insert into public.pages (id, title, parent_id, row_id, icon) values
  ('a0000000-0000-0000-0000-000000000002', 'Podstrona', 'a0000000-0000-0000-0000-000000000001', null, 'lucide:file#2'), ('a0000000-0000-0000-0000-000000000003', 'Głębiej', 'a0000000-0000-0000-0000-000000000002', null, ''),
  ('a0000000-0000-0000-0000-000000000004', 'W wierszu', 'a0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'own:00000000-0000-0000-0000-00000000000a/00000000-0000-0000-0000-000000000001.png')$$,
  'podstrony, także w treści wiersza, z trzema rodzajami ikon');
select throws_ok($$update public.pages set parent_id = 'a0000000-0000-0000-0000-000000000003' where id = 'a0000000-0000-0000-0000-000000000001'$$, 'P0001', 'Strona nie może być własną podstroną', 'pętla podstron odrzucona');
select throws_ok($$update public.pages set parent_id = 'a0000000-0000-0000-0000-000000000002' where id = 'a0000000-0000-0000-0000-000000000002'$$, 'P0001', 'Strona nie może być własną podstroną', 'strona pod sobą samą też');
select throws_ok($$insert into public.pages (title, row_id) values ('x', 'e0000000-0000-0000-0000-000000000001')$$, 'P0001', null, 'podstrona wiersza bez nadrzędnej odrzucona');
select throws_ok($$insert into public.pages (title, parent_id, row_id) values ('x', 'a0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001')$$, 'P0002', null, 'wiersz musi leżeć na stronie nadrzędnej');
select throws_ok($$insert into public.page_blocks (page_id, row_id, type) values ('a0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', 'table')$$, 'P0002', null, 'baza też na stronie swojego wiersza');
select throws_ok($$update public.page_blocks set row_id = 'e0000000-0000-0000-0000-000000000003' where id = 'b0000000-0000-0000-0000-000000000002'$$, 'P0001', null, 'bazy nie da się przepiąć do innego wiersza');
select throws_ok($$update public.pages set icon = 'lucide:file#6' where id = 'a0000000-0000-0000-0000-000000000001'$$, '23514', null, 'nieznany kolor ikony odrzucony');
select throws_ok($$update public.page_rows set icon = 'own:../x.png' where id = 'e0000000-0000-0000-0000-000000000001'$$, '23514', null, 'zła ścieżka ikony odrzucona');
select throws_ok($$update public.pages set cover = 6 where id = 'a0000000-0000-0000-0000-000000000001'$$, '23514', null, 'okładka 1–5');

-- Strona systemowa nie ma dokumentu ani podstron
select set_config('test.hasla', public.ensure_passwords_page()::text, true);
select throws_ok($$insert into public.pages (title, parent_id) values ('x', current_setting('test.hasla')::uuid)$$, 'P0002', null, 'Hasła nie mają podstron');
select throws_ok($$update public.pages set parent_id = 'a0000000-0000-0000-0000-000000000001' where id = current_setting('test.hasla')::uuid$$, 'P0001', null, 'i nie są podstroną');
select throws_ok($$select public.save_page_body(current_setting('test.hasla')::uuid, '[{"id":"1"}]', 0, '{}', '{}')$$, 'P0001', null, 'ani nie mają dokumentu');
select throws_ok($$select public.duplicate_page(current_setting('test.hasla')::uuid, 'x')$$, 'P0002', null, 'ani kopii');
select throws_ok($$select public.clone_page_database((select b.id from public.page_blocks as b where b.page_id = current_setting('test.hasla')::uuid),
  gen_random_uuid(), 'a0000000-0000-0000-0000-000000000001', null)$$, 'P0002', null, 'także samej bazy');

-- ---------- Zapis dokumentu ----------
select is(public.save_page_body('a0000000-0000-0000-0000-000000000001', '[{"id":"d0000000-0000-0000-0000-000000000001","type":"paragraph","content":[{"type":"text","text":"Ala","styles":{}}]},
  {"id":"d0000000-0000-0000-0000-000000000002","type":"toggleListItem","children":[{"id":"d0000000-0000-0000-0000-000000000003","type":"database","props":{"ref":"b0000000-0000-0000-0000-000000000001"}}]},
  {"id":"d0000000-0000-0000-0000-000000000004","type":"page","props":{"ref":"a0000000-0000-0000-0000-000000000002"}}]', 0, '{}', '{}'), 1, 'pierwszy zapis dokumentu');
select is(public.save_page_body('a0000000-0000-0000-0000-000000000001', (select p.body from public.pages as p where p.id = 'a0000000-0000-0000-0000-000000000001'), 0, '{}', '{}'), 1, 'ponowiony ten sam zapis nie jest konfliktem');
select throws_ok($$select public.save_page_body('a0000000-0000-0000-0000-000000000001', '[]', 0, array['b0000000-0000-0000-0000-000000000001']::uuid[], '{}')$$, 'P0001', 'body_conflict', 'zapis ze starą wersją odrzucony');
select is(pg_temp.zywe(), 'a1 a2 a3 a4 b1 b2 b3', 'i niczego nie usuwa');
select throws_ok($$select public.save_page_body('a0000000-0000-0000-0000-000000000001', '{"a":1}', 1, '{}', '{}')$$, '23514', null, 'dokument musi być tablicą');
select throws_ok($$select public.save_page_body('a0000000-0000-0000-0000-000000000001', null, 1, '{}', '{}')$$, 'P0001', null, 'i nie może zniknąć');
select throws_ok($$select public.save_page_body('a0000000-0000-0000-0000-000000000001', (select jsonb_agg(n) from generate_series(1, 2501) as n), 1, '{}', '{}')$$, '23514', null, 'najwyżej 2500 bloków');
select throws_ok($$select public.save_page_body('a0000000-0000-0000-0000-000000000001', jsonb_build_array(repeat('x', 1300000)), 1, '{}', '{}')$$, '23514', null, 'najwyżej 1,3 MB');

-- Usunięte z dokumentu: baza z bazami w środku i podstrona z podstroną. Powtórzona treść, stara wersja, cudze odnośniki pominięte.
select is(public.save_page_body('a0000000-0000-0000-0000-000000000001', (select p.body from public.pages as p where p.id = 'a0000000-0000-0000-0000-000000000001'), 0, array['b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000003']::uuid[], '{}'), 1, 'odnośniki ruszają się także przy tej samej treści');
select is(pg_temp.zywe(), 'a1', 'baza zabiera bazy i podstrony ze swoich wierszy, strona swoje podstrony');
select ok((select count(distinct b.deleted_at) = 1 from public.page_blocks as b where b.id in ('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000003')), 'grupa bazy ma wspólny czas');
select results_eq($$select t.id, t.title, t.page_title, t.rows from public.trash_page_databases() as t$$,
  $$values ('b0000000-0000-0000-0000-000000000001'::uuid, 'Zakupy'::text, 'Dokument'::text, 2)$$, 'w Koszu jeden wpis z liczbą wierszy głównych');
select is((select count(*)::int from public.trash_page_rows()), 0, 'wiersze usuniętej bazy nie mają wpisów');
select throws_ok($$update public.page_blocks set deleted_at = null where id = 'b0000000-0000-0000-0000-000000000002'$$, 'P0001', 'parent_in_trash', 'baza z wiersza usuniętej bazy sama nie wraca');
select throws_ok($$update public.pages set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000003'$$, 'P0001', 'parent_in_trash', 'podstrona usuniętej strony też nie');
select is(public.save_page_body('a0000000-0000-0000-0000-000000000001', '[]', 1, '{}', array['b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002']::uuid[]), 2, 'przywrócenie razem z nową treścią');
select is(pg_temp.zywe(), 'a1 a2 a3 a4 b1 b2 b3', 'wraca cała grupa');
-- Odnośniki wiersza i innej strony nie są sprawą dokumentu strony
select public.save_page_body('a0000000-0000-0000-0000-000000000001', '[]', 2, array['b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004']::uuid[], '{}');
select is(pg_temp.zywe(), 'a1 a2 a3 a4 b1 b2 b3', 'dokument nie usuwa tego, co należy do wiersza albo innej strony');

-- ---------- Zapis treści wiersza ----------
select is(public.save_row_body(p_row_id => 'e0000000-0000-0000-0000-000000000001', p_body => '[{"id":"d0000000-0000-0000-0000-000000000005","type":"database","props":{"ref":"b0000000-0000-0000-0000-000000000002"}},{"id":"d0000000-0000-0000-0000-000000000006","type":"page","props":{"ref":"a0000000-0000-0000-0000-000000000004"}}]', p_version => 0), 1,
  'stare wywołanie save_row_body z trzema argumentami działa');
select is(public.save_row_body('e0000000-0000-0000-0000-000000000004', '[{"id":"d0000000-0000-0000-0000-000000000007","type":"toggleListItem","children":[{"id":"d0000000-0000-0000-0000-000000000008","type":"database","props":{"ref":"b0000000-0000-0000-0000-000000000003"}}]}]', 0), 1, 'treść wiersza bazy z wiersza');
select throws_ok($$select public.save_row_body('e0000000-0000-0000-0000-000000000001', '[]', 0, array['b0000000-0000-0000-0000-000000000002']::uuid[], '{}')$$, 'P0001', 'body_conflict', 'konflikt wersji');
select is(public.save_row_body('e0000000-0000-0000-0000-000000000001', (select r.body from public.page_rows as r where r.id = 'e0000000-0000-0000-0000-000000000001'), 1, array['b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002']::uuid[], '{}'), 1, 'usunięte z treści wiersza');
select is(pg_temp.zywe(), 'a1 a2 a3 b1', 'tylko baza i podstrona tego wiersza, z ich zawartością');
select results_eq($$select t.id, t.rows from public.trash_page_databases() as t$$, $$values ('b0000000-0000-0000-0000-000000000002'::uuid, 1)$$, 'baza usunięta z żywego wiersza ma wpis');
-- Baza innej strony podana jako przywrócona zostaje w Koszu
insert into public.pages (id, title) values ('a0000000-0000-0000-0000-000000000005', 'Inna');
select public.create_page_database('b0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000005', null, '{"title":"Obca"}', '[]', '[]');
update public.page_blocks set deleted_at = now() where id = 'b0000000-0000-0000-0000-000000000005';
select public.save_row_body('e0000000-0000-0000-0000-000000000001', (select r.body from public.page_rows as r where r.id = 'e0000000-0000-0000-0000-000000000001'), 1, '{}', array['b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000005']::uuid[]);
select public.save_page_body('a0000000-0000-0000-0000-000000000001', '[]', 2, '{}', array['b0000000-0000-0000-0000-000000000005']::uuid[]);
select is(pg_temp.zywe(), 'a1 a2 a3 a4 a5 b1 b2 b3', 'wraca swoje, baza z innej strony nie');
update public.page_blocks set deleted_at = null where id = 'b0000000-0000-0000-0000-000000000005';

-- ---------- Kosz: wiersz i strona ----------
select public.delete_page_rows(array['e0000000-0000-0000-0000-000000000001']::uuid[]);
select is(pg_temp.zywe(), 'a1 a2 a3 a5 b1 b5', 'wiersz zabiera swoje bazy i podstrony');
select is((select count(*)::int from public.trash_page_databases()), 0, 'bez osobnych wpisów');
select throws_ok($$select public.create_page_database('b0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', '{}', '[]', '[]')$$, 'P0001', 'parent_in_trash', 'nowa baza w wierszu z Kosza odrzucona');
do $$
declare v_detail text;
begin
  update public.page_blocks set deleted_at = null where id = 'b0000000-0000-0000-0000-000000000002';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  perform set_config('test.detail', sqlerrm || ': ' || v_detail, true);
end $$;
select is(current_setting('test.detail'), 'parent_in_trash: Remont', 'wyjątek podaje nazwę wiersza');
-- Ostatnie znaki zamykanego panelu: baza wypada z grupy wiersza, podstrona w niej zostaje
select is(public.save_row_body('e0000000-0000-0000-0000-000000000001', '[{"id":"d0000000-0000-0000-0000-000000000006","type":"page","props":{"ref":"a0000000-0000-0000-0000-000000000004"}}]', 1, array['b0000000-0000-0000-0000-000000000002']::uuid[], array['a0000000-0000-0000-0000-000000000004']::uuid[]), 2, 'wiersz z Kosza przyjmuje treść');
select public.restore_page_rows(array['e0000000-0000-0000-0000-000000000001']::uuid[]);
select is(pg_temp.zywe(), 'a1 a2 a3 a4 a5 b1 b5', 'wiersz wraca bez bazy usuniętej wcześniej z treści');
update public.page_blocks set deleted_at = null where id = 'b0000000-0000-0000-0000-000000000002';
select is(pg_temp.zywe(), 'a1 a2 a3 a4 a5 b1 b2 b3 b5', 'a ona wraca osobno ze swoją zawartością');

update public.pages set deleted_at = now() where id = 'a0000000-0000-0000-0000-000000000003';
update public.pages set deleted_at = clock_timestamp() where id = 'a0000000-0000-0000-0000-000000000001';
select is(pg_temp.zywe(), 'a5 b1 b2 b3 b5', 'strona zabiera podstrony, a bazy trzymają się strony');
do $$
declare v_detail text;
begin
  update public.pages set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000002';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  perform set_config('test.detail', sqlerrm || ': ' || v_detail, true);
end $$;
select is(current_setting('test.detail'), 'parent_in_trash: Dokument', 'wyjątek podaje tytuł strony nadrzędnej');
update public.pages set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000001';
select is(pg_temp.zywe(), 'a1 a2 a4 a5 b1 b2 b3 b5', 'wraca dokładnie grupa, wcześniej usunięta podstrona nie');
update public.pages set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000003';
-- Wiersz usunięty już na stronie z Kosza nie blokuje powrotu strony
update public.pages set deleted_at = clock_timestamp() where id = 'a0000000-0000-0000-0000-000000000001';
select public.delete_page_rows(array['e0000000-0000-0000-0000-000000000001']::uuid[]);
select lives_ok($$update public.pages set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000001'$$, 'strona wraca, choć wiersz jednej podstrony jest w Koszu');
select is(pg_temp.zywe(), 'a1 a2 a3 a5 b1 b5', 'ta podstrona czeka w Koszu');
select public.restore_page_rows(array['e0000000-0000-0000-0000-000000000001']::uuid[]);
update public.pages set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000004';

-- ---------- Kopia bazy ----------
select public.save_row_body('e0000000-0000-0000-0000-000000000001', '[{"id":"d0000000-0000-0000-0000-000000000005","type":"callout","children":[{"id":"d0000000-0000-0000-0000-000000000006","type":"database","props":{"ref":"b0000000-0000-0000-0000-000000000002"}}]},{"id":"d0000000-0000-0000-0000-000000000007","type":"page","props":{"ref":"a0000000-0000-0000-0000-000000000004"}},
  {"id":"d0000000-0000-0000-0000-000000000008","type":"image","props":{"url":"img:00000000-0000-0000-0000-00000000000a/foto.png"}}]', 2);
insert into public.page_rows (id, block_id, values, deleted_at) values ('e0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000001', '{"f0000000-0000-0000-0000-000000000001":"Usunięty"}', now());
select lives_ok($$select public.clone_page_database('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000005', null)$$, 'kopia bazy na inną stronę');
select lives_ok($$select public.clone_page_database('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000005', null)$$, 'ponowienie nic nie robi');
select results_eq($$select n.values ->> f.id::text, r.parent_id is not null, n.icon, n.id <> r.id
    from public.page_rows as n
    join public.page_fields as f on f.block_id = n.block_id and f.is_title
    join public.page_rows as r on r.block_id = 'b0000000-0000-0000-0000-000000000001' and r.values ->> 'f0000000-0000-0000-0000-000000000001' = n.values ->> f.id::text
    where n.block_id = 'b0000000-0000-0000-0000-000000000006' order by n.position$$,
  $$select r.values ->> 'f0000000-0000-0000-0000-000000000001', r.parent_id is not null, r.icon, true from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000001' and r.deleted_at is null order by r.position$$,
  'te same żywe wiersze z nowymi id');
select is((select n.values ->> f.id::text from public.page_rows as k join public.page_rows as n on n.id = k.parent_id
    join public.page_fields as f on f.block_id = n.block_id and f.is_title where k.block_id = 'b0000000-0000-0000-0000-000000000006'), 'Remont', 'podwiersz pod kopią nadrzędnego');
select is((select b.content::text || (select string_agg(f.config::text, '' order by f.position) from public.page_fields as f where f.block_id = b.id)
    || (select string_agg(r.values::text || r.body::text, '') from public.page_rows as r where r.block_id = b.id)
    from public.page_blocks as b where b.id = 'b0000000-0000-0000-0000-000000000006') ~ '([fe]0000000|b0000000)-', false, 'w kopii nie ma żadnego starego id kolumny, wiersza ani bazy');
select results_eq($$select b.content ->> 'title', b.content #>> '{settings,views,0,filters,0,field_id}' = k.id::text, b.content #>> '{settings,views,0,hidden_field_ids,0}' = o.id::text,
      (b.content #> '{settings,column_widths}') ->> k.id::text, o.config ->> 'cycle_field_id' = k.id::text, s.config ->> 'default_option', b.content #>> '{settings,views,0,group_by}' = s.id::text
    from public.page_blocks as b
    join public.page_fields as k on k.block_id = b.id and k.name = 'Kwota'
    join public.page_fields as o on o.block_id = b.id and o.name = 'Odnowienie'
    join public.page_fields as s on s.block_id = b.id and s.name = 'Status'
    where b.id = 'b0000000-0000-0000-0000-000000000006'$$,
  $$values ('Zakupy'::text, true, true, '120'::text, true, 'o1'::text, true)$$, 'tytuł, filtry, szerokości i ustawienia kolumn wskazują na nowe kolumny, opcje zostają');
select results_eq($$with recursive bazy as (
      select b.id, b.row_id, b.page_id, b.content, 0 as poziom from public.page_blocks as b where b.id = 'b0000000-0000-0000-0000-000000000006'
      union all select b.id, b.row_id, b.page_id, b.content, d.poziom + 1 from bazy as d join public.page_rows as r on r.block_id = d.id join public.page_blocks as b on b.row_id = r.id)
    select d.poziom, d.content ->> 'title', d.page_id,
      d.poziom = 0 or exists (select 1 from public.page_rows as r where r.id = d.row_id and jsonb_path_exists(r.body, '$.**.props.ref ? (@ == $id)', jsonb_build_object('id', d.id)))
    from bazy as d order by d.poziom$$,
  $$values (0, 'Zakupy'::text, 'a0000000-0000-0000-0000-000000000005'::uuid, true), (1, 'Faktury', 'a0000000-0000-0000-0000-000000000005', true), (2, 'Pozycje', 'a0000000-0000-0000-0000-000000000005', true)$$, 'bazy z treści wierszy skopiowane w głąb i podpięte w treści');
select ok((select r.body @> '[{"props":{"ref":"a0000000-0000-0000-0000-000000000004"}},{"props":{"url":"img:00000000-0000-0000-0000-00000000000a/foto.png"}}]'
    from public.page_rows as r join public.page_fields as f on f.block_id = r.block_id and f.is_title where r.block_id = 'b0000000-0000-0000-0000-000000000006' and r.values ->> f.id::text = 'Remont'),
  'podstrona i zdjęcie w kopii są te same');
-- Wklejenie bazy do wiersza jej własnej zagnieżdżonej bazy nie zapętla się
select lives_ok($$select public.clone_page_database('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000004')$$, 'kopia w głąb samej siebie');
select is((select count(*)::int from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000007'), 3, 'ma tyle wierszy, co oryginał');
delete from public.page_blocks where id = 'b0000000-0000-0000-0000-000000000007';
select is((select count(*)::int from public.page_blocks as b where b.page_id = 'a0000000-0000-0000-0000-000000000001'), 3, 'usunięta na zawsze zabiera bazy ze swoich wierszy');

-- „Wytnij i wklej” na innej stronie: baza jest już w Koszu razem z bazą ze swojego wiersza
update public.page_blocks set deleted_at = now() where id = 'b0000000-0000-0000-0000-000000000001';
select lives_ok($$select public.clone_page_database('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000005', null)$$, 'kopia bazy z Kosza');
select is((select count(*)::int from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000007'), 3, 'ma wszystkie wiersze');
select results_eq($$select count(*)::int, bool_and(b.deleted_at is null) from public.page_blocks as b
  where b.row_id in (select r.id from public.page_rows as r where r.block_id = 'b0000000-0000-0000-0000-000000000007')$$, $$values (1, true)$$, 'i żywą kopię bazy z wiersza');
delete from public.page_blocks where id = 'b0000000-0000-0000-0000-000000000007';
update public.page_blocks set deleted_at = null where id = 'b0000000-0000-0000-0000-000000000001';

-- ---------- Duplikat strony ----------
select public.save_page_body('a0000000-0000-0000-0000-000000000001', '[{"id":"d0000000-0000-0000-0000-000000000001","type":"toggleListItem","children":[{"id":"d0000000-0000-0000-0000-000000000002","type":"database","props":{"ref":"b0000000-0000-0000-0000-000000000001"}}]},{"id":"d0000000-0000-0000-0000-000000000003","type":"page","props":{"ref":"a0000000-0000-0000-0000-000000000002"}}]', 2, '{}', '{}');
update public.pages set favorite = true, color = '#9a3412', icon = 'lucide:file#2' where id = 'a0000000-0000-0000-0000-000000000001';
select set_config('test.kopia', public.duplicate_page('a0000000-0000-0000-0000-000000000001', 'Dokument (kopia)')::text, true);
select results_eq($$select p.title, p.icon, p.cover::int, p.narrow, p.color, p.favorite, p.template_key, p.parent_id, p.position = (select max(x.position) from public.pages as x) from public.pages as p where p.id = current_setting('test.kopia')::uuid$$,
  $$values ('Dokument (kopia)'::text, 'lucide:file#2'::text, 3, true, '#9a3412'::text, false, null::text, null::uuid, true)$$, 'wygląd jak w oryginale, na końcu, bez gwiazdki');
select results_eq($$select p.body #>> '{0,children,0,props,ref}' = b.id::text, p.body #>> '{1,props,ref}' from public.pages as p join public.page_blocks as b on b.page_id = p.id and b.row_id is null
    where p.id = current_setting('test.kopia')::uuid$$, $$values (true, 'a0000000-0000-0000-0000-000000000002'::text)$$, 'dokument prowadzi do kopii bazy i tej samej podstrony');
select is((select count(*)::int from public.page_blocks as b where b.page_id = current_setting('test.kopia')::uuid), 3, 'razem z bazami z wierszy');
select is((select count(*)::int from public.pages as p where p.parent_id = current_setting('test.kopia')::uuid), 0, 'podstrony nieskopiowane');
select is(public.save_page_body(current_setting('test.kopia')::uuid, '[]', 0, '{}', '{}'), 1, 'kopia ma własną wersję');
-- Strona sprzed dokumentu, założona przez stary kod
select set_config('test.dawna', public.create_page(p_title => 'Strony WWW', p_icon => 'lucide:globe', p_template_key => 'websites', p_blocks => '[
  {"type":"table","content":{"title":"Pierwsza"},"fields":[{"name":"Nazwa","type":"text","is_title":true}],"rows":[{"values":{}}]},{"type":"table","content":{"title":"Druga"}}]')::text, true);
update public.pages set description = 'Opis' where id = current_setting('test.dawna')::uuid;
select set_config('test.kopia', public.duplicate_page(current_setting('test.dawna')::uuid, 'Kopia')::text, true);
select results_eq($$select p.body is null, p.description, p.template_key, (select string_agg(b.content ->> 'title', ' ' order by b.position) from public.page_blocks as b where b.page_id = p.id) from public.pages as p where p.id = current_setting('test.kopia')::uuid$$,
  $$values (true, 'Opis'::text, null::text, 'Pierwsza Druga'::text)$$, 'bez dokumentu: opis i bazy po kolei, dokument dalej pusty');

-- ---------- Szablon w pustej bazie ----------
select throws_ok($$select public.set_page_database('b0000000-0000-0000-0000-000000000001', '{}', '[]', '[]')$$, 'P0001', 'database_not_empty', 'baza z wierszami nie zmienia kolumn');
select public.set_page_database('b0000000-0000-0000-0000-000000000005', '{"title":"Filmy"}', '[{"id":"f0000000-0000-0000-0000-000000000008","name":"Film","type":"text","is_title":true}]', '[{"values":{"f0000000-0000-0000-0000-000000000008":"Diuna"},"icon":"lucide:film#1"}]');
select results_eq($$select b.content ->> 'title', f.name, r.values ->> 'f0000000-0000-0000-0000-000000000008', r.icon from public.page_blocks as b join public.page_fields as f on f.block_id = b.id join public.page_rows as r on r.block_id = b.id where b.id = 'b0000000-0000-0000-0000-000000000005'$$,
  $$values ('Filmy'::text, 'Film'::text, 'Diuna'::text, 'lucide:film#1'::text)$$, 'pusta baza przyjmuje szablon');
update public.page_rows set deleted_at = now() where block_id = 'b0000000-0000-0000-0000-000000000005';
select throws_ok($$select public.set_page_database('b0000000-0000-0000-0000-000000000005', '{}', '[]', '[]')$$, 'P0001', 'database_not_empty', 'wiersz w Koszu też się liczy');

-- Strona z dokumentem nie zamienia się w moduł Subskrypcje
insert into public.pages (id, title, template_key, body) values ('a0000000-0000-0000-0000-000000000008', 'Moje opłaty', 'subscriptions', '[]');
select public.create_page_database('b0000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000008', null, '{}', '[{"id":"00000000-0000-0000-0000-000000000101","name":"Nazwa","type":"text","is_title":true},{"id":"00000000-0000-0000-0000-000000000102","name":"Kwota","type":"recurring"},
  {"id":"00000000-0000-0000-0000-000000000103","name":"Aktywna","type":"checkbox"},{"name":"Odnowienie","type":"renewal","config":{"cycle_field_id":"00000000-0000-0000-0000-000000000102","active_field_id":"00000000-0000-0000-0000-000000000103"}}]', '[]');
select isnt(public.ensure_subscriptions_page('[{"type":"table","fields":[{"id":"00000000-0000-0000-0000-000000000201","name":"Nazwa","type":"text","is_title":true},{"id":"00000000-0000-0000-0000-000000000202","name":"Kwota","type":"recurring"},
  {"id":"00000000-0000-0000-0000-000000000203","name":"Aktywna","type":"checkbox"},{"name":"Odnowienie","type":"renewal","config":{"cycle_field_id":"00000000-0000-0000-0000-000000000202","active_field_id":"00000000-0000-0000-0000-000000000203"}}]}]'),
  'a0000000-0000-0000-0000-000000000008'::uuid, 'strona z dokumentem zostaje zwykłą stroną');

-- ---------- B: cudze dane ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
insert into public.pages (id, title) values ('a0000000-0000-0000-0000-000000000009', 'B');
select throws_ok($$select public.save_page_body('a0000000-0000-0000-0000-000000000001', '[]', 0, '{}', '{}')$$, 'P0002', null, 'B nie zapisze dokumentu A');
select throws_ok($$select public.save_row_body('e0000000-0000-0000-0000-000000000001', '[]', 0, '{}', '{}')$$, 'P0002', null, 'ani treści wiersza');
select throws_ok($$select public.clone_page_database('b0000000-0000-0000-0000-000000000001', gen_random_uuid(), 'a0000000-0000-0000-0000-000000000009', null)$$, 'P0002', null, 'ani nie skopiuje bazy');
select throws_ok($$select public.duplicate_page('a0000000-0000-0000-0000-000000000001', 'x')$$, 'P0002', null, 'ani strony');
select throws_ok($$select public.set_page_database('b0000000-0000-0000-0000-000000000005', '{}', '[]', '[]')$$, 'P0002', null, 'ani nie zmieni bazy');
select throws_ok($$select public.create_page_database(gen_random_uuid(), 'a0000000-0000-0000-0000-000000000001', null, '{}', '[]', '[]')$$, '42501', null, 'ani nie doda bazy do strony A');
select throws_ok($$select public.create_page_database(gen_random_uuid(), 'a0000000-0000-0000-0000-000000000009', 'e0000000-0000-0000-0000-000000000001', '{}', '[]', '[]')$$, 'P0002', null, 'ani do wiersza A');
select throws_ok($$insert into public.pages (title, parent_id) values ('x', 'a0000000-0000-0000-0000-000000000001')$$, 'P0002', null, 'ani podstrony pod stroną A');
select public.save_page_body('a0000000-0000-0000-0000-000000000009', '[]', 0, array['b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002']::uuid[], array['b0000000-0000-0000-0000-000000000005']::uuid[]);
select is((select count(*)::int from public.trash_page_databases()), 0, 'B nie widzi Kosza A');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('page-icons', '00000000-0000-0000-0000-00000000000b/i.png')$$, 'B wgrywa ikonę do swojego folderu');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('page-icons', '00000000-0000-0000-0000-00000000000a/i.png')$$, '42501', null, 'a do cudzego nie');
reset role;
select ok((select bool_and(p.deleted_at is null) from public.pages as p where p.id in ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002')) and (select b.deleted_at is null from public.page_blocks as b where b.id = 'b0000000-0000-0000-0000-000000000001'), 'dane A nietknięte');
select is((select count(*)::int from storage.objects as o where o.bucket_id = 'page-icons'), 1, 'ikona B leży');

-- ---------- C (Free): 3 bazy danych ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
insert into public.pages (id, title, position) select ('c0000000-0000-0000-0000-00000000000' || n)::uuid, 'c' || n, n from generate_series(1, 6) as n;
select public.create_page_database('c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', null, '{}', '[{"name":"Nazwa","type":"text","is_title":true}]', '[{"id":"c0000000-0000-0000-0000-000000000007","values":{}}]');
select public.create_page_database('c0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000007', '{}', '[]', '[]');
select public.create_page_database('c0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000002', null, '{}', '[]', '[]');
select throws_ok($$select public.create_page_database('c0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000003', null, '{}', '[]', '[]')$$, 'P0001', 'limit_free:pages', 'czwarta baza odrzucona, liczy się też ta w wierszu');
select lives_ok($$select public.create_page_database('c0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000002', null, '{}', '[]', '[]')$$, 'ponowienie przy pełnym limicie przechodzi');
select throws_ok($$select public.create_page(p_title => 'x', p_icon => '', p_template_key => 'sites', p_blocks => '[{"type":"table"}]')$$, 'P0001', 'limit_free:pages', 'stary kod dostaje ten sam błąd');
select lives_ok($$select public.create_page('bez bazy', '', null, '[]')$$, 'strona bez bazy przechodzi');
select throws_ok($$select public.duplicate_page('c0000000-0000-0000-0000-000000000002', 'x')$$, 'P0001', 'limit_free:pages', 'kopia strony z bazą ponad limit odrzucona');
select lives_ok($$select public.duplicate_page('c0000000-0000-0000-0000-000000000003', 'x')$$, 'a kopia strony bez bazy nie');
select lives_ok($$select public.ensure_passwords_page()$$, 'Hasła powstają przy pełnym limicie');
select lives_ok($$select public.ensure_subscriptions_page('[{"type":"table","fields":[{"name":"Nazwa","type":"text","is_title":true},{"id":"00000000-0000-0000-0000-000000000302","name":"Kwota","type":"recurring"},
  {"id":"00000000-0000-0000-0000-000000000303","name":"Aktywna","type":"checkbox"},{"name":"Odnowienie","type":"renewal","config":{"cycle_field_id":"00000000-0000-0000-0000-000000000302","active_field_id":"00000000-0000-0000-0000-000000000303"}}]}]')$$, 'Subskrypcje też');
-- Strona c1 z dwiema bazami idzie do Kosza, w jej miejsce wchodzi jedna
update public.pages set deleted_at = now() where id = 'c0000000-0000-0000-0000-000000000001';
select public.create_page_database('c0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000003', null, '{}', '[]', '[]');
select throws_ok($$update public.pages set deleted_at = null where id = 'c0000000-0000-0000-0000-000000000001'$$, 'P0001', 'limit_free:pages', 'strona z 2 bazami nie wraca przy 2 innych');
select is(public.save_page_body('c0000000-0000-0000-0000-000000000003', '[]', 0, array['c0000000-0000-0000-0000-000000000004']::uuid[], '{}'), 1, 'usunięcie bazy zwalnia miejsce');
select lives_ok($$update public.pages set deleted_at = null where id = 'c0000000-0000-0000-0000-000000000001'$$, 'przy jednej innej strona wraca');
select throws_ok($$select public.save_page_body('c0000000-0000-0000-0000-000000000003', '[{"id":"1"}]', 1, '{}', array['c0000000-0000-0000-0000-000000000004']::uuid[])$$, 'P0001', 'limit_free:pages', 'przywrócenie bazy ponad limit odrzucone');
select is((select p.body from public.pages as p where p.id = 'c0000000-0000-0000-0000-000000000003'), '[]'::jsonb, 'razem z zapisem');
update public.pages set deleted_at = now() where id = 'c0000000-0000-0000-0000-000000000005';
select lives_ok($$update public.pages set deleted_at = null where id = 'c0000000-0000-0000-0000-000000000005'$$, 'strona bez baz wraca zawsze');
-- Wiersz z bazą w treści: usunięcie i przywrócenie
select public.delete_page_rows(array['c0000000-0000-0000-0000-000000000007']::uuid[]);
update public.page_blocks set deleted_at = null where id = 'c0000000-0000-0000-0000-000000000004';
select throws_ok($$select public.restore_page_rows(array['c0000000-0000-0000-0000-000000000007']::uuid[])$$, 'P0001', 'limit_free:pages', 'wiersz z bazą nie wraca ponad limit');

-- ---------- Zdjęcia ----------
reset role;
select set_config('request.jwt.claims', '', true);
insert into storage.objects (bucket_id, name) select 'page-images', '00000000-0000-0000-0000-00000000000b/' || n from unnest(array['strona.png', 'wiersz.png', 'dawne.png', 'kosz.png', 'wolne.png']) as n;
update public.pages set body = '[{"type":"toggleListItem","children":[{"type":"callout","children":[{"type":"image","props":{"url":"img:00000000-0000-0000-0000-00000000000b/strona.png"}}]}]}]' where id = 'a0000000-0000-0000-0000-000000000009';
insert into public.pages (id, user_id, title, body, deleted_at) values ('a0000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-00000000000b', 'Kosz', '[{"type":"image","props":{"url":"img:00000000-0000-0000-0000-00000000000b/kosz.png"}}]', now());
insert into public.page_blocks (id, user_id, page_id, type, deleted_at) values ('b0000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000009', 'table', now());
insert into public.page_rows (user_id, block_id, body) values
  ('00000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000009', '[{"type":"quote","children":[{"type":"image","props":{"url":"img:00000000-0000-0000-0000-00000000000b/wiersz.png"}}]},{"type":"bookmark","props":{"url":"https://example.com"}}]'),
  ('00000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000009', '[{"id":"1","t":"img","v":"","path":"00000000-0000-0000-0000-00000000000b/dawne.png"}]');
select public.stale_page_images(1);
update public.page_images_unused set since = now() - interval '25 hours';
select results_eq($$select * from public.stale_page_images(10)$$, $$values ('00000000-0000-0000-0000-00000000000b/wolne.png'::text)$$,
  'zdjęcia ze strony, wiersza, dawnego zapisu i Kosza są używane');
update public.pages set body = '[{"type":"image","props":{"url":"img:00000000-0000-0000-0000-00000000000b/wolne.png"}}]' where id = 'a0000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.stale_page_images(10)), 1, 'cudzy dokument nie trzyma pliku');

-- ---------- Usuwanie na zawsze ----------
delete from public.page_rows where id = 'e0000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.page_blocks as b where b.id in ('b0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000003')) + (select count(*)::int from public.pages as p where p.id = 'a0000000-0000-0000-0000-000000000004'), 0, 'wiersz usunięty na zawsze zabiera bazy i podstrony');
update public.pages set deleted_at = now() - interval '40 days' where id = 'a0000000-0000-0000-0000-000000000001';
select lives_ok($$select public.purge_trash()$$, 'czyszczenie Kosza przechodzi');
select is((select count(*)::int from public.pages as p where p.id in ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003')), 0, 'strona znika razem z podstronami');
select is((select count(*)::int from public.pages as p where p.id = 'a0000000-0000-0000-0000-000000000005'), 1, 'inne zostają');
select lives_ok($$delete from auth.users where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c')$$, 'usunięcie kont przechodzi');
select is((select count(*)::int from public.pages) + (select count(*)::int from public.page_blocks) + (select count(*)::int from public.page_rows), 0, 'i nic nie zostaje');

select * from finish();
rollback;
