-- Ustawienia i Kosz (spec 2026-12-16): nowe rodzaje powiadomień, limity planu Free w modułach, Kosz dla nawyków i bloków.
-- Migracja nie usuwa danych. Uruchomić przed scaleniem: nowy kod czyta nowe kolumny i tabele, a stary działa po niej bez zmian
-- (nieznane rodzaje powiadomień stara trasa crona pomija).

-- 1. Ustawienia ---------------------------------------------------------------------------------------------------------

alter table public.profiles
  drop constraint profiles_calendar_block_min_check,
  add constraint profiles_calendar_block_min_check check (calendar_block_min in (30, 45, 60, 90)),
  drop constraint profiles_vault_lock_min_check,
  add constraint profiles_vault_lock_min_check check (vault_lock_min in (1, 5, 15, 30, 60)),
  drop constraint profiles_learn_goal_hours_check,
  add constraint profiles_learn_goal_hours_check check (learn_goal_hours between 1 and 40);

-- 2. Powiadomienia ------------------------------------------------------------------------------------------------------

alter table public.notification_settings
  add column today_enabled boolean not null default true,
  add column summary_enabled boolean not null default false,
  add column ask_enabled boolean not null default true,
  add column week_enabled boolean not null default false,
  add column limit_enabled boolean not null default true,
  add column risk_enabled boolean not null default true,
  add column meal_enabled boolean not null default true,
  add column flight_enabled boolean not null default true,
  add column checkin_enabled boolean not null default true,
  add column payment_enabled boolean not null default true,
  add column bedtime_enabled boolean not null default false;

alter table public.notifications
  drop constraint notifications_kind_check,
  add constraint notifications_kind_check check (kind in (
    'habit', 'block', 'renewal', 'sport', 'renewed', 'record', 'streak',
    'today', 'summary', 'ask', 'week', 'limit', 'risk', 'meal', 'flight', 'checkin', 'payment', 'bedtime'
  ));
alter table public.push_log
  drop constraint push_log_kind_check,
  add constraint push_log_kind_check check (kind in (
    'habit', 'block', 'renewal', 'sport', 'renewed', 'record', 'streak',
    'today', 'summary', 'ask', 'week', 'limit', 'risk', 'meal', 'flight', 'checkin', 'payment', 'bedtime'
  ));

-- „1 blok”, „3 bloki”, „12 bloków”
create function public.pl_count(p_n bigint, p_one text, p_few text, p_many text)
returns text
language sql
immutable
set search_path = ''
as $$
  select p_n || ' ' || case
    when p_n = 1 then p_one
    when p_n % 10 between 2 and 4 and p_n % 100 not between 12 and 14 then p_few
    else p_many
  end;
$$;

-- Wystąpienia bloków użytkownika, które zaczynają się w dniach p_from–p_to. Reguły serii i wyjątków jak w CTE `bloki`
-- funkcji claim_due_notifications i w src/features/calendar/occurrences.ts.
create function public.block_occurrences(p_user uuid, p_from date, p_to date)
returns table (block_id uuid, occurrence_date date, title text, start_ts timestamp, end_ts timestamp)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, d.day, coalesce(e.new_title, b.title), st.start_ts,
    st.start_ts + make_interval(mins => coalesce(e.new_duration_min, b.duration_min))
  from public.blocks as b
  cross join lateral (
    select g.ts::date as day from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g (ts)
    union
    -- dni przeniesione na ten zakres
    select x.occurrence_date from public.block_exceptions as x
    where x.block_id = b.id and x.kind = 'modified' and x.new_start_local::date between p_from and p_to
  ) as d
  left join public.block_exceptions as e on e.block_id = b.id and e.occurrence_date = d.day
  cross join lateral (
    select case when e.kind = 'modified' and e.new_start_local is not null then e.new_start_local
      else d.day + b.start_local::time end as start_ts
  ) as st
  where b.user_id = p_user
    and d.day >= b.start_local::date
    and d.day <= case
      when jsonb_typeof(b.recurrence) is distinct from 'object' then b.start_local::date
      when jsonb_typeof(b.recurrence -> 'until') = 'string'
        and pg_catalog.pg_input_is_valid(b.recurrence ->> 'until', 'date') then (b.recurrence ->> 'until')::date
      else date '9999-12-31'
    end
    and case
      when jsonb_typeof(b.recurrence) is distinct from 'object' then true
      when b.recurrence ->> 'freq' = 'daily' then true
      when b.recurrence ->> 'freq' = 'weekdays' then extract(isodow from d.day) <= 5
      when b.recurrence ->> 'freq' = 'weekly' then extract(isodow from d.day) = extract(isodow from b.start_local)
      when b.recurrence ->> 'freq' = 'custom'
        then coalesce(b.recurrence -> 'byWeekday', '[]'::jsonb) @> to_jsonb(extract(isodow from d.day)::int)
      else false
    end
    and e.kind is distinct from 'cancelled'
    and st.start_ts::date between p_from and p_to;
$$;

