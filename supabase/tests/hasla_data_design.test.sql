begin;
select plan(49);

-- Hasła: kolumny „Zmienione” i „2FA”, kategorie i liczniki. A ma stronę z ensure_passwords_page, B stary układ 6 kolumn.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
-- Test nie dotyczy limitów planu Free
update public.profiles set plan = 'pro';

-- Id kolumny na stronie Haseł zalogowanego
create function pg_temp.pole(p_name text)
returns text language sql as $$
  select f.id::text
  from public.page_fields as f
  join public.page_blocks as b on b.id = f.block_id
  join public.pages as p on p.id = b.page_id
  where p.user_id = auth.uid() and p.is_system and p.template_key = 'passwords' and f.name = p_name;
$$;
create function pg_temp.config()
returns jsonb language sql as $$
  select f.config from public.page_fields as f where f.id = pg_temp.pole('Kategoria')::uuid;
$$;
-- Nazwy kategorii w kolejności
create function pg_temp.kategorie()
returns text[] language sql as $$
  select array_agg(e.opt ->> 'label' order by e.ord)
  from jsonb_array_elements(pg_temp.config() -> 'options') with ordinality as e (opt, ord);
$$;
create function pg_temp.kat(p_label text)
returns text language sql as $$
  select e.opt ->> 'id' from jsonb_array_elements(pg_temp.config() -> 'options') as e (opt) where e.opt ->> 'label' = p_label;
$$;
-- Kategorie zapisane we wpisach (nazwa; nieznane id wprost, brak jako „-”), w kolejności id wpisów
create function pg_temp.wpisy()
returns text[] language sql as $$
  select array_agg(coalesce(
    (select e.opt ->> 'label' from jsonb_array_elements(pg_temp.config() -> 'options') as e (opt)
     where e.opt ->> 'id' = r.values ->> pg_temp.pole('Kategoria')),
    r.values ->> pg_temp.pole('Kategoria'), '-') order by r.id)
  from public.page_rows as r;
$$;
-- Wszystkie wiersze, które widzi bieżąca rola, z szyfrogramami, Koszem i updated_at
create function pg_temp.wiersze()
returns text language sql as $$
  select jsonb_agg(to_jsonb(r) order by r.id)::text from public.page_rows as r;
$$;

-- Uprawnienia
select results_eq(
  $$select count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')),
           count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))
    from pg_catalog.pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'save_password_category', 'delete_password_category', 'undo_delete_password_category', 'count_vault_secrets')$$,
  $$values (4::bigint, 0::bigint)$$, 'cztery funkcje wykonuje authenticated, a anon żadnej');
select is(has_function_privilege('authenticated', 'public.hasla_nowe_kolumny()', 'execute'), false,
  'authenticated nie wykonuje hasla_nowe_kolumny');
select is(has_function_privilege('anon', 'public.hasla_nowe_kolumny()', 'execute'), false,
  'anon nie wykonuje hasla_nowe_kolumny');

-- Nowe konto
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select set_config('test.strona', public.ensure_passwords_page()::text, true);
select set_config('test.blok', (select b.id::text from public.page_blocks as b where b.page_id = current_setting('test.strona')::uuid), true);
select is(
  (select array_agg(f.position || ':' || f.name || ':' || f.type order by f.position) from public.page_fields as f
   where f.block_id = current_setting('test.blok')::uuid),
  array['0:Serwis:text', '1:Login:text', '2:Hasło:secret', '3:URL:url', '4:Kategoria:select', '5:Notatka:secret',
        '6:Zmienione:date', '7:2FA:checkbox'],
  'nowe konto ma 8 kolumn na pozycjach 0–7');

-- Stary układ. updated_at z przeszłości: now() jest w całej transakcji to samo, więc tylko tak widać ruszony wiersz.
reset role;
select set_config('rhytm.system_write', 'on', true);
insert into public.pages (id, user_id, title, template_key, is_system) values
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000000b', 'Hasła', 'passwords', true);
insert into public.page_blocks (id, user_id, page_id, type) values
  ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b001', 'table');
