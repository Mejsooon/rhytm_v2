-- New monthly limits of the assistant (prices and limits decided on 2026-12-25).
-- Removes nothing and runs AFTER the code: the new code stops at the new limits by itself, the old one would show the old ones.

-- Requests per month. An unknown plan or kind gets 0.
create or replace function public.assistant_limit(p_plan text, p_kind text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_kind
    when 'question' then case p_plan when 'free' then 10 when 'pro' then 100 when 'ultra' then 200 end
    when 'deep' then case p_plan when 'free' then 0 when 'pro' then 30 when 'ultra' then 100 end
    when 'plan' then case p_plan when 'free' then 1 when 'pro' then 8 when 'ultra' then 30 end
  end, 0);
$$;
revoke execute on function public.assistant_limit(text, text) from public, anon, authenticated;

-- USD per month. An unknown plan gets 0.
create or replace function public.assistant_cost_limit(p_plan text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_plan when 'free' then 1 when 'pro' then 5 when 'ultra' then 10 end, 0)::numeric;
$$;
revoke execute on function public.assistant_cost_limit(text) from public, anon, authenticated;
