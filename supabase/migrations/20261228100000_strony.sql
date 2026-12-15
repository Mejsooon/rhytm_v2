-- Strony wg „Rhytm Data Design” (docs/superpowers/specs/2026-12-15-strony-design.md; numery r. N to reguły ze specu).
-- Dokłada: kolor i opis strony, strony bez szablonu, podwiersze i treść wiersza, zapis wielu komórek, cofanie,
-- import, limit Free 3 stron, przełącznik w Kalendarzu oraz bucket na zdjęcia z ich sprzątaniem.
-- Idzie PRZED wdrożeniem kodu. Niczego nie usuwa z danych, a kod sprzed migracji działa na niej bez zmian.

-- ---------- Strony ----------

alter table public.pages
  add column color text not null default '#71717a'
    constraint pages_color_check check (color ~ '^#[0-9a-fA-F]{6}$'),
  add column description text not null default ''
    constraint pages_description_check check (char_length(description) <= 300);

-- Strona pusta, z CSV i z linków nie ma szablonu. 'books', 'projects' i 'websites' to dawne moduły.
alter table public.pages alter column template_key drop not null;
alter table public.pages drop constraint pages_template_key_check;
alter table public.pages add constraint pages_template_key_check check (template_key in (
  'books', 'projects', 'websites', 'subscriptions', 'passwords',
  'sites', 'plugins', 'films', 'shop', 'people', 'ideas'
));

-- Nowa kolumna dziedziczy granty i RLS profiles.
alter table public.profiles add column calendar_show_pages boolean not null default true;

-- ---------- Podwiersze i treść wiersza ----------

-- Ograniczenia treści stoją w CASE, bo jsonb_array_length na wartości innej niż tablica rzuca własny błąd
alter table public.page_rows
  add column parent_id uuid,
  add column body jsonb not null default '[]'
    constraint page_rows_body_check check (
      case when jsonb_typeof(body) = 'array'
        then jsonb_array_length(body) <= 200 and octet_length(body::text) <= 307200
        else false end
    ),
  add column body_version int not null default 0,
  add constraint page_rows_not_own_parent check (parent_id <> id),
  add constraint page_rows_id_block_user_key unique (id, block_id, user_id),
  -- Podwiersz leży w tym samym bloku i należy do tej samej osoby co jego nadrzędny
  add constraint page_rows_parent_fkey foreign key (parent_id, block_id, user_id)
    references public.page_rows (id, block_id, user_id) on delete cascade;
create index page_rows_parent_id_idx on public.page_rows (parent_id) where parent_id is not null;

-- Jeden poziom, stały nadrzędny, żywy podwiersz tylko pod żywym nadrzędnym (inaczej purge_trash zabrałby go
-- kaskadą razem z nadrzędnym). Strony systemowe (Hasła, Subskrypcje) nie mają podwierszy ani treści,
-- więc jawny tekst nie trafi do wiersza z Sekretem.
create function public.page_rows_parent_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_parent public.page_rows;
begin
  if tg_op = 'UPDATE' and new.parent_id is distinct from old.parent_id then
    raise exception 'Wiersza nadrzędnego nie można zmienić';
  end if;

  if (new.parent_id is not null or new.body <> '[]'::jsonb)
    and (tg_op = 'INSERT' or new.body is distinct from old.body)
    and exists (
      select 1 from public.page_blocks as b
      join public.pages as p on p.id = b.page_id
      where b.id = new.block_id and p.is_system
    ) then
    raise exception 'Wiersz strony systemowej nie ma podwierszy ani treści';
  end if;

  if new.parent_id is null
    or (tg_op = 'UPDATE' and (old.deleted_at is null or new.deleted_at is not null)) then
    return new;
  end if;

  -- Blokada nadrzędnego: równoległe usunięcie zobaczy już ten podwiersz
  select * into v_parent from public.page_rows as r
  where r.id = new.parent_id and r.block_id = new.block_id and r.user_id = new.user_id
  for share;
  if not found then
    raise exception 'Nie znaleziono wiersza nadrzędnego' using errcode = 'P0002';
  end if;
  if v_parent.parent_id is not null then
    raise exception 'Podwiersz nie może mieć podwierszy';
  end if;
  if v_parent.deleted_at is not null and new.deleted_at is null then
    raise exception 'parent_in_trash' using detail = coalesce((
      select v_parent.values ->> f.id::text from public.page_fields as f
      where f.block_id = new.block_id and f.is_title limit 1
    ), '');
  end if;
  return new;
