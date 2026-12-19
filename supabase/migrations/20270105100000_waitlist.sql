-- Waiting list of the marketing site. Removes nothing; the app does not read it.
-- The site calls join_waitlist with the publishable key. Nobody but an administrator can read the addresses.

create table public.waitlist (
  email text primary key check (email = lower(btrim(email)) and char_length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  locale text not null default 'pl' check (locale in ('pl', 'en')),
  created_at timestamptz not null default now()
);
create index waitlist_created_at_idx on public.waitlist (created_at);
alter table public.waitlist enable row level security;
revoke all on public.waitlist from anon, authenticated;

-- Returns nothing, also for an address that is already there: the answer must not tell who is on the list
create function public.join_waitlist(p_email text, p_locale text default 'pl')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The form has no captcha, so a flood stops here instead of filling the database
  if (select count(*) from public.waitlist as w where w.created_at > now() - interval '1 hour') >= 300 then
    raise exception 'waitlist_busy';
  end if;
  insert into public.waitlist (email, locale)
  values (lower(btrim(p_email)), case when p_locale = 'en' then 'en' else 'pl' end)
  on conflict (email) do nothing;
end;
$$;
revoke execute on function public.join_waitlist(text, text) from public, authenticated;
grant execute on function public.join_waitlist(text, text) to anon;
