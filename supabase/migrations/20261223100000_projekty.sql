-- Projekty: obszary, projekty z kamieniami, zadaniami i dziennikiem, bloki w Kalendarzu przypięte do projektu.
-- Tylko dokłada; kod sprzed migracji działa po niej bez zmian.
-- Powiązania w obrębie project_* idą kluczem złożonym z user_id, więc cudzego projektu ani obszaru nie da się podpiąć.
-- Własność bloku, kategorii i zadania na liście bloku sprawdza RLS (jak w learn_*).

-- Wiersz oznacza też, że przejęcie starej tabeli już było
create table public.project_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- kategoria „Projekty” w Kalendarzu
  category_id uuid references public.categories (id) on delete set null
);
create index project_settings_category_id_idx on public.project_settings (category_id);

create table public.project_areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- „Wszystkie” to nazwa filtra
  name text not null check (char_length(btrim(name)) between 1 and 30 and lower(btrim(name)) <> 'wszystkie'),
  position int not null default 0,
  unique (id, user_id)
);
-- prowadzi też odczyt po user_id
create unique index project_areas_name_idx on public.project_areas (user_id, lower(btrim(name)));

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  area_id uuid not null,
  status text not null check (status in ('plan', 'wip', 'hold', 'done')),
  start_on date,
  due_on date,
  -- pusta przy „Zrobiony” = projekt przejęty ze starej tabeli
  finished_on date,
  -- ostatnie wejście w „W toku”
  resumed_on date,
  repo text not null default '',
  description text not null default '' check (char_length(description) <= 2000),
  plan_hours smallint not null default 3 check (plan_hours between 1 and 40),
  -- od kiedy jaki plan: [{"from":"2026-11-02","h":8}], rosnąco
  plan_history jsonb not null default '[]',
  -- zapamiętany stały blok: {"days":[2,4],"startMin":1140}
  block_plan jsonb,
  color smallint not null default 0,
  -- Wiersz starej tabeli, celowo bez klucza obcego: czyszczenie Kosza kasuje stare wiersze i nie może zabrać projektu
  source_row_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  -- prowadzi też odczyt po user_id, więc osobnego indeksu nie ma
  unique (user_id, source_row_id),
  -- bez on delete: obszaru z projektami (także w Koszu) nie da się usunąć
  foreign key (area_id, user_id) references public.project_areas (id, user_id),
  check (finished_on is null or status = 'done')
);
create index projects_area_id_idx on public.projects (area_id);

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  start_on date,
  end_on date,
  position int not null default 0,
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  check (end_on >= start_on)
);
create index project_milestones_user_id_idx on public.project_milestones (user_id);
create index project_milestones_project_id_idx on public.project_milestones (project_id);

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null,
  milestone_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  priority text not null default 'mid' check (priority in ('hi', 'mid', 'lo')),
  due_on date,
  done_on date,
  note text not null default '' check (char_length(note) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  foreign key (milestone_id, user_id) references public.project_milestones (id, user_id) on delete set null (milestone_id),
  check ((status = 'done') = (done_on is not null))
);
create index project_tasks_user_id_idx on public.project_tasks (user_id);
create index project_tasks_project_id_idx on public.project_tasks (project_id);
create index project_tasks_milestone_id_idx on public.project_tasks (milestone_id);

create table public.project_blocks (
  block_id uuid primary key references public.blocks (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null,
  -- stały blok projektu, inny dodany z projektu albo przypięty w Kalendarzu
  origin text not null check (origin in ('series', 'project', 'calendar')),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_blocks_user_id_idx on public.project_blocks (user_id);
create index project_blocks_project_id_idx on public.project_blocks (project_id);

create table public.project_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null,
  day date not null,
  text text not null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_log_user_id_idx on public.project_log (user_id);
create index project_log_project_id_idx on public.project_log (project_id);

-- Zadanie na liście bloku, które jest zadaniem projektu. Nowa kolumna dziedziczy granty tabeli.
alter table public.tasks add column project_task_id uuid references public.project_tasks (id) on delete set null;
create index tasks_project_task_id_idx on public.tasks (project_task_id);

alter table public.project_settings enable row level security;
alter table public.project_areas enable row level security;
alter table public.projects enable row level security;
alter table public.project_milestones enable row level security;
alter table public.project_tasks enable row level security;
alter table public.project_blocks enable row level security;
alter table public.project_log enable row level security;

create policy "project_settings_select_own" on public.project_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "project_settings_insert_own" on public.project_settings
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      category_id is null
      or exists (
        select 1 from public.categories as c
        where c.id = project_settings.category_id and c.user_id = (select auth.uid())
      )
    )
  );
create policy "project_settings_update_own" on public.project_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      category_id is null
      or exists (
        select 1 from public.categories as c
        where c.id = project_settings.category_id and c.user_id = (select auth.uid())
      )
    )
  );
create policy "project_settings_delete_own" on public.project_settings
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "project_areas_select_own" on public.project_areas
  for select to authenticated using (user_id = (select auth.uid()));
create policy "project_areas_insert_own" on public.project_areas
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "project_areas_update_own" on public.project_areas
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "project_areas_delete_own" on public.project_areas
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "projects_select_own" on public.projects
  for select to authenticated using (user_id = (select auth.uid()));
create policy "projects_insert_own" on public.projects
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "projects_update_own" on public.projects
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "projects_delete_own" on public.projects
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "project_milestones_select_own" on public.project_milestones
  for select to authenticated using (user_id = (select auth.uid()));
create policy "project_milestones_insert_own" on public.project_milestones
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "project_milestones_update_own" on public.project_milestones
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "project_milestones_delete_own" on public.project_milestones
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "project_tasks_select_own" on public.project_tasks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "project_tasks_insert_own" on public.project_tasks
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "project_tasks_update_own" on public.project_tasks
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "project_tasks_delete_own" on public.project_tasks
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "project_blocks_select_own" on public.project_blocks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "project_blocks_insert_own" on public.project_blocks
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.blocks as b
      where b.id = project_blocks.block_id and b.user_id = (select auth.uid())
    )
  );
create policy "project_blocks_update_own" on public.project_blocks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.blocks as b
      where b.id = project_blocks.block_id and b.user_id = (select auth.uid())
    )
  );
create policy "project_blocks_delete_own" on public.project_blocks
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "project_log_select_own" on public.project_log
  for select to authenticated using (user_id = (select auth.uid()));
create policy "project_log_insert_own" on public.project_log
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "project_log_update_own" on public.project_log
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "project_log_delete_own" on public.project_log
  for delete to authenticated using (user_id = (select auth.uid()));

-- Polityki tasks: treść z 20261128110000_tasks_rls_simplify.sql plus własne zadanie projektu
drop policy "tasks_insert_own" on public.tasks;
create policy "tasks_insert_own" on public.tasks
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.blocks as b
      where b.id = tasks.block_id and b.user_id = (select auth.uid())
    )
    and (
      project_task_id is null
      or exists (
        select 1 from public.project_tasks as pt
        where pt.id = tasks.project_task_id and pt.user_id = (select auth.uid())
      )
    )
  );

drop policy "tasks_update_own" on public.tasks;
create policy "tasks_update_own" on public.tasks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.blocks as b
      where b.id = tasks.block_id and b.user_id = (select auth.uid())
    )
    and (
      project_task_id is null
      or exists (
        select 1 from public.project_tasks as pt
        where pt.id = tasks.project_task_id and pt.user_id = (select auth.uid())
      )
    )
  );

grant select, insert, update, delete on public.project_settings to authenticated;
grant select, insert, update, delete on public.project_areas to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.project_milestones to authenticated;
grant select, insert, update, delete on public.project_tasks to authenticated;
grant select, insert, update, delete on public.project_blocks to authenticated;
grant select, insert, update, delete on public.project_log to authenticated;
grant all on public.project_settings, public.project_areas, public.projects, public.project_milestones,
  public.project_tasks, public.project_blocks, public.project_log to service_role;

-- Czas ścienny w strefie z profilu. Strefa, której Postgres nie zna, nie może zablokować odhaczenia: wtedy UTC.
create function public.project_now()
returns timestamp
language sql
stable
security invoker
set search_path = ''
as $$
  select now() at time zone coalesce(
    (select n.name from pg_catalog.pg_timezone_names as n
     where n.name = (select p.timezone from public.profiles as p where p.user_id = auth.uid())),
    'UTC'
  );