-- Powiadomienia z modułów. Dopisuje wpisy do `notifications`, a pushem wysyła je claim_due_notifications (CTE zdarzenia).
-- Okna mają 15 minut, a wpis jest jeden na (rodzaj, ref, dzień), więc kolejne minuty niczego nie dublują.
-- for_date to zawsze dzisiejszy dzień: dispatch_notifications czyści push_log po for_date, starsza data wysłałaby push drugi raz.
-- p_user: tylko jedno konto (testy); null = wszystkie.
create function public.add_module_notifications(p_now timestamptz, p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u record;
  v_day date;
  v_min int;
begin
  for u in
    select p.user_id, p.timezone, lt.local_ts, coalesce(p.week_start, 'mon') as week_start,
      coalesce(p.sleep_bedtime, time '23:00') as sleep_bedtime, coalesce(p.sleep_goal_min, 480) as sleep_goal_min,
      p.confirm_ask, p.evening_summary, p.evening_summary_min,
      case coalesce(p.currency, 'PLN') when 'PLN' then 'zł' when 'EUR' then '€' when 'USD' then '$' when 'GBP' then '£'
        else p.currency end as symbol,
      -- Brak wiersza ustawień = wartości domyślne kolumn
      coalesce(ns.today_enabled, true) as today_on, coalesce(ns.summary_enabled, false) as summary_on,
      coalesce(ns.ask_enabled, true) as ask_on, coalesce(ns.week_enabled, false) as week_on,
      coalesce(ns.limit_enabled, true) as limit_on, coalesce(ns.risk_enabled, true) as risk_on,
      coalesce(ns.meal_enabled, true) as meal_on, coalesce(ns.flight_enabled, true) as flight_on,
      coalesce(ns.checkin_enabled, true) as checkin_on, coalesce(ns.payment_enabled, true) as payment_on,
      coalesce(ns.bedtime_enabled, false) as bedtime_on
    from public.profiles as p
    cross join lateral (
      select case when p.timezone in (select tzn.name from pg_catalog.pg_timezone_names as tzn)
        then p_now at time zone p.timezone end as local_ts
    ) as lt
    left join public.notification_settings as ns on ns.user_id = p.user_id
    where p.deletion_requested_at is null and lt.local_ts is not null and (p_user is null or p.user_id = p_user)
  loop
    -- Błąd u jednego użytkownika nie zatrzymuje reszty
    begin
      v_day := u.local_ts::date;
      v_min := extract(hour from u.local_ts)::int * 60 + extract(minute from u.local_ts)::int;

      -- Plan dnia rano
      if u.today_on and v_min >= 450 and v_min < 465 then
        insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
        select u.user_id, 'today', u.user_id::text, v_day, 'Plan na dziś',
          concat_ws(' · ',
            case when x.bloki > 0 then public.pl_count(x.bloki, 'blok', 'bloki', 'bloków') end,
            case when x.nawyki > 0 then public.pl_count(x.nawyki, 'nawyk', 'nawyki', 'nawyków') end,
            case when x.posilki > 0 then public.pl_count(x.posilki, 'posiłek', 'posiłki', 'posiłków') end),
          '/dzis', p_now
        from (
          select
            (select count(*) from public.block_occurrences(u.user_id, v_day, v_day)) as bloki,
            (select count(*)
             from public.habits as h
             join lateral (
               select s.schedule_type, s.weekdays, s.times_per_week from public.habit_schedules as s
               where s.habit_id = h.id and s.valid_from <= v_day order by s.valid_from desc limit 1
             ) as sch on true
             where h.user_id = u.user_id and case sch.schedule_type
               when 'daily' then true
               when 'weekdays' then extract(isodow from v_day)::smallint = any (sch.weekdays)
               when 'times_per_week' then (
                 select count(*) from public.habit_checks as c
                 where c.habit_id = h.id and c.date < v_day
                   and c.date >= v_day - (case when u.week_start = 'sun' then extract(isodow from v_day)::int % 7
                                               else extract(isodow from v_day)::int - 1 end)
               ) < sch.times_per_week
               else false end) as nawyki,
            (select count(distinct f.meal) from public.food_entries as f
             where f.user_id = u.user_id and f.date = v_day and f.status = 'plan') as posilki
        ) as x
        where x.bloki + x.nawyki + x.posilki > 0
        on conflict (kind, ref, for_date) do nothing;
      end if;

      -- Podsumowanie dnia o godzinie z Ustawień → Kalendarz
      if u.summary_on and u.evening_summary and v_min >= u.evening_summary_min and v_min < u.evening_summary_min + 15 then
        insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
        select u.user_id, 'summary', u.user_id::text, v_day, 'Podsumuj dzień',
          'Zrobione ' || x.zrobione || ' z ' || public.pl_count(x.razem, 'bloku', 'bloków', 'bloków')
            || case when x.czeka > 0 then ' · do potwierdzenia ' || x.czeka else '' end,
          '/dzis', p_now
        from (
          select count(*) as razem, count(*) filter (where s.status in ('done', 'partial')) as zrobione,
            count(*) filter (where s.status is null and o.end_ts <= u.local_ts) as czeka
          from public.block_occurrences(u.user_id, v_day, v_day) as o
          left join public.block_statuses as s on s.block_id = o.block_id and s.occurrence_date = o.occurrence_date
        ) as x
        where x.razem > 0
        on conflict (kind, ref, for_date) do nothing;
      end if;

      -- Jak poszło? Do 5 minut po końcu bloku bez decyzji; także wczorajsze, bo blok mógł przejść przez północ
      if u.ask_on and u.confirm_ask then
        insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
        select u.user_id, 'ask', o.block_id || ':' || o.occurrence_date, v_day, 'Jak poszło: ' || left(o.title, 120) || '?',
          to_char(o.start_ts, 'HH24:MI') || '–' || to_char(o.end_ts, 'HH24:MI') || ' · potwierdź na Dziś', '/dzis', p_now
        from public.block_occurrences(u.user_id, v_day - 1, v_day) as o
        left join public.block_statuses as s on s.block_id = o.block_id and s.occurrence_date = o.occurrence_date
        where o.end_ts <= u.local_ts and o.end_ts > u.local_ts - interval '5 minutes' and s.status is null
          -- To samo okno po północy ma już nowy for_date
          and not exists (
            select 1 from public.notifications as n
            where n.user_id = u.user_id and n.kind = 'ask' and n.ref = o.block_id || ':' || o.occurrence_date and n.for_date = v_day - 1)
        on conflict (kind, ref, for_date) do nothing;
      end if;

      -- Podsumowanie tygodnia: niedziela 19:00, ostatnie 7 dni
      if u.week_on and extract(isodow from v_day) = 7 and v_min >= 1140 and v_min < 1155 then
        insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
        select u.user_id, 'week', u.user_id::text, v_day,
          'Twój tydzień: ' || public.pl_count(x.ile, 'trening', 'treningi', 'treningów'),
          concat_ws(' · ',
            case when x.minuty > 0 then case when x.minuty >= 60 then x.minuty / 60 || ' h ' else '' end || x.minuty % 60 || ' min' end,
            case when x.km > 0 then replace(trim(trailing '.' from to_char(x.km, 'FM99990.9')), '.', ',') || ' km' end,
            case when x.kcal > 0 then x.kcal || ' kcal' end),
          '/sport', p_now
        from (
          select count(*) as ile,
            round(coalesce(sum(coalesce(r.duration_s, a.duration_s, extract(epoch from s.end_local - s.start_local))), 0) / 60)::int as minuty,
            round(coalesce(sum(coalesce(r.distance_km, a.distance_km)), 0)::numeric, 1) as km,
            coalesce(sum(coalesce(r.kcal, a.kcal, s.kcal)), 0)::int as kcal
          from public.sport_sessions as s
          left join public.runs as r on r.session_id = s.id
          left join public.activities as a on a.session_id = s.id
          where s.user_id = u.user_id and not s.draft and s.skipped_at is null
            and s.start_local >= v_day - 6 and s.start_local < v_day + 1
            and case when s.type = 'run' then r.duration_s is not null else s.completed end
        ) as x
        where x.ile > 0
        on conflict (kind, ref, for_date) do nothing;
      end if;

      -- Przekroczony limit miesiąca, raz na kategorię i miesiąc. Co kwadrans, bo liczy cały miesiąc.
      -- Limit obowiązuje od ostatniego wpisu nie późniejszego niż miesiąc; amount null = bez limitu (limitOn w money/model.ts).
      if u.limit_on and v_min % 15 = 0 then
        insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
        select u.user_id, 'limit', c.id || ':' || to_char(v_day, 'YYYY-MM'), v_day,
          'Limit przekroczony: ' || c.name,
          replace(to_char(w.suma, 'FM999,999,990'), ',', ' ') || ' z ' || replace(to_char(l.amount, 'FM999,999,990'), ',', ' ')
            || ' ' || u.symbol || ' w tym miesiącu',
          '/pieniadze', p_now
        from public.money_categories as c
        join lateral (
          select ml.amount from public.money_limits as ml
          where ml.category_id = c.id and ml.month <= date_trunc('month', v_day)::date
          order by ml.month desc limit 1
        ) as l on l.amount is not null
        join lateral (
          select coalesce(sum(t.amount), 0) as suma from public.money_transactions as t
          where t.user_id = u.user_id and t.category_id = c.id and t.kind = 'expense' and t.deleted_at is null and not t.outside
            and t.date >= date_trunc('month', v_day)::date and t.date <= v_day
        ) as w on w.suma > l.amount
        where c.user_id = u.user_id and c.deleted_at is null and c.system_key is distinct from 'trip'
          and not exists (
            select 1 from public.notifications as n
            where n.user_id = u.user_id and n.kind = 'limit' and n.ref = c.id || ':' || to_char(v_day, 'YYYY-MM'))
        on conflict (kind, ref, for_date) do nothing;
      end if;

      -- 9:00: zagrożone projekty i płatności za rezerwacje
      if v_min >= 540 and v_min < 555 then
        -- Warunek jak condition() w src/features/projects/model.ts: tempo z ostatnich dni i zapas poniżej 3 dni
        if u.risk_on then
          insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
          select u.user_id, 'risk', p.id::text, v_day,
            case when p.due_on < v_day then 'Projekt po terminie: ' else 'Projekt zagrożony: ' end || left(p.title, 120),
            'Do zrobienia: ' || public.pl_count(z.otwarte, 'zadanie', 'zadania', 'zadań') || ' · termin ' || to_char(p.due_on, 'DD.MM'),
            '/projekty/' || p.id, p_now
          from public.projects as p
          cross join lateral (select greatest(p.start_on, p.resumed_on) as od) as a
          cross join lateral (select greatest(1, least(14, case when a.od is null then 14 else greatest(0, v_day - a.od) end)) as dni) as s
          cross join lateral (
            select count(*) filter (where t.status <> 'done') as otwarte,
              count(*) filter (where t.done_on >= greatest(a.od, v_day - s.dni)) as zamkniete
            from public.project_tasks as t where t.project_id = p.id and t.deleted_at is null
          ) as z
          where p.user_id = u.user_id and p.deleted_at is null and p.status = 'wip' and p.due_on is not null and z.otwarte > 0
            and (
              p.due_on < v_day
              or (
                (a.od is null or v_day - a.od >= 7)
                and (z.zamkniete = 0 or p.due_on - (v_day + round(z.otwarte * s.dni / z.zamkniete::numeric)::int) < 3)
              )
            )
            and not exists (
              select 1 from public.notifications as n
              where n.user_id = u.user_id and n.kind = 'risk' and n.ref = p.id::text and n.for_date > v_day - 7 and n.for_date < v_day)
          on conflict (kind, ref, for_date) do nothing;
        end if;

        if u.payment_on then
          insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
          select u.user_id, 'payment', b.id::text, v_day, 'Jutro termin płatności: ' || left(b.title, 120),
            replace(to_char(x.zostalo, 'FM999,999,990'), ',', ' ') || ' ' || u.symbol || ' · ' || t.title,
            '/podroze/' || t.id, p_now
          from public.trip_bookings as b
          join public.trips as t on t.id = b.trip_id and t.deleted_at is null
          cross join lateral (
            select b.price * case when b.per = 'person' then t.people else 1 end - coalesce((
              select sum(m.amount) from public.money_transactions as m
              where m.booking_id = b.id and m.deleted_at is null and m.amount > 0), 0) as zostalo
          ) as x
          where b.user_id = u.user_id and b.deleted_at is null and b.due_date = v_day + 1 and x.zostalo > 0
          on conflict (kind, ref, for_date) do nothing;
        end if;
      end if;

      -- Posiłek z planu godzinę po jego porze (MEALS w src/features/food/model.ts)
      if u.meal_on then
        insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
        select u.user_id, 'meal', u.user_id || ':' || m.klucz, v_day, 'Odhacz ' || m.nazwa,
          left(string_agg(coalesce(r.name, p.name, 'Posiłek z planu'), ', ' order by f.position, f.created_at), 200),
          '/odzywianie', p_now
        from (values ('br', 'śniadanie', 480), ('lu', 'obiad', 810), ('sn', 'przekąskę', 1050), ('di', 'kolację', 1170))
          as m (klucz, nazwa, start_min)
        join public.food_entries as f on f.user_id = u.user_id and f.date = v_day and f.meal = m.klucz and f.status = 'plan'
        left join public.food_recipes as r on r.id = f.recipe_id
        left join public.food_products as p on p.id = f.product_id
        where v_min >= m.start_min + 60 and v_min < m.start_min + 75
        group by m.klucz, m.nazwa
        on conflict (kind, ref, for_date) do nothing;
      end if;

      -- Wylot (3 h przed) i odprawa (24 h przed). Godzina wylotu jest lokalna: tam w strefie profilu, z powrotem w strefie celu.
      if u.flight_on or u.checkin_on then
        insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
        select u.user_id, k.rodzaj, b.id || ':' || n_lot.nr, v_day,
          case when k.rodzaj = 'flight' then 'Wylot za 3 godziny: ' else 'Odprawa online: ' end || t.title,
          case when k.rodzaj = 'flight' then 'Start ' else 'Wylot jutro o ' end || to_char(n_lot.lokalnie, 'HH24:MI') || ' · ' || b.title,
          '/podroze/' || t.id, p_now
        from public.trip_bookings as b
        join public.trips as t on t.id = b.trip_id and t.deleted_at is null
        cross join lateral (
          values (1, b.date + make_interval(mins => b.start_min), u.timezone),
                 (2, b.date2 + make_interval(mins => b.start2), coalesce(t.tz, u.timezone))
        ) as n_lot (nr, lokalnie, strefa)
        cross join lateral (values ('flight', 3, u.flight_on), ('checkin', 24, u.checkin_on)) as k (rodzaj, godzin, wlaczone)
        cross join lateral (
          select n_lot.lokalnie at time zone case
            when n_lot.strefa in (select tzn.name from pg_catalog.pg_timezone_names as tzn) then n_lot.strefa else u.timezone end as chwila
        ) as w
        where b.user_id = u.user_id and b.kind = 'flight' and b.deleted_at is null and k.wlaczone
          -- Bez liczenia stref dla lotów spoza najbliższych dni
          and (b.date between v_day - 2 and v_day + 2 or b.date2 between v_day - 2 and v_day + 2)
          and n_lot.lokalnie is not null
          and p_now >= w.chwila - make_interval(hours => k.godzin)
          and p_now < w.chwila - make_interval(hours => k.godzin) + interval '15 minutes'
          -- To samo okno po północy ma już nowy for_date; lot przełożony na kolejny dzień przypomina się od nowa
          and not exists (
            select 1 from public.notifications as n
            where n.user_id = u.user_id and n.kind = k.rodzaj and n.ref = b.id || ':' || n_lot.nr and n.for_date = v_day - 1
              and n.created_at > p_now - interval '15 minutes')
        on conflict (kind, ref, for_date) do nothing;
      end if;

      -- Pora snu
      if u.bedtime_on and u.local_ts >= v_day + u.sleep_bedtime and u.local_ts < v_day + u.sleep_bedtime + interval '15 minutes' then
        insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
        values (u.user_id, 'bedtime', u.user_id::text, v_day, 'Pora się wyciszyć',
          'Cel snu: ' || u.sleep_goal_min / 60 || ' h'
            || case when u.sleep_goal_min % 60 > 0 then ' ' || u.sleep_goal_min % 60 || ' min' else '' end,
          '/nawyki', p_now)
        on conflict (kind, ref, for_date) do nothing;
      end if;
    exception when others then
      raise warning 'add_module_notifications: konto pominięte (%)', sqlstate;
    end;
  end loop;
end
$$;

revoke execute on function public.pl_count(bigint, text, text, text) from public, anon, authenticated;
revoke execute on function public.block_occurrences(uuid, date, date) from public, anon, authenticated;
revoke execute on function public.add_module_notifications(timestamptz, uuid) from public, anon, authenticated;

-- claim_due_notifications: ciało z 20261215100000_powiadomienia_nowe_rodzaje.sql. Zmiany: CTE zdarzenia obejmuje rodzaje
-- z add_module_notifications, a wylot i pora snu przychodzą także w cichą noc (push_zawsze).
create or replace function public.claim_due_notifications(p_now timestamptz, p_push boolean default true)
returns table (endpoint text, p256dh text, auth text, kind text, title text, body text, tag text, url text)
language sql
security definer
set search_path = ''
as $$
  with strefy as (
    -- Poprawne nazwy stref (lista liczona raz na wywołanie, używana dla profili i bloków)
    select tzn.name from pg_catalog.pg_timezone_names as tzn
  ),
  uzytkownicy as (
    -- Warunki wspólne użytkownika: konto nie czeka na usunięcie i strefa profilu poprawna.
    -- Cicha noc nie wpisuje do push_log (decyzja C12), więc push może wyjść, jeśli okno trwa po jej końcu.
    -- Brak wiersza notification_settings = wartości domyślne kolumn (te same literały co w migracjach:
    -- habits_enabled false, before_block_min 5, renewals_enabled true, renewal_days_before 1, renewal_hour 9,
    -- sport_enabled true, renewed_enabled false).
    select
      p.user_id,
      lt.local_ts,
      coalesce(p.week_start, 'mon') as week_start,
      coalesce(p.currency, 'PLN') as currency,
      coalesce(ns.habits_enabled, false) as habits_enabled,
      case when ns.user_id is null then 5 else ns.before_block_min end as before_block_min,
      coalesce(ns.renewals_enabled, true) as renewals_enabled,
      coalesce(ns.renewal_days_before, 1) as renewal_days_before,
      coalesce(ns.renewal_hour, 9) as renewal_hour,
      coalesce(ns.sport_enabled, true) as sport_enabled,
      coalesce(ns.renewed_enabled, false) as renewed_enabled,
      -- Push tylko z włączonym urządzeniem i poza cichą nocą; na listę w aplikacji trafia wszystko.
      -- quiet_from = quiet_to to pusty przedział = brak cichej nocy (UI nie pozwala zapisać równych godzin)
      p_push
        and exists (
          select 1 from public.push_subscriptions as ps
          where ps.user_id = p.user_id and ps.enabled) as push_zawsze,
      p_push
        and exists (
          select 1 from public.push_subscriptions as ps
          where ps.user_id = p.user_id and ps.enabled)
        and not (
          coalesce(ns.quiet_enabled, false)
          and ns.quiet_from <> ns.quiet_to
          and case
            -- zwykły przedział, np. 13:00–15:00
            when ns.quiet_from < ns.quiet_to
              then lt.local_ts::time >= ns.quiet_from and lt.local_ts::time < ns.quiet_to
            -- przez północ, np. 23:00–07:00
            else lt.local_ts::time >= ns.quiet_from or lt.local_ts::time < ns.quiet_to
          end) as push
    from public.profiles as p
    cross join lateral (
      select case when p.timezone in (select st.name from strefy as st)
        then p_now at time zone p.timezone
      end as local_ts
    ) as lt
    left join public.notification_settings as ns on ns.user_id = p.user_id
    where p.deletion_requested_at is null
      and lt.local_ts is not null
  ),
  nawyki as (
    -- Nawyki: lokalny czas profilu w [remind_at, remind_at + 15 min), liczone na znacznikach czasu od lokalnej
    -- północy dnia bieżącego. Okno nie przechodzi przez północ: przypomnienie o 23:50 wychodzi do 23:59, a po
    -- północy liczy się już nowy dzień (00:02 nie łapie wczorajszego 23:50). Harmonogram obowiązujący dziś = największe valid_from <= dziś
    -- (brak = nawyk jeszcze nie istnieje). Zaplanowany dziś: daily; weekdays → dzień ISO w weekdays;
    -- times_per_week → odhaczeń w bieżącym tygodniu (od profiles.week_start, jak src/features/habits/model.ts)
    -- mniej niż times_per_week. Nawyk odhaczony dziś nie dostaje przypomnienia.
    select
      u.user_id,
      'habit'::text as kind,
      h.id::text as ref,
      u.local_ts::date as for_date,
      'rhytm'::text as title,
      'Pora na: ' || h.name as body,
      'habit-' || h.id as tag,
      '/nawyki/' || h.id as url,
      u.push
    from uzytkownicy as u
    join public.habits as h on h.user_id = u.user_id
    join lateral (
      select s.schedule_type, s.weekdays, s.times_per_week
      from public.habit_schedules as s
      where s.habit_id = h.id and s.valid_from <= u.local_ts::date
      order by s.valid_from desc
      limit 1
    ) as sch on true
    cross join lateral (
      select u.local_ts::date - case
        when u.week_start = 'sun' then extract(isodow from u.local_ts)::int % 7
        else extract(isodow from u.local_ts)::int - 1
      end as week_start_day
    ) as tydzien
    where u.habits_enabled
      and h.remind_at is not null
      and u.local_ts >= u.local_ts::date + h.remind_at
      and u.local_ts < u.local_ts::date + h.remind_at + interval '15 minutes'
      and case sch.schedule_type
        when 'daily' then true
        when 'weekdays' then extract(isodow from u.local_ts)::smallint = any (sch.weekdays)
        when 'times_per_week' then (
          select count(*)
          from public.habit_checks as c
          where c.habit_id = h.id
            and c.date >= tydzien.week_start_day
            and c.date < tydzien.week_start_day + 7
        ) < sch.times_per_week
        else false
      end
      and not exists (
        select 1 from public.habit_checks as c
        where c.habit_id = h.id and c.date = u.local_ts::date)
  ),
  bloki_teraz as (
    -- Bloki z przypomnieniem użytkowników z włączonym „Start bloku”; czas lokalny w strefie bloku
    select
      u.user_id,
      u.push,
      u.before_block_min,
      b.id as block_id,
      b.title as block_title,
      b.start_local,
      b.duration_min,
      -- jsonb null traktujemy jak brak powtarzania (blok jednorazowy)
      case when jsonb_typeof(b.recurrence) = 'object' then b.recurrence end as recurrence,
      bt.block_ts
    from uzytkownicy as u
    join public.blocks as b on b.user_id = u.user_id
    cross join lateral (
      select case when b.timezone in (select st.name from strefy as st)
        then p_now at time zone b.timezone
      end as block_ts
    ) as bt
    where u.before_block_min is not null
      and b.remind
      and bt.block_ts is not null
      -- Bez skanowania historii co minutę (indeks blocks (user_id, start_local)): blok jednorazowy tylko z ostatnich
      -- 2 dni i później (zapas na strefy), seria z poprawnym until — tylko gdy until >= wczoraj (UTC)
      and (jsonb_typeof(b.recurrence) = 'object' or b.start_local >= (p_now at time zone 'UTC') - interval '2 days')
      and case
        when jsonb_typeof(b.recurrence -> 'until') = 'string'
          and pg_catalog.pg_input_is_valid(b.recurrence ->> 'until', 'date')
          then (b.recurrence ->> 'until')::date >= (p_now at time zone 'UTC')::date - 1
        else true
      end
  ),
  bloki_dni as (
    -- Kandydaci na wystąpienie: dziś i jutro w strefie bloku (blok o 00:03 przypominamy o 23:58 dnia wcześniej)
    -- oraz dni, których wystąpienie wyjątek „modified” przeniósł na dziś albo jutro
    select bt.*, d.occurrence_date
    from bloki_teraz as bt
    cross join lateral (
      select bt.block_ts::date + g.n as occurrence_date
      from generate_series(0, 1) as g (n)
      union
      select e.occurrence_date
      from public.block_exceptions as e
      where e.block_id = bt.block_id
        and e.kind = 'modified'
        and e.new_start_local is not null
        and e.new_start_local::date between bt.block_ts::date and bt.block_ts::date + 1
    ) as d
  ),
  bloki as (
    -- Start bloku: wystąpienie jak w src/features/calendar/occurrences.ts (start_local::date <= dzień <= until;
    -- jednorazowy tylko w dniu startu; daily; weekdays = pn–pt; weekly = ten sam dzień tygodnia co start;
    -- custom = byWeekday zawiera dzień ISO). Wyjątek cancelled pomija, modified podmienia start i tytuł.
    -- Należne, gdy start − before_block_min <= czas lokalny bloku < start − before_block_min + 5 min.
    select
      bd.user_id,
      'block'::text as kind,
      bd.block_id::text as ref,
      bd.occurrence_date as for_date,
      -- tytuł przycięty do 120 znaków (jak blocks.title; new_title wyjątku nie ma limitu w bazie)
      'Za ' || bd.before_block_min || ' min: ' || left(coalesce(e.new_title, bd.block_title), 120) as title,
      to_char(st.start_ts, 'HH24:MI') || '–'
        || to_char(st.start_ts + make_interval(mins => coalesce(e.new_duration_min, bd.duration_min)), 'HH24:MI') as body,
      'block-' || bd.block_id || '-' || bd.occurrence_date as tag,
      '/kalendarz?widok=dzien&data=' || st.start_ts::date as url,
      bd.push
    from bloki_dni as bd
    left join public.block_exceptions as e
      on e.block_id = bd.block_id and e.occurrence_date = bd.occurrence_date
    cross join lateral (
      select case
        when e.kind = 'modified' and e.new_start_local is not null then e.new_start_local
        else bd.occurrence_date + bd.start_local::time
      end as start_ts
    ) as st
    cross join lateral (
      -- Ostatni dzień serii: jednorazowy = dzień startu, seria = until (zła albo brak = bez końca)
      select case
        when bd.recurrence is null then bd.start_local::date
        when jsonb_typeof(bd.recurrence -> 'until') = 'string'
          and pg_catalog.pg_input_is_valid(bd.recurrence ->> 'until', 'date')
          then (bd.recurrence ->> 'until')::date
        else date '9999-12-31'
      end as last_day
    ) as koniec
    where bd.occurrence_date >= bd.start_local::date
      and bd.occurrence_date <= koniec.last_day
      and case
        when bd.recurrence is null then true
        when bd.recurrence ->> 'freq' = 'daily' then true
        when bd.recurrence ->> 'freq' = 'weekdays' then extract(isodow from bd.occurrence_date) <= 5
        when bd.recurrence ->> 'freq' = 'weekly'
          then extract(isodow from bd.occurrence_date) = extract(isodow from bd.start_local)
        when bd.recurrence ->> 'freq' = 'custom'
          then coalesce(bd.recurrence -> 'byWeekday', '[]'::jsonb) @> to_jsonb(extract(isodow from bd.occurrence_date)::int)
        else false
      end
      and e.kind is distinct from 'cancelled'
      and bd.block_ts >= st.start_ts - make_interval(mins => bd.before_block_min)
      and bd.block_ts < st.start_ts - make_interval(mins => bd.before_block_min) + interval '5 minutes'
  ),
  odnowienia_wiersze as (
    -- Odnowienia: lokalny czas profilu w [renewal_hour:00, renewal_hour:15), termin = dziś + renewal_days_before.
    -- Pola Data odnowienia jak w loadRenewals (src/features/calendar/load-calendar.ts): strona i blok nieusunięte,
    -- strona nie systemowa, wiersz nieusunięty, źródło widoczne w kalendarzu (show_in_calendar !== false).
    -- Dwa rodzaje na tych samych wierszach i w tym samym oknie: renewal (termin = dziś + renewal_days_before,
    -- przy renewals_enabled) i renewed (termin = dziś, przy renewed_enabled).
    select
      u.user_id,
      u.push,
      u.currency,
      rodzaj.kind,
      rodzaj.days as renewal_days_before,
      u.local_ts::date + rodzaj.days as due_date,
      p.id as page_id,
      f.id as field_id,
      f.block_id,
      f.config,
      r.id as row_id,
      r.values
    from uzytkownicy as u
    cross join lateral (
      values
        ('renewal'::text, u.renewal_days_before, u.renewals_enabled),
        ('renewed'::text, 0, u.renewed_enabled)
    ) as rodzaj (kind, days, enabled)
    join public.page_fields as f on f.user_id = u.user_id and f.type = 'renewal'
    join public.page_blocks as pb on pb.id = f.block_id and pb.deleted_at is null
    join public.pages as p on p.id = pb.page_id and p.user_id = u.user_id and p.deleted_at is null and p.template_key is distinct from 'passwords'
    join public.page_rows as r on r.block_id = f.block_id and r.deleted_at is null and r.remind
    where rodzaj.enabled
      and u.local_ts >= u.local_ts::date + make_interval(hours => u.renewal_hour)
      and u.local_ts < u.local_ts::date + make_interval(hours => u.renewal_hour) + interval '15 minutes'
      and f.config -> 'show_in_calendar' is distinct from 'false'::jsonb
  ),
  odnowienia as (
    -- Kotwica = wartość pola jako data ISO (zła → pomijana). Cykl jak rowCycle (src/features/pages/fields.ts):
    -- pole cycle_field_id typu recurring → cykl z jego wartości, potem jego default_cycle, potem 'month';
    -- bez takiego pola → config.cycle pola odnowienia, domyślnie 'month'. Aktywność jak rowActive: pole
    -- active_field_id typu checkbox → wartość true; brak takiego pola = aktywny. Termin D jest odnowieniem
    -- (jak addCycle), gdy k = różnica miesięcy D i kotwicy, k >= 0, k dzieli się przez krok (1 albo 12)
    -- i dzień(D) = least(dzień kotwicy, ostatni dzień miesiąca D).
    -- Odnowione: tytuł „Odnowiono: {nazwa}”, treść „Subskrypcje · {kwota}” (bez kwoty: „Subskrypcje”).
    select
      ow.user_id,
      ow.kind,
      ow.row_id || ':' || ow.field_id as ref,
      ow.due_date as for_date,
      case
        when ow.kind = 'renewed' then 'Odnowiono: ' || tytul.tekst
        when ow.renewal_days_before = 0 then 'Dziś odnowienie'
        when ow.renewal_days_before = 1 then 'Jutro odnowienie'
        else 'Odnowienie za ' || ow.renewal_days_before || ' dni'
      end as title,
      case when ow.kind = 'renewed' then 'Subskrypcje' else tytul.tekst end || coalesce(
        ' · ' || replace(to_char(kwota.amount, 'FM99999999990.00'), '.', ',') || ' ' || case ow.currency
          when 'PLN' then 'zł'
          when 'EUR' then '€'
          when 'USD' then '$'
          when 'GBP' then '£'
          else ow.currency
        end,
        '') as body,
      -- renewal ma dotychczasowy tag; renewed własny, żeby nie podmieniał pusha „Dziś odnowienie” na urządzeniu
      ow.kind || '-' || ow.row_id || ':' || ow.field_id as tag,
      '/strony/' || ow.page_id as url,
      ow.push
    from odnowienia_wiersze as ow
    cross join lateral (
      select case
        when jsonb_typeof(ow.values -> ow.field_id::text) = 'string'
          and (ow.values ->> ow.field_id::text) ~ '^\d{4}-\d{2}-\d{2}$'
          and pg_catalog.pg_input_is_valid(ow.values ->> ow.field_id::text, 'date')
          then (ow.values ->> ow.field_id::text)::date
      end as anchor
    ) as kotwica
    -- Pole Kwota cykliczna wskazane przez cycle_field_id (ten sam blok, typ recurring) i jego wartość
    left join lateral (
      select kf.id, kf.config, ow.values -> kf.id::text as v
      from public.page_fields as kf
      where kf.block_id = ow.block_id
        and kf.type = 'recurring'
        and kf.id::text = ow.config ->> 'cycle_field_id'
    ) as kf on true
    -- Pole Checkbox „Aktywna” wskazane przez active_field_id (ten sam blok, typ checkbox)
    left join lateral (
      select af.id
      from public.page_fields as af
      where af.block_id = ow.block_id
        and af.type = 'checkbox'
        and af.id::text = ow.config ->> 'active_field_id'
    ) as af on true
    -- Pole tytułowe bloku (pierwsze według pozycji)
    left join lateral (
      select tf.id, tf.config
      from public.page_fields as tf
      where tf.block_id = ow.block_id and tf.is_title
      order by tf.position
      limit 1
    ) as tf on true
    cross join lateral (
      select case
        when kf.id is not null then
          case
            when jsonb_typeof(kf.v) = 'object'
              and jsonb_typeof(kf.v -> 'amount') = 'number'
              and kf.v ->> 'cycle' in ('month', 'year')
              then kf.v ->> 'cycle'
            when kf.config ->> 'default_cycle' in ('month', 'year') then kf.config ->> 'default_cycle'
            else 'month'
          end
        when ow.config ->> 'cycle' in ('month', 'year') then ow.config ->> 'cycle'
        else 'month'
      end as cycle
    ) as cykl
    cross join lateral (
      -- Kwota jak normalizeValue dla recurring: obiekt {amount, cycle}, liczba albo tekst („43,5”); 0..1e9, 2 miejsca
      select case
        when z.raw between 0 and 1000000000 then round(z.raw, 2)
      end as amount
      from (
        select case jsonb_typeof(kf.v)
          when 'object' then
            case
              when jsonb_typeof(kf.v -> 'amount') = 'number' and kf.v ->> 'cycle' in ('month', 'year')
                then (kf.v -> 'amount')::numeric
            end
          when 'number' then kf.v::numeric
          when 'string' then
            case
              when pg_catalog.pg_input_is_valid(replace(btrim(kf.v #>> '{}'), ',', '.'), 'numeric')
                then replace(btrim(kf.v #>> '{}'), ',', '.')::numeric
            end
        end as raw
      ) as z
    ) as kwota
    cross join lateral (
      -- Tytuł wiersza (do 120 znaków, mieści się w limicie trasy): wartość pola tytułowego, pusty → empty_label pola, potem „Bez nazwy”
      select case
        when jsonb_typeof(ow.values -> tf.id::text) = 'string' and btrim(ow.values ->> tf.id::text) <> ''
          then left(btrim(ow.values ->> tf.id::text), 120)
        else left(coalesce(tf.config ->> 'empty_label', 'Bez nazwy'), 120)
      end as tekst
    ) as tytul
    cross join lateral (
      select
        (extract(year from ow.due_date)::int * 12 + extract(month from ow.due_date)::int)
          - (extract(year from kotwica.anchor)::int * 12 + extract(month from kotwica.anchor)::int) as k,
        case cykl.cycle when 'year' then 12 else 1 end as krok
    ) as seria
    where kotwica.anchor is not null
      and (af.id is null or ow.values -> af.id::text = 'true'::jsonb)
      and seria.k >= 0
      and seria.k % seria.krok = 0
      and extract(day from ow.due_date)::int = least(
        extract(day from kotwica.anchor)::int,
        extract(day from (date_trunc('month', ow.due_date::timestamp) + interval '1 month - 1 day'))::int)
  ),
  treningi as (
    -- Trening w planie: lokalny czas profilu w [08:00, 08:15) dnia treningu. Dwa źródła jak w src/features/sport/model.ts.
    -- Zapisane sesje (sessionItems): dzień start_local = dziś (zakres zamiast ::date, żeby działał indeks
    -- sport_sessions (user_id, start_local)), niepominięte, w planie: bieg bez wiersza runs albo z runs.duration_s null,
    -- siłownia i inne bez completed.
    select
      u.user_id,
      'sport'::text as kind,
      s.id::text as ref,
      u.local_ts::date as for_date,
      'Dziś w planie: ' || left(s.title, 120) as title,
      'Sport · start ' || to_char(s.start_local, 'HH24:MI') as body,
      'sport-' || s.id as tag,
      '/sport'::text as url,
      u.push
    from uzytkownicy as u
    join public.sport_sessions as s on s.user_id = u.user_id
    left join public.runs as r on r.session_id = s.id
    where u.sport_enabled
      and u.local_ts >= u.local_ts::date + time '08:00'
      and u.local_ts < u.local_ts::date + time '08:15'
      and s.start_local >= u.local_ts::date
      and s.start_local < u.local_ts::date + 1
      and s.skipped_at is null
      and case when s.type = 'run' then r.duration_s is null else not s.completed end
    union all
    -- Szablony bez wiersza (templateOccurrences): dzisiejszy dzień ISO w weekdays, bez template_skips na dziś
    -- i bez sesji utworzonej z tego szablonu na dziś (ta liczy się wyżej jako zapisana sesja).
    select
      u.user_id,
      'sport'::text as kind,
      't:' || t.id as ref,
      u.local_ts::date as for_date,
      'Dziś w planie: ' || left(t.name, 120) as title,
      'Sport · start ' || to_char(t.start_time, 'HH24:MI') as body,
      'sport-t-' || t.id || '-' || u.local_ts::date as tag,
      '/sport'::text as url,
      u.push
    from uzytkownicy as u
    join public.workout_templates as t on t.user_id = u.user_id
    where u.sport_enabled
      and u.local_ts >= u.local_ts::date + time '08:00'
      and u.local_ts < u.local_ts::date + time '08:15'
      and extract(isodow from u.local_ts)::smallint = any (t.weekdays)
      and not exists (
        select 1 from public.template_skips as ts
        where ts.template_id = t.id and ts.date = u.local_ts::date)
      and not exists (
        select 1 from public.sport_sessions as ss
        where ss.template_id = t.id and ss.template_date = u.local_ts::date)
  ),
  zdarzenia as (
    -- Rekordy i serie zapisuje aplikacja (add_event_notification), a wpisy modułów add_module_notifications; tu idą do pusha
    -- (urządzenie, cicha noc). Tylko świeże (15 min, jak najdłuższe okno) i jeszcze niewysłane.
    select
      nt.user_id,
      nt.kind,
      nt.ref,
      nt.for_date,
      nt.title,
      nt.body,
      -- ref ma już prefiks użytkownika ('<user_id>:<p_ref>', add_event_notification)
      nt.kind || '-' || nt.ref as tag,
      nt.url,
      case when nt.kind in ('flight', 'bedtime') then u.push_zawsze else u.push end as push
    from public.notifications as nt
    join uzytkownicy as u on u.user_id = nt.user_id
    where nt.kind not in ('habit', 'block', 'renewal', 'sport', 'renewed')
      and nt.created_at >= p_now - interval '15 minutes'
      and not exists (
        select 1 from public.push_log as pl
        where pl.kind = nt.kind and pl.ref = nt.ref and pl.for_date = nt.for_date)
  ),
  nalezne as (
    select n.user_id, n.kind, n.ref, n.for_date, n.title, n.body, n.tag, n.url, n.push from nawyki as n
    union all
    select b.user_id, b.kind, b.ref, b.for_date, b.title, b.body, b.tag, b.url, b.push from bloki as b
    union all
    select o.user_id, o.kind, o.ref, o.for_date, o.title, o.body, o.tag, o.url, o.push from odnowienia as o
    union all
    select t.user_id, t.kind, t.ref, t.for_date, t.title, t.body, t.tag, t.url, t.push from treningi as t
    union all
    select z.user_id, z.kind, z.ref, z.for_date, z.title, z.body, z.tag, z.url, z.push from zdarzenia as z
  ),
  lista as (
    -- Centrum powiadomień: każde należne przypomnienie raz, także bez pusha.
    -- Nawyk ma w pushu tytuł „rhytm”; na liście tytułem jest sama treść.
    insert into public.notifications (user_id, kind, ref, for_date, title, body, url, created_at)
    select
      n.user_id,
      n.kind,
      n.ref,
      n.for_date,
      case when n.kind = 'habit' then n.body else n.title end,
      case n.kind
        when 'habit' then 'Przypomnienie nawyku'
        when 'block' then 'Kalendarz · ' || n.body
        else n.body
      end,
      n.url,
      p_now
    from nalezne as n
    on conflict (kind, ref, for_date) do nothing
  ),
  zapisane as (
    -- Znacznik wysłania: wpis, który już jest (poprzednia minuta, równoległe wywołanie), nie wraca drugi raz
    insert into public.push_log as pl (user_id, kind, ref, for_date)
    select n.user_id, n.kind, n.ref, n.for_date
    from nalezne as n
    where n.push
    on conflict (kind, ref, for_date) do nothing
    returning pl.kind, pl.ref, pl.for_date
  )
  select ps.endpoint, ps.p256dh, ps.auth, n.kind, n.title, n.body, n.tag, n.url
  from zapisane as z
  join nalezne as n on n.kind = z.kind and n.ref = z.ref and n.for_date = z.for_date
  join public.push_subscriptions as ps on ps.user_id = n.user_id and ps.enabled
  where n.push
$$;

-- dispatch_notifications: ciało z 20261208100000_powiadomienia.sql; najpierw wpisy z modułów, a ich błąd nie wstrzymuje reszty
create or replace function public.dispatch_notifications()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_app_url text;
  v_push boolean;
  v_notifications jsonb;
  v_count int;
begin
  begin
    perform public.add_module_notifications(now());
  exception when others then
    raise warning 'add_module_notifications: %', sqlstate;
  end;

  select ds.decrypted_secret into v_secret
  from vault.decrypted_secrets as ds
  where ds.name = 'rhytm_cron_secret';

  select ds.decrypted_secret into v_app_url
  from vault.decrypted_secrets as ds
  where ds.name = 'rhytm_app_url';

  v_push := coalesce(v_secret, '') <> '' and coalesce(btrim(v_app_url), '') <> '';

  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb), count(*)
  into v_notifications, v_count
  from public.claim_due_notifications(now(), v_push) as c;

  if v_count > 0 then
    perform net.http_post(
      url := rtrim(btrim(v_app_url), '/') || '/api/cron/powiadomienia',
      body := jsonb_build_object('notifications', v_notifications),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_secret),
      timeout_milliseconds := 10000
    );
  end if;

  -- Dziennik starszy niż tydzień nie jest już potrzebny (okna przypomnień mają najwyżej 15 minut)
  delete from public.push_log as pl
  where pl.for_date < (now() at time zone 'UTC')::date - 7;

  delete from public.notifications as nt
  where nt.created_at < now() - interval '30 days';

  return v_count;
end
$$;

-- 3. Limity planu Free ---------------------------------------------------------------------------------------------------

-- check_plan_limit: ciało z 20261229100000_strony_dokument.sql plus moduły. Te same liczby ma src/features/plan/limits.ts.
create or replace function public.check_plan_limit(p_user uuid, p_kind text, p_ile int default 1)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ile integer;
  v_limit integer;
begin
  -- Blokada na użytkownika: dwa równoległe dodania nie przeskoczą limitu
  perform pg_advisory_xact_lock(hashtextextended('plan:' || p_user::text, 0));
  if (select p.plan from public.profiles as p where p.user_id = p_user) is distinct from 'free' then
    return;
  end if;
  if p_kind = 'pages' then
    v_limit := 3;
    select count(*) into v_ile
    from public.page_blocks as b
    join public.pages as p on p.id = b.page_id
    where b.user_id = p_user and b.type = 'table' and b.deleted_at is null and p.deleted_at is null and not p.is_system
      and coalesce(p.template_key, '') not in ('books', 'projects', 'websites');
  elsif p_kind = 'habits' then
    v_limit := 10;
    select count(*) into v_ile from public.habits as h
    where h.user_id = p_user and public.habit_is_active(h.id);
  elsif p_kind = 'templates' then
    v_limit := 3;
    select count(*) into v_ile from public.workout_templates as t where t.user_id = p_user;
  elsif p_kind in ('subscriptions', 'passwords') then
    v_limit := case p_kind when 'subscriptions' then 15 else 25 end;
    select count(*) into v_ile
    from public.page_rows as r
    join public.page_blocks as b on b.id = r.block_id and b.deleted_at is null
    join public.pages as p on p.id = b.page_id and p.deleted_at is null and p.is_system and p.template_key = p_kind
    where r.user_id = p_user and r.deleted_at is null;
  elsif p_kind = 'learn' then
    v_limit := 10;
    select (select count(*) from public.learn_books as b
            where b.user_id = p_user and b.deleted_at is null and b.status in ('want', 'now'))
         + (select count(*) from public.learn_courses as c
            where c.user_id = p_user and c.deleted_at is null and c.status <> 'fin') into v_ile;
  elsif p_kind = 'projects' then
    v_limit := 8;
    select count(*) into v_ile from public.projects as p
    where p.user_id = p_user and p.deleted_at is null and p.status <> 'done';
  elsif p_kind = 'recipes' then
    v_limit := 20;
    select count(*) into v_ile from public.food_recipes as r where r.user_id = p_user and r.deleted_at is null;
  elsif p_kind = 'trips' then
    v_limit := 3;
    select count(*) into v_ile from public.trips as t
    where t.user_id = p_user and t.deleted_at is null and t.end_date >= public.trip_today(p_user);
  end if;
  if v_ile + p_ile > v_limit then
    raise exception 'limit_free:%', p_kind;
  end if;
end;
$$;

-- Wspólny wyzwalacz modułów: rodzaj limitu w argumencie, a warunek „zaczyna się liczyć” w WHEN. Zmianę istniejącego wiersza
-- zapisaną przez insert … on conflict do update (funkcje „Cofnij”) przepuszcza: rozliczy ją wyzwalacz zmiany.
create function public.module_plan_limit()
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
  if not v_jest then
    perform public.check_plan_limit(new.user_id, tg_argv[0]);
  end if;
  return new;
end;
$$;

-- source_row_id: książka albo projekt przeniesiony ze starej tabeli, więc to nie nowa pozycja
create trigger learn_books_plan_limit before insert on public.learn_books
  for each row when (new.deleted_at is null and new.status in ('want', 'now') and new.source_row_id is null)
  execute function public.module_plan_limit('learn');
create trigger learn_books_plan_limit_back before update of status, deleted_at on public.learn_books
  for each row when (
    new.deleted_at is null and new.status in ('want', 'now')
    and not (old.deleted_at is null and old.status in ('want', 'now'))
  ) execute function public.module_plan_limit('learn');
create trigger learn_courses_plan_limit before insert on public.learn_courses
  for each row when (new.deleted_at is null and new.status <> 'fin')
  execute function public.module_plan_limit('learn');
create trigger learn_courses_plan_limit_back before update of status, deleted_at on public.learn_courses
  for each row when (new.deleted_at is null and new.status <> 'fin' and not (old.deleted_at is null and old.status <> 'fin'))
  execute function public.module_plan_limit('learn');
create trigger projects_plan_limit before insert on public.projects
  for each row when (new.deleted_at is null and new.status <> 'done' and new.source_row_id is null)
  execute function public.module_plan_limit('projects');
create trigger projects_plan_limit_back before update of status, deleted_at on public.projects
  for each row when (new.deleted_at is null and new.status <> 'done' and not (old.deleted_at is null and old.status <> 'done'))
  execute function public.module_plan_limit('projects');
create trigger food_recipes_plan_limit before insert on public.food_recipes
  for each row when (new.deleted_at is null)
  execute function public.module_plan_limit('recipes');
create trigger food_recipes_plan_limit_back before update of deleted_at on public.food_recipes
  for each row when (new.deleted_at is null and old.deleted_at is not null)
  execute function public.module_plan_limit('recipes');

-- Wyjazd, który już się skończył, nie zajmuje miejsca
create function public.trips_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.trip_today(new.user_id);
begin
  if new.end_date >= v_today then
    if tg_op = 'INSERT' then
      if not exists (select 1 from public.trips as t where t.id = new.id) then
        perform public.check_plan_limit(new.user_id, 'trips');
      end if;
    elsif old.deleted_at is not null or old.end_date < v_today then
      perform public.check_plan_limit(new.user_id, 'trips');
    end if;
  end if;
  return new;
end;
$$;
create trigger trips_plan_limit before insert or update of deleted_at, end_date on public.trips
  for each row when (new.deleted_at is null)
  execute function public.trips_plan_limit();

-- Subskrypcje i hasła to wiersze stron modułów
create function public.page_rows_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rodzaj text;
begin
  if tg_op = 'UPDATE' then
    if old.deleted_at is null then return new; end if;
  elsif exists (select 1 from public.page_rows as r where r.id = new.id) then
    return new;
  end if;
  select p.template_key into v_rodzaj
  from public.page_blocks as b
  join public.pages as p on p.id = b.page_id
  where b.id = new.block_id and p.is_system and p.template_key in ('subscriptions', 'passwords');
  if v_rodzaj is not null and coalesce(current_setting('rhytm.module_create', true), '') <> 'on' then
    perform public.check_plan_limit(new.user_id, v_rodzaj);
  end if;
  return new;
end;
$$;
create trigger page_rows_plan_limit before insert or update of deleted_at on public.page_rows
  for each row when (new.deleted_at is null)
  execute function public.page_rows_plan_limit();

revoke execute on function public.module_plan_limit() from public, anon, authenticated;
revoke execute on function public.trips_plan_limit() from public, anon, authenticated;
revoke execute on function public.page_rows_plan_limit() from public, anon, authenticated;

-- 4. Kosz ----------------------------------------------------------------------------------------------------------------

-- Nawyki i bloki leżą w Koszu jako migawka, a z tabel znikają, więc żaden odczyt nie musi wiedzieć o Koszu.
create table public.trash_items (
  -- id nawyku albo bloku
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('habit', 'block')),
  title text not null,
  -- blok: nazwa kategorii
  detail text not null default '',
  -- wpisy, które zniknęły razem z nim
  inside int not null default 0,
  payload jsonb not null,
  deleted_at timestamptz not null default now()
);
create index trash_items_user_id_idx on public.trash_items (user_id, deleted_at desc);
create index trash_items_deleted_at_idx on public.trash_items (deleted_at);

-- Co przywrócono, do liczby „Przywrócone” w tym miesiącu
create table public.trash_restores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) <= 300),
  restored_at timestamptz not null default now()
);
create index trash_restores_user_id_idx on public.trash_restores (user_id, restored_at desc);

