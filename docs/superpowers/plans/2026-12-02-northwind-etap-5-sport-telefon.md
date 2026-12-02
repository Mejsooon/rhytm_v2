# Northwind, etap 5 (Sport), część 2: telefon — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sport na telefonie (< 800 px) wygląda i działa jak `MNSport`, `MNSportEmpty`, `MNSportPole`, `MNSportCalendar`, `MNSportAdd`, `MNRunNew`, `MNActivityForm`, `MNGym`, `MNGymSummary`, `MNGymPlan`, `MNGymPlanEdit`, `MNWorkoutTemplates`, `MNExerciseDetail`.

**Architecture:** Bez migracji. Dane, akcje i logika z części 1 zostają (`sportStatus`, `nextTraining`, `weekGoalProgress`, `recentRecords`, `applyView`). Ekran główny telefonu (`MSport`) dostaje układ `MNSport`: czipy z licznikami, karta „Następny trening”, „Cel tygodnia”, karuzela rekordów, listy „Zaplanowane” i „{Miesiąc}” z akcjami pod „⋯”. Zakładka „Przegląd” (`MSportOverview`) znika; kalendarz otwiera ikona w nagłówku. Wspólne okna (bieg, inny sport, plan siłowni, dziennik i podsumowanie siłowni, szablony, ćwiczenie) dostają telefoniczny układ makiet poniżej 800 px.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, `@/components/controls`, Vitest, Playwright (CI).

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 5). Makiety czytać razem ze skryptem (`renderVals`); zrzuty: `PW_CHANNEL=chrome pnpm -s mockups:shots <Nazwa>`. `MNFilterSheet` to filtr Książek, należy do etapu 6.

## Global Constraints

