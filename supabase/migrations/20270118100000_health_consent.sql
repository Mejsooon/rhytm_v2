-- Age confirmation and consent to health data (spec 2026-12-23). It deletes nothing when it runs, but from now on data
-- of an account that refused or withdrew the consent is deleted for good 30 days later. Run it before the code.

-- ---------- Profile ----------

alter table public.profiles
  add column age_confirmed_at timestamptz,
  -- null = not asked yet
  add column health_consent boolean,
  add column health_consent_at timestamptz,
  -- Which text the person answered (HEALTH_CONSENT_VERSION in the app)
  add column health_consent_version smallint check (health_consent_version between 1 and 1000),
  -- Weight and height put aside after a refusal. Not null = the account's health data waits for deletion
  add column health_hold jsonb,
  add constraint profiles_health_consent_age_check check (health_consent is null or age_confirmed_at is not null);

create function public.guard_health_consent()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- The database sets the date, and neither the age nor an answer can be taken back to "not asked"
  new.age_confirmed_at := case
    when old.age_confirmed_at is not null then old.age_confirmed_at
    when new.age_confirmed_at is not null then now()
  end;
  new.health_consent := coalesce(new.health_consent, old.health_consent);

  if new.health_consent is distinct from old.health_consent then
    if new.health_consent_version is null then
      raise exception 'health_consent_version_required';
    end if;
    new.health_consent_at := now();
    if new.health_consent then
      new.weight_kg := coalesce(new.weight_kg, (old.health_hold ->> 'weight_kg')::numeric);
      new.height_cm := coalesce(new.height_cm, (old.health_hold ->> 'height_cm')::numeric);
      new.health_hold := null;
    else
      new.health_hold := jsonb_build_object('weight_kg', old.weight_kg, 'height_cm', old.height_cm);
      new.weight_kg := null;
      new.height_cm := null;
    end if;
    return new;
  end if;

  new.health_consent_at := old.health_consent_at;
  new.health_consent_version := old.health_consent_version;
  -- Only the purge empties it
  if current_user in ('anon', 'authenticated') then
    new.health_hold := old.health_hold;
  end if;
  if new.health_consent is false and (new.weight_kg is not null or new.height_cm is not null) then
    raise exception 'health_consent_required';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_health_consent() from public, anon, authenticated;
create trigger profiles_health_consent_guard
  before update on public.profiles
  for each row execute function public.guard_health_consent();

-- ---------- Log of answers ----------

create table public.health_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  granted boolean not null,
  consent_version smallint not null
);
create index health_consents_user_id_idx on public.health_consents (user_id);
alter table public.health_consents enable row level security;
create policy "health_consents_select_own" on public.health_consents
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.health_consents from anon, authenticated;
grant select on public.health_consents to authenticated;
grant all on public.health_consents to service_role;

create function public.log_health_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.health_consents (user_id, granted, consent_version)
  values (new.user_id, new.health_consent, new.health_consent_version);
  return null;
end;
$$;
revoke execute on function public.log_health_consent() from public, anon, authenticated;
create trigger profiles_health_consent_log
  after update on public.profiles
  for each row when (old.health_consent is distinct from new.health_consent)
  execute function public.log_health_consent();

-- ---------- No access without the consent ----------

-- An account that was not asked yet (null) passes: the app asks before anything else
create function public.health_data_allowed()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles as p where p.user_id = (select auth.uid()) and p.health_consent is false
  );
$$;
revoke execute on function public.health_data_allowed() from public, anon;
grant execute on function public.health_data_allowed() to authenticated, service_role;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'sleep_logs', 'sport_sessions', 'runs', 'gym_sets', 'activities', 'workout_templates', 'workout_template_items',
    'template_skips', 'food_entries', 'food_goals'
  ] loop
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated
         using ((select public.health_data_allowed())) with check ((select public.health_data_allowed()))',
      v_table || '_health_consent', v_table
    );
  end loop;
end;
$$;

create policy "notifications_health_consent" on public.notifications
  as restrictive for select to authenticated
  using (kind not in ('sport', 'meal', 'bedtime', 'record', 'week') or (select public.health_data_allowed()));

-- ---------- Notifications ----------

create or replace function public.skip_removed_module()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modul text := case
    when new.kind in ('renewal', 'renewed', 'limit') then 'pieniadze'
    when new.kind = 'risk' then 'projekty'
    when new.kind = 'meal' then 'odzywianie'
    when new.kind in ('flight', 'checkin', 'payment') then 'podroze'
  end;
begin
  if v_modul is not null and not exists (
    select 1 from public.profiles as p where p.user_id = new.user_id and v_modul = any (p.modules)
  ) then
    return null;
  end if;
  if new.kind in ('sport', 'meal', 'bedtime', 'record', 'week') and exists (
    select 1 from public.profiles as p where p.user_id = new.user_id and p.health_consent is false
  ) then
    return null;
  end if;
  return new;
end;
$$;

-- "Plan na dziś" counts planned meals. Only one condition of the long function changes, so it is replaced in place
do $$
declare
  c_old constant text := 'and ''odzywianie'' = any (u.modules)) as posilki';
  v_def text := pg_get_functiondef('public.add_module_notifications(timestamptz, uuid)'::regprocedure);
begin
  if position(c_old in v_def) = 0 then
    raise exception 'add_module_notifications: the meals condition was not found';
  end if;
  execute replace(v_def, c_old, 'and ''odzywianie'' = any (u.modules)
               and not exists (select 1 from public.profiles as hc where hc.user_id = u.user_id and hc.health_consent is false)) as posilki');
end;
$$;

-- ---------- Deletion 30 days after a refusal ----------

-- Like purge_deleted_accounts: an error of one account undoes only that account. Returns the number of accounts
create function public.purge_withdrawn_health()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count int := 0;
begin
  for v_id in
    select p.user_id
    from public.profiles as p
    where p.health_consent is false and p.health_hold is not null and p.health_consent_at < now() - interval '30 days'
    order by p.health_consent_at, p.user_id
    limit 500
  loop
    begin
      -- The consent may have come back in the meantime; the row lock keeps it from coming back halfway
      perform 1
      from public.profiles as p
      where p.user_id = v_id
        and p.health_consent is false and p.health_hold is not null and p.health_consent_at < now() - interval '30 days'
      for update;
      if not found then
        continue;
      end if;
      -- Runs, sets, activities, template items and skips go with their parents
      delete from public.sport_sessions as s where s.user_id = v_id;
      delete from public.workout_templates as t where t.user_id = v_id;
      delete from public.sleep_logs as l where l.user_id = v_id;
      delete from public.food_entries as e where e.user_id = v_id;
      delete from public.food_goals as g where g.user_id = v_id;
      delete from public.notifications as n
      where n.user_id = v_id and n.kind in ('sport', 'meal', 'bedtime', 'record', 'week');
      update public.profiles as p set health_hold = null where p.user_id = v_id;
      v_count := v_count + 1;
    exception when others then
      raise warning 'purge_withdrawn_health: account % skipped (%: %)', v_id, sqlstate, sqlerrm;
    end;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.purge_withdrawn_health() from public, anon, authenticated;

-- The same minute as the account purge: deletionDate() in the app computes the day of both
select cron.unschedule(j.jobid) from cron.job as j where j.jobname = 'rhytm-purge-health';
select cron.schedule('rhytm-purge-health', '41 3 * * *', 'select public.purge_withdrawn_health()');
