# Northwind, etap 5 (Sport), część 1: web i migracja — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sport na komputerze wygląda i działa jak `NWSport`, `NWSportCalendar`, `NWSportEmpty`, `NWSportPole`, `NWRunDialog`, `NWActivityDialog`, `NWGymLog`, `NWGymPlan`, `NWGymPlanEdit`, `NWGymSummary`, `NWExerciseDetail`, `NWWorkoutTemplates`. Telefon (`MNSport*`, `MNGym*`, `MNRunNew`, `MNActivityForm`, `MNExerciseDetail`, `MNWorkoutTemplates`) to osobny PR (część 2).

**Architecture:** Dane sesji (`sport_sessions`, `runs`, `activities`, `gym_sets`, szablony, `template_skips`) i większość akcji zostają. Dochodzą: status treningu liczony z istniejących pól plus nowa kolumna `started_at`, jedna lista treningów (tabela) zamiast przeglądu z wykresem, wbudowane widoki (Wszystkie / Ten tydzień / Rekordy) i zapisane widoki użytkownika (tabela `sport_views`). Okna i ekrany siłowni dostają układ makiet; logika (store siłowni, serie, rekordy 1RM) bez zmian.

**Tech Stack:** Next.js 16, React 19, Tailwind 4 (tokeny etapu 0), `@/components/controls`, Supabase (migracja + pgTAP w CI), Vitest, Playwright (CI).

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 5). Makiety czytać razem ze skryptem (`renderVals`); zrzuty: `PW_CHANNEL=chrome pnpm -s mockups:shots <Nazwa>`.

## Global Constraints