$$;

create function public.project_today()
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  select public.project_now()::date;
$$;

-- Wspólne odhaczanie: tasks (lista bloku) i project_tasks trzymają ten sam stan i tytuł. Każda strona zapisuje drugą
-- tylko przy różnicy, więc wyzwalacze nie wołają się w kółko.

-- Nowa wersja zadania przy każdym zapisie; „Cofnij” podaje starą, żeby dało się cofać kolejno
create function public.project_tasks_version()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.updated_at is not distinct from old.updated_at then
    new.updated_at := clock_timestamp();
  end if;
  return new;
end;
$$;
create trigger project_tasks_version
  before update on public.project_tasks
  for each row execute function public.project_tasks_version();

-- Wiersz wstawiany na listę bloku (także odtwarzany przez „Cofnij”) bierze obecny stan zadania projektu;
-- powiązanie z zadaniem, którego już nie ma, jest pomijane
create function public.tasks_from_project()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_task public.project_tasks%rowtype;
begin
  select pt.* into v_task from public.project_tasks as pt
  where pt.id = new.project_task_id and pt.user_id = new.user_id;
  if not found then
    new.project_task_id := null;
    return new;
  end if;
  new.title := v_task.title;
  new.done := v_task.status = 'done';
  -- Projekt zna tylko dzień zrobienia, więc dokładniejsza chwila z wiersza zostaje
  new.done_at := case when new.done
    then coalesce(new.done_at, least(now(), (v_task.done_on + time '12:00') at time zone 'UTC')) end;
  return new;
end;
$$;
create trigger tasks_from_project
  before insert on public.tasks
  for each row when (new.project_task_id is not null)
  execute function public.tasks_from_project();

-- Blok z zadaniem projektu należy do projektu, chyba że ma już inny
create function public.tasks_pin_project()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.project_blocks (block_id, user_id, project_id, origin)
  select new.block_id, pt.user_id, pt.project_id, 'calendar'
  from public.project_tasks as pt where pt.id = new.project_task_id
  on conflict (block_id) do nothing;
  return new;
end;
$$;
create trigger tasks_pin_project
  after insert or update of block_id on public.tasks
  for each row when (new.project_task_id is not null)
  execute function public.tasks_pin_project();

create function public.tasks_to_project()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_task public.project_tasks%rowtype;
  v_today date;
begin
  select pt.* into v_task from public.project_tasks as pt where pt.id = new.project_task_id for update;
  if not found or (v_task.title = new.title and (v_task.status = 'done') = new.done) then
    return new;
  end if;
  -- Raz i dopiero tutaj: strefa czyta cały pg_timezone_names
  v_today := public.project_today();
  update public.project_tasks as pt
  set title = new.title,
      status = case when new.done then 'done' when v_task.status = 'done' then 'todo' else v_task.status end,
      done_on = case when new.done then coalesce(v_task.done_on, v_today) end
  where pt.id = v_task.id;
  if (v_task.status = 'done') <> new.done then
    insert into public.project_log (user_id, project_id, day, text) values (
      v_task.user_id, v_task.project_id, v_today,
      case when new.done then 'zrobione: ' else 'do zrobienia: ' end || new.title
    );
  end if;
  return new;
end;
$$;
create trigger tasks_to_project
  after update of done, title on public.tasks
  for each row when (new.project_task_id is not null)
  execute function public.tasks_to_project();

create function public.project_tasks_to_blocks()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.tasks as t
  set title = new.title,
      done = new.status = 'done',
      done_at = case when new.status = 'done'
        then coalesce(t.done_at, least(now(), (new.done_on + time '12:00') at time zone 'UTC')) end
  where t.project_task_id = new.id and (t.title <> new.title or t.done <> (new.status = 'done'));
  return new;
end;
$$;
create trigger project_tasks_to_blocks
  after update of status, title on public.project_tasks
  for each row execute function public.project_tasks_to_blocks();

revoke execute on function public.project_tasks_version() from public, anon, authenticated;
revoke execute on function public.tasks_from_project() from public, anon, authenticated;
revoke execute on function public.tasks_pin_project() from public, anon, authenticated;
revoke execute on function public.tasks_to_project() from public, anon, authenticated;
revoke execute on function public.project_tasks_to_blocks() from public, anon, authenticated;

-- Wspólne z Nauką: migawka bloku, kończenie przyszłych bloków i ich odtwarzanie.

-- Blok ze wszystkim, co zniknie razem z nim; null = nie ma takiego bloku
create function public.block_snapshot(p_block uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'block', to_jsonb(b),
    'exceptions', (select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) from public.block_exceptions as e where e.block_id = b.id),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.tasks as t where t.block_id = b.id),
    'statuses', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.block_statuses as s where s.block_id = b.id),
    'habit_blocks', (select coalesce(jsonb_agg(to_jsonb(hb)), '[]'::jsonb) from public.habit_blocks as hb where hb.block_id = b.id),
    'course_link', (select to_jsonb(cb) from public.learn_course_blocks as cb where cb.block_id = b.id),
    'project_link', (select to_jsonb(pb) from public.project_blocks as pb where pb.block_id = b.id)
  )
  from public.blocks as b where b.id = p_block;
$$;

