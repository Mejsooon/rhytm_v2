# Redesign webu (makiety NW z 2026-12-04) — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** web (≥ 800 px) wygląda i działa jak makiety `NW*` z commitu `497c6cd`: nowe logo, jasna powłoka z zielonym akcentem, karty „hero” w Sporcie, Nawykach i szczegółach nawyku, nowe stany szybkiego dodawania i teksty bez myślników.

**Architecture:** zmiany wyłącznie w klasach Tailwind i JSX istniejących komponentów; wspólne komponenty web/telefon zmieniamy wariantem `min-[800px]:` albo w blokach web. Jedyna nowa logika: klikalny kalendarz w szczegółach nawyku (istniejący `useHabitsStore().toggle` → `setHabitCheck`), słupki „Ostatnie 7 dni” i pierścienie liczone z istniejącego modelu nawyków, stany pustego/nierozpoznanego tekstu w szybkim dodawaniu. Bez migracji.

**Tech Stack:** Next.js 16 (cacheComponents), React 19, Tailwind 4, `@/components/controls`, `lucide-react`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-redesign-webu.md`; makiety `docs/design/mockups/NW*.dc.html` (różnica: `git diff 497c6cd~1 497c6cd -- docs/design/mockups`).

## Global Constraints

- Makiety są wiążące w sprawach wyglądu; czytaj też skrypt makiety (`<script>`), nie tylko znaczniki. Wartości z tabeli „Zmiany wspólne” w specu kopiuj dokładnie.
- Telefon bez zmian: nie dotykaj plików `m-*.tsx` ani katalogów `mobile/`; w komponentach wspólnych tylko `min-[800px]:` albo blok web (`max-[799px]:hidden`). Wyjątek: logo (zadanie 1).
- Kod płaski, bez funkcji pomocniczych skaczących po plikach; komentarze i teksty UI po polsku; odmiana liczebników przez istniejące wzorce (`rowsForm` w `src/features/pages/rows-label.ts`, `odmiana` w module).
- SQL (gdyby się pojawił): aliasy zawsze z jawnym `AS`. Ten plan nie ma migracji.
- Kontrolki z `@/components/controls`, ikony z `lucide-react`; bez nowych zależności.
- Kolory przez tokeny, gdy istnieją: `brand` `#3f7350`, `brand-soft` `#f1f6f2`, `brand-foreground` `#2f5239`, `brand-border` `#a7c4ae`, `subtle` `#f4f4f5`, `data` `#6b9a78`; pozostałe wartości jako `[#…]` z makiety.
- Lokalnie po każdym zadaniu: `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — zielone. e2e i pgTAP tylko w CI.
- `e2e/visual.spec.ts` tylko robi zrzuty; zmienione nagłówki i teksty poprawiamy w selektorach (zadanie 12).
- Pliki z końcami linii CRLF zostają CRLF.
- Commit po każdym zadaniu na `feat/redesign-webu`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Szerokość 800–1100 px: karty „hero” (Sport, Nawyki, szczegóły nawyku) przechodzą w jedną kolumnę bez poziomego przewijania; test w zadaniach 6–8 sprawdza klasy `max-[1100px]:grid-cols-1`.
2. Brak danych: zero nawyków na dziś (pierścień „0/0”, wypełnienie 0, plakietka „komplet” jak w skrypcie makiety, bez dzielenia przez zero), nawyk bez historii (słupki 0 %, wysokość min. 4 %), Sport bez rekordów i bez następnego treningu; testy w zadaniach 6–8.
3. Szybkie podwójne kliknięcia dnia w kalendarzu nawyku i błąd zapisu: stan wraca, toast błędu (mechanizm `useHabitsStore`); test w zadaniu 8.
4. Telefon: widoki `< 800 px` renderują to samo co przed pakietem — testy mobilne (`*-mobile.test.tsx`, `m-*.test.tsx`) przechodzą bez zmian asercji; zadanie 12 to sprawdza.
5. Zapisane kategorie z `#0070f3` dalej da się edytować (walidacja koloru); test w zadaniu 5.

---

### Task 1: Logo, pasek boczny, nagłówek modułu i tło treści

**Files:**
- Modify: `src/components/brand/rhytm-logo.tsx`, `src/components/brand/rhytm-logo.test.tsx`
- Modify: `src/components/shell/app-sidebar.tsx` (pełny pasek ~379–560, szyna ~183–245), `src/components/shell/app-sidebar.test.tsx`
- Modify: `src/components/shell/module-header.tsx`, `src/components/shell/module-header.test.tsx`
- Modify: `src/components/shell/app-shell.tsx`, `src/components/shell/app-shell.test.tsx`
- Modify: `src/components/auth/auth-shell.tsx`, `src/features/onboarding/wizard.tsx` (rozmiar 26 px)

