-- Nauka: książki, gatunki, kursy z lekcjami, blokami w Kalendarzu i terminami.
-- Tylko dokłada; kod sprzed migracji działa po niej bez zmian.
-- Powiązania w obrębie learn_* idą kluczem złożonym z user_id, więc cudzego kursu ani gatunku nie da się podpiąć.
-- Własność bloku i kategorii Kalendarza sprawdza RLS (jak w habit_blocks).

create table public.learn_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  book_goal int not null default 12 check (book_goal between 1 and 1000),
  -- kategoria „Kursy” w Kalendarzu
  category_id uuid references public.categories (id) on delete set null
);
create index learn_settings_category_id_idx on public.learn_settings (category_id);

create table public.learn_genres (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null check (color in (
    '#6b9a78', '#2f5239', '#7a8f3c', '#e2b53c', '#e9a46b', '#b4534b',
    '#d58bb0', '#c9b3e6', '#8ea3e0', '#4b86a6', '#a8a29e', '#52525b'
  )),
  position int not null default 0,
  deleted_at timestamptz,
  unique (id, user_id)
);
create unique index learn_genres_name_idx on public.learn_genres (user_id, lower(btrim(name))) where deleted_at is null;
create index learn_genres_user_id_idx on public.learn_genres (user_id);

create table public.learn_books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  author text not null default '',
  status text not null check (status in ('now', 'want', 'read', 'drop')),
  pages int check (pages between 1 and 100000),
  page int not null default 0,
  -- tylko książki przeniesione ze starej tabeli bez liczby stron
  progress_pct int check (progress_pct between 0 and 100),
  rating smallint not null default 0 check (rating between 0 and 5),
  finished_on date,
  genre_id uuid,
  note text not null default '' check (char_length(note) <= 5000),
  -- Wiersz starej tabeli, celowo bez klucza obcego: czyszczenie Kosza kasuje stare wiersze i nie może zabrać książki
  source_row_id uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  -- prowadzi też odczyt po user_id, więc osobnego indeksu nie ma
  unique (user_id, source_row_id),
  foreign key (genre_id, user_id) references public.learn_genres (id, user_id) on delete set null (genre_id),
  check (page >= 0 and (pages is null or page <= pages))
);
create index learn_books_genre_id_idx on public.learn_books (genre_id);

create table public.learn_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  platform text not null check (platform in ('Udemy', 'TryHackMe', 'Coursera', 'Cisco NetAcad', 'YouTube', 'Inna')),
  -- pusta nazwa = „Lekcja N”
  lessons text[] not null check (cardinality(lessons) between 1 and 500),
  done int not null default 0,
  lesson_min int not null default 30 check (lesson_min between 5 and 480),
  due date,
  status text not null check (status in ('plan', 'active', 'fin')),
  finished_on date,
  -- termin bloków, który czeka na start kursu
  block_plan jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  check (done between 0 and cardinality(lessons)),
  check ((status = 'fin') = (done = cardinality(lessons))),
  check ((status = 'fin') = (finished_on is not null))
);
create index learn_courses_user_id_idx on public.learn_courses (user_id);

-- Czas ukończonych lekcji. course_id null = kurs usunięty na zawsze, lesson_no null = lekcji nie ma już na liście.
create table public.learn_lesson_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id uuid,
  lesson_no int,
  date date not null,
  minutes int not null check (minutes between 1 and 480),
  foreign key (course_id, user_id) references public.learn_courses (id, user_id) on delete set null (course_id)
);
create unique index learn_lesson_log_lesson_idx on public.learn_lesson_log (course_id, lesson_no) where lesson_no is not null;
create index learn_lesson_log_course_id_idx on public.learn_lesson_log (course_id);
create index learn_lesson_log_user_id_date_idx on public.learn_lesson_log (user_id, date);

create table public.learn_course_blocks (
  block_id uuid primary key references public.blocks (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id uuid not null,
  foreign key (course_id, user_id) references public.learn_courses (id, user_id) on delete cascade
);
create index learn_course_blocks_user_id_idx on public.learn_course_blocks (user_id);
create index learn_course_blocks_course_id_idx on public.learn_course_blocks (course_id);

create table public.learn_terms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  date date not null,
  -- minuty od północy
  start_min smallint check (start_min between 0 and 1439),
  done_at timestamptz,
  deleted_at timestamptz,
  foreign key (course_id, user_id) references public.learn_courses (id, user_id) on delete cascade
);
create index learn_terms_user_id_idx on public.learn_terms (user_id);
create index learn_terms_course_id_idx on public.learn_terms (course_id);

