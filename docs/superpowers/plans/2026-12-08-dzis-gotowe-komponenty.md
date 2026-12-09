# Dziś na gotowych komponentach — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Dziś (web), jego okna i pasek boczny webu zbudowane z komponentów shadcn / ReUI / Kibo / Magic UI zamiast ręcznych kart, bez zmiany zachowania.

**Architecture:** komponenty bibliotek kopiowane CLI shadcn do `src/components/ui/`, stylowane tokenami Northwind; karty Dziś (`src/features/today/*`) przepisane na nie z zachowaniem propsów, tekstów i ról; modele i akcje bez zmian.

**Tech Stack:** Next.js 16 (cacheComponents), React 19, Tailwind 4, shadcn (radix-ui, new-york), recharts, @tanstack/react-table, date-fns, motion, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-dzis-gotowe-komponenty.md`

## Global Constraints

- Makieta `docs/design/mockups/CMToday.dc.html` (i CMEmptyToday, CMTodayEnded, okna CMMoveBlock / CMDaySummary w jej skrypcie) wiążąca w wyglądzie; gotowy komponent dopasowujemy klasami do makiety.
- Teksty, role ARIA, nazwy dostępne i zachowanie z Dziś v3 bez zmian (istniejące testy zachowania mają przechodzić; testy klas przepisujemy).
- Telefon (< 800 px: `mobile/`, `m-*.tsx`, `TabBar`, `m-head`) bez zmian.
- Komponenty bibliotek tylko przez CLI shadcn do `src/components/ui/`; nie nadpisujemy `ui/dialog.tsx`, `ui/input.tsx`, `ui/popover.tsx`, `ui/sonner.tsx` bez przeglądu różnic (zachować ich poprawki).
- Kolory przez tokeny w `globals.css` (`--chart-*`, `--sidebar-*`); pastele kategorii z `today-stats.ts` zostają.
- `motion` i `NumberTicker` respektują `prefers-reduced-motion`.
- Kod płaski, komentarze i teksty UI po polsku; pliki CRLF zostają CRLF (pliki z CLI shadcn mogą być LF — ujednolić do CRLF jak reszta repo, jeśli `.gitattributes` tego wymaga).
- Lokalnie po każdym zadaniu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`; e2e tylko w CI — po zmianie DOM `grep` w `e2e/` i poprawa selektorów w tym samym zadaniu.
- Commit po każdym zadaniu na `feat/dzis-shadcn`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Hydratacja i SSR: recharts / motion / NumberTicker w komponentach klienckich, brak rozjazdu serwer–klient (liczby animowane startują od wartości końcowej przy ograniczonym ruchu).
2. Szerokość 800–1180 px: wykresy (`ResponsiveContainer`) się kurczą, KPI 2×2, tabela nawyków przewija się poziomo.
3. Zwinięty pasek (szyna ikon): stan zapamiętany jak dotąd, `Ctrl+\` działa, tooltipy nazw, brak arkusza mobilnego shadcn poniżej 800 px.
4. Dostępność: słupki wykresu dostępne z klawiatury z dymkiem (jak w Dziś v3), heatmapa Kibo z etykietami dni, RadioGroup / ToggleGroup z poprawnymi rolami.
5. Brak regresji w innych ekranach przez wspólne pliki (`globals.css`, `ui/*`, pasek boczny).

---

### Task 1: Instalacja bibliotek i motyw

**Files:** `components.json`, `package.json`, `pnpm-lock.yaml`, `src/components/ui/*` (nowe), `src/app/globals.css`, `src/components/ui/library-smoke.test.tsx`, `CLAUDE.md`

- [ ] Zainstaluj CLI shadcn: `card badge progress table chart sidebar sheet tooltip separator skeleton radio-group toggle-group select checkbox empty alert button` (oraz zależności rejestru). Przy pytaniu o nadpisanie istniejących `dialog/input/popover/sonner` — **nie** nadpisuj.
- [ ] Kibo `contribution-graph`, Magic UI `number-ticker`, ReUI `button`. Ruling w raporcie: jeśli API ReUI `Button` jest nadzbiorem shadcn `Button` (warianty `default/outline/ghost/secondary/destructive/link`, rozmiary `default/sm/lg/icon`), zostaje jako `ui/button.tsx`; w przeciwnym razie shadcn `button` zostaje, a ReUI pod `ui/reui-button.tsx`.
- [ ] `pnpm add @tanstack/react-table` (Data Table).
- [ ] Tokeny: `--chart-1…5` (zieleń brand, pastele kategorii wg makiety), `--sidebar`, `--sidebar-foreground`, `--sidebar-primary`, `--sidebar-accent`, `--sidebar-border`, `--sidebar-ring` z CSS makiety (`.sb-*`).
- [ ] Test dymny: każdy nowy komponent renderuje się w jsdom (recharts z zamockowaną szerokością), `tokens.test.ts` przechodzi.
- [ ] `CLAUDE.md`: zasada „Kontrolki z `@/components/controls` w wyglądzie COSS” → „shadcn (z ReUI / Kibo / Magic UI) w `src/components/ui/` jako baza; ekrany przechodzą stopniowo, reszta zostaje na `@/components/controls`”.
- [ ] Commit `feat(ui): shadcn, ReUI, Kibo i Magic UI w motywie Northwind`.

### Task 2: Pasek boczny na shadcn Sidebar

**Files:** `src/components/shell/app-sidebar.tsx`, `app-shell.tsx`, `header-tools.tsx`, `sidebar-state.tsx`, `account-popover.tsx`, `add-module-menu.tsx` + testy; `e2e/shell.spec.ts`, `e2e/search.spec.ts`

- [ ] `SidebarProvider` (open/onOpenChange z `useSidebarState`), `Sidebar collapsible="icon"`, `SidebarHeader` (logo), `SidebarContent` z `SidebarGroup` „Moduły” (+), `SidebarMenu`/`SidebarMenuButton` z `tooltip` dla szyny, `SidebarFooter` (Pomoc, Ustawienia, Kosz, wiersz konta z `DropdownMenu`/`AccountPopover`, „Plan Free/Pro”).
- [ ] `HeaderSidebarToggle` → `SidebarTrigger` (te same nazwy dostępne, tylko w powłoce); `Ctrl+\` działa; skrót `Ctrl+B` shadcn wyłączony albo zgodny — ruling w raporcie.
- [ ] Poniżej 800 px pasek się nie renderuje (bez `Sheet`), `TabBar` bez zmian.
- [ ] Testy: istniejące testy paska (kolejność, „Moduły”, brak karty planu, Plan Free/Pro, szyna) przechodzą po przepisaniu; e2e selektory sprawdzone.
- [ ] Commit `feat(powloka): pasek boczny na shadcn Sidebar`.

### Task 3: Hero i KPI

**Files:** `src/features/today/hero-card.tsx`, `kpi-cards.tsx` + testy

- [ ] Hero: `Card`, segmenty dnia na `Progress` (albo segmentowany zestaw `Progress` wg makiety), wykres tygodnia `ChartContainer` + `BarChart` stacked z `ChartTooltip`; przyszłe dni kreskowane (`<pattern>` w `defs`); słupki dostępne z klawiatury jak dotąd (przycisk/aria-label `pn 16: 6 h[ (plan)]`, dymek przy fokusie).
- [ ] KPI: section cards (dashboard-01) z `Badge` delty, liczby przez `NumberTicker` (ograniczony ruch → wartość od razu).
- [ ] Wszystkie dotychczasowe asercje tekstów i ról przechodzą.
- [ ] Commit `refactor(dzis): hero i KPI na shadcn Card, Chart i NumberTicker`.

### Task 4: Donut, nawyki i rok nawyków

**Files:** `blocks-donut.tsx`, `today-habits.tsx`, `habits-year.tsx` + testy; `e2e/today.spec.ts`, `e2e/habits.spec.ts` jeśli DOM się zmieni

- [ ] Donut: `ChartContainer` + `PieChart` (`innerRadius`, etykieta w środku), legenda z liczbami jak dotąd.
- [ ] Nawyki: Data Table (`@tanstack/react-table`, kolumny Nawyk / Ostatnie 7 dni / Seria / Skuteczność), `Checkbox` odhaczenia z dotychczasową nazwą dostępną, `Progress` skuteczności, `Badge` licznika; region „Nawyki na dziś” bez zmian.
- [ ] Rok nawyków: Kibo `ContributionGraph` (364 dni, poziomy 0–4 wg progów z Dziś v3, legenda „mniej / więcej”, przyszłe dni z obwódką), chip „Najdłuższa seria”.
- [ ] Commit `refactor(dzis): donut, tabela nawyków i rok nawyków na shadcn i Kibo`.

### Task 5: Prawa kolumna

**Files:** `now-card.tsx`, `side-cards.tsx`, `first-steps.tsx` + testy

- [ ] `Card`/`CardHeader`/`CardContent`, `Badge` (liczniki, „za 2 h 10 min”, „jutro”), `Button` (ReUI/shadcn wg rulingu z zadania 1), `Progress` w „TRWA”, `Checkbox` zadań; stany puste przez `Empty`; „Pierwsze kroki” `Card` + `Progress` + `Checkbox`.
- [ ] Blokada przycisków w toku i obsługa odrzucenia bez zmian (testy z ref guard przechodzą).
- [ ] Commit `refactor(dzis): prawa kolumna na shadcn Card, Badge i Button`.

### Task 6: Okna

**Files:** `move-dialog.tsx`, `day-summary-dialog.tsx` + testy

- [ ] `Dialog` (istniejący `ui/dialog.tsx`), opcje „Zostaw / Przenieś” i propozycje na `RadioGroup`, wybór zakresu („Tylko niezrobione zadania (n)” / cały blok) i dni na `ToggleGroup`, wiersze podsumowania na `ToggleGroup` (Zrobione / Niezrobione / Przenieś), wybór terminu w podsumowaniu na `Select`; `TimePicker` zostaje.
- [ ] Wszystkie dotychczasowe testy zachowania przechodzą (role mogą się zmienić z `button[aria-checked]` na `radio` — wtedy przepisz asercje i e2e).
- [ ] Commit `refactor(dzis): okna na shadcn RadioGroup, ToggleGroup i Select`.

### Task 7: Złożenie, animacje, zrzut

**Files:** `today-view.tsx` + test; `src/app/globals.css` (usunięte nieużywane keyframes `rh-*`, jeśli zastąpione)

- [ ] Wejście kart przez `motion` (`initial`/`animate`, opóźnienie kolejnych kart, `useReducedMotion`), usunięcie zastąpionych animacji CSS.
- [ ] Zrzut 1440 px przez tymczasową stronę `/dev/` z danymi przykładowymi (bez logowania, usunięta przed commitem), porównanie z makietą CMToday i CMEmptyToday; różnice poprawione albo w raporcie.
- [ ] Commit `refactor(dzis): animacje wejścia na motion`.

### Task 8: e2e i dokumenty

- [ ] Wypchnięcie, CI do zielonego (e2e desktop i mobile, zrzuty `visual.spec.ts`).
- [ ] Dokumenty (kontroler): dziennik, `stan-projektu.md`, `odlozone.md`.
