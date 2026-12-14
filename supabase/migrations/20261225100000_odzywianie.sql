-- Odżywianie: cele, produkty, przepisy, talerz z planem i zakupy. W Sporcie: ukryte ćwiczenia, kcal siłowni i jeden
-- wzór kcal (ponad spoczynek). Tylko dokłada tabele i kolumny oraz przelicza szacunki kcal; kod sprzed migracji działa
-- po niej bez zmian. Powiązania w obrębie food_* idą kluczem złożonym z user_id, więc cudzego wiersza nie da się podpiąć.

-- Wiersz obowiązuje od valid_from do następnego. protein_g i fat_g puste = brak wagi.
create table public.food_goals (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  valid_from date not null,
  base_kcal int not null default 2400 check (base_kcal between 1200 and 5000),
  goal text not null default 'keep' check (goal in ('cut', 'keep', 'bulk')),
  own boolean not null default false,
  protein_g int check (protein_g between 0 and 600),
  fat_g int check (fat_g between 0 and 400),
  primary key (user_id, valid_from),
  check (not own or (protein_g is not null and fat_g is not null))
);

-- Wartości na 100 g albo 100 ml. library_key: produkt wzięty z biblioteki w kodzie.
create table public.food_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  library_key text,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  unit text not null default 'g' check (unit in ('g', 'ml')),
  kcal numeric(6, 2) not null check (kcal between 0 and 900),
  protein numeric(5, 2) not null check (protein between 0 and 100),
  fat numeric(5, 2) not null check (fat between 0 and 100),
  carbs numeric(5, 2) not null check (carbs between 0 and 100),
  measure text check (measure in (
    'szt.', 'puszka', 'kromka', 'ząbek', 'łyżka', 'łyżeczka', 'szczypta', 'szklanka', 'opakowanie', 'plaster'
  )),
  measure_weight numeric(7, 2) check (measure_weight > 0 and measure_weight <= 2000),
  aisle text not null default 'inne' check (aisle in ('nabial', 'mieso', 'warzywa', 'zboza', 'inne')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  check ((measure is null) = (measure_weight is null))
);
create unique index food_products_name_idx on public.food_products (user_id, lower(btrim(name))) where deleted_at is null;
create unique index food_products_library_idx on public.food_products (user_id, library_key)
  where deleted_at is null and library_key is not null;

create table public.food_recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  meal text not null check (meal in ('br', 'lu', 'sn', 'di')),
  time_min int not null check (time_min between 1 and 600),
  servings smallint not null default 1 check (servings between 1 and 8),
  steps text[] not null default '{}' check (cardinality(steps) <= 50),
  favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);
create unique index food_recipes_name_idx on public.food_recipes (user_id, lower(btrim(name))) where deleted_at is null;

-- qty na cały przepis: g albo ml, a przy in_measure w mierze produktu
create table public.food_recipe_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id uuid not null,
  product_id uuid not null,
  qty numeric(8, 2) not null check (qty > 0 and qty <= 2000),
  in_measure boolean not null default false,
  position smallint not null,
  foreign key (recipe_id, user_id) references public.food_recipes (id, user_id) on delete cascade,
  -- Bez on delete: produktu z przepisu nie da się usunąć
  foreign key (product_id, user_id) references public.food_products (id, user_id)
);
create index food_recipe_items_recipe_id_idx on public.food_recipe_items (recipe_id);
create index food_recipe_items_product_id_idx on public.food_recipe_items (product_id);
create index food_recipe_items_user_id_idx on public.food_recipe_items (user_id);

