# Web bez wersji telefonu — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** w kodzie nie ma widoków, gałęzi ani testów telefonu; web (≥ 800 px) działa jak przedtem.

**Spec:** `docs/superpowers/specs/2026-12-10-bez-telefonu.md`

## Global Constraints

- Zachowanie i wygląd webu (≥ 800 px) bez zmian. Kod, który używa też web, zostaje (przenieś z `mobile/`, jeśli tam leży).
- Usuwaj razem z kodem jego testy jednostkowe i bloki e2e telefonu (`test.skip(info.project.name !== "mobile", …)`, `=== "mobile"` gałęzie, zrzuty telefonu w `e2e/visual.spec.ts`). Warunki `project.name !== "web"` w e2e też usuń (jest tylko projekt `web`).
- Po każdym zadaniu `grep` w całym `src/` i `e2e/` po usuniętych nazwach — zero martwych importów.
- Lokalnie po każdym zadaniu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`; e2e tylko w CI.
- Kod płaski, komentarze po polsku, CRLF zostaje CRLF. Commit po zadaniu na `feat/bez-telefonu`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Kalendarz, Dziś, Nawyki

**Files:** `src/features/calendar/mobile/`, `src/features/today/mobile/`, `src/features/habits/mobile/` i pliki, które je importują (`calendar-view.tsx`, `calendar-header.tsx`, `agenda-view.tsx`, `month-grid.tsx`, `today-view.tsx`, `day-summary-dialog.tsx`, `today/model.ts`, `habits-view.tsx`, `habit-detail.tsx`, testy `*-mobile.test.tsx`); e2e `calendar.spec.ts`, `today.spec.ts`, `habits.spec.ts`

- [ ] Usuń katalogi `mobile/` tych trzech obszarów; wspólną logikę przenieś obok.
- [ ] Usuń gałęzie `matchMedia`, propsy `tel`/`phone` i renderowanie drzew telefonu w tych plikach.
- [ ] Usuń testy i bloki e2e telefonu tych obszarów.
- [ ] Commit `refactor: Kalendarz, Dziś i Nawyki bez widoków telefonu`.

### Task 2: Sport, Strony i tabele, Hasła, Subskrypcje, Moduły

**Files:** `src/features/sport/mobile/`, `src/features/pages/table/mobile/`, `src/features/passwords/mobile/`, `src/features/modules/mobile/` i pliki je importujące (`sport-view.tsx`, `exercise-detail.tsx`, `activity-dialog.tsx`, `gym-log.tsx`, `gym-plan-dialog.tsx`, `pages/module-view.tsx`, `pages/table/page-table.tsx`, `column-menu.tsx`, `filter-popover.tsx`, `table-cell.tsx`, `passwords-view.tsx`, `subscriptions-view.tsx`); e2e `sport.spec.ts`, `pages.spec.ts`, `sejf.spec.ts`, helpery w `e2e/helpers/`

- [ ] Jak w zadaniu 1. Okna wspólne (np. `DeleteSessionDialog`, `RescheduleDialog`) zostają, jeśli używa ich web; usuń tylko ich gałęzie telefonu.
- [ ] Commit `refactor: Sport, Strony, Hasła, Subskrypcje i Moduły bez widoków telefonu`.

### Task 3: Powłoka, trasy telefonu, pozostałe obszary

**Files:** `src/components/shell/{app-shell,tab-bar,app-sidebar,nav-items}.tsx`, `src/components/ui/sidebar.tsx` (gałąź mobilna oznaczona `// rhytm:`), `globals.css`; `src/features/{help,notifications,settings,search}/mobile/` i importujące je trasy `src/app/(app)/{wiecej,wiecej/moduly,szukaj,powiadomienia,ustawienia,ustawienia/pomoc}/page.tsx`, `search-view.tsx`; e2e `shell.spec.ts`, `search.spec.ts`, `settings.spec.ts`, `auth.spec.ts`, `visual.spec.ts`

- [ ] Usuń `TabBar` i jego miejsca; pasek boczny bez wariantu telefonu.
- [ ] Trasy telefonu → `redirect()` na odpowiednik webowy wg specu (Decyzja 3); testy tras na przekierowanie.
- [ ] Usuń pozostałe katalogi `mobile/` i ich testy, bloki e2e telefonu i zrzuty telefonu w `visual.spec.ts`.
- [ ] Commit `refactor: powłoka i trasy bez telefonu`.

### Task 4: Klasy responsywne i szerokość minimalna

**Files:** nowy `scripts/bez-telefonu-klasy.mjs` (+ test `.test.mjs`, wzór `scripts/coss-kolory.mjs`), cały `src/`, `globals.css`

- [ ] Skrypt: w `className`/`cn(...)`/`cva` usuń tokeny `max-[799px]:…`, a `min-[800px]:X` zamień na `X`; element z wynikowym `hidden` bez innej treści webowej — zgłoś listę do ręcznego przeglądu zamiast zgadywać. Test skryptu na przykładach.
- [ ] Uruchom na `src/`, przejrzyj diff, usuń elementy, które stały się zawsze ukryte.
- [ ] `html { min-width: 800px; }` w `globals.css`.
- [ ] Zrzut 1440 px kilku ekranów (Dziś, Kalendarz, Sport, Strony, Ustawienia) przed i po — bez różnic.
- [ ] Commit `refactor: klasy bez wariantów telefonu, minimalna szerokość 800 px`.

### Task 5: CI i dokumenty

- [ ] Wypchnięcie, CI do zielonego.
- [ ] Dokumenty (kontroler): dziennik, `stan-projektu.md`.