-- Nowe kolumny dziedziczą granty i RLS swoich tabel.
alter table public.profiles add column learn_goal_hours smallint not null default 5 check (learn_goal_hours between 1 and 20);
alter table public.habits add column counts_reading boolean not null default false;
-- Minuty z dnia pełnego celu; null = odhaczenie sprzed celu w minutach
alter table public.habit_checks add column minutes numeric(8,2) check (minutes > 0);

alter table public.learn_settings enable row level security;
alter table public.learn_genres enable row level security;
alter table public.learn_books enable row level security;
alter table public.learn_courses enable row level security;
alter table public.learn_lesson_log enable row level security;
alter table public.learn_course_blocks enable row level security;
alter table public.learn_terms enable row level security;

create policy "learn_settings_select_own" on public.learn_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "learn_settings_insert_own" on public.learn_settings
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      category_id is null
      or exists (
        select 1 from public.categories as c
        where c.id = learn_settings.category_id and c.user_id = (select auth.uid())
      )
    )
  );
create policy "learn_settings_update_own" on public.learn_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      category_id is null
      or exists (
        select 1 from public.categories as c
        where c.id = learn_settings.category_id and c.user_id = (select auth.uid())
      )
    )
  );
create policy "learn_settings_delete_own" on public.learn_settings
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "learn_genres_select_own" on public.learn_genres
  for select to authenticated using (user_id = (select auth.uid()));
create policy "learn_genres_insert_own" on public.learn_genres
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "learn_genres_update_own" on public.learn_genres
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "learn_genres_delete_own" on public.learn_genres
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "learn_books_select_own" on public.learn_books
  for select to authenticated using (user_id = (select auth.uid()));
create policy "learn_books_insert_own" on public.learn_books
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "learn_books_update_own" on public.learn_books
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "learn_books_delete_own" on public.learn_books
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "learn_courses_select_own" on public.learn_courses
  for select to authenticated using (user_id = (select auth.uid()));
create policy "learn_courses_insert_own" on public.learn_courses
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "learn_courses_update_own" on public.learn_courses
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "learn_courses_delete_own" on public.learn_courses
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "learn_lesson_log_select_own" on public.learn_lesson_log
  for select to authenticated using (user_id = (select auth.uid()));
create policy "learn_lesson_log_insert_own" on public.learn_lesson_log
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "learn_lesson_log_update_own" on public.learn_lesson_log
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "learn_lesson_log_delete_own" on public.learn_lesson_log
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "learn_course_blocks_select_own" on public.learn_course_blocks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "learn_course_blocks_insert_own" on public.learn_course_blocks
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.blocks as b
      where b.id = learn_course_blocks.block_id and b.user_id = (select auth.uid())
    )
  );
create policy "learn_course_blocks_update_own" on public.learn_course_blocks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.blocks as b
      where b.id = learn_course_blocks.block_id and b.user_id = (select auth.uid())
    )
  );
create policy "learn_course_blocks_delete_own" on public.learn_course_blocks
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "learn_terms_select_own" on public.learn_terms
  for select to authenticated using (user_id = (select auth.uid()));
create policy "learn_terms_insert_own" on public.learn_terms
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "learn_terms_update_own" on public.learn_terms
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "learn_terms_delete_own" on public.learn_terms
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.learn_settings to authenticated;
grant select, insert, update, delete on public.learn_genres to authenticated;
grant select, insert, update, delete on public.learn_books to authenticated;
grant select, insert, update, delete on public.learn_courses to authenticated;
grant select, insert, update, delete on public.learn_lesson_log to authenticated;
grant select, insert, update, delete on public.learn_course_blocks to authenticated;
grant select, insert, update, delete on public.learn_terms to authenticated;
grant all on public.learn_settings, public.learn_genres, public.learn_books, public.learn_courses,
  public.learn_lesson_log, public.learn_course_blocks, public.learn_terms to service_role;