**Interfaces:**
- Produces: `RhytmLogo({ size?: number; withWordmark?: boolean; className?: string })` — bez zmiany API; `withWordmark` rysuje wektorowy napis (`<svg width=44.7 height=12.7 viewBox="0 36 494 140" fill="#18181b" aria-hidden>`, pięć ścieżek skopiowanych z `NWSidebar.dc.html`); całość ma `role="img" aria-label="rhytm"` na znaku.

- [ ] **Step 1: Testy (najpierw czerwone)**
  - `rhytm-logo.test.tsx`: 9 prostokątów; wypełnienia w kolejności `["#18181b","#3f7350","#c9dccd","#3f7350","#c9dccd","#fde68a","#c9dccd","#18181b","#3f7350"]`; brak atrybutu `opacity`; z `withWordmark` jest drugi `svg` z `viewBox="0 36 494 140"` i 5 `path`; `getByRole("img", { name: "rhytm" })` istnieje; bez `withWordmark` jest jeden `svg`. Usuń stare testy kryć i `#15803d`.
  - `app-sidebar.test.tsx`: aktywny link ma klasę `bg-brand-soft`, nie ma `bg-white`; jego etykieta (`span`) ma `text-brand-foreground`; aktywny „Kosz” ma `bg-brand-soft`, ale etykieta bez `text-brand-foreground`; `nav` pełnego paska ma `bg-white`; przycisk „Szukaj” ma `bg-subtle`.
  - `module-header.test.tsx`: nagłówek web ma `min-h-14`, `px-8`, `bg-white`.
  - `app-shell.test.tsx`: `<main id="tresc">` ma `min-[800px]:bg-[#fafafa]`.
- [ ] **Step 2:** `pnpm -s test src/components` — FAIL na nowych asercjach.
- [ ] **Step 3: Logo** — stała `KWADRATY` z `fill` z makiety, bez `opacity` i `fill-foreground`; napis jak w Interfaces.
- [ ] **Step 4: Pasek** — `POZYCJA_AKTYWNA = "bg-brand-soft text-foreground"`; etykieta aktywnej pozycji w `<span className="text-brand-foreground">` (bez Kosza); tło `bg-white` (pasek i szyna, szkielet w `app-shell.tsx` też); pełny pasek `px-2 py-3 gap-[3px]`; wiersz logo `h-12 pl-2 pr-1`, logo `size={26} withWordmark`; „Szukaj” `mb-1.5 rounded-lg bg-subtle`. Wskaźnik upuszczenia przy przeciąganiu bez zmian.
- [ ] **Step 5: Nagłówek i tło** — `ModuleHeader` web: `min-h-14 px-8 py-2 bg-white`; `<main>`: `min-[800px]:bg-[#fafafa]`; `AuthShell` i `wizard.tsx`: logo 26 px z napisem.
- [ ] **Step 6:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 7: Commit** `feat(web): nowe logo, jasny pasek boczny i nagłówek 56 px`

### Task 2: Kontrolki i tabele — przełącznik, KPI, zakładki, nagłówki i paski wierszy

**Files:**
- Modify: `src/components/controls/switch.tsx`, `switch.test.tsx`
- Modify: `src/components/controls/kpi-strip.tsx`, `kpi-strip.test.tsx`
- Modify (podkreślenie zakładki `#18181b`/`foreground` → `brand`): `src/features/sport/sport-web.tsx:229`, `src/features/subscriptions/subscription-tiles.tsx:22`, `src/features/sport/templates-list.tsx`, `src/features/pages/table/view-tabs.tsx`, `src/features/settings/settings-tabs.tsx`
- Modify (`<th>`: `h-[42px] bg-subtle`): `src/features/habits/habits-table.tsx`, `src/features/sport/sport-table.tsx`, `src/features/today/day-plan.tsx`, `src/features/pages/table/page-table.tsx`
- Modify (paski wierszy): `src/features/today/day-plan.tsx`, `src/features/sport/sport-table.tsx`
- Test: istniejące testy tych plików

**Interfaces:**
- Produces: `KpiItem = { label; value; unit?; delta; tone: "up"|"dn"|"eq"|"lime"; bar?: number }` — `bar` (0–100) rysuje pod wartością pasek `h-1.5 rounded-full bg-subtle` z wypełnieniem `bg-data` o szerokości `min(100, bar)%`. Etykieta kafelka: `text-[13px] font-medium text-[#52525b]`.
- Produces: klasa paska wiersza „W toku” `[&>td:first-child]:shadow-[inset_3px_0_0_#1d4ed8]`, zaplanowanego (Sport) `[&>td:first-child]:shadow-[inset_3px_0_0_#a7c4ae]` — na `<tr>`.

