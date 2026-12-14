-- Hasła w wyglądzie „Rhytm Data Design”: stałe kolumny „Zmienione” i „2FA”, własne kategorie i liczniki do okna resetu.
-- Tylko dokłada; nie zmienia żadnego wiersza page_rows. Kod sprzed migracji działa po niej bez zmian.

-- Ciało z 20261210100000_subskrypcje_modul.sql i dwie nowe kolumny na końcu
create or replace function public.ensure_passwords_page()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_page_id uuid;
  v_block_id uuid;
  v_praca text := gen_random_uuid()::text;
  v_prywatne text := gen_random_uuid()::text;
begin
  if v_user is null then
    raise exception 'Brak zalogowanego użytkownika' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('rhytm.passwords_page.' || v_user::text, 0));

  select p.id into v_page_id from public.pages as p where p.user_id = v_user and p.is_system and p.template_key = 'passwords';
  if found then
    return v_page_id;
  end if;

  perform set_config('rhytm.system_write', 'on', true);

  insert into public.pages (user_id, title, icon, template_key, position, is_system)
  values (
    v_user, 'Hasła', 'lucide:lock', 'passwords',
    (select coalesce(max(p.position), -1) + 1 from public.pages as p where p.user_id = v_user and p.deleted_at is null),
    true
  )
  returning id into v_page_id;

  insert into public.page_blocks (user_id, page_id, type, position, content)
  values (
    v_user, v_page_id, 'table', 0,
    '{"name":"","settings":{"sort":[],"filters":[],"hidden_field_ids":[],"column_summaries":{},"pinned_cards":[],"column_widths":{}}}'::jsonb
  )
  returning id into v_block_id;

  insert into public.page_fields (user_id, block_id, name, type, config, position, is_title)
  values
    (v_user, v_block_id, 'Serwis', 'text', '{"empty_label":"Bez nazwy"}'::jsonb, 0, true),
    (v_user, v_block_id, 'Login', 'text', '{}'::jsonb, 1, false),
    (v_user, v_block_id, 'Hasło', 'secret', '{}'::jsonb, 2, false),
    (v_user, v_block_id, 'URL', 'url', '{}'::jsonb, 3, false),
    (v_user, v_block_id, 'Kategoria', 'select', jsonb_build_object(
      'options', jsonb_build_array(
        jsonb_build_object('id', v_praca, 'label', 'Praca', 'color', ''),
        jsonb_build_object('id', gen_random_uuid()::text, 'label', 'Studia', 'color', ''),
        jsonb_build_object('id', v_prywatne, 'label', 'Prywatne', 'color', '')
      ),
      'default_option', v_prywatne
    ), 4, false),
    (v_user, v_block_id, 'Notatka', 'secret', '{}'::jsonb, 5, false),
    (v_user, v_block_id, 'Zmienione', 'date', '{}'::jsonb, 6, false),
    (v_user, v_block_id, '2FA', 'checkbox', '{}'::jsonb, 7, false);

  perform set_config('rhytm.system_write', 'off', true);

  return v_page_id;
end;
$$;

-- Dokłada istniejącym stronom Haseł brakujące z dwóch nowych kolumn. Tylko dla migracji i testów.
create function public.hasla_nowe_kolumny()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform set_config('rhytm.system_write', 'on', true);
  insert into public.page_fields (user_id, block_id, name, type, config, position, is_title)
  select b.user_id, b.id, n.name, n.type, '{}'::jsonb, n.position, false
  from public.pages as p
  join public.page_blocks as b on b.page_id = p.id
  cross join (values ('Zmienione', 'date', 6), ('2FA', 'checkbox', 7)) as n (name, type, position)
  where p.is_system
    and p.template_key = 'passwords'
    and not exists (select 1 from public.page_fields as f where f.block_id = b.id and f.name = n.name);
  perform set_config('rhytm.system_write', 'off', true);
end;
$$;

revoke execute on function public.hasla_nowe_kolumny() from public, anon, authenticated;

select public.hasla_nowe_kolumny();

-- Ciało z 20261130110000_hasla_kategorie.sql, zawężone do strony Haseł: is_system ma już także moduł Subskrypcje
create or replace function public.hasla_domyslne_kategorie()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pole record;
  v_prywatne text;
