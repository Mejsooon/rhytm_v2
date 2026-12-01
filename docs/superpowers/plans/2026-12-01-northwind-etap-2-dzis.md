# Northwind, etap 2 (Dziś) — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ekran Dziś (web i telefon) wygląda i działa jak `NWToday*`, `NWEmptyToday`, `NWQuickAdd`, `MNToday*`, `MNEmptyToday`, `MNQuickAdd`; „Twój sport” steruje kafelkami.

**Architecture:** Wszystkie liczby ekranu (status bloku, podsumowanie tydzień/miesiąc, godziny w porach dnia, „Ostatnio”) to czyste funkcje w `src/features/today/model.ts`, liczone z danych, które `loadToday` już zbiera (plus miesiąc i subskrypcje). Jedyna zmiana bazy: kolumna `profiles.tracked_sports`. Widoki web i telefon korzystają z tych samych funkcji.

**Tech Stack:** Next.js 16, React 19, Tailwind 4 (tokeny Northwind z etapu 0), kontrolki z `@/components/controls`, Supabase (migracja + pgTAP), Vitest, Playwright (CI).

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 2). Makiety: `docs/design/mockups/{NWToday,NWTodayPole,NWEmptyToday,NWQuickAdd,MNToday,MNTodayPole,MNEmptyToday,MNQuickAdd}.dc.html` — czytać także skrypt (renderVals), nie tylko układ.

## Global Constraints

