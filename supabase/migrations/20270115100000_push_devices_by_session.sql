-- Push devices belong to the session that saved them, and notification addresses stay inside the app.
-- Works with the app code from before and after this change.

-- 1. Ending a session in any way (sign-out here or elsewhere, a password change, account deletion) removes its device.
-- The foreign key also refuses a device saved with the token of a session that has already ended.
alter table public.push_subscriptions
  add column session_id uuid references auth.sessions (id) on delete cascade;
create index push_subscriptions_session_id_idx on public.push_subscriptions (session_id);

-- Devices saved before this change: the most recently used session of the account. The next save corrects it.
update public.push_subscriptions as ps
set session_id = (
  select s.id from auth.sessions as s
  where s.user_id = ps.user_id
  order by coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at) desc
  limit 1);

-- 2. save_push_subscription: body from 20270112100000_notification_limits.sql plus the session
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_session_id uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_host text;
  v_label text;
  v_id uuid;
begin
  if v_user_id is null or v_session_id is null then
    raise exception 'unauthorized';
  end if;

  if coalesce(char_length(p_endpoint), 0) not between 1 and 1000
    or coalesce(char_length(p_p256dh), 0) not between 1 and 1000
    or coalesce(char_length(p_auth), 0) not between 1 and 1000
    or left(p_endpoint, 8) <> 'https://' then
    raise exception 'invalid subscription';
  end if;

  -- host = tekst między 'https://' a pierwszym '/'; dopuszczamy tylko litery, cyfry, '-' i kropki
  -- między etykietami, więc odpada userinfo ('@'), port (':'), '\', '?' i '#'
  v_host := lower(split_part(substr(p_endpoint, 9), '/', 1));
  if v_host !~ '^[a-z0-9-]+(\.[a-z0-9-]+)*$'
    or not (
      v_host in ('fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com')
      or v_host like '%.push.apple.com'
      or v_host like '%.notify.windows.com') then
    raise exception 'invalid subscription';
  end if;

  v_label := left(btrim(coalesce(p_label, '')), 80);
  if v_label = '' then
    v_label := 'Przeglądarka';
  end if;

  -- One save at a time per account, so that parallel requests cannot go over the device limit
  perform pg_advisory_xact_lock(hashtextextended('rhytm.push_devices.' || v_user_id::text, 0));

  -- Przejęcie endpointu od innego konta (ta sama przeglądarka, inny użytkownik) tylko z identycznymi kluczami:
  -- adres endpointu może wyciec (np. z logów serwera push), ale p256dh i auth zna tylko przeglądarka,
  -- więc sama znajomość adresu nie pozwala odebrać komuś urządzenia
  if exists (
    select 1 from public.push_subscriptions as ps
    where ps.endpoint = p_endpoint
      and ps.user_id <> v_user_id
      and (ps.p256dh <> p_p256dh or ps.auth <> p_auth)) then
    raise exception 'invalid subscription';
  end if;

  delete from public.push_subscriptions as ps
  where ps.endpoint = p_endpoint
    and ps.user_id <> v_user_id;

  insert into public.push_subscriptions as ps (user_id, session_id, endpoint, p256dh, auth, label)
  values (v_user_id, v_session_id, p_endpoint, p_p256dh, p_auth, v_label)
  on conflict (endpoint) do update
    set session_id = excluded.session_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        label = excluded.label,
        last_seen_at = now()
    where ps.user_id = v_user_id
  returning ps.id into v_id;

  -- Brak id = endpoint w międzyczasie zapisało inne konto (równoległe żądania)
  if v_id is null then
    raise exception 'invalid subscription';
  end if;

  -- At most 10 devices per account: the one used longest ago gives way to the new one
  delete from public.push_subscriptions as ps
  where ps.id in (
    select old.id from public.push_subscriptions as old
    where old.user_id = v_user_id
    order by old.id = v_id desc, old.last_seen_at desc, old.id
    offset 10);

  return v_id;
end
$$;

-- 3. add_event_notification: body from 20270112100000_notification_limits.sql plus a stricter address check
create or replace function public.add_event_notification(p_kind text, p_ref text, p_title text, p_body text, p_url text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_wlaczone boolean;
  v_strefa text;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Brak zalogowanego użytkownika' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('record', 'streak') then
    raise exception 'Nieznany rodzaj powiadomienia' using errcode = '22023';
  end if;

  -- Adres tylko wewnętrzny: „/…”, bez „//”, bez odwrotnego ukośnika (chr(92); „/\host” przeglądarka czyta jak
  -- inny serwer) i bez znaków sterujących (tab, nowa linia) w adresie i refie
  if p_ref is null or p_title is null or p_body is null or p_url is null
    or left(p_url, 1) <> '/'
    -- '//' and dot segments: '/.//host' is parsed as another origin after normalization
    or p_url ~* '//|/(\.|%2e){1,2}([/?#]|$)'
    or position(chr(92) in p_url) > 0
    or p_url ~ '[[:cntrl:]]'
    or p_ref ~ '[[:cntrl:]]'
    or length(p_ref) > 100 or length(p_title) > 200 or length(p_body) > 300 or length(p_url) > 300 then
    return false;
  end if;

  -- Brak wiersza ustawień = wartości domyślne kolumn (oba włączone)
  select case p_kind when 'record' then ns.records_enabled else ns.streaks_enabled end
  into v_wlaczone
  from public.notification_settings as ns
  where ns.user_id = v_user;
  if not coalesce(v_wlaczone, true) then
    return false;
  end if;

  -- Dzień w strefie profilu; brak albo zła strefa → UTC
  select p.timezone into v_strefa
  from public.profiles as p
  where p.user_id = v_user;
  if v_strefa is null or not exists (
    select 1 from pg_catalog.pg_timezone_names as tzn where tzn.name = v_strefa) then
    v_strefa := 'UTC';
  end if;

  -- At most 100 records and streaks per account in 24 hours. The lock keeps parallel calls within the limit.
  perform pg_advisory_xact_lock(hashtextextended('rhytm.event_notifications.' || v_user::text, 0));
  if (
    select count(*) from public.notifications as nt
    where nt.user_id = v_user and nt.kind in ('record', 'streak') and nt.created_at > now() - interval '24 hours'
  ) >= 100 then
    return false;
  end if;

  insert into public.notifications (user_id, kind, ref, for_date, title, body, url)
  -- Zapisany ref = '<user_id>:<p_ref>': klucz unikalności i push_log nie mają użytkownika, więc bez prefiksu
  -- cudzy wpis z tym samym p_ref zablokowałby powiadomienie. Tag pusha w cronie: '<kind>-<user_id>:<p_ref>'.
  values (v_user, p_kind, v_user::text || ':' || p_ref, (now() at time zone v_strefa)::date, p_title, p_body, p_url)
  on conflict (kind, ref, for_date) do nothing
  returning id into v_id;

  return v_id is not null;
end
$$;
