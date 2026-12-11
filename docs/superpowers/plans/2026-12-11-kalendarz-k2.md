# Kalendarz K2 — Potwierdzanie bloków — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Sekcja „:: 03 · Potwierdzanie bloków” w Ustawieniach → Kalendarz z trzema przełącznikami (i godziną podsumowania), działająca na ekranie Dziś.

**Architecture:** Migracja dodaje 4 kolumny do `profiles`; `CalendarSettings` i zapis (`saveCalendarSettings`) dostają nowe pola; `loadToday` czyta je i przekazuje do `flowMode` (tryb „koniec bloku” i wieczorny) oraz do logiki odhaczania zadań (rutyny).

**Spec:** `docs/superpowers/specs/2026-12-11-kalendarz-design.md`, sekcja „K2 — cele”. Makieta: `docs/design/mockups/CMSettings.dc.html` sekcja `cal` („:: 03 · Potwierdzanie bloków”, wiersze `ask`, `sum` + `sumAt` 19:00–23:00 co 30 min, `auto`).

## Global Constraints

- Migracja `supabase/migrations/20261218100000_potwierdzanie_blokow.sql` + test pgTAP `supabase/tests/potwierdzanie_blokow.test.sql`; kolumny `profiles`: `confirm_ask boolean not null default true`, `evening_summary boolean not null default true`, `evening_summary_min smallint not null default 1260` z checkiem `evening_summary_min between 1140 and 1380 and evening_summary_min % 30 = 0`, `auto_routines boolean not null default true`. Ręcznie dopisane typy w `src/types/database.ts` (Row/Insert/Update), jak poprzednie migracje.
- Migrację na produkcję puszcza Mejson; PR scalany dopiero po jego potwierdzeniu.
- „Rutyna” = blok cykliczny (decyzja Claude ze specu). Auto-oznaczenie tylko dla wystąpień o statusie „Trwa” albo „Do potwierdzenia” (nie dla przyszłych), przez `setBlockStatus` „done”, z toastem i „Cofnij” (zdejmuje status).
- Opis „Pytaj »Jak poszło?«” mówi tylko o ekranie Dziś (bez obietnicy powiadomienia).
- Kod płaski, polskie teksty, `AS` w SQL; testy tylko zachowania; trailer z CLAUDE.md.

## Review Focus

1. Stara baza bez kolumn: kod scalamy po migracji, ale `loadToday`/ustawienia nie mogą wywracać ekranu, jeśli kolumny jeszcze nie ma w trakcie wdrożenia — zachować domyślne wartości przy braku pola (Task 1).
2. Wyłączone podsumowanie wieczorne: „Podsumuj dzień” dalej dostępne ręcznie (Task 3).
3. Auto-rutyna przy cofnięciu odhaczenia ostatniego zadania: status „done” nadany automatycznie ma zniknąć razem z „Cofnij” zadania albo przez „Cofnij” toastu — bez rozjazdu (Task 3).

---

### Task 1: Migracja, typy i ustawienia w danych

**Files:** Create migracja + pgTAP (ścieżki wyżej); Modify `src/types/database.ts`, `src/features/calendar/settings.ts` (`CalendarSettings` + `confirmAsk`, `eveningSummary`, `eveningSummaryMin`, `autoRoutines`, domyślne `true/true/1260/true`), `src/features/calendar/settings-actions.ts` (zapis nowych pól z walidacją zakresu), `src/features/today/load-today.ts` (odczyt do `TodayData.profile`).
- [ ] pgTAP: kolumny istnieją z domyślnymi; check odrzuca 1150 i 1400; RLS jak inne pola profilu (właściciel może zmienić swoje).
- [ ] Testy logiki: `saveCalendarSettings` zapisuje nowe pola i odrzuca `eveningSummaryMin` spoza siatki; `loadToday` mapuje kolumny (brak → domyślne).
- [ ] Commit `feat(baza): potwierdzanie bloków w profilu`.

### Task 2: Sekcja „Potwierdzanie bloków” w Ustawieniach

**Files:** `src/features/settings/calendar-card.tsx` (albo nowy `confirm-card.tsx` obok, montowany w tej samej zakładce) + test.
- [ ] Testy zachowania: każdy przełącznik zapisuje swoje pole; zmiana godziny podsumowania zapisuje minuty; przy wyłączonym podsumowaniu wybór godziny jest nieaktywny; błąd zapisu cofa wartość.
- [ ] Wygląd wg makiety (ten sam styl co sekcja „:: 02 · Widok” z K1). Commit `feat(ustawienia): potwierdzanie bloków`.

### Task 3: Działanie na Dziś

**Files:** `src/features/today/flow-model.ts` (`flowMode` dostaje `confirmAsk`, `eveningSummary`, `eveningSummaryMin`), `src/features/today/today-view.tsx` (przekazanie ustawień, auto-rutyna przy odhaczeniu), testy `flow-model.test.ts`, `today-view.test.tsx`.
- [ ] Testy logiki `flowMode`: `confirmAsk: false` → brak trybu „ended”; `eveningSummaryMin: 1200` → tryb wieczorny od 20:00; `eveningSummary: false` → brak trybu wieczornego.
- [ ] Testy zachowania: odhaczenie ostatniego zadania trwającego bloku cyklicznego przy `autoRoutines` → `setBlockStatus` „done” + toast z „Cofnij” (zdejmuje status); blok jednorazowy albo `autoRoutines: false` → tylko dotychczasowa podpowiedź; „Podsumuj dzień” dostępne przy wyłączonym podsumowaniu.
- [ ] Commit `feat(dzis): potwierdzanie bloków wg ustawień`.

### Task 4: Dokumentacja

- [ ] Dziennik (wpis K2, „Do decyzji” z kosztem), `stan-projektu.md`, polecenie migracji dla Mejsona w opisie PR. Commit `docs: Kalendarz K2`.