-- Pierwsze wejście: ustawienia, gatunki (GS z makiety CMLearnBooks) i książki ze starej tabeli (klucze p_books = kolumny).
-- true = moduł właśnie powstał; kolejne wywołania nic nie robią.
create function public.ensure_learn(p_goal int, p_books jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Dwa równoległe wejścia nie założą modułu dwa razy
  perform pg_advisory_xact_lock(hashtextextended('rhytm.learn.' || auth.uid()::text, 0));
  if exists (select 1 from public.learn_settings as s where s.user_id = auth.uid()) then
    return false;
  end if;

  insert into public.learn_settings (user_id, book_goal) values (auth.uid(), coalesce(p_goal, 12));

  insert into public.learn_genres (name, color, position) values
    ('Rozwój', '#6b9a78', 0),
    ('Bezpieczeństwo', '#2f5239', 1),
    ('Finanse', '#e2b53c', 2),
    ('Biznes', '#8ea3e0', 3),
    ('Fantastyka', '#c9b3e6', 4),
    ('Programowanie', '#e9a46b', 5),
    ('Historia', '#a8a29e', 6),
    ('Kryminał', '#b4534b', 7),
    ('Biografia', '#4b86a6', 8),
    ('Powieść', '#d58bb0', 9);

  insert into public.learn_books (
    title, author, status, pages, page, progress_pct, rating, finished_on, note, source_row_id, created_at, deleted_at
  )
  select b.title, coalesce(b.author, ''), b.status, b.pages, coalesce(b.page, 0), b.progress_pct, coalesce(b.rating, 0),
    b.finished_on, coalesce(b.note, ''), b.source_row_id, coalesce(b.created_at, now()), b.deleted_at
  from jsonb_populate_recordset(null::public.learn_books, coalesce(p_books, '[]'::jsonb)) as b
  on conflict (user_id, source_row_id) do nothing;

  return true;
end;
$$;

-- Nowy powtarzalny blok kursu w kategorii „Kursy”. Wołana z save_learn_course. Zwraca id bloku.
create function public.start_learn_blocks(p_course uuid, p_blocks jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_category uuid;
  v_block uuid;
begin
  -- Blokada ustawień: dwa równoległe starty nie założą dwóch kategorii
  select s.category_id into v_category from public.learn_settings as s where s.user_id = auth.uid() for update;
  if not found then
    raise exception 'learn_not_ready' using errcode = 'P0002';
  end if;

  if v_category is null then
    select c.id into v_category from public.categories as c
    where c.user_id = auth.uid() and lower(btrim(c.name)) = 'kursy'
    order by c.hidden, c.position
    limit 1;
    if not found then
      insert into public.categories (user_id, name, color, position)
      values (
        auth.uid(), 'Kursy', '#0e7490',
        (select coalesce(max(c.position), -1) + 1 from public.categories as c where c.user_id = auth.uid())
      )
      returning id into v_category;
    end if;
    update public.learn_settings as s set category_id = v_category where s.user_id = auth.uid();
  end if;
  update public.categories as c set hidden = false where c.id = v_category and c.hidden;

  insert into public.blocks (user_id, title, category_id, start_local, duration_min, timezone, recurrence, remind)
  values (
    auth.uid(), p_blocks ->> 'title', v_category, (p_blocks ->> 'start_local')::timestamp,
    (p_blocks ->> 'duration_min')::int, p_blocks ->> 'timezone',
    jsonb_build_object('freq', 'custom', 'byWeekday', p_blocks -> 'days'), true
  )
  returning id into v_block;
  insert into public.learn_course_blocks (block_id, course_id) values (v_block, p_course);
  return v_block;
end;
$$;

-- Usuwa „przyszłe bloki” kursu: wystąpienia, które się nie zaczęły i nie mają decyzji. p_now i godziny bloków to czas
-- ścienny w strefie profilu. Wołana z save_learn_course. Zwraca stan zmienionych bloków sprzed zmiany (dla undo_learn_course).
create function public.end_learn_blocks(p_course uuid, p_now timestamp)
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
    join public.learn_course_blocks as cb on cb.block_id = b.id
    where cb.course_id = p_course
    order by b.id
    for update of b
  loop
    v_before := jsonb_build_object(
      'block', to_jsonb(v_block),
      'exceptions', (select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) from public.block_exceptions as e where e.block_id = v_block.id),
      'tasks', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.tasks as t where t.block_id = v_block.id),
      'statuses', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.block_statuses as s where s.block_id = v_block.id),
      'habit_blocks', (select coalesce(jsonb_agg(to_jsonb(hb)), '[]'::jsonb) from public.habit_blocks as hb where hb.block_id = v_block.id)
    );
    v_first := v_block.start_local::date;

    -- Blok jednorazowy
    if v_block.recurrence is null then
      if not exists (select 1 from public.block_statuses as s where s.block_id = v_block.id and s.status is not null)
        and coalesce(
          (select e.new_start_local from public.block_exceptions as e
           where e.block_id = v_block.id and e.occurrence_date = v_first and e.kind = 'modified'),
          v_block.start_local
        ) > p_now then
        delete from public.blocks as b where b.id = v_block.id;
        v_result := v_result || jsonb_build_array(v_before);
      end if;
      continue;
    end if;

    v_until := (v_block.recurrence ->> 'until')::date;
    -- Ostatni dzień, którego zwykłe wystąpienie już się zaczęło
    v_cut := case when p_now::date + v_block.start_local::time <= p_now then p_now::date else p_now::date - 1 end;
    -- Wystąpienia, które zostają: z decyzją albo przeniesione na chwilę, która już minęła
    select coalesce(array_agg(h.dt), '{}'::date[]) into v_held
    from (
      select s.occurrence_date as dt from public.block_statuses as s
      where s.block_id = v_block.id and s.status is not null
      union
      select e.occurrence_date from public.block_exceptions as e
      where e.block_id = v_block.id and e.kind = 'modified'
        and coalesce(e.new_start_local, e.occurrence_date + v_block.start_local::time) <= p_now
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

-- Nowy kurs (p_id null) albo zmiana istniejącego, razem z dziennikiem lekcji i blokami w Kalendarzu.
-- p_course: tylko zmieniane kolumny. p_expected: updated_at, na którym liczono zmianę.
-- p_log: {"op":"add","from","to","date","minutes"} | {"op":"cut","above"} | {"op":"map","map":{"stary numer": nowy albo null}}.
-- p_blocks: {"op":"end","now"} | {"op":"start","start_local","duration_min","days","timezone","title"} | {"op":"replace", pola obu}.
-- Zwraca dane dla undo_learn_course.
create function public.save_learn_course(p_id uuid, p_expected timestamptz, p_course jsonb, p_log jsonb, p_blocks jsonb)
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
  end if;

  return jsonb_build_object(
    'id', v_id, 'created', p_id is null, 'saved_at', v_saved_at, 'before', case when p_id is not null then to_jsonb(v_old) end,
    'log', v_log, 'log_ids', v_log_ids,
    'blocks_before', v_blocks_before, 'block_created', v_block_created, 'titles_before', v_titles_before
  );
end;
$$;

-- „Cofnij” zapisu kursu: p_undo to wynik save_learn_course. Działa tylko na stanie z tego zapisu; przywraca też
-- updated_at, więc kolejne zapisy da się cofać po kolei od najnowszego.
create function public.undo_learn_course(p_undo jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_undo ->> 'id')::uuid;
  v_item jsonb;
  v_block uuid;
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

  for v_item in select i.value from jsonb_array_elements(p_undo -> 'blocks_before') as i (value)
  loop
    v_block := (v_item #>> '{block,id}')::uuid;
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
    insert into public.learn_course_blocks (block_id, course_id) values (v_block, v_id)
    on conflict (block_id) do nothing;

    delete from public.block_exceptions as e where e.block_id = v_block;
    insert into public.block_exceptions
    select e.* from jsonb_populate_recordset(null::public.block_exceptions, v_item -> 'exceptions') as e;
    insert into public.tasks
    select t.* from jsonb_populate_recordset(null::public.tasks, v_item -> 'tasks') as t
    on conflict (id) do nothing;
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

  update public.blocks as b set title = o.title
  from jsonb_each_text(p_undo -> 'titles_before') as o (id, title)
  where b.id = o.id::uuid;
end;
$$;

revoke execute on function public.ensure_learn(int, jsonb) from public, anon;
revoke execute on function public.start_learn_blocks(uuid, jsonb) from public, anon;
revoke execute on function public.end_learn_blocks(uuid, timestamp) from public, anon;
revoke execute on function public.save_learn_course(uuid, timestamptz, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.undo_learn_course(jsonb) from public, anon;
grant execute on function public.ensure_learn(int, jsonb) to authenticated;
grant execute on function public.start_learn_blocks(uuid, jsonb) to authenticated;
grant execute on function public.end_learn_blocks(uuid, timestamp) to authenticated;
grant execute on function public.save_learn_course(uuid, timestamptz, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.undo_learn_course(jsonb) to authenticated;

-- split_block_series: ciało z 20261220100000_nawyki_data_design.sql plus powiązanie nowej serii z kursem.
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

-- Dawna strona Książek nie zajmuje miejsca w limicie 5 stron: check_plan_limit z 20261209100000_plan_free_pro.sql
-- i pages_plan_limit z 20261210100000_subskrypcje_modul.sql, oba z pominięciem template_key 'books'.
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
      and p.template_key is distinct from 'books';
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
  if not new.is_system and new.deleted_at is null and new.template_key is distinct from 'books'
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
revoke execute on function public.check_plan_limit(uuid, text) from public, anon, authenticated;
revoke execute on function public.pages_plan_limit() from public, anon, authenticated;

-- purge_trash: ciało z 20261221100000_pieniadze.sql plus Nauka. Klucze obce do learn_* mają on delete, więc nic nie
-- zatrzyma czyszczenia; dziennik lekcji usuniętego kursu zostaje z course_id null.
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
$$;
revoke execute on function public.purge_trash() from public, anon, authenticated;
