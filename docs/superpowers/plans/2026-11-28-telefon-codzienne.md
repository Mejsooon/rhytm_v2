# Telefon, część 2: codzienne ekrany — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (albo subagent-driven-development). Kroki mają checkboxy.

**Goal:** Dziś, Nawyki, Kalendarz i filtr tabel na telefonie mają braki uzupełnione do makiet `CM*` i codziennych danych.

**Architecture:** Dopisanie do istniejących komponentów `mobile/` na logice i akcjach webu; okna webu używane ponownie z klasami `max-[799px]:`.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, `@/components/controls`, Vitest, Playwright (tylko CI).

**Spec:** `docs/superpowers/specs/2026-11-28-telefon-codzienne-design.md`

## Global Constraints
- Makiety `docs/design/mockups/CM*` wygrywają w wyglądzie i zachowaniu; czytaj też ich `<script>`.
- Próg 800 px, cele dotyku ≥ 44 px, teksty i komentarze po polsku, kod płaski.
- Bez migracji i bez zmian wyglądu webu (asercje testów webu bez zmian, poza dublowanymi przyciskami telefonu).
- Po zadaniu: `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone (sprawdzaj kod wyjścia testów, nie `grep`), commit z trailerem z `CLAUDE.md`.

## Review Focus
- Nawyk „Ilość” z częściowym postępem: stuknięcie nie zalicza całości po cichu; anulowanie okienka nic nie zapisuje (zadanie 3).
- Szybko dodaj: zmiana typu po wpisaniu tekstu nie zapisuje starego wyboru szablonu ani rodzaju; podwójne stuknięcie zapisuje raz (zadanie 2).
- Blok o 05:00 przy godzinach 07–23: oś się rozszerza, blok widoczny (zadanie 5).
- Grupowanie po kolumnie usuniętej albo ukrytej: arkusz pokazuje „Bez grupowania”, tabela się nie psuje (zadanie 6).
- Brak wartości z poprzedniego tygodnia: pasek bez plakietki, nie „+0” ani `NaN` (zadanie 1).

---

### Task 1: Dziś — porównanie z poprzednim tygodniem
**Files:** Modify `src/features/today/mobile/m-today.tsx`, `m-today.test.tsx`. Makieta `CMToday`.
**Consumes:** `weekBars()` z `../model` — `WeekBar.delta: { text: string; dir: "up"|"down"|"same" } | null` (już liczone).
- [ ] Testy: przy danych z poprzednim tygodniem pasek „Treningi” pokazuje tekst z „vs tydz.”; `delta === null` → brak plakietki.
- [ ] FAIL → plakietka po prawej w wierszu pod paskiem (strzałka ↑ zielona, ↓ pomarańczowa, „bez zmian” szara), `right` po lewej.
- [ ] Commit `feat(telefon): porównanie tygodnia na Dziś`.

### Task 2: Dziś — Szybko dodaj ze wszystkimi typami
**Files:** Modify `today/mobile/m-quick-add.tsx`, `m-quick-add.test.tsx`, `today/model.ts` (`QuickKind`, `quickWhenOptions`), `m-today.tsx` (nowe propsy: szablony, rodzaje aktywności). Makieta `CMQuickAdd` (skrypt to wymagania).
**Produces:** `QuickKind = "block" | "run" | "gym" | "other" | "sleep" | "habit"`.
**Consumes (akcje jak w `quick-add-dialog.tsx`):** `createGymSession`, `saveActivity`, `saveSleepLog`, `saveRun`, `createBlock`, `createHabit`.
- [ ] Testy: sześć typów w kolejności Blok, Bieg, Siłownia, Aktywność, Sen, Nawyk; „Siłownia” pokazuje szablony i „Pusty”; „Aktywność” rodzaje; „Sen” pola „Zasnąłem” / „Wstałem” i długość, bez „Kiedy”; przycisk i link pełnego formularza z tabeli `K` w skrypcie; podwójne stuknięcie → jedna akcja; zmiana typu czyści wybór opcji.
- [ ] FAIL → implementacja → PASS. Rodzaje i szablony z danych użytkownika, nie z listy makiety.
- [ ] Commit `feat(telefon): szybkie dodawanie siłowni, aktywności i snu`.

### Task 3: Cel „Ilość” na telefonie
**Files:** Modify `habits/mobile/m-habits.tsx`, `today/mobile/m-today.tsx`, `habits/habit-qty-popover.tsx` (klasy telefonu 44 px) i testy.
**Consumes:** `HabitQtyPopover({ habit: { id, name, goalQty, goalUnit }, date, qty, done, trigger })`; użycie jak w `today-habits.tsx`.
- [ ] Testy (lista i Dziś): stuknięcie checkboxa nawyku z `goalQty` otwiera okienko „Ilość: {nazwa}” i nie woła przełączenia; nazwa dostępna z częściowym postępem („1 z 2 l”); nawyk bez celu przełącza się jak dotąd; Esc nic nie zapisuje; zrobiony nawyk „Ilość” da się odznaczyć jak w webie.
- [ ] FAIL → implementacja → PASS. Commit `feat(telefon): okienko ilości nawyku`.

### Task 4: Archiwum nawyków
**Files:** Modify `habits/mobile/m-habits.tsx` („Archiwum” w nagłówku, tylko gdy są zarchiwizowane), `habits/habits-archive.tsx` (układ telefonu wg `CMHabitsArchive`), `habits/mobile/m-habit-detail.tsx` („Archiwizuj nawyk”) i testy.
**Consumes:** `setHabitArchived(id, archived)`, `archivedSince(habit, today)`.
- [ ] Testy: link do `/nawyki/archiwum`; „Archiwizuj nawyk” woła `setHabitArchived(id, true)` i wraca do `/nawyki`; w archiwum „Przywróć” i „Usuń na zawsze” z potwierdzeniem, pusty stan „Archiwum jest puste.”.
- [ ] Porównaj `CMHabits`, `CMSleep`, `CMHabitNew`, `CMHabitsEmpty` ze zrzutami; popraw różnice (z testem, gdy zmienia zachowanie) albo zapisz, że ich nie ma.
- [ ] Commit `feat(telefon): archiwum nawyków`.

### Task 5: Godziny osi dnia z Ustawień
**Files:** Modify `calendar/mobile/m-calendar-day.tsx`, test; `calendar-view.tsx` (przekazać `fromHour`, `toHour` z `warstwy`).
**Produces:** `MCalendarDay` dostaje `fromHour?: number; toHour?: number` (domyślnie 0 i 24); zakres rozszerzany jak w `time-grid.tsx:112-113`, także o treningi i odnowienia z godziną.
- [ ] Testy: 7–23 → brak etykiety 06:00, jest 07:00 i 22:00; blok 05:00 rozszerza od 05:00 i jest widoczny; stuknięcie pustej osi daje godzinę liczoną od `od`; linia „teraz” poza zakresem się nie rysuje.
- [ ] FAIL → implementacja (pozycje `(min/60 - od) * WYSOKOSC_GODZINY`, wysokość `(do - od) * WYSOKOSC_GODZINY`) → PASS. Adres bez `widok` nadal pokazuje dzień.
- [ ] Commit `feat(telefon): godziny kalendarza z ustawień`.

### Task 6: Arkusz „Filtr i widok”
**Files:** Modify `pages/table/filter-popover.tsx`, `page-table.tsx`, testy. Makieta `CMFilterSheet`.
**Produces:** `FilterPopover` props `group?: { value: string | null; options: { id: string; label: string; how: string }[]; onChange: (id: string | null) => void }` (sekcja tylko na telefonie); opcje jak w menu „Grupuj” toolbaru (bez Sekretu), zapis przez `store.patchView({ group_by })`.
- [ ] Testy: telefon — tytuł „Filtr i widok”, „Grupuj według” z „Bez grupowania” i kolumnami z dopiskiem („po wartości”, „jak opcje”, „od najwyższej”, „po miesiącach”); wybór woła `onChange`; Sekretu nie ma; web bez zmian.
- [ ] Wiersz warunku nie łamie się w pion (pole, operator, wartość i ✕ w układzie z makiety).
- [ ] FAIL → implementacja → PASS. Commit `feat(telefon): grupowanie w arkuszu filtra`.

### Task 7: e2e, przegląd, PR
- [ ] e2e mobilne dla: szybkiego dodania siłowni, okienka ilości, archiwizacji i przywrócenia; poprawić stare selektory (`grep -rn "Filtr i sortowanie\|Szybko dodaj" e2e`).
- [ ] Jeden przegląd całej gałęzi świeżym recenzentem, poprawki ważnych uwag, drobne do `odlozone.md`.
- [ ] Stan projektu i dziennik z „Do decyzji”; push, `gh pr create`, CI zielone. Scalenie po „scal do main”.
