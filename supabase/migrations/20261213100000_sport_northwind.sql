-- Sport w Northwind: pominięte sesje i zapisane widoki listy treningów.
-- Status „W toku” używa istniejącej kolumny started_at (migracja siłowni 20261203100000).

alter table public.sport_sessions
  add column skipped_at timestamptz;

-- Zapisane widoki listy treningów użytkownika (wbudowane trzy widoki siedzą w kodzie).
create table public.sport_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  -- Filtr: {"kind": "all|run|gym|other|planned", "status": null|"planned|in_progress|done|skipped", "query": "", "sort": {"by": "...", "dir": "asc|desc"}}
  filter jsonb not null default '{}' check (jsonb_typeof(filter) = 'object'),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index sport_views_user_id_idx on public.sport_views (user_id);

-- Limit 20 widoków na użytkownika
create function public.sport_views_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.sport_views as v where v.user_id = new.user_id) >= 20 then
    raise exception 'Limit 20 widoków sportu' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger sport_views_limit_trg before insert on public.sport_views
  for each row execute function public.sport_views_limit();

alter table public.sport_views enable row level security;
create policy "sport_views_own" on public.sport_views
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.sport_views to authenticated;
grant all on public.sport_views to service_role;