alter table public.trash_items enable row level security;
alter table public.trash_restores enable row level security;
create policy "trash_items_select_own" on public.trash_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "trash_items_insert_own" on public.trash_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "trash_items_delete_own" on public.trash_items
  for delete to authenticated using (user_id = (select auth.uid()));
create policy "trash_restores_select_own" on public.trash_restores
  for select to authenticated using (user_id = (select auth.uid()));
create policy "trash_restores_insert_own" on public.trash_restores
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "trash_restores_delete_own" on public.trash_restores
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.trash_items, public.trash_restores from anon, authenticated;
grant select, insert, delete on public.trash_items to authenticated;
grant select, insert, delete on public.trash_restores to authenticated;
grant all on public.trash_items, public.trash_restores to service_role;

create function public.trash_habit(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.habits as h where h.id = p_id and h.user_id = auth.uid() for update;
  if not found then
    raise exception 'habit_not_found' using errcode = 'P0002';
  end if;
  insert into public.trash_items (id, kind, title, inside, payload)
  select h.id, 'habit', h.name,
    (select count(*) from public.habit_checks as c where c.habit_id = h.id)
      + (select count(*) from public.habit_progress as g where g.habit_id = h.id
         and not exists (select 1 from public.habit_checks as c where c.habit_id = g.habit_id and c.date = g.date))
      + (select count(*) from public.habit_notes as n where n.habit_id = h.id),
    jsonb_build_object(
      'habit', to_jsonb(h),
      'schedules', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.habit_schedules as s where s.habit_id = h.id),
      'checks', (select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public.habit_checks as c where c.habit_id = h.id),
      'progress', (select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) from public.habit_progress as g where g.habit_id = h.id),
      'notes', (select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb) from public.habit_notes as n where n.habit_id = h.id),
      'blocks', (select coalesce(jsonb_agg(to_jsonb(hb)), '[]'::jsonb) from public.habit_blocks as hb where hb.habit_id = h.id)
    )
  from public.habits as h
  where h.id = p_id;
  delete from public.habits as h where h.id = p_id and h.user_id = auth.uid();
