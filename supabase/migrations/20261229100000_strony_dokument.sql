-- Strony na wzór Notion (docs/superpowers/specs/2026-12-16-strony-dokument-design.md; numery r. N to reguły ze specu).
-- Dokłada: dokument strony z wersją, podstrony, okładkę i wąską kolumnę, bazy i podstrony w treści wiersza, ikonę wiersza,
-- kaskady Kosza, kopiowanie baz i stron, limit Free 3 baz danych oraz bucket na własne ikony.
-- Idzie PRZED wdrożeniem kodu. Nie zmienia ani nie usuwa żadnych danych, a kod sprzed migracji działa na niej bez zmian.

-- ---------- Kolumny ----------

alter table public.pages
  -- null = strona sprzed dokumentu (r. 2). Granica szersza niż w aplikacji, bo jsonb::text dokłada spacje.
  -- CASE, bo jsonb_array_length na wartości innej niż tablica rzuca własny błąd.
  add column body jsonb
    constraint pages_body_check check (
      case when body is null then true
        when jsonb_typeof(body) = 'array'
        then jsonb_array_length(body) <= 2500 and octet_length(body::text) <= 1300000
        else false end
    ),
  add column body_version int not null default 0,
  add column parent_id uuid,
  -- Wiersz, w którego treści leży podstrona. Bez klucza obcego, tak samo jak w page_blocks: drugi związek z page_rows
  -- zrobiłby zapytania PostgREST page_blocks(page_rows(...)) niejednoznacznymi. Spójności pilnują wyzwalacze.
  add column row_id uuid,
  add column cover smallint constraint pages_cover_check check (cover between 1 and 5),
  add column narrow boolean not null default false,
  add constraint pages_id_user_key unique (id, user_id),
  add constraint pages_parent_fkey foreign key (parent_id, user_id)
    references public.pages (id, user_id) on delete cascade;
create index pages_parent_id_idx on public.pages (parent_id) where parent_id is not null;
create index pages_row_id_idx on public.pages (row_id) where row_id is not null;

alter table public.page_blocks add column row_id uuid;
create index page_blocks_row_id_idx on public.page_blocks (row_id) where row_id is not null;

-- Ikona (r. 20): ten sam zapis co ICON_FORMAT w src/features/pages/icons.ts
alter table public.pages drop constraint pages_icon_format;
alter table public.pages drop constraint pages_icon_length;
alter table public.pages
  add constraint pages_icon_format check (
    icon ~ '^(lucide:[a-z0-9]+(-[a-z0-9]+)*(#[0-5])?|emoji:[^\n\r]{1,32}|own:[0-9a-f-]{36}/[0-9a-f-]{36}\.png)?$'),
  add constraint pages_icon_length check (char_length(icon) <= 100);

alter table public.page_rows
  add column icon text not null default ''
    constraint page_rows_icon_format check (
      icon ~ '^(lucide:[a-z0-9]+(-[a-z0-9]+)*(#[0-5])?|emoji:[^\n\r]{1,32}|own:[0-9a-f-]{36}/[0-9a-f-]{36}\.png)?$')
    constraint page_rows_icon_length check (char_length(icon) <= 100);

alter table public.page_rows drop constraint page_rows_body_check;
alter table public.page_rows add constraint page_rows_body_check check (
  case when jsonb_typeof(body) = 'array'
    then jsonb_array_length(body) <= 2500 and octet_length(body::text) <= 650000
    else false end
);

-- ---------- Spójność drzewa stron i baz ----------

-- Podstrona: nadrzędna i wiersz tej samej osoby, wiersz z bazy na stronie nadrzędnej, bez pętli i bez stron systemowych.
-- Żywa podstrona tylko pod żywą stroną i przy żywym wierszu: inaczej wyjątek parent_in_trash z nazwą tego, co trzeba
-- przywrócić najpierw. Kaskady przywracania (pg_trigger_depth > 1) taką pozycję pomijają: zostaje w Koszu osobno.
create function public.pages_tree_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_parent public.pages;
  v_row_deleted timestamptz;
  v_block_deleted timestamptz;
  v_block_id uuid;
  v_row_values jsonb;
  v_block_title text;
