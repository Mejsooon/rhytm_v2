# Telefon, część 1: Sport — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (albo subagent-driven-development). Kroki mają checkboxy.

**Goal:** Sport na telefonie robi to co web, w układzie makiet `CM*`.

**Architecture:** Osobny ekran telefonu (`mobile/`) na danych i obliczeniach webu. Wspólne liczenie wyjęte z komponentów webu do `overview-model.ts`; okna webu dostają układ telefonu klasami `max-[799px]:`.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, `@/components/controls`, lucide-react, Vitest, Playwright (tylko CI).

**Spec:** `docs/superpowers/specs/2026-11-28-telefon-sport-design.md`

## Global Constraints
- Makiety `docs/design/mockups/CM*` wygrywają w wyglądzie i zachowaniu; czytaj też ich `<script>`. Zrzut: `PW_CHANNEL=chrome pnpm -s mockups:shots <Nazwa>`.
- Próg 800 px, pola dotyku ≥ 44 px, teksty i komentarze po polsku, kod płaski.
- Bez migracji, bez zmian wyglądu webu (testy webu przechodzą bez zmiany asercji).
- Usuwanie przez `DeleteSessionDialog`, nie „Cofnij”.
- Po każdym zadaniu: `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone, potem commit z trailerem z `CLAUDE.md`.

## Review Focus
- Zaplanowane wystąpienie szablonu bez sesji (`sessionId === null`): w liście ma „Rozpocznij trening” i „Pomiń”, nie wywala się na braku serii (zadanie 2).
- Aktywność bez dystansu, czasu i trudności: „—”, nie `NaN` (zadanie 1).
- `?wybrany=` z kalendarza głównego, także dla innej aktywności: otwiera się właściwe okno, adres czyszczony raz (zadanie 4).
- Początek tygodnia „niedziela”: kalendarz i „Ten tydzień” zaczynają się od niedzieli (zadanie 3).
- Ćwiczenie bez żadnej historii oraz na czas/dystans: ekran bez pustego wykresu z `-Infinity` (zadanie 6).

---

### Task 1: Wspólne liczenie przeglądu

**Files:** Modify `src/features/sport/overview-model.ts`, `overview.tsx`, `overview-chart.tsx`; Test `overview-model.test.ts`

**Interfaces (Produces):**
```ts
export type Dane = { exercises: ExerciseRow[]; setsHistory: SessionSets[]; templates: TemplateWithItems[]; profile: SportProfile };
// pola, ćwiczenia i napis przycisku rozwiniętego wiersza (dziś szczegoly() w overview.tsx)
export function activityDetails(item: SportItem, dane: Dane): { pola: [string, string][]; cwiczenia: { n: string; v: string }[]; akcja: string };
// biegi, trasy i dwa najwyższe 1RM
export function sportRecords(items: SportItem[], dane: Dane): Rekord[];
// liczba okresu, plakietka porównania, cztery kafle i słupki (dziś w overview-chart.tsx)
export function periodSummary(items: SportItem[], filtr: Filtr, okres: Okres, kotwica: IsoDate, today: IsoDate, dane: Dane): {
  title: string; razem: number; plan: number; jednostka: string; zmiana: { tekst: string; tone: BadgeTone };
  kafle: string[][]; slupki: { label: string; done: number; plan: number; trwa: boolean; opis: string }[];
};
```

- [ ] **Testy** (dane z `sport-test-data.ts`):
  - `activityDetails` biegu bez dystansu i czasu: pole „Dystans” = „—”, „Tempo” = „—”, `akcja` = „Edytuj bieg”;
  - zaplanowana siłownia z szablonu bez sesji: `cwiczenia` z szablonu z `v` = „jak ostatnio”, `akcja` = „Rozpocznij trening”;
  - `sportRecords`: seria `W` i `D` nie daje 1RM; najwyżej 2 rekordy siłowe;
  - `periodSummary` z pustym poprzednim okresem: `zmiana.tekst` = „brak porównania”.
- [ ] Uruchom: `pnpm -s test overview-model` → FAIL (brak eksportów).
- [ ] Przenieś logikę bez zmian zachowania; web woła nowe funkcje.
- [ ] `pnpm -s test sport` → PASS, istniejące testy webu bez zmian.
- [ ] Commit `refactor(sport): wspólne liczenie przeglądu`.

### Task 2: Ekran „Sport” — Przegląd i pusty stan

**Files:** Rewrite `src/features/sport/mobile/m-sport.tsx` i `m-sport.test.tsx`; Create `mobile/m-sport-overview.tsx`; Modify `sport-view.tsx` (blok `data-testid="m-sport"`). Makiety `CMSport`, `CMSportEmpty`.

**Interfaces:**
```ts
MSport(props: {
  data: SportMonthData; items: SportItem[]; // `wszystkie` ze sport-view
  selectedKey: string | null;
  onAdd: (date: IsoDate | null) => void;     // otwiera arkusz dodawania (zadanie 4)
  onOpen: (item: SportItem) => void;         // `otworzZPrzegladu`
  onDelete: (item: SportItem) => void;
  onReschedule: (item: SportItem) => void;
  onSelected: (item: SportItem) => void;
  onStartEmpty: () => void; onNewRun: () => void; onNewActivity: () => void; // pusty stan
})
```
`MSport` trzyma zakładkę i filtr (`Filtr`); nagłówek: podtytuł „{Miesiąc} · {km} km biegu”, link „Szablony treningów” (`/sport/szablony`), przycisk „Dodaj aktywność”.

- [ ] **Testy:**
  - zakładki „Przegląd” (domyślna) i „Kalendarz”; filtry „Wszystko”, „Bieg”, „Siłownia”, „Inne”;
  - filtr „Inne” pokazuje inną aktywność, ukrywa biegi;
  - wiersz listy ma `aria-expanded`; po stuknięciu widać pola i akcję; zaplanowany bez sesji ma „Pomiń”;
  - „Zmień termin” tylko dla zaplanowanej siłowni;
  - pusto (zero aktywności i szablonów): „Zacznij od pierwszego treningu” i trzy przyciski;
  - nie ma regionów „Bieganie”, „Kilometry”, „Ostatnie”.
- [ ] `pnpm -s test m-sport` → FAIL.
- [ ] Zbuduj ekran według makiety na `periodSummary`, `activityDetails`, `sportRecords`. „Ten tydzień”: kółka dni, najbliższy plan z „Uzupełnij” / „Rozpocznij”.
- [ ] Testy, typecheck, lint → PASS. Commit `feat(telefon): przegląd Sportu`.

### Task 3: Zakładka „Kalendarz”

**Files:** Create `mobile/m-sport-calendar.tsx`; Modify `m-sport.tsx`; Test `m-sport.test.tsx`. Makieta `CMSportCalendar`.

**Interfaces:** `MSportCalendar({ month, today, weekStart, items, onOpen, onAdd })`; siatka z `monthGrid(month, weekStart)`, kolory `BIEG`, `SILA` z `month-calendar.tsx`, inne `item.color`.

- [ ] **Testy:** domyślnie wybrany dziś; stuknięcie dnia pokazuje jego aktywności; dzień pusty: „Dzień odpoczynku.”; „+ dodaj” woła `onAdd(dzień)`; `weekStart: "sun"` → pierwsza kolumna „nd”; kropka planu pusta, wykonanej pełna (`data-plan`); legenda z nazwami z miesiąca.
- [ ] FAIL → implementacja → PASS. Bez strzałek miesiąca. Commit `feat(telefon): kalendarz Sportu`.

### Task 4: Arkusz „Dodaj aktywność” i podpięcie

**Files:** Create `mobile/m-sport-add.tsx` + `m-sport-add.test.tsx`; Modify `sport-view.tsx`; Test `sport-view-mobile.test.tsx`. Makieta `CMSportAdd`.

**Interfaces:** `MSportAdd({ templates, onRun, onGym: (templateId: string | null) => void, onActivity, onClose })` — arkusz przez `FormDialog`.

W `sport-view`: `onRun` → `otworzBieg({date, start})`; `onGym` → `planuj(date, templateId)`; `onActivity` → `setDzienAktywnosci(date); setAktywnosc(null)`; `date` = dzień z kalendarza albo `today`. `otworzWybranyNaTelefonie` dla `kind === "other"` otwiera `ActivityDialog`. Pusty stan: „Rozpocznij trening siłowy” → `rozpocznijSilownie`.

- [ ] **Testy:** trzy pozycje i czipy szablonów; czip „Push” otwiera „Zaplanuj trening siłowy” z wybranym „Push” i nie woła `createGymSession`; „Inna aktywność” otwiera okno aktywności; `?wybrany=` innej aktywności otwiera jej okno raz.
- [ ] FAIL → implementacja → PASS. Usuń nieużywane propsy i importy. Commit `feat(telefon): dodawanie aktywności i planowanie siłowni`.

### Task 5: Układ telefonu w oknach planowania i aktywności

**Files:** Modify `gym-plan-dialog.tsx`, `activity-dialog.tsx`; ich testy / `activity-dialog.test.tsx` (Create, jeśli brak). Makiety `CMGymPlan`, `CMGymPlanEdit`, `CMActivityNew`, `CMActivityForm`.

- [ ] Porównaj zrzuty makiet z komponentami i wypisz różnice w opisie commita.
- [ ] **Testy** dla różnic w zachowaniu: nowa aktywność zaczyna od wyboru rodzaju z „Ostatnio” i wyszukiwarką; „Nie ma takiego rodzaju.” po nietrafionej frazie; „Dodaj własny rodzaj” nieaktywne przy pustej nazwie.
- [ ] Dopasuj układ poniżej 800 px (nagłówek „Anuluj” / tytuł / „Zaplanuj”, czipy 44 px, pola w jednej karcie). Web bez zmian.
- [ ] PASS. Commit `feat(telefon): arkusze planowania i innej aktywności`.

### Task 6: Szczegóły ćwiczenia

**Files:** Rewrite `mobile/m-exercise-detail.tsx` i test; Modify `exercise-detail.tsx` (propsy; usunąć liczenie 8 tygodni używane tylko przez telefon). Makieta `CMExerciseDetail`.

**Interfaces:** telefon dostaje to, co web już liczy: `ExerciseSession[]`, `metrics(kind)`, `exerciseRecords(...)`, `nextGoal(...)` z `exercise-stats.ts` oraz te same akcje (zmiana nazwy, usuwanie, rozpoczęcie treningu).

- [ ] **Testy:** cztery kafle; przełącznik miar zmienia dużą liczbę; karta „Następny trening” z celem i „Rozpocznij trening”; „Historia” rozwija serie; ćwiczenie `dur` pokazuje „Najdłuższa seria” z czasem, nie „—”; brak historii: komunikat zamiast wykresu.
- [ ] FAIL → implementacja → PASS. Commit `feat(telefon): szczegóły ćwiczenia`.

### Task 7: Szablony, e2e, przegląd, PR

**Files:** Modify `templates-list.tsx` (tylko różnice względem `CMWorkoutTemplates`), `e2e/sport.spec.ts` (blok mobilny od l. 285), `docs/superpowers/odlozone.md`, `stan-projektu.md`, dziennik.

- [ ] Porównaj szablony z makietą; popraw różnice albo zapisz, że ich nie ma.
- [ ] e2e mobilne: bieg przez „Dodaj aktywność” → widoczny w „Aktywności”; „Push” → „Zaplanuj trening siłowy” → „Dziś” → „Rozpocznij teraz” → dziennik. Poprawić inne e2e mobilne łapiące stare regiony (`grep -rn "m-sport" e2e`).
- [ ] Przegląd całej gałęzi, poprawki, testy.
- [ ] Zamknąć wpisy w `odlozone.md` o Sporcie na telefonie, zaktualizować stan i dziennik z listą „Do decyzji”.
- [ ] `git push -u origin feat/telefon-sport`, `gh pr create`; CI zielone. Scalenie dopiero po „scal do main”.
