begin;
select plan(13);

-- Użytkownicy A i B.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
-- Test nie dotyczy limitów planu Free
update public.profiles set plan = 'pro';

-- Od teraz jako zalogowany A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- 1. Nowe typy pól przechodzą, nieznany typ (formula) daje błąd constraintu 23514, Sekret poza modułem dalej blokuje strażnik.
select set_config('test.plain', public.create_page('Zwykła', '', 'projects',
  '[{"type":"table","content":{"name":"","settings":{}},"fields":[{"name":"Nazwa","type":"text","config":{},"is_title":true}],"rows":[]}]'::jsonb)::text, true);
select set_config('test.plain_block', (select b.id::text from public.page_blocks as b where b.page_id = current_setting('test.plain')::uuid), true);

select lives_ok(
  format('insert into public.page_fields (block_id, name, type, position) values (%L, ''Kwota'', ''recurring'', 1)', current_setting('test.plain_block')),
  'pole recurring przechodzi');
select lives_ok(
  format('insert into public.page_fields (block_id, name, type, position) values (%L, ''Odnowienie'', ''renewal'', 2)', current_setting('test.plain_block')),
  'pole renewal przechodzi');
select throws_ok(
  format('insert into public.page_fields (block_id, name, type, position) values (%L, ''Wzór'', ''formula'', 3)', current_setting('test.plain_block')),
  '23514', null, 'pole formula odrzucone przez constraint typu');
-- 2. Sekret poza stroną systemową dalej jest blokowany (strażnik page_fields_guard).
select throws_ok(
  format('insert into public.page_fields (block_id, name, type, position) values (%L, ''Tajne'', ''secret'', 4)', current_setting('test.plain_block')),
  'P0001', 'Pole Sekret jest dostępne tylko w module Hasła', 'Sekret poza modułem Haseł nadal zablokowany');

-- 3. Strona Subscriptions z polami recurring i renewal wskazującymi pola z p_blocks (id z klienta).
select set_config('test.sub', public.create_page('Subscriptions', 'lucide:wallet', 'subscriptions',
  '[{"id":"b2000000-0000-0000-0000-00000000000a","type":"table","content":{"name":"","settings":{"sort":[{"field_id":"f2000000-0000-0000-0000-000000000002","dir":"asc"}]}},
     "fields":[
       {"id":"f2000000-0000-0000-0000-000000000001","name":"Nazwa","type":"text","config":{},"is_title":true},
       {"id":"f2000000-0000-0000-0000-000000000002","name":"Kwota cykliczna","type":"recurring","config":{}},
       {"id":"f2000000-0000-0000-0000-000000000003","name":"Data odnowienia","type":"renewal","config":{"cycle_field_id":"f2000000-0000-0000-0000-000000000002","active_field_id":"f2000000-0000-0000-0000-000000000004"}},
       {"id":"f2000000-0000-0000-0000-000000000004","name":"Aktywna","type":"checkbox","config":{}}
     ],
     "rows":[{"values":{"f2000000-0000-0000-0000-000000000001":"Netflix","f2000000-0000-0000-0000-000000000002":{"amount":49.99,"cycle":"monthly"},"f2000000-0000-0000-0000-000000000003":"2026-12-01","f2000000-0000-0000-0000-000000000004":true}}]}]'::jsonb)::text, true);

select is((select count(*) from public.pages as p where p.id = current_setting('test.sub')::uuid and p.template_key = 'subscriptions'
  and p.icon = 'lucide:wallet'), 1::bigint, 'create_page tworzy stronę Subscriptions');
select is((select count(*) from public.page_fields as f where f.block_id = 'b2000000-0000-0000-0000-00000000000a'), 4::bigint,
  'strona Subscriptions ma 4 pola');
select is((select f.type from public.page_fields as f where f.id = 'f2000000-0000-0000-0000-000000000003'), 'renewal',
  'pole Data odnowienia ma typ renewal');

-- 4. delete_field(recurring) czyści cycle_field_id, zostawia active_field_id.
select public.delete_field('f2000000-0000-0000-0000-000000000002');
select ok((select not f.config ? 'cycle_field_id' and f.config ->> 'active_field_id' = 'f2000000-0000-0000-0000-000000000004'
  from public.page_fields as f where f.id = 'f2000000-0000-0000-0000-000000000003'),
  'delete_field(recurring) usuwa cycle_field_id i zostawia active_field_id');

-- 5. delete_field(checkbox) czyści active_field_id.
select public.delete_field('f2000000-0000-0000-0000-000000000004');
select ok((select not f.config ? 'active_field_id'
  from public.page_fields as f where f.id = 'f2000000-0000-0000-0000-000000000003'),
  'delete_field(checkbox) usuwa active_field_id');

-- 6. RLS: B nie widzi pól renewal użytkownika A.
select is((select count(*) from public.page_fields as f where f.type = 'renewal'), 2::bigint, 'A widzi swoje pola renewal (plain, oryginał)');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is((select count(*) from public.page_fields as f where f.type = 'renewal'), 0::bigint, 'B nie widzi pól renewal użytkownika A');

-- 7. Uprawnienia: anon nie wykonuje, authenticated wykonuje.
select is(has_function_privilege('anon', 'public.delete_field(uuid)', 'execute'), false, 'anon nie wykonuje delete_field');
select is(has_function_privilege('authenticated', 'public.delete_field(uuid)', 'execute'), true, 'authenticated wykonuje delete_field');

select * from finish();
rollback;
