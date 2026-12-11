# Kalendarz K1 — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kalendarz w wyglądzie „Rhytm Data Design” ze statusami bloków jak na Dziś, bez migracji.

**Architecture:** `loadCalendar` dokłada statusy (`block_statuses`) widocznego zakresu i granicę `block_status_since`; widok liczy status każdego wystąpienia funkcją Dziś `buildTodayBlocks` (`src/features/today/status-model.ts`) i przekazuje mapę `key → TodayBlock` do siatki, miesiąca, agendy i popovera. Akcje i okno przeniesienia z Dziś (`setBlockStatus`, `moveOccurrence`, `MoveDialog`) używane bez zmian w kodzie Dziś. Ostrzeżenie o porze: osobna akcja serwera przy otwarciu okna bloku.

**Tech Stack:** Next.js 16, React 19, Supabase, shadcn (`src/components/ui`), sonner, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-kalendarz-design.md` (cele K1 + „Rozstrzygnięcia po recenzji wykonawcy”). Makiety: `docs/design/mockups/CMCalendar.dc.html` (+ nakładki), `CMMoveBlock`, `CMSettings` sekcja `cal`; blok CSS „Rhytm Data Design: kalendarz w nowym stylu” wygrywa ze starszymi regułami.

## Global Constraints

- Bez migracji. Teksty i komentarze po polsku, kod płaski, `AS` w SQL.
- Statusy tylko dla bloków (nie treningi, nie odnowienia); status zawsze z `buildTodayBlocks`/`occurrenceStatus` — żadnej drugiej logiki.
- Zostaje cała doba w siatce z przewinięciem do 07:00 i dymek „Nowy wpis” po kliknięciu pustej komórki.
- Nic zmyślonego: „3/4”, ✓/× i ostrzeżenie o porze tylko z danych.
- Toasty 6 s z „Cofnij” (globalny `duration` w `sonner.tsx`).
- Testy: stare testy wyglądu (`*.test.tsx`: klasy, kolejność, teksty pomocnicze) usuwamy; nowe tylko na zachowania; testy logiki poprawiamy; e2e tylko selektory.
- Przed commitem `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone; trailer z CLAUDE.md (`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`).

## Review Focus

1. Blok przeniesiony (`block_exceptions` z nową datą) — status musi trafić do wystąpienia po przeniesieniu (klucz `blockId:origDate`), nie zniknąć (Task 1: test logiki).
2. „Niezrobione” w popoverze bloku cyklicznego: „cały blok” vs „tylko niezrobione zadania” zapisuje się jak na Dziś i „Cofnij” przywraca termin i status (Task 4).
3. Przeciągnięcie bloku jednorazowego + „Cofnij” w ciągu 6 s, gdy w międzyczasie przyszło odświeżenie danych (Task 3).
4. Miesiąc z dniami sąsiednich miesięcy i dniami przed `block_status_since` — podsumowanie spójne z siatką tygodnia (Task 5).
5. Ostrzeżenie o porze przy braku danych (nowe konto) nie pokazuje się i nie rzuca błędem (Task 7).

---

### Task 1: Statusy w danych kalendarza

**Files:** Modify `src/features/calendar/load-calendar.ts`, `src/features/calendar/fixtures.ts`, `src/features/calendar/calendar-view.tsx` (budowa mapy), testy `src/features/calendar/load-calendar.test.ts`.

**Interfaces:**
- Produces: `CalendarData.statuses: BlockStatusRow[]` (typ z `status-model.ts`) dla zakresu widoku, `CalendarData.statusSince: IsoDate` (z `profiles.block_status_since`, brak → `today`), mapowanie jak w `load-today.ts` (`block_statuses`: `block_id, occurrence_date, status, reason, moves, moved_at, decided_at`).
- Produces (w `calendar-view.tsx`): `statusy: Map<string, TodayBlock>` = `buildTodayBlocks({ occurrences, tasks, statuses, today, nowMin, since })` po kluczu wystąpienia; przekazywana dalej jako prop `statuses` do siatki/miesiąca/agendy/popovera (kolejne zadania).

- [ ] Testy logiki: `"loadCalendar czyta statusy zakresu widoku"` (zapytanie `.gte/.lte` po `occurrence_date` w zakresie), `"brak block_status_since → since = today"`, `"status przeniesionego wystąpienia trafia pod klucz blockId:origDate"` (z `buildTodayBlocks` na wystąpieniu z wyjątkiem przenoszącym).
- [ ] FAIL → implementacja → PASS; commit `feat(kalendarz): statusy bloków w danych kalendarza`.

