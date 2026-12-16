begin;
select plan(17);

-- A: ma dawną stronę z szablonu (z kolumnami). B: przerobioną (bez kolumny odnowienia). Oboje na Free.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');

insert into public.pages (id, user_id, title, icon, template_key, position) values
  ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000000a', 'Moje opłaty', '', 'subscriptions', 0),
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000000b', 'Przerobiona', '', 'subscriptions', 0);
insert into public.page_blocks (id, user_id, page_id, type, position, content) values
  ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a001', 'table', 0, '{}'),
  ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b001', 'table', 0, '{}');
insert into public.page_fields (id, user_id, block_id, name, type, config, position, is_title) values
  ('00000000-0000-0000-0000-00000000af01', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a003', 'Nazwa', 'text', '{}', 0, true),
  ('00000000-0000-0000-0000-00000000af02', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a003', 'Kwota', 'recurring', '{}', 1, false),
  ('00000000-0000-0000-0000-00000000af04', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a003', 'Aktywna', 'checkbox', '{}', 3, false),
  ('00000000-0000-0000-0000-00000000af03', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a003', 'Odnowienie', 'renewal',
    '{"cycle_field_id":"00000000-0000-0000-0000-00000000af02","active_field_id":"00000000-0000-0000-0000-00000000af04"}', 2, false),
  ('00000000-0000-0000-0000-00000000bf01', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b003', 'Nazwa', 'text', '{}', 0, true);

-- Bloki nowego modułu (jak buildTemplateBlocks po stronie aplikacji)
select set_config('test.bloki', '[{"id":"00000000-0000-0000-0000-00000000b103","type":"table","content":{},"rows":[],"fields":[
  {"id":"00000000-0000-0000-0000-00000000b101","name":"Nazwa","type":"text","config":{},"is_title":true},
  {"id":"00000000-0000-0000-0000-00000000b102","name":"Kwota","type":"recurring","config":{},"is_title":false},
  {"id":"00000000-0000-0000-0000-00000000b104","name":"Odnowienie","type":"renewal","config":{"cycle_field_id":"00000000-0000-0000-0000-00000000b102","active_field_id":"00000000-0000-0000-0000-00000000b105"},"is_title":false},
  {"id":"00000000-0000-0000-0000-00000000b105","name":"Aktywna","type":"checkbox","config":{},"is_title":false}]}]', true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select is(public.ensure_subscriptions_page('[]'), '00000000-0000-0000-0000-00000000a001'::uuid, 'pasująca strona zostaje przejęta');
select results_eq(
  $$select p.title, p.icon, p.is_system from public.pages as p where p.id = '00000000-0000-0000-0000-00000000a001'$$,
  $$values ('Subskrypcje'::text, 'lucide:wallet'::text, true)$$, 'moduł ma stałą nazwę i ikonę');
select isnt(public.ensure_passwords_page(), '00000000-0000-0000-0000-00000000a001'::uuid, 'Hasła to osobna strona systemowa');
select is(public.ensure_subscriptions_page('[]'), '00000000-0000-0000-0000-00000000a001'::uuid, 'drugie wywołanie zwraca to samo');

select throws_ok($$delete from public.page_fields where id = '00000000-0000-0000-0000-00000000af02'$$,
  'P0001', 'Tej kolumny modułu nie można usunąć', 'kwoty nie da się usunąć');
select throws_ok($$update public.page_fields set type = 'text' where id = '00000000-0000-0000-0000-00000000af03'$$,
  'P0001', 'Tej kolumny modułu Subskrypcje nie można zmienić', 'typu odnowienia nie da się zmienić');
select throws_ok($$update public.page_fields set config = config - 'system' where id = '00000000-0000-0000-0000-00000000af04'$$,
  'P0001', 'Tej kolumny modułu Subskrypcje nie można zmienić', 'flagi kolumny nie da się zdjąć');
select lives_ok($$update public.page_fields set name = 'Cena' where id = '00000000-0000-0000-0000-00000000af02'$$, 'nazwę można zmienić');
select lives_ok(
  $$insert into public.page_fields (id, block_id, name, type, position) values
    ('00000000-0000-0000-0000-00000000af09', '00000000-0000-0000-0000-00000000a003', 'Notatka', 'text', 4)$$,
  'własną kolumnę można dodać');
select lives_ok($$delete from public.page_fields where id = '00000000-0000-0000-0000-00000000af09'$$, 'i usunąć');
select throws_ok($$update public.pages set deleted_at = now() where id = '00000000-0000-0000-0000-00000000a001'$$,
  'P0001', null, 'modułu nie da się wrzucić do kosza');
select throws_ok($$delete from public.pages where id = '00000000-0000-0000-0000-00000000a001'$$,
  'P0001', null, 'ani usunąć');

-- B: 3 zwykłe bazy (limit Free pełny), przerobiona nie pasuje → powstaje nowy moduł
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
insert into public.pages (title, icon, position, template_key) select 's' || n, '', n, 'subscriptions' from generate_series(1, 2) as n;
insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title in ('s1', 's2');
select lives_ok($$select public.ensure_subscriptions_page(current_setting('test.bloki')::jsonb)$$, 'moduł powstaje mimo pełnego limitu');
select results_eq(
  $$select p.is_system from public.pages as p where p.id = '00000000-0000-0000-0000-00000000b001'$$,
  $$values (false)$$, 'przerobiona strona zostaje zwykłą');
select is(
  (select count(*)::int from public.page_fields as f
   join public.page_blocks as b on b.id = f.block_id
   join public.pages as p on p.id = b.page_id
   where p.user_id = '00000000-0000-0000-0000-00000000000b' and p.is_system and f.config ->> 'system' = 'true'),
  3, 'nowy moduł ma 3 stałe kolumny');
select throws_ok($$insert into public.page_blocks (page_id, type) select p.id, 'table' from public.pages as p where p.title = 's1'$$,
  'P0001', 'limit_free:pages', 'limit liczy zwykłe bazy, nie moduły');

-- Usunięcie konta z modułem przechodzi
reset role;
select set_config('request.jwt.claims', '', true);
select lives_ok($$delete from auth.users where id = '00000000-0000-0000-0000-00000000000a'$$, 'usunięcie konta');

select * from finish();
rollback;