begin
  for v_pole in
    select f.id, f.block_id
    from public.page_fields as f
    join public.page_blocks as b on b.id = f.block_id
    join public.pages as p on p.id = b.page_id
    where p.is_system
      and p.template_key = 'passwords'
      and f.name = 'Kategoria'
      and f.type = 'select'
      and jsonb_array_length(coalesce(f.config -> 'options', '[]'::jsonb)) = 0
  loop
    v_prywatne := gen_random_uuid()::text;
    update public.page_fields as f
    set config = f.config || jsonb_build_object(
      'options', jsonb_build_array(
        jsonb_build_object('id', gen_random_uuid()::text, 'label', 'Praca', 'color', ''),
        jsonb_build_object('id', gen_random_uuid()::text, 'label', 'Studia', 'color', ''),
        jsonb_build_object('id', v_prywatne, 'label', 'Prywatne', 'color', '')
      ),
      'default_option', v_prywatne
    )
    where f.id = v_pole.id;

    update public.page_blocks as b
    set content = jsonb_set(b.content, '{settings}', (b.content -> 'settings') - 'views')
    where b.id = v_pole.block_id
      and b.content -> 'settings' -> 'views' = '[]'::jsonb;
  end loop;
end;
$$;

select public.hasla_domyslne_kategorie();

-- Kategorie to opcje kolumny „Kategoria”, a wpis trzyma id opcji. Każda funkcja najpierw blokuje tę kolumnę,
-- więc dwie karty nie zgubią sobie zmian.

