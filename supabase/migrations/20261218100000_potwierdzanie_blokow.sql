-- Kalendarz K2: potwierdzanie bloków (Ustawienia → Kalendarz → „Potwierdzanie bloków”).
-- Nowe kolumny dziedziczą granty i RLS tabeli profiles. Migracja nie usuwa danych.
-- Uruchomić PRZED scaleniem kodu K2 (Dziś i Ustawienia czytają te kolumny).
alter table public.profiles
  add column confirm_ask boolean not null default true,
  add column evening_summary boolean not null default true,
  -- Początek trybu wieczornego Dziś w minutach od północy: 19:00–23:00 co 30 min
  add column evening_summary_min smallint not null default 1260
    constraint profiles_evening_summary_min_check
      check (evening_summary_min between 1140 and 1380 and evening_summary_min % 30 = 0),
  add column auto_routines boolean not null default true;