end;
$$;

create function public.trash_block(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.blocks as b where b.id = p_id and b.user_id = auth.uid() for update;
  if not found then
    raise exception 'block_not_found' using errcode = 'P0002';
  end if;
  insert into public.trash_items (id, kind, title, detail, inside, payload)
  select b.id, 'block', b.title,
    coalesce((select c.name from public.categories as c where c.id = b.category_id), ''),
    (select count(*) from public.tasks as t where t.block_id = b.id),
    public.block_snapshot(b.id)
  from public.blocks as b where b.id = p_id;
  delete from public.blocks as b where b.id = p_id and b.user_id = auth.uid();
end;
$$;

-- shortcut: wiersze wracają przez jsonb_populate_record, więc nowa kolumna NOT NULL dodana do nawyków w ciągu 30 dni od
-- usunięcia zablokuje powrót starszych migawek; taka migracja musi uzupełnić trash_items.payload.
create function public.restore_trash_item(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v public.trash_items%rowtype;
begin
  select t.* into v from public.trash_items as t where t.id = p_id and t.user_id = auth.uid();
  if not found then
    raise exception 'trash_item_not_found' using errcode = 'P0002';
  end if;
  if v.kind = 'block' then
    perform public.restore_blocks(jsonb_build_array(v.payload));
  else
    insert into public.habits select h.* from jsonb_populate_record(null::public.habits, v.payload -> 'habit') as h;
    insert into public.habit_schedules
    select s.* from jsonb_populate_recordset(null::public.habit_schedules, v.payload -> 'schedules') as s;
    insert into public.habit_checks
    select c.* from jsonb_populate_recordset(null::public.habit_checks, v.payload -> 'checks') as c;
    insert into public.habit_progress
    select g.* from jsonb_populate_recordset(null::public.habit_progress, v.payload -> 'progress') as g;
    insert into public.habit_notes
    select n.* from jsonb_populate_recordset(null::public.habit_notes, v.payload -> 'notes') as n;
    -- Bez bloków usuniętych w międzyczasie
    insert into public.habit_blocks
    select hb.* from jsonb_populate_recordset(null::public.habit_blocks, v.payload -> 'blocks') as hb
    where exists (select 1 from public.blocks as b where b.id = hb.block_id and b.recurrence is not null);
  end if;
  delete from public.trash_items as t where t.id = p_id;
end;
$$;

revoke execute on function public.trash_habit(uuid) from public, anon;
revoke execute on function public.trash_block(uuid) from public, anon;
revoke execute on function public.restore_trash_item(uuid) from public, anon;
grant execute on function public.trash_habit(uuid) to authenticated;
grant execute on function public.trash_block(uuid) to authenticated;
grant execute on function public.restore_trash_item(uuid) to authenticated;

-- trash_page_rows: ciało z 20261228100000_strony.sql plus moduł wiersza (hasło albo subskrypcja zamiast zwykłej strony)
drop function public.trash_page_rows();
create function public.trash_page_rows()
returns table (id uuid, title text, page_title text, deleted_at timestamptz, children int, module text)
language sql
stable
security invoker
set search_path = ''
as $$
  with usuniete as materialized (
    select r.id, r.parent_id, r.block_id, r.values, r.deleted_at, p.title as page_title,
      case when p.is_system then p.template_key end as module,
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
    (select count(*)::int from public.page_rows as k where k.parent_id = u.id and k.deleted_at = u.deleted_at),
    u.module
  from usuniete as u
  where u.nr <= 500
  order by u.deleted_at desc, u.id
$$;
revoke execute on function public.trash_page_rows() from public, anon;
grant execute on function public.trash_page_rows() to authenticated;

-- „Opróżnij kosz”: to samo co purge_trash, ale dla zalogowanego i od razu. p_before to chwila wczytania ekranu, więc rzecz
-- usunięta później w innej karcie zostaje. Dawne strony Książek i Projektów (niewidoczne w Koszu) zostawia czyszczeniu nocnemu,
-- a odnowienia, które synchronizacja zapisałaby od nowa, zostawia jak purge_trash.
create function public.empty_trash(p_before timestamptz)
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.page_rows as r
  using public.page_blocks as b, public.pages as p
  where b.id = r.block_id and p.id = b.page_id and coalesce(p.template_key, '') not in ('books', 'projects')
    and r.user_id = auth.uid() and r.deleted_at <= p_before;
  delete from public.page_blocks as b
  using public.pages as p
  where p.id = b.page_id and coalesce(p.template_key, '') not in ('books', 'projects')
    and b.user_id = auth.uid() and b.deleted_at <= p_before;
  delete from public.pages as p
  where p.user_id = auth.uid() and p.deleted_at <= p_before and coalesce(p.template_key, '') not in ('books', 'projects');
  delete from public.money_transactions as t where t.user_id = auth.uid() and t.deleted_at <= p_before and t.renewal_date is null;
  delete from public.learn_books as b where b.user_id = auth.uid() and b.deleted_at <= p_before;
  delete from public.learn_courses as c where c.user_id = auth.uid() and c.deleted_at <= p_before;
  delete from public.project_tasks as t where t.user_id = auth.uid() and t.deleted_at <= p_before;
  delete from public.projects as p where p.user_id = auth.uid() and p.deleted_at <= p_before;
  delete from public.food_recipes as r where r.user_id = auth.uid() and r.deleted_at <= p_before;
  delete from public.food_products as p
  where p.user_id = auth.uid() and p.deleted_at <= p_before
    and not exists (select 1 from public.food_recipe_items as i where i.product_id = p.id)
    and not exists (select 1 from public.food_entries as e where e.product_id = p.id and e.status = 'plan');
  delete from public.trip_points as p where p.user_id = auth.uid() and p.deleted_at <= p_before;
  delete from public.trip_bookings as b where b.user_id = auth.uid() and b.deleted_at <= p_before;
  delete from public.trips as t where t.user_id = auth.uid() and t.deleted_at <= p_before;
  delete from public.trash_items as t where t.user_id = auth.uid() and t.deleted_at <= p_before;
$$;
revoke execute on function public.empty_trash(timestamptz) from public, anon;
grant execute on function public.empty_trash(timestamptz) to authenticated;

-- purge_trash: ciało z 20261226100000_podroze.sql plus migawki i dziennik przywróceń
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
  delete from public.trash_items as t where t.deleted_at < now() - interval '30 days';
  delete from public.trash_restores as t where t.restored_at < now() - interval '60 days';
$$;
