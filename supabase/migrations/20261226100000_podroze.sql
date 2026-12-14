-- Podróże: wyjazdy z planem dni, rezerwacjami i listą do spakowania, płatności w Pieniądzach i pominięte na czas
-- wyjazdu stałe bloki i treningi. Tylko dokłada; kod sprzed migracji działa po niej bez zmian.
-- Uruchomić PRZED wdrożeniem kodu Podróży.

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  country text not null default '' check (char_length(country) <= 60),
  route text not null default '' check (char_length(route) <= 60),
  -- puste = miejsca nie znamy
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  tz text check (char_length(tz) <= 60),
  start_date date not null,
  end_date date not null,
  people int not null default 1 check (people between 1 and 20),
  budget numeric(12,2) not null check (budget between 1 and 100000),
  stay text not null default '' check (char_length(stay) <= 120),
  stay_address text not null default '' check (char_length(stay_address) <= 200),
  stay_lat double precision check (stay_lat between -90 and 90),
  stay_lon double precision check (stay_lon between -180 and 180),
  template text check (template in ('city', 'mountain', 'beach')),
  color text not null default '#c2410c' check (color in ('#c2410c', '#3f7350', '#2f5fd0', '#be185d', '#3f3f46')),
  in_calendar boolean not null default true,
  in_money boolean not null default true,
  -- nazwy zabranych stałych zajęć
  keep text[] not null default '{}',
  -- pojedynczo przywrócone: b:<blok>:<data> albo t:<szablon>:<data>
  restored text[] not null default '{}',
  packing_seen boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  check (end_date - start_date between 0 and 30),
  check ((lat is null) = (lon is null)),
  check ((stay_lat is null) = (stay_lon is null))
);
create index trips_user_id_end_date_idx on public.trips (user_id, end_date);

create table public.trip_points (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  trip_id uuid not null,
  -- numer dnia wyjazdu, od 1: zmiana dat przesuwa plan razem z wyjazdem
  day int not null check (day between 1 and 31),
  start_min int check (start_min between 0 and 1439),
  end_min int check (end_min <= 1440),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  cost numeric(12,2) not null default 0 check (cost >= 0),
  in_calendar boolean not null default false,
  place text not null default '' check (char_length(place) <= 120),
  address text not null default '' check (char_length(address) <= 200),
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  kind text not null default 'see' check (kind in ('see', 'food', 'transit', 'air', 'bed')),
  -- punkt przy noclegu
  at_stay boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (trip_id, user_id) references public.trips (id, user_id) on delete cascade,
  check (end_min is null or (start_min is not null and end_min > start_min)),
  check ((lat is null) = (lon is null))
);
create index trip_points_trip_id_idx on public.trip_points (trip_id);
create index trip_points_user_id_idx on public.trip_points (user_id);

create table public.trip_bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  trip_id uuid not null,
  kind text not null check (kind in ('flight', 'stay', 'ticket', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  details text not null default '' check (char_length(details) <= 200),
  code text not null default '' check (char_length(code) <= 60),
  price numeric(12,2) not null default 0 check (price >= 0),
  per text not null default 'group' check (per in ('person', 'group')),
  date date,
  start_min int check (start_min between 0 and 1439),
  end_min int check (end_min between 0 and 1440),
  -- lot powrotny; lądowanie mniejsze niż wylot = następnego dnia
  date2 date,
  start2 int check (start2 between 0 and 1439),
  end2 int check (end2 between 0 and 1440),
  in_calendar boolean not null default true,
  due_date date,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (trip_id, user_id) references public.trips (id, user_id) on delete cascade
);
create index trip_bookings_trip_id_idx on public.trip_bookings (trip_id);
create index trip_bookings_user_id_idx on public.trip_bookings (user_id);

create table public.trip_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  trip_id uuid not null,
  grp text not null check (grp in ('Dokumenty', 'Ubrania', 'Elektronika', 'Sprzęt')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  done boolean not null default false,
  from_template boolean not null default false,
  position int not null default 0,
  foreign key (trip_id, user_id) references public.trips (id, user_id) on delete cascade
);
create unique index trip_items_title_idx on public.trip_items (trip_id, lower(btrim(title)));
create index trip_items_user_id_idx on public.trip_items (user_id);

-- Płatności wyjazdu to zwykłe transakcje; outside = wyjazd „poza Pieniędzmi”, Pieniądze ich nie liczą.
alter table public.money_transactions
  add column trip_id uuid,
  add column booking_id uuid,
  add column outside boolean not null default false,
  add foreign key (trip_id, user_id) references public.trips (id, user_id) on delete set null (trip_id),
  add foreign key (booking_id, user_id) references public.trip_bookings (id, user_id) on delete set null (booking_id);
create index money_transactions_trip_id_idx on public.money_transactions (trip_id) where trip_id is not null;
create index money_transactions_booking_id_idx on public.money_transactions (booking_id) where booking_id is not null;

-- Pominięte na czas wyjazdu. Set null, nie cascade: po trwałym usunięciu wyjazdu minione odwołania zostają,
-- a przyszłe kasuje wcześniej trip_gone.
alter table public.block_exceptions
  add column trip_id uuid,
  add foreign key (trip_id, user_id) references public.trips (id, user_id) on delete set null (trip_id);
alter table public.template_skips
  add column trip_id uuid,
  add foreign key (trip_id, user_id) references public.trips (id, user_id) on delete set null (trip_id);
create index block_exceptions_trip_id_idx on public.block_exceptions (trip_id) where trip_id is not null;
create index template_skips_trip_id_idx on public.template_skips (trip_id) where trip_id is not null;

alter table public.trips enable row level security;
alter table public.trip_points enable row level security;
alter table public.trip_bookings enable row level security;
alter table public.trip_items enable row level security;

create policy "trips_select_own" on public.trips
  for select to authenticated using (user_id = (select auth.uid()));
create policy "trips_insert_own" on public.trips
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "trips_update_own" on public.trips
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "trips_delete_own" on public.trips
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "trip_points_select_own" on public.trip_points
  for select to authenticated using (user_id = (select auth.uid()));
create policy "trip_points_insert_own" on public.trip_points
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "trip_points_update_own" on public.trip_points
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "trip_points_delete_own" on public.trip_points
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "trip_bookings_select_own" on public.trip_bookings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "trip_bookings_insert_own" on public.trip_bookings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "trip_bookings_update_own" on public.trip_bookings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "trip_bookings_delete_own" on public.trip_bookings
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "trip_items_select_own" on public.trip_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "trip_items_insert_own" on public.trip_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "trip_items_update_own" on public.trip_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "trip_items_delete_own" on public.trip_items
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.trips to authenticated;
grant select, insert, update, delete on public.trip_points to authenticated;
grant select, insert, update, delete on public.trip_bookings to authenticated;
grant select, insert, update, delete on public.trip_items to authenticated;
grant all on public.trips, public.trip_points, public.trip_bookings, public.trip_items to service_role;

-- Pieniądze -------------------------------------------------------------------------------------------------------------

-- Zwrot to ujemny wydatek wyjazdu. Że ma wyjazd, pilnuje wyzwalacz, a nie check: po trwałym usunięciu wyjazdu zwrot
-- zostaje w saldzie już bez trip_id, a check zatrzymałby usuwanie.
alter table public.money_transactions
  drop constraint money_transactions_check,
  add constraint money_transactions_check check (amount > 0 or (kind in ('correction', 'expense') and amount <> 0));

create function public.money_refund_has_trip()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.kind = 'expense' and old.amount < 0 then
    return new;
  end if;
  raise exception 'refund_without_trip' using errcode = '23514';
end;
$$;
create trigger money_refund_has_trip
  before insert or update of amount, kind on public.money_transactions
  for each row when (new.kind = 'expense' and new.amount < 0 and new.trip_id is null)
  execute function public.money_refund_has_trip();
revoke execute on function public.money_refund_has_trip() from public, anon, authenticated;

-- Zwroty rezerwacji nie przekraczają jej wpłat, także przy edycji i usuwaniu w Pieniądzach. Dopiero na końcu transakcji,
-- bo zapis i cofnięcie zmieniają wpłaty po kolei. Definer: przy kasowaniu konta rola nie ma praw do tej tabeli.
create function public.money_booking_not_negative()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.money_transactions as t
    where t.booking_id in (old.booking_id, new.booking_id) and t.deleted_at is null
    group by t.booking_id having sum(t.amount) < 0
  ) then
    raise exception 'refund_too_big' using errcode = '22023';
  end if;
  return null;
