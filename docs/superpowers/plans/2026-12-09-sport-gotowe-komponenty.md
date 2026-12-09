# Sport na gotowych komponentach, część A — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** webowy ekran Sportu i jego okna wyglądają i działają jak makiety CMSport* / CMRunDialog / CMRunResult / CMActivityDialog / CMGymPlan / CMGymPlanEdit, na komponentach shadcn.

**Architecture:** `sport-view.tsx` zostaje kontrolerem (telefon `MSport` bez zmian). Web (`sport-web.tsx`) przepisany na nowe bloki: karta celu z osią tygodnia, KPI, wykresy, prawa kolumna, tabela, kalendarz miesiąca. Okna webu jako nowe komponenty na `src/components/ui/*`; telefon dalej renderuje stare okna/gałęzie. Modele liczone w `sport-table-model.ts` / `overview-model.ts` (czyste funkcje z testami).

**Tech Stack:** Next.js 16, React 19, Tailwind 4, shadcn (radix-ui), recharts, sonner, motion, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-sport-gotowe-komponenty.md`; zachowania: `docs/superpowers/specs/2026-12-09-sport-makieta-zachowania.md`.

## Global Constraints

- Makieta `docs/design/mockups/CMSport.dc.html` (propsy `mode`, `open`, `pole`, `empty`) wiążąca: czytaj jej CSS (wiersze 1–650) i skrypt (1167–1781). Teksty kopiuj dokładnie. Rozstrzygnięcia rozbieżności: spec, „Decyzje Claude”.
- Telefon (< 800 px: `mobile/*`, `MRunNew`, telefoniczne gałęzie `GymPlanDialog` / `ActivityDialog` / `RescheduleDialog` / `DeleteSessionDialog`) bez zmian wyglądu i zachowania.
- Komponenty bibliotek przez CLI shadcn do `src/components/ui/`, bez nadpisywania istniejących plików; CLI 4.24.1 dopisuje fałszywą paczkę `cn` i przepisuje importy na `"cn"` — cofnij do `@/lib/utils`. Zmiany w kodzie dostawcy z komentarzem `// rhytm: …`.
- Logika danych bez zmian, chyba że zadanie mówi inaczej. Istniejące testy zachowania mają przechodzić; asercje klas i ról przepisujemy.
- Kod płaski, komentarze i teksty UI po polsku, pliki CRLF zostają CRLF. W SQL aliasy z `AS`.
- Lokalnie po każdym zadaniu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`; e2e tylko w CI — po zmianie DOM `grep` w `e2e/` i poprawa selektorów w tym samym zadaniu.
- Wygląd: tymczasowa strona `src/app/dev/sport/page.tsx` z danymi przykładowymi (`sport-test-data.ts`), zrzut Playwright (kanał Chrome) 1440 px i porównanie z makietą (`node .superpowers/shots.mjs docs/design/mockups <katalog> CMSport`); strona usunięta przed commitem; `next.config.ts` i `tsconfig.json` nie trafiają do commita.
- Commit po każdym zadaniu na `feat/sport-shadcn`, trailer:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: <link do sesji z kontrolera>
  ```

## Review Focus

1. Telefon: nic poniżej 800 px się nie zmienia (wspólne okna, `sport-view.tsx`).
2. Cofanie: usunięcie (pojedyncze i zbiorcze), pominięcie, przywrócenie, zapis wyniku, plan i zmiana terminu dają się cofnąć toastem; odroczone usuwanie nie gubi danych przy szybkim „Cofnij”.
3. Stany treningu: zrobiony / planowany / trwający / pominięty liczone spójnie w karcie celu, Teraz, Nadchodzących, tabeli i kalendarzu; strefa czasu i `week_start` z profilu.
4. Stara baza: bez kolumny `runs.feeling` ekran się wczytuje, a zapis wyniku działa (chipy samopoczucia ukryte).
5. Dostępność: menu, popovery i okna z fokusem i Esc, przełączniki z nazwami, wykresy z opisem tekstowym, tabela z nagłówkami i zaznaczaniem z klawiatury.

---

### Task 1: Komponenty, migracja i dane

**Files:** `src/components/ui/{dropdown-menu,alert,item,timeline}.tsx` (+ `field.tsx`, jeśli CLI go doda), `library-smoke.test.tsx`; `supabase/migrations/20261217100000_samopoczucie_biegu.sql`, `supabase/tests/samopoczucie_biegu.test.sql`, `src/types/database.ts`; `src/features/sport/{load-sport.ts,actions.ts,schemas.ts,session-actions.ts}` + testy; usunięcie `sport-views-bar.tsx`, `view-actions.ts`

- [ ] CLI shadcn: `dropdown-menu alert item` (bez nadpisywania). ReUI Timeline w wersji Radix: `pnpm dlx shadcn@latest add https://reui.io/r/styles/radix-nova/timeline.json`. Test dymny.
- [ ] Migracja: `alter table public.runs add column feeling text check (feeling in ('great','good','hard','pain'));` + pgTAP (kolumna, check). Typy w `database.ts`.
- [ ] `load-sport.ts`: czyta `runs.feeling`; przy błędzie `42703` powtarza zapytanie bez kolumny i zwraca `feelingAvailable: false` (test). `SportItem.feeling?`.
- [ ] `saveRun`: opcjonalne `feeling` (schemat), wysyłane tylko gdy podane. Nowa akcja `restoreSession` (zeruje `skipped_at`; wystąpienie szablonu: usuwa wpis `template_skips`) z testem.
- [ ] Usuń `sport_views` z webu (lista miejsc w specu): `sport-views-bar.tsx`, `view-actions.ts`, wczytywanie, `sportViewSchema`, testy. `BUILTIN_VIEWS[0]` zostaje.
- [ ] Commit `feat(sport): komponenty, samopoczucie biegu (migracja), bez zapisanych widoków`.

### Task 2: Modele ekranu

**Files:** `src/features/sport/sport-table-model.ts`, `overview-model.ts` + testy

- [ ] Status „trwa” wg specu (pkt 2): plan dziś z teraz w bloku albo `startedAt`; „do HH:MM”.
- [ ] Funkcje czyste z testami: oś tygodnia (dla każdego dnia km zrobione / w planie, treningi bez km jako kropki), cel (zrobione / w planie / brak, treningi a / b · c w planie, plakietka nagłówka), KPI miesiąca z różnicą do poprzedniego, czas wg sportu (minuty i procenty), tempo biegów miesiąca (punkty, najszybszy, filtr „Spokojne” = bez interwałów), Nadchodzące (planowane od dziś, rosnąco), suma tygodnia dla kalendarza, wariant „Twój sport” (sesje, kafelki).
- [ ] Commit `feat(sport): modele osi tygodnia, KPI i wykresów`.

### Task 3: Pasek, nagłówek, karta celu i KPI

**Files:** `sport-web.tsx`, nowy `sport-week-axis.tsx`, `sport-kpis.tsx`, `sport-add-menu.tsx` + testy; `e2e/sport.spec.ts`, `e2e/visual.spec.ts`

- [ ] Pasek górny: okruszki, „Szukaj treningów” Ctrl K (`openSearch` z zakresem Sport), „Szablony”, „Dodaj trening ▾” na `DropdownMenu` wg makiety (skrót `P` otwiera „Zaplanuj trening” poza polami tekstowymi).
- [ ] Nagłówek z podtytułem, plakietką celu i „Plan w Kalendarzu →”.
- [ ] Karta „Cel tygodnia”: `Progress` z segmentami i `Badge`, słupki dzienne (Bar Chart shadcn, kreskowanie przez `<pattern>`), kolumny dni z treningami (klik trwającego → okno wyniku, reszta → toast).
- [ ] 4 karty liczb (section cards + `Badge` + `NumberTicker`). Wejście kart przez `motion` z opóźnieniami z makiety, `prefers-reduced-motion`.
- [ ] Commit `feat(sport): pasek, cel tygodnia i karty liczb wg makiety`.

### Task 4: Wykresy i prawa kolumna

**Files:** nowe `sport-charts.tsx`, `sport-side.tsx` + testy; `sport-cards.tsx` (zostaje dla telefonu, jeśli używany)

- [ ] „Czas wg sportu” (Pie Chart donut z tekstem, legenda) i „Tempo biegu” (Line Chart z kropkami, odwrócona oś, `ToggleGroup`, dymek, najszybszy punkt).
- [ ] „Teraz” / „Dziś zrobione” / „Następny trening”, „Nadchodzące” (ReUI Timeline, Zmień termin / Pomiń z „Cofnij”), „Rekordy” (`Item`).
- [ ] Wariant „Twój sport”: karta „Twój sport” zamiast wykresów.
- [ ] Commit `feat(sport): wykresy i prawa kolumna wg makiety`.

### Task 5: Tabela i kalendarz miesiąca

**Files:** `sport-table.tsx`, `sport-filters.tsx`, `month-calendar.tsx`, `item-popover.tsx`, `sport-web.tsx` + testy; `e2e/sport.spec.ts`

- [ ] Tabela wg makiety: `Tabs` z licznikami, szukaj, `Popover` filtrów, `DropdownMenu` sortowania z kierunkiem, kolumny i wiersz, szerokości kolumn, zaznaczanie z paskiem zbiorczym, stopka, pusty stan.
- [ ] Usuwanie (wiersz, zbiorcze) przez odroczone usuwanie z „Cofnij” (wzór `src/features/calendar/use-deferred-delete.ts`); okno „Usunąć trening?” tylko na telefonie.
- [ ] Kalendarz miesiąca wg makiety (chipy stanów, kolumna „Tydzień”, legenda) i popover z akcjami wg stanu (Zapisz wynik, Oznacz jako zrobiony, Zmień termin, Pomiń, Przywróć do planu, Edytuj/Podsumowanie, Usuń).
- [ ] Commit `feat(sport): tabela i kalendarz treningów wg makiety`.

### Task 6: Okna biegu, wyniku i innego sportu

**Files:** `run-dialog.tsx`, nowy `run-result-dialog.tsx`, `activity-dialog.tsx` + testy; `sport-view.tsx`

- [ ] „Nowy bieg” na shadcn wg makiety (web); telefon dalej `MRunNew`.
- [ ] „Zapisz wynik” (plan z dystansu i długości bloku, tabela Plan / Wynik, chipy korekt, trudność, samopoczucie gdy `feelingAvailable`, notatka); tryb „Oznacz jako zrobiony”.
- [ ] „Inny sport” na shadcn wg makiety (web); telefoniczna gałąź bez zmian.
- [ ] Toasty z „Cofnij” po zapisie (cofnięcie: usunięcie nowego wpisu / przywrócenie poprzednich wartości).
- [ ] Commit `feat(sport): okna biegu, wyniku i innego sportu na shadcn`.

### Task 7: Okno planu i zmiany terminu; nowe konto

**Files:** `gym-plan-dialog.tsx` (albo nowy `plan-dialog.tsx` dla webu), `sport-empty.tsx`, `sport-view.tsx` + testy; `e2e/sport.spec.ts`

- [ ] „Zaplanuj trening” (web): Siłownia / Bieg / Inny sport wg makiety, kolizja z Kalendarzem (`Alert`), „Wpisz trening teraz”; bieg zapisany jako plan z blokiem = szacowany czas.
- [ ] Tryb „Zmień termin treningu” dla wszystkich rodzajów (zastępuje `RescheduleDialog` w webie), „Usuń trening” z „Cofnij”.
- [ ] Nowe konto wg makiety (`Empty`, `Skeleton`, „Ustaw cele tygodnia”).
- [ ] Commit `feat(sport): planowanie i zmiana terminu wg makiety, nowe konto`.

### Task 8: e2e i dokumenty

- [ ] Wypchnięcie, CI do zielonego (e2e desktop i mobile).
- [ ] Dokumenty (kontroler): dziennik, `stan-projektu.md`, `odlozone.md`, „Do decyzji”. Polecenie migracji dla Mejsona.