begin
  if new.is_system then
    if new.body is not null or new.parent_id is not null or new.row_id is not null
      or exists (select 1 from public.pages as p where p.parent_id = new.id) then
      raise exception 'Strona systemowa nie ma dokumentu ani podstron';
    end if;
    return new;
  end if;
  if new.parent_id is null then
    if new.row_id is not null then
      raise exception 'Podstrona wiersza musi mieć stronę nadrzędną';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.parent_id is not distinct from old.parent_id and new.row_id is not distinct from old.row_id
    and (old.deleted_at is null or new.deleted_at is not null) then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.parent_id is distinct from old.parent_id then
    -- Jedno przenoszenie naraz na osobę: dwa równoległe mogłyby razem zamknąć pętlę
    perform pg_advisory_xact_lock(hashtextextended('rhytm.pages_tree.' || new.user_id::text, 0));
    if exists (
      with recursive przodkowie as (
        select p.id, p.parent_id from public.pages as p where p.id = new.parent_id
        union
        select p.id, p.parent_id from public.pages as p join przodkowie as d on p.id = d.parent_id
      )
      select 1 from przodkowie as d where d.id = new.id
    ) then
      raise exception 'Strona nie może być własną podstroną';
    end if;
  end if;

  -- Blokada nadrzędnej: równoległe usunięcie zobaczy już tę podstronę
  select * into v_parent from public.pages as p
  where p.id = new.parent_id and p.user_id = new.user_id and not p.is_system
  for share;
  if not found then
    raise exception 'Nie znaleziono strony nadrzędnej' using errcode = 'P0002';
  end if;
  if new.row_id is not null then
    select r.deleted_at, r.values, b.id, b.deleted_at, b.content ->> 'title'
    into v_row_deleted, v_row_values, v_block_id, v_block_deleted, v_block_title
    from public.page_rows as r
    join public.page_blocks as b on b.id = r.block_id
    where r.id = new.row_id and r.user_id = new.user_id and b.page_id = new.parent_id
    for share;
    if not found then
      raise exception 'Nie znaleziono wiersza podstrony' using errcode = 'P0002';
    end if;
  end if;

  if new.deleted_at is null and (v_parent.deleted_at is not null or v_row_deleted is not null or v_block_deleted is not null) then
    if pg_trigger_depth() > 1 then
      return null;
    end if;
    raise exception 'parent_in_trash' using detail = coalesce(case
      when v_parent.deleted_at is not null then v_parent.title
      when v_block_deleted is not null then v_block_title
      else (select v_row_values ->> f.id::text from public.page_fields as f where f.block_id = v_block_id and f.is_title limit 1)
    end, '');
  end if;
  return new;
end;
$$;
create trigger pages_tree_guard
  before insert or update of parent_id, row_id, deleted_at, user_id, is_system, body on public.pages
  for each row execute function public.pages_tree_guard();

-- Baza w treści wiersza: wiersz tej samej osoby, z bazy na tej samej stronie, na stałe. Kosz jak w pages_tree_guard.
create function public.page_blocks_tree_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row_deleted timestamptz;
  v_block_deleted timestamptz;
  v_block_id uuid;
  v_row_values jsonb;
  v_block_title text;
begin
  if tg_op = 'UPDATE' and new.row_id is distinct from old.row_id then
    raise exception 'Bazy nie można przenieść do innego wiersza';
  end if;
  if new.row_id is null or (tg_op = 'UPDATE' and new.page_id = old.page_id and new.user_id = old.user_id
    and (old.deleted_at is null or new.deleted_at is not null)) then
    return new;
  end if;

  select r.deleted_at, r.values, b.id, b.deleted_at, b.content ->> 'title'
  into v_row_deleted, v_row_values, v_block_id, v_block_deleted, v_block_title
  from public.page_rows as r
  join public.page_blocks as b on b.id = r.block_id
  where r.id = new.row_id and r.user_id = new.user_id and b.page_id = new.page_id
  for share;
  if not found then
    raise exception 'Nie znaleziono wiersza bazy' using errcode = 'P0002';
  end if;

  if new.deleted_at is null and (v_row_deleted is not null or v_block_deleted is not null) then
    if pg_trigger_depth() > 1 then
      return null;
    end if;
    raise exception 'parent_in_trash' using detail = coalesce(case
      when v_block_deleted is not null then v_block_title
      else (select v_row_values ->> f.id::text from public.page_fields as f where f.block_id = v_block_id and f.is_title limit 1)
    end, '');
  end if;
  return new;
end;
$$;
create trigger page_blocks_tree_guard
  before insert or update of row_id, page_id, user_id, deleted_at on public.page_blocks
  for each row execute function public.page_blocks_tree_guard();

-- Grupa w Koszu ma wspólny deleted_at, jak wiersz z podwierszami (page_rows_children_follow): usunięcie zabiera to, co
-- było żywe, a przywrócenie oddaje to, co nosi ten sam czas. Każda zmiana w dół znów odpala te wyzwalacze.
create function public.pages_trash_follow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.pages as p
  set deleted_at = new.deleted_at
  where p.parent_id = new.id and p.deleted_at is not distinct from old.deleted_at;
  return null;