-- Talerz i plan. qty: porcje przepisu albo g/ml produktu; measure_qty: ta sama ilość w mierze, w której ją wpisano.
-- Zjedzona pozycja ma migawkę, więc późniejsze zmiany przepisu i produktu jej nie ruszają.
create table public.food_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  meal text not null check (meal in ('br', 'lu', 'sn', 'di')),
  position int not null default 0,
  recipe_id uuid,
  product_id uuid,
  qty numeric(8, 2) not null check (qty > 0 and qty <= 2000),
  measure_qty numeric(8, 2) check (measure_qty > 0),
  status text not null default 'plan' check (status in ('plan', 'eaten', 'skipped')),
  eaten_at timestamptz,
  snap_name text,
  snap_kcal numeric(8, 2),
  snap_protein numeric(7, 2),
  snap_fat numeric(7, 2),
  snap_carbs numeric(7, 2),
  created_at timestamptz not null default now(),
  foreign key (recipe_id, user_id) references public.food_recipes (id, user_id) on delete set null (recipe_id),
  foreign key (product_id, user_id) references public.food_products (id, user_id) on delete set null (product_id),
  check (recipe_id is null or product_id is null),
  check (recipe_id is null or qty <= 10),
  check ((status = 'eaten') = (eaten_at is not null)),
  check (status <> 'eaten' or num_nonnulls(snap_name, snap_kcal, snap_protein, snap_fat, snap_carbs) = 5),
  check (status = 'eaten' or recipe_id is not null or product_id is not null)
);
create index food_entries_user_id_date_idx on public.food_entries (user_id, date);
create index food_entries_recipe_id_idx on public.food_entries (recipe_id);
create index food_entries_product_id_idx on public.food_entries (product_id);

-- bought_qty: ile kupiono w chwili bought_at (g/ml); zjedzone później posiłki zużywają tę ilość przy odczycie
create table public.food_shopping (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid not null,
  at_home boolean not null default false,
  bought_qty numeric(10, 2) not null default 0 check (bought_qty >= 0),
  bought_at timestamptz,
  primary key (user_id, product_id),
  foreign key (product_id, user_id) references public.food_products (id, user_id) on delete cascade,
  check (bought_qty = 0 or bought_at is not null)
);
create index food_shopping_product_id_idx on public.food_shopping (product_id);

alter table public.food_goals enable row level security;
alter table public.food_products enable row level security;
alter table public.food_recipes enable row level security;
alter table public.food_recipe_items enable row level security;
alter table public.food_entries enable row level security;
alter table public.food_shopping enable row level security;

create policy "food_goals_select_own" on public.food_goals
  for select to authenticated using (user_id = (select auth.uid()));
create policy "food_goals_insert_own" on public.food_goals
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "food_goals_update_own" on public.food_goals
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "food_goals_delete_own" on public.food_goals
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "food_products_select_own" on public.food_products
  for select to authenticated using (user_id = (select auth.uid()));
create policy "food_products_insert_own" on public.food_products
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "food_products_update_own" on public.food_products
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "food_products_delete_own" on public.food_products
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "food_recipes_select_own" on public.food_recipes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "food_recipes_insert_own" on public.food_recipes
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "food_recipes_update_own" on public.food_recipes
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "food_recipes_delete_own" on public.food_recipes
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "food_recipe_items_select_own" on public.food_recipe_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "food_recipe_items_insert_own" on public.food_recipe_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "food_recipe_items_update_own" on public.food_recipe_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "food_recipe_items_delete_own" on public.food_recipe_items
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "food_entries_select_own" on public.food_entries
  for select to authenticated using (user_id = (select auth.uid()));
create policy "food_entries_insert_own" on public.food_entries
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "food_entries_update_own" on public.food_entries
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "food_entries_delete_own" on public.food_entries
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "food_shopping_select_own" on public.food_shopping
  for select to authenticated using (user_id = (select auth.uid()));
create policy "food_shopping_insert_own" on public.food_shopping
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "food_shopping_update_own" on public.food_shopping
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "food_shopping_delete_own" on public.food_shopping
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.food_goals to authenticated;
grant select, insert, update, delete on public.food_products to authenticated;
grant select, insert, update, delete on public.food_recipes to authenticated;
grant select, insert, update, delete on public.food_recipe_items to authenticated;
grant select, insert, update, delete on public.food_entries to authenticated;
grant select, insert, update, delete on public.food_shopping to authenticated;
grant all on public.food_goals, public.food_products, public.food_recipes,
  public.food_recipe_items, public.food_entries, public.food_shopping to service_role;

