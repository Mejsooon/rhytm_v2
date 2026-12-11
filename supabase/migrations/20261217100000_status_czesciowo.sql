-- Dziś wg „Rhytm Data Design”: status wystąpienia „częściowo” (okno „Zakończ” → „Zapisz blok jako: Częściowo”).
-- Rozszerza check block_statuses.status o 'partial'. Migracja nie usuwa danych.
-- Kolejność dowolna: kod działa też na starej bazie (przy 23514 zapisuje „zrobione”).

alter table public.block_statuses drop constraint block_statuses_status_check;
alter table public.block_statuses add constraint block_statuses_status_check
  check (status in ('done', 'missed', 'partial'));
