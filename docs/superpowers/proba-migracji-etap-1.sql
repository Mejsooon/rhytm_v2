-- PRÓBA migracji 20261211100000_katalog_modulow.sql na produkcji. Niczego nie zapisuje: kończy się `rollback`.
-- Do wklejenia w edytor SQL Supabase (projekt produkcyjny). Plik jednorazowy, nie jest migracją.
--
-- KROK 1 (najpierw, osobno): liczby PRZED migracją. Skopiuj zapytanie niżej bez `-- `, uruchom i zapisz wynik.
-- Kolumny `strony_puste_oczekiwane_0` i `bloki_nie_tabela_oczekiwane_0` pokażą tu, ile migracja usunie.
--
-- select
--   (select count(*) from public.pages as p where p.template_key is null or p.template_key = 'empty') as strony_puste_oczekiwane_0,
--   (select count(*) from public.page_blocks as b where b.type <> 'table') as bloki_nie_tabela_oczekiwane_0,
--   (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'books') as zywe_books,
--   (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'projects') as zywe_projects,
--   (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'websites') as zywe_websites,
--   (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'subscriptions') as zywe_subscriptions,
--   (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'passwords') as zywe_passwords,
--   (select count(*) from public.pages as p where p.is_system) as strony_systemowe,
--   (select count(*) from public.page_rows as r join public.page_blocks as b on b.id = r.block_id join public.pages as p on p.id = b.page_id where p.template_key = 'passwords') as wiersze_hasel,
--   (select count(*) from public.page_rows as r join public.page_blocks as b on b.id = r.block_id join public.pages as p on p.id = b.page_id where p.template_key = 'subscriptions') as wiersze_subskrypcji;
--
-- KROK 2: uruchom cały ten plik. Wynik kontroli (te same liczby, po migracji) pojawi się w komunikacie błędu
-- „PRÓBA OK (wycofane): …” — to zamierzone: błąd wycofuje transakcję. Oczekiwane: strony_puste i bloki_nie_tabela = 0; żywe moduły, strony systemowe,
-- wiersze Haseł i Subskrypcji — tak samo jak w kroku 1 (moduły bez szablonu znikają, więc nie są tu liczone).
-- Gdy migracja przerwie się wyjątkiem (np. dwa żywe moduły tego samego rodzaju), transakcja i tak się wycofa.

begin;

-- ===== Treść migracji (kopia 1:1 pliku supabase/migrations/20261211100000_katalog_modulow.sql) =====
-- Northwind etap 1: katalog modułów. Moduł to strona z template_key z katalogu (books, projects, websites)
-- albo systemowa (subscriptions, passwords). Koniec pustych stron, bloków innych niż tabela i duplikowania.
-- USUWA DANE: strony bez szablonu i z szablonu 'empty' (także w koszu, z ich blokami, polami i wierszami)
-- oraz wszystkie bloki inne niż tabela (tekst, nagłówki, listy zadań, separatory) na wszystkich stronach.
-- Nie rusza stron z szablonem z katalogu ani stron systemowych (Hasła, Subskrypcje); z nich znikają tylko bloki
-- inne niż tabela (np. dawne zdanie opisu nad tabelą Subskrypcji).

-- Warunek wstępny: najwyżej jeden żywy moduł z katalogu każdego rodzaju na konto. Inaczej przerywamy, bo
-- unikalny indeks niżej by nie powstał; nadmiarowe strony trzeba ręcznie wysłać do kosza albo usunąć.
do $$
declare
  v_count int;
begin
  select count(*)::int into v_count
  from (
    select p.user_id, p.template_key
    from public.pages as p
    where not p.is_system
      and p.deleted_at is null
      and p.template_key in ('books', 'projects', 'websites')
    group by p.user_id, p.template_key
    having count(*) > 1
  ) as d;

  if v_count > 0 then
    raise exception 'Migracja katalogu modułów przerwana: % par (konto, rodzaj) ma więcej niż jeden żywy moduł. Zostaw po jednym i uruchom migrację ponownie.', v_count;
  end if;
end;
$$;

-- Puste strony (bez szablonu albo z 'empty'), także w koszu. Strażnik stron przepuszcza zwykłe strony,
-- a kaskada zabiera bloki, pola i wiersze.
delete from public.pages as p
where not p.is_system
  and (p.template_key is null or p.template_key = 'empty');

-- Bloki inne niż tabela, także w koszu. Strażnik bloków nie pozwala usuwać bloków stron systemowych,
-- więc omijamy go lokalnie (jak funkcje systemowe); zmienna wraca na 'off' w tym samym bloku.
do $$
begin
  perform set_config('rhytm.system_write', 'on', true);
  delete from public.page_blocks as b where b.type <> 'table';
  perform set_config('rhytm.system_write', 'off', true);
end;
$$;

alter table public.page_blocks drop constraint if exists page_blocks_type_check;
alter table public.page_blocks add constraint page_blocks_type_check check (type = 'table');

