-- Assistant: permission to change Food, and saving a week of meals as one operation with its undoing.
-- Removes nothing and runs BEFORE the code: the current code never writes 'food' and does not call the new functions.

-- 1. Permission ---------------------------------------------------------------------------------------------------------

alter table public.assistant_settings
  drop constraint assistant_settings_change_modules_check,
  add constraint assistant_settings_change_modules_check check (
    change_modules <@ array['calendar', 'sport', 'habits', 'projects', 'food']
    and cardinality(change_modules) <= 5
  );

-- 2. Saving -------------------------------------------------------------------------------------------------------------

-- New recipes with their ingredients and the planned meals, all or nothing. The ids come from the caller, so a repeated
-- call adds nothing twice, and a recipe that undoing put in the Trash comes back instead of a second one.
create function public.save_meal_plan(p_recipes jsonb, p_entries jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_recipe jsonb;
  v_items jsonb;
  v_added int;
begin
  -- The lock of food_apply_entries
  perform pg_advisory_xact_lock(hashtextextended('rhytm.food.' || auth.uid()::text, 0));

  for v_recipe in select r.value from jsonb_array_elements(coalesce(p_recipes, '[]'::jsonb)) as r loop
    update public.food_recipes as r set deleted_at = null
    where r.id = (v_recipe ->> 'id')::uuid and r.user_id = auth.uid();
    if found then
      continue;
    end if;
    v_items := coalesce(v_recipe -> 'items', '[]'::jsonb);
    if jsonb_array_length(v_items) = 0 then
      raise exception 'food_items_required' using errcode = '22023';
    end if;
    insert into public.food_recipes (id, name, meal, time_min, servings)
    values ((v_recipe ->> 'id')::uuid, v_recipe ->> 'name', v_recipe ->> 'meal', (v_recipe ->> 'time_min')::int, 1);
    -- Locked: the product cannot be deleted at this moment
    with products as (
      select p.id from public.food_products as p
      where p.user_id = auth.uid() and p.deleted_at is null
        and p.id in (select (i.value ->> 'product_id')::uuid from jsonb_array_elements(v_items) as i)
      for share
    )
    insert into public.food_recipe_items (recipe_id, product_id, qty, in_measure, position)
    select (v_recipe ->> 'id')::uuid, p.id, (i.value ->> 'qty')::numeric, false, i.nr
    from jsonb_array_elements(v_items) with ordinality as i (value, nr)
    join products as p on p.id = (i.value ->> 'product_id')::uuid;
    get diagnostics v_added = row_count;
    if v_added <> jsonb_array_length(v_items) then
      raise exception 'food_product_missing' using errcode = 'P0002';
    end if;
  end loop;

  if exists (
    select 1 from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) as e
    where not exists (
      select 1 from public.food_recipes as r
      where r.id = (e.value ->> 'recipe_id')::uuid and r.user_id = auth.uid() and r.deleted_at is null
    )
  ) then
    raise exception 'food_recipe_missing' using errcode = 'P0002';
  end if;
  insert into public.food_entries (id, date, meal, recipe_id, qty)
  select (e.value ->> 'id')::uuid, (e.value ->> 'date')::date, e.value ->> 'meal', (e.value ->> 'recipe_id')::uuid,
    (e.value ->> 'qty')::numeric
  from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) as e
  on conflict (id) do nothing;
end;
$$;

-- 3. Undoing ------------------------------------------------------------------------------------------------------------

-- What was eaten stays, with its snapshot. A recipe goes to the Trash unless another planned meal uses it.
create function public.undo_meal_plan(p_entries uuid[], p_recipes uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('rhytm.food.' || auth.uid()::text, 0));
  delete from public.food_entries as e
  where e.id = any (p_entries) and e.user_id = auth.uid() and e.status <> 'eaten';
  update public.food_recipes as r set deleted_at = now()
  where r.id = any (p_recipes) and r.user_id = auth.uid() and r.deleted_at is null
    and not exists (
      select 1 from public.food_entries as e
      where e.recipe_id = r.id and e.user_id = auth.uid() and e.status <> 'eaten'
    );
end;
$$;

revoke execute on function public.save_meal_plan(jsonb, jsonb) from public, anon;
revoke execute on function public.undo_meal_plan(uuid[], uuid[]) from public, anon;
grant execute on function public.save_meal_plan(jsonb, jsonb) to authenticated;
grant execute on function public.undo_meal_plan(uuid[], uuid[]) to authenticated;