end;
$$;
create constraint trigger money_booking_added
  after insert on public.money_transactions deferrable initially deferred
  for each row when (new.booking_id is not null) execute function public.money_booking_not_negative();
create constraint trigger money_booking_changed
  after update on public.money_transactions deferrable initially deferred
  for each row when (
    (old.booking_id is not null or new.booking_id is not null)
    and (old.booking_id, old.amount, old.deleted_at) is distinct from (new.booking_id, new.amount, new.deleted_at)
  ) execute function public.money_booking_not_negative();
revoke execute on function public.money_booking_not_negative() from public, anon, authenticated;

alter table public.money_categories
  drop constraint money_categories_system_key_check,
  -- fixed = Stałe płatności, trip = Podróże, other = Inne
  add constraint money_categories_system_key_check check (system_key in ('fixed', 'trip', 'other'));

-- Własna kategoria „Podróże” staje się systemową; kto jej nie ma, dostaje nową przed „Inne”
update public.money_categories as c set system_key = 'trip', name = 'Podróże'
where c.deleted_at is null and c.system_key is null and lower(btrim(c.name)) = 'podróże';
with moved as (
  update public.money_categories as c set position = c.position + 1
  where c.system_key = 'other'
    and not exists (select 1 from public.money_categories as x where x.user_id = c.user_id and x.system_key = 'trip')
  returning c.user_id, c.position - 1 as position
)
insert into public.money_categories (user_id, name, color, system_key, position)
select m.user_id, 'Podróże', '#0e7490', 'trip', m.position from moved as m;