- [ ] **Step 1: Testy**
  - `switch.test.tsx`: włączony ma `bg-primary` i `min-[800px]:bg-brand`; gałka włączonego ma `bg-lime` i `min-[800px]:bg-white`.
  - `kpi-strip.test.tsx`: etykieta ma `font-medium`; kafelek z `bar: 50` zawiera element z `style.width === "50%"`; `bar: 140` → `"100%"`; bez `bar` brak paska.
  - `day-plan` (test istniejący): wiersz ze statusem „W toku” ma klasę z `#1d4ed8`, inne nie.
  - `sport-table`: wiersz zaplanowany ma klasę z `#a7c4ae`, trwający z `#1d4ed8`.
  - Asercje podkreślenia w testach zakładek (jeśli sprawdzają `foreground`) → `brand`.
- [ ] **Step 2:** uruchom testy tych plików — FAIL.
- [ ] **Step 3:** wdroż klasy z Interfaces i listy plików; `th` tylko w tabelach web (w `page-table.tsx` nie zmieniaj gałęzi `renderPhone`).
- [ ] **Step 4:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 5: Commit** `feat(web): zielony akcent kontrolek, nagłówki i paski wierszy tabel`

### Task 3: Teksty bez myślników, ceny planu, podtytuł logowania

**Files:**
- Modify (tylko pliki web i wspólne; bez `m-*` i `mobile/`):
  `src/features/sport/activity-dialog.tsx`, `src/features/sport/gym-log.tsx`, `src/features/sport/exercise-stats.ts`, `src/features/sport/gym-dialogs.tsx`, `src/features/sport/gym-plan-dialog.tsx`, `src/features/sport/template-editor.tsx`, `src/features/sport/use-gym-store.ts`, `src/features/habits/habit-dialog.tsx`, `src/features/habits/habits-archive.tsx`, `src/features/habits/habit-detail.tsx`, `src/features/habits/habits-view.tsx`, `src/features/plan/limit-dialog.tsx`, `src/features/plan/plan-view.tsx`, `src/features/subscriptions/subscription-tiles.tsx`, `src/components/errors/server-error.tsx`, `src/features/settings/goals-card.tsx`, `src/features/settings/password-card.tsx`, `src/features/settings/vault-card.tsx`, `src/features/notifications/notifications-card.tsx`, `src/features/calendar/actions.ts`, `src/features/auth/login-form.tsx`
- Test: testy tych plików, które sprawdzają stare teksty

**Interfaces:** brak.

Teksty docelowe (z makiet, dosłownie):

| Było | Jest | Makieta |
|---|---|---|
| „Nie ma takiego rodzaju — dodaj …” | „Nie ma takiego rodzaju. Dodaj …” | NWActivityDialog |
| „… z ostatniego treningu — kliknij, …” | „… z ostatniego treningu. Kliknij, …” | NWGymLog |
| „Typ serii: X — zmień” / „Przerwa po serii X — zmień” | „Typ serii: X, kliknij, żeby zmienić” / „Przerwa po serii X, kliknij, żeby zmienić” | NWGymLog |
| „Koniec przerwy — …” | „Koniec przerwy, …” | NWGymLog |
| „Pusty trening — dodaj …” | „Pusty trening. Dodaj …” | NWGymLog |
| „… rozpoczniesz w jego dniu — licznik czasu startuje …” | „… rozpoczniesz w jego dniu. Licznik czasu ruszy …” | NWGymPlan |
| „Trening pojawi się w kalendarzu sportu i — jeśli chcesz — …” | „Trening pojawi się w kalendarzu sportu, a jeśli chcesz, także …” | NWGymPlan |
| „Wszystkie dni — to …” | „Wszystkie dni, czyli …” | NWHabitDialog |
| „Historia zostaje — …” | „Historia zostaje, a …” | NWHabitsArchive |
| „Przywrócono „X” — jest znów na liście” | „Przywrócono „X” na listę” | NWHabitsArchive |
| „Sen zapisujesz rano — …” | „Sen zapisujesz rano: …” | NWHabitsEmpty |
| „Możesz też usunąć albo zarchiwizować coś, czego nie używasz — wtedy zwolni się miejsce.” | „Możesz też zwolnić miejsce: usuń albo zarchiwizuj coś, czego nie używasz.” | NWLimitDialog |
| „Przejdź na Pro” (okno limitu) | „Przejdź na Pro · 9,99 zł” | NWLimitDialog |
| „Cena wkrótce” (plan) | „9,99 zł / mies.” (przełącznik roczny, jeśli jest: „99,99 zł / rok”) | NWSettingsPlan |
| „Wstrzymana — …” | „Wstrzymana, …” | NWMain |
| „Spróbuj odświeżyć za chwilę — jeśli błąd wraca, …” | „Odśwież stronę za chwilę. Jeśli błąd wróci, …” | NWServerError |
| „Zapisano — cele zaktualizowane na ekranie Dziś” | „Zapisano. Cele na ekranie Dziś są zaktualizowane.” | NWSettings |
| „Gotowe — wylogujemy …” | „Gotowe. Wylogujemy …” | NWSettingsAccount |
| „Wyłączone — nie dostaniesz żadnych powiadomień na tym urządzeniu” | „Wyłączone. Na tym urządzeniu nie dostaniesz żadnych powiadomień” | NWSettingsNotifications |
| „Wyłączona — powiadomienia …” | „Wyłączona. Powiadomienia …” | NWSettingsNotifications |
| „Sejf blokuje się sam — hasło …” | „Sejf blokuje się sam. Hasło …” | NWSettingsVault |
| „Nie da się go odzyskać — zapisz je …” | „Nie da się go odzyskać. Zapisz go …” | NWSettingsVault |
| „Przerwa w formacie m:ss — od …” | „Przerwa w formacie m:ss. Od …” | NWWorkoutTemplates |
| podtytuł logowania (web) „Kalendarz, sport, nawyki i Twoje strony w jednym miejscu.” | „Wróć do swojego planu tygodnia.” | NWLogin |