end;
$$;
create trigger pages_trash_follow
  after update of deleted_at on public.pages
  for each row
  when (new.deleted_at is distinct from old.deleted_at)
  execute function public.pages_trash_follow();

create function public.page_rows_trash_follow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.page_blocks as b
  set deleted_at = new.deleted_at
  where b.row_id = new.id and b.deleted_at is not distinct from old.deleted_at;
  update public.pages as p
  set deleted_at = new.deleted_at
  where p.row_id = new.id and p.deleted_at is not distinct from old.deleted_at;
  return null;
end;
$$;
create trigger page_rows_trash_follow
  after update of deleted_at on public.page_rows
  for each row
  when (new.deleted_at is distinct from old.deleted_at)
  execute function public.page_rows_trash_follow();

create function public.page_blocks_trash_follow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.page_blocks as b
  set deleted_at = new.deleted_at
  where b.page_id = new.page_id and b.deleted_at is not distinct from old.deleted_at
    and b.row_id in (select r.id from public.page_rows as r where r.block_id = new.id);
  update public.pages as p
  set deleted_at = new.deleted_at
  where p.parent_id = new.page_id and p.deleted_at is not distinct from old.deleted_at
    and p.row_id in (select r.id from public.page_rows as r where r.block_id = new.id);
  return null;
end;
$$;
create trigger page_blocks_trash_follow
  after update of deleted_at on public.page_blocks
  for each row
  when (new.deleted_at is distinct from old.deleted_at)
  execute function public.page_blocks_trash_follow();

-- Zastępuje kaskadę klucza obcego z row_id: wiersz usunięty na zawsze zabiera swoje bazy i podstrony
create function public.page_rows_purge_follow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.page_blocks as b using usuniete as u where b.row_id = u.id;
  delete from public.pages as p using usuniete as u where p.row_id = u.id;
  return null;
end;
$$;
create trigger page_rows_purge_follow
  after delete on public.page_rows
  referencing old table as usuniete
  for each statement execute function public.page_rows_purge_follow();

-- ---------- Zapis dokumentu i treści wiersza ----------

-- Wersja i konflikt jak w save_row_body. p_removed i p_restored: bazy i podstrony, które zniknęły z dokumentu albo do niego
-- wróciły; ruszane są tylko należące do tej strony, a nie do wiersza. Wykonują się też przy powtórzonej treści.
-- Strona z Kosza przyjmuje ostatnie znaki; jej podstrony są wtedy w Koszu w grupie strony (v_deleted_at), więc „usunięta”
-- wychodzi z grupy, a „przywrócona” do niej wraca. Bazy strony nie idą z nią do Kosza.
create function public.save_page_body(p_page_id uuid, p_body jsonb, p_version int, p_removed uuid[], p_restored uuid[])
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_body jsonb;
  v_version int;
  v_deleted_at timestamptz;
begin
  if p_body is null then
    raise exception 'Nieprawidłowy dokument';
  end if;
  select p.body, p.body_version, p.deleted_at into v_body, v_version, v_deleted_at
  from public.pages as p where p.id = p_page_id and p.user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Nie znaleziono strony' using errcode = 'P0002';
  end if;

  if v_body is distinct from p_body then
    if v_version is distinct from p_version then
      raise exception 'body_conflict';
    end if;
    v_version := v_version + 1;
    update public.pages as p
    set body = p_body, body_version = v_version
    where p.id = p_page_id;
  end if;

  -- Najpierw usunięte: zwalniają miejsce w limicie Free
  update public.page_blocks as b
  set deleted_at = clock_timestamp()
  where b.id = any (p_removed) and b.page_id = p_page_id and b.row_id is null and b.deleted_at is null;
  update public.pages as p
  set deleted_at = clock_timestamp()
  where p.id = any (p_removed) and p.parent_id = p_page_id and p.row_id is null and p.deleted_at is not distinct from v_deleted_at;

  update public.page_blocks as b
  set deleted_at = null
  where b.id = any (p_restored) and b.page_id = p_page_id and b.row_id is null and b.deleted_at is not null;
  update public.pages as p
  set deleted_at = v_deleted_at
  where p.id = any (p_restored) and p.parent_id = p_page_id and p.row_id is null and p.deleted_at is distinct from v_deleted_at;
  return v_version;
end;
$$;

-- save_row_body: dochodzą p_removed i p_restored (jak wyżej, dla baz i podstron z row_id = wiersz). Stara wersja znika,
-- żeby wywołanie z trzema argumentami trafiało w tę jedną.
drop function public.save_row_body(uuid, jsonb, int);
create function public.save_row_body(
  p_row_id uuid, p_body jsonb, p_version int, p_removed uuid[] default '{}', p_restored uuid[] default '{}'
)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_body jsonb;
  v_version int;
  -- Grupa, w której bazy i podstrony wiersza leżą teraz w Koszu (null = są żywe)
  v_blocks_at timestamptz;
  v_pages_at timestamptz;
