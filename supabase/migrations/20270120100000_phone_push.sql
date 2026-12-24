-- Notifications on phones and one summary after the quiet night (package 12 of the phone app)

-- 1. A phone is a device like a browser. Its address is an Expo push token and it has no keys, so the device limit,
-- signing out, the list of devices and the export work as they are.
create function public.save_phone_device(p_token text, p_label text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_session_id uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_label text := left(btrim(coalesce(p_label, '')), 80);
  v_id uuid;
begin
  if v_user_id is null or v_session_id is null then
    raise exception 'unauthorized';
  end if;
  if p_token is null or p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$' then
    raise exception 'invalid device';
  end if;

  -- One save at a time per account, as in save_push_subscription
  perform pg_advisory_xact_lock(hashtextextended('rhytm.push_devices.' || v_user_id::text, 0));

  -- The same phone after signing in to another account. Only the phone itself knows its token.
  insert into public.push_subscriptions as ps (user_id, session_id, endpoint, p256dh, auth, label)
  values (v_user_id, v_session_id, p_token, '-', '-', case when v_label = '' then 'Telefon' else v_label end)
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        session_id = excluded.session_id,
        label = excluded.label,
        enabled = case when ps.user_id = excluded.user_id then ps.enabled else true end,
        last_seen_at = now()
  returning ps.id into v_id;

  delete from public.push_subscriptions as ps
  where ps.id in (
    select old.id from public.push_subscriptions as old
    where old.user_id = v_user_id
    order by old.id = v_id desc, old.last_seen_at desc, old.id
    offset 10);

  return v_id;
end
$$;
revoke execute on function public.save_phone_device(text, text) from public, anon, service_role;
grant execute on function public.save_phone_device(text, text) to authenticated;

alter table public.push_log
  drop constraint push_log_kind_check,
  add constraint push_log_kind_check check (kind in (
    'habit', 'block', 'renewal', 'sport', 'renewed', 'record', 'streak',
    'today', 'summary', 'ask', 'week', 'limit', 'risk', 'meal', 'flight', 'checkin', 'payment', 'bedtime', 'night'
  ));

-- 2. claim_due_notifications: body from 20270112100000_notification_limits.sql. A habit with its own hour also comes
-- during the quiet night, and the night ends with one summary.
create or replace function public.claim_due_notifications(p_now timestamptz, p_push boolean default true, p_user uuid default null)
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
      p.timezone,
      -- null = no quiet night
      case when coalesce(ns.quiet_enabled, false) and ns.quiet_from <> ns.quiet_to then ns.quiet_from end as quiet_from,
      ns.quiet_to,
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
      and (p_user is null or p.user_id = p_user)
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
      -- The user chose this hour, so the quiet night does not hold it back
      u.push_zawsze as push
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
  noc as (
    -- After the quiet night: one push instead of all it held back. Not on the list in the app, which has every entry.
    -- The newest ones are left out, because those still go out on their own: a block for 5 minutes, the rest for 15.
    select
      u.user_id,
      'night'::text as kind,
      u.user_id::text as ref,
      u.local_ts::date as for_date,
      'Z nocy: ' || public.pl_count(z.ile, 'powiadomienie', 'powiadomienia', 'powiadomień') as title,
      z.tytuly || case when z.ile > 2 then ' i jeszcze ' || (z.ile - 2) else '' end as body,
      'night-' || u.user_id as tag,
      '/dzis'::text as url,
      u.push
    from uzytkownicy as u
    cross join lateral (
      select
        count(*) as ile,
        string_agg(left(w.title, 120), ', ' order by w.nr) filter (where w.nr <= 2) as tytuly
      from (
        select nt.title, row_number() over (order by nt.created_at desc, nt.id) as nr
        from public.notifications as nt
        where nt.user_id = u.user_id
          and nt.read_at is null
          and nt.created_at >= (u.local_ts::date - case when u.quiet_from > u.quiet_to then 1 else 0 end + u.quiet_from) at time zone u.timezone
          and nt.created_at < p_now - case when nt.kind = 'block' then interval '5 minutes' else interval '15 minutes' end
          and not exists (
            select 1 from public.push_log as pl
            where pl.kind = nt.kind and pl.ref = nt.ref and pl.for_date = nt.for_date)
      ) as w
    ) as z
    where u.push
      and u.quiet_from is not null
      and u.local_ts >= u.local_ts::date + u.quiet_to
      and u.local_ts < u.local_ts::date + u.quiet_to + interval '15 minutes'
      and z.ile > 0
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
    union all
    select c.user_id, c.kind, c.ref, c.for_date, c.title, c.body, c.tag, c.url, c.push from noc as c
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
    where n.kind <> 'night'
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
