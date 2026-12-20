-- Assistant: what every answer cost, and a limit of it per account and month.
-- Removes nothing and runs BEFORE the code: the current code writes no cost, so its requests never reach the limit, and it
-- ignores the new key of assistant_usage.

-- null = no model was used, or an answer from before this migration. Written only by the server: users have just SELECT here.
alter table public.assistant_requests add column cost_usd numeric(10, 6) check (cost_usd >= 0);

-- USD per month. An unknown plan gets 0.
create function public.assistant_cost_limit(p_plan text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_plan when 'free' then 3 when 'pro' then 10 when 'ultra' then 10 end, 0)::numeric;
$$;
revoke execute on function public.assistant_cost_limit(text) from public, anon, authenticated;

-- Also refunded questions: a failed answer gives the question back, but its tokens were paid for. Runs with the caller's
-- rights, so for another account a user always gets 0.
create function public.assistant_spent(p_user uuid)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(r.cost_usd), 0) from public.assistant_requests as r
  where r.user_id = p_user and r.created_at >= date_trunc('month', now(), 'Europe/Warsaw');
$$;
revoke execute on function public.assistant_spent(uuid) from public, anon, authenticated;
grant execute on function public.assistant_spent(uuid) to authenticated;

create or replace function public.assistant_usage()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'question', public.assistant_used((select auth.uid()), 'question'),
    'deep', public.assistant_used((select auth.uid()), 'deep'),
    'plan', public.assistant_used((select auth.uid()), 'plan'),
    'spent', public.assistant_spent((select auth.uid()))
  );
$$;
revoke execute on function public.assistant_usage() from public, anon, authenticated;
grant execute on function public.assistant_usage() to authenticated;

-- As before, and then the cost. An answer is not stopped in the middle, so the last one can go a little over.
create or replace function public.reserve_assistant_request(p_user uuid, p_kind text, p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_max integer;
  v_used integer;
  v_id uuid;
begin
  -- One at a time per account: two parallel requests cannot pass the limit
  perform pg_advisory_xact_lock(hashtextextended('assistant:' || p_user::text, 0));

  select p.plan into v_plan from public.profiles as p
  where p.user_id = p_user and p.assistant_enabled and p.deletion_requested_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  if exists (
    select 1 from public.assistant_requests as r
    where r.user_id = p_user and r.status = 'reserved' and r.created_at > now() - interval '5 minutes'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;

  v_max := public.assistant_limit(v_plan, p_kind);
  v_used := public.assistant_used(p_user, p_kind);
  if v_used >= v_max then
    return jsonb_build_object('ok', false, 'reason', 'limit', 'used', v_used, 'max', v_max);
  end if;

  if public.assistant_spent(p_user) >= public.assistant_cost_limit(v_plan) then
    return jsonb_build_object('ok', false, 'reason', 'cost', 'spent', public.assistant_spent(p_user));
  end if;

  insert into public.assistant_requests (user_id, conversation_id, kind)
  values (p_user, p_conversation, p_kind)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'used', v_used + 1, 'max', v_max);
end;
$$;
revoke execute on function public.reserve_assistant_request(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.reserve_assistant_request(uuid, text, uuid) to service_role;