begin
  select r.body, r.body_version, coalesce(r.deleted_at, b.deleted_at), coalesce(r.deleted_at, b.deleted_at, p.deleted_at)
  into v_body, v_version, v_blocks_at, v_pages_at
  from public.page_rows as r
  join public.page_blocks as b on b.id = r.block_id
  join public.pages as p on p.id = b.page_id
  where r.id = p_row_id and r.user_id = auth.uid()
  for update of r;
  if not found then
    raise exception 'Nie znaleziono wiersza' using errcode = 'P0002';
  end if;

  if v_body is distinct from p_body then
    if v_version is distinct from p_version then
      raise exception 'body_conflict';
    end if;
    v_version := v_version + 1;
    update public.page_rows as r
    set body = p_body, body_version = v_version
    where r.id = p_row_id;
  end if;

  update public.page_blocks as b
  set deleted_at = clock_timestamp()
  where b.id = any (p_removed) and b.row_id = p_row_id and b.deleted_at is not distinct from v_blocks_at;
  update public.pages as p
  set deleted_at = clock_timestamp()
  where p.id = any (p_removed) and p.row_id = p_row_id and p.deleted_at is not distinct from v_pages_at;

  update public.page_blocks as b
  set deleted_at = v_blocks_at
  where b.id = any (p_restored) and b.row_id = p_row_id and b.deleted_at is distinct from v_blocks_at;
  update public.pages as p
  set deleted_at = v_pages_at
  where p.id = any (p_restored) and p.row_id = p_row_id and p.deleted_at is distinct from v_pages_at;
  return v_version;
end;
$$;

