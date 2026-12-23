-- Limits on rows, dates and files that one account can write, and cleanup of files after deleted accounts.
-- Deletes nothing. It can run before or after the code.

-- ---------- Number of rows per account ----------

-- Arguments: the limit and optionally the time in which the rows count
create function public.row_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count bigint;
  v_exists boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('rows:' || tg_table_name || ':' || new.user_id::text, 0));
  -- An "Undo" that writes an existing row back adds nothing
  execute format('select exists (select 1 from %I.%I as x where x.id = $1)', tg_table_schema, tg_table_name)
  into v_exists using new.id;
  if v_exists then
    return new;
  end if;
  execute format(
    'select count(*) from %I.%I as x where x.user_id = $1 and ($2 is null or x.created_at > now() - $2)',
    tg_table_schema, tg_table_name
  )
  into v_count using new.user_id, tg_argv[1]::interval;
  if v_count >= tg_argv[0]::int then
    raise exception 'row_limit:%', tg_table_name;
  end if;
  return new;
end;
$$;
revoke execute on function public.row_limit() from public, anon, authenticated;

create trigger categories_row_limit before insert on public.categories
  for each row execute function public.row_limit('100');
-- Deleted products count too
create trigger food_products_row_limit before insert on public.food_products
  for each row execute function public.row_limit('2000');
create trigger feedback_row_limit before insert on public.feedback
  for each row execute function public.row_limit('20', '1 day');

-- ---------- Dates ----------

-- The days the app works with (view-range.ts), so that loops over days have an end
alter table public.block_exceptions add constraint block_exceptions_occurrence_date_check check (occurrence_date between '2000-01-01' and '2099-12-31');
alter table public.block_statuses add constraint block_statuses_occurrence_date_check check (occurrence_date between '2000-01-01' and '2099-12-31');
alter table public.tasks add constraint tasks_occurrence_date_check check (occurrence_date between '2000-01-01' and '2099-12-31');
alter table public.habit_schedules add constraint habit_schedules_valid_from_check check (valid_from between '2000-01-01' and '2099-12-31');
alter table public.habit_checks add constraint habit_checks_date_check check (date between '2000-01-01' and '2099-12-31');
alter table public.workout_templates add constraint workout_templates_plan_since_check check (plan_since between '2000-01-01' and '2099-12-31');
alter table public.money_settings add constraint money_settings_renewals_from_check check (renewals_from between '2000-01-01' and '2099-12-31');

-- ---------- Courses ----------

-- As many as lessons in a course
alter table public.learn_lesson_log add constraint learn_lesson_log_lesson_no_range_check check (lesson_no between 1 and 500);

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
    -- Before generate_series, which builds the whole range at once
    if not coalesce((p_log ->> 'from')::int >= 1 and (p_log ->> 'to')::int <= 500, false) then
      raise exception 'lesson_range' using errcode = '22023';
    end if;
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

-- ---------- Free plan ----------