- Gałąź `feat/northwind-sport-telefon` od `main` (9e0403f). Komentarze i teksty UI po polsku; kod płaski; bez nowych zależności; bez migracji.
- Web (≥ 800 px) bez zmian wyglądu; testy webu z części 1 zostają zielone.
- Teksty z makiet: „Dodaj trening”, „Kalendarz treningów”, „Następny trening”, „Rozpocznij”, „Zmień termin”, „Pomiń”, „Cel tygodnia”, „Rekordy {miesiąca}”, „Wszystkie”, „Zaplanowane”, „przesuń w lewo lub ⋯”, „Termin”, „Usuń”, „Pierwszy trening?”, „Jeszcze bez treningów”, „Twój sport · N sesje w tym tyg.”, „Nowa aktywność”, „Zaplanuj trening”, „Przenieś na …”, „Szablony”, „Jak się czułeś?”.
- Plakietki statusów jak na webie: zaplanowany (szary), w toku (niebieski), zrobiony (zielony), pominięty (czerwony); „rekord” żółta.
- Cele dotyku ≥ 44 px; tydzień od `weekStart`, zegar z `clock`.
- Przed commitem testy dotkniętych plików zielone; na końcu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`. Trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Decyzje (Mejson 2.12 i Claude) — do „Do decyzji”

| Decyzja | Koszt pomyłki |
|---|---|
| **Trasa i Buty** w biegu pominięte (Mejson: brak miejsca w bazie) → `odlozone.md`. | Niski. |
| **Plan siłowni**: tylko układ (szablon, pasek dni, godziny, przycisk z datą); „Powtarzaj co tydzień”, przypomnienie, kolizja z kalendarzem i „Ten i następne w serii” pominięte (Mejson) → `odlozone.md`. | Niski. |
| **„Jak się czułeś?”** zapisuje trudność sesji: Ciężko 8, Dobrze 5, Lekko 3 (Mejson); zaznaczony przycisk wynika z zapisanej trudności (≥ 7 Ciężko, 4–6 Dobrze, ≤ 3 Lekko). | Niski. |
| **„Twój sport” na telefonie** (Mejson: w tym pakiecie): wariant działa, gdy w `tracked_sports` włączony jest dokładnie jeden sport i nie jest to bieg ani siłownia. Nagłówek = nazwa sportu, jeden czip, bez „Celu tygodnia” i rekordów, listy tylko tego sportu. Web dostaje wariant później. | Średni: jeśli wariant ma działać też przy kilku sportach, to inna reguła. |
| „Wszystkie” przy rekordach przełącza listy na treningi z rekordem (filtr jak widok „Rekordy” na webie), bo telefon nie ma osobnego ekranu rekordów. | Niski. |
| „Usuń” z „⋯” idzie przez istniejące potwierdzenie; „Cofnij” po „Pomiń” i po usunięciu dalej odłożone (jak na webie). | Niski. |
| Kalendarz treningów otwiera ikona w nagłówku (stan ekranu, nie osobny adres); strzałka wraca do listy. | Niski. |

## Review Focus

1. Konto z jednym „Twoim sportem” (np. pole dance) oraz konto bez biegu: brak „NaN”, „0 / 0”, pustych kart; czip pokazuje liczbę tylko tego sportu. (Zadania 1, 2)
2. Trening z szablonu bez sesji (`t:{id}:{data}`) w „Zaplanowanych”: „Pomiń” zapisuje pominięcie i znika z „Następnego”; „Termin” otwiera plan siłowni z datą tego wystąpienia. (Zadanie 2)
3. Wiersz „w toku” i „pominięty”: „⋯” pokazuje tylko „Usuń”; „Rozpocznij” w karcie nie dotyczy treningów pominiętych ani w toku. (Zadanie 2)
4. Telefon ↔ web przy zmianie szerokości: okna wspólne nie gubią stanu i nie pokazują dwóch układów naraz. (Zadania 4–8)
5. Bieg zapisany jako plan (inny dzień / później dziś): „Po zapisie cel tygodnia” liczy tylko wykonane km. (Zadanie 4)

---

### Task 1: Profil z „Twoim sportem” i funkcje nagłówka

**Files:** Modify `src/features/sport/load-sport.ts`, `src/features/sport/sport-table-model.ts`; Test `src/features/sport/sport-table-model.test.ts`, `src/features/sport/load-sport.test.ts`.

**Interfaces — Produces:**
- `SportProfile.tracked: TrackedSports` (z `trackedWithDefaults` w `@/features/today/model`); `loadSport` dokłada `tracked_sports` do zapytania profilu.
- `ownSport(tracked: TrackedSports): string | null` — klucz jedynego włączonego sportu, gdy to nie `run`/`gym`; inaczej `null`.
- `phoneSubline(items, today): string` — „Listopad: 42,4 km · 4 siłownie · 2 inne” (części z zerem pominięte poza km).
- `monthTotals(items, today): { km: number; done: number; durationS: number }` — wykonane treningi bieżącego miesiąca (nagłówek listy „42,4 km · 9 treningów”, a w wariancie „3 sesje · 3 h”).

- [ ] Testy: `ownSport` dla `{run on, gym on}` → null, `{run off, gym off, "pole dance" on}` → „pole dance”, dwa inne włączone → null; `phoneSubline` z danymi z makiety; `monthTotals` pomija plany i pominięte.
- [ ] Implementacja, testy zielone, commit `feat(northwind): profil z Twoim sportem i liczby nagłówka telefonu`.

### Task 2: Ekran główny telefonu (MNSport, MNSportEmpty, MNSportPole)

**Files:** Rewrite `src/features/sport/mobile/m-sport.tsx`; Create `src/features/sport/mobile/m-sport-list.tsx` (wiersz z „⋯” i grupa); Delete `m-sport-overview.tsx`; Modify `src/features/sport/sport-view.tsx` (nowe propsy: `onStart`, `onSkip`, `onReschedule` = `zmienTermin`); Test `m-sport.test.tsx`, `sport-view-mobile.test.tsx`.

- [ ] Testy (najpierw czerwone): nagłówek „Sport” + `phoneSubline`; czipy „Wszystkie 13 / Bieg 5 / Siłownia 6 / Inny sport 2 / Zaplanowane 3” filtrują listy; karta „Następny trening” z `nextTraining` i przyciski Rozpocznij / Zmień termin / Pomiń; „Cel tygodnia” z `weekGoalProgress` (ukryta, gdy brak celów); „Rekordy {miesiąca}” z `recentRecords(…, 3)` i „Wszystkie” → tylko rekordowe; „Zaplanowane” (status planned, rosnąco) i „{Miesiąc}” (pozostałe z bieżącego miesiąca, malejąco) z nagłówkiem `monthTotals`; „⋯” wiersza planu: Termin / Pomiń / Usuń, inne: Usuń; pusty stan „Pierwszy trening?” z trzema wierszami; wariant „Twój sport” (tytuł „Pole dance”, czip „Pole dance 5”, bez celu i rekordów).
- [ ] Wiersz: przesunięcie w lewo (dotyk, próg 40 px) albo „⋯” odsłania akcje; kliknięcie w treść otwiera trening (`onOpen`).
- [ ] Implementacja, usunięcie `MSportOverview`, testy zielone, commit `feat(northwind): ekran Sport na telefonie`.

### Task 3: Kalendarz treningów (MNSportCalendar) i „Dodaj trening” (MNSportAdd)

**Files:** Modify `m-sport-calendar.tsx`, `m-sport-add.tsx`, `m-sport.tsx`; Test `m-sport.test.tsx`.

- [ ] Kalendarz: nagłówek „Kalendarz treningów” ze strzałką powrotu, kropki rodzajów + legenda Bieg / Siłownia / Inny sport / Pominięty / Zaplanowany, lista dnia z plakietkami „w toku” / „pominięty” i „+ Dodaj”.
- [ ] Arkusz „Dodaj trening”: Bieg, Siłownia — pusty trening (czipy szablonów i „Wszystkie” → `/sport/szablony`), Inny sport, Zaplanuj trening.
- [ ] Testy, implementacja, commit `feat(northwind): kalendarz i dodawanie treningu na telefonie`.

### Task 4: Bieg na telefonie (MNRunNew)

**Files:** Modify `m-run-new.tsx`, `sport-view.tsx` (przekazanie `week`); Test `m-run-new.test.tsx`.

- [ ] Segment Spokojny / Długi / Interwały / Tempo, kafle Dystans i Czas, „Tempo (liczone)”, wiersz „Data i godzina”, „Wysiłek (RPE)” 1–10, notatka, stopka „Po zapisie cel tygodnia: X / Y km” (tylko gdy cel km włączony; plan nie dolicza km). Bez Trasy i Butów.
- [ ] Testy, implementacja, commit `feat(northwind): bieg na telefonie wg makiety`.

### Task 5: Inny sport na telefonie (MNActivityForm)

**Files:** Modify `src/features/sport/activity-dialog.tsx` (gałąź telefonu); Test `activity-dialog-phone.test.tsx`.

- [ ] Tytuł „Nowa aktywność” / „Edytuj aktywność”, siatka kafli sportów (ostatnie + rodzaje) i „Inny”, kafle Czas i Kalorie, „Data i godzina”, „Wysiłek”, notatka.
- [ ] Testy, implementacja, commit.

### Task 6: Siłownia na telefonie (MNGym, MNGymSummary)

**Files:** Modify `gym-log.tsx`, `gym-summary.tsx` (+ akcja trudności, jeśli brak), testy obu.

- [ ] Dziennik < 800 px: nagłówek nazwa + „Zakończ”, licznik „mm:ss trwa”, „x/y serie” i objętość, karty ćwiczeń z „ostatnio …”, pasek przerwy z „+30 s” i „Pomiń”.
- [ ] Podsumowanie < 800 px: „{Nazwa} zrobiony!”, 4 kafle, baner rekordu, lista ćwiczeń z objętością, „Jak się czułeś?” Ciężko / Dobrze / Lekko → trudność 8 / 5 / 3.
- [ ] Testy, implementacja, commit.

### Task 7: Plan siłowni na telefonie (MNGymPlan, MNGymPlanEdit)

**Files:** Modify `gym-plan-dialog.tsx`; Test `gym-plan-dialog.test.tsx`.

- [ ] Nowy plan: czipy szablonów, pasek 7 dni tygodnia, godziny od–do, przycisk „Zaplanuj {nazwa} · {dz dd.mm}”. Edycja: tytuł „Zmień termin”, karta „było: {dz dd.mm} · HH:MM–HH:MM”, przycisk „Przenieś na {dz dd.mm}, HH:MM”.
- [ ] Testy, implementacja, commit.

### Task 8: Szablony i ćwiczenie na telefonie (MNWorkoutTemplates, MNExerciseDetail)

**Files:** Modify `templates-list.tsx`, `mobile/m-exercise-detail.tsx`; testy obu.

- [ ] Szablony: „Szablony”, „N szablony siłowni”, karty z mięśniami, „13 serii · ok. 60 min”, „ostatnio cz 12.11”, Rozpocznij / Zaplanuj.
- [ ] Ćwiczenie: czipy (mięsień, sprzęt, szablon), karta „Szacowany 1RM” ze zmianą i wykresem, segment 1 mies. / 3 mies. / Rok, 4 kafle, „Historia”.
- [ ] Testy, implementacja, commit.

### Task 9: e2e, dokumentacja, przegląd

- [ ] `e2e/sport.spec.ts` (mobile): nowe nazwy przycisków i list; `pnpm -s test`, `typecheck`, `lint`.
- [ ] Dziennik, `stan-projektu.md`, `odlozone.md` (Trasa, Buty, Powtarzaj, Przypomnienie, kolizja, seria, wariant „Twój sport” na webie).
- [ ] Przegląd całej gałęzi (subagent), poprawki, push, PR.
