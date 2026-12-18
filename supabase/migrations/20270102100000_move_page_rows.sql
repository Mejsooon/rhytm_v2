-- Moving rows of a database (docs/superpowers/specs/2026-12-18-strony-przenoszenie-design.md): a new place, a new
-- parent row, the value of the target group and the view settings in one transaction.
-- Runs BEFORE the code is deployed. It removes nothing, and the code from before it works on it unchanged.

-- page_rows_parent_guard: the body from 20261228100000_strony.sql, except that the parent can now change. Still one
-- level, a live child only under a live parent, and no children or body on system pages.
create or replace function public.page_rows_parent_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_parent public.page_rows;
  v_moved boolean := tg_op = 'UPDATE' and new.parent_id is distinct from old.parent_id;
begin
  if (new.parent_id is not null or new.body <> '[]'::jsonb)
    and (tg_op = 'INSERT' or v_moved or new.body is distinct from old.body)
    and exists (
      select 1 from public.page_blocks as b
      join public.pages as p on p.id = b.page_id
      where b.id = new.block_id and p.is_system
    ) then
    raise exception 'Wiersz strony systemowej nie ma podwierszy ani treści';
  end if;

  if new.parent_id is null
    or (tg_op = 'UPDATE' and not v_moved and (old.deleted_at is null or new.deleted_at is not null)) then
    return new;
  end if;

  -- Locks the parent: a delete or a move of the parent running at the same time already sees this child
  select * into v_parent from public.page_rows as r
  where r.id = new.parent_id and r.block_id = new.block_id and r.user_id = new.user_id
  for share;
  if not found then
    raise exception 'Nie znaleziono wiersza nadrzędnego' using errcode = 'P0002';
  end if;
  if v_parent.parent_id is not null and (tg_op = 'INSERT' or v_moved) then
    raise exception 'Podwiersz nie może mieć podwierszy';
  end if;
  if v_moved and exists (select 1 from public.page_rows as r where r.parent_id = new.id and r.deleted_at is null) then
    raise exception 'Podwiersz nie może mieć podwierszy';
  end if;
  if v_parent.deleted_at is not null and new.deleted_at is null then
    raise exception 'parent_in_trash' using detail = coalesce((
      select v_parent.values ->> f.id::text from public.page_fields as f
      where f.block_id = new.block_id and f.is_title limit 1
    ), '');
  end if;
  -- While this row was in the trash, its parent became a child itself: the row returns one level up
  if v_parent.parent_id is not null and new.deleted_at is null then
    new.parent_id := v_parent.parent_id;
    perform 1 from public.page_rows as r where r.id = new.parent_id and r.deleted_at is null for share;
    if not found then
      raise exception 'parent_in_trash' using detail = '';
    end if;
  end if;
  return new;
end;
$$;

-- p_positions: {row id: position} of the rows on screen; a row deleted meanwhile does not matter.
-- p_parents: {row id: parent id | null}. p_values: as in set_row_values. p_settings: the stored view settings, or null
-- when they stay. All or nothing: when a row from p_parents or p_values is gone, the exception row_missing.
create function public.move_page_rows(p_block_id uuid, p_positions jsonb, p_parents jsonb, p_values jsonb, p_settings jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count int;
begin
  -- Two moves in the same database run one after the other
  perform 1 from public.page_blocks as b
  where b.id = p_block_id and b.user_id = auth.uid() and b.type = 'table'
  for update;
  if not found then
    raise exception 'Nie znaleziono bloku' using errcode = 'P0002';
  end if;

  update public.page_rows as r
  set position = e.value::int
  from jsonb_each_text(coalesce(p_positions, '{}'::jsonb)) as e
  where r.id = e.key::uuid and r.block_id = p_block_id and r.user_id = auth.uid() and r.position <> e.value::int;

  update public.page_rows as r
  set parent_id = e.value::uuid
  from jsonb_each_text(coalesce(p_parents, '{}'::jsonb)) as e
  where r.id = e.key::uuid and r.block_id = p_block_id and r.user_id = auth.uid() and r.deleted_at is null;
  get diagnostics v_count = row_count;
  if v_count < (select count(*) from jsonb_object_keys(coalesce(p_parents, '{}'::jsonb))) then
    raise exception 'row_missing' using errcode = 'P0002';
  end if;

  perform public.set_row_values(p_block_id, p_values);

  if p_settings is not null then
    update public.page_blocks as b
    set content = b.content || jsonb_build_object('settings', coalesce(b.content -> 'settings', '{}'::jsonb) || p_settings)
    where b.id = p_block_id;
  end if;
end;
$$;

revoke execute on function public.move_page_rows(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.move_page_rows(uuid, jsonb, jsonb, jsonb, jsonb) to authenticated;
