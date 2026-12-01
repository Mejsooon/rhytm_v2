-- „Twój sport”: które sporty użytkownik śledzi (kafelki „Ten tydzień” na Dziś, filtr w Sporcie)
-- i cele sesji w tygodniu dla innych sportów. Klucz: 'run', 'gym' albo nazwa aktywności małymi literami;
-- wartość: {"on": boolean, "goal": liczba | null}. Brak klucza: bieg i siłownia włączone, reszta wyłączona.
-- Cele biegu i treningów zostają w km_goal_* i workouts_goal_*. Nowa kolumna dziedziczy granty i RLS profiles.
alter table public.profiles
  add column tracked_sports jsonb not null default '{}'
    constraint profiles_tracked_sports_check check (jsonb_typeof(tracked_sports) = 'object');
