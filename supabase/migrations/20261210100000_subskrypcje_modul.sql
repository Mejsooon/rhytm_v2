-- Subskrypcje jako wbudowany moduł (obok Haseł). pages.is_system przestaje znaczyć „Hasła”: moduł rozpoznaje
-- template_key ('passwords' / 'subscriptions'). Niczego nie usuwa; istniejące strony przejmuje dopiero pierwsze
-- wejście na /subskrypcje (ensure_subscriptions_page).

drop index public.pages_one_system_per_user;
create unique index pages_one_system_per_module on public.pages (user_id, template_key) where is_system;

-- Hasła: tylko ich własna strona systemowa
create or replace function public.ensure_passwords_page()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_page_id uuid;
  v_block_id uuid;
  v_praca text := gen_random_uuid()::text;
  v_prywatne text := gen_random_uuid()::text;
begin
  if v_user is null then
    raise exception 'Brak zalogowanego użytkownika' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('rhytm.passwords_page.' || v_user::text, 0));

  select p.id into v_page_id from public.pages as p where p.user_id = v_user and p.is_system and p.template_key = 'passwords';
  if found then
    return v_page_id;
  end if;

  perform set_config('rhytm.system_write', 'on', true);

  insert into public.pages (user_id, title, icon, template_key, position, is_system)
  values (
    v_user, 'Hasła', 'lucide:lock', 'passwords',
    (select coalesce(max(p.position), -1) + 1 from public.pages as p where p.user_id = v_user and p.deleted_at is null),
    true
  )
  returning id into v_page_id;

  insert into public.page_blocks (user_id, page_id, type, position, content)
  values (
    v_user, v_page_id, 'table', 0,
    '{"name":"","settings":{"sort":[],"filters":[],"hidden_field_ids":[],"column_summaries":{},"pinned_cards":[],"column_widths":{}}}'::jsonb
  )
  returning id into v_block_id;

  insert into public.page_fields (user_id, block_id, name, type, config, position, is_title)
  values
    (v_user, v_block_id, 'Serwis', 'text', '{"empty_label":"Bez nazwy"}'::jsonb, 0, true),
    (v_user, v_block_id, 'Login', 'text', '{}'::jsonb, 1, false),
    (v_user, v_block_id, 'Hasło', 'secret', '{}'::jsonb, 2, false),
    (v_user, v_block_id, 'URL', 'url', '{}'::jsonb, 3, false),
    (v_user, v_block_id, 'Kategoria', 'select', jsonb_build_object(
      'options', jsonb_build_array(
        jsonb_build_object('id', v_praca, 'label', 'Praca', 'color', ''),
        jsonb_build_object('id', gen_random_uuid()::text, 'label', 'Studia', 'color', ''),
        jsonb_build_object('id', v_prywatne, 'label', 'Prywatne', 'color', '')
      ),
      'default_option', v_prywatne
    ), 4, false),
    (v_user, v_block_id, 'Notatka', 'secret', '{}'::jsonb, 5, false);

  perform set_config('rhytm.system_write', 'off', true);

  return v_page_id;
end;
$$;

