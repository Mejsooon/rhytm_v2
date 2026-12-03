begin;
select plan(7);

-- Migracja 20261214100000_ksiazki_postep dodaje pole funkcją ksiazki_dodaj_postep(); pgTAP działa już po niej,
-- więc strony testowe wstawiamy tu i wołamy tę samą funkcję (jako właściciel, bez RLS).
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-0000000000f1', 'kp1@test.pl'),
  -- drugi użytkownik: jeden żywy moduł Książek na konto (pages_one_module_per_kind)
  ('00000000-0000-0000-0000-0000000000f2', 'kp2@test.pl');

insert into public.pages (id, user_id, title, template_key)
values
  ('00000000-0000-0000-0000-00000000f101', '00000000-0000-0000-0000-0000000000f1', 'Książki', 'books'),
  ('00000000-0000-0000-0000-00000000f201', '00000000-0000-0000-0000-0000000000f2', 'Książki', 'books'),
  ('00000000-0000-0000-0000-00000000f301', '00000000-0000-0000-0000-0000000000f1', 'Projekty', 'projects');

insert into public.page_blocks (id, user_id, page_id, type, position, content)
values
  ('00000000-0000-0000-0000-00000000f102', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000f101',
   'table', 0, '{}'::jsonb),
  ('00000000-0000-0000-0000-00000000f202', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000f201',
   'table', 0, '{}'::jsonb),
  ('00000000-0000-0000-0000-00000000f302', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000f301',
   'table', 0, '{}'::jsonb);

insert into public.page_fields (id, user_id, block_id, name, type, config, position, is_title)
values
  ('00000000-0000-0000-0000-00000000f103', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000f102', 'Tytuł', 'text', '{}'::jsonb, 0, true),
  ('00000000-0000-0000-0000-00000000f104', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000f102', 'Ocena', 'rating', '{}'::jsonb, 3, false),
  -- blok, który ma już „Postęp”: bez duplikatu
  ('00000000-0000-0000-0000-00000000f203', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000f202', 'Tytuł', 'text', '{}'::jsonb, 0, true),
  ('00000000-0000-0000-0000-00000000f204', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000f202', 'Postęp', 'number', '{}'::jsonb, 1, false),
  ('00000000-0000-0000-0000-00000000f303', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000f302', 'Nazwa', 'text', '{}'::jsonb, 0, true);

select public.ksiazki_dodaj_postep();
-- Druga runda nic nie dodaje (idempotencja)
select public.ksiazki_dodaj_postep();

select is(
  (select count(*)::int from public.page_fields as f
   where f.block_id = '00000000-0000-0000-0000-00000000f102' and f.name = 'Postęp'),
  1, 'blok Książek bez pola dostaje jedno pole Postęp (także po drugim wywołaniu)');
select is(
  (select f.type || ' ' || f.config::text || ' ' || f.position || ' ' || f.is_title from public.page_fields as f
   where f.block_id = '00000000-0000-0000-0000-00000000f102' and f.name = 'Postęp'),
  'number {"number_format": "percent"} 4 false', 'Postęp: liczba w procentach na końcu listy pól');
select is(
  (select f.user_id from public.page_fields as f
   where f.block_id = '00000000-0000-0000-0000-00000000f102' and f.name = 'Postęp'),
  '00000000-0000-0000-0000-0000000000f1'::uuid, 'pole należy do właściciela bloku');
select is(
  (select count(*)::int from public.page_fields as f
   where f.block_id = '00000000-0000-0000-0000-00000000f202' and f.name = 'Postęp'),
  1, 'blok z istniejącym polem Postęp nie dostaje duplikatu');
select is(
  (select f.id::text || ' ' || f.user_id::text || ' ' || f.config::text from public.page_fields as f
   where f.block_id = '00000000-0000-0000-0000-00000000f202' and f.name = 'Postęp'),
  '00000000-0000-0000-0000-00000000f204 00000000-0000-0000-0000-0000000000f2 {}',
  'istniejące pole Postęp drugiego użytkownika zostaje bez zmian');
select is(
  (select count(*)::int from public.page_fields as f where f.block_id = '00000000-0000-0000-0000-00000000f302'),
  1, 'moduł Projekty nietknięty');
select is(has_function_privilege('authenticated', 'public.ksiazki_dodaj_postep()', 'execute'), false,
  'authenticated nie wykonuje ksiazki_dodaj_postep');

select * from finish();
rollback;