-- insert_page_rows: ciało z 20261228100000_strony.sql; dochodzi ikona wiersza (icon?)
create or replace function public.insert_page_rows(p_block_id uuid, p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_max int;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 5000 then
    raise exception 'Nieprawidłowa lista wierszy';
  end if;

  select coalesce(jsonb_agg(e.value order by e.ordinality), '[]'::jsonb) into p_rows
  from jsonb_array_elements(p_rows) with ordinality as e
  where not exists (
    select 1 from public.page_rows as r
    where r.id = (e.value ->> 'id')::uuid and r.block_id = p_block_id and r.user_id = auth.uid()
  );

  with nowe as (
    -- Ile starych wierszy ma zostać przed nowym: jego miejsce minus nowe wiersze przed nim
    select (e.value ->> 'position')::int
      - (row_number() over (order by (e.value ->> 'position')::int, e.ordinality) - 1) as miejsce
    from jsonb_array_elements(p_rows) with ordinality as e
    where e.value ->> 'position' is not null
  )
  update public.page_rows as r
  set position = r.position + (select count(*)::int from nowe as n where n.miejsce <= r.position)
  where r.block_id = p_block_id and r.user_id = auth.uid()
    and r.position >= (select min(n.miejsce) from nowe as n);

  select greatest(
    (select coalesce(max(r.position), -1) from public.page_rows as r where r.block_id = p_block_id),
    (select coalesce(max((e.value ->> 'position')::int), -1) from jsonb_array_elements(p_rows) as e)
  ) into v_max;

  -- Nadrzędne przed podwierszami
  for v_etap in 1..2 loop
    insert into public.page_rows (id, block_id, parent_id, values, body, icon, position)
    select
      coalesce((e.value ->> 'id')::uuid, gen_random_uuid()),
      p_block_id,
      (e.value ->> 'parent_id')::uuid,
      coalesce(nullif(e.value -> 'values', 'null'::jsonb), '{}'::jsonb),
      coalesce(nullif(e.value -> 'body', 'null'::jsonb), '[]'::jsonb),
      coalesce(e.value ->> 'icon', ''),
      coalesce((e.value ->> 'position')::int, v_max + e.ordinality::int)
    from jsonb_array_elements(p_rows) with ordinality as e
    where (e.value ->> 'parent_id' is null) = (v_etap = 1)
    order by e.ordinality;
  end loop;
end;
$$;

-- ---------- Bazy danych ----------

-- Nowa baza na stronie (p_row_id null) albo w treści wiersza. p_fields i p_rows jak w create_page.
-- Ponowienie po zerwanej odpowiedzi, także równoległe, nic nie robi.
create function public.create_page_database(p_id uuid, p_page_id uuid, p_row_id uuid, p_content jsonb, p_fields jsonb, p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('rhytm.page_database.' || p_id::text, 0));
  if exists (select 1 from public.page_blocks as b where b.id = p_id and b.user_id = auth.uid()) then
    return;
  end if;

  insert into public.page_blocks (id, page_id, row_id, type, position)
  values (
    p_id, p_page_id, p_row_id, 'table',
    (select coalesce(max(b.position), -1) + 1 from public.page_blocks as b where b.page_id = p_page_id)
  );
  perform public.set_page_database(p_id, p_content, p_fields, p_rows);
end;
$$;

-- Szablon albo CSV w pustej bazie (r. 15): nowe kolumny i treść zamiast dotychczasowych. Wiersze w Koszu też się liczą,
-- bo ich wartości wiszą na starych kolumnach.
create function public.set_page_database(p_block_id uuid, p_content jsonb, p_fields jsonb, p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- FOR UPDATE: równoległe dodanie wiersza czeka, bo jego klucz obcy blokuje bazę
  perform 1 from public.page_blocks as b where b.id = p_block_id and b.user_id = auth.uid() for update;
  if not found then
    raise exception 'Nie znaleziono bazy' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.page_rows as r where r.block_id = p_block_id) then
    raise exception 'database_not_empty';
  end if;

  delete from public.page_fields as f where f.block_id = p_block_id;
  update public.page_blocks as b set content = coalesce(p_content, '{}'::jsonb) where b.id = p_block_id;
  insert into public.page_fields (id, block_id, name, type, config, position, is_title)
  select
    coalesce((e.value ->> 'id')::uuid, gen_random_uuid()),
    p_block_id,
    e.value ->> 'name',
    e.value ->> 'type',
    coalesce(e.value -> 'config', '{}'::jsonb),
    e.ordinality::int - 1,
    coalesce((e.value ->> 'is_title')::boolean, false)
  from jsonb_array_elements(coalesce(p_fields, '[]'::jsonb)) with ordinality as e;
  perform public.insert_page_rows(p_block_id, coalesce(p_rows, '[]'::jsonb));
end;
$$;

-- Kopia bazy (r. 7, 13): żywe wiersze z podwierszami i treścią oraz, w głąb, bazy z ich treści. Kolumny, wiersze i bazy
-- dostają nowe id; podstrony nie są kopiowane, kopia prowadzi do tych samych, a zdjęcia wskazują na te same pliki.
-- Id opcji zostają, bo żyją tylko w obrębie kolumny. Źródło może leżeć w Koszu razem ze swoimi bazami (ten sam deleted_at):
-- po „wytnij” baza trafia tam, zanim ktoś wklei ją na innej stronie. Kopia jest zawsze żywa. Ponowienie nic nie robi, jak w create_page_database.
create function public.clone_page_database(p_from uuid, p_id uuid, p_page_id uuid, p_row_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_src record;
  v_new_id uuid;
  v_new_row_id uuid;
  v_field_id uuid;
  v_new_field_id uuid;
  v_fields jsonb;
  -- Stare id wiersza → nowe, ze wszystkich skopiowanych dotąd baz
  v_rows jsonb := '{}'::jsonb;
  v_text text;
begin
  perform pg_advisory_xact_lock(hashtextextended('rhytm.page_database.' || p_id::text, 0));
  if exists (select 1 from public.page_blocks as b where b.id = p_id and b.user_id = auth.uid()) then
    return;
  end if;
  if not exists (
    select 1 from public.page_blocks as b join public.pages as p on p.id = b.page_id
    where b.id = p_from and b.user_id = auth.uid() and not p.is_system
  ) then
    raise exception 'Nie znaleziono bazy' using errcode = 'P0002';
  end if;

  -- Całe drzewo czytane raz na początku: kopia wklejona do wiersza tej samej bazy nie kopiuje samej siebie
  for v_src in
    with recursive drzewo as (
      select b.id, b.row_id, b.position, b.content, b.deleted_at, 0 as poziom
      from public.page_blocks as b where b.id = p_from
      union all
      select b.id, b.row_id, b.position, b.content, b.deleted_at, d.poziom + 1
      from drzewo as d
      join public.page_rows as r on r.block_id = d.id and r.deleted_at is null
      join public.page_blocks as b on b.row_id = r.id and b.deleted_at is not distinct from d.deleted_at
    )
    select * from drzewo as d order by d.poziom, d.position, d.id
  loop
    if v_src.poziom = 0 then
      v_new_id := p_id;
      v_new_row_id := p_row_id;
    else
      v_new_id := gen_random_uuid();
      v_new_row_id := (v_rows ->> v_src.row_id::text)::uuid;
    end if;

    -- Kolumny i content w jednym tekście: zastąpienie id trafia też w klucze, filtry, widoki i config innych kolumn
    select jsonb_build_object('content', v_src.content, 'fields', coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb))::text
    into v_text
    from public.page_fields as f where f.block_id = v_src.id;
    v_fields := '{}'::jsonb;
    for v_field_id in select f.id from public.page_fields as f where f.block_id = v_src.id loop
      v_new_field_id := gen_random_uuid();
      v_fields := v_fields || jsonb_build_object(v_field_id, v_new_field_id);
      v_text := replace(v_text, v_field_id::text, v_new_field_id::text);
    end loop;

    insert into public.page_blocks (id, page_id, row_id, type, position, content)
    values (
      v_new_id, p_page_id, v_new_row_id, 'table',
      case when v_src.poziom = 0
        then (select coalesce(max(b.position), -1) + 1 from public.page_blocks as b where b.page_id = p_page_id)
        else v_src.position end,
      v_text::jsonb -> 'content'
    );
    insert into public.page_fields (id, block_id, name, type, config, position, is_title)
    select f.id, v_new_id, f.name, f.type, f.config, f.position, f.is_title
    from jsonb_populate_recordset(null::public.page_fields, v_text::jsonb -> 'fields') as f;

    -- Zagnieżdżona baza: jej blok w skopiowanej treści wiersza wskazuje teraz na kopię
    if v_src.poziom > 0 then
      update public.page_rows as r
      set body = replace(r.body::text, v_src.id::text, v_new_id::text)::jsonb
      where r.id = v_new_row_id;
    end if;

    v_rows := v_rows || coalesce((
      select jsonb_object_agg(r.id, gen_random_uuid()) from public.page_rows as r
      where r.block_id = v_src.id and r.deleted_at is null
    ), '{}'::jsonb);
    -- Nadrzędne przed podwierszami, bo strażnik podwiersza szuka nadrzędnego
    insert into public.page_rows (id, block_id, parent_id, values, body, icon, remind, position)
    select
      (v_rows ->> r.id::text)::uuid,
      v_new_id,
      (v_rows ->> r.parent_id::text)::uuid,
      coalesce((
        select jsonb_object_agg(coalesce(v_fields ->> k.key, k.key), k.value) from jsonb_each(r.values) as k
      ), '{}'::jsonb),
      r.body,
      r.icon,
      r.remind,
      r.position
    from public.page_rows as r
    where r.block_id = v_src.id and v_rows ? r.id::text
    order by r.parent_id is not null, r.position, r.id;
  end loop;
end;
$$;

-- Duplikat strony (r. 7) na końcu listy, obok oryginału w drzewie: dokument z kopiami baz. Podstrony nie są kopiowane.
-- template_key zostaje pusty: klucze dawnych modułów mogą być tylko na jednej żywej stronie, a kopia ma się liczyć do limitu.
create function public.duplicate_page(p_page_id uuid, p_title text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_page public.pages;
  v_body text;
  v_new_page_id uuid;
  v_block_id uuid;
  v_new_block_id uuid;
begin
  select * into v_page from public.pages as p
  where p.id = p_page_id and p.user_id = auth.uid() and p.deleted_at is null and not p.is_system;
  if not found then
    raise exception 'Nie znaleziono strony' using errcode = 'P0002';
  end if;
  v_body := v_page.body::text;

  insert into public.pages (title, icon, cover, narrow, color, description, parent_id, row_id, position)
  values (
    coalesce(p_title, ''), v_page.icon, v_page.cover, v_page.narrow, v_page.color, v_page.description, v_page.parent_id, v_page.row_id,
    (select coalesce(max(p.position), -1) + 1 from public.pages as p where p.user_id = auth.uid() and p.deleted_at is null)
  )
  returning id into v_new_page_id;

  for v_block_id in
    select b.id from public.page_blocks as b
    where b.page_id = p_page_id and b.row_id is null and b.deleted_at is null
    order by b.position, b.id
  loop
    v_new_block_id := gen_random_uuid();
    perform public.clone_page_database(v_block_id, v_new_block_id, v_new_page_id, null);
    v_body := replace(v_body, v_block_id::text, v_new_block_id::text);
  end loop;

  -- Strona bez dokumentu zostaje bez niego: powstanie przy odczycie z opisu i baz po kolei (r. 2)
  update public.pages as p set body = v_body::jsonb where p.id = v_new_page_id and v_body is not null;
  return v_new_page_id;
end;
$$;

-- Kosz: do 500 baz usuniętych samodzielnie ze stron, które są żywe (r. 21). Bez usuniętych razem z wierszem albo z bazą,
-- w której leżą (ten sam deleted_at), i bez dawnych modułów, jak w trash_page_rows. rows: żywe wiersze główne.
create function public.trash_page_databases()
returns table (id uuid, title text, page_title text, rows int, deleted_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.id, b.content ->> 'title', p.title,
    (select count(*)::int from public.page_rows as r where r.block_id = b.id and r.deleted_at is null and r.parent_id is null),
    b.deleted_at
  from public.page_blocks as b
  join public.pages as p on p.id = b.page_id and p.deleted_at is null
    and coalesce(p.template_key, '') not in ('books', 'projects')
  where b.user_id = auth.uid() and b.deleted_at is not null
    and not exists (
      select 1 from public.page_rows as r
      join public.page_blocks as n on n.id = r.block_id
      where r.id = b.row_id and b.deleted_at in (r.deleted_at, n.deleted_at)
    )
  order by b.deleted_at desc, b.id
  limit 500
$$;

-- ---------- Plan Free: 3 bazy danych (r. 22) ----------

-- check_plan_limit: ciało z 20261228100000_strony.sql; 'pages' liczy żywe bazy zamiast stron (nazwa wyjątku zostaje, zna ją
-- wdrożony kod), a p_ile mówi, ile baz przybędzie naraz.
drop function public.check_plan_limit(uuid, text);
create function public.check_plan_limit(p_user uuid, p_kind text, p_ile int default 1)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ile integer;
begin
  -- Blokada na użytkownika: dwa równoległe dodania nie przeskoczą limitu
  perform pg_advisory_xact_lock(hashtextextended('plan:' || p_user::text, 0));
  if (select p.plan from public.profiles as p where p.user_id = p_user) is distinct from 'free' then
    return;
  end if;
  if p_kind = 'pages' then
    select count(*) into v_ile
    from public.page_blocks as b
    join public.pages as p on p.id = b.page_id
    where b.user_id = p_user and b.type = 'table' and b.deleted_at is null and p.deleted_at is null and not p.is_system
      and coalesce(p.template_key, '') not in ('books', 'projects', 'websites');
    if v_ile + p_ile > 3 then raise exception 'limit_free:pages'; end if;
  elsif p_kind = 'habits' then
    select count(*) into v_ile from public.habits as h
    where h.user_id = p_user and public.habit_is_active(h.id);
    if v_ile >= 10 then raise exception 'limit_free:habits'; end if;
  elsif p_kind = 'templates' then
    select count(*) into v_ile from public.workout_templates as t where t.user_id = p_user;
    if v_ile >= 3 then raise exception 'limit_free:templates'; end if;
  end if;
end;
$$;

-- Nowa albo przywrócona baza. Na stronie z Kosza się nie liczy: policzy ją przywrócenie strony.
create function public.page_blocks_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.deleted_at is null
    and (tg_op = 'INSERT' or old.deleted_at is not null or new.page_id <> old.page_id)
    and coalesce(current_setting('rhytm.module_create', true), '') <> 'on'
    and exists (
      select 1 from public.pages as p
      where p.id = new.page_id and p.deleted_at is null and not p.is_system
        and coalesce(p.template_key, '') not in ('books', 'projects', 'websites')
    ) then
    perform public.check_plan_limit(new.user_id, 'pages');
  end if;
  return new;
end;
$$;
create trigger page_blocks_plan_limit
  before insert or update of deleted_at, page_id on public.page_blocks
  for each row execute function public.page_blocks_plan_limit();

-- Strona wracająca z Kosza albo zamieniana z dawnego modułu na zwykłą wnosi wszystkie swoje bazy naraz. Nowa nie ma żadnej.
create or replace function public.pages_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ile int;
begin
  if not new.is_system and new.deleted_at is null and coalesce(new.template_key, '') not in ('books', 'projects', 'websites')
    and (old.deleted_at is not null or old.template_key in ('books', 'projects', 'websites'))
    and coalesce(current_setting('rhytm.module_create', true), '') <> 'on' then
    select count(*)::int into v_ile from public.page_blocks as b
    where b.page_id = new.id and b.type = 'table' and b.deleted_at is null;
    if v_ile > 0 then
      perform public.check_plan_limit(new.user_id, 'pages', v_ile);
    end if;
  end if;
  return new;
end;
$$;
drop trigger pages_plan_limit on public.pages;
create trigger pages_plan_limit
  before update of deleted_at, template_key on public.pages
  for each row execute function public.pages_plan_limit();

-- subscriptions_fields: ciało z 20261210100000_subskrypcje_modul.sql; strona z własnym dokumentem albo w drzewie stron nie
-- staje się modułem Subskrypcje (moduł nie pokazałby dokumentu ani podstron), tylko powstaje nowy.
create or replace function public.subscriptions_fields(p_page uuid)
returns table (field_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with bloki as (
    select b.id, b.type, b.content from public.page_blocks as b
    where b.page_id = p_page and b.deleted_at is null
  ),
  tabela as (
    select b.id from bloki as b
    where b.type = 'table'
      and (select count(*) from bloki as x where x.type = 'table') = 1
      and exists (select 1 from public.pages as p where p.id = p_page and p.body is null and p.parent_id is null)
      and not exists (select 1 from public.pages as p where p.parent_id = p_page)
      and not exists (
        select 1 from bloki as x
        where x.type <> 'table'
          and not (x.type = 'text' and x.content ->> 'text' = 'Twoje subskrypcje i ich odnowienia.')
      )
  ),
  trojka as (
    select r.id as odnowienie, k.id as kwota, a.id as aktywna
    from tabela as t
    join public.page_fields as r on r.block_id = t.id and r.type = 'renewal'
    join public.page_fields as k on k.block_id = t.id and k.type = 'recurring' and k.id::text = r.config ->> 'cycle_field_id'
    join public.page_fields as a on a.block_id = t.id and a.type = 'checkbox' and a.id::text = r.config ->> 'active_field_id'
    order by r.position
    limit 1
  )
  select unnest(array[t.odnowienie, t.kwota, t.aktywna]) from trojka as t;
$$;

-- ---------- Zdjęcia i ikony ----------

-- stale_page_images: ciało z 20261228100000_strony.sql; używane są też zdjęcia z dokumentów stron i z bloków na dowolnej
-- głębokości: 'img:<ścieżka>' pod kluczem url oraz ścieżka pod dawnym kluczem path. Kosz też się liczy.
create or replace function public.stale_page_images(p_limit int)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
begin
  with tresci as (
    select r.user_id, r.body from public.page_rows as r where r.body <> '[]'::jsonb
    union all
    select p.user_id, p.body from public.pages as p where p.body is not null
  ), uzyte as materialized (
    select distinct t.user_id::text as folder, regexp_replace(a.adres #>> '{}', '^img:', '') as path
    from tresci as t
    cross join lateral (
      select jsonb_path_query(t.body, '$.**.url') as adres
      union all
      select jsonb_path_query(t.body, '$.**.path')
    ) as a
    where jsonb_typeof(a.adres) = 'string'
  ), wolne as materialized (
    select o.name from storage.objects as o
    where o.bucket_id = 'page-images'
      and not exists (select 1 from uzyte as u where u.path = o.name and u.folder = split_part(o.name, '/', 1))
  ), zdjete as (
    delete from public.page_images_unused as n
    where not exists (select 1 from wolne as w where w.name = n.path)
  )
  insert into public.page_images_unused (path)
  select w.name from wolne as w
  on conflict (path) do nothing;

  return query
    select n.path from public.page_images_unused as n
    where n.since <= now() - interval '1 day'
    order by n.since, n.path
    limit p_limit;
end;
$$;

-- Własne ikony (r. 20): prywatny bucket, PNG zrobiony w przeglądarce, polityki jak dla page-images. Pliki zostają
-- w „Twoje ikony”, więc nic ich nie sprząta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('page-icons', 'page-icons', false, 262144, array['image/png'])
on conflict (id) do nothing;

create policy "page_icons_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'page-icons' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "page_icons_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'page-icons' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "page_icons_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'page-icons' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'page-icons' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "page_icons_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'page-icons' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- Uprawnienia ----------

revoke execute on function public.pages_tree_guard() from public, anon, authenticated;
revoke execute on function public.page_blocks_tree_guard() from public, anon, authenticated;
revoke execute on function public.pages_trash_follow() from public, anon, authenticated;
revoke execute on function public.page_rows_trash_follow() from public, anon, authenticated;
revoke execute on function public.page_blocks_trash_follow() from public, anon, authenticated;
revoke execute on function public.page_rows_purge_follow() from public, anon, authenticated;
revoke execute on function public.page_blocks_plan_limit() from public, anon, authenticated;
revoke execute on function public.check_plan_limit(uuid, text, int) from public, anon, authenticated;
revoke execute on function public.save_page_body(uuid, jsonb, int, uuid[], uuid[]) from public, anon;
revoke execute on function public.save_row_body(uuid, jsonb, int, uuid[], uuid[]) from public, anon;
revoke execute on function public.create_page_database(uuid, uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.set_page_database(uuid, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.clone_page_database(uuid, uuid, uuid, uuid) from public, anon;
revoke execute on function public.duplicate_page(uuid, text) from public, anon;
revoke execute on function public.trash_page_databases() from public, anon;
grant execute on function public.save_page_body(uuid, jsonb, int, uuid[], uuid[]) to authenticated;
grant execute on function public.save_row_body(uuid, jsonb, int, uuid[], uuid[]) to authenticated;
grant execute on function public.create_page_database(uuid, uuid, uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.set_page_database(uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.clone_page_database(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.duplicate_page(uuid, text) to authenticated;
grant execute on function public.trash_page_databases() to authenticated;
