-- Attempt limits of the account screens and sign-in methods after an e-mail change.

-- 1. Attempts per key. The key is made on the server (an HMAC of the address or an account id), so no IP is stored.
create table public.auth_attempts (
  id bigint generated always as identity primary key,
  key text not null check (char_length(key) between 1 and 200),
  attempted_at timestamptz not null default now()
);

create index auth_attempts_key_idx on public.auth_attempts (key, attempted_at);
create index auth_attempts_age_idx on public.auth_attempts (attempted_at);

alter table public.auth_attempts enable row level security;
revoke all on public.auth_attempts from anon, authenticated;

-- True = the attempt is allowed and counted. The window is at most a day, because older rows are removed here.
create function public.take_auth_attempt(p_key text, p_max int, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_window > interval '1 day' then
    raise exception 'window_too_long';
  end if;

  -- Parallel attempts with the same key wait for each other
  perform pg_advisory_xact_lock(hashtextextended('auth_attempt:' || p_key, 0));

  -- skip locked: another call may be removing the same rows
  delete from public.auth_attempts as a
  where a.id in (
    select o.id
    from public.auth_attempts as o
    where o.attempted_at < now() - interval '1 day'
    order by o.attempted_at
    limit 500
    for update skip locked
  );

  if (
    select count(*)
    from public.auth_attempts as a
    where a.key = p_key and a.attempted_at > now() - p_window
  ) >= p_max then
    return false;
  end if;

  insert into public.auth_attempts (key) values (p_key);
  return true;
end;
$$;

revoke execute on function public.take_auth_attempt(text, int, interval) from public, anon, authenticated;
grant execute on function public.take_auth_attempt(text, int, interval) to service_role;

-- 2. After an e-mail change only the new address signs in: identities of other addresses (Google) are removed. An
-- account without a password keeps them, otherwise nobody could sign in.
create function public.remove_old_address_identities()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.identities as i
  where i.user_id = new.id
    and i.provider <> 'email'
    and lower(coalesce(i.identity_data ->> 'email', '')) <> lower(new.email);
  return new;
end;
$$;

revoke execute on function public.remove_old_address_identities() from public, anon, authenticated;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (
    old.email is not null
    and new.email is not null
    and lower(old.email) <> lower(new.email)
    and coalesce(new.encrypted_password, '') <> ''
  )
  execute function public.remove_old_address_identities();
