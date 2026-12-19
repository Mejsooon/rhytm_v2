-- Assistant, stage 3: stronger answers on Pro, a separate consent for searching the web, and the form of address.
-- Removes nothing and runs BEFORE the code: the current code refuses the stronger model outside Ultra by itself, does not
-- read the new columns, and their defaults fit its writes.

-- 1. Limits ---------------------------------------------------------------------------------------------------------------

-- Requests per month. An unknown plan or kind gets 0.
create or replace function public.assistant_limit(p_plan text, p_kind text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_kind
    when 'question' then case p_plan when 'free' then 30 when 'pro' then 300 when 'ultra' then 1000 end
    when 'deep' then case p_plan when 'free' then 0 when 'pro' then 30 when 'ultra' then 100 end
    when 'plan' then case p_plan when 'free' then 1 when 'pro' then 8 when 'ultra' then 30 end
  end, 0);
$$;
revoke execute on function public.assistant_limit(text, text) from public, anon, authenticated;

-- A question is reserved before anybody knows that it needs the stronger model. This moves its reservation to the other
-- counter, so that one question never takes from both. Calling it again for the same request changes nothing.
create function public.upgrade_assistant_request(p_user uuid, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_kind text;
  v_max integer;
  v_used integer;
begin
  -- The lock of reserve_assistant_request
  perform pg_advisory_xact_lock(hashtextextended('assistant:' || p_user::text, 0));

  select p.plan, r.kind into v_plan, v_kind
  from public.assistant_requests as r
  join public.profiles as p on p.user_id = r.user_id
  where r.id = p_id and r.user_id = p_user and r.status = 'reserved' and r.kind in ('question', 'deep');
  if not found then
    return jsonb_build_object('ok', false);
  end if;

  v_max := public.assistant_limit(v_plan, 'deep');
  v_used := public.assistant_used(p_user, 'deep');
  if v_kind = 'question' then
    if v_used >= v_max then
      return jsonb_build_object('ok', false);
    end if;
    update public.assistant_requests as r set kind = 'deep' where r.id = p_id and r.user_id = p_user;
    v_used := v_used + 1;
  end if;
  return jsonb_build_object('ok', true, 'used', v_used, 'max', v_max);
end;
$$;
revoke execute on function public.upgrade_assistant_request(uuid, uuid) from public, anon, authenticated;
grant execute on function public.upgrade_assistant_request(uuid, uuid) to service_role;

-- 2. Consent for the web ----------------------------------------------------------------------------------------------------

alter table public.assistant_settings add column web_search boolean not null default false;
alter table public.assistant_consents add column web_search boolean not null default false;

create or replace function public.log_assistant_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.assistant_consents (user_id, consented_at, consent_version, read_modules, change_modules, web_search)
  values (new.user_id, new.consented_at, new.consent_version, new.read_modules, new.change_modules, new.web_search);
  return null;
end;
$$;
revoke execute on function public.log_assistant_consent() from public, anon, authenticated;

drop trigger assistant_settings_log_update on public.assistant_settings;
create trigger assistant_settings_log_update
  after update on public.assistant_settings
  for each row when (
    (old.consented_at, old.consent_version, old.read_modules, old.change_modules, old.web_search)
      is distinct from (new.consented_at, new.consent_version, new.read_modules, new.change_modules, new.web_search)
  )
  execute function public.log_assistant_consent();

-- 3. Form of address ----------------------------------------------------------------------------------------------------------

-- m and f: the grammatical forms used in texts written to this person. Inherits the grants and RLS of profiles.
alter table public.profiles
  add column address_form text not null default 'neutral' check (address_form in ('neutral', 'm', 'f'));