Pozostałe „ — ” w tych plikach i w komunikatach z `use-gym-store.ts`, `calendar/actions.ts` zamień według tej samej zasady (kropka i wielka litera, gdy zaczyna się nowe zdanie; przecinek, gdy to wtrącenie). Myślnik jako znak „brak wartości” („—” samodzielnie) zostaje.

- [ ] **Step 1:** popraw asercje testów na nowe teksty (najpierw), uruchom — FAIL.
- [ ] **Step 2:** zmień teksty według tabeli.
- [ ] **Step 3:** `grep -rn " — " <pliki z listy>` — zostają tylko komentarze i „—” jako brak wartości.
- [ ] **Step 4:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 5: Commit** `feat(web): teksty bez myślników i ceny planu Pro`

### Task 4: Dziś

**Files:**
- Modify: `src/features/today/summary-card.tsx` (blok web ~131–175), `src/features/today/today-view.tsx` (kontener strony web), `src/features/today/day-plan.tsx` (link „Kalendarz”, nagłówek karty)
- Test: `src/features/today/today-view.test.tsx`, `summary-card` (istniejące testy)

**Interfaces:** Consumes: pasek „W toku” z zadania 2.

- [ ] **Step 1: Testy** — lewa kolumna wskaźnika (web) ma `bg-brand-soft`, `px-6 py-5 gap-2`; liczba wskaźnika ma `text-brand-foreground`; kontener strony web ma `gap-6` i `px-8 pt-[30px] pb-10`; link „Kalendarz” w karcie planu ma `text-brand-foreground`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** wdroż (tylko klasy w gałęzi web; `m-today.tsx` bez zmian). Kolumna `grid-cols-[304px_minmax(0,1fr)]`.
- [ ] **Step 4:** `pnpm -s test src/features/today` + typecheck + lint — PASS.
- [ ] **Step 5: Commit** `feat(dzis): zielona kolumna wskaźnika i odstępy jak w NWToday`

### Task 5: Kalendarz i niebieski kategorii

**Files:**
- Modify: `src/features/calendar/month-grid.tsx` (dziś ~121, `MAX_WPISOW` ~21/166/246), `src/features/calendar/time-grid.tsx` (~227, ~275), `src/features/calendar/calendar-panel.tsx` (~162), `src/features/calendar/calendar-header.tsx` (padding), `src/features/calendar/calendar-view.tsx` (tło `min-[800px]:bg-white`)
- Modify: `src/features/categories/colors.ts`, `src/features/onboarding/model.ts:67`
- Test: `month-grid`, `time-grid`, `calendar-panel` testy; `src/features/categories/*.test.ts`

**Interfaces:**
- Produces: `CATEGORY_COLORS[0] = { name: "Niebieski", hex: "#1d4ed8" }`; `CATEGORY_COLOR_VALUES` = hexy palety **plus** `"#0070f3"` (zapisane kategorie dalej przechodzą walidację; komentarz po polsku dlaczego).