alter table public.pages drop constraint if exists pages_template_key_check;
alter table public.pages add constraint pages_template_key_check
  check (template_key in ('books', 'projects', 'websites', 'subscriptions', 'passwords'));
alter table public.pages alter column template_key set not null;

-- Ukrycie modułu (przełącznik na telefonie, bez limitu czasu) i przypięcie nawyku do Dziś.
alter table public.pages add column hidden boolean not null default false;
alter table public.habits add column pinned boolean not null default false;

-- Jeden żywy moduł z katalogu każdego rodzaju na konto (moduł w koszu nie blokuje nowego).
create unique index pages_one_module_per_kind on public.pages (user_id, template_key)
  where deleted_at is null and template_key in ('books', 'projects', 'websites');

-- create_page: strażnik katalogu na początku; reszta ciała bez zmian (20261123100000_page_icons_lucide.sql).
create or replace function public.create_page(p_title text, p_icon text, p_template_key text, p_blocks jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_page_id uuid;
  v_block jsonb;
  v_block_idx bigint;
  v_block_id uuid;
  v_field jsonb;
  v_field_idx bigint;
  v_row jsonb;
  v_row_idx bigint;
begin
  if p_template_key is null or p_template_key not in ('books', 'projects', 'websites', 'subscriptions', 'passwords') then
    raise exception 'modul_spoza_katalogu';
  end if;

  insert into public.pages (title, icon, template_key, position)
  values (
    coalesce(p_title, ''),
    coalesce(p_icon, ''),
    p_template_key,
    (select coalesce(max(p.position), -1) + 1 from public.pages as p where p.user_id = auth.uid() and p.deleted_at is null)
  )
  returning id into v_page_id;

  for v_block, v_block_idx in
    select e.value, e.ordinality - 1 from jsonb_array_elements(coalesce(p_blocks, '[]'::jsonb)) with ordinality as e
  loop
    v_block_id := coalesce((v_block ->> 'id')::uuid, gen_random_uuid());

    insert into public.page_blocks (id, page_id, type, position, content)
    values (v_block_id, v_page_id, v_block ->> 'type', v_block_idx, coalesce(v_block -> 'content', '{}'::jsonb));

    for v_field, v_field_idx in
      select e.value, e.ordinality - 1 from jsonb_array_elements(coalesce(v_block -> 'fields', '[]'::jsonb)) with ordinality as e
    loop
      insert into public.page_fields (id, block_id, name, type, config, position, is_title)
      values (
        coalesce((v_field ->> 'id')::uuid, gen_random_uuid()),
        v_block_id,
        v_field ->> 'name',
        v_field ->> 'type',
        coalesce(v_field -> 'config', '{}'::jsonb),
        v_field_idx,
        coalesce((v_field ->> 'is_title')::boolean, false)
      );
    end loop;

    for v_row, v_row_idx in
      select e.value, e.ordinality - 1 from jsonb_array_elements(coalesce(v_block -> 'rows', '[]'::jsonb)) with ordinality as e
    loop
      insert into public.page_rows (block_id, values, position)
      values (v_block_id, coalesce(v_row -> 'values', '{}'::jsonb), v_row_idx);
    end loop;
  end loop;

  return v_page_id;
end;
$$;

-- Nie ma „Duplikuj”: drugi moduł tego samego rodzaju i tak by nie powstał.
drop function public.duplicate_page(uuid);
-- ===== Koniec treści migracji =====

-- Kontrola po migracji (te same liczby co w kroku 1). Edytor Supabase pokazuje tylko wynik OSTATNIEGO polecenia,
-- więc liczby wychodzą w komunikacie błędu „PRÓBA OK”; błąd wycofuje całą transakcję (nic nie zostaje zapisane).
do $$
declare
  v_wynik text;
begin
  select format(
    'PRÓBA OK (wycofane): strony_puste=%s (ma być 0), bloki_nie_tabela=%s (ma być 0), zywe_books=%s, zywe_projects=%s, zywe_websites=%s, zywe_subscriptions=%s, zywe_passwords=%s, strony_systemowe=%s, wiersze_hasel=%s, wiersze_subskrypcji=%s',
    (select count(*) from public.pages as p where p.template_key is null or p.template_key = 'empty'),
    (select count(*) from public.page_blocks as b where b.type <> 'table'),
    (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'books'),
    (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'projects'),
    (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'websites'),
    (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'subscriptions'),
    (select count(*) from public.pages as p where p.deleted_at is null and p.template_key = 'passwords'),
    (select count(*) from public.pages as p where p.is_system),
    (select count(*) from public.page_rows as r join public.page_blocks as b on b.id = r.block_id join public.pages as p on p.id = b.page_id where p.template_key = 'passwords'),
    (select count(*) from public.page_rows as r join public.page_blocks as b on b.id = r.block_id join public.pages as p on p.id = b.page_id where p.template_key = 'subscriptions')
  ) into v_wynik;
  raise exception '%', v_wynik;
end;
$$;

rollback;