-- Trwałe usunięcie przepisu: jego niezjedzone pozycje nie mają już czego pokazać. Zjedzone zostają z migawką.
create function public.food_recipe_gone()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.food_entries as e where e.recipe_id = old.id and e.status <> 'eaten';
  return old;
end;
$$;
create trigger food_recipe_gone before delete on public.food_recipes
  for each row execute function public.food_recipe_gone();
revoke execute on function public.food_recipe_gone() from public, anon, authenticated;

-- To samo dla produktu: do Kosza trafia bez planu, ale mogła zostać pominięta pozycja
create function public.food_product_gone()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.food_entries as e where e.product_id = old.id and e.status <> 'eaten';
  return old;
end;
$$;
create trigger food_product_gone before delete on public.food_products
  for each row execute function public.food_product_gone();
revoke execute on function public.food_product_gone() from public, anon, authenticated;

-- Jedyny zapis talerza: usuwa p_delete i wpisuje pełne wiersze p_upsert, całość albo nic.
-- Zwraca wiersze sprzed zmiany i id dodanych; „Cofnij” to to samo wywołanie z odwrotnymi danymi.
create function public.food_apply_entries(p_upsert jsonb, p_delete uuid[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_before jsonb;
  v_added jsonb;
begin
  -- Dwa zapisy jednego talerza idą po kolei
  perform pg_advisory_xact_lock(hashtextextended('rhytm.food.' || auth.uid()::text, 0));

  select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) into v_before
  from public.food_entries as e
  where e.id = any (coalesce(p_delete, '{}'::uuid[]))
    or e.id in (select u.id from jsonb_populate_recordset(null::public.food_entries, coalesce(p_upsert, '[]'::jsonb)) as u);

  delete from public.food_entries as e where e.id = any (coalesce(p_delete, '{}'::uuid[]));

  insert into public.food_entries (
    id, user_id, date, meal, position, recipe_id, product_id, qty, measure_qty, status, eaten_at,
    snap_name, snap_kcal, snap_protein, snap_fat, snap_carbs, created_at
  )
  select u.id, auth.uid(), u.date, u.meal, coalesce(u.position, 0), u.recipe_id, u.product_id, u.qty, u.measure_qty,
    u.status, u.eaten_at, u.snap_name, u.snap_kcal, u.snap_protein, u.snap_fat, u.snap_carbs, coalesce(u.created_at, now())
  from jsonb_populate_recordset(null::public.food_entries, coalesce(p_upsert, '[]'::jsonb)) as u
  on conflict (id) do update set
    date = excluded.date, meal = excluded.meal, position = excluded.position, recipe_id = excluded.recipe_id,
    product_id = excluded.product_id, qty = excluded.qty, measure_qty = excluded.measure_qty, status = excluded.status,
    eaten_at = excluded.eaten_at, snap_name = excluded.snap_name, snap_kcal = excluded.snap_kcal,
    snap_protein = excluded.snap_protein, snap_fat = excluded.snap_fat, snap_carbs = excluded.snap_carbs;

  select coalesce(jsonb_agg(u.id), '[]'::jsonb) into v_added
  from jsonb_populate_recordset(null::public.food_entries, coalesce(p_upsert, '[]'::jsonb)) as u
  where not v_before @> jsonb_build_array(jsonb_build_object('id', u.id));

  return jsonb_build_object('before', v_before, 'added', v_added);
end;
$$;

-- Nowy przepis (p_id null) albo zmiana: wiersz i wszystkie składniki naraz. Składnik musi być żywym produktem.
create function public.save_food_recipe(p_id uuid, p_recipe jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_steps text[] := array(select jsonb_array_elements_text(coalesce(p_recipe -> 'steps', '[]'::jsonb)));
begin
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'food_items_required' using errcode = '22023';
  end if;
  -- Blokada: produktu nie da się w tej chwili usunąć
  perform 1 from public.food_products as p
  where p.id in (select (i.item ->> 'product_id')::uuid from jsonb_array_elements(p_items) as i (item))
  for share;
  if exists (
    select 1 from jsonb_array_elements(p_items) as i (item)
    where not exists (
      select 1 from public.food_products as p
      where p.id = (i.item ->> 'product_id')::uuid and p.user_id = auth.uid() and p.deleted_at is null
    )
  ) then
    raise exception 'food_product_missing' using errcode = 'P0002';
  end if;

  if v_id is null then
    insert into public.food_recipes (name, meal, time_min, servings, steps)
    values (p_recipe ->> 'name', p_recipe ->> 'meal', (p_recipe ->> 'time_min')::int, (p_recipe ->> 'servings')::smallint, v_steps)
    returning id into v_id;
  else
    update public.food_recipes as r
    set name = p_recipe ->> 'name', meal = p_recipe ->> 'meal', time_min = (p_recipe ->> 'time_min')::int,
      servings = (p_recipe ->> 'servings')::smallint, steps = v_steps, updated_at = now()
    where r.id = v_id and r.user_id = auth.uid() and r.deleted_at is null;
    if not found then
      raise exception 'food_recipe_missing' using errcode = 'P0002';
    end if;
    delete from public.food_recipe_items as i where i.recipe_id = v_id;
  end if;

  insert into public.food_recipe_items (recipe_id, product_id, qty, in_measure, position)
  select v_id, (i.item ->> 'product_id')::uuid, (i.item ->> 'qty')::numeric, coalesce((i.item ->> 'in_measure')::boolean, false), i.nr
  from jsonb_array_elements(p_items) with ordinality as i (item, nr);
  return v_id;
end;
$$;

-- Do Kosza razem z niezjedzonymi pozycjami od p_from. Zwraca te pozycje dla undo_delete_food_recipe.
create function public.delete_food_recipe(p_id uuid, p_from date)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_entries jsonb;
begin
  if p_from is null then
    raise exception 'date_required' using errcode = '22004';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rhytm.food.' || auth.uid()::text, 0));
  update public.food_recipes as r set deleted_at = now()
  where r.id = p_id and r.user_id = auth.uid() and r.deleted_at is null;
  if not found then
    raise exception 'food_recipe_missing' using errcode = 'P0002';
  end if;
  with usuniete as (
    delete from public.food_entries as e
    where e.recipe_id = p_id and e.status <> 'eaten' and e.date >= p_from
    returning e.*
  )
  select coalesce(jsonb_agg(to_jsonb(u)), '[]'::jsonb) into v_entries from usuniete as u;
  return v_entries;
end;
$$;

create function public.undo_delete_food_recipe(p_id uuid, p_entries jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.food_recipes as r set deleted_at = null
  where r.id = p_id and r.user_id = auth.uid() and r.deleted_at is not null;
  if not found then
    raise exception 'food_recipe_missing' using errcode = 'P0002';
  end if;
  perform public.food_apply_entries(
    (select coalesce(jsonb_agg(x.e), '[]'::jsonb) from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) as x (e)
     where x.e ->> 'recipe_id' = p_id::text),
    '{}'::uuid[]
  );
end;
$$;

-- Produkt do Kosza, o ile nie używa go żaden przepis (także z Kosza) ani niezjedzona pozycja
create function public.delete_food_product(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.food_products as p
  where p.id = p_id and p.user_id = auth.uid() and p.deleted_at is null
  for update;
  if not found then
    raise exception 'food_product_missing' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.food_recipe_items as i where i.product_id = p_id)
    or exists (select 1 from public.food_entries as e where e.product_id = p_id and e.status = 'plan') then
    raise exception 'food_product_used' using errcode = '23503';
  end if;
  update public.food_products as p set deleted_at = now() where p.id = p_id;
end;
$$;

revoke execute on function public.food_apply_entries(jsonb, uuid[]) from public, anon;
revoke execute on function public.save_food_recipe(uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.delete_food_recipe(uuid, date) from public, anon;
revoke execute on function public.undo_delete_food_recipe(uuid, jsonb) from public, anon;
revoke execute on function public.delete_food_product(uuid) from public, anon;
grant execute on function public.food_apply_entries(jsonb, uuid[]) to authenticated;
grant execute on function public.save_food_recipe(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.delete_food_recipe(uuid, date) to authenticated;
grant execute on function public.undo_delete_food_recipe(uuid, jsonb) to authenticated;
grant execute on function public.delete_food_product(uuid) to authenticated;

-- Sport: ukryte ćwiczenie znika z wyboru, a historia i szablony zostają. kcal tylko dla siłowni (bieg i inne mają własne).
alter table public.exercises add column hidden boolean not null default false;
alter table public.sport_sessions add column kcal int check (kcal >= 0);

-- Jednorazowo: kcal ponad spoczynek, do 10. Bieg 1 kcal na kg i km; inne sporty (MET - 1) zamiast MET, więc dawna waga
-- nie jest potrzebna; siłownia z obecnej wagi, czasu i trudności. MET jak w src/features/sport/activities.ts.
create function public.sport_kcal_ponad_spoczynek()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.runs as r
  set kcal = round(r.weight_kg_snapshot * r.distance_km, -1)
  from public.sport_sessions as s
  where s.id = r.session_id and s.completed and r.weight_kg_snapshot is not null and r.distance_km is not null;

  update public.activities as a
  set kcal = round(a.kcal * (m.met - 1) / m.met, -1)
  from (
    select x.session_id, coalesce(k.met, 5) as met
    from public.activities as x
    left join (values
      ('tenis', 7.3), ('rower', 7.5), ('pływanie', 7.0), ('pole dance', 5.0), ('joga', 2.5), ('squash', 12.0), ('padel', 6.0),
      ('piłka nożna', 7.0), ('koszykówka', 6.5), ('wspinaczka', 8.0), ('taniec', 5.0), ('pilates', 3.0), ('boks', 9.0),
      ('spacer', 3.5), ('rolki', 7.0), ('narty', 6.0)
    ) as k (nazwa, met) on k.nazwa = lower(btrim(x.kind))
  ) as m
  where m.session_id = a.session_id and a.kcal is not null;

  update public.sport_sessions as s
  set kcal = round(
    ((case when s.difficulty <= 4 then 3.5 when s.difficulty >= 8 then 6 else 5 end) - 1)
      * p.weight_kg * extract(epoch from s.end_local - s.start_local) / 3600, -1)
  from public.profiles as p
  where p.user_id = s.user_id and s.type = 'gym' and s.completed and s.end_local is not null and p.weight_kg is not null;
$$;
revoke execute on function public.sport_kcal_ponad_spoczynek() from public, anon, authenticated;
select public.sport_kcal_ponad_spoczynek();

-- purge_trash: ciało z 20261223100000_projekty.sql plus Odżywianie. Przepisy przed produktami, bo składniki ich trzymają.
create or replace function public.purge_trash()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.page_rows as r where r.deleted_at < now() - interval '30 days';
  delete from public.page_blocks as b where b.deleted_at < now() - interval '30 days';
  delete from public.pages as p where p.deleted_at < now() - interval '30 days';
  delete from public.money_transactions as t
  where t.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_settings as s
                    where s.user_id = t.user_id and t.renewal_date >= s.renewals_from);
  delete from public.money_accounts as a
  where a.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_transactions as t where a.id in (t.account_id, t.to_account_id));
  delete from public.money_categories as c
  where c.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_transactions as t where t.category_id = c.id);
  delete from public.learn_terms as t where t.deleted_at < now() - interval '30 days';
  delete from public.learn_books as b where b.deleted_at < now() - interval '30 days';
  delete from public.learn_courses as c where c.deleted_at < now() - interval '30 days';
  delete from public.learn_genres as g where g.deleted_at < now() - interval '30 days';
  delete from public.project_tasks as t where t.deleted_at < now() - interval '30 days';
  delete from public.projects as p where p.deleted_at < now() - interval '30 days';
  delete from public.food_recipes as r where r.deleted_at < now() - interval '30 days';
  delete from public.food_products as p
  where p.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.food_recipe_items as i where i.product_id = p.id)
    and not exists (select 1 from public.food_entries as e where e.product_id = p.id and e.status = 'plan');
$$;
revoke execute on function public.purge_trash() from public, anon, authenticated;