### Task 2: Nagłówek i pasek narzędzi

**Files:** `src/features/calendar/calendar-header.tsx` (+ test), e2e `e2e/calendar.spec.ts` (selektory).

- [ ] Testy zachowania: `"„Dodaj blok” w nagłówku otwiera okno nowego bloku"`, `"przełącznik widoku zmienia ?widok="`, `"warstwa Odnowienia przełącza się i zapisuje"` (jeśli test już istnieje — zostaw).
- [ ] Implementacja wg makiety: „Dodaj blok”, „Szukaj w kalendarzu” bez `<kbd>`, H1 miesiąca, odznaka „tydz. N”, ‹ Dziś ›, warstwy (kropka Odnowień `#71717a`), przełącznik widoku w stylu ToggleGroup z obrysem (zostaje nawigacja `?widok=`). e2e: „Dodaj blok” koliduje z przyciskiem zapisu w oknie — zawęź selektory do nagłówka (`within(...)`) albo okna.
- [ ] Commit `feat(kalendarz): nagłówek wg Rhytm Data Design`.

### Task 3: Siatka tygodnia i dnia

**Files:** `src/features/calendar/time-grid.tsx`, `src/features/calendar/use-grid-drag.ts`, `src/features/calendar/calendar-view.tsx` (toast), testy obok.

**Interfaces:** Consumes `statuses: Map<string, TodayBlock>` (Task 1).

- [ ] Testy zachowania: `"przeciągnięcie bloku jednorazowego zapisuje termin i pokazuje toast z Cofnij, które przywraca poprzedni termin"`; `"blok niezrobiony i zrobiony są oznaczone (aria) wg statusu"`.
- [ ] Implementacja wg makiety: etykiety dni/godzin/„cały dzień” w mono, karta 12 px, bloki 6 px, trening z przerywaną ramką, zrobione/niezrobione/częściowo przygaszone (`opacity .72`), trwający z zielonym pierścieniem, „Do potwierdzenia” wyróżnione jak w makiecie, linia „teraz” `#d0682a` z godziną w mono, zakreskowana przeszłość, wejście bloków (`pop`) z opóźnieniem; widok dnia wg `CMCalendarDay` (jedna kolumna). Zostaje cała doba i dymek „Nowy wpis”. Stan „zrobiony” z `statuses`, nie z zadań (usuń komentarz o braku statusów).
- [ ] Commit `feat(kalendarz): siatka tygodnia i dnia ze statusami`.

### Task 4: Popover bloku ze statusem i „Niezrobione”

**Files:** `src/features/calendar/block-popover.tsx`, `src/features/calendar/calendar-view.tsx`, testy obok.

**Interfaces:** Consumes `statuses` (Task 1); `setBlockStatus`, `moveOccurrence`, `MoveDialog` (bez zmian w Dziś; `busy` z widocznych wystąpień, `categoryName` z kategorii).

- [ ] Testy zachowania: `"„Do potwierdzenia”: Zrobione zapisuje status i Cofnij go zdejmuje"`, `"„Niezrobione” otwiera okno przeniesienia; „Zostaw” zapisuje missed z powodem"`, `"przeniesienie z okna woła moveOccurrence i Cofnij przywraca termin"`.
- [ ] Implementacja wg makiety (`.popv` 300 px): kategoria, tytuł, termin, odznaka statusu (Zrobione / Częściowo / Niezrobione / Do potwierdzenia / Trwa / Zaplanowane) + „co tydzień”/„jednorazowy”, zadania z animacją odhaczenia, przy „Do potwierdzenia” „Zrobione” i „Niezrobione”, stopka Zadanie / Edytuj / Usuń, trening → „Przejdź do treningu”.
- [ ] Commit `feat(kalendarz): popover ze statusem i oknem przeniesienia`.

### Task 5: Miesiąc i agenda

**Files:** `src/features/calendar/month-grid.tsx`, `src/features/calendar/agenda-view.tsx`, `src/features/calendar/calendar-view.tsx` (zakres agendy), `src/features/calendar/view-range.ts` jeśli zakres agendy tam jest; testy.