- Gałąź `feat/northwind-sport` od `main`. Komentarze i teksty UI po polsku; kod płaski; w SQL aliasy z jawnym `AS`. Bez nowych zależności.
- **Migracja** `supabase/migrations/20261213100000_sport_northwind.sql` z testem pgTAP w `supabase/tests/`; **uruchamia ją Mejson** (`pnpm exec supabase db push --remote`). Kod, który wymaga nowej bazy, scalam dopiero po jego potwierdzeniu. Migracja tylko dodaje (kolumna nullable, nowa tabela), nic nie usuwa.
- Nazwy dostępne dla e2e i testów zostają, gdzie makieta ich nie zmienia; nowe teksty z makiet: „Dodaj trening”, „Szablony”, „Kalendarz”, „Lista”, „Filtruj”, „Sortuj”, „Szukaj treningów”, „Rozpocznij”, „Zmień termin”, „Pomiń”, „Nowy widok”, „Zapisz bieg”, „Zaplanuj”, „Zapisz zmiany”, „Usuń trening”, „Powtórz trening”.
- Statusy i kolory plakietek: Zaplanowany (szary), W toku (niebieski), Zrobiony (zielony), Pominięty (czerwony); plakietka „rekord” żółta.
- Tydzień od `weekStart`, zegar 12/24 (`clock`), „Twój sport” (`tracked_sports`) i cele tygodnia (`km_goal_*`, `workouts_goal_*`, cele innych sportów) zostają zgodne z ustawieniami.
- Przed commitem testy dotkniętych plików zielone; na końcu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`. Trailer commita z system-reminder (Claude Sonnet 5.5) oraz `Claude-Session`.

## Decyzje Claude'a (do „Do decyzji”)

| Decyzja | Koszt pomyłki |
|---|---|
| **Status „W toku”** = sesja z `started_at` i bez `completed` (decyzja Mejsona 2.12: kolumna w migracji). „Rozpocznij” ustawia `started_at`. | Niski (kolumna nullable). |
| **Podział etapu** (decyzja Mejsona 2.12): web z migracją teraz, telefon w drugim PR. | Telefon czeka na PR 2. |
| **Widoki**: trzy wbudowane (Wszystkie treningi, Ten tydzień, Rekordy) liczone w kodzie, „Nowy widok” zapisuje do `sport_views` (nazwa + filtr rodzaju/statusu + wyszukiwanie + sortowanie). Bez przeciągania kolejności i bez współdzielenia. | Średni: jeśli widoki mają być edytowalne (zmiana nazwy, kolejność), to osobny pakiet. |
| **Pominięty** = wystąpienie szablonu z `template_skips` albo zaplanowana sesja ręcznie pominięta (`completed=false` + wpis w nowej kolumnie `skipped_at`). | Niski. |
| **Rekordy** (karta) z `runRecords` + `sportRecords` (1RM, najdłuższy bieg, czasy); makieta pokazuje 3 ostatnie z plakietką rodzaju. | Niski. |
| **Plan tygodnia** w szablonach to widok istniejących dni szablonów; bez edycji dni z tej karty. | Niski. |
| **„Zrobiłem… Rozpocznij trening”** w siłowni startuje licznik czasu przez `started_at` (nie osobny zegar po stronie bazy). | Niski. |
| Ekran ćwiczenia: karta „Następny trening” z „Cel na ostatnią serię” liczona jako ostatnia seria + 1 powtórzenie (jak w makiecie). | Niski. |

## Review Focus

1. Trening zaplanowany z szablonu bez zapisanej sesji (`t:{id}:{data}`): status „Zaplanowany”, „Pomiń” zapisuje `template_skips` i trening znika z „Następnego”; po północy „Zaplanowany” z dniem minionym jest „Pominięty”, nie „Zaplanowany”. (Zadania 2, 3)
2. Konto bez treningów, bez biegu (tylko siłownia) i z jednym „Twoim sportem”: brak „NaN”, „0/0”, dzielenia przez zero w „Śr. tempo”, celu tygodnia i rekordach; karty ukrywają to, czego nie ma. (Zadania 2, 4, 9)
3. Wyszukiwanie, filtr i sortowanie razem z zakładką widoku: zmiana zakładki nie gubi wyszukiwania; zapisany widok z nieistniejącym już sportem się nie wysypuje. (Zadania 2, 5)
4. „W toku” po odświeżeniu strony i dla sesji starszej niż doba (zapomniany start): nie blokuje „Rozpocznij” innego treningu, wraca do „Zrobiony” po odhaczeniu. (Zadania 1, 3)
5. Okna zapisu (bieg, inny sport, zaplanuj, zmień termin): błąd serwera zostawia okno otwarte z komunikatem, a „Usuń trening” prosi o potwierdzenie i działa z „Cofnij”. (Zadanie 6)

---

### Task 1: Migracja i typy

**Files:** Create `supabase/migrations/20261213100000_sport_northwind.sql`, `supabase/tests/sport_northwind.test.sql`; Modify typy bazy (`src/lib/supabase/types.ts` lub odpowiednik, jak przy `20261212100000_twoj_sport.sql`), `model.ts` (`SessionRow` dostaje nowe pola).
**Interfaces — Produces:** `sport_sessions.started_at timestamptz null`, `sport_sessions.skipped_at timestamptz null`; tabela `sport_views(id uuid pk, user_id uuid fk, name text 1–40, filter jsonb, position int, created_at)` z RLS „własne wiersze”, kaskadą z `auth.users`, limitem 20 widoków na użytkownika (trigger lub check w akcji).

- [ ] **Step 1:** Test pgTAP: kolumny istnieją i są nullable; RLS `sport_views` (inny użytkownik nie widzi wierszy); `name` pusty odrzucony; kaskada przy usunięciu użytkownika.
- [ ] **Step 2:** FAIL w CI (lokalnie nie ma Dockera) → **Step 3:** migracja z komentarzami po polsku → **Step 4:** typy i `SessionRow`; `pnpm -s typecheck`. Commit `feat(northwind): migracja sportu (started_at, skipped_at, sport_views)`. Podaj Mejsonowi polecenie `db push` na końcu etapu.

### Task 2: Model statusów, tabela i widoki (czysta logika)

**Files:** Modify `model.ts`, `overview-model.ts`; Create `sport-table-model.ts` + `sport-table-model.test.ts`.
**Interfaces — Produces:** `type SportStatus = "planned" | "in_progress" | "done" | "skipped"`; `sportStatus(item: SportItem, today: IsoDate): SportStatus`; `type SportViewFilter = { kind: Filtr | "planned"; status: SportStatus | null; query: string; sort: { by: "date" | "title" | "distance" | "duration" | "effort"; dir: "asc" | "desc" } }`; `BUILTIN_VIEWS` (Wszystkie treningi, Ten tydzień, Rekordy); `applyView(items, filter, ctx): SportItem[]`; `weekGoalProgress(items, profile, weekStart, today)` → `{ label, done, goal, remainingText }[]`; `nextTraining(items, today)`; `recentRecords(items, dane, n)`; `headlineStats(items, ctx)` (Ten tydzień x / y, Bieg w listopadzie, Śr. tempo, Objętość siłowni, Pominięte).
- [ ] **Step 1:** Testy: status dla zrobionego, w toku (`started_at`), zaplanowanego w przyszłości, planu z dniem minionym (= pominięty), wystąpienia szablonu z `template_skips`; `applyView` (filtr rodzaju, szukanie bez wielkości liter i polskich znaków, sortowanie stabilne); `headlineStats` bez biegów (brak `NaN`); `weekGoalProgress` z celem 0 / null.
- [ ] **Step 2:** FAIL → **Step 3:** implementacje (rozszerzyć `SportItem` o `status`, `startedAt`, `skippedAt`, `loadSportMonth`/`loadSportAll` mapują nowe kolumny) → **Step 4:** PASS. Commit `feat(northwind): statusy treningów i model listy sportu`.

### Task 3: Akcje serwera

**Files:** Modify `actions.ts` (+ testy), `schemas.ts`; Create `view-actions.ts` + test.
**Interfaces — Produces:** `startSession(id)` (ustawia `started_at`, gdy brak), `skipSession(id)` (`skipped_at`), `rescheduleSession({ id, date, start, end, showInCalendar })`, dla wystąpienia szablonu: `skipTemplateOccurrence` (istnieje — użyć), `saveSportView({ name, filter })`, `deleteSportView(id)`; wszystkie zwracają `ActionResult`, sprawdzają `auth` i własność wiersza.
- [ ] **Step 1:** Testy akcji (mocki Supabase jak w `actions.test.ts`): niezalogowany → błąd; obcy wiersz → błąd; `started_at` nie nadpisuje istniejącego; limit 20 widoków; nazwa 1–40 znaków.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja → **Step 4:** PASS. Commit `feat(northwind): akcje sportu (start, pominięcie, termin, widoki)`.

### Task 4: Nagłówek, kafelki i karty Sportu (web)

**Files:** Modify `sport-view.tsx`, `overview.tsx` (dziś przegląd z wykresem — zastępują go: wiersz metryk + trzy karty), Create `sport-cards.tsx` (Cel tygodnia, Następny trening, Rekordy), `sport-header.tsx`; testy `sport-view.test.tsx`, `sport-cards.test.tsx`.
**Interfaces — Consumes:** Task 2 (`headlineStats`, `weekGoalProgress`, `nextTraining`, `recentRecords`), Task 3 (`startSession`, `skipSession`, `rescheduleSession`).
- [ ] **Step 1:** Testy: pasek górny („Szablony”, „Kalendarz”, „Dodaj trening” z menu: Bieg / Siłownia / Inny sport); h1 „Sport” z podtytułem „Listopad: 42,4 km biegu · 4 treningi na siłowni · …”; wiersz metryk; karta „Cel tygodnia” (paski, „jeszcze 18,9 km do końca niedzieli”); „Następny trening” z „Rozpocznij”, „Zmień termin”, „Pomiń”; „Rekordy” z plakietkami rodzaju; stan bez celu / bez następnego treningu.
- [ ] **Step 2:** FAIL → **Step 3:** przebranie wg `NWSport`; stary przegląd i wykres usunąć razem z martwym kodem (`overview-chart.tsx` jeśli nieużywany) → **Step 4:** PASS. Commit `feat(northwind): nagłówek i karty Sportu`.

### Task 5: Tabela treningów, widoki i kalendarz (web)

**Files:** Create `sport-table.tsx`, `sport-views-bar.tsx` (zakładki widoków + „Nowy widok” + stopka „1–16 z 16”), `sport-filters.tsx`; Modify `sport-view.tsx`, `month-calendar.tsx` (kolumna „Σ tydz.”, legenda, przerywana ramka = plan); testy.
**Interfaces — Consumes:** Task 2 (`applyView`, `BUILTIN_VIEWS`), Task 3 (`saveSportView`, `deleteSportView`).
- [ ] **Step 1:** Testy: zakładki rodzaju (Wszystkie 16 / Bieg 7 / Siłownia 6 / Inny sport 3 / Zaplanowane 4) z licznikami; kolumny (Trening, Status, Data, Dystans / objętość, Tempo / serie, Czas, Wysiłek, Notatka); plakietka „rekord”; zaznaczanie wierszy; „Filtruj”/„Sortuj”/szukanie; „Nowy widok” zapisuje i dodaje zakładkę, usunięcie z menu zakładki; przełącznik Lista/Kalendarz zachowuje wyszukiwanie; kalendarz: Σ tygodnia z km i liczbą treningów, zaplanowane z przerywaną ramką, pominięty przekreślony.
- [ ] **Step 2:** FAIL → **Step 3:** przebranie wg `NWSport`, `NWSportCalendar` (komponent tabeli z `@/components/controls`, jeśli pasuje) → **Step 4:** PASS. Commit `feat(northwind): tabela treningów, widoki i kalendarz sportu`.

### Task 6: Okna: bieg, inny sport, zaplanuj, zmień termin

**Files:** Modify `run-dialog.tsx`, `activity-dialog.tsx`, `gym-plan-dialog.tsx` (+ testy), Create `reschedule-dialog.tsx`.
- [ ] **Step 1:** Testy wg `NWRunDialog` (rodzaj biegu, data/start/dystans/czas, kafelki Tempo / Kcal / „Tydzień po zapisie”, Trudność 1–10, notatka, przełącznik „Pokaż w kalendarzu jako blok”, „Zapisz bieg”), `NWActivityDialog` (wyszukiwarka sportu, chipy z kolorem, Status Wykonana/Zaplanowana, „Zapisz: Tenis”), `NWGymPlan` („Zaplanuj trening na siłowni”: wybór szablonu, Dziś/Jutro/Inny dzień, Od/Do, długość 45/60/75/90 min, „Zaplanuj”), „Zmień termin treningu” (`NWGymPlanEdit`, „Usuń trening” z potwierdzeniem i „Cofnij”); błąd serwera zostawia okno otwarte.
- [ ] **Step 2:** FAIL → **Step 3:** przebranie; logika zapisów bez zmian → **Step 4:** PASS. Commit `feat(northwind): okna sportu`.

### Task 7: Siłownia: dziennik, podsumowanie

**Files:** Modify `gym-log.tsx`, `gym-summary.tsx`, `gym-dialogs.tsx`, `use-gym-store.ts` (tylko `started_at` przez `startSession`), `src/app/(app)/sport/trening/[id]/page.tsx` w razie potrzeby; testy.
- [ ] **Step 1:** Testy wg `NWGymLog`: okruszki „Sport / Push”, przełącznik Push/Pull/Nogi/Pusty, kafelki (Czas, Objętość, Serie, Rekordy), baner „Gotowy na Push? …” z „Rozpocznij” (ustawia `started_at`, licznik rusza), karta ćwiczenia (plakietka Czeka/w toku, „Przerwa 2:00”, kolumny Seria/Poprzednio/kg/Powt./✓, „Dodaj serię”), kolumna „Plan treningu”, „Objętość · Push”, „Skróty”; `NWGymSummary`: nagłówek ze statusem „zakończony”, kafelki, lista ćwiczeń z plakietką „rekord”, „Rekordy z tego treningu”, „W kalendarzu”, „Powtórz trening”.
- [ ] **Step 2:** FAIL → **Step 3:** przebranie → **Step 4:** PASS. Commit `feat(northwind): dziennik i podsumowanie treningu`.

### Task 8: Ćwiczenie i szablony

**Files:** Modify `exercise-detail.tsx`, `exercise-chart.tsx`, `templates-list.tsx`, `template-editor.tsx` (okno/układ wg makiet); testy.
- [ ] **Step 1:** Testy wg `NWExerciseDetail` (kafelki Szac. 1RM / Treningi / Serie robocze / Objętość; wykres z przełącznikami Szac. 1RM / Najcięższa seria / Objętość i 8 tyg. / Wszystko; „Następny trening” z celem; „Rekordy” z plakietką „nowy”; Historia z „Pokaż wszystkie (n)”; przełącznik „Z masą ciała”, „Zmień nazwę”) i `NWWorkoutTemplates` („Plan tygodnia” z dniami, zakładki Wszystkie / W planie tygodnia / Bez dnia, karty szablonów z „Edytuj” i „Zacznij”, „Nowy szablon”, „Pusty trening”, szukanie).
- [ ] **Step 2:** FAIL → **Step 3:** przebranie → **Step 4:** PASS. Commit `feat(northwind): ćwiczenie i szablony treningów`.

### Task 9: Stan pusty, „Twój sport”, e2e, dokumentacja i przegląd

**Files:** Modify `sport-empty.tsx`, `sport-view.tsx` (wariant „Twój sport: X” wg `NWSportPole`: lista przefiltrowana do jednego sportu, cele jako „sesje”), `e2e/sport*.spec.ts`, `e2e/visual.spec.ts`; Create wpis w `docs/superpowers/dziennik/2026-12-02.md`, aktualizacja `stan-projektu.md`, `odlozone.md`.
- [ ] **Step 1:** Testy: pusty stan „Zacznij od pierwszego treningu” z trzema przyciskami i kartą „Co tu zobaczysz”; „Twój sport: Pole dance” (nagłówek, cel w sesjach, zakładki „Pole dance 5 / Zaplanowane 2”). e2e: selektory dla nowych tekstów, test „Dodaj trening → Bieg → Zapisz bieg → wiersz w tabeli ze statusem Zrobiony”, test „Pomiń” zaplanowanego treningu, test „Nowy widok”.
- [ ] **Step 2:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone; zrzuty makiet (`mockups:shots NWSport` itd.) obok aplikacji (web 1440 px) w Playwright na koncie testowym.
- [ ] **Step 3:** Przegląd całej gałęzi przez subagenta (model opus, `review-package`), jedna runda poprawek RED→GREEN, dziennik i „Do decyzji”, `stan-projektu.md`. Push, PR, CI. **Migrację uruchamia Mejson przed scaleniem** (`pnpm exec supabase db push --remote`); scalenie dopiero po „scal do main” i po jego potwierdzeniu, że migracja przeszła.