-- Active: not paused today, or with a later version that is not paused. A pause planned for later frees no place yet.
create or replace function public.habit_is_active(p_habit uuid, p_bez date default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with wersje as (
    select s.valid_from, s.schedule_type, public.trip_today(s.user_id) as dzis
    from public.habit_schedules as s
    where s.habit_id = p_habit and s.valid_from is distinct from p_bez
  )
  select not exists (select 1 from wersje)
    or exists (
      select 1 from wersje as w
      where w.schedule_type <> 'paused' and (
        w.valid_from > w.dzis
        or not exists (select 1 from wersje as p where p.valid_from > w.valid_from and p.valid_from <= w.dzis)
      )
    );
$$;

create or replace function public.habit_schedules_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wiersz public.habit_schedules;
  v_bedzie boolean;
begin
  -- Kasowanie bez użytkownika to usuwanie konta (kaskada może zdjąć wersje przed nawykiem): nie blokujemy
  if tg_op = 'DELETE' and auth.uid() is null then
    return old;
  end if;
  -- The checks below look at one habit and one date
  if tg_op = 'UPDATE' and (new.habit_id, new.valid_from) is distinct from (old.habit_id, old.valid_from) then
    raise exception 'habit_schedule_key' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then v_wiersz := old; else v_wiersz := new; end if;

  -- Kaskada po usunięciu nawyku (nawyku już nie ma) przechodzi zawsze; aktywny nawyk niczego nie dokłada
  if not exists (select 1 from public.habits as h where h.id = v_wiersz.habit_id)
     or public.habit_is_active(v_wiersz.habit_id) then
    return v_wiersz;
  end if;

  if tg_op = 'DELETE' then
    v_bedzie := public.habit_is_active(old.habit_id, old.valid_from);
  else
    v_bedzie := new.schedule_type <> 'paused' and (new.valid_from > public.trip_today(new.user_id) or not exists (
      select 1 from public.habit_schedules as s
      where s.habit_id = new.habit_id and s.valid_from > new.valid_from and s.valid_from <= public.trip_today(new.user_id)));
  end if;
  if v_bedzie then
    perform public.check_plan_limit(v_wiersz.user_id, 'habits');
  end if;
  return v_wiersz;
end;
$$;

create or replace function public.module_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jest boolean := false;
begin
  if tg_op = 'INSERT' then
    execute format('select exists (select 1 from %I.%I as x where x.id = $1)', tg_table_schema, tg_table_name)
    into v_jest using new.id;
  end if;
  -- A book or project moved from the old table is not a new item, but its row must exist there
  if tg_op = 'INSERT' and not v_jest then
    v_jest := exists (
      select 1 from public.page_rows as r
      where r.id = (to_jsonb(new) ->> 'source_row_id')::uuid and r.user_id = new.user_id
    );
  end if;
  if not v_jest then
    perform public.check_plan_limit(new.user_id, tg_argv[0]);
  end if;
  return new;
end;
$$;

drop trigger learn_books_plan_limit on public.learn_books;
create trigger learn_books_plan_limit before insert on public.learn_books
  for each row when (new.deleted_at is null and new.status in ('want', 'now'))
  execute function public.module_plan_limit('learn');
drop trigger projects_plan_limit on public.projects;
create trigger projects_plan_limit before insert on public.projects
  for each row when (new.deleted_at is null and new.status <> 'done')
  execute function public.module_plan_limit('projects');

-- ---------- Files ----------

-- Whether the user's folder in the bucket still has room
create function public.storage_has_room(p_bucket text, p_max int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < p_max
  from storage.objects as o
  where o.bucket_id = p_bucket and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;
revoke execute on function public.storage_has_room(text, int) from public, anon;
grant execute on function public.storage_has_room(text, int) to authenticated;

alter policy "avatars_insert_own" on storage.objects
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.storage_has_room('avatars', 20));
alter policy "page_images_insert_own" on storage.objects
  with check (bucket_id = 'page-images' and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.storage_has_room('page-images', 5000));
alter policy "page_icons_insert_own" on storage.objects
  with check (bucket_id = 'page-icons' and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.storage_has_room('page-icons', 1000));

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
    select s.path
    from (
      select n.path, n.since,
        row_number() over (partition by split_part(n.path, '/', 1) order by n.since, n.path) as nr
      from public.page_images_unused as n
      where n.since <= now() - interval '1 day'
    ) as s
    -- In turns between accounts, so that one with many files does not hold up the others
    order by s.nr, s.since, s.path
    limit p_limit;
end;
$$;

-- Avatars and icons of accounts that no longer exist, and avatars that no profile uses. The files are removed by
-- /api/cron/zdjecia, like the images above.
create function public.stale_account_files(p_limit int)
returns table (bucket text, path text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects as o
  where o.bucket_id in ('avatars', 'page-icons')
    and o.created_at < now() - interval '1 day'
    and (
      not exists (select 1 from auth.users as u where u.id::text = split_part(o.name, '/', 1))
      or (o.bucket_id = 'avatars' and not exists (select 1 from public.profiles as p where p.avatar_path = o.name))
    )
  order by o.created_at, o.name
  limit p_limit;
$$;
revoke execute on function public.stale_account_files(int) from public, anon, authenticated;
grant execute on function public.stale_account_files(int) to service_role;

create or replace function public.dispatch_image_cleanup()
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
  if (not exists (select 1 from public.stale_page_images(1)) and not exists (select 1 from public.stale_account_files(1)))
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