-- Dodaje kategorię (p_id null) albo zmienia jej nazwę; zwraca id
create function public.save_password_category(p_id text, p_name text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id text := coalesce(p_id, gen_random_uuid()::text);
  v_field record;
begin
  select f.id, coalesce(f.config -> 'options', '[]'::jsonb) as options into v_field
  from public.page_fields as f
  join public.page_blocks as b on b.id = f.block_id
  join public.pages as p on p.id = b.page_id
  where p.user_id = auth.uid() and p.is_system and p.template_key = 'passwords' and f.name = 'Kategoria'
  for update of f;
  if not found or (p_id is not null and not exists (
    select 1 from jsonb_array_elements(v_field.options) as e (opt) where e.opt ->> 'id' = p_id
  )) then
    raise exception 'category_not_found';
  end if;

  if char_length(v_name) not between 1 and 30 then
    raise exception 'category_name';
  end if;
  if lower(v_name) = 'wszystkie' or exists (
    select 1 from jsonb_array_elements(v_field.options) as e (opt)
    where e.opt ->> 'id' <> v_id and lower(btrim(e.opt ->> 'label')) = lower(v_name)
  ) then
    raise exception 'category_taken';
  end if;
  if p_id is null and jsonb_array_length(v_field.options) >= 100 then
    raise exception 'too_many_categories';
  end if;

  update public.page_fields as f
  set config = f.config || jsonb_build_object('options', case
    when p_id is null then v_field.options || jsonb_build_array(jsonb_build_object('id', v_id, 'label', v_name, 'color', ''))
    else (
      select jsonb_agg(
        case when e.opt ->> 'id' = p_id then e.opt || jsonb_build_object('label', v_name) else e.opt end
        order by e.ord
      )
      from jsonb_array_elements(v_field.options) with ordinality as e (opt, ord)
    )
  end)
  where f.id = v_field.id;
  return v_id;
end;
$$;

-- Usuwa kategorię i przenosi jej wpisy (także z Kosza) do p_to. Bez p_to nie może mieć żywych wpisów, a te z Kosza
-- przechodzą do „Prywatne” (gdy jej nie ma: do pierwszej). Zwraca dane dla undo_delete_password_category.
create function public.delete_password_category(p_id text, p_to text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_field record;
  v_ids text[];
  v_option jsonb;
  v_index int;
  v_default text;
  v_to text := p_to;
  v_rows jsonb;
  v_live boolean;
begin
  select f.id, f.block_id, f.config ->> 'default_option' as default_option,
    coalesce(f.config -> 'options', '[]'::jsonb) as options
  into v_field
  from public.page_fields as f
  join public.page_blocks as b on b.id = f.block_id
  join public.pages as p on p.id = b.page_id
  where p.user_id = auth.uid() and p.is_system and p.template_key = 'passwords' and f.name = 'Kategoria'
  for update of f;
  if not found then
    raise exception 'category_not_found';
  end if;
  select e.opt, (e.ord - 1)::int into v_option, v_index
  from jsonb_array_elements(v_field.options) with ordinality as e (opt, ord)
  where e.opt ->> 'id' = p_id;
  if not found then
    raise exception 'category_not_found';
  end if;
  if jsonb_array_length(v_field.options) = 1 then
    raise exception 'last_category';
  end if;

  v_ids := array(select e.opt ->> 'id' from jsonb_array_elements(v_field.options) as e (opt));
  if p_to = p_id or p_to <> all (v_ids) then
    raise exception 'category_not_found';
  end if;
  -- Kategoria wpisu bez kategorii albo z nieistniejącą: domyślna, potem „Prywatne”, potem pierwsza (tak samo liczy ekran)
  select e.opt ->> 'id' into v_default
  from jsonb_array_elements(v_field.options) with ordinality as e (opt, ord)
  order by (e.opt ->> 'id') is not distinct from v_field.default_option desc,
    lower(btrim(e.opt ->> 'label')) = 'prywatne' desc, e.ord
  limit 1;
  if p_to is null then
    select e.opt ->> 'id' into v_to
    from jsonb_array_elements(v_field.options) with ordinality as e (opt, ord)
    where e.opt ->> 'id' <> p_id
    order by lower(btrim(e.opt ->> 'label')) = 'prywatne' desc, e.ord
    limit 1;
  end if;

  with moved as (
    update public.page_rows as r
    set values = r.values || jsonb_build_object(v_field.id::text, v_to)
    where r.block_id = v_field.block_id
      and case when r.values ->> v_field.id::text = any (v_ids) then r.values ->> v_field.id::text else v_default end = p_id
    returning r.id, r.deleted_at
  )
  select coalesce(jsonb_agg(m.id), '[]'::jsonb), coalesce(bool_or(m.deleted_at is null), false)
  into v_rows, v_live
  from moved as m;
  -- Dopiero po UPDATE, żeby zobaczyć też wpis dodany w tej chwili w innej karcie; wyjątek cofa przeniesienie
  if p_to is null and v_live then
    raise exception 'category_not_empty';
  end if;

  update public.page_fields as f
  set config = f.config || jsonb_build_object('options', v_field.options - v_index)
    || case when p_id = v_default then jsonb_build_object('default_option', v_to) else '{}'::jsonb end
  where f.id = v_field.id;
  return jsonb_build_object('option', v_option, 'index', v_index, 'to', v_to, 'was_default', p_id = v_default, 'rows', v_rows);
end;
$$;

-- „Cofnij” usunięcia kategorii; wpis przeniesiony potem gdzie indziej zostaje tam
create function public.undo_delete_password_category(p_undo jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_option jsonb := p_undo -> 'option';
  v_field record;
begin
  select f.id, f.block_id, coalesce(f.config -> 'options', '[]'::jsonb) as options into v_field
  from public.page_fields as f
  join public.page_blocks as b on b.id = f.block_id
  join public.pages as p on p.id = b.page_id
  where p.user_id = auth.uid() and p.is_system and p.template_key = 'passwords' and f.name = 'Kategoria'
  for update of f;
  if not found or v_option ->> 'id' is null or v_option ->> 'label' is null then
    raise exception 'category_not_found';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_field.options) as e (opt)
    where e.opt ->> 'id' = v_option ->> 'id'
      or lower(btrim(e.opt ->> 'label')) = lower(btrim(v_option ->> 'label'))
  ) then
    raise exception 'category_taken';
  end if;
  if jsonb_array_length(v_field.options) >= 100 then
    raise exception 'too_many_categories';
  end if;

  update public.page_fields as f
  set config = f.config || jsonb_build_object('options', (
      select jsonb_agg(x.opt order by x.ord)
      from (
        select e.opt, e.ord::numeric as ord from jsonb_array_elements(v_field.options) with ordinality as e (opt, ord)
        union all
        select v_option, (p_undo ->> 'index')::int + 0.5
      ) as x
    ))
    || case when (p_undo ->> 'was_default')::boolean
      then jsonb_build_object('default_option', v_option ->> 'id') else '{}'::jsonb end
  where f.id = v_field.id;

  update public.page_rows as r
  set values = r.values || jsonb_build_object(v_field.id::text, v_option ->> 'id')
  where r.block_id = v_field.block_id
    and r.id in (select x.id::uuid from jsonb_array_elements_text(p_undo -> 'rows') as x (id))
    and r.values ->> v_field.id::text = p_undo ->> 'to';
end;
$$;

-- Hasła i notatki osobno, także z Kosza, bo reset_vault czyści i Kosz. Razem tyle, co count_secrets.
create function public.count_vault_secrets()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'passwords', count(*) filter (where f.name <> 'Notatka'),
    'notes', count(*) filter (where f.name = 'Notatka')
  )
  from public.page_fields as f
  join public.page_rows as r on r.block_id = f.block_id
  where f.type = 'secret'
    and f.user_id = auth.uid()
    and r.user_id = auth.uid()
    and coalesce(jsonb_typeof(r.values -> f.id::text), 'null') <> 'null';
$$;

revoke execute on function public.save_password_category(text, text) from public, anon;
revoke execute on function public.delete_password_category(text, text) from public, anon;
revoke execute on function public.undo_delete_password_category(jsonb) from public, anon;
revoke execute on function public.count_vault_secrets() from public, anon;
grant execute on function public.save_password_category(text, text) to authenticated;
grant execute on function public.delete_password_category(text, text) to authenticated;
grant execute on function public.undo_delete_password_category(jsonb) to authenticated;
grant execute on function public.count_vault_secrets() to authenticated;
