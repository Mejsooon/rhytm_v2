# Dziś według „Rhytm Data Design”, część A — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** ekran Dziś wygląda i działa jak CMTodayFlow (tryby dzień / koniec bloku / wieczór / dzień wolny / pole) i CMEmptyToday.

**Spec:** `docs/superpowers/specs/2026-12-11-dzis-data-design.md`; zachowania: `docs/superpowers/specs/2026-12-11-dzis-makieta-zachowania.md`.

## Global Constraints

- Makieta `docs/design/mockups/CMTodayFlow.dc.html` (i CMEmptyToday) wiążąca w wyglądzie i zachowaniu: czytaj CSS, znaczniki i skrypt. Zrzut: `PW_CHANNEL=chrome pnpm -s mockups:shots CMTodayFlow` (tryby: CMTodayEnded, CMDaySummary, CMMoveBlock, CMTodayFree, CMTodayPole).
- Rozstrzygnięcia rozbieżności: spec, „Decyzje Claude”.
- Istniejąca logika do użycia (nie duplikować): `src/features/today/` — `status-model.ts` (`buildTodayBlocks`), `status-actions.ts` (`setBlockStatus`, `moveOccurrence`, `saveDaySummary`), `slots-model.ts` (wolne terminy), `insight-model.ts`, `today-stats.ts` (`weekBars`, `weekCounts`, `doneKpi`, `focusToday`), `today-habits.tsx` / `habits/model` (seria, 7 dni, 30 dni), `use-today-store.ts` (optymistyczne zmiany), `first-steps*`, `tasks/actions.ts` (`toggleTask`), `calendar` (wyjątki wystąpień, `use-deferred-delete.ts`).
- Komponenty z `src/components/ui/`; nowe przez CLI shadcn bez nadpisywania; zmiany w kodzie dostawcy z `// rhytm: …`.
- Testy wg `CLAUDE.md` (sekcja „Testy przy redesignie”): stare testy ekranu Dziś usuwamy, nowe tylko na zachowanie; logika z testami w `*.test.ts`.
- Kod płaski, komentarze i UI po polsku, CRLF zostaje CRLF, SQL z `AS`.
- Lokalnie po każdym zadaniu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`; e2e tylko w CI — po zmianie DOM popraw `e2e/today.spec.ts` (i inne pliki e2e dotykające Dziś) w tym samym zadaniu.
- Wygląd: tymczasowa strona `src/app/dev/dzis/page.tsx` z danymi przykładowymi, zrzut Playwright (kanał Chrome) 1440 × 900, porównanie z makietą; strona usunięta przed commitem; `next.config.ts`/`tsconfig.json` nie trafiają do commita.
- Commit po zadaniu na `feat/dzis-data-design`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Stany bloku (zrobione / częściowo / niezrobione / do potwierdzenia / trwa / w planie / przeniesione) spójne w tabeli, pasku 06–24, kartach odczytu, „Podsumuj dzień” i Tygodniu; zegar w strefie profilu, bez rozjazdu hydratacji.
2. „Cofnij” przywraca pełny poprzedni stan (status, zadania, termin, przedłużenie, wstawione bloki).
3. Stara baza bez `partial`: zapis działa (fallback na `done`).
4. Dostępność: tabela z nagłówkami, przyciski ikon z nazwami, rozwijanie z klawiatury, okna z fokusem i Esc, tooltipy kart osiągalne z klawiatury.

---

### Task 1: Migracja, modele i akcje

**Files:** `supabase/migrations/20261217100000_status_czesciowo.sql`, `supabase/tests/status_czesciowo.test.sql`, `src/types/database.ts`; `src/features/today/{status-model,status-actions,today-stats,insight-model,slots-model}.ts` + testy; nowy `src/features/today/flow-model.ts` + test

- [ ] Migracja: check `block_statuses.status in ('done','missed','partial')` + pgTAP.
- [ ] `setBlockStatus` przyjmuje `partial`; przy `23514` zapisuje `done` i zwraca flagę `fallback`.
- [ ] Akcje: `finishBlock` (status + los niezrobionych zadań: `tomorrow` / `next` / `delete`, wg specu Decyzja 2, z danymi do cofnięcia), `extendOccurrence` (+15 min, wyjątek wystąpienia), `insertFromTemplate` (bloki jednorazowe dziś z bloków sprzed 7 dni), podpowiedzi „Na dziś” (Decyzja 5) — każda z autoryzacją jak istniejące akcje i z testami.
- [ ] `flow-model.ts`: wiersze „Przebiegu dnia” (wczoraj, sen, bloki, nawyki z `remind_at`, planowany sen) z kolejnością i „co dalej” wg spec makiety §3; tryb ekranu (Decyzja 10); `lgSum`; segmenty paska 06–24.
- [ ] `insight-model`: najlepsze okno startu kontra po 18:00, próg 20 zrobionych, dane do „Skąd to wiem?”. `today-stats`: karta „Plan tygodnia %” (Decyzja 9), tabela tygodnia kategoria × dzień (done/plan, Σ, Razem) z `weekBars`.
- [ ] Commit `feat(dzis): status częściowo (migracja), modele i akcje Przebiegu dnia`.

### Task 2: Nagłówek, karty odczytu i Przebieg dnia

**Files:** `src/features/today/today-view.tsx`, nowe `readouts.tsx`, `day-flow.tsx`; usunięcie `hero-card`, `kpi-cards`, `blocks-donut`, `habits-year`, `now-card` (z testami, jeśli nic innego ich nie używa); `src/app/layout.tsx` (Geist Mono)

- [ ] Nagłówek i etykiety sekcji wg makiety; przycisk „Podsumuj dzień N”.
- [ ] 6 kart odczytu z miernikiem 10 kratek i tooltipami (spec makiety §2).
- [ ] „02 · Przebieg dnia”: pasek 06–24, tabela, rozwijanie zadań, odhaczanie nawyków i zadań, ✓/× potwierdzania, „Zakończ” (od razu albo okno „Zakończyć…?”), menu „⋯”, popover „Przenieś”, odliczanie, toasty z „Cofnij”.
- [ ] Commit `feat(dzis): karty odczytu i Przebieg dnia wg makiety`.

### Task 3: Tryby, okna i dolne sekcje

**Files:** `today-view.tsx`, `day-summary-dialog.tsx`, `move-dialog.tsx`, nowe `free-day.tsx`, `template-dialog.tsx`, `week-table.tsx`, `sleep-chart.tsx`; `today-habits.tsx`, `side-cards.tsx`, `first-steps.tsx`

- [ ] Tryby koniec bloku / wieczór / dzień wolny (podpowiedzi, „Z szablonu dnia”) / pole.
- [ ] „Podsumuj dzień” i „Zostaw albo przenieś” wg spec makiety §5 (istniejąca logika, nowy wygląd).
- [ ] „03 · Tydzień”, „04 · Nawyki”, „05 · Wniosek” (z „Skąd to wiem?”), „06 · Sen” (14 nocy), karta odnowienia, nowe konto (spec makiety §6).
- [ ] Commit `feat(dzis): tryby, okna i sekcje tygodnia, nawyków, wniosku i snu`.

### Task 4: e2e i dokumenty

- [ ] Wypchnięcie, CI do zielonego.
- [ ] Dokumenty (kontroler): dziennik, `stan-projektu.md`, `odlozone.md`, „Do decyzji”, polecenie migracji dla Mejsona.