end;
$$;

create trigger page_rows_parent_guard
  before insert or update on public.page_rows
  for each row execute function public.page_rows_parent_guard();

-- Grupa w Koszu to nadrzędny i podwiersze z tym samym deleted_at (r. 16). Wyzwalacz, a nie same funkcje niżej,
-- bo wiersze usuwa i przywraca też zwykły update.
create function public.page_rows_children_follow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.page_rows as r
  set deleted_at = new.deleted_at
  where r.parent_id = new.id and r.deleted_at is not distinct from old.deleted_at;
  return null;
end;
$$;

create trigger page_rows_children_follow
  after update of deleted_at on public.page_rows
  for each row
  when (new.parent_id is null and new.deleted_at is distinct from old.deleted_at)
  execute function public.page_rows_children_follow();

-- Zapis treści z wersją (r. 20). Zwraca nową wersję; ponowiony zapis tej samej treści nie jest konfliktem.
-- Wiersz z Kosza też przyjmuje treść: to ostatnie znaki z zamykanego panelu, wrócą razem z wierszem.
create function public.save_row_body(p_row_id uuid, p_body jsonb, p_version int)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_body jsonb;
  v_version int;
begin
  select r.body, r.body_version into v_body, v_version
  from public.page_rows as r where r.id = p_row_id and r.user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Nie znaleziono wiersza' using errcode = 'P0002';
  end if;
  if v_body = p_body then
    return v_version;
  end if;
  if v_version is distinct from p_version then
    raise exception 'body_conflict';
  end if;

  update public.page_rows as r
  set body = p_body, body_version = v_version + 1
  where r.id = p_row_id;
  return v_version + 1;
end;
$$;