-- ensure_money: ciało z 20261221100000_pieniadze.sql plus kategoria „Podróże”
create or replace function public.ensure_money(p_month date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Dwa równoległe wejścia nie założą zestawu dwa razy
  perform pg_advisory_xact_lock(hashtextextended('rhytm.money.' || auth.uid()::text, 0));
  if exists (select 1 from public.money_settings as s where s.user_id = auth.uid()) then
    return;
  end if;

  insert into public.money_accounts (name, kind, position) values
    ('Konto osobiste', 'own', 0),
    ('Karta', 'card', 1),
    ('Oszczędności', 'savings', 2);

  insert into public.money_categories (name, color, system_key, position) values
    ('Jedzenie i zakupy', '#3f7350', null, 0),
    ('Stałe płatności', '#a16207', 'fixed', 1),
    ('Transport', '#2643a8', null, 2),
    ('Rozrywka', '#b45309', null, 3),
    ('Sport i zdrowie', '#c2410c', null, 4),
    ('Studia', '#6366f1', null, 5),
    ('Podróże', '#0e7490', 'trip', 6),
    ('Inne', '#71717a', 'other', 7);

  insert into public.money_settings (user_id, default_account_id, renewals_from)
  select a.user_id, a.id, p_month
  from public.money_accounts as a
  where a.user_id = auth.uid() and a.kind = 'card';
end;
$$;

-- delete_money_category: ciało z 20261221100000_pieniadze.sql; celem nie może być też „Podróże”
create or replace function public.delete_money_category(p_id uuid, p_to uuid)
returns uuid[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_moved uuid[];
begin
  update public.money_categories as c set deleted_at = now()
  where c.id = p_id and c.deleted_at is null and c.system_key is null;
  if not found then
    raise exception 'category_not_deletable' using errcode = '22023';
  end if;
  -- Usuwana kategoria ma już deleted_at, więc nie może być własnym celem
  if not exists (
    select 1 from public.money_categories as c
    where c.id = p_to and c.deleted_at is null and coalesce(c.system_key, '') not in ('fixed', 'trip')
  ) then
    raise exception 'category_target' using errcode = '22023';
  end if;

  with moved as (
    update public.money_transactions as t set category_id = p_to where t.category_id = p_id returning t.id
  )
  select coalesce(array_agg(m.id), '{}'::uuid[]) into v_moved from moved as m;
  return v_moved;
end;
$$;

-- Trzy odczyty z 20261221100000_pieniadze.sql bez transakcji outside
create or replace function public.money_balances(p_at date)
returns table (account_id uuid, balance numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, a.start_amount + coalesce(sum(case
      when t.kind = 'transfer' and t.to_account_id = a.id then t.amount
      when t.kind in ('expense', 'transfer') then -t.amount
      else t.amount end), 0)
  from public.money_accounts as a
  left join public.money_transactions as t
    on a.id in (t.account_id, t.to_account_id) and t.deleted_at is null and not t.outside and t.date <= p_at
    and (t.date > a.start_date
      or (t.date = a.start_date and t.import_id is null and t.created_at > a.start_set_at))
  where a.user_id = (select auth.uid()) and a.deleted_at is null and a.start_date <= p_at
  group by a.id, a.start_amount;
$$;

create or replace function public.money_months()
returns table (month date, kind text, category_id uuid, total numeric, n int)
language sql
stable
security invoker
set search_path = ''
as $$
  select date_trunc('month', t.date::timestamp)::date, t.kind, t.category_id, sum(t.amount), count(*)::int
  from public.money_transactions as t
  where t.user_id = (select auth.uid()) and t.deleted_at is null and not t.outside
  group by 1, 2, 3;
$$;

-- remove_money_account nadal liczy też outside: konto, z którego zapłacono wyjazd, idzie do archiwum, a nie znika
create or replace function public.money_account_use()
returns table (account_id uuid, n int)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, count(*)::int
  from public.money_accounts as a
  join public.money_transactions as t on a.id in (t.account_id, t.to_account_id) and not t.outside
  where a.user_id = (select auth.uid())
  group by a.id;
$$;

-- Stałe zajęcia pominięte na czas wyjazdu ---------------------------------------------------------------------------------

-- Ręczna zmiana pominiętego wystąpienia (upsert z Kalendarza) jest już decyzją użytkownika, więc przestaje należeć do
-- wyjazdu i synchronizacja jej nie rusza. Sama synchronizacja i podział serii tych kolumn nie zmieniają.
create function public.block_exception_taken_over()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.trip_id := null;
  return new;
end;
$$;
create trigger block_exception_taken_over
  before update of kind, new_start_local, new_duration_min, new_title on public.block_exceptions
  for each row when (new.trip_id is not null)
  execute function public.block_exception_taken_over();
revoke execute on function public.block_exception_taken_over() from public, anon, authenticated;

-- Dziś w strefie profilu dowolnego użytkownika. Jak project_now, ale bez pg_timezone_names (wolne, a to idzie przy zapisie
-- każdej serii): zła strefa w profilu nie może zablokować zapisu bloku.
create function public.trip_today(p_user uuid)
returns date
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  return (now() at time zone coalesce((select p.timezone from public.profiles as p where p.user_id = p_user), 'UTC'))::date;
exception when invalid_parameter_value then
  return (now() at time zone 'UTC')::date;
end;
$$;

-- Ustawia odwołania z trip_id od dziś (strefa profilu) dokładnie na zbiór pomijanych wystąpień serii i szablonów.
-- Minionych dni nie rusza. Użytkownik jest parametrem, bo wyzwalacze działają też bez auth.uid(); wywołana przez
-- zalogowanego dla cudzego id nic nie zrobi (RLS).
create function public.sync_trip_skips(p_user uuid default auth.uid())
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.trip_today(p_user);
begin
  -- Bez trwającego i przyszłego wyjazdu (także w Koszu) i bez pozostałych po nim pominięć nie ma czego liczyć
  if not exists (select 1 from public.trips as t where t.user_id = p_user and t.end_date >= v_today)
    and not exists (
      select 1 from public.block_exceptions as e
      where e.user_id = p_user and e.occurrence_date >= v_today and e.trip_id is not null
    )
    and not exists (
      select 1 from public.template_skips as s where s.user_id = p_user and s.date >= v_today and s.trip_id is not null
    ) then
    return;
  end if;
  -- Dwa równoległe zapisy liczą się po kolei, drugi widzi już pierwszy
  perform pg_advisory_xact_lock(hashtextextended('rhytm.trip_skips.' || p_user::text, 0));

  with legs as (
    select b.trip_id, b.date as day, b.start_min as dep, b.end_min as arr
    from public.trip_bookings as b
    where b.user_id = p_user and b.kind = 'flight' and b.deleted_at is null and b.date is not null
    union all
    select b.trip_id, b.date2, b.start2, b.end2
    from public.trip_bookings as b
    where b.user_id = p_user and b.kind = 'flight' and b.deleted_at is null and b.date2 is not null
  ),
  trip as (
    select t.id, t.start_date, t.end_date, t.restored,
      array(select lower(btrim(k.name)) from unnest(t.keep) as k (name)) as keep,
      -- Pierwszy wylot w dniu wyjazdu; null = bez godziny, więc cały dzień pominięty
      (select l.dep from legs as l where l.trip_id = t.id and l.day = t.start_date order by l.dep nulls first limit 1) as departure,
      -- Ostatnie lądowanie, o ile wypada w dniu powrotu. Jedyny lot jednodniowego wyjazdu to wylot, nie powrót.
      (select case when l.day + (l.dep is not null and l.arr < l.dep)::int = t.end_date then l.arr end
       from legs as l
       where l.trip_id = t.id
         and (t.start_date < t.end_date or (select count(*) from legs as x where x.trip_id = t.id) > 1)
       order by l.day desc, l.dep desc nulls first limit 1) as landing
    from public.trips as t
    where t.user_id = p_user and t.deleted_at is null and t.end_date >= v_today
  ),
  -- Dni tygodnia jak w src/features/calendar/occurrences.ts (1 = pn … 7 = nd); długość szablonu jak estimateMinutes
  activity as (
    select 'b' as kind, b.id, lower(btrim(b.title)) as name, b.start_local::date as first_day,
      case when jsonb_typeof(b.recurrence -> 'until') = 'string'
          and pg_catalog.pg_input_is_valid(b.recurrence ->> 'until', 'date')
        then (b.recurrence ->> 'until')::date else 'infinity'::date end as last_day,
      case b.recurrence ->> 'freq'
        when 'daily' then '[1, 2, 3, 4, 5, 6, 7]'::jsonb
        when 'weekdays' then '[1, 2, 3, 4, 5]'::jsonb
        when 'weekly' then jsonb_build_array(extract(isodow from b.start_local)::int)
        else coalesce(b.recurrence -> 'byWeekday', '[]'::jsonb) end as days,
      extract(epoch from b.start_local::time) / 60 as start_min,
      extract(epoch from b.start_local::time) / 60 + b.duration_min as end_min
    from public.blocks as b
    where b.user_id = p_user and b.recurrence is not null
    union all
    select 't', w.id, lower(btrim(w.name)), w.plan_since, 'infinity'::date, to_jsonb(w.weekdays),
      extract(epoch from w.start_time) / 60,
      extract(epoch from w.start_time) / 60 + coalesce(
        (select round(5 + sum(i.sets_count * (0.75 + i.rest_s / 60.0)))
         from public.workout_template_items as i where i.template_id = w.id), 60)
    from public.workout_templates as w
    where w.user_id = p_user
  ),
  wanted as materialized (
    select distinct on (a.kind, a.id, d.day) a.kind, a.id, d.day, t.id as trip_id
    from trip as t
    cross join lateral (
      select g.ts::date as day
      from generate_series(greatest(t.start_date, v_today)::timestamp, t.end_date::timestamp, interval '1 day') as g (ts)
    ) as d
    join activity as a
      on d.day between a.first_day and a.last_day and a.days @> to_jsonb(extract(isodow from d.day)::int)
    where a.name <> all (t.keep)
      and a.kind || ':' || a.id || ':' || to_char(d.day, 'YYYY-MM-DD') <> all (t.restored)
      and not coalesce(d.day = t.start_date and a.end_min <= t.departure - 120, false)
      and not coalesce(d.day = t.end_date and a.start_min >= t.landing, false)
      -- Już rozliczone i szablon z treningiem na ten dzień zostają
      and not exists (
        select 1 from public.block_statuses as s
        where a.kind = 'b' and s.block_id = a.id and s.occurrence_date = d.day and s.status is not null
      )
      and not exists (
        select 1 from public.sport_sessions as s where a.kind = 't' and s.template_id = a.id and s.template_date = d.day
      )
    order by a.kind, a.id, d.day, t.start_date, t.id
  ),
  gone_blocks as (
    delete from public.block_exceptions as e
    where e.user_id = p_user and e.trip_id is not null and e.occurrence_date >= v_today
      and not exists (
        select 1 from wanted as w where w.kind = 'b' and w.id = e.block_id and w.day = e.occurrence_date
      )
  ),
  gone_templates as (
    delete from public.template_skips as s
    where s.user_id = p_user and s.trip_id is not null and s.date >= v_today
      and not exists (select 1 from wanted as w where w.kind = 't' and w.id = s.template_id and w.day = s.date)
  ),
  skipped_blocks as (
    -- Istniejący wyjątek zostaje; pominięcie może tylko zmienić wyjazd (dwa nakładające się)
    insert into public.block_exceptions as e (block_id, user_id, occurrence_date, kind, trip_id)
    select w.id, p_user, w.day, 'cancelled', w.trip_id from wanted as w where w.kind = 'b'
    on conflict (block_id, occurrence_date) do update set trip_id = excluded.trip_id where e.trip_id <> excluded.trip_id
  )
  insert into public.template_skips as s (template_id, user_id, date, trip_id)
  select w.id, p_user, w.day, w.trip_id from wanted as w where w.kind = 't'
  on conflict (template_id, date) do update set trip_id = excluded.trip_id where s.trip_id <> excluded.trip_id;
end;
$$;

-- Definer: przy kasowaniu konta i w zadaniach serwera rola zapisu nie musi mieć praw do tych tabel. Użytkownik z wiersza.
create function public.trip_skips_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_trip_skips(case when tg_op = 'DELETE' then old.user_id else new.user_id end);
  return null;
end;
$$;
revoke execute on function public.trip_skips_changed() from public, anon, authenticated;

-- Dopiero na końcu transakcji: podział serii i zapis projektu same przenoszą wyjątki na nowy blok, a pominięcia
-- wstawione w połowie tej pracy złamałyby klucz (block_id, occurrence_date).
create constraint trigger trips_skips_added
  after insert or delete on public.trips deferrable initially deferred
  for each row execute function public.trip_skips_changed();
create constraint trigger trips_skips_changed
  after update on public.trips deferrable initially deferred
  for each row when (
    (old.start_date, old.end_date, old.keep, old.restored, old.deleted_at)
      is distinct from (new.start_date, new.end_date, new.keep, new.restored, new.deleted_at)
  ) execute function public.trip_skips_changed();
create constraint trigger trip_bookings_skips_added
  after insert on public.trip_bookings deferrable initially deferred
  for each row when (new.kind = 'flight') execute function public.trip_skips_changed();
create constraint trigger trip_bookings_skips_removed
  after delete on public.trip_bookings deferrable initially deferred
  for each row when (old.kind = 'flight') execute function public.trip_skips_changed();
create constraint trigger trip_bookings_skips_changed
  after update on public.trip_bookings deferrable initially deferred
  for each row when (
    (old.kind = 'flight' or new.kind = 'flight')
    and (old.kind, old.date, old.start_min, old.end_min, old.date2, old.start2, old.end2, old.deleted_at)
      is distinct from (new.kind, new.date, new.start_min, new.end_min, new.date2, new.start2, new.end2, new.deleted_at)
  ) execute function public.trip_skips_changed();
create constraint trigger blocks_trip_skips_added
  after insert on public.blocks deferrable initially deferred
  for each row when (new.recurrence is not null) execute function public.trip_skips_changed();
create constraint trigger blocks_trip_skips_changed
  after update on public.blocks deferrable initially deferred
  for each row when (
    (old.recurrence is not null or new.recurrence is not null)
    and (old.recurrence, old.start_local, old.duration_min, old.title)
      is distinct from (new.recurrence, new.start_local, new.duration_min, new.title)
  ) execute function public.trip_skips_changed();
create constraint trigger workout_templates_trip_skips_added
  after insert on public.workout_templates deferrable initially deferred
  for each row execute function public.trip_skips_changed();
create constraint trigger workout_templates_trip_skips_changed
  after update on public.workout_templates deferrable initially deferred
  for each row when (
    (old.weekdays, old.start_time, old.name, old.plan_since)
      is distinct from (new.weekdays, new.start_time, new.name, new.plan_since)
  ) execute function public.trip_skips_changed();

-- Trwałe usunięcie wyjazdu: przyszłe pominięcia wracają do planu, a płatności spoza Pieniędzy nie mają już gdzie być
create function public.trip_gone()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.trip_today(old.user_id);
begin
  delete from public.block_exceptions as e where e.trip_id = old.id and e.occurrence_date >= v_today;
  delete from public.template_skips as s where s.trip_id = old.id and s.date >= v_today;
  delete from public.money_transactions as t where t.trip_id = old.id and t.outside;
  return old;
end;
$$;
create trigger trip_gone before delete on public.trips
  for each row execute function public.trip_gone();
revoke execute on function public.trip_gone() from public, anon, authenticated;

-- Rezerwacja przywrócona z Kosza wraca z zapłatami usuniętymi razem z nią
create function public.trip_booking_back()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.money_transactions as t set deleted_at = null
  where t.booking_id = new.id and t.deleted_at = old.deleted_at;
  return null;
end;
$$;
create trigger trip_booking_back after update of deleted_at on public.trip_bookings
  for each row when (old.deleted_at is not null and new.deleted_at is null)
  execute function public.trip_booking_back();
revoke execute on function public.trip_booking_back() from public, anon, authenticated;

-- Seria podzielona od p_from: wystąpienia przywrócone w wyjazdach zostają przywrócone także pod id nowej serii. Stare
-- klucze zostają, bo cofnięcie podziału oddaje starą serię.
create function public.copy_restored(p_old uuid, p_new uuid, p_from date)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.trips as t
  set restored = t.restored || k.klucze
  from (
    select x.id, array_agg('b:' || p_new || ':' || right(r.klucz, 10)) as klucze
    from public.trips as x
    cross join lateral unnest(x.restored) as r (klucz)
    where starts_with(r.klucz, 'b:' || p_old || ':') and right(r.klucz, 10) >= to_char(p_from, 'YYYY-MM-DD')
    group by x.id
  ) as k
  where t.id = k.id;
$$;
revoke execute on function public.copy_restored(uuid, uuid, date) from public, anon;
grant execute on function public.copy_restored(uuid, uuid, date) to authenticated;

-- split_block_series: ciało z 20261223100000_projekty.sql plus copy_restored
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
  perform public.copy_restored(p_block_id, v_new_id, p_from);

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

-- restore_blocks: ciało z 20261223100000_projekty.sql; wyjazd z migawki mógł zniknąć na stałe
create or replace function public.restore_blocks(p_items jsonb)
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
    -- Wyjazd usunięty na stałe po zrobieniu migawki: minione pominięcia są zwykłymi odwołaniami, przyszłych już nie ma
    insert into public.block_exceptions (
      block_id, user_id, occurrence_date, kind, new_start_local, new_duration_min, new_title, trip_id
    )
    select e.block_id, e.user_id, e.occurrence_date, e.kind, e.new_start_local, e.new_duration_min, e.new_title, t.id
    from jsonb_populate_recordset(null::public.block_exceptions, v_item -> 'exceptions') as e
    left join public.trips as t on t.id = e.trip_id
    where e.trip_id is null or t.id is not null or e.occurrence_date < public.trip_today(auth.uid());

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

-- Bloki projektów i kursów w dniach wyjazdu. Ciała z 20261223100000_projekty.sql; jedyna zmiana: pominięcie wyjazdu
-- (trip_id) to nie odwołanie użytkownika, więc po usunięciu wyjazdu nie może zostać ani zgubić prawdziwego odwołania.
create or replace function public.end_future_blocks(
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
        where e.block_id = v_block.id and e.occurrence_date = d.dt and e.kind = 'cancelled' and e.trip_id is null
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

create or replace function public.save_project(p_id uuid, p_expected timestamptz, p_change jsonb)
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
      perform public.copy_restored((v_item ->> 'from')::uuid, v_new_id, v_start::date);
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
          where e.value ->> 'kind' = 'cancelled' and e.value ->> 'trip_id' is null
            and (e.value ->> 'occurrence_date')::date = d.dt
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

-- Wyjazd ------------------------------------------------------------------------------------------------------------------

-- Wyjazd ze wszystkim, także z Koszem: {trip, points, bookings, items, payments}; null = nie ma takiego wyjazdu
create function public.trip_snapshot(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'trip', to_jsonb(t),
    'points', (select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at, p.id), '[]'::jsonb)
      from public.trip_points as p where p.trip_id = t.id),
    'bookings', (select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at, b.id), '[]'::jsonb)
      from public.trip_bookings as b where b.trip_id = t.id),
    'items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.position, i.id), '[]'::jsonb)
      from public.trip_items as i where i.trip_id = t.id),
    'payments', (select coalesce(jsonb_agg(to_jsonb(m) order by m.date, m.created_at, m.id), '[]'::jsonb)
      from public.money_transactions as m where m.trip_id = t.id)
  )
  from public.trips as t where t.id = p_id;
