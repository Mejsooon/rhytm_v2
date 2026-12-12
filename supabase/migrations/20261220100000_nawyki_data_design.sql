-- Nawyki wg „Rhytm Data Design”: ikona i kolor nawyku, liczba wybudzeń w śnie
-- i nawyk jako pozycja w powtarzalnym bloku (tabela habit_blocks). Nie usuwa danych.

alter table public.habits
  add column icon text not null default 'act'
    check (icon in ('act', 'water', 'book', 'pill', 'phone', 'cookie', 'moon', 'leaf', 'pen', 'sun')),
  add column color text not null default 'szalwia'
    check (color in ('szalwia', 'oliwka', 'piasek', 'grafit', 'lupek'));

-- null = nie podano (stare wpisy)
alter table public.sleep_logs add column wakeups smallint check (wakeups between 0 and 9);

-- Powiązanie nawyku z powtarzalnym blokiem, wersjonowane datą: powiązania jednego nawyku nie nakładają się w czasie
-- (valid_to = null: do odwołania).
create table public.habit_blocks (
  habit_id uuid not null references public.habits (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  block_id uuid not null references public.blocks (id) on delete cascade,
  valid_from date not null,
  valid_to date check (valid_to >= valid_from),
  primary key (habit_id, valid_from)
);
create index habit_blocks_user_id_idx on public.habit_blocks (user_id);
create index habit_blocks_block_id_idx on public.habit_blocks (block_id);

alter table public.habit_blocks enable row level security;

create policy "habit_blocks_select_own" on public.habit_blocks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "habit_blocks_insert_own" on public.habit_blocks
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.habits as h
      where h.id = habit_blocks.habit_id and h.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.blocks as b
      where b.id = habit_blocks.block_id and b.user_id = (select auth.uid())
    )
  );
create policy "habit_blocks_update_own" on public.habit_blocks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.habits as h
      where h.id = habit_blocks.habit_id and h.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.blocks as b
      where b.id = habit_blocks.block_id and b.user_id = (select auth.uid())
    )
  );
create policy "habit_blocks_delete_own" on public.habit_blocks
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.habit_blocks to authenticated;
grant all on public.habit_blocks to service_role;

-- Gdy seria staje się blokiem jednorazowym, nawyki przestają być jego pozycjami
-- (także na ścieżkach, które omijają split_block_series).
create function public.blocks_unlink_habits()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.habit_blocks as hb where hb.block_id = new.id;
  return new;
end;
$$;
revoke execute on function public.blocks_unlink_habits() from public, anon, authenticated;

create trigger blocks_unlink_habits
  after update of recurrence on public.blocks
  for each row
  when (old.recurrence is not null and new.recurrence is null)
  execute function public.blocks_unlink_habits();