-- Usuwa „przyszłe bloki” z listy: wystąpienia, które się nie zaczęły i nie mają decyzji. p_now i godziny bloków to czas
-- ścienny w strefie profilu. p_keep_foreign: wystąpienie z zadaniem spoza projektów zostaje. p_after: wystąpienia do tego
-- dnia włącznie zostają. Zwraca migawki zmienionych bloków sprzed zmiany (dla restore_blocks).
create function public.end_future_blocks(
  p_blocks uuid[],
  p_now timestamp,
  p_keep_foreign boolean default false,
  p_after date default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_block public.blocks%rowtype;
  v_result jsonb := '[]'::jsonb;
  v_before jsonb;
  v_first date;
  v_until date;
  v_cut date;
  v_keep date;
  v_end date;
  v_held date[];
  v_cancel date[];
begin
  -- Bez „teraz” porównania dałyby null i część przyszłych bloków zostałaby po cichu
  if p_now is null then
    raise exception 'now_required' using errcode = '22004';
  end if;
  for v_block in
    select b.* from public.blocks as b
    where b.id = any (p_blocks)
    order by b.id
    for update of b
  loop
    v_before := public.block_snapshot(v_block.id);
    v_first := v_block.start_local::date;

    -- Blok jednorazowy
    if v_block.recurrence is null then
      if not exists (select 1 from public.block_statuses as s where s.block_id = v_block.id and s.status is not null)
        and coalesce(
          (select e.new_start_local from public.block_exceptions as e
           where e.block_id = v_block.id and e.occurrence_date = v_first and e.kind = 'modified'),
          v_block.start_local
        ) > p_now
        and (p_after is null or v_first > p_after)
        and not (p_keep_foreign
          and exists (select 1 from public.tasks as t where t.block_id = v_block.id and t.project_task_id is null)) then
        delete from public.blocks as b where b.id = v_block.id;
        v_result := v_result || jsonb_build_array(v_before);
      end if;
      continue;
    end if;

    v_until := (v_block.recurrence ->> 'until')::date;
    -- Ostatni dzień, którego zwykłe wystąpienie już się zaczęło (albo który zostaje z p_after)
    v_cut := greatest(
      case when p_now::date + v_block.start_local::time <= p_now then p_now::date else p_now::date - 1 end,
      p_after
    );
    -- Wystąpienia, które zostają: z decyzją, przeniesione na chwilę, która już minęła, albo z zadaniem spoza projektów
    select coalesce(array_agg(h.dt), '{}'::date[]) into v_held
    from (
      select s.occurrence_date as dt from public.block_statuses as s
      where s.block_id = v_block.id and s.status is not null
      union
      select e.occurrence_date from public.block_exceptions as e
      where e.block_id = v_block.id and e.kind = 'modified'
        and coalesce(e.new_start_local, e.occurrence_date + v_block.start_local::time) <= p_now
      union
      select t.occurrence_date from public.tasks as t
      where p_keep_foreign and t.block_id = v_block.id and t.project_task_id is null
        and not exists (
          select 1 from public.block_exceptions as e
          where e.block_id = v_block.id and e.occurrence_date = t.occurrence_date and e.kind = 'cancelled'
        )
    ) as h;
    v_keep := greatest(v_cut, (select max(h.dt) from unnest(v_held) as h (dt)));

    if v_keep < v_first then
      delete from public.blocks as b where b.id = v_block.id;
      v_result := v_result || jsonb_build_array(v_before);
      continue;
    end if;
    v_end := least(v_until, v_keep);

    -- Dni do odwołania: zwykłe dni serii między v_cut a końcem oraz minione przeniesione na później, bez trzymanych
    select coalesce(array_agg(d.dt), '{}'::date[]) into v_cancel
    from (
      select g.ts::date as dt
      from generate_series(greatest(v_cut + 1, v_first)::timestamp, v_end::timestamp, interval '1 day') as g (ts)
      where v_block.recurrence ->> 'freq' = 'daily'
        or (v_block.recurrence ->> 'freq' = 'weekdays' and extract(isodow from g.ts) <= 5)
        or (v_block.recurrence ->> 'freq' = 'weekly' and extract(isodow from g.ts) = extract(isodow from v_first))
        or (v_block.recurrence ->> 'freq' = 'custom'
          and coalesce(v_block.recurrence -> 'byWeekday', '[]'::jsonb) @> to_jsonb(extract(isodow from g.ts)::int))
      union
      select e.occurrence_date from public.block_exceptions as e
      where e.block_id = v_block.id and e.kind = 'modified' and e.occurrence_date <= v_cut and e.new_start_local > p_now
        and (p_after is null or e.occurrence_date > p_after)
    ) as d
    where d.dt <> all (v_held)
      and not exists (
        select 1 from public.block_exceptions as e
        where e.block_id = v_block.id and e.occurrence_date = d.dt and e.kind = 'cancelled'
      );

    -- Seria i tak kończy się nie później, a odwoływać nie ma czego
    if v_until <= v_keep and cardinality(v_cancel) = 0 then
      continue;
    end if;

    delete from public.tasks as t
    where t.block_id = v_block.id and (t.occurrence_date > v_keep or t.occurrence_date = any (v_cancel));
    delete from public.block_exceptions as e where e.block_id = v_block.id and e.occurrence_date > v_keep;
    insert into public.block_exceptions (block_id, user_id, occurrence_date, kind)
    select v_block.id, v_block.user_id, c.dt, 'cancelled' from unnest(v_cancel) as c (dt)
    on conflict (block_id, occurrence_date) do update
    set kind = 'cancelled', new_start_local = null, new_duration_min = null, new_title = null;
    update public.blocks as b
    set recurrence = jsonb_set(b.recurrence, '{until}', to_jsonb(to_char(v_end, 'YYYY-MM-DD'))), updated_at = now()
    where b.id = v_block.id;
    v_result := v_result || jsonb_build_array(v_before);
  end loop;
  return v_result;
end;
$$;

-- Odtwarza bloki z migawek block_snapshot (także tych sprzed powiązań z projektem)
create function public.restore_blocks(p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item jsonb;
  v_block uuid;
  v_day date;
  v_moved_to date;
  v_pinned boolean;
begin
  for v_item in select i.value from jsonb_array_elements(p_items) as i (value)
  loop
    v_block := (v_item #>> '{block,id}')::uuid;
    v_moved_to := (select b.start_local::date from public.blocks as b where b.id = v_block);
    insert into public.blocks (
      id, user_id, title, category_id, note, start_local, duration_min, timezone, recurrence, remind, created_at, updated_at
    )
    select o.id, o.user_id, o.title,
      -- kategoria usunięta w międzyczasie nie może zablokować cofnięcia
      (select c.id from public.categories as c where c.id = o.category_id),
      o.note, o.start_local, o.duration_min, o.timezone, o.recurrence, o.remind, o.created_at, o.updated_at
    from jsonb_populate_record(null::public.blocks, v_item -> 'block') as o
    on conflict (id) do update
    set title = excluded.title, category_id = excluded.category_id, note = excluded.note,
        start_local = excluded.start_local, duration_min = excluded.duration_min, timezone = excluded.timezone,
        recurrence = excluded.recurrence, remind = excluded.remind,
        created_at = excluded.created_at, updated_at = excluded.updated_at;

    -- Powiązania, o ile kurs i projekt jeszcze istnieją
    insert into public.learn_course_blocks (block_id, course_id)
    select v_block, c.id from public.learn_courses as c where c.id = (v_item #>> '{course_link,course_id}')::uuid
    on conflict (block_id) do nothing;
    insert into public.project_blocks (block_id, project_id, origin)
    select v_block, p.id, v_item #>> '{project_link,origin}'
    from public.projects as p where p.id = (v_item #>> '{project_link,project_id}')::uuid
    on conflict (block_id) do nothing;
    v_pinned := exists (select 1 from public.project_blocks as pb where pb.block_id = v_block);

    delete from public.block_exceptions as e where e.block_id = v_block;
    insert into public.block_exceptions
    select e.* from jsonb_populate_recordset(null::public.block_exceptions, v_item -> 'exceptions') as e;

    -- Blok jednorazowy przesunięty na inny dzień: zadania i decyzja z tego dnia wracają na dzień z migawki. Wierszy
    -- z innych dni (blok powstał z serii) nie ruszamy.
    v_day := (v_item #>> '{block,start_local}')::timestamp::date;
    if v_item #>> '{block,recurrence}' is null and v_moved_to <> v_day then
      update public.tasks as t set occurrence_date = v_day, due_date = v_day
      where t.block_id = v_block and t.occurrence_date = v_moved_to;
      update public.block_statuses as s set occurrence_date = v_day
      where s.block_id = v_block and s.occurrence_date = v_moved_to
        and not exists (select 1 from public.block_statuses as x where x.block_id = v_block and x.occurrence_date = v_day)
        and not exists (
          select 1 from jsonb_array_elements(v_item -> 'statuses') as i (value)
          where (i.value ->> 'occurrence_date')::date = v_moved_to
        );
    end if;
    insert into public.tasks as x
    select t.* from jsonb_populate_recordset(null::public.tasks, v_item -> 'tasks') as t
    on conflict (id) do update
    set occurrence_date = excluded.occurrence_date, due_date = excluded.due_date
    where x.block_id = excluded.block_id;
    -- Zadanie projektu samo przypina blok; ten był wcześniej odpięty
    if not v_pinned then
      delete from public.project_blocks as pb where pb.block_id = v_block;
    end if;

    insert into public.block_statuses
    select s.* from jsonb_populate_recordset(null::public.block_statuses, v_item -> 'statuses') as s
    on conflict (block_id, occurrence_date) do nothing;
    -- Bez nawyków usuniętych w międzyczasie i bez nakładania się na powiązania dodane po zmianie
    insert into public.habit_blocks
    select hb.* from jsonb_populate_recordset(null::public.habit_blocks, v_item -> 'habit_blocks') as hb
    where exists (select 1 from public.habits as h where h.id = hb.habit_id)
      and not exists (
        select 1 from public.habit_blocks as x
        where x.habit_id = hb.habit_id
          and x.valid_from <= coalesce(hb.valid_to, 'infinity'::date)
          and coalesce(x.valid_to, 'infinity'::date) >= hb.valid_from
      )
    on conflict (habit_id, valid_from) do nothing;
  end loop;
end;
$$;

-- Kategoria „Projekty” w Kalendarzu: zapamiętana, istniejąca o tej nazwie albo nowa; ukryta zostaje odkryta
create function public.project_category()
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_category uuid;
begin
  -- Blokada ustawień: dwa równoległe zapisy nie założą dwóch kategorii
  select s.category_id into v_category from public.project_settings as s where s.user_id = auth.uid() for update;
  if not found then
    raise exception 'projects_not_ready' using errcode = 'P0002';
  end if;

  if v_category is null then
    select c.id into v_category from public.categories as c
    where c.user_id = auth.uid() and lower(btrim(c.name)) = 'projekty'
    order by c.hidden, c.position
    limit 1;
    if not found then
      insert into public.categories (user_id, name, color, position)
      values (
        auth.uid(), 'Projekty', '#7c3aed',
        (select coalesce(max(c.position), -1) + 1 from public.categories as c where c.user_id = auth.uid())
      )
      returning id into v_category;
    end if;
    update public.project_settings as s set category_id = v_category where s.user_id = auth.uid();
  end if;
  update public.categories as c set hidden = false where c.id = v_category and c.hidden;
  return v_category;
end;
$$;

-- Pierwsze wejście: ustawienia, obszary i projekty ze starej tabeli (klucze p_projects = kolumny, zamiast area_id nazwa
-- area). true = moduł właśnie powstał; kolejne wywołania nic nie robią.
create function public.ensure_projects(p_areas text[], p_projects jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Dwa równoległe wejścia nie założą modułu dwa razy
  perform pg_advisory_xact_lock(hashtextextended('rhytm.projects.' || auth.uid()::text, 0));
  if exists (select 1 from public.project_settings as s where s.user_id = auth.uid()) then
    return false;
  end if;

  insert into public.project_settings (user_id) values (auth.uid());

  insert into public.project_areas (name, position)
  select btrim(a.name), a.nr - 1
  from unnest(array['Studia', 'Własne', 'Klient', 'Praca'] || coalesce(p_areas, '{}')) with ordinality as a (name, nr)
  order by a.nr
  on conflict (user_id, lower(btrim(name))) do nothing;

  insert into public.projects (
    title, area_id, status, start_on, due_on, finished_on, resumed_on, repo, description, plan_hours, plan_history,
    block_plan, color, source_row_id, created_at, deleted_at
  )
  select n.title,
    coalesce(
      (select a.id from public.project_areas as a
       where a.user_id = auth.uid() and lower(btrim(a.name)) = lower(btrim(i.value ->> 'area'))),
      (select a.id from public.project_areas as a where a.user_id = auth.uid() and a.name = 'Własne')
    ),
    n.status, n.start_on, n.due_on, n.finished_on, n.resumed_on, coalesce(n.repo, ''), coalesce(n.description, ''),
    coalesce(n.plan_hours, 3), coalesce(n.plan_history, '[]'::jsonb), n.block_plan, coalesce(n.color, 0), n.source_row_id,
    coalesce(n.created_at, now()), n.deleted_at
  from jsonb_array_elements(p_projects) as i (value)
  cross join lateral jsonb_populate_record(null::public.projects, i.value) as n
  on conflict (user_id, source_row_id) do nothing;

  return true;
end;
$$;

-- Nowy projekt (p_id null) albo zmiana istniejącego razem z kamieniami, zadaniami, blokami i dziennikiem: całość albo nic.
-- p_expected: updated_at projektu, na którym liczono zmianę; sprawdzany tylko z kluczem project albo milestones, bo same
-- zadania, bloki i dziennik nie zmieniają wersji projektu.
-- p_change (każdy klucz opcjonalny, w tej kolejności):
--   project: zmieniane kolumny; milestones: pełna lista, brakujące znikają;
--   tasks: [{id, zmieniane kolumny}], id null = nowe, id nieznane = nowe z tym id (żeby „add” mógł je wskazać);
--   delete_tasks: [id]; close_open: true = otwarte zadania są zrobione dziś;
--   blocks: {"op":"end","now","origins","keep_foreign","after"}
--         | {"op":"series","start_local","duration_min","days","until","timezone","skip","from"}
--         | {"op":"until","block","until"} | {"op":"add","task_id","start_local","duration_min","timezone"}
--         | {"op":"move","block","start_local","duration_min"} | {"op":"delete","block"} | {"op":"detach","task_row"};
--   log: [tekst].
-- „series” z „from” przejmuje ze starej serii zadania, odwołania, kurs, nawyki, notatkę, kategorię i przypomnienie.
-- Zwraca dane dla undo_project.
create function public.save_project(p_id uuid, p_expected timestamptz, p_change jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_changed boolean := p_change ?| array['project', 'milestones'];
  v_old public.projects%rowtype;
  v_title text;
  v_saved_at timestamptz;
  v_titles_before jsonb := '{}'::jsonb;
  v_milestones jsonb;
  v_item jsonb;
  v_task public.project_tasks%rowtype;
  v_new_id uuid;
  v_tasks_before jsonb;
  v_tasks_created uuid[] := '{}';
  v_tasks_after jsonb;
  v_before jsonb := '[]'::jsonb;
  v_blocks_created uuid[] := '{}';
  v_block public.blocks%rowtype;
  v_category uuid;
  v_start timestamp;
  v_until date;
  v_source jsonb;
  v_days date[];
  v_log_ids jsonb;
  -- Raz na zapis: strefa czyta cały pg_timezone_names
  v_now timestamp := public.project_now();
  v_today date := v_now::date;
  v_habits jsonb := '[]'::jsonb;
begin
  if p_id is null then
    insert into public.projects (
      title, area_id, status, start_on, due_on, finished_on, resumed_on, repo, description, plan_hours, plan_history,
      block_plan, color
    )
    select n.title, n.area_id, coalesce(n.status, 'plan'), n.start_on, n.due_on, n.finished_on, n.resumed_on,
      coalesce(n.repo, ''), coalesce(n.description, ''), coalesce(n.plan_hours, 3), coalesce(n.plan_history, '[]'::jsonb),
      n.block_plan, coalesce(n.color, 0)
    from jsonb_populate_record(null::public.projects, p_change -> 'project') as n
    returning id, title, updated_at into v_id, v_title, v_saved_at;
  else
    select p.* into v_old from public.projects as p where p.id = p_id for update;
    if not found then
      raise exception 'project_not_found' using errcode = 'P0002';
    end if;
    v_title := v_old.title;
    v_saved_at := v_old.updated_at;
    if v_changed then
      -- Nie 40001: starszy PostgREST sam ponawia transakcję z tym kodem
      if v_old.updated_at is distinct from p_expected then
        raise exception 'project_changed' using errcode = 'P0001';
      end if;
      update public.projects as p
      set title = n.title, area_id = n.area_id, status = n.status, start_on = n.start_on, due_on = n.due_on,
          finished_on = n.finished_on, resumed_on = n.resumed_on, repo = n.repo, description = n.description,
          plan_hours = n.plan_hours, plan_history = n.plan_history, block_plan = n.block_plan, color = n.color,
          deleted_at = n.deleted_at, updated_at = clock_timestamp()
      from jsonb_populate_record(v_old, coalesce(p_change -> 'project', '{}'::jsonb)) as n
      where p.id = p_id
      returning p.title, p.updated_at into v_title, v_saved_at;
    end if;

    -- Tytuł bloku mieści 120 znaków, projekt ze starej tabeli może mieć dłuższy
    if v_title <> v_old.title then
      select coalesce(jsonb_object_agg(b.id::text, b.title), '{}'::jsonb) into v_titles_before
      from public.blocks as b
      join public.project_blocks as pb on pb.block_id = b.id
      where pb.project_id = p_id and b.title = left(v_old.title, 120);
      update public.blocks as b set title = left(v_title, 120)
      where v_titles_before ? b.id::text;
    end if;
  end if;

  -- Stan zadań sprzed zmiany, razem z tymi, które stracą usuwany kamień
  with touched as (
    select t.* from public.project_tasks as t
    where t.project_id = v_id
      and (
        exists (select 1 from jsonb_array_elements(p_change -> 'tasks') as i (value) where (i.value ->> 'id')::uuid = t.id)
        or exists (select 1 from jsonb_array_elements_text(p_change -> 'delete_tasks') as d (id) where d.id::uuid = t.id)
        or (coalesce((p_change ->> 'close_open')::boolean, false) and t.status <> 'done' and t.deleted_at is null)
        or (p_change ? 'milestones' and t.milestone_id is not null and not exists (
          select 1 from jsonb_array_elements(p_change -> 'milestones') as i (value)
          where (i.value ->> 'id')::uuid = t.milestone_id
        ))
      )
    order by t.id
    for update
  )
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_tasks_before from touched as t;

  if p_change ? 'milestones' then
    select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) into v_milestones
    from public.project_milestones as m where m.project_id = v_id;
    delete from public.project_milestones as m
    where m.project_id = v_id
      and not exists (
        select 1 from jsonb_array_elements(p_change -> 'milestones') as i (value) where (i.value ->> 'id')::uuid = m.id
      );
    insert into public.project_milestones as m (id, project_id, name, start_on, end_on, position)
    select coalesce(n.id, gen_random_uuid()), v_id, n.name, n.start_on, n.end_on, coalesce(n.position, 0)
    from jsonb_populate_recordset(null::public.project_milestones, p_change -> 'milestones') as n
    on conflict (id) do update
    set name = excluded.name, start_on = excluded.start_on, end_on = excluded.end_on, position = excluded.position
    where m.project_id = v_id;
  end if;

  for v_item in select i.value from jsonb_array_elements(p_change -> 'tasks') as i (value)
  loop
    select t.* into v_task from public.project_tasks as t
    where t.id = (v_item ->> 'id')::uuid and t.project_id = v_id;
    if found then
      update public.project_tasks as t
      set title = n.title, milestone_id = n.milestone_id, status = n.status, priority = n.priority, due_on = n.due_on,
          done_on = case when n.status = 'done' then coalesce(n.done_on, v_today) end,
          note = n.note, deleted_at = n.deleted_at
      from jsonb_populate_record(v_task, v_item) as n
      where t.id = v_task.id;
    else
      insert into public.project_tasks (id, project_id, milestone_id, title, status, priority, due_on, done_on, note)
      select coalesce(n.id, gen_random_uuid()), v_id, n.milestone_id, n.title, coalesce(n.status, 'todo'),
        coalesce(n.priority, 'mid'), n.due_on,
        case when n.status = 'done' then coalesce(n.done_on, v_today) end, coalesce(n.note, '')
      from jsonb_populate_record(null::public.project_tasks, v_item) as n
      returning id into v_new_id;
      v_tasks_created := v_tasks_created || v_new_id;
    end if;
  end loop;

  update public.project_tasks as t set deleted_at = now()
  where t.project_id = v_id and t.deleted_at is null
    and t.id in (select d.id::uuid from jsonb_array_elements_text(p_change -> 'delete_tasks') as d (id));

  if (p_change ->> 'close_open')::boolean then
    update public.project_tasks as t set status = 'done', done_on = v_today
    where t.project_id = v_id and t.status <> 'done' and t.deleted_at is null;
  end if;

  for v_item in
    select i.value from jsonb_array_elements(p_change -> 'blocks') with ordinality as i (value, nr) order by i.nr
  loop
    if v_item ->> 'op' = 'end' then
      v_before := v_before || public.end_future_blocks(
        array(
          select pb.block_id from public.project_blocks as pb
          where pb.project_id = v_id and (v_item -> 'origins') ? pb.origin
        ),
        (v_item ->> 'now')::timestamp, coalesce((v_item ->> 'keep_foreign')::boolean, false), (v_item ->> 'after')::date
      );

    elsif v_item ->> 'op' = 'series' then
      v_start := (v_item ->> 'start_local')::timestamp;
      v_until := (v_item ->> 'until')::date;
      -- Termin przed pierwszym wystąpieniem: nie ma czego zakładać
      continue when v_until < v_start::date;
      -- Stara seria zakończona w tym zapisie; bez niej v_source to null i przenosić nie ma czego
      v_source := (
        select i.value from jsonb_array_elements(v_before) as i (value)
        where i.value #>> '{block,id}' = v_item ->> 'from' limit 1
      );
      -- Notatka, kategoria i przypomnienie ze starej serii, jak w split_block_series
      v_category := (select c.id from public.categories as c where c.id = (v_source #>> '{block,category_id}')::uuid);
      if v_category is null then
        -- Osobnym poleceniem: RLS nie widzi kategorii założonej w trakcie tego samego insertu
        v_category := public.project_category();
      end if;
      insert into public.blocks (user_id, title, category_id, note, start_local, duration_min, timezone, recurrence, remind)
      values (
        auth.uid(), left(v_title, 120), v_category, v_source #>> '{block,note}', v_start, (v_item ->> 'duration_min')::int,
        v_item ->> 'timezone',
        jsonb_build_object('freq', 'custom', 'byWeekday', v_item -> 'days')
          || case when v_until is null then '{}'::jsonb else jsonb_build_object('until', v_item ->> 'until') end,
        coalesce((v_source #>> '{block,remind}')::boolean, true)
      )
      returning id into v_new_id;
      insert into public.project_blocks (block_id, project_id, origin) values (v_new_id, v_id, 'series');
      v_blocks_created := v_blocks_created || v_new_id;

      -- Dni z list niżej, które są wystąpieniami nowej serii
      select coalesce(array_agg(d.dt), '{}'::date[]) into v_days
      from (
        select s.dt::date as dt from jsonb_array_elements_text(v_item -> 'skip') as s (dt)
        union
        select (t.value ->> 'occurrence_date')::date from jsonb_array_elements(v_source -> 'tasks') as t (value)
        union
        select (e.value ->> 'occurrence_date')::date from jsonb_array_elements(v_source -> 'exceptions') as e (value)
      ) as d
      where d.dt >= v_start::date and (v_until is null or d.dt <= v_until)
        and (v_item -> 'days') @> to_jsonb(extract(isodow from d.dt)::int);
      insert into public.block_exceptions (block_id, user_id, occurrence_date, kind)
      select v_new_id, auth.uid(), d.dt, 'cancelled' from unnest(v_days) as d (dt)
      where (v_item -> 'skip') ? to_char(d.dt, 'YYYY-MM-DD')
        or exists (
          select 1 from jsonb_array_elements(v_source -> 'exceptions') as e (value)
          where e.value ->> 'kind' = 'cancelled' and (e.value ->> 'occurrence_date')::date = d.dt
        );
      -- Zadania dni, które zostały w starej serii, mają tam dalej swój wiersz
      insert into public.tasks (
        id, user_id, title, done, done_at, due_date, block_id, occurrence_date, position, created_at, project_task_id
      )
      select t.id, t.user_id, t.title, t.done, t.done_at, t.occurrence_date, v_new_id, t.occurrence_date, t.position,
        t.created_at, t.project_task_id
      from jsonb_populate_recordset(null::public.tasks, v_source -> 'tasks') as t
      where t.occurrence_date = any (v_days)
        and not exists (
          select 1 from public.block_exceptions as e where e.block_id = v_new_id and e.occurrence_date = t.occurrence_date
        )
      on conflict (id) do nothing;
      insert into public.learn_course_blocks (block_id, course_id)
      select v_new_id, c.id from public.learn_courses as c where c.id = (v_source #>> '{course_link,course_id}')::uuid;

      -- Nawyki: do dnia przed nową serią przy starej (o ile została), potem przy nowej. Ucięte końce oddaje undo_project.
      with cut as (
        update public.habit_blocks as hb set valid_to = v_start::date - 1
        from jsonb_populate_recordset(null::public.habit_blocks, v_source -> 'habit_blocks') as o
        where hb.habit_id = o.habit_id and hb.valid_from = o.valid_from and hb.block_id = o.block_id
          and hb.valid_from < v_start::date and (hb.valid_to is null or hb.valid_to >= v_start::date)
        returning hb.habit_id, hb.block_id, hb.valid_from, o.valid_to, hb.valid_to as cut_to
      )
      select v_habits || coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into v_habits from cut as c;
      delete from public.habit_blocks as hb
      where hb.block_id = (v_source #>> '{block,id}')::uuid and hb.valid_from >= v_start::date;
      insert into public.habit_blocks (habit_id, user_id, block_id, valid_from, valid_to)
      select o.habit_id, o.user_id, v_new_id, greatest(o.valid_from, v_start::date), o.valid_to
      from jsonb_populate_recordset(null::public.habit_blocks, v_source -> 'habit_blocks') as o
      where o.valid_to is null or o.valid_to >= v_start::date;

    elsif v_item ->> 'op' = 'add' then
      v_start := (v_item ->> 'start_local')::timestamp;
      v_category := public.project_category();
      insert into public.blocks (user_id, title, category_id, start_local, duration_min, timezone, remind)
      values (
        auth.uid(), left(v_title, 120), v_category, v_start, (v_item ->> 'duration_min')::int,
        v_item ->> 'timezone', true
      )
      returning id into v_new_id;
      insert into public.project_blocks (block_id, project_id, origin) values (v_new_id, v_id, 'project');
      v_blocks_created := v_blocks_created || v_new_id;
      if v_item ->> 'task_id' is not null then
        insert into public.tasks (user_id, title, block_id, occurrence_date, due_date, project_task_id)
        select t.user_id, t.title, v_new_id, v_start::date, v_start::date, t.id
        from public.project_tasks as t where t.id = (v_item ->> 'task_id')::uuid and t.project_id = v_id;
        if not found then
          raise exception 'task_not_found' using errcode = 'P0002';
        end if;
      end if;

    elsif v_item ->> 'op' = 'detach' then
      select b.* into v_block from public.blocks as b
      join public.tasks as t on t.block_id = b.id
      join public.project_tasks as pt on pt.id = t.project_task_id
      where t.id = (v_item ->> 'task_row')::uuid and pt.project_id = v_id
      for update of b;
      -- Zdjęte już w innym oknie
      continue when not found;
      v_before := v_before || jsonb_build_array(public.block_snapshot(v_block.id));
      delete from public.tasks as t where t.id = (v_item ->> 'task_row')::uuid;

    elsif v_item ->> 'op' in ('until', 'move', 'delete') then
      -- Tylko blok tego projektu
      select b.* into v_block from public.blocks as b
      join public.project_blocks as pb on pb.block_id = b.id
      where b.id = (v_item ->> 'block')::uuid and pb.project_id = v_id
      for update of b;
      if not found then
        -- Usunięty już w Kalendarzu
        continue when v_item ->> 'op' = 'delete';
        raise exception 'block_not_found' using errcode = 'P0002';
      end if;

      if v_item ->> 'op' = 'delete' then
        v_before := v_before || jsonb_build_array(public.block_snapshot(v_block.id));
        delete from public.blocks as b where b.id = v_block.id;

      elsif v_item ->> 'op' = 'until' then
        if v_block.recurrence is null then
          raise exception 'block_not_recurring' using errcode = '22023';
        end if;
        v_until := (v_item ->> 'until')::date;
        if v_until < coalesce((v_block.recurrence ->> 'until')::date, 'infinity'::date) then
          v_before := v_before || public.end_future_blocks(array[v_block.id], v_now, false, v_until);
        else
          v_before := v_before || jsonb_build_array(public.block_snapshot(v_block.id));
          update public.blocks as b
          set recurrence = case when v_until is null then b.recurrence - 'until'::text
                else jsonb_set(b.recurrence, '{until}', v_item -> 'until') end,
              updated_at = now()
          where b.id = v_block.id;
        end if;

      else
        if v_block.recurrence is not null then
          raise exception 'block_recurring' using errcode = '22023';
        end if;
        v_before := v_before || jsonb_build_array(public.block_snapshot(v_block.id));
        v_start := (v_item ->> 'start_local')::timestamp;
        update public.blocks as b
        set start_local = v_start, duration_min = (v_item ->> 'duration_min')::int, updated_at = now()
        where b.id = v_block.id;
        -- Zmienione wystąpienie przykryłoby nowy termin
        delete from public.block_exceptions as e where e.block_id = v_block.id;
        -- Tylko dzień bloku: blok powstały z serii ma też decyzje z dawnych dni
        update public.tasks as t set occurrence_date = v_start::date, due_date = v_start::date
        where t.block_id = v_block.id and t.occurrence_date = v_block.start_local::date;
        update public.block_statuses as s set occurrence_date = v_start::date
        where s.block_id = v_block.id and s.occurrence_date = v_block.start_local::date
          and not exists (
            select 1 from public.block_statuses as x where x.block_id = v_block.id and x.occurrence_date = v_start::date
          );
      end if;

    else
      raise exception 'unknown_block_op' using errcode = '22023';
    end if;
  end loop;

  -- Przywracamy stan sprzed całego zapisu: pierwsza migawka każdego bloku, bez bloków założonych w tym zapisie
  select coalesce(jsonb_agg(d.value), '[]'::jsonb) into v_before
  from (
    select distinct on (i.value #>> '{block,id}') i.value
    from jsonb_array_elements(v_before) with ordinality as i (value, nr)
    where (i.value #>> '{block,id}')::uuid <> all (v_blocks_created)
    order by i.value #>> '{block,id}', i.nr
  ) as d;

  with added as (
    insert into public.project_log (project_id, day, text)
    select v_id, v_today, l.txt
    from jsonb_array_elements_text(p_change -> 'log') with ordinality as l (txt, nr) order by l.nr
    returning id
  )
  select coalesce(jsonb_agg(a.id), '[]'::jsonb) into v_log_ids from added as a;

  select coalesce(jsonb_object_agg(t.id::text, t.updated_at), '{}'::jsonb) into v_tasks_after
  from public.project_tasks as t
  where t.id = any (v_tasks_created)
    or t.id in (select (b.value ->> 'id')::uuid from jsonb_array_elements(v_tasks_before) as b (value));

  return jsonb_build_object(
    'id', v_id, 'created', p_id is null, 'saved_at', v_saved_at,
    'before', case when p_id is not null and v_changed then to_jsonb(v_old) end,
    'milestones', v_milestones, 'tasks_before', v_tasks_before, 'tasks_after', v_tasks_after,
    'tasks_created', to_jsonb(v_tasks_created), 'log_ids', v_log_ids,
    'blocks_before', v_before, 'blocks_created', to_jsonb(v_blocks_created), 'habits_before', v_habits,
    'titles_before', v_titles_before
  );
end;
$$;

-- „Cofnij” zapisu projektu: p_undo to wynik save_project. Działa tylko na stanie z tego zapisu; przywraca też updated_at
-- projektu i zadań, więc kolejne zapisy da się cofać po kolei od najnowszego.
create function public.undo_project(p_undo jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_undo ->> 'id')::uuid;
  v_created boolean := (p_undo ->> 'created')::boolean;
  v_changed boolean := jsonb_typeof(p_undo -> 'before') = 'object';
  v_updated_at timestamptz;
  v_title text;
begin
  select p.updated_at, p.title into v_updated_at, v_title from public.projects as p where p.id = v_id for update;
  if not found then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.project_tasks as t
  where t.project_id = v_id and (p_undo -> 'tasks_after') ? t.id::text
  order by t.id
  for update;
  -- Wersja projektu także przy zapisie samych zadań albo bloków: stary blok nie może wrócić do zakończonego projektu
  if v_updated_at is distinct from (p_undo ->> 'saved_at')::timestamptz
    or exists (
      select 1 from jsonb_each_text(p_undo -> 'tasks_after') as a (id, saved_at)
      left join public.project_tasks as t on t.id = a.id::uuid
      where t.updated_at is distinct from a.saved_at::timestamptz
    )
    -- Zadania dopisane do nowego projektu po jego dodaniu nie zmieniają wersji, a zniknęłyby razem z nim
    or (v_created and exists (
      select 1 from public.project_tasks as t
      where t.project_id = v_id and not (p_undo -> 'tasks_created') ? t.id::text
    )) then
    raise exception 'project_changed' using errcode = 'P0001';
  end if;

  delete from public.blocks as b
  where b.id in (select c.id::uuid from jsonb_array_elements_text(p_undo -> 'blocks_created') as c (id));

  if v_created then
    delete from public.projects as p where p.id = v_id;
    return;
  end if;

  if v_changed then
    update public.projects as p
    set title = o.title,
        -- obszar usunięty w międzyczasie nie może zablokować cofnięcia
        area_id = coalesce((select a.id from public.project_areas as a where a.id = o.area_id), p.area_id),
        status = o.status, start_on = o.start_on, due_on = o.due_on, finished_on = o.finished_on, resumed_on = o.resumed_on,
        repo = o.repo, description = o.description, plan_hours = o.plan_hours, plan_history = o.plan_history,
        block_plan = o.block_plan, color = o.color, updated_at = o.updated_at, deleted_at = o.deleted_at
    from jsonb_populate_record(null::public.projects, p_undo -> 'before') as o
    where p.id = v_id;
  end if;

  if jsonb_typeof(p_undo -> 'milestones') = 'array' then
    delete from public.project_milestones as m
    where m.project_id = v_id
      and not exists (
        select 1 from jsonb_array_elements(p_undo -> 'milestones') as i (value) where (i.value ->> 'id')::uuid = m.id
      );
    insert into public.project_milestones
    select o.* from jsonb_populate_recordset(null::public.project_milestones, p_undo -> 'milestones') as o
    on conflict (id) do update
    set name = excluded.name, start_on = excluded.start_on, end_on = excluded.end_on, position = excluded.position;
  end if;

  -- Zadania przed blokami: wiersze na listach odtwarzanych bloków biorą stan zadania projektu
  delete from public.project_tasks as t
  where t.id in (select c.id::uuid from jsonb_array_elements_text(p_undo -> 'tasks_created') as c (id));
  update public.project_tasks as t
  set title = o.title,
      milestone_id = (select m.id from public.project_milestones as m where m.id = o.milestone_id),
      status = o.status, priority = o.priority, due_on = o.due_on, done_on = o.done_on, note = o.note,
      updated_at = o.updated_at, deleted_at = o.deleted_at
  from jsonb_populate_recordset(null::public.project_tasks, p_undo -> 'tasks_before') as o
  where t.id = o.id;
  delete from public.project_log as l
  where l.id in (select c.id::uuid from jsonb_array_elements_text(p_undo -> 'log_ids') as c (id));

  perform public.restore_blocks(p_undo -> 'blocks_before');

  -- Nawyk ucięty przez nową serię odzyskuje koniec, chyba że w międzyczasie zmieniono go albo przypięto do innego bloku
  update public.habit_blocks as hb set valid_to = o.valid_to
  from jsonb_to_recordset(p_undo -> 'habits_before')
    as o (habit_id uuid, block_id uuid, valid_from date, valid_to date, cut_to date)
  where hb.habit_id = o.habit_id and hb.block_id = o.block_id and hb.valid_from = o.valid_from and hb.valid_to = o.cut_to
    and not exists (
      select 1 from public.habit_blocks as x
      where x.habit_id = o.habit_id and x.valid_from > o.valid_from
        and x.valid_from <= coalesce(o.valid_to, 'infinity'::date)
    );

  -- Bez bloków, którym nazwę zmieniono potem w Kalendarzu
  update public.blocks as b set title = o.title
  from jsonb_each_text(p_undo -> 'titles_before') as o (id, title)
  where b.id = o.id::uuid and b.title = left(v_title, 120);
end;
$$;

-- Przypina blok do projektu z podanym pochodzeniem; p_project null = odpina
create function public.set_block_project(p_block uuid, p_project uuid, p_origin text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_project is null then
    delete from public.project_blocks as pb where pb.block_id = p_block;
    return;
  end if;
  insert into public.project_blocks (block_id, project_id, origin) values (p_block, p_project, p_origin)
  on conflict (block_id) do update set project_id = excluded.project_id, origin = excluded.origin;
end;
$$;

-- Usuwa obszar i przenosi jego projekty do p_to. Bez p_to obszar nie może mieć żywych projektów, a te z Kosza przechodzą do
-- „Własne” (gdy go nie ma: do pierwszego). Zwraca dane dla undo_delete_project_area.
create function public.delete_project_area(p_id uuid, p_to uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_area public.project_areas%rowtype;
  v_to uuid := p_to;
  v_projects jsonb;
begin
  select a.* into v_area from public.project_areas as a where a.id = p_id for update;
  if not found then
    raise exception 'area_not_found' using errcode = 'P0002';
  end if;
  if v_to is null then
    if exists (select 1 from public.projects as p where p.area_id = p_id and p.deleted_at is null) then
      raise exception 'area_not_empty' using errcode = 'P0001';
    end if;
    select a.id into v_to from public.project_areas as a
    where a.user_id = v_area.user_id and a.id <> p_id
    order by lower(btrim(a.name)) = 'własne' desc, a.position, a.id
    limit 1;
    if not found then
      raise exception 'last_area' using errcode = 'P0001';
    end if;
  end if;

  -- Nowa wersja projektu: okno edycji otwarte ze starym obszarem nie może go zapisać
  with moved as (
    update public.projects as p set area_id = v_to, updated_at = clock_timestamp()
    from (select x.id, x.updated_at from public.projects as x where x.area_id = p_id for update) as o
    where p.id = o.id
    returning p.id, o.updated_at as old_at, p.updated_at as new_at
  )
  select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) into v_projects from moved as m;
  delete from public.project_areas as a where a.id = p_id;
  return jsonb_build_object('area', to_jsonb(v_area), 'to', v_to, 'projects', v_projects);
end;
$$;

-- „Cofnij” usunięcia obszaru; projekt przeniesiony potem gdzie indziej zostaje tam
create function public.undo_delete_project_area(p_undo jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.project_areas
  select a.* from jsonb_populate_record(null::public.project_areas, p_undo -> 'area') as a;
  update public.projects as p
  set area_id = (p_undo #>> '{area,id}')::uuid,
      updated_at = case when p.updated_at = o.new_at then o.old_at else clock_timestamp() end
  from jsonb_to_recordset(p_undo -> 'projects') as o (id uuid, old_at timestamptz, new_at timestamptz)
  where p.id = o.id and p.area_id = (p_undo ->> 'to')::uuid;
end;
$$;

revoke execute on function public.project_now() from public, anon;
revoke execute on function public.project_today() from public, anon;
revoke execute on function public.project_category() from public, anon;
revoke execute on function public.block_snapshot(uuid) from public, anon;
revoke execute on function public.end_future_blocks(uuid[], timestamp, boolean, date) from public, anon;
revoke execute on function public.restore_blocks(jsonb) from public, anon;
revoke execute on function public.ensure_projects(text[], jsonb) from public, anon;
revoke execute on function public.save_project(uuid, timestamptz, jsonb) from public, anon;
revoke execute on function public.undo_project(jsonb) from public, anon;
revoke execute on function public.set_block_project(uuid, uuid, text) from public, anon;
revoke execute on function public.delete_project_area(uuid, uuid) from public, anon;
revoke execute on function public.undo_delete_project_area(jsonb) from public, anon;
grant execute on function public.project_now() to authenticated;
grant execute on function public.project_today() to authenticated;
grant execute on function public.project_category() to authenticated;
grant execute on function public.block_snapshot(uuid) to authenticated;
grant execute on function public.end_future_blocks(uuid[], timestamp, boolean, date) to authenticated;
grant execute on function public.restore_blocks(jsonb) to authenticated;
grant execute on function public.ensure_projects(text[], jsonb) to authenticated;
grant execute on function public.save_project(uuid, timestamptz, jsonb) to authenticated;
grant execute on function public.undo_project(jsonb) to authenticated;
grant execute on function public.set_block_project(uuid, uuid, text) to authenticated;
grant execute on function public.delete_project_area(uuid, uuid) to authenticated;
grant execute on function public.undo_delete_project_area(jsonb) to authenticated;

-- Nauka na wspólnych funkcjach bloków. Ciała z 20261222100000_nauka.sql; create or replace zostawia uprawnienia.

-- Usuwa „przyszłe bloki” kursu. Wołana z save_learn_course. Zwraca dane dla undo_learn_course.
create or replace function public.end_learn_blocks(p_course uuid, p_now timestamp)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select public.end_future_blocks(
    array(select cb.block_id from public.learn_course_blocks as cb where cb.course_id = p_course), p_now
  );
$$;

-- Zmiana: przy „replace” nowa seria przejmuje projekt zakończonej.
create or replace function public.save_learn_course(p_id uuid, p_expected timestamptz, p_course jsonb, p_log jsonb, p_blocks jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_old public.learn_courses%rowtype;
  v_title text;
  v_log jsonb := '[]'::jsonb;
  v_log_ids jsonb := '[]'::jsonb;
  v_map jsonb;
  v_blocks_before jsonb := '[]'::jsonb;
  v_block_created uuid;
  v_titles_before jsonb := '{}'::jsonb;
  v_saved_at timestamptz;
begin
  if p_id is null then
    insert into public.learn_courses (title, platform, lessons, done, lesson_min, due, status, finished_on, block_plan)
    select n.title, n.platform, n.lessons, coalesce(n.done, 0), coalesce(n.lesson_min, 30), n.due,
      coalesce(n.status, 'plan'), n.finished_on, n.block_plan
    from jsonb_populate_record(null::public.learn_courses, p_course) as n
    returning id, updated_at into v_id, v_saved_at;
  else
    select c.* into v_old from public.learn_courses as c where c.id = p_id for update;
    if not found then
      raise exception 'course_not_found' using errcode = 'P0002';
    end if;
    -- Nie 40001: starszy PostgREST sam ponawia transakcję z tym kodem
    if v_old.updated_at is distinct from p_expected then
      raise exception 'course_changed' using errcode = 'P0001';
    end if;
    select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) into v_log
    from public.learn_lesson_log as l where l.course_id = p_id;

    -- Przed zmianą tytułu, żeby zapamiętane bloki miały jeszcze stary
    if p_blocks ->> 'op' in ('end', 'replace') then
      v_blocks_before := public.end_learn_blocks(p_id, (p_blocks ->> 'now')::timestamp);
    end if;

    update public.learn_courses as c
    set title = n.title, platform = n.platform, lessons = n.lessons, done = n.done, lesson_min = n.lesson_min,
        due = n.due, status = n.status, finished_on = n.finished_on, block_plan = n.block_plan,
        deleted_at = n.deleted_at, updated_at = clock_timestamp()
    from jsonb_populate_record(v_old, coalesce(p_course, '{}'::jsonb)) as n
    where c.id = p_id
    returning c.title, c.updated_at into v_title, v_saved_at;

    if v_title <> v_old.title then
      select coalesce(jsonb_object_agg(b.id::text, b.title), '{}'::jsonb) into v_titles_before
      from public.blocks as b
      join public.learn_course_blocks as cb on cb.block_id = b.id
      where cb.course_id = p_id and b.title = v_old.title;
      update public.blocks as b set title = v_title
      where v_titles_before ? b.id::text;
    end if;
  end if;

  if p_log ->> 'op' = 'add' then
    -- Lekcja, która ma już swój wpis (kurs wrócił z „Ukończone”), nie liczy się drugi raz
    with added as (
      insert into public.learn_lesson_log (course_id, lesson_no, date, minutes)
      select v_id, g.no, (p_log ->> 'date')::date, (p_log ->> 'minutes')::int
      from generate_series((p_log ->> 'from')::int, (p_log ->> 'to')::int) as g (no)
      on conflict (course_id, lesson_no) where lesson_no is not null do nothing
      returning id
    )
    select coalesce(jsonb_agg(a.id), '[]'::jsonb) into v_log_ids from added as a;
  elsif p_log ->> 'op' = 'cut' then
    delete from public.learn_lesson_log as l
    where l.course_id = v_id and l.lesson_no > (p_log ->> 'above')::int;
  elsif p_log ->> 'op' = 'map' then
    select coalesce(jsonb_object_agg(l.id::text, (p_log -> 'map') -> l.lesson_no::text), '{}'::jsonb) into v_map
    from public.learn_lesson_log as l
    where l.course_id = v_id and (p_log -> 'map') ? l.lesson_no::text;
    -- Najpierw wszystkie puste, potem nowe numery: inaczej przesunięcie wpada na unikat
    update public.learn_lesson_log as l set lesson_no = null
    where l.course_id = v_id and v_map ? l.id::text;
    update public.learn_lesson_log as l set lesson_no = (v_map ->> l.id::text)::int
    where l.course_id = v_id and v_map ->> l.id::text is not null;
  end if;

  if p_blocks ->> 'op' in ('start', 'replace') then
    v_block_created := public.start_learn_blocks(v_id, p_blocks);
    insert into public.project_blocks (block_id, project_id, origin)
    select v_block_created, p.id, i.value #>> '{project_link,origin}'
    from jsonb_array_elements(v_blocks_before) as i (value)
    join public.projects as p on p.id = (i.value #>> '{project_link,project_id}')::uuid
    where i.value #>> '{block,recurrence}' is not null
    order by i.value #>> '{block,start_local}' desc
    limit 1;
  end if;

  return jsonb_build_object(
    'id', v_id, 'created', p_id is null, 'saved_at', v_saved_at, 'before', case when p_id is not null then to_jsonb(v_old) end,
    'log', v_log, 'log_ids', v_log_ids,
    'blocks_before', v_blocks_before, 'block_created', v_block_created, 'titles_before', v_titles_before
  );
end;
$$;

-- Zmiana: bloki odtwarza restore_blocks, razem z powiązaniem z projektem.
create or replace function public.undo_learn_course(p_undo jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_undo ->> 'id')::uuid;
  v_updated_at timestamptz;
begin
  select c.updated_at into v_updated_at from public.learn_courses as c where c.id = v_id for update;
  if not found then
    raise exception 'course_not_found' using errcode = 'P0002';
  end if;
  if v_updated_at is distinct from (p_undo ->> 'saved_at')::timestamptz then
    raise exception 'course_changed' using errcode = 'P0001';
  end if;

  delete from public.blocks as b where b.id = (p_undo ->> 'block_created')::uuid;

  if (p_undo ->> 'created')::boolean then
    -- Samo usunięcie kursu zostawiłoby wpisy z course_id null
    delete from public.learn_lesson_log as l where l.course_id = v_id;
    delete from public.learn_courses as c where c.id = v_id;
    return;
  end if;

  update public.learn_courses as c
  set title = o.title, platform = o.platform, lessons = o.lessons, done = o.done, lesson_min = o.lesson_min,
      due = o.due, status = o.status, finished_on = o.finished_on, block_plan = o.block_plan,
      created_at = o.created_at, updated_at = o.updated_at, deleted_at = o.deleted_at
  from jsonb_populate_record(null::public.learn_courses, p_undo -> 'before') as o
  where c.id = v_id;

  delete from public.learn_lesson_log as l where l.course_id = v_id;
  insert into public.learn_lesson_log
  select l.* from jsonb_populate_recordset(null::public.learn_lesson_log, p_undo -> 'log') as l;

  perform public.restore_blocks(p_undo -> 'blocks_before');
  -- Wynik zapisany w otwartej karcie przed tą migracją nie ma jeszcze powiązań w migawce
  insert into public.learn_course_blocks (block_id, course_id)
  select (i.value #>> '{block,id}')::uuid, v_id from jsonb_array_elements(p_undo -> 'blocks_before') as i (value)
  on conflict (block_id) do nothing;

  update public.blocks as b set title = o.title
  from jsonb_each_text(p_undo -> 'titles_before') as o (id, title)
  where b.id = o.id::uuid;
end;
$$;

-- split_block_series: ciało z 20261222100000_nauka.sql plus projekt nowej serii. p_patch.project: {"id","origin"} albo null
-- (bez projektu); bez tego klucza nowa seria dostaje projekt i pochodzenie starej.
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

  -- Blok kursu: nowa seria też należy do kursu, stara zachowuje swoje powiązanie
  insert into public.learn_course_blocks (block_id, user_id, course_id)
  select v_new_id, cb.user_id, cb.course_id
  from public.learn_course_blocks as cb where cb.block_id = p_block_id;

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

  -- Projekt na końcu: zadanie projektu przeniesione wyżej samo przypina nowy blok, a ma się liczyć wybór albo stan starej serii
  delete from public.project_blocks as pb where pb.block_id = v_new_id;
  if p_patch ? 'project' then
    insert into public.project_blocks (block_id, user_id, project_id, origin)
    select v_new_id, v_old.user_id, (p_patch #>> '{project,id}')::uuid, p_patch #>> '{project,origin}'
    where p_patch #>> '{project,id}' is not null;
  else
    insert into public.project_blocks (block_id, user_id, project_id, origin)
    select v_new_id, pb.user_id, pb.project_id, pb.origin
    from public.project_blocks as pb where pb.block_id = p_block_id;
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

-- Dawna strona Projektów, jak dawna strona Książek, nie zajmuje miejsca w limicie 5 stron.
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
      and coalesce(p.template_key, '') not in ('books', 'projects');
    if v_ile >= 5 then raise exception 'limit_free:pages'; end if;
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
  -- Nowa strona albo przywrócenie z kosza
  if not new.is_system and new.deleted_at is null and coalesce(new.template_key, '') not in ('books', 'projects')
    and coalesce(current_setting('rhytm.module_create', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      perform public.check_plan_limit(new.user_id, 'pages');
    elsif old.deleted_at is not null then
      perform public.check_plan_limit(new.user_id, 'pages');
    end if;
  end if;
  return new;
end;
$$;

-- purge_trash: ciało z 20261222100000_nauka.sql plus Projekty. Trwałe usunięcie projektu zabiera kamienie, zadania,
-- dziennik i powiązania bloków; same bloki i wiersze na ich listach zostają.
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
$$;
