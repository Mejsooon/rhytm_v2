-- Plan Free/Pro: limity Free (5 stron, 10 nawyków, 3 szablony treningów) pilnowane w bazie.
-- Niczego nie usuwa. Istniejące konta dostają 'pro', nowe startują na 'free'.

alter table public.profiles
  add column plan text not null default 'pro'
    constraint profiles_plan_check check (plan in ('free', 'pro'));
alter table public.profiles alter column plan set default 'free';

-- Użytkownik edytuje swój profil przez RLS, ale planu zmienić nie może (tylko SQL z panelu / service_role).
create function public.guard_plan()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.plan is distinct from old.plan and current_user in ('anon', 'authenticated') then
    raise exception 'plan zmienia tylko administrator' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_plan() from public, anon, authenticated;
create trigger profiles_plan_guard
  before update of plan on public.profiles
  for each row execute function public.guard_plan();

-- Czy nawyk jest aktywny: najnowsza wersja harmonogramu (z pominięciem p_bez) nie jest 'paused'; brak wersji = aktywny.
create function public.habit_is_active(p_habit uuid, p_bez date default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.schedule_type <> 'paused' from public.habit_schedules as s
     where s.habit_id = p_habit and s.valid_from is distinct from p_bez
     order by s.valid_from desc limit 1),
    true);
$$;

-- Rzuca 'limit_free:<rodzaj>', gdy konto Free ma już komplet (liczone przed dodaniem nowej pozycji).
create function public.check_plan_limit(p_user uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ile integer;
begin
  -- Blokada na użytkownika: dwa równoległe dodania nie przeskoczą limitu
  perform pg_advisory_xact_lock(hashtextextended('plan:' || p_user::text, 0));
  if (select p.plan from public.profiles as p where p.user_id = p_user) is distinct from 'free' then
    return;
  end if;
  if p_kind = 'pages' then
    select count(*) into v_ile from public.pages as p
    where p.user_id = p_user and p.deleted_at is null and not p.is_system;
    if v_ile >= 5 then raise exception 'limit_free:pages'; end if;
  elsif p_kind = 'habits' then
    select count(*) into v_ile from public.habits as h
    where h.user_id = p_user and public.habit_is_active(h.id);
    if v_ile >= 10 then raise exception 'limit_free:habits'; end if;
  elsif p_kind = 'templates' then
    select count(*) into v_ile from public.workout_templates as t where t.user_id = p_user;
    if v_ile >= 3 then raise exception 'limit_free:templates'; end if;
  end if;
end;
$$;

create function public.pages_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Nowa strona albo przywrócenie z kosza
  if not new.is_system and new.deleted_at is null then
    if tg_op = 'INSERT' then
      perform public.check_plan_limit(new.user_id, 'pages');
    elsif old.deleted_at is not null then
      perform public.check_plan_limit(new.user_id, 'pages');
    end if;
  end if;
  return new;
end;
$$;
create trigger pages_plan_limit
  before insert or update of deleted_at on public.pages
  for each row execute function public.pages_plan_limit();

create function public.habits_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_plan_limit(new.user_id, 'habits');
  return new;
end;
$$;
create trigger habits_plan_limit
  before insert on public.habits
  for each row execute function public.habits_plan_limit();

-- Przywrócenie z archiwum: zmiana wersji, po której nieaktywny nawyk znów jest aktywny.
create function public.habit_schedules_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wiersz public.habit_schedules;
  v_bedzie boolean;
begin
  -- Kasowanie bez użytkownika to usuwanie konta (kaskada może zdjąć wersje przed nawykiem): nie blokujemy
  if tg_op = 'DELETE' and auth.uid() is null then
    return old;
  end if;
  if tg_op = 'DELETE' then v_wiersz := old; else v_wiersz := new; end if;

  -- Kaskada po usunięciu nawyku (nawyku już nie ma) przechodzi zawsze; aktywny nawyk niczego nie dokłada
  if not exists (select 1 from public.habits as h where h.id = v_wiersz.habit_id)
     or public.habit_is_active(v_wiersz.habit_id) then
    return v_wiersz;
  end if;

  if tg_op = 'DELETE' then
    v_bedzie := public.habit_is_active(old.habit_id, old.valid_from);
  else
    v_bedzie := new.schedule_type <> 'paused' and not exists (
      select 1 from public.habit_schedules as s
      where s.habit_id = new.habit_id and s.valid_from > new.valid_from);
  end if;
  if v_bedzie then
    perform public.check_plan_limit(v_wiersz.user_id, 'habits');
  end if;
  return v_wiersz;
end;
$$;
create trigger habit_schedules_plan_limit
  before insert or update or delete on public.habit_schedules
  for each row execute function public.habit_schedules_plan_limit();

create function public.workout_templates_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_plan_limit(new.user_id, 'templates');
  return new;
end;
$$;
create trigger workout_templates_plan_limit
  before insert on public.workout_templates
  for each row execute function public.workout_templates_plan_limit();

revoke execute on function public.habit_is_active(uuid, date) from public, anon, authenticated;
revoke execute on function public.check_plan_limit(uuid, text) from public, anon, authenticated;
revoke execute on function public.pages_plan_limit() from public, anon, authenticated;
revoke execute on function public.habits_plan_limit() from public, anon, authenticated;
revoke execute on function public.habit_schedules_plan_limit() from public, anon, authenticated;
revoke execute on function public.workout_templates_plan_limit() from public, anon, authenticated;