create or replace function public.adopt_passwords_page(p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_page_id uuid;
  v_count int;
  v_block_id uuid;
  v_title_id uuid;
  v_login_id uuid;
  v_secret_id uuid;
  v_url_id uuid;
begin
  select p.id into v_page_id from public.pages as p where p.user_id = p_user and p.is_system and p.template_key = 'passwords';
  if found then
    return v_page_id;
  end if;

  select count(*)::int into v_count
  from public.pages as p
  where p.user_id = p_user and p.template_key = 'passwords' and p.deleted_at is null;

  if v_count = 0 then
    return null;
  end if;
  if v_count > 1 then
    raise exception 'Użytkownik % ma % stron Passwords; zostaw jedną i uruchom migrację ponownie.', p_user, v_count;
  end if;

  select p.id into v_page_id
  from public.pages as p
  where p.user_id = p_user and p.template_key = 'passwords' and p.deleted_at is null;

  -- Dokładnie jeden blok (także licząc kosz), typu tabela: blok z kosza zablokowałby później purge_trash.
  select count(*)::int into v_count from public.page_blocks as b where b.page_id = v_page_id;
  select b.id into v_block_id
  from public.page_blocks as b
  where b.page_id = v_page_id and b.type = 'table' and b.deleted_at is null;
  if v_count <> 1 or v_block_id is null then
    raise exception 'Strona Passwords % ma inny układ bloków niż jedna tabela; migracja przerwana.', v_page_id;
  end if;

  select count(*)::int into v_count from public.page_fields as f where f.block_id = v_block_id;
  select f.id into v_title_id from public.page_fields as f
  where f.block_id = v_block_id and f.is_title and f.type = 'text';
  select f.id into v_login_id from public.page_fields as f
  where f.block_id = v_block_id and not f.is_title and f.type = 'text';
  select f.id into v_secret_id from public.page_fields as f
  where f.block_id = v_block_id and not f.is_title and f.type = 'secret';
  select f.id into v_url_id from public.page_fields as f
  where f.block_id = v_block_id and not f.is_title and f.type = 'url';

  if v_count <> 4 or v_title_id is null or v_login_id is null or v_secret_id is null or v_url_id is null then
    raise exception 'Strona Passwords % ma inny układ kolumn niż Serwis, Login, Hasło, URL; migracja przerwana.', v_page_id;
  end if;

  perform set_config('rhytm.system_write', 'on', true);

  update public.pages as p
  set is_system = true, title = 'Hasła', icon = 'lucide:lock'
  where p.id = v_page_id;

  update public.page_fields as f
  set name = 'Serwis', position = 0, config = f.config || '{"empty_label":"Bez nazwy"}'::jsonb
  where f.id = v_title_id;
  update public.page_fields as f set name = 'Login', position = 1 where f.id = v_login_id;
  update public.page_fields as f set name = 'Hasło', position = 2 where f.id = v_secret_id;
  update public.page_fields as f set name = 'URL', position = 3 where f.id = v_url_id;

  insert into public.page_fields (user_id, block_id, name, type, config, position, is_title)
  values
    (p_user, v_block_id, 'Kategoria', 'select', '{"options":[]}'::jsonb, 4, false),
    (p_user, v_block_id, 'Notatka', 'secret', '{}'::jsonb, 5, false);

  perform set_config('rhytm.system_write', 'off', true);

  return v_page_id;
end;
$$;

-- Kolumny, bez których moduł nie działa: odnowienie z jego kwotą cykliczną i checkboxem „Aktywna”.
-- Pasuje strona z dokładnie jedną tabelą (poza nią najwyżej dawny, niezmieniony blok opisu); inaczej zero wierszy.
create function public.subscriptions_fields(p_page uuid)
returns table (field_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with bloki as (
    select b.id, b.type, b.content from public.page_blocks as b
    where b.page_id = p_page and b.deleted_at is null
  ),
  tabela as (
    select b.id from bloki as b
    where b.type = 'table'
      and (select count(*) from bloki as x where x.type = 'table') = 1
      and not exists (
        select 1 from bloki as x
        where x.type <> 'table'
          and not (x.type = 'text' and x.content ->> 'text' = 'Twoje subskrypcje i ich odnowienia.')
      )
  ),
  trojka as (
    select r.id as odnowienie, k.id as kwota, a.id as aktywna
    from tabela as t
    join public.page_fields as r on r.block_id = t.id and r.type = 'renewal'
    join public.page_fields as k on k.block_id = t.id and k.type = 'recurring' and k.id::text = r.config ->> 'cycle_field_id'
    join public.page_fields as a on a.block_id = t.id and a.type = 'checkbox' and a.id::text = r.config ->> 'active_field_id'
    order by r.position
    limit 1
  )
  select unnest(array[t.odnowienie, t.kwota, t.aktywna]) from trojka as t;
$$;

revoke execute on function public.subscriptions_fields(uuid) from public, anon, authenticated;

-- Zwraca id modułu Subskrypcje: istniejący, przejęty (najstarsza pasująca strona z szablonu) albo nowy z p_blocks.
create function public.ensure_subscriptions_page(p_blocks jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_page_id uuid;
begin
  if v_user is null then
    raise exception 'Brak zalogowanego użytkownika' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('rhytm.subscriptions_page.' || v_user::text, 0));

  select p.id into v_page_id from public.pages as p
  where p.user_id = v_user and p.is_system and p.template_key = 'subscriptions';
  if found then
    return v_page_id;
  end if;

  select p.id into v_page_id from public.pages as p
  where p.user_id = v_user and p.template_key = 'subscriptions' and not p.is_system and p.deleted_at is null
    and exists (select 1 from public.subscriptions_fields(p.id))
  order by p.created_at, p.id
  limit 1;

  if v_page_id is null then
    -- Zwykłą drogą (strażnicy sprawdzają bloki od klienta), tylko bez limitu stron planu Free
    perform set_config('rhytm.module_create', 'on', true);
    v_page_id := public.create_page('Subskrypcje', 'lucide:wallet', 'subscriptions', p_blocks);
    perform set_config('rhytm.module_create', 'off', true);
    if not exists (select 1 from public.subscriptions_fields(v_page_id)) then
      raise exception 'Szablon modułu Subskrypcje jest niekompletny';
    end if;
  end if;

  perform set_config('rhytm.system_write', 'on', true);
  update public.pages as p
  set is_system = true, title = 'Subskrypcje', icon = 'lucide:wallet', favorite = false
  where p.id = v_page_id;
  update public.page_fields as f
  set config = f.config || '{"system": true}'::jsonb
  where f.id in (select s.field_id from public.subscriptions_fields(v_page_id) as s);
  perform set_config('rhytm.system_write', 'off', true);

  return v_page_id;
end;
$$;

revoke execute on function public.ensure_subscriptions_page(jsonb) from public, anon;
grant execute on function public.ensure_subscriptions_page(jsonb) to authenticated;

-- Limit stron Free nie dotyczy zakładania modułu
create or replace function public.pages_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Nowa strona albo przywrócenie z kosza
  if not new.is_system and new.deleted_at is null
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

-- Strażnik pól: kolumny Haseł są stałe, a w Subskrypcjach tylko te z config.system (nazwę można zmienić)
create or replace function public.page_fields_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('rhytm.system_write', true), '') = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if exists (
      select 1 from public.page_blocks as b
      join public.pages as p on p.id = b.page_id
      where b.id = new.block_id and p.is_system and p.template_key = 'passwords'
    ) then
      raise exception 'Kolumn modułu Hasła nie można dodawać';
    end if;
    if new.type = 'secret' then
      raise exception 'Pole Sekret jest dostępne tylko w module Hasła';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if exists (
      select 1 from public.page_blocks as b
      join public.pages as p on p.id = b.page_id
      where b.id in (old.block_id, new.block_id) and p.is_system and p.template_key = 'passwords'
    ) then
      if new.id is distinct from old.id
        or new.name is distinct from old.name
        or new.type is distinct from old.type
        or new.position is distinct from old.position
        or new.is_title is distinct from old.is_title
        or new.block_id is distinct from old.block_id
        or new.user_id is distinct from old.user_id
      then
        raise exception 'Kolumny modułu Hasła są stałe: można zmienić tylko ich ustawienia';
      end if;
      return new;
    end if;
    if exists (
      select 1 from public.page_blocks as b
      join public.pages as p on p.id = b.page_id
      where b.id in (old.block_id, new.block_id) and p.is_system and p.template_key = 'subscriptions'
    ) then
      if new.block_id is distinct from old.block_id then
        raise exception 'Kolumny modułu Subskrypcje nie można przenieść';
      end if;
      if old.config ->> 'system' = 'true' and (
        new.id is distinct from old.id
        or new.type is distinct from old.type
        or new.user_id is distinct from old.user_id
        or new.config -> 'system' is distinct from old.config -> 'system'
        or new.config -> 'cycle_field_id' is distinct from old.config -> 'cycle_field_id'
        or new.config -> 'active_field_id' is distinct from old.config -> 'active_field_id'
      ) then
        raise exception 'Tej kolumny modułu Subskrypcje nie można zmienić';
      end if;
    end if;
    if (old.type = 'secret' or new.type = 'secret') and old.type <> new.type then
      raise exception 'Nie można zmienić typu pola Sekret';
    end if;
    return new;
  end if;

  -- DELETE: przy kaskadzie (blok, strona albo konto już usunięte) pole znika.
  if exists (
    select 1 from public.page_blocks as b
    join public.pages as p on p.id = b.page_id
    where b.id = old.block_id
      and p.is_system
      and (p.template_key = 'passwords' or old.config ->> 'system' = 'true' or old.is_title)
      and exists (select 1 from auth.users as u where u.id = p.user_id)
  ) then
    -- Hasła zachowują dotychczasowy komunikat
    if exists (
      select 1 from public.page_blocks as b
      join public.pages as p on p.id = b.page_id
      where b.id = old.block_id and p.template_key = 'passwords'
    ) then
      raise exception 'Kolumn modułu Hasła nie można usuwać';
    end if;
    raise exception 'Tej kolumny modułu nie można usunąć';
  end if;
  return old;
end;
$$;

-- Przypomnienia o odnowieniach obejmują moduł Subskrypcje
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
    -- habits_enabled false, before_block_min 5, renewals_enabled true, renewal_days_before 1, renewal_hour 9).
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
      -- Push tylko z włączonym urządzeniem i poza cichą nocą; na listę w aplikacji trafia wszystko.
      -- quiet_from = quiet_to to pusty przedział = brak cichej nocy (UI nie pozwala zapisać równych godzin)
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
    select
      u.user_id,
      u.push,
      u.currency,
      u.renewal_days_before,
      u.local_ts::date + u.renewal_days_before as due_date,
      p.id as page_id,
      f.id as field_id,
      f.block_id,
      f.config,
      r.id as row_id,
      r.values
    from uzytkownicy as u
    join public.page_fields as f on f.user_id = u.user_id and f.type = 'renewal'
    join public.page_blocks as pb on pb.id = f.block_id and pb.deleted_at is null
    join public.pages as p on p.id = pb.page_id and p.user_id = u.user_id and p.deleted_at is null and p.template_key is distinct from 'passwords'
    join public.page_rows as r on r.block_id = f.block_id and r.deleted_at is null and r.remind
    where u.renewals_enabled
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
    select
      ow.user_id,
      'renewal'::text as kind,
      ow.row_id || ':' || ow.field_id as ref,
      ow.due_date as for_date,
      case ow.renewal_days_before
        when 0 then 'Dziś odnowienie'
        when 1 then 'Jutro odnowienie'
        else 'Odnowienie za ' || ow.renewal_days_before || ' dni'
      end as title,
      tytul.tekst || coalesce(
        ' · ' || replace(to_char(kwota.amount, 'FM99999999990.00'), '.', ',') || ' ' || case ow.currency
          when 'PLN' then 'zł'
          when 'EUR' then '€'
          when 'USD' then '$'
          when 'GBP' then '£'
          else ow.currency
        end,
        '') as body,
      'renewal-' || ow.row_id || ':' || ow.field_id as tag,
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
  nalezne as (
    select n.user_id, n.kind, n.ref, n.for_date, n.title, n.body, n.tag, n.url, n.push from nawyki as n
    union all
    select b.user_id, b.kind, b.ref, b.for_date, b.title, b.body, b.tag, b.url, b.push from bloki as b
    union all
    select o.user_id, o.kind, o.ref, o.for_date, o.title, o.body, o.tag, o.url, o.push from odnowienia as o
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
