begin;
select plan(16);

-- A: moduły z katalogu i nawyk. B: próbuje zmienić cudze hidden i pinned.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
insert into public.habits (id, user_id, name) values
  ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000000a', 'Czytanie');

-- Nowe kolumny: not null, domyślnie false.
select ok((select c.column_default = 'false' and c.is_nullable = 'NO' from information_schema.columns as c
  where c.table_schema = 'public' and c.table_name = 'pages' and c.column_name = 'hidden'), 'pages.hidden not null, domyślnie false');
select ok((select c.column_default = 'false' and c.is_nullable = 'NO' from information_schema.columns as c
  where c.table_schema = 'public' and c.table_name = 'habits' and c.column_name = 'pinned'), 'habits.pinned not null, domyślnie false');

-- Constrainty tabeli (jako właściciel, bez create_page).
select throws_ok(
  $$insert into public.pages (user_id, title, template_key) values ('00000000-0000-0000-0000-00000000000a', 'x', 'empty')$$,
  '23514', null, 'template_key empty odrzucony przez constraint');
select throws_ok(
  $$insert into public.pages (user_id, title) values ('00000000-0000-0000-0000-00000000000a', 'x')$$,
  '23502', null, 'strona bez template_key odrzucona');

select hasnt_function('public', 'duplicate_page', ARRAY['uuid'], 'duplicate_page usunięta');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select throws_ok($$select public.create_page('Pusta', '', 'empty', '[]'::jsonb)$$,
  'P0001', 'modul_spoza_katalogu', 'create_page odrzuca empty');
select throws_ok($$select public.create_page('Bez szablonu', '', null, '[]'::jsonb)$$,
  'P0001', 'modul_spoza_katalogu', 'create_page odrzuca brak szablonu');

-- Strona powstaje w osobnym zapytaniu, bo snapshot zapytania nie widzi wiersza dodanego przez funkcję.
select set_config('test.books1', public.create_page('Książki', '', 'books',
  '[{"type":"table","content":{},"fields":[{"name":"Tytuł","type":"text","config":{},"is_title":true}],"rows":[]}]'::jsonb)::text, true);
select is((select count(*)::int from public.pages as p where p.id = current_setting('test.books1')::uuid and p.template_key = 'books'),
  1, 'create_page z books tworzy moduł');

select throws_ok($$select public.create_page('Książki 2', '', 'books', '[]'::jsonb)$$,
  '23505', 'duplicate key value violates unique constraint "pages_one_module_per_kind"', 'drugi żywy moduł books odrzucony');

-- Moduł w koszu nie blokuje nowego, ale stary nie wróci obok nowego.
update public.pages set deleted_at = now() where id = current_setting('test.books1')::uuid;
select set_config('test.books2', public.create_page('Książki', '', 'books', '[]'::jsonb)::text, true);
select is((select count(*)::int from public.pages as p where p.id = current_setting('test.books2')::uuid and p.deleted_at is null),
  1, 'po wysłaniu do kosza nowy moduł books powstaje');
select throws_ok(
  format('update public.pages set deleted_at = null where id = %L', current_setting('test.books1')),
  '23505', 'duplicate key value violates unique constraint "pages_one_module_per_kind"', 'przywrócenie drugiego modułu books odrzucone');

-- Bloki tylko tabelowe.
select throws_ok(
  format('insert into public.page_blocks (page_id, type) values (%L, ''text'')', current_setting('test.books2')),
  '23514', null, 'blok text odrzucony');

-- Własne hidden zmienia A.
with upd as (update public.pages set hidden = true where id = current_setting('test.books2')::uuid returning 1)
select is((select count(*)::int from upd), 1, 'A ukrywa swój moduł');

-- B nie zmieni hidden ani pinned u A (RLS).
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
with upd as (update public.pages set hidden = false where id = current_setting('test.books2')::uuid returning 1)
select is((select count(*)::int from upd), 0, 'B nie zmienia hidden strony A');
with upd as (update public.habits set pinned = true where id = '00000000-0000-0000-0000-0000000a0001' returning 1)
select is((select count(*)::int from upd), 0, 'B nie zmienia pinned nawyku A');

reset role;
select is((select p.hidden from public.pages as p where p.id = current_setting('test.books2')::uuid), true,
  'hidden strony A bez zmian po próbie B');

select * from finish();
rollback;