- [ ] **Step 1: Testy**
  - dziś w siatce miesiąca, nagłówku tygodnia i małym kalendarzu: klasy `bg-brand text-white`, bez `text-[#fde68a]`; w małym kalendarzu wybrany dzień `bg-[#e3ede5] text-brand-foreground`, dziś wybrany: `bg-brand` z `shadow-[0_0_0_2px_#fff,0_0_0_4px_#a7c4ae]`.
  - komórka miesiąca: 4 wpisy → 4 widoczne, brak „+N więcej”; 5 wpisów → 3 widoczne i „+2 więcej”.
  - `CATEGORY_COLOR_VALUES` zawiera `#1d4ed8` i `#0070f3`; schemat kategorii przyjmuje `#0070f3`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** wdroż; reguła komórki: `const ile = wpisy.length > 4 ? 3 : wpisy.length` (odnowienia liczą się jak wpisy, jak dziś). Nagłówek kalendarza web: `px-8 py-3.5`. Klasy telefonu (`mobile/`) bez zmian.
- [ ] **Step 4:** `pnpm -s test src/features/calendar src/features/categories src/features/onboarding` + typecheck + lint — PASS.
- [ ] **Step 5: Commit** `feat(kalendarz): dziś na zielono, do 4 wpisów w komórce, niebieski #1d4ed8`

### Task 6: Sport — jedna karta podsumowania

**Files:**
- Modify: `src/features/sport/sport-web.tsx` (kontener strony, układ kart ~ nad zakładkami, `.srch`), `src/features/sport/sport-cards.tsx` (`GoalCard`, `NextCard`, `RecordsCard`, `SportStatsRow` — warianty web)
- Test: `src/features/sport/sport-web.test.tsx` (lub istniejący test widoku web), `sport-cards.test.tsx`

**Interfaces:**
- Consumes: `onMode(m: "list" | "calendar")` z `SportWeb` (już jest).
- Produces: `SportStatsRow` dostaje wariant kafelków przez prop `tiles?: boolean` (web: `tiles`), bo `m-sport-list.tsx` używa obecnego wyglądu; `GoalCard`, `NextCard`, `RecordsCard` dostają `bare?: boolean` (bez własnej ramki karty, do osadzenia w sekcji). Telefon wywołuje je bez nowych propsów.

- [ ] **Step 1: Testy**
  - widok web ma jedną sekcję `aria-label="Podsumowanie sportu"` z klasami `grid-cols-[304px_minmax(0,1fr)]` i `max-[1100px]:grid-cols-1`; w niej po kolei: „Cel tygodnia”, link „Zobacz plan tygodnia”, lista „Podsumowanie” (5 pozycji), „Następny trening”, „Rekordy”.
  - klik „Zobacz plan tygodnia” wywołuje `onMode("calendar")`.
  - bez następnego treningu i bez rekordów: teksty pustych stanów są (jak dziś), układ się nie sypie.
  - `SportStatsRow` bez `tiles` renderuje dotychczasowe klasy (`flex flex-wrap gap-x-6`).
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** wdroż według makiety `.sh`, `.sh-l`, `.sh-k`, `.sh-2` (wartości w specu, sekcja Sport); tabela w `Card` z `bg-white`; szukajka `bg-white`; strona `px-8 pt-[30px] pb-10 gap-5`.
- [ ] **Step 4:** `pnpm -s test src/features/sport` + typecheck + lint — PASS.
- [ ] **Step 5: Commit** `feat(sport): jedna karta podsumowania jak w NWSport`

### Task 7: Nawyki — karta „Dziś”, tabela, sen, heatmapa, archiwum

**Files:**
- Modify: `src/features/habits/habits-view.tsx` (blok web ~171–270), `src/features/habits/habits-kpis.tsx`, `src/features/habits/habits-table.tsx`, `src/features/habits/sleep-card.tsx` (statystyki, „Ostatnia noc”), `src/features/habits/habit-heatmap.tsx` (zakresy), `src/features/habits/habits-archive.tsx` (kontener web)
- Test: `habits-view.test.tsx`, `habits-table.test.tsx`, `sleep-card.test.tsx`, `habit-heatmap.test.tsx`

**Interfaces:**
- Consumes: `KpiStrip` z zadania 2; z `./model`: `isPlanned`, `canCheck`, `Checks`.
- Produces (w `habits-view.tsx`, lokalnie): dane pierścienia `{ zrobione: number; doZrobienia: number; zostale: string[] }` z nawyków zaplanowanych dziś (`isPlanned(h, today)`), oraz `ostatnie7: { etykieta: string; procent: number; dzis: boolean }[]` — dla każdego z 7 dni (dziś i 6 wstecz): procent odhaczonych wśród nawyków zaplanowanych tego dnia; dzień bez zaplanowanych = 0 %. Etykieta „śr 11” (skrót dnia + numer).

