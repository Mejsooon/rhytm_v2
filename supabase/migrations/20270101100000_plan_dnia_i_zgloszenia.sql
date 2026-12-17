-- 1. „Plan na dziś” o 7:30 nie liczy posiłków, gdy Odżywiania nie ma na koncie.
-- 2. Użytkownik czyta swoje zgłoszenia, żeby weszły do eksportu danych.
-- Niczego nie usuwa. Kod działa też na bazie bez tej migracji (eksport pomija wtedy zgłoszenia).

-- Pełna kopia z 20261230100000_ustawienia_kosz.sql; nowe są tylko `p.modules` i warunek przy posiłkach.
-- Uprawnienia funkcji zostają (create or replace ich nie rusza).
create or replace function public.add_module_notifications(p_now timestamptz, p_user uuid default null)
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
      p.confirm_ask, p.evening_summary, p.evening_summary_min, p.modules,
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
            -- Bez Odżywiania na koncie dane zostają w bazie, ale się nie liczą
            (select count(distinct f.meal) from public.food_entries as f
             where f.user_id = u.user_id and f.date = v_day and f.status = 'plan'
               and 'odzywianie' = any (u.modules)) as posilki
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

grant select on public.feedback to authenticated;
create policy feedback_select on public.feedback
  for select to authenticated using (user_id = (select auth.uid()));