insert into public.page_fields (id, user_id, block_id, name, type, config, position, is_title) values
  ('00000000-0000-0000-0000-00000000bf00', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b002', 'Serwis', 'text', '{}', 0, true),
  ('00000000-0000-0000-0000-00000000bf01', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b002', 'Login', 'text', '{}', 1, false),
  ('00000000-0000-0000-0000-00000000bf02', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b002', 'Hasło', 'secret', '{}', 2, false),
  ('00000000-0000-0000-0000-00000000bf03', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b002', 'URL', 'url', '{}', 3, false),
  ('00000000-0000-0000-0000-00000000bf04', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b002', 'Kategoria', 'select',
   '{"options":[{"id":"bank","label":"Bank","color":""},{"id":"pryw","label":"Prywatne","color":""}]}', 4, false),
  ('00000000-0000-0000-0000-00000000bf05', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b002', 'Notatka', 'secret', '{}', 5, false);
insert into public.page_rows (id, user_id, block_id, values, updated_at, deleted_at) values
  ('00000000-0000-0000-0000-00000000be01', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b002',
   '{"00000000-0000-0000-0000-00000000bf00":"GitHub","00000000-0000-0000-0000-00000000bf02":{"v":1,"g":1,"iv":"AAAAAAAAAAAAAAAA","ct":"AAAAAAAAAAAAAAAAAAAAAAAA"}}',
   '2026-01-01T10:00:00Z', null),
  ('00000000-0000-0000-0000-00000000be02', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b002',
   '{"00000000-0000-0000-0000-00000000bf00":"Bank","00000000-0000-0000-0000-00000000bf05":{"v":1,"g":1,"iv":"BBBBBBBBBBBBBBBB","ct":"BBBBBBBBBBBBBBBBBBBBBBBB"}}',
   '2026-01-02T10:00:00Z', '2026-12-01T10:00:00Z');
select set_config('rhytm.system_write', 'off', true);

select set_config('test.wiersze', pg_temp.wiersze(), true);
select ok(current_setting('test.wiersze') like '%AAAAAAAAAAAAAAAA%' and current_setting('test.wiersze') like '%BBBBBBBBBBBBBBBB%',
  'migawka obejmuje szyfrogram żywego wpisu i wpisu z Kosza');
select public.hasla_nowe_kolumny();
select is(pg_temp.wiersze(), current_setting('test.wiersze'), 'nowe kolumny nie ruszają żadnego wiersza, także updated_at');
select is(
  (select array_agg(f.position || ':' || f.name || ':' || f.type order by f.position) from public.page_fields as f
   where f.block_id = '00000000-0000-0000-0000-00000000b002'),
  array['0:Serwis:text', '1:Login:text', '2:Hasło:secret', '3:URL:url', '4:Kategoria:select', '5:Notatka:secret',
        '6:Zmienione:date', '7:2FA:checkbox'],
  'stary układ dostaje dwie kolumny');
select is((select count(*) from public.page_fields as f where f.block_id = current_setting('test.blok')::uuid), 8::bigint,
  'strona z kompletem kolumn bez zmian');
select is(current_setting('rhytm.system_write'), 'off', 'strażnicy znowu działają');
select set_config('test.pola', (select jsonb_agg(to_jsonb(f) order by f.id)::text from public.page_fields as f), true);
select public.hasla_nowe_kolumny();
select is((select jsonb_agg(to_jsonb(f) order by f.id)::text from public.page_fields as f), current_setting('test.pola'),
  'drugie wywołanie nic nie zmienia');

-- Nowe kolumny są stałe, a wpis zapisuje się razem z nimi
set local role authenticated;
select throws_ok($$update public.page_fields set name = 'Data' where id = pg_temp.pole('Zmienione')::uuid$$,
  'P0001', 'Kolumny modułu Hasła są stałe: można zmienić tylko ich ustawienia', '„Zmienione” nie da się przemianować');
select throws_ok($$delete from public.page_fields where id = pg_temp.pole('Zmienione')::uuid$$,
  'P0001', 'Kolumn modułu Hasła nie można usuwać', '„Zmienione” nie da się usunąć');

insert into public.vaults (status, generation) values ('active', 1);
select set_config('test.szyfr', '{"v":1,"g":1,"iv":"CCCCCCCCCCCCCCCC","ct":"CCCCCCCCCCCCCCCCCCCCCCCC"}', true);
-- 1: Praca; 2: Praca, w Koszu, z hasłem i notatką; 3: bez kategorii; 4: nieistniejąca kategoria
insert into public.page_rows (id, block_id, values, updated_at, deleted_at) values
  ('00000000-0000-0000-0000-00000000ae01', current_setting('test.blok')::uuid,
   jsonb_build_object(pg_temp.pole('Serwis'), 'GitHub', pg_temp.pole('Kategoria'), pg_temp.kat('Praca')), '2026-01-01T10:00:00Z', null),
  ('00000000-0000-0000-0000-00000000ae02', current_setting('test.blok')::uuid,
   jsonb_build_object(pg_temp.pole('Kategoria'), pg_temp.kat('Praca'),
     pg_temp.pole('Hasło'), current_setting('test.szyfr')::jsonb, pg_temp.pole('Notatka'), current_setting('test.szyfr')::jsonb),
   '2026-01-01T10:00:00Z', '2026-12-01T10:00:00Z'),
  ('00000000-0000-0000-0000-00000000ae03', current_setting('test.blok')::uuid, '{}', '2026-01-01T10:00:00Z', null),
  ('00000000-0000-0000-0000-00000000ae04', current_setting('test.blok')::uuid,
   jsonb_build_object(pg_temp.pole('Kategoria'), 'nie-ma'), '2026-01-01T10:00:00Z', null);
select lives_ok(
  $$update public.page_rows set values = values || jsonb_build_object(pg_temp.pole('Hasło'), current_setting('test.szyfr')::jsonb,
      pg_temp.pole('Zmienione'), '2026-12-13', pg_temp.pole('2FA'), true)
    where id = '00000000-0000-0000-0000-00000000ae01'$$,
  'szyfrogram z dobrą generacją zapisuje się razem ze „Zmienione” i „2FA”');
select is(public.count_vault_secrets(), '{"passwords":2,"notes":1}'::jsonb, 'hasła i notatki liczone osobno, z Koszem');

-- Dodanie i zmiana nazwy
select set_config('test.wiersze', pg_temp.wiersze(), true);
select set_config('test.dom', public.save_password_category(null, '  Dom '), true);
select is(pg_temp.config() -> 'options' -> 3, jsonb_build_object('id', current_setting('test.dom'), 'label', 'Dom', 'color', ''),
  'nowa kategoria na końcu, bez spacji po bokach, z zwróconym id');
select is(public.save_password_category(current_setting('test.dom'), 'DOM'), current_setting('test.dom'),
  'zmiana samej wielkości liter własnej nazwy przechodzi');
select is(pg_temp.kategorie(), array['Praca', 'Studia', 'Prywatne', 'DOM'], 'zmiana nazwy zostawia kolejność i resztę');
select is(pg_temp.wiersze(), current_setting('test.wiersze'), 'dodanie i zmiana nazwy nie ruszają wpisów');
select throws_ok($$select public.save_password_category(null, ' praca ')$$, 'P0001', 'category_taken', 'powtórzona nazwa odrzucona');
select throws_ok($$select public.save_password_category(current_setting('test.dom'), 'studia')$$, 'P0001', 'category_taken',
  'zmiana na zajętą nazwę odrzucona');
select throws_ok($$select public.save_password_category(null, 'wszystkie')$$, 'P0001', 'category_taken', '„Wszystkie” to nazwa zakładki');
select throws_ok($$select public.save_password_category(null, repeat('ż', 31))$$, 'P0001', 'category_name', '31 znaków odrzucone');
select throws_ok($$select public.save_password_category(null, '  ')$$, 'P0001', 'category_name', 'pusta nazwa odrzucona');
select throws_ok($$select public.save_password_category('nie-ma', 'Nowa')$$, 'P0001', 'category_not_found', 'nieznanej nie da się przemianować');

-- B widzi i zmienia tylko swoje. Nie ma default_option, więc wpis bez kategorii należy do „Prywatne”.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is(pg_temp.kategorie(), array['Bank', 'Prywatne'], 'B widzi tylko swoje kategorie');
select throws_ok($$select public.save_password_category(current_setting('test.dom'), 'Moja')$$, 'P0001', 'category_not_found',
  'B nie zmieni nazwy kategorii A');
select throws_ok($$select public.delete_password_category(current_setting('test.dom'), null)$$, 'P0001', 'category_not_found',
  'B nie usunie kategorii A');
select throws_ok($$select public.delete_password_category('pryw', null)$$, 'P0001', 'category_not_empty',
  'bez default_option wpis bez kategorii należy do „Prywatne”');
select is(public.count_vault_secrets(), '{"passwords":1,"notes":1}'::jsonb, 'B liczy tylko swoje sekrety');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- Usuwanie
select throws_ok($$select public.delete_password_category(pg_temp.kat('Praca'), null)$$, 'P0001', 'category_not_empty',
  'kategoria z żywym wpisem wymaga celu');
select throws_ok($$select public.delete_password_category(pg_temp.kat('Praca'), pg_temp.kat('Praca'))$$, 'P0001', 'category_not_found',
  'celem nie może być usuwana kategoria');
select is(pg_temp.wiersze(), current_setting('test.wiersze'), 'odmowa nie rusza wpisów');
select set_config('test.prywatne', pg_temp.kat('Prywatne'), true);
select is(public.delete_password_category(current_setting('test.dom'), null) - 'option',
  jsonb_build_object('index', 3, 'to', current_setting('test.prywatne'), 'was_default', false, 'rows', '[]'::jsonb),
  'pusta kategoria znika bez celu');

-- Domyślna: idą z nią wpis bez kategorii i wpis z nieistniejącą
select set_config('test.cofnij', public.delete_password_category(current_setting('test.prywatne'), pg_temp.kat('Studia'))::text, true);
select is(pg_temp.wpisy(), array['Praca', 'Praca', 'Studia', 'Studia'], 'wpisy bez kategorii przechodzą razem z domyślną');
select is(pg_temp.config() ->> 'default_option', pg_temp.kat('Studia'), 'domyślną zostaje cel');
update public.page_rows set values = values || jsonb_build_object(pg_temp.pole('Kategoria'), pg_temp.kat('Praca'))
where id = '00000000-0000-0000-0000-00000000ae04';
select lives_ok($$select public.undo_delete_password_category(current_setting('test.cofnij')::jsonb)$$, 'cofnięcie usunięcia domyślnej');
select is(pg_temp.kategorie(), array['Praca', 'Studia', 'Prywatne'], 'cofnięta kategoria jest na swoim miejscu');
select is(pg_temp.config() ->> 'default_option', current_setting('test.prywatne'), 'i znowu jest domyślna');
select is(pg_temp.wpisy(), array['Praca', 'Praca', 'Prywatne', 'Praca'], 'wpis przeniesiony później gdzie indziej zostaje tam');
select throws_ok($$select public.undo_delete_password_category(current_setting('test.cofnij')::jsonb)$$, 'P0001', 'category_taken',
  'drugie cofnięcie odrzucone');

-- Pierwsza na liście, z wpisem w Koszu
select set_config('test.cofnij', public.delete_password_category(pg_temp.kat('Praca'), pg_temp.kat('Studia'))::text, true);
select is(pg_temp.wpisy(), array['Studia', 'Studia', 'Prywatne', 'Studia'], 'przeniesienie obejmuje wpis z Kosza');
select public.undo_delete_password_category(current_setting('test.cofnij')::jsonb);
select is(pg_temp.kategorie(), array['Praca', 'Studia', 'Prywatne'], 'cofnięcie oddaje kolejność');
select is(pg_temp.wpisy(), array['Praca', 'Praca', 'Prywatne', 'Praca'], 'i wpisy, także ten z Kosza');

-- Same wpisy w Koszu: bez celu idą do „Prywatne”
update public.page_rows set values = values || jsonb_build_object(pg_temp.pole('Kategoria'), pg_temp.kat('Studia'))
where id in ('00000000-0000-0000-0000-00000000ae01', '00000000-0000-0000-0000-00000000ae04');
select set_config('test.cofnij', public.delete_password_category(pg_temp.kat('Praca'), null)::text, true);
select is(pg_temp.wpisy(), array['Studia', 'Prywatne', 'Prywatne', 'Studia'], 'wpis z Kosza przechodzi po cichu do „Prywatne”');
select set_config('test.praca', public.save_password_category(null, 'praca'), true);
select throws_ok($$select public.undo_delete_password_category(current_setting('test.cofnij')::jsonb)$$, 'P0001', 'category_taken',
  'cofnięcie przy zajętej nazwie odrzucone');

-- Ostatnia zostaje, a wpisy trzymają się do końca
select public.delete_password_category(pg_temp.kat('Studia'), current_setting('test.praca'));
select public.delete_password_category(current_setting('test.prywatne'), current_setting('test.praca'));
select throws_ok($$select public.delete_password_category(current_setting('test.praca'), null)$$, 'P0001', 'last_category',
  'ostatniej kategorii nie da się usunąć');

-- Reset sejfu
select public.reset_vault();
select is(public.count_vault_secrets(), '{"passwords":0,"notes":0}'::jsonb, 'po resecie nie ma sekretów');
select is(
  (select r.values from public.page_rows as r where r.id = '00000000-0000-0000-0000-00000000ae01'),
  jsonb_build_object(pg_temp.pole('Serwis'), 'GitHub', pg_temp.pole('Kategoria'), current_setting('test.praca'),
    pg_temp.pole('Hasło'), null, pg_temp.pole('Zmienione'), '2026-12-13', pg_temp.pole('2FA'), true),
  'reset zostawia serwis, kategorię, „Zmienione” i „2FA”');

-- Limit
update public.page_fields set config = config || jsonb_build_object('options', (
  select jsonb_agg(jsonb_build_object('id', 'k' || g.n, 'label', 'K' || g.n, 'color', '')) from generate_series(1, 100) as g (n)
)) where id = pg_temp.pole('Kategoria')::uuid;
select throws_ok($$select public.save_password_category(null, 'Nowa')$$, 'P0001', 'too_many_categories', 'najwyżej 100 kategorii');

select * from finish();
rollback;