- Gałąź `feat/northwind-dzis` od `main` (`b07ec8f`). Komentarze i teksty UI po polsku; kod płaski; w SQL aliasy z `AS`.
- Bez nowych zależności. Tylko `@/components/controls` i tokeny z etapu 0 (`bg-data`, `bg-lime`, `bg-brand-soft`, `text-brand-foreground`, `border-field-border`, …).
- Status bloku **bez nowej kolumny** (decyzja ze spec.): bez zadań i w przyszłości = Zaplanowany; trwa teraz = W toku; minął, ma zadania i żadne nie jest zrobione = Pominięty; reszta minionych = Zrobiony.
- „Wysiłek” = istniejąca trudność 1–10. Subskrypcje na Dziś tylko gdy moduł nie jest ukryty.
- Decyzje Mejsona (2026-12-01): „Twój sport” ma kartę w Ustawieniach już w tym etapie; akcje zbiorcze planu dnia **wszystkie trzy** (Przesuń na jutro, Duplikuj, Usuń); „Ostatnio” z bloków, treningów i snu, bez nowej tabeli.
- Ruling: „Twój sport” to `profiles.tracked_sports jsonb not null default '{}'`: klucz `run` | `gym` | nazwa aktywności małymi literami → `{ "on": boolean, "goal": number | null }`. Brak klucza: `run` i `gym` włączone, reszta wyłączona. Cel biegu i treningów dalej w `km_goal_*` i `workouts_goal_*` (nie duplikujemy); `goal` dotyczy sesji/tydz. innych sportów.
- Migrację uruchamia Mejson (`pnpm exec supabase db push --remote`); kod scala się dopiero po jego potwierdzeniu. Migracja nie usuwa danych.
- Przed commitem testy dotkniętych plików zielone; na końcu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`. Trailer commita z system-reminder (Claude Sonnet 5.5) oraz `Claude-Session`.

## Review Focus

1. Blok trwający przez północ, blok bez zadań w przeszłości i blok o długości 0 dostają jeden poprawny status. (Zadanie 1)
2. Tydzień od niedzieli, miesiąc z 28/31 dniami i konto bez żadnych danych: brak dzielenia przez zero, brak „NaN %”. (Zadanie 1)
3. „Twój sport” bez żadnego zaznaczonego sportu: Ustawienia blokują zapis, Dziś pokazuje stan „brak śledzonych sportów”, nie pustą siatkę. (Zadania 2, 4)
4. Zaznaczenie w tabeli znika po odświeżeniu danych i nie obejmuje bloków, których już nie ma; „Przesuń na jutro” i „Usuń” na bloku z serii dotyczą tylko dzisiejszego wystąpienia. (Zadanie 5)
5. Ukryty moduł Subskrypcje lub Nawyki: karta znika, nie pokazuje „0,00 zł”. (Zadanie 6)

---

### Task 1: Model ekranu (czyste funkcje)

**Files:** Modify `src/features/today/model.ts`; Test `src/features/today/model.test.ts`.

**Interfaces — Produces** (używają zadania 3–8):
```ts
export type BlockStatus = "done" | "skipped" | "running" | "planned";
export function blockStatus(o: { startMin: number; durationMin: number; day: IsoDate; today: IsoDate; nowMin: number; tasksDone: number; tasksTotal: number }): BlockStatus;
export type RangeSummary = { percent: number | null; done: number; total: number; skipped: number; running: number; deltaPoints: number | null; kpis: Kpi[] };
export type Kpi = { key: string; label: string; value: string; unit: string; delta: string; tone: "up" | "dn" | "eq" };
export function rangeSummary(input: { range: "week" | "month"; /* dane jak w weekTiles */ tracked: TrackedSports }): RangeSummary;
export type DayHours = { day: IsoDate; label: string; morning: number; afternoon: number; evening: number; skipped: boolean[]; state: "done" | "today" | "plan" };
export function hoursByPeriod(input: { weekStartDate: IsoDate; today: IsoDate; nowMin: number; /* bloki i zadania */ }): { days: DayHours[]; averageH: number };
export type FeedItem = { kind: "block" | "gym" | "run" | "activity" | "sleep"; title: string; detail: string; when: string };
export function recentFeed(input: { today: IsoDate; nowMin: number; /* bloki, sport, sen */ limit: number }): FeedItem[];
export type TrackedSports = Record<string, { on: boolean; goal: number | null }>;
export function trackedWithDefaults(raw: unknown): TrackedSports;
```
Pory dnia: rano < 12:00, popołudnie 12:00–18:00, wieczór ≥ 18:00 (blok liczony do pory swojego startu).

- [ ] **Step 1: Testy** (nazwy dosłownie): „blok w przyszłości jest zaplanowany”; „blok trwający teraz jest w toku”; „blok z zadaniami, żadne zrobione, po czasie, jest pominięty”; „blok bez zadań po czasie jest zrobiony”; „blok przez północ jest w toku o 00:30 dnia następnego”; „11 z 13 bloków daje 85%”; „konto bez bloków daje percent null, nie NaN”; „tydzień od niedzieli porównuje pn–wt z poprzednim”; „miesiąc listopada ma 30 dni”; „trackedWithDefaults: brak klucza → bieg i siłownia włączone”; „godziny w porach: blok 11:30–13:00 liczy się do rana”; „recentFeed zwraca najnowsze najpierw i max limit”.
- [ ] **Step 2:** `pnpm -s vitest run src/features/today/model.test.ts` → FAIL.
- [ ] **Step 3:** Implementacja w `model.ts`; `weekTiles`/`weekBars` zostają (kafelki tygodnia budują się z `rangeSummary`, stary kod usuwa zadanie 4). Wartości z makiety: „+6 pkt vs pn–wt tyg. 46” = różnica % zrobionych w tym samym odcinku poprzedniego tygodnia.
- [ ] **Step 4:** testy → PASS. Commit `feat(northwind): model ekranu Dziś`.

### Task 2: „Twój sport” (migracja, ustawienia)

**Files:** Create `supabase/migrations/20261212100000_twoj_sport.sql`, `supabase/tests/twoj_sport.test.sql`; Modify `src/types/database.ts`, `src/features/settings/actions.ts`, nowy `src/features/settings/sport-card.tsx` (+ test), `src/features/settings/settings-tabs.tsx` (karta w zakładce Ogólne), wersja telefonu w `src/features/settings/mobile/`; Test `actions.test.ts`.

- [ ] **Step 1:** Migracja: `alter table public.profiles add column tracked_sports jsonb not null default '{}'::jsonb check (jsonb_typeof(tracked_sports) = 'object')`. pgTAP: kolumna istnieje, domyślnie `{}`, odrzuca tablicę, użytkownik nie widzi cudzego profilu (wzorzec z istniejących testów profilu). Brak usuwania danych.
- [ ] **Step 2:** `saveTrackedSports(input)` w `settings/actions.ts`: walidacja Zod (klucze ≤ 40 znaków, `goal` 1–14 lub null, co najmniej jeden `on: true` — inaczej `{ ok:false, error:"Zaznacz co najmniej jeden sport." }`). Testy: zapis, odrzucenie pustego zaznaczenia, odrzucenie `goal` 0 i 15.
- [ ] **Step 3:** `SportCard` wg `NWSettings` (sekcja „Twój sport”): wiersze Bieg, Siłownia, wbudowane i własne aktywności z checkboxem, kolor, opisem i polem celu sesji/tydz.; pole „Dodaj sport” tworzy własny rodzaj istniejącą akcją aktywności; zapis automatyczny jak w `goals-card` (stopka ze statusem i „Cofnij”). Test: wyłączenie ostatniego sportu pokazuje błąd i nie zapisuje.
- [ ] **Step 4:** `pnpm -s vitest run src/features/settings` → PASS. Commit `feat(northwind): „Twój sport” w ustawieniach`.

### Task 3: Dane ekranu (`loadToday`)

**Files:** Modify `src/features/today/load-today.ts` (+ test), `src/features/today/use-today-store.ts` jeśli trzeba.

- [ ] **Step 1: Testy** (`load-today.test.ts`): „zwraca śledzone sporty z domyślnymi”; „dla miesiąca dołącza bloki i treningi z poprzedniego miesiąca”; „sumę subskrypcji i najbliższe odnowienie, gdy moduł nie jest ukryty”; „bez subskrypcji gdy moduł ukryty”.
- [ ] **Step 2:** Rozszerz `TodayData` o `tracked: TrackedSports`, `month: { from, to, prevFrom, prevTo }` z blokami i treningami obu miesięcy (zakres liczony od strefy profilu), `subscriptions: { monthlyTotal: number; yearlyTotal: number; byCategory: {name,amount}[]; nextRenewal: {title, amount, date} | null } | null` (null = moduł ukryty lub brak), `habitsModuleHidden`. Zapytania w istniejącym `Promise.all` (bez nowej fali).
- [ ] **Step 3:** testy → PASS. Commit `feat(northwind): dane ekranu Dziś`.

### Task 4: Web — górny pasek, nagłówek, podsumowanie

**Files:** Modify `today-view.tsx`, `week-card.tsx` (zastąpiony kartą podsumowania), nowe `summary-card.tsx` (wskaźnik łukowy, kafelki KPI), `hours-chart.tsx` (wykres „Godziny w blokach”); Test: `today-view.test.tsx`, nowe `summary-card.test.tsx`, `hours-chart.test.tsx`; usuń `week-card.tsx`/test po przeniesieniu.

- [ ] **Step 1: Testy:** wskaźnik: `role="img"` z opisem „85% bloków wykonanych, +6 pkt vs …”; kolor łuku: < 50% terakota, 50–79% żółty, ≥ 80% zieleń marki; przełącznik Tydzień/Miesiąc (`aria-pressed`) zmienia tytuł na „Ten tydzień”/nazwę miesiąca i liczby; kafelki z `tracked` (Pole dance zamiast Biegu, gdy tylko ona śledzona; „brak śledzonych sportów” przy pustym); wykres ma opis dla czytników z godzinami tygodnia, linię średniej, kropki pominiętych i jasne słupki planu.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja wg `NWToday` (karta `hero`: lewa kolumna 320 px ze wskaźnikiem 200 px, prawa z KPI i wykresem; poniżej 1100 px jedna kolumna). Górny pasek: godzina i miasto (strefa profilu), przycisk zakresu tygodnia (link do kalendarza), „Dodaj blok” z menu (bez zmian funkcji, nowe klasy). Nagłówek: „Dziś” + „Wtorek, 17 listopada · 7 bloków w planie · 1 pominięty”. Dane z `rangeSummary` i `hoursByPeriod`.
- [ ] **Step 4:** testy → PASS; usuń martwy kod `weekBars` i jego testy, jeśli nic go nie używa. Commit `feat(northwind): podsumowanie i godziny w blokach`.

### Task 5: Web — tabela „Plan dnia”

**Files:** Modify `day-plan.tsx` (+ test), `use-today-store.ts`; nowe `day-plan-bulk.ts` (akcje zbiorcze) + test; Modify `src/features/calendar/actions.ts` tylko jeśli brakuje akcji przesunięcia wystąpienia.

- [ ] **Step 1: Testy:** kolumny Blok / Status / Kategoria / Godziny / Zadania (x/y + pasek) / Czas / Przypomnienie; plakietki statusów (zrobiony zielona, pominięty czerwona, w toku niebieska, zaplanowany szara); zaznaczanie wiersza i „zaznacz wszystkie”; pasek akcji (`role="toolbar"`) po zaznaczeniu: „Przesuń na jutro”, „Duplikuj”, „Usuń”, „Odznacz wszystkie”; „Filtruj” po statusie i „Sortuj” po godzinie/statusie; zaznaczenie czyści się po odświeżeniu danych; „Usuń” pyta o potwierdzenie (`ConfirmDialog`).
- [ ] **Step 2:** FAIL → **Step 3:** tabela jak w `NWToday` (`nwt` → odpowiednik z kontrolek; tabele w ogólnym stylu Northwind z etapu 0 nie istnieją, więc styl lokalny w pliku). Akcje: przesunięcie = wyjątek wystąpienia na jutro tą samą godziną, duplikat = nowy blok dziś, ta sama godzina i kategoria, bez zadań i serii; usunięcie = wyjątek wystąpienia (blok jednorazowy: kosz jak dotąd). Użyj istniejących akcji kalendarza (`createBlock`, zakres „tylko to wystąpienie”).
- [ ] **Step 4:** testy → PASS. Commit `feat(northwind): tabela planu dnia`.

### Task 6: Web — karty Ostatnio, Subskrypcje, Nawyki

**Files:** Modify `today-habits.tsx` (+ test); nowe `recent-card.tsx`, `subscriptions-card.tsx` (+ testy); Modify `today-view.tsx`.

- [ ] **Step 1: Testy:** „Ostatnio”: do 5 wpisów z ikoną w tonie, tytułem, szczegółem i czasem, link „Wszystko” → `/powiadomienia`; „Subskrypcje miesięcznie”: suma, „≈ … rocznie”, pasek udziałów kategorii, trzy największe kategorie, baner „Jutro odnowienie: …” tylko gdy odnowienie za ≤ 7 dni; karta nie renderuje się przy `subscriptions === null`; „Nawyki na dziś”: chipy (`aria-pressed`), maks. 5 + „Więcej” (rozwija pozostałe), podpis „3 z 5 zrobione · Woda 2 l: seria 12 dni”.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja, układ `cards3` (3 kolumny, poniżej 1100 px jedna). Chip nawyku używa `Chip`/stylu z etapu 0.
- [ ] **Step 4:** testy → PASS. Commit `feat(northwind): karty Ostatnio, Subskrypcje i Nawyki`.

### Task 7: Web — pusty stan i „Szybko dodaj”

**Files:** Modify `first-steps.tsx`, `today-view.tsx` (gałąź `noweKonto`), `quick-add-dialog.tsx`, `quick-add.ts` (+ testy).

- [ ] **Step 1: Testy:** pusty stan: „Cześć, {imię}”, „Pierwsze kroki” z plakietką „nowe konto”, „Zajmie to około 5 minut”, licznik „x / 5”, „Ukryj listę”, pasek „Lista jest ukryta… Pokaż”; karty z pustymi komunikatami („Brak bloków na dziś”, „Nic się jeszcze nie wydarzyło”, „Dodaj subskrypcję”, „Brak nawyków”); „Szybko dodaj”: wiersz „Rozumiem to tak” z typem, dniem, godziną, dodatkowym polem i przykładami, rozpoznaje wbudowane sporty z „Twój sport” (np. „pole dance sb 18:00–19:30” → typ Pole dance, 1 h 30 min), `Enter` zapisuje, „Otwórz pełny formularz” zachowuje tekst.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja wg `NWEmptyToday` i `NWQuickAdd`; parser `quick-add.ts` rozszerz o rodzaje aktywności i zakres godzin, bez zmiany istniejących reguł.
- [ ] **Step 4:** testy → PASS. Commit `feat(northwind): pusty stan i szybkie dodawanie`.

### Task 8: Telefon

**Files:** Modify `mobile/m-today.tsx`, `mobile/m-quick-add.tsx` (+ testy); `today-view.tsx` (przekazanie nowych danych).

- [ ] **Step 1: Testy:** nagłówek „Wtorek, 17 lis” z „Dzień dobry, {imię} · 11 z 13 bloków”; pasek dni tygodnia z kropką danych; karta „w toku” (ciemna) tylko gdy jest blok w toku, z paskiem i „zostało N min”; karta podsumowania z pierścieniem 76 px, przełącznik Tydzień/Miesiąc, siatka 4 kafelków (z `tracked`); „Plan dnia” jako oś czasu z kolorem kategorii i znacznikiem statusu (zrobiony, pominięty przekreślony i przygaszony, w toku „teraz”, zaplanowany pusty); „Nawyki dziś x/5” z kółkami i serią; karta snu; pływający „+”; pusty stan „Pierwsze kroki” (5 wierszy) wg `MNEmptyToday`; arkusz szybkiego dodawania z zakładkami Blok/Zadanie/Nawyk/Trening i „Rozpoznane z tekstu”.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja wg `MNToday`, `MNTodayPole`, `MNEmptyToday`, `MNQuickAdd`; cele dotykowe ≥ 44 px.
- [ ] **Step 4:** testy → PASS. Commit `feat(northwind): Dziś na telefonie`.

### Task 9: e2e, kontrola wzrokowa, dokumentacja, PR

**Files:** Modify `e2e/today.spec.ts` (+ helpery), `docs/superpowers/dziennik/2026-12-01.md`, `stan-projektu.md`, `odlozone.md`.

- [ ] **Step 1:** e2e (web i telefon): status bloku po odhaczeniu zadania, przełącznik Tydzień/Miesiąc, zaznaczenie i „Przesuń na jutro”, chip nawyku → licznik, „Twój sport” w Ustawieniach zmienia kafelki, pusty stan nowego konta, „Szybko dodaj” zapisuje bieg. Nieuruchamiane lokalnie (CI).
- [ ] **Step 2:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` → zielone.
- [ ] **Step 3:** Kontrola wzrokowa: `PW_CHANNEL=chrome pnpm -s mockups:shots NWToday` i `MNToday` kontra aplikacja w 1440 i 390 (po zalogowaniu na koncie testowym; czego się nie da, wypisz w PR).
- [ ] **Step 4:** Dziennik, stan, odłożone; push; `gh pr create`; CI zielone. Podaj Mejsonowi polecenie migracji; scalenie dopiero po jego „migracja przeszła” i „scal do main”.
