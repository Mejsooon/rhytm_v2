-- The database checks the state of the account by itself: before the age is confirmed and while the account waits for
-- deletion nothing new is saved. Reading stays, because the export of the user's data works in both states. It deletes
-- nothing and works with the code from before and after it.
--
-- To turn off the check of requests: alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';

-- A missing profile counts as open, as in the app (src/lib/auth/account-state.ts)
create function public.account_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles as p
    where p.user_id = (select auth.uid()) and (p.deletion_requested_at is not null or p.age_confirmed_at is null)
  );
$$;
revoke execute on function public.account_open() from public, anon;
grant execute on function public.account_open() to authenticated, service_role;

-- PostgREST runs it before every request to a table or a function, so new ones are covered without a policy of their own
create function public.check_request()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_method text := current_setting('request.method', true);
  -- The gateway cuts /rest/v1 off; a path left with it must not lock anyone out of confirming the age
  v_path text := regexp_replace(coalesce(current_setting('request.path', true), ''), '^/?(rest/v1/)?', '/');
begin
  -- PostgREST opens a read-only transaction for these
  if v_method in ('GET', 'HEAD', 'OPTIONS') or auth.uid() is null or public.account_open() then
    return;
  end if;
  if (v_method, v_path) in (
    -- Confirming the age, restoring the account and forgetting its photo (columns: guard_closed_profile)
    ('PATCH', '/profiles'),
    -- Signing out
    ('DELETE', '/push_subscriptions'),
    -- Reads only
    ('POST', '/rpc/export_health_data')
  ) then
    return;
  end if;
  raise sqlstate 'PT403' using message = 'account_closed';
end;
$$;
-- Every role of the API runs it, or all its requests would fail
revoke execute on function public.check_request() from public;
grant execute on function public.check_request() to anon, authenticated, service_role;

-- Only for requests of the API: SQL run by the database itself is not a client
create function public.guard_closed_profile()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_allowed constant text[] := array[
    'age_confirmed_at', 'health_consent', 'health_consent_version', 'deletion_requested_at', 'avatar_path', 'updated_at'
  ];
begin
  if coalesce(current_setting('request.method', true), '') = '' or auth.uid() is null
    or (old.deletion_requested_at is null and old.age_confirmed_at is not null) then
    return new;
  end if;
  if (to_jsonb(new) - c_allowed) is distinct from (to_jsonb(old) - c_allowed)
    or (new.avatar_path is not null and new.avatar_path is distinct from old.avatar_path) then
    raise sqlstate 'PT403' using message = 'account_closed';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_closed_profile() from public, anon, authenticated;
-- By name it runs before profiles_health_consent_guard, which moves the weight and the height
create trigger profiles_closed_guard
  before update on public.profiles
  for each row execute function public.guard_closed_profile();

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_db_role_setting as s, unnest(s.setconfig) as c (setting)
    where s.setrole = 'authenticator'::regrole and c.setting like 'pgrst.db_pre_request=%'
  ) then
    raise exception 'authenticator already has a pre-request function';
  end if;
end;
$$;
alter role authenticator set pgrst.db_pre_request = 'public.check_request';
notify pgrst, 'reload config';

-- Files do not go through PostgREST
create policy "account_open_insert" on storage.objects
  as restrictive for insert to authenticated
  with check ((select public.account_open()));
create policy "account_open_update" on storage.objects
  as restrictive for update to authenticated
  using ((select public.account_open())) with check ((select public.account_open()));
-- The photo is removed just after the account was marked for deletion
create policy "account_open_delete" on storage.objects
  as restrictive for delete to authenticated
  using (bucket_id = 'avatars' or (select public.account_open()));