- [ ] **Step 1: Testy**
  - sekcja `aria-label="Podsumowanie"` ma pierścień z `aria-label="2 z 3 nawyków zrobione dziś"` (dla danych 2/3), plakietkę „zostało 1” i tekst „Jeszcze dziś: Czytanie.”; przy 3/3 plakietka „komplet” i „Wszystkie dzisiejsze nawyki odhaczone.”; przy 0 zaplanowanych: „0/0”, `stroke-dasharray="0 100"`, plakietka „komplet”, bez błędu.
  - KPI mają 3 kafelki (bez „Dziś”), dla zakresu tydzień i miesiąc.
  - „Ostatnie 7 dni”: 7 słupków; słupek z 100 % ma tło `#3f7350`, 50 % `#6b9a78`, 0 % `#a7c4ae` i wysokość `4%`; ostatni ma `font-semibold`; `role="img"` z `aria-label` zaczynającym się od „Odsetek zrobionych nawyków w ostatnich 7 dniach: ”.
  - tabela: wiersz nawyku niezaplanowanego dziś ma `bg-[#fafafa]`; seria 7 → plakietka limonkowa, seria 3 → zwykły tekst; skuteczność 50 % → pasek w kolorze ostrzeżenia.
  - heatmapa: przyciski zakresu „3 mies.”, „6 mies.”, „12 mies.”; brak „Miesiąc”.
  - archiwum (web): kontener `max-w-[1400px]`, `pt-[30px] pb-10 gap-5`, bez `mx-auto`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** wdroż: karta `grid-cols-[304px_minmax(0,1fr)] max-[1100px]:grid-cols-1`, lewa `bg-brand-soft`, pierścień SVG 148 px (r 62, obrys 12, `pathLength=100`, `stroke-dasharray="{procent} 100"`, obrót −90°); prawa: `KpiStrip` (tło `#fafafa`, 3 kolumny) i słupki (wysokość 84 px). Usuń z `habit-heatmap.tsx` gałąź miesiąca (stan, siatkę miesiąca, przyciski) i jej testy. Odstęp strony 24 px, padding `px-8 pt-[30px] pb-10`; `th` 42 px, `td` 48 px.
- [ ] **Step 4:** `pnpm -s test src/features/habits` + typecheck + lint — PASS (testy `*-mobile` bez zmian asercji).
- [ ] **Step 5: Commit** `feat(nawyki): karta Dziś z pierścieniem i 7 dniami, heatmapa bez miesiąca`

### Task 8: Szczegóły nawyku — karta skuteczności i klikalny kalendarz

**Files:**
- Modify: `src/features/habits/habit-detail.tsx` (blok web), `src/features/habits/habit-month.tsx` (tylko gałąź web: style stanów, legenda, klik), `src/features/habits/habit-notes.tsx` (bez zmian logiki; tylko jeśli trzeba do układu)
- Test: `habit-detail.test.tsx`, `habit-month.test.tsx`

**Interfaces:**
- Consumes: `useHabitsStore(data)` z `./use-habits-store` → `{ checks: Checks; toggle(habitId: string, date: IsoDate): Promise<void> }`; `canCheck(habit, date, today)` z `./model`.
- Produces: `HabitMonth` dostaje `onToggle?: (date: IsoDate) => void` (tylko web). Komórka web jest `<button>`, gdy `!phone && onToggle && date <= today && (checks.has(date) || canCheck(habit, date, today))`; w przeciwnym razie `<span>` jak dziś. `aria-pressed` = odhaczony.

