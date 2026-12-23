-- Assistant: which plan used up the monthly limit, so that a correction of it can stay free.
-- Removes nothing and runs BEFORE the code: the current code neither writes nor reads these columns.

-- null = not a plan, or a plan from before this migration. Written only by the server: users have just SELECT here.
alter table public.assistant_requests
  add column plan_kind text check (plan_kind in ('week', 'run', 'gym', 'meals')),
  add column plan_dates date[],
  add constraint assistant_requests_plan_check
    check ((plan_kind is null) = (plan_dates is null) and (plan_kind is null or kind = 'plan'));
