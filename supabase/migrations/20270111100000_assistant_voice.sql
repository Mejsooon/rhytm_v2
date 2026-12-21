-- Assistant, stage 5: voice messages turned into text.
-- Removes nothing and runs BEFORE the code: the current code never makes a request of the new kind, and for the older kinds
-- the replaced function does the same as before.

alter table public.assistant_requests drop constraint assistant_requests_kind_check;
alter table public.assistant_requests
  add constraint assistant_requests_kind_check check (kind in ('question', 'deep', 'plan', 'return', 'voice'));

-- One transcription at a time, and at most as many a month as the plan has questions. It takes no question: that happens
-- when the text is sent. The cost is known from the length of the recording, so it is stored at once. p_user comes from the
-- server after it checks the session.
create function public.reserve_assistant_voice(p_user uuid, p_cost numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_max integer;
  v_id uuid;
begin
  -- The same lock as a question: two parallel requests cannot pass the limit
  perform pg_advisory_xact_lock(hashtextextended('assistant:' || p_user::text, 0));

  select p.plan into v_plan from public.profiles as p
  where p.user_id = p_user and p.assistant_enabled and p.deletion_requested_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  -- Only another transcription: a question in progress does not block this one
  if exists (
    select 1 from public.assistant_requests as r
    where r.user_id = p_user and r.kind = 'voice' and r.status = 'reserved' and r.created_at > now() - interval '5 minutes'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;

  -- Without a question left the text could not be sent
  v_max := public.assistant_limit(v_plan, 'question');
  if public.assistant_used(p_user, 'voice') >= v_max or public.assistant_used(p_user, 'question') >= v_max then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;

  if public.assistant_spent(p_user) >= public.assistant_cost_limit(v_plan) then
    return jsonb_build_object('ok', false, 'reason', 'cost');
  end if;

  insert into public.assistant_requests (user_id, kind, cost_usd)
  values (p_user, 'voice', p_cost)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;
revoke execute on function public.reserve_assistant_voice(uuid, numeric) from public, anon, authenticated;
grant execute on function public.reserve_assistant_voice(uuid, numeric) to service_role;

-- As before, but a transcription in progress does not block a question: the person can write and send while it runs, also
-- when it was cancelled and the server has not finished it yet.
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
    where r.user_id = p_user and r.kind <> 'voice' and r.status = 'reserved' and r.created_at > now() - interval '5 minutes'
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