$$;

-- „Cofnij” na stronie wyjazdu: dokładnie stan z trip_snapshot. Punkty, rezerwacje i rzeczy dodane później znikają na
-- stałe, płatności dodane później są usuwane miękko. Płatność odpięta w międzyczasie od wyjazdu zostaje, gdzie jest.
create function public.trip_restore(p_snapshot jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_snapshot #>> '{trip,id}')::uuid;
begin
  perform 1 from public.trips as t where t.id = v_id and t.user_id = auth.uid() for update;
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;
  -- Tylko wiersze tego wyjazdu, a płatności tylko przy jego rezerwacjach
  if exists (
      select 1
      from jsonb_array_elements(
        (p_snapshot -> 'points') || (p_snapshot -> 'bookings') || (p_snapshot -> 'items') || (p_snapshot -> 'payments')
      ) as r (value)
      where (r.value ->> 'trip_id')::uuid is distinct from v_id or (r.value ->> 'user_id')::uuid is distinct from auth.uid()
    )
    or exists (
      select 1 from jsonb_array_elements(p_snapshot -> 'payments') as m (value)
      where m.value ->> 'booking_id' is not null
        and not exists (
          select 1 from jsonb_array_elements(p_snapshot -> 'bookings') as b (value)
          where b.value ->> 'id' = m.value ->> 'booking_id'
        )
    ) then
    raise exception 'snapshot_invalid' using errcode = '22023';
  end if;

  update public.trips as t
  set title = o.title, country = o.country, route = o.route, lat = o.lat, lon = o.lon, tz = o.tz,
      start_date = o.start_date, end_date = o.end_date, people = o.people, budget = o.budget,
      stay = o.stay, stay_address = o.stay_address, stay_lat = o.stay_lat, stay_lon = o.stay_lon,
      template = o.template, color = o.color, in_calendar = o.in_calendar, in_money = o.in_money,
      keep = o.keep, restored = o.restored, packing_seen = o.packing_seen, deleted_at = o.deleted_at
  from jsonb_populate_record(null::public.trips, p_snapshot -> 'trip') as o
  where t.id = v_id;

  update public.money_transactions as t set deleted_at = now()
  where t.trip_id = v_id and t.deleted_at is null
    and not exists (
      select 1 from jsonb_array_elements(p_snapshot -> 'payments') as m (value) where (m.value ->> 'id')::uuid = t.id
    );

  delete from public.trip_points as p where p.trip_id = v_id;
  insert into public.trip_points
  select o.* from jsonb_populate_recordset(null::public.trip_points, p_snapshot -> 'points') as o;
  delete from public.trip_items as i where i.trip_id = v_id;
  insert into public.trip_items
  select o.* from jsonb_populate_recordset(null::public.trip_items, p_snapshot -> 'items') as o;
  -- Usunięcie odpina płatności od rezerwacji; niżej dostają ją z powrotem
  delete from public.trip_bookings as b where b.trip_id = v_id;
  insert into public.trip_bookings
  select o.* from jsonb_populate_recordset(null::public.trip_bookings, p_snapshot -> 'bookings') as o;

  update public.money_transactions as t
  set kind = o.kind, date = o.date, description = o.description, amount = o.amount, category_id = o.category_id,
      income_other = o.income_other, account_id = o.account_id, to_account_id = o.to_account_id,
      booking_id = o.booking_id, outside = o.outside, deleted_at = o.deleted_at
  from jsonb_populate_recordset(null::public.money_transactions, p_snapshot -> 'payments') as o
  where t.id = o.id and t.trip_id = v_id;
end;
$$;

-- Nowy wyjazd. p: pola trips (bez klucza albo null = wartość domyślna), items: [{grp, title}] z szablonu, one_off:
-- [{id, action: 'move' | 'delete'}] dla bloków jednorazowych w dniach wyjazdu od dziś (move = dzień po powrocie, ta sama
-- godzina). Blok, który w międzyczasie zniknął, zmienił dzień albo dostał decyzję, zostaje. Zwraca {id, undo}.
create function public.create_trip(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trip public.trips%rowtype;
  v_item jsonb;
  v_block public.blocks%rowtype;
  v_blocks jsonb := '[]'::jsonb;
  v_start timestamp;
begin
  v_trip := jsonb_populate_record(null::public.trips,
    '{"country": "", "route": "", "people": 1, "stay": "", "stay_address": "", "color": "#c2410c", "in_calendar": true,
      "in_money": true, "keep": [], "restored": [], "packing_seen": false}'::jsonb
    || jsonb_strip_nulls(p)
    || jsonb_build_object('id', gen_random_uuid(), 'user_id', auth.uid(), 'created_at', now(), 'deleted_at', null));
  insert into public.trips select v_trip.*;

  insert into public.trip_items (trip_id, grp, title, from_template, position)
  select v_trip.id, i.value ->> 'grp', i.value ->> 'title', true, i.nr
  from jsonb_array_elements(p -> 'items') with ordinality as i (value, nr)
  on conflict (trip_id, lower(btrim(title))) do nothing;

  for v_item in select i.value from jsonb_array_elements(p -> 'one_off') as i (value)
  loop
    if coalesce(v_item ->> 'action', '') not in ('move', 'delete') then
      raise exception 'unknown_one_off' using errcode = '22023';
    end if;
    select b.* into v_block from public.blocks as b
    where b.id = (v_item ->> 'id')::uuid and b.user_id = auth.uid() and b.recurrence is null
      and b.start_local::date between greatest(v_trip.start_date, public.trip_today(auth.uid())) and v_trip.end_date
      and not exists (select 1 from public.block_statuses as s where s.block_id = b.id and s.status is not null)
    for update of b;
    continue when not found;
    v_blocks := v_blocks || jsonb_build_array(public.block_snapshot(v_block.id));

    if v_item ->> 'action' = 'delete' then
      delete from public.blocks as b where b.id = v_block.id;
    else
      v_start := v_trip.end_date + 1 + v_block.start_local::time;
      update public.blocks as b set start_local = v_start, updated_at = now() where b.id = v_block.id;
      delete from public.block_exceptions as e where e.block_id = v_block.id;
      update public.tasks as t set occurrence_date = v_start::date, due_date = v_start::date
      where t.block_id = v_block.id and t.occurrence_date = v_block.start_local::date;
      update public.block_statuses as s set occurrence_date = v_start::date
      where s.block_id = v_block.id and s.occurrence_date = v_block.start_local::date;
    end if;
  end loop;

  return jsonb_build_object('id', v_trip.id, 'undo', jsonb_build_object('id', v_trip.id, 'blocks', v_blocks));
end;
$$;

-- p_undo z create_trip: wyjazd znika na stałe, bloki jednorazowe wracają
create function public.undo_create_trip(p_undo jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_undo ->> 'id')::uuid;
begin
  update public.money_transactions as t set deleted_at = now() where t.trip_id = v_id and t.deleted_at is null;
  delete from public.trips as t where t.id = v_id and t.user_id = auth.uid();
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;
  perform public.restore_blocks(p_undo -> 'blocks');
end;
$$;

-- Zmiana wyjazdu. p: zmieniane pola trips (bez klucza = bez zmian). Skrócenie z punktami poza zakresem wymaga w p
-- "drop_points": true, wtedy te punkty idą do Kosza. p_items: [{grp, title}] nowego szablonu albo null (bez zmian).
create function public.update_trip(p_id uuid, p jsonb, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.trips%rowtype;
  v_new public.trips%rowtype;
  v_days int;
begin
  select t.* into v_old from public.trips as t
  where t.id = p_id and t.user_id = auth.uid() and t.deleted_at is null for update;
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;
  v_new := jsonb_populate_record(v_old, p - array['id', 'user_id', 'created_at', 'deleted_at']);

  v_days := v_new.end_date - v_new.start_date + 1;
  if exists (select 1 from public.trip_points as x where x.trip_id = p_id and x.deleted_at is null and x.day > v_days) then
    if (p ->> 'drop_points')::boolean is not true then
      raise exception 'points_out_of_range' using errcode = '22023';
    end if;
    update public.trip_points as x set deleted_at = now()
    where x.trip_id = p_id and x.deleted_at is null and x.day > v_days;
  end if;

  update public.trips as t
  set title = v_new.title, country = v_new.country, route = v_new.route, lat = v_new.lat, lon = v_new.lon, tz = v_new.tz,
      start_date = v_new.start_date, end_date = v_new.end_date, people = v_new.people, budget = v_new.budget,
      stay = v_new.stay, stay_address = v_new.stay_address, stay_lat = v_new.stay_lat, stay_lon = v_new.stay_lon,
      template = v_new.template, color = v_new.color, in_calendar = v_new.in_calendar, in_money = v_new.in_money,
      keep = v_new.keep, restored = v_new.restored, packing_seen = v_new.packing_seen
  where t.id = p_id;

  -- Inny szablon: własne i odhaczone zostają
  if jsonb_typeof(p_items) = 'array' then
    delete from public.trip_items as i where i.trip_id = p_id and i.from_template and not i.done;
    insert into public.trip_items (trip_id, grp, title, from_template, position)
    select p_id, n.value ->> 'grp', n.value ->> 'title', true,
      n.nr + (select coalesce(max(i.position), 0) from public.trip_items as i where i.trip_id = p_id)
    from jsonb_array_elements(p_items) with ordinality as n (value, nr)
    on conflict (trip_id, lower(btrim(title))) do nothing;
  end if;

  if v_new.in_money <> v_old.in_money then
    update public.money_transactions as t set outside = not v_new.in_money where t.trip_id = p_id;
  end if;
end;
$$;

-- Wyjazd do Kosza. p_payments: 'keep' albo null = zapłaty zostają w Pieniądzach, 'remove' = znikają z wyjazdem i z nim
-- wracają. Płatności wyjazdu „poza Pieniędzmi” nie mają gdzie zostać, więc idą z nim zawsze.
create function public.delete_trip(p_id uuid, p_payments text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_in_money boolean;
begin
  if p_payments not in ('keep', 'remove') then
    raise exception 'unknown_payments' using errcode = '22023';
  end if;
  update public.trips as t set deleted_at = now()
  where t.id = p_id and t.user_id = auth.uid() and t.deleted_at is null
  returning t.in_money into v_in_money;
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;
  if p_payments = 'remove' or not v_in_money then
    update public.money_transactions as t set deleted_at = now() where t.trip_id = p_id and t.deleted_at is null;
  end if;
  -- Minione pominięte zostają zwykłymi odwołaniami, przyszłe zdejmie sync_trip_skips
  update public.block_exceptions as e set trip_id = null
  where e.trip_id = p_id and e.occurrence_date < public.trip_today(auth.uid());
  update public.template_skips as s set trip_id = null
  where s.trip_id = p_id and s.date < public.trip_today(auth.uid());
end;
$$;

create function public.restore_trip(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_at timestamptz;
begin
  select t.deleted_at into v_at from public.trips as t
  where t.id = p_id and t.user_id = auth.uid() and t.deleted_at is not null for update;
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;
  update public.trips as t set deleted_at = null where t.id = p_id;
  update public.money_transactions as t set deleted_at = null where t.trip_id = p_id and t.deleted_at = v_at;
end;
$$;

-- Rezerwacja razem z wpłatami. Id nowej może nadać przeglądarka: ponowiony zapis zmienia wtedy tę samą. payments to pełna lista [{id?, amount, date, account_id, description}]:
-- z id zmieniane, bez id dopisywane, nieobecne usuwane; zwrot ma minus. Bez klucza payments wpłat nie rusza.
-- add: [{id?, amount albo up_to, ...}] tylko dopisuje (powtórzone id poprawia wpis); up_to = brakuje do tej sumy wpłat.
-- Bez account_id = konto domyślne, bez description = nazwa rezerwacji. Zwraca id.
create function public.save_trip_booking(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_booking public.trip_bookings%rowtype;
  v_in_money boolean;
  v_payments jsonb := case when jsonb_typeof(p -> 'payments') = 'array' then p -> 'payments' end;
  v_add jsonb := case when jsonb_typeof(p -> 'add') = 'array' then p -> 'add' else '[]'::jsonb end;
  v_new boolean;
  v_pay jsonb;
  v_amount numeric;
begin
  select b.* into v_booking from public.trip_bookings as b
  where b.id = (p ->> 'id')::uuid and b.user_id = auth.uid() for update;
  v_new := not found;
  if not v_new then
    if v_booking.deleted_at is not null or v_booking.trip_id <> (p ->> 'trip_id')::uuid then
      raise exception 'booking_not_found' using errcode = 'P0002';
    end if;
    v_booking := jsonb_populate_record(v_booking, p - array['id', 'user_id', 'trip_id', 'created_at', 'deleted_at']);
  elsif p ->> 'trip_id' is null then
    raise exception 'booking_not_found' using errcode = 'P0002';
  else
    v_booking := jsonb_populate_record(null::public.trip_bookings,
      '{"details": "", "code": "", "price": 0, "per": "group", "in_calendar": true}'::jsonb
      || jsonb_strip_nulls(p)
      || jsonb_build_object('id', coalesce((p ->> 'id')::uuid, gen_random_uuid()), 'user_id', auth.uid(), 'created_at', now(), 'deleted_at', null));
  end if;
  select t.in_money into v_in_money from public.trips as t
  where t.id = v_booking.trip_id and t.user_id = auth.uid() and t.deleted_at is null for update;
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;

  if v_new then
    insert into public.trip_bookings select v_booking.*;
  else
    update public.trip_bookings as b
    set kind = v_booking.kind, title = v_booking.title, details = v_booking.details, code = v_booking.code,
        price = v_booking.price, per = v_booking.per, date = v_booking.date, start_min = v_booking.start_min,
        end_min = v_booking.end_min, date2 = v_booking.date2, start2 = v_booking.start2, end2 = v_booking.end2,
        in_calendar = v_booking.in_calendar, due_date = v_booking.due_date
    where b.id = v_booking.id;
  end if;

  if v_payments is not null then
    update public.money_transactions as t set deleted_at = now()
    where t.booking_id = v_booking.id and t.deleted_at is null
      and not exists (
        select 1 from jsonb_array_elements(v_payments) as x (value) where (x.value ->> 'id')::uuid = t.id
      );
    for v_pay in select x.value from jsonb_array_elements(v_payments) as x (value) where x.value ->> 'id' is not null
    loop
      update public.money_transactions as t
      set date = coalesce((v_pay ->> 'date')::date, t.date), amount = coalesce((v_pay ->> 'amount')::numeric, t.amount),
          account_id = coalesce((v_pay ->> 'account_id')::uuid, t.account_id),
          description = coalesce(v_pay ->> 'description', t.description)
      where t.id = (v_pay ->> 'id')::uuid and t.booking_id = v_booking.id and t.deleted_at is null;
      if not found then
        raise exception 'payment_not_found' using errcode = 'P0002';
      end if;
    end loop;
    select v_add || coalesce(jsonb_agg(x.value), '[]'::jsonb) into v_add
    from jsonb_array_elements(v_payments) as x (value) where x.value ->> 'id' is null;
  end if;

  if jsonb_array_length(v_add) > 0 then
    -- Zapłacić można, zanim ktoś pierwszy raz otworzy Pieniądze
    perform public.ensure_money(date_trunc('month', public.project_now())::date);
  end if;
  for v_pay in select x.value from jsonb_array_elements(v_add) as x (value)
  loop
    v_amount := coalesce((v_pay ->> 'amount')::numeric, (v_pay ->> 'up_to')::numeric - (
      select coalesce(sum(t.amount), 0) from public.money_transactions as t
      where t.booking_id = v_booking.id and t.deleted_at is null and t.amount > 0
    ));
    -- Druga karta już to opłaciła
    continue when v_pay ? 'up_to' and v_amount <= 0;
    insert into public.money_transactions as t (
      id, kind, date, description, amount, category_id, account_id, trip_id, booking_id, outside
    )
    values (
      coalesce((v_pay ->> 'id')::uuid, gen_random_uuid()),
      'expense', (v_pay ->> 'date')::date, coalesce(v_pay ->> 'description', v_booking.title), v_amount,
      (select c.id from public.money_categories as c where c.user_id = auth.uid() and c.system_key = 'trip'),
      coalesce(
        (v_pay ->> 'account_id')::uuid,
        (select s.default_account_id from public.money_settings as s where s.user_id = auth.uid())
      ),
      v_booking.trip_id, v_booking.id, not v_in_money
    )
    on conflict (id) do update
    set date = excluded.date, amount = excluded.amount, account_id = excluded.account_id
    where t.booking_id = excluded.booking_id and t.deleted_at is null;
  end loop;

  -- Zwroty najwyżej do sumy wpłat; od razu, a nie na końcu transakcji, żeby komunikat wrócił z tego zapisu
  if (
    select sum(t.amount) from public.money_transactions as t where t.booking_id = v_booking.id and t.deleted_at is null
  ) < 0 then
    raise exception 'refund_too_big' using errcode = '22023';
  end if;
  return v_booking.id;
end;
$$;

-- Rezerwacja do Kosza. Zapłaty zostają i bez żywej rezerwacji są „Innymi wydatkami” wyjazdu (booking_id zostaje, więc po
-- przywróceniu znów są jej wpłatami); p_keep false = znikają z rezerwacją i wracają razem z nią (trip_booking_back).
create function public.delete_trip_booking(p_id uuid, p_keep boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.trip_bookings as b set deleted_at = now()
  where b.id = p_id and b.user_id = auth.uid() and b.deleted_at is null;
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0002';
  end if;
  if p_keep is false then
    update public.money_transactions as t set deleted_at = now() where t.booking_id = p_id and t.deleted_at is null;
  end if;
end;
$$;

revoke execute on function public.trip_today(uuid) from public, anon;
revoke execute on function public.sync_trip_skips(uuid) from public, anon;
revoke execute on function public.trip_snapshot(uuid) from public, anon;
revoke execute on function public.trip_restore(jsonb) from public, anon;
revoke execute on function public.create_trip(jsonb) from public, anon;
revoke execute on function public.undo_create_trip(jsonb) from public, anon;
revoke execute on function public.update_trip(uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.delete_trip(uuid, text) from public, anon;
revoke execute on function public.restore_trip(uuid) from public, anon;
revoke execute on function public.save_trip_booking(jsonb) from public, anon;
revoke execute on function public.delete_trip_booking(uuid, boolean) from public, anon;
grant execute on function public.trip_today(uuid) to authenticated;
grant execute on function public.sync_trip_skips(uuid) to authenticated;
grant execute on function public.trip_snapshot(uuid) to authenticated;
grant execute on function public.trip_restore(jsonb) to authenticated;
grant execute on function public.create_trip(jsonb) to authenticated;
grant execute on function public.undo_create_trip(jsonb) to authenticated;
grant execute on function public.update_trip(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.delete_trip(uuid, text) to authenticated;
grant execute on function public.restore_trip(uuid) to authenticated;
grant execute on function public.save_trip_booking(jsonb) to authenticated;
grant execute on function public.delete_trip_booking(uuid, boolean) to authenticated;

-- purge_trash: ciało z 20261225100000_odzywianie.sql plus Podróże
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
  -- Po transakcjach: usunięte razem z wyjazdem mają ten sam deleted_at
  delete from public.trip_points as p where p.deleted_at < now() - interval '30 days';
  delete from public.trip_bookings as b where b.deleted_at < now() - interval '30 days';
  delete from public.trips as t where t.deleted_at < now() - interval '30 days';
$$;
revoke execute on function public.purge_trash() from public, anon, authenticated;