- [ ] **Step 1: Testy**
  - `habit-month`: klik w dzień zrobiony wywołuje `onToggle("2026-11-16")`; klik w pominięty (zaplanowany, miniony, bez odhaczenia) też; dzień przyszły i dzień spoza planu bez odhaczenia nie są przyciskami; wariant `phone` nie ma przycisków (bez zmian).
  - style web: pominięty `bg-[#fff7ed] text-[#9a3412] border-[#fdba74]`; dzień bez nawyku bez tła i ramki; legenda zawiera „zrobione”, „pominięte”, „przed Tobą”, „sam numer = dzień bez nawyku”; nad siatką tekst „Kliknij zrobiony lub pominięty dzień, żeby go poprawić.”.
  - `habit-detail`: sekcja `aria-label="Podsumowanie nawyku"` z pierścieniem `aria-label="Skuteczność 75%"` (dla danych 3 z 4) i podpisem „30 dni”; po przełączeniu zakresu na „Od początku” podpis zmienia się na datę startu („od 01.10”); 3 kafelki bez „Skuteczność”; 8 słupków z podpisem „N/3” przy celu 3; „Następny raz” w lewej kolumnie; „Historia” zwinięta (`aria-expanded="false"`), po kliknięciu widać poprzednie wersje harmonogramu i tekst „Zmiana harmonogramu nie przelicza przeszłych dni.”.
  - klik dnia w szczegółach wywołuje `setHabitCheck` (mock) z `done` odwrotnym do stanu; przy `{ ok: false }` komórka wraca i jest toast błędu.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** wdroż: `HabitDetail` liczy z `useHabitsStore(data).checks` zamiast stałego `Set` (seria, skuteczność, łącznie, kalendarz); karta `grid-cols-[304px_minmax(0,1fr)] max-[1100px]:grid-cols-1`, pierścień 132 px (r 55, obrys 11); niżej `grid-cols-[minmax(0,1fr)_360px]` (kalendarz | Notatki + Historia). Kolory słupków tygodni: 3 → `#3f7350`, 2 → `#6b9a78`, mniej → `#a7c4ae`; bieżący tydzień pogrubiony (zamiast `#facc15`).
- [ ] **Step 4:** `pnpm -s test src/features/habits` + typecheck + lint — PASS.
- [ ] **Step 5: Commit** `feat(nawyki): szczegóły z kartą skuteczności i klikalnym kalendarzem`

### Task 9: Szybkie dodawanie — stany pusty i nierozpoznany

**Files:**
- Modify: `src/features/today/quick-add-dialog.tsx`
- Test: `src/features/today/quick-add-dialog.test.tsx` (istniejący lub nowy obok)

**Interfaces:** brak nowych.

- [ ] **Step 1: Testy**
  - pusty tekst: brak „Rozpoznane”, jest akapit „Napisz, co chcesz dodać: bieg, trening, blok, sen albo nawyk. Dzień i godzinę rozpoznamy z tekstu.”, przycisk „Zapisz” wyłączony.
  - „bieg 10 km jutro 18:00”: sekcja „Rozpoznane”, przycisk „Zapisz bieg”, brak linii „Nie rozpoznano”.
  - „bieg jutro”: wartość godziny „—” ma klasę `text-[#a1a1aa]`; linia „Nie rozpoznano: godzina, dystans. Dopisz w tekście albo uzupełnij w pełnym formularzu.” (nazwy pól małą literą, z etykiet siatki; nawyk nie zgłasza braku godziny).
  - notka ma `bg-brand-soft text-brand-foreground`; wybrany przykład `bg-brand-soft border-brand-border text-brand-foreground`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** wdroż; siatka `bg-[#fafafa]`, komórki `px-4 py-3.5`, etykieta `text-[13px] font-medium text-[#52525b]`, wartość `text-base leading-[26px]`; kropka braku `size-1.5 rounded-full bg-[#ea580c]`, tekst `text-[#92400e]`.
- [ ] **Step 4:** `pnpm -s test src/features/today` + typecheck + lint — PASS.
- [ ] **Step 5: Commit** `feat(dzis): szybkie dodawanie z pustym stanem i listą braków`

### Task 10: Moduły — Książki, Subskrypcje, Kosz

**Files:**
- Modify: `src/features/pages/module-kpis.ts` (Książki: kafelek celu rocznego), `src/features/pages/table/page-table.tsx` (podpowiedź w stopce, ramka 1 px, `th`), `src/features/pages/table/view-tabs.tsx`, `src/features/pages/table/table-toolbar.tsx` (aktywny przycisk zielony)
- Modify: `src/features/subscriptions/subscription-tiles.tsx` (KPI jako karta, przełącznik w wierszu zakładek, szukajka `bg-white`)
- Modify: `src/app/(app)/ustawienia/kosz/page.tsx` (kontener)
- Test: `module-kpis.test.ts`, `page-table.test.tsx`, `subscription-cards.test.tsx` / testy `subscription-tiles`

**Interfaces:**
- Consumes: `KpiItem.bar` z zadania 2.
- Produces: `ModuleKpi` = `KpiItem` (ten sam kształt, z `bar?`). Książki: pierwszy kafelek `{ label: "Przeczytane w RRRR", value, unit: "/ cel", delta: "cel roczny N%", tone: y >= cel ? "up" : "eq", bar: Math.round(y / cel * 100) }`.

