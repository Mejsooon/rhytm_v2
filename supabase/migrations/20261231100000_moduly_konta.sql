-- Logowanie i Onboarding (spec 2026-12-16): moduły na koncie. Niczego nie usuwa.
-- Konta po onboardingu zachowują wszystkie pięć modułów; nowe i te w trakcie kreatora zaczynają od pustej listy.

alter table public.profiles
  add column modules text[] not null default array['pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie']
    constraint profiles_modules_check check (
      modules <@ array['pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie'] and cardinality(modules) <= 5
    );
alter table public.profiles alter column modules set default '{}';
update public.profiles as p set modules = '{}' where p.onboarded_at is null;

-- Plan Free: najwyżej 3 moduły. Liczy się tylko dodawanie, więc konto z pięcioma niczego nie traci, a usuwać można zawsze.
-- Ta sama liczba jest w src/features/plan/limits.ts.
create function public.profile_modules_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_wszystkie constant text[] := array['pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie'];
begin
  -- Bez powtórzeń i w stałej kolejności; nieznaną wartość odrzuci check kolumny
  if new.modules <@ c_wszystkie then
    new.modules := array(
      select m.klucz
      from unnest(c_wszystkie) with ordinality as m (klucz, nr)
      where m.klucz = any (new.modules)
      order by m.nr
    );
  end if;
  -- Limit dotyczy klienta; administrator (SQL, service_role) ustawia moduły dowolnie
  if current_user in ('anon', 'authenticated')
    and new.plan = 'free' and cardinality(new.modules) > 3 and not new.modules <@ old.modules then
    raise exception 'limit_free:modules';
  end if;
  return new;
end;
$$;
revoke execute on function public.profile_modules_limit() from public, anon, authenticated;
create trigger profiles_modules_limit
  before update of modules on public.profiles
  for each row execute function public.profile_modules_limit();

-- Powiadomienia z modułu, którego nie ma na koncie, nie powstają: ani na liście, ani jako push.
-- Wyzwalacz zamiast zmian w funkcjach crona: każdy rodzaj przechodzi przez jedną z tych dwóch tabel.
create function public.skip_removed_module()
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
  return new;
end;
$$;
revoke execute on function public.skip_removed_module() from public, anon, authenticated;
create trigger notifications_skip_removed_module
  before insert on public.notifications
  for each row execute function public.skip_removed_module();
create trigger push_log_skip_removed_module
  before insert on public.push_log
  for each row execute function public.skip_removed_module();