- [ ] Testy: `"miesiąc: podsumowanie zrobione/wszystkie tylko dla dni przeszłych"` (logika — wydziel czystą funkcję w pliku miesiąca, jeśli trzeba, i testuj ją w `*.test.ts`), `"klik w numer dnia przechodzi do widoku dnia"`, `"agenda pokazuje 7 dni widocznego tygodnia; pusty tydzień → pusty stan"`.
- [ ] Implementacja wg `CMCalendarMonth` i agendy z `CMCalendar`: mono, do 3 wpisów (2 przy odnowieniu) + „+N więcej” → dzień, ✓/× przy wpisach, „3/4” dla przeszłych dni (cała widoczna siatka); agenda = tydzień widoku, popover pod wierszem jak dziś.
- [ ] Commit `feat(kalendarz): miesiąc i agenda ze statusami`.

### Task 6: Odnowienia i okna

**Files:** `renewal-popover.tsx`, `time-grid.tsx`/`month-grid.tsx`/`agenda-view.tsx` (kolor chipu odnowienia), `block-dialog.tsx`, `scope-dialog.tsx`, `delete-block-dialog.tsx`, `new-category-dialog.tsx`; testy.

- [ ] Wygląd wg makiet (`CMCalendarRenewal`, `CMBlockDialog`, `CMScopeDialog`, `CMCategoryDialog`, `CMDeleteBlockDialog`): odnowienia szare (`#f4f4f5`/`#3f3f46`), okna jak w makietach; zachowanie bez zmian (zakres dalej blokuje niedozwolone opcje). Usuń testy wyglądu; zachowania zostają zielone.
- [ ] Commit `feat(kalendarz): odnowienia i okna wg Rhytm Data Design`.

### Task 7: Ostrzeżenie o porze w oknie bloku

**Files:** Create `src/features/calendar/insight-actions.ts`; Modify `block-dialog.tsx`; testy `insight-actions.test.ts`, test okna.

**Interfaces:**
- Produces: `"use server" loadBlockInsight(): Promise<{ ok: true; insight: StartInsight } | { ok: false }>` — 28 dni wystąpień ze statusami użytkownika (te same zapytania co `loadCalendar` + statusy, zakres `today-27..today`) → `buildTodayBlocks` → `startInsight(blocks, today)`. Auth `getUser`, filtr `user_id`.
- [ ] Testy: logika akcji (bez użytkownika → `ok:false`; zwraca `startInsight` z danych); okno: `"start ≥ 18:00 przy insight.ready i evening → ostrzeżenie z „Ustaw HH:MM–HH:MM”, klik ustawia godziny"`, `"start w najlepszym oknie → „Dobra pora…”"`, `"bez ready → nic"`. Teksty i wygląd wg `CMBlockDialog` (`hintOn`/`hintFix` w skrypcie makiety).
- [ ] Akcja wołana przy otwarciu okna; błąd = brak ostrzeżenia. Commit `feat(kalendarz): ostrzeżenie o porze w oknie bloku`.

### Task 8: Ustawienia → Kalendarz

**Files:** `src/features/settings/calendar-card.tsx` (+ test), `src/features/calendar/settings-actions.ts` jeśli trzeba.

- [ ] Test: `"przełącznik Odnowienia subskrypcji zapisuje showRenewals"`.
- [ ] Wygląd sekcji „:: 02 · Widok” wg `CMSettings` (`sec="cal"`): Widok domyślny, Domyślna długość bloku, Odnowienia subskrypcji (nowy przełącznik, to samo ustawienie co warstwa w pasku), Numery tygodni. Bez „Godzin siatki”. Commit `feat(ustawienia): kalendarz wg Rhytm Data Design`.

### Task 9: Zgodność z makietami i dokumentacja

- [ ] `PW_CHANNEL=chrome pnpm -s mockups:shots CMCalendar CMCalendarDay CMCalendarMonth CMCalendarRenewal CMBlockDialog CMScopeDialog CMSettingsCalendar` i porównanie z komponentami (wymiary, odstępy, kolory, mono); poprawki tylko wyglądu.
- [ ] Dziennik (`docs/superpowers/dziennik/2026-12-11.md` albo dzisiejszy), „Do decyzji” z kosztem pomyłki, `odlozone.md`, `stan-projektu.md`. Commit `docs: Kalendarz K1 — dziennik, Do decyzji, stan projektu`.