- [ ] **Step 1: Testy**
  - `module-kpis`: 6 z 12 → `tone: "eq"`, `bar: 50`; 12 z 12 → `tone: "up"`, `bar: 100`.
  - `page-table` (web): w stopce obok „Nowy wiersz” tekst „Kliknij komórkę, żeby ją zmienić. Enter zapisuje, Esc anuluje.”; brak tego tekstu nad tabelą.
  - Subskrypcje: sekcja KPI z 4 kafelkami (etykieta + wartość, bez plakietek); przełącznik „Odnowienia w kalendarzu” jest w tym samym kontenerze co `tablist`.
  - Kosz (web): kontener `max-w-[1400px]`, bez `mx-auto`, `gap-5`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** wdroż (gałąź `renderPhone` i `m-*` bez zmian).
- [ ] **Step 4:** `pnpm -s test src/features/pages src/features/subscriptions` + typecheck + lint — PASS.
- [ ] **Step 5: Commit** `feat(moduly): cel roczny z paskiem, KPI Subskrypcji jako karta, szerszy kosz`

### Task 11: ⌘K, onboarding i Ustawienia — kolory

**Files:**
- Modify: `src/features/search/command-menu.tsx` (~257–262), `src/features/onboarding/steps/step-uses.tsx`, `src/features/onboarding/steps/step-reminders.tsx`, `src/features/onboarding/live-preview.tsx` (avatar), `src/features/settings/calendar-card.tsx` (padding)
- Test: `command-menu.test.tsx`, testy kroków onboardingu

**Interfaces:** brak.

- [ ] **Step 1: Testy**
  - ⌘K: wybrana opcja (`aria-selected="true"`) ma `bg-[#e9f1eb]` i `shadow-[inset_2px_0_0_#3f7350]`; dopasowanie w tytule (`<b>`/`<mark>`, jak dziś) ma `bg-[#e3ede5] text-brand-foreground`.
  - onboarding: zaznaczona pigułka (`aria-pressed="true"`) ma `min-[800px]:border-brand` i `min-[800px]:shadow-[inset_0_0_0_1px_#3f7350]`; avatar podglądu `bg-[#e3ede5] text-brand-foreground`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** wdroż. Onboarding jest wspólny z telefonem: tylko `min-[800px]:`.
- [ ] **Step 4:** `pnpm -s test src/features/search src/features/onboarding src/features/settings` + typecheck + lint — PASS.
- [ ] **Step 5: Commit** `feat(web): zielone zaznaczenia w ⌘K i onboardingu`

### Task 12: e2e, zrzuty, dokumentacja

**Files:**
- Modify: `e2e/visual.spec.ts`, `e2e/habits.spec.ts`, `e2e/today.spec.ts`, `e2e/sport.spec.ts`, `e2e/pages.spec.ts` (selektory po zmienionych tekstach i strukturach: brak „Miesiąc” w heatmapie, „Rozpoznane”, KPI Subskrypcji, kafelek „Dziś” w Nawykach)
- Modify: `docs/superpowers/dziennik/2026-12-04.md` (utwórz), `docs/superpowers/stan-projektu.md`, `docs/superpowers/odlozone.md` (drobne uwagi przeglądów)

**Interfaces:** brak.

- [ ] **Step 1:** `grep -rn "Rozumiem to tak\|\"Miesiąc\"\|\"Rok\"\|Cena wkrótce\|Kalendarz, sport, nawyki" e2e src --include=*.ts --include=*.tsx` — popraw każde trafienie w e2e i testach.
- [ ] **Step 2:** nowy test e2e (web) w `e2e/habits.spec.ts`: w szczegółach nawyku klik w wczorajszy zrobiony dzień → komórka `aria-pressed="false"`; po odświeżeniu nadal niezrobiony; drugi klik → zrobiony.
- [ ] **Step 3:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS; potwierdź, że żaden test `*-mobile*` ani `m-*` nie zmienił asercji (`git diff --stat main -- '*mobile*' '*/m-*'` pokazuje tylko nic albo testy logo).
- [ ] **Step 4:** zrzuty makiet do ręcznego porównania: `PW_CHANNEL=chrome pnpm -s mockups:shots NWToday NWSport NWHabits NWHabitDetail NWSidebar NWQuickAdd NWTable NWMain NWCalendar` (wynik w `test-results/mockups/`).
- [ ] **Step 5:** dziennik (Co zrobione / Decyzje / Otwarte wątki / Błędy), stan projektu (pakiet „Redesign webu”, gałąź, PR), „Do decyzji” ze specu.
- [ ] **Step 6: Commit** `test(e2e): redesign webu — selektory, kalendarz nawyku; docs: dziennik i stan`