-- Do Kosza z żywymi podwierszami; zwraca wszystkie faktycznie usunięte id
create function public.delete_page_rows(p_ids uuid[])
returns uuid[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  -- clock_timestamp, nie now(): dwa usunięcia w jednej transakcji to dwie osobne grupy
  v_at timestamptz := clock_timestamp();
begin
  update public.page_rows as r
  set deleted_at = v_at
  where r.id = any (p_ids) and r.user_id = auth.uid() and r.deleted_at is null;

  return coalesce((
    select array_agg(r.id order by r.position, r.id) from public.page_rows as r
    where (r.id = any (p_ids) or r.parent_id = any (p_ids)) and r.user_id = auth.uid() and r.deleted_at = v_at
  ), '{}'::uuid[]);
end;
$$;

-- Z Kosza: najpierw nadrzędne (wyzwalacz oddaje ich grupę), potem podane podwiersze. Podwiersz, którego nadrzędny
-- jest w Koszu: wyjątek parent_in_trash z nazwą nadrzędnego w DETAIL.
create function public.restore_page_rows(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.page_rows as r
  set deleted_at = null
  where r.id = any (p_ids) and r.user_id = auth.uid() and r.parent_id is null and r.deleted_at is not null;

  update public.page_rows as r
  set deleted_at = null
  where r.id = any (p_ids) and r.user_id = auth.uid() and r.parent_id is not null and r.deleted_at is not null;
end;
$$;

-- Nowe wiersze z gotowymi id (duplikat, import). p_rows: [{id?, parent_id?, values, body?, position?}].
-- position to miejsce wiersza po wstawieniu całej paczki: istniejące wiersze od tego miejsca przesuwają się dalej.
-- Bez position wiersz trafia na koniec bloku, w kolejności tablicy.
-- Wiersz, który już jest w bloku, zostaje bez zmian: ponowienie po zerwanej odpowiedzi nie robi duplikatu.
create function public.insert_page_rows(p_block_id uuid, p_rows jsonb)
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
    insert into public.page_rows (id, block_id, parent_id, values, body, position)
    select
      coalesce((e.value ->> 'id')::uuid, gen_random_uuid()),
      p_block_id,
      (e.value ->> 'parent_id')::uuid,
      coalesce(nullif(e.value -> 'values', 'null'::jsonb), '{}'::jsonb),
      coalesce(nullif(e.value -> 'body', 'null'::jsonb), '[]'::jsonb),
      coalesce((e.value ->> 'position')::int, v_max + e.ordinality::int)
    from jsonb_array_elements(p_rows) with ordinality as e
    where (e.value ->> 'parent_id' is null) = (v_etap = 1)
    order by e.ordinality;
  end loop;
end;
$$;

-- Cofnięcie importu: wiersze i kolumny znikają na zawsze, bez Kosza (r. 25)
create function public.purge_page_rows(p_block_id uuid, p_ids uuid[], p_field_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_field_id uuid;
begin
  delete from public.page_rows as r
  where r.block_id = p_block_id and r.user_id = auth.uid() and r.id = any (p_ids);

  for v_field_id in
    select f.id from public.page_fields as f
    where f.block_id = p_block_id and f.user_id = auth.uid() and f.id = any (p_field_ids)
  loop
    perform public.delete_field(v_field_id);
  end loop;
end;
$$;

-- Komórki wielu wierszy w jednym poleceniu. p_values: {id wiersza: {id pola: wartość | null}}; null usuwa klucz,
-- pozostałe klucze wiersza zostają. Wszystko albo nic: gdy któregoś wiersza nie ma albo jest w Koszu, wyjątek row_missing.
create function public.set_row_values(p_block_id uuid, p_values jsonb)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.page_rows as r
  set values = (
    r.values - coalesce((
      select array_agg(k.key) from jsonb_each(w.value) as k where k.value = 'null'::jsonb
    ), '{}'::text[])
  ) || coalesce((
    select jsonb_object_agg(k.key, k.value) from jsonb_each(w.value) as k where k.value <> 'null'::jsonb
  ), '{}'::jsonb)
  from jsonb_each(coalesce(p_values, '{}'::jsonb)) as w
  where r.id = w.key::uuid and r.block_id = p_block_id and r.user_id = auth.uid() and r.deleted_at is null;
  get diagnostics v_count = row_count;
  if v_count < (select count(*) from jsonb_object_keys(coalesce(p_values, '{}'::jsonb))) then
    raise exception 'row_missing' using errcode = 'P0002';
  end if;
  return v_count;
end;
$$;

-- Nowa opcja Wyboru albo Statusu, od razu wybrana w podanych wierszach, w jednej transakcji. Blokada kolumny: dwie karty
-- nie nadpiszą sobie opcji. Gdy opcja o tej nazwie już jest, wybiera ją. Zwraca wybraną opcję.
create function public.add_field_option(p_field_id uuid, p_option jsonb, p_row_ids uuid[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_field public.page_fields;
  v_options jsonb;
  v_option jsonb;
begin
  select * into v_field from public.page_fields as f
  where f.id = p_field_id and f.user_id = auth.uid()
  for update;
  if not found or v_field.type not in ('select', 'status') then
    raise exception 'field_changed' using errcode = 'P0002';
  end if;
  if coalesce(p_option ->> 'id', '') = '' or btrim(coalesce(p_option ->> 'label', '')) = '' then
    raise exception 'Nieprawidłowa opcja';
  end if;

  v_options := coalesce(v_field.config -> 'options', '[]'::jsonb);
  select e.value into v_option from jsonb_array_elements(v_options) as e
  where lower(btrim(e.value ->> 'label')) = lower(btrim(p_option ->> 'label'))
  limit 1;
  if v_option is null then
    if jsonb_array_length(v_options) >= 100 then
      raise exception 'options_limit';
    end if;
    v_option := p_option;
    update public.page_fields as f
    set config = f.config || jsonb_build_object('options', v_options || jsonb_build_array(p_option))
    where f.id = p_field_id;
  end if;

  perform public.set_row_values(v_field.block_id, (
    select jsonb_object_agg(u.id, jsonb_build_object(p_field_id, v_option -> 'id')) from unnest(p_row_ids) as u (id)
  ));
  return v_option;
end;
$$;

-- Kosz: osobno do 500 wierszy głównych i do 500 podwierszy usuniętych samodzielnie. Podwiersz usunięty razem z nadrzędnym
-- (ten sam deleted_at) nie ma wpisu, liczy się w children. Bez wierszy ze stron w Koszu i z dawnych modułów.
create function public.trash_page_rows()
returns table (id uuid, title text, page_title text, deleted_at timestamptz, children int)
language sql
stable
security invoker
set search_path = ''
as $$
  with usuniete as materialized (
    select r.id, r.parent_id, r.block_id, r.values, r.deleted_at, p.title as page_title,
      row_number() over (partition by r.parent_id is null order by r.deleted_at desc, r.id) as nr
    from public.page_rows as r
    join public.page_blocks as b on b.id = r.block_id and b.deleted_at is null
    join public.pages as p on p.id = b.page_id and p.deleted_at is null
      and coalesce(p.template_key, '') not in ('books', 'projects')
    where r.user_id = auth.uid() and r.deleted_at is not null
      and not exists (select 1 from public.page_rows as n where n.id = r.parent_id and n.deleted_at = r.deleted_at)
  )
  select u.id,
    (select u.values ->> f.id::text from public.page_fields as f where f.block_id = u.block_id and f.is_title limit 1),
    u.page_title, u.deleted_at,
    (select count(*)::int from public.page_rows as k where k.parent_id = u.id and k.deleted_at = u.deleted_at)
  from usuniete as u
  where u.nr <= 500
  order by u.deleted_at desc, u.id
$$;

-- „Cofnij” zmiany albo usunięcia kolumny (r. 10): nazwa, typ, ustawienia, miejsce, wartości i ustawienia tabeli.
-- p_field: {id, name, type, config, position}. p_values: {id wiersza: wartość | null} jak w change_field_type (null usuwa
-- klucz, wiersze spoza listy zostają), także dla wierszy z Kosza. p_settings: całe content.settings sprzed zmiany albo null.
create function public.restore_field(p_block_id uuid, p_field jsonb, p_values jsonb, p_settings jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_field ->> 'id')::uuid;
  v_position int := (p_field ->> 'position')::int;
  v_old public.page_fields;
begin
  if v_id is null or v_position is null then
    raise exception 'Nieprawidłowe pole';
  end if;
  perform 1 from public.page_blocks as b where b.id = p_block_id and b.user_id = auth.uid() for update;
  if not found then
    raise exception 'Nie znaleziono bloku' using errcode = 'P0002';
  end if;

  -- Miejsce zajęte przez inną kolumnę: ona i następne ustępują
  if exists (select 1 from public.page_fields as f
             where f.block_id = p_block_id and f.id <> v_id and f.position = v_position) then
    update public.page_fields as f
    set position = f.position + 1
    where f.block_id = p_block_id and f.id <> v_id and f.position >= v_position;
  end if;

  select * into v_old from public.page_fields as f where f.id = v_id and f.block_id = p_block_id;
  if found then
    if v_old.is_title and p_field ->> 'type' is distinct from v_old.type then
      raise exception 'Typu pola tytułowego nie można zmienić';
    end if;
    update public.page_fields as f
    set name = p_field ->> 'name',
        type = p_field ->> 'type',
        config = coalesce(p_field -> 'config', '{}'::jsonb),
        position = v_position
    where f.id = v_id;
  else
    -- Kolumny nazwy nie da się usunąć, więc przywracana nigdy nią nie jest
    insert into public.page_fields (id, block_id, name, type, config, position, is_title)
    values (v_id, p_block_id, p_field ->> 'name', p_field ->> 'type', coalesce(p_field -> 'config', '{}'::jsonb), v_position, false);
  end if;

  update public.page_rows as r
  set values = case
    when w.value = 'null'::jsonb then r.values - v_id::text
    else r.values || jsonb_build_object(v_id::text, w.value)
  end
  from jsonb_each(coalesce(p_values, '{}'::jsonb)) as w
  where r.id = w.key::uuid and r.block_id = p_block_id;

  if jsonb_typeof(p_settings) = 'object' then
    update public.page_blocks as b
    set content = jsonb_set(b.content, '{settings}', p_settings)
    where b.id = p_block_id;
  end if;
end;
$$;

-- create_page: ciało z 20261211100000_katalog_modulow.sql; dochodzą kolor, opis, brak szablonu oraz id i parent_id wierszy.
-- Stara wersja znika, żeby wywołanie z czterema argumentami trafiało w tę jedną.
drop function public.create_page(text, text, text, jsonb);
create function public.create_page(
  p_title text, p_icon text, p_template_key text, p_blocks jsonb,
  p_color text default null, p_description text default ''
)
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
begin
  if p_template_key not in ('books', 'projects', 'websites', 'subscriptions', 'passwords',
    'sites', 'plugins', 'films', 'shop', 'people', 'ideas') then
    raise exception 'modul_spoza_katalogu';
  end if;

  insert into public.pages (title, icon, template_key, color, description, position)
  values (
    coalesce(p_title, ''),
    coalesce(p_icon, ''),
    p_template_key,
    coalesce(p_color, '#71717a'),
    coalesce(p_description, ''),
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

    perform public.insert_page_rows(v_block_id, coalesce(v_block -> 'rows', '[]'::jsonb));
  end loop;

  return v_page_id;
end;
$$;

-- ---------- Plan Free: 3 strony ----------

-- check_plan_limit i pages_plan_limit: ciała z 20261223100000_projekty.sql; limit 3 zamiast 5, a dawna strona
-- 'websites' nie zajmuje miejsca, jak 'books' i 'projects' (r. 5).
create or replace function public.check_plan_limit(p_user uuid, p_kind text)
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
    select count(*) into v_ile from public.pages as p
    where p.user_id = p_user and p.deleted_at is null and not p.is_system
      and coalesce(p.template_key, '') not in ('books', 'projects', 'websites');
    if v_ile >= 3 then raise exception 'limit_free:pages'; end if;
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

create or replace function public.pages_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Nowa strona, przywrócenie z Kosza albo zamiana strony spoza limitu na zwykłą
  if not new.is_system and new.deleted_at is null and coalesce(new.template_key, '') not in ('books', 'projects', 'websites')
    and coalesce(current_setting('rhytm.module_create', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      perform public.check_plan_limit(new.user_id, 'pages');
    elsif old.deleted_at is not null or old.template_key in ('books', 'projects', 'websites') then
      perform public.check_plan_limit(new.user_id, 'pages');
    end if;
  end if;
  return new;
end;
$$;
drop trigger pages_plan_limit on public.pages;
create trigger pages_plan_limit
  before insert or update of deleted_at, template_key on public.pages
  for each row execute function public.pages_plan_limit();

-- ---------- Zdjęcia w treści wiersza ----------

-- Prywatny bucket: 5 MB, bez SVG. Polityki jak dla avatarów: tylko folder o nazwie id użytkownika.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('page-images', 'page-images', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "page_images_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'page-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "page_images_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'page-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "page_images_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'page-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'page-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "page_images_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'page-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Od kiedy pliku nie używa żaden wiersz. Zapisuje i czyta tylko stale_page_images: bez polityk i grantów.
create table public.page_images_unused (
  path text primary key,
  since timestamptz not null default now()
);
alter table public.page_images_unused enable row level security;

-- Ścieżki plików nieużywanych od co najmniej doby (r. 22). Każde wywołanie odświeża listę nieużywanych: dopisuje nowe,
-- zdejmuje te, które wróciły do treści albo już nie istnieją. Liczą się też wiersze z Kosza.
create function public.stale_page_images(p_limit int)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
begin
  with uzyte as materialized (
    select distinct r.user_id::text as folder, b.el ->> 'path' as path
    from public.page_rows as r
    cross join lateral jsonb_array_elements(r.body) as b (el)
    where r.body <> '[]'::jsonb and b.el ->> 'path' is not null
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

-- Wołana przez pg_cron. Pliki usuwa trasa /api/cron/zdjecia przez API Storage (usunięcie samego wiersza w storage.objects
-- zostawiłoby plik), a listę bierze sama ze stale_page_images. Sekrety jak w dispatch_notifications.
create function public.dispatch_image_cleanup()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_app_url text;
begin
  select ds.decrypted_secret into v_secret
  from vault.decrypted_secrets as ds
  where ds.name = 'rhytm_cron_secret';

  select ds.decrypted_secret into v_app_url
  from vault.decrypted_secrets as ds
  where ds.name = 'rhytm_app_url';

  -- Lista odświeża się także bez sekretów, żeby doba liczyła się od porzucenia pliku
  if not exists (select 1 from public.stale_page_images(1))
    or coalesce(v_secret, '') = '' or coalesce(btrim(v_app_url), '') = '' then
    return 0;
  end if;

  perform net.http_post(
    url := rtrim(btrim(v_app_url), '/') || '/api/cron/zdjecia',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 10000
  );
  return 1;
end;
$$;

-- ---------- Uprawnienia ----------

revoke execute on function public.page_rows_parent_guard() from public, anon, authenticated;
revoke execute on function public.page_rows_children_follow() from public, anon, authenticated;
revoke execute on function public.save_row_body(uuid, jsonb, int) from public, anon;
revoke execute on function public.delete_page_rows(uuid[]) from public, anon;
revoke execute on function public.restore_page_rows(uuid[]) from public, anon;
revoke execute on function public.insert_page_rows(uuid, jsonb) from public, anon;
revoke execute on function public.purge_page_rows(uuid, uuid[], uuid[]) from public, anon;
revoke execute on function public.set_row_values(uuid, jsonb) from public, anon;
revoke execute on function public.add_field_option(uuid, jsonb, uuid[]) from public, anon;
revoke execute on function public.trash_page_rows() from public, anon;
revoke execute on function public.restore_field(uuid, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.create_page(text, text, text, jsonb, text, text) from public, anon;
revoke execute on function public.stale_page_images(int) from public, anon, authenticated;
revoke execute on function public.dispatch_image_cleanup() from public, anon, authenticated, service_role;
grant execute on function public.save_row_body(uuid, jsonb, int) to authenticated;
grant execute on function public.delete_page_rows(uuid[]) to authenticated;
grant execute on function public.restore_page_rows(uuid[]) to authenticated;
grant execute on function public.insert_page_rows(uuid, jsonb) to authenticated;
grant execute on function public.purge_page_rows(uuid, uuid[], uuid[]) to authenticated;
grant execute on function public.set_row_values(uuid, jsonb) to authenticated;
grant execute on function public.add_field_option(uuid, jsonb, uuid[]) to authenticated;
grant execute on function public.trash_page_rows() to authenticated;
grant execute on function public.restore_field(uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.create_page(text, text, text, jsonb, text, text) to authenticated;
grant execute on function public.stale_page_images(int) to service_role;

-- Raz na dobę (ponowne uruchomienie migracji nie dubluje zadania)
select cron.unschedule(j.jobid) from cron.job as j where j.jobname = 'rhytm-zdjecia';
select cron.schedule('rhytm-zdjecia', '47 3 * * *', 'select public.dispatch_image_cleanup()');