-- split_block_series: ciało z 20261126100000_tasks_only_in_blocks.sql plus przepinanie powiązań nawyków
-- (fragment „Nawyki w bloku” zaraz po wstawieniu nowej serii).
create or replace function public.split_block_series(
  p_block_id uuid,
  p_from date,
  p_patch jsonb,
  p_delete boolean
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.blocks%rowtype;
  v_new_id uuid;
  v_first_date date;
  v_time_changed boolean;
  v_start_time time;
  v_recurrence jsonb;
begin
  select b.* into v_old from public.blocks as b where b.id = p_block_id for update;
  if not found then
    raise exception 'block_not_found' using errcode = 'P0002';
  end if;
  if v_old.recurrence is null then
    raise exception 'block_not_recurring' using errcode = '22023';
  end if;

  v_first_date := v_old.start_local::date;
  if p_from < v_first_date
    or (v_old.recurrence ? 'until' and p_from > (v_old.recurrence ->> 'until')::date) then
    raise exception 'p_from_out_of_series' using errcode = '22023';
  end if;
  p_patch := coalesce(p_patch, '{}'::jsonb);

  if p_delete then
    -- Zadania od p_from są usuwane razem z wystąpieniami.
    delete from public.tasks as t
    where t.block_id = p_block_id and t.occurrence_date >= p_from;

    if p_from <= v_first_date then
      delete from public.blocks as b where b.id = p_block_id;
    else
      delete from public.block_exceptions as e
      where e.block_id = p_block_id and e.occurrence_date >= p_from;
      update public.blocks as b
      set recurrence = jsonb_set(b.recurrence, '{until}', to_jsonb(to_char(p_from - 1, 'YYYY-MM-DD'))),
          updated_at = now()
      where b.id = p_block_id;
    end if;
    return null;
  end if;

  v_time_changed := p_patch ? 'start_time' or p_patch ? 'duration_min' or p_patch ? 'recurrence';

  v_start_time := case
    when p_patch ? 'start_time' then (p_patch ->> 'start_time')::time
    else v_old.start_local::time
  end;
  v_recurrence := case
    when p_patch ? 'recurrence' and jsonb_typeof(p_patch -> 'recurrence') = 'object' then p_patch -> 'recurrence'
    when p_patch ? 'recurrence' then null
    else v_old.recurrence
  end;

  -- Nowa seria nie może kończyć się przed swoim pierwszym dniem
  if v_recurrence ? 'until' and (v_recurrence ->> 'until')::date < p_from then
    raise exception 'until_before_p_from' using errcode = '22023';
  end if;

  insert into public.blocks (
    user_id, title, category_id, note, start_local, duration_min, timezone, recurrence, remind
  )
  values (
    v_old.user_id,
    case when p_patch ? 'title' then p_patch ->> 'title' else v_old.title end,
    case when p_patch ? 'category_id' then (p_patch ->> 'category_id')::uuid else v_old.category_id end,
    case when p_patch ? 'note' then p_patch ->> 'note' else v_old.note end,
    p_from + v_start_time,
    case when p_patch ? 'duration_min' then (p_patch ->> 'duration_min')::int else v_old.duration_min end,
    v_old.timezone,
    v_recurrence,
    case when p_patch ? 'remind' then (p_patch ->> 'remind')::boolean else v_old.remind end
  )
  returning id into v_new_id;

  -- Nawyki w bloku: powiązanie do p_from - 1 zostaje przy starej serii, od p_from przechodzi na nową
  if v_recurrence is not null then
    insert into public.habit_blocks (habit_id, user_id, block_id, valid_from, valid_to)
    select hb.habit_id, hb.user_id, v_new_id, p_from, hb.valid_to
    from public.habit_blocks as hb
    where hb.block_id = p_block_id and hb.valid_from < p_from
      and (hb.valid_to is null or hb.valid_to >= p_from);
    update public.habit_blocks as hb set block_id = v_new_id
    where hb.block_id = p_block_id and hb.valid_from >= p_from;
  else
    delete from public.habit_blocks as hb
    where hb.block_id = p_block_id and hb.valid_from >= p_from;
  end if;
  update public.habit_blocks as hb set valid_to = p_from - 1
  where hb.block_id = p_block_id and hb.valid_from < p_from
    and (hb.valid_to is null or hb.valid_to >= p_from);

  if p_patch ? 'recurrence' then
    -- Zmiana wzorca powtarzania: zadania z dni spoza nowego wzorca są usuwane
    -- (nowa seria bez powtarzania to jeden blok w dniu p_from, więc zostaje tylko zadanie z p_from).
    -- Dzień tygodnia: 1 = pn … 7 = nd; "weekly" powtarza dzień tygodnia p_from.
    delete from public.tasks as t
    where t.block_id = p_block_id
      and t.occurrence_date >= p_from
      and not (
        case
          when v_recurrence is null then t.occurrence_date = p_from
          when v_recurrence ? 'until' and t.occurrence_date > (v_recurrence ->> 'until')::date then false
          else (
            v_recurrence ->> 'freq' = 'daily'
            or (v_recurrence ->> 'freq' = 'weekdays' and extract(isodow from t.occurrence_date) <= 5)
            or (v_recurrence ->> 'freq' = 'weekly'
              and extract(isodow from t.occurrence_date) = extract(isodow from p_from))
            or (v_recurrence ->> 'freq' = 'custom'
              and coalesce(v_recurrence -> 'byWeekday', '[]'::jsonb)
                @> to_jsonb(extract(isodow from t.occurrence_date)::int))
          )
        end
      );
    -- Pozostałe zadania (dni wciąż w nowym wzorcu) przechodzą do nowej serii;
    -- przesunięcia wystąpień znikają, więc termin wraca na dzień wystąpienia.
    update public.tasks as t
    set block_id = v_new_id, due_date = t.occurrence_date
    where t.block_id = p_block_id and t.occurrence_date >= p_from;

    -- Zmienione wystąpienia oraz odwołania z dni spoza nowego wzorca są kasowane
    -- (nowa seria bez powtarzania to jeden blok, więc kasujemy wszystko).
    delete from public.block_exceptions as e
    where e.block_id = p_block_id
      and e.occurrence_date >= p_from
      and (
        e.kind = 'modified'
        or v_recurrence is null
        or (v_recurrence ? 'until' and e.occurrence_date > (v_recurrence ->> 'until')::date)
        or not (
          v_recurrence ->> 'freq' = 'daily'
          or (v_recurrence ->> 'freq' = 'weekdays' and extract(isodow from e.occurrence_date) <= 5)
          or (v_recurrence ->> 'freq' = 'weekly'
            and extract(isodow from e.occurrence_date) = extract(isodow from p_from))
          or (v_recurrence ->> 'freq' = 'custom'
            and coalesce(v_recurrence -> 'byWeekday', '[]'::jsonb)
              @> to_jsonb(extract(isodow from e.occurrence_date)::int))
        )
      );
    -- Pozostałe odwołania (dni wciąż w nowym wzorcu) przechodzą do nowej serii.
    update public.block_exceptions as e
    set block_id = v_new_id
    where e.block_id = p_block_id and e.occurrence_date >= p_from;
  else
    -- Zadania od p_from przechodzą do nowej serii. Przy zmianie godziny lub czasu trwania przesunięcia
    -- pojedynczych wystąpień znikają, więc termin zadań wraca na dzień wystąpienia.
    update public.tasks as t
    set block_id = v_new_id,
        due_date = case when v_time_changed then t.occurrence_date else t.due_date end
    where t.block_id = p_block_id and t.occurrence_date >= p_from;

    -- Przy zmianie godziny lub czasu trwania kasujemy zmienione wystąpienia; odwołania zostają.
    if v_time_changed then
      delete from public.block_exceptions as e
      where e.block_id = p_block_id and e.occurrence_date >= p_from and e.kind = 'modified';
    end if;
    -- Pozostałe wyjątki od p_from przechodzą do nowej serii.
    update public.block_exceptions as e
    set block_id = v_new_id
    where e.block_id = p_block_id and e.occurrence_date >= p_from;
  end if;

  if p_from <= v_first_date then
    delete from public.blocks as b where b.id = p_block_id;
  else
    update public.blocks as b
    set recurrence = jsonb_set(b.recurrence, '{until}', to_jsonb(to_char(p_from - 1, 'YYYY-MM-DD'))),
        updated_at = now()
    where b.id = p_block_id;
  end if;

  return v_new_id;
end;
$$;

revoke execute on function public.split_block_series(uuid, date, jsonb, boolean) from public, anon;
grant execute on function public.split_block_series(uuid, date, jsonb, boolean) to authenticated;
