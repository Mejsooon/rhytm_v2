-- Dziś v3: statusy wystąpień bloków (zrobione / niezrobione z powodem, licznik przeniesień)
-- i granica historii w profilu. Klucz (block_id, occurrence_date) jak w tasks i block_exceptions:
-- occurrence_date to ORYGINALNA data wystąpienia serii (dla bloku jednorazowego data z start_local).
-- Migracja nie usuwa danych.
-- Uruchomić PRZED scaleniem kodu Dziś v3 (nowy kod czyta tabelę i kolumnę).

create table public.block_statuses (
  block_id uuid not null references public.blocks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  occurrence_date date not null,
  -- Wszystkie check-i nazwane jawnie (automatyczna nazwa check-u kolumny reason kolidowała z warunkiem tabeli).
  status text constraint block_statuses_status_check check (status in ('done', 'missed')),
  reason text constraint block_statuses_reason_values_check
    check (reason in ('no_time', 'tired', 'unexpected', 'forgot')),
  moves smallint not null default 0 constraint block_statuses_moves_check check (moves between 0 and 999),
  moved_at timestamptz,
  decided_at timestamptz,
  primary key (block_id, occurrence_date),
  -- Powód tylko przy „niezrobione”.
  constraint block_statuses_reason_only_missed_check check (reason is null or status = 'missed'),
  -- Data decyzji jest wtedy i tylko wtedy, gdy jest status.
  constraint block_statuses_decided_check check ((status is null) = (decided_at is null))
);

-- Wczytywanie Dziś i statystyk: statusy użytkownika w zakresie dat
create index block_statuses_user_id_occurrence_date_idx on public.block_statuses (user_id, occurrence_date);

alter table public.block_statuses enable row level security;

-- Własne wiersze, a blok musi należeć do tego samego użytkownika (wzór block_exceptions).
create policy "block_statuses_select_own" on public.block_statuses
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "block_statuses_insert_own" on public.block_statuses
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.blocks as b
      where b.id = block_statuses.block_id and b.user_id = (select auth.uid())
    )
  );

create policy "block_statuses_update_own" on public.block_statuses
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.blocks as b
      where b.id = block_statuses.block_id and b.user_id = (select auth.uid())
    )
  );

create policy "block_statuses_delete_own" on public.block_statuses
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Jawne uprawnienia (chmura Supabase nie nadaje ich automatycznie); dostęp do wierszy ogranicza RLS.
grant select, insert, update, delete on public.block_statuses to authenticated;
grant all on public.block_statuses to service_role;

-- Granica historii: istniejące profile dostają dzień migracji, nowe dzień założenia profilu.
-- Wystąpienia sprzed granicy mają status pochodny i nie trafiają do „Do potwierdzenia”.
-- Nowa kolumna dziedziczy granty i RLS profiles.
alter table public.profiles
  add column block_status_since date not null default current_date;
