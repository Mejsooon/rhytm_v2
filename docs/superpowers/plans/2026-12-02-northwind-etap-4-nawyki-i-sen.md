# Northwind, etap 4 (Nawyki i sen) — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nawyki i sen (web i telefon) wyglądają i działają jak `NWHabits`, `NWHabitDetail`, `NWHabitDialog`, `NWHabitsArchive`, `NWHabitsEmpty`, `NWSleepDialog`, `MNHabits`, `MNHabitDetail`, `MNHabitNew`, `MNHabitsArchive`, `MNHabitsEmpty`, `MNSleep`.

**Architecture:** Dane, akcje serwera i store (`use-habits-store.ts`, `actions.ts`, `load-habits.ts`) zostają. Zmienia się warstwa widoku: jedna tabela nawyków zamiast siatki tygodnia, kafelki podsumowania, karta Sen z trybem „Pory snu”, heatmapa jako osobna karta, przebudowane okna i szczegóły. Nowe są tylko czyste funkcje liczące (kafelki, ostatnie 7 dni, skuteczność tygodniowa, słupki pór snu) w `model.ts` i `sleep.ts`.

**Tech Stack:** Next.js 16, React 19, Tailwind 4 (tokeny etapu 0), `@/components/controls`, Vitest, Playwright (CI).

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 4). Makiety czytać razem ze skryptem (`renderVals`): `NWHabits` to ekran główny, `NWHabitDialog` i `NWSleepDialog` rysują okno nad nim.

## Global Constraints

- Gałąź `feat/northwind-nawyki` od `main`. Komentarze i teksty UI po polsku; kod płaski. **Bez migracji** i bez nowych zależności (spec: etap 4 bez migracji).
- Tekstów, które makieta ma w innej wersji niż dziś, trzymać się makiety (np. „Dodaj nawyk”, „Wpis snu”, „Zapisz sen”, „Usuń na zawsze”).
- Nazwy dostępne dla e2e i testów: przyciski „Wpis snu” (`aria-label` „+ Wpis snu” zostaje), „Dodaj nawyk”, „Archiwum”, menu „Akcje nawyku <nazwa>”.
- Tydzień od niedzieli (`weekStart`), format zegara 12/24 (`clock`), cel snu (`sleepGoalMin`) i pora snu (`sleepBedtime`) zostają zgodne z ustawieniami.
- Limit 5 nawyków na Dziś (`showLimit`, „Pokazuj na ekranie Dziś”) zostaje bez zmian.
- Przed commitem testy dotkniętych plików zielone; na końcu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`. Trailer commita z system-reminder (Claude Sonnet 5.5) oraz `Claude-Session`.

## Decyzje Claude'a (do „Do decyzji”)

| Decyzja | Koszt pomyłki |
|---|---|
| **Kolor nawyku** (makiety: paleta 6 kolorów w oknie i na ikonie) liczony z nazwy (stały skrót → 1 z 6 par kolorów), bez pola w bazie i bez wyboru koloru w oknie. | Jeśli kolor ma być wybierany: jedna migracja `habits.color` + wybór w oknie (web i telefon). |
| **„Zrobiłem dziś dodatkowo”** (szczegóły nawyku) pomijam: dziś nie ma zapisu odhaczenia poza harmonogramem. | Mały; to osobna funkcja z regułami serii. |
| **Telefon, wpis snu**: `MNSleep` ma „Jakość 1–4” i „Pobudki w nocy”, których baza nie ma. Zostają istniejące pola (samopoczucie 1–5, tagi, notatka) w wyglądzie makiety. | Jeśli jakość i pobudki mają być zapisywane: migracja `sleep_logs` + zmiana okna i statystyk. |
| **Telefon, Nawyki i sen**: jeden przewijany ekran (kafelki, „Dziś”, Sen, heatmapa) zamiast zakładek „Nawyki/Sen”; `?tab=sen` przewija do karty Sen. | Mały. |
| **Archiwum** z przyciskiem „Usuń na zawsze” (tylko web, jak makieta); telefon ma samo „Przywróć”. | Mały. |
| **Zakresy**: kafelki Tydzień/Miesiąc; heatmapa Miesiąc / 3 mies. / 6 mies. / Rok (dziś: miesiąc, 13, 26, 52 tygodnie — te same dane). | Mały. |

## Review Focus

1. Nawyk „X razy w tygodniu” i „Wybrane dni”: dzień poza harmonogramem ma wygląd „dzień bez nawyku” i zablokowany przycisk, a seria się nie psuje; dla „X razy” skuteczność tygodniowa liczy odhaczenia z tygodnia, nie dni. (Zadania 1, 2, 6)
2. Nowe konto i konto bez snu / bez nawyków / bez archiwum: żadne „NaN”, „0/0”, puste słupki ani dzielenie przez zero w kafelkach, średniej snu i regularności. (Zadania 1, 3, 6)
3. Noc przez północ i wpis ze zmianą daty: „Pory snu” rysuje słupek od zaśnięcia (np. 23:40) do pobudki bez zawijania poza oś 21:00–09:00; noce bez wpisu to luki. (Zadania 1, 3)
4. Przełączanie zakresu snu (14/30), widoku (czas/pory) i heatmapy w trakcie najechania: dymek znika, nic nie wychodzi poza kartę. (Zadania 3, 4)
5. Archiwizacja i usunięcie z „Cofnij”: nawyk znika z tabeli i kafelków od razu, wraca po „Cofnij”; archiwum liczy serię i odhaczenia ze starej historii. (Zadania 2, 6)

---

### Task 1: Czyste funkcje liczące

**Files:** Modify `src/features/habits/model.ts`, `sleep.ts`, `text.ts`; Test: `model.test.ts`, `sleep.test.ts`, `text.test.ts`.

**Interfaces — Produces:**
```ts
// model.ts
export const HABIT_COLORS: { bg: string; fg: string; dot: string }[]; // 6 par z NWHabitDialog (PAL)
export function habitColor(name: string): (typeof HABIT_COLORS)[number]; // stały skrót nazwy → indeks
export function habitInitials(name: string): string; // „Czytanie 20 min” → „CZ”, „Woda 2 l” → „WO”, '' → „?”
export type WeekDayState = "done" | "missed" | "off" | "future"; // off = poza harmonogramem
export function lastSevenDays(habit: Habit, checks: Checks, today: IsoDate): WeekDayState[]; // 7 dni kończących się dziś
export function weeklyRates(habit: Habit, checks: Checks, today: IsoDate, weekStart: "mon" | "sun", weeks: number): { from: IsoDate; done: number; target: number }[]; // najstarszy pierwszy, ostatni = bieżący (w toku)
export type HabitsKpi = { label: string; value: string; unit: string; delta: string; tone: "up" | "dn" | "eq" };
export function habitsKpis(args: { habits: Habit[]; checks: Checks; today: IsoDate; weekStart: "mon" | "sun"; range: "week" | "month"; avgSleepMin: number | null; prevAvgSleepMin: number | null; goalMin: number }): HabitsKpi[]; // 4 kafelki: Dziś, Najdłuższa seria, Ten tydzień|miesiąc % dni z celem (delta w pkt vs poprzedni okres), Śr. sen
// sleep.ts
export function sleepTimeBars(logs: SleepLog[], today: IsoDate, days: 14 | 30): { date: IsoDate; startMin: number | null; minutes: number | null }[]; // startMin = bedtimeOffset(sleptAt), oś 21:00–09:00
export function sleepSummary(logs: SleepLog[], today: IsoDate, days: 14 | 30, goalMin: number, bedtime: string): { avg: number | null; metGoal: number; nights: number; regularity: number | null; avgSleptAt: number | null; avgWokeAt: number | null }; // minuty od północy, null bez wpisów
```

- [ ] **Step 1: Testy** (z konkretnymi liczbami): `habitColor` — ta sama nazwa daje ten sam kolor, wynik zawsze w 6 parach, wielkość liter bez znaczenia; `habitInitials` — „Czytanie 20 min” → „CZ”, „Bez telefonu po 23:00” → „BT”, jedno słowo „Woda” → „WO”, pusty → „?”; `lastSevenDays` — nawyk „pn · śr · pt” z odhaczeniami: dni poza harmonogramem to `off`, przeszły dzień z planem bez odhaczenia `missed`, dziś bez odhaczenia `missed` nie jest (zostaje `future`/„w toku”: dla dziś `done` albo `future`), nawyk założony w środku okna ma wcześniejsze dni `off`; `weeklyRates` — „3× w tygodniu” z 2 odhaczeniami w tygodniu → `{done: 2, target: 3}`, tygodnie przed założeniem nawyku mają `target: 0`; `habitsKpis` — brak nawyków daje „0/0” zastąpione „—” i delta „brak danych” (bez NaN), `range: "month"` zmienia etykietę trzeciego kafelka na nazwę miesiąca w mianowniku („Listopad”); `sleepTimeBars` — noc 23:40→07:20 ma `startMin` = 160 i `minutes` = 460, noc po północy (00:30→08:00) leży po 23:00 na osi, brak wpisu = `null`; `sleepSummary` — bez wpisów same `null`, `nights` = liczba nocy z wpisem.
- [ ] **Step 2:** testy → FAIL.
- [ ] **Step 3:** Implementacja: `habitColor` — suma kodów znaków modulo 6; `lastSevenDays`/`weeklyRates` na istniejących `scheduleOn`, `isPlanned`, `weekProgress`; `habitsKpis` na `dayStats`, `longestStreak`, `last30Comparison` (próg „pkt” liczony jak w `today/model.ts` `rangeSummary`); `sleepTimeBars`/`sleepSummary` na `bedtimeOffset`, `sleepMinutes`, `sleepStats`, `sleepRegularity`.
- [ ] **Step 4:** testy → PASS. Commit `feat(northwind): funkcje liczące dla nawyków i snu`.

### Task 2: Ekran główny (web): nagłówek, kafelki, tabela nawyków

**Files:** Create `src/features/habits/habits-table.tsx` (+ test), `habits-kpis.tsx`; Modify `habits-view.tsx`; Delete `habit-week-grid.tsx` (+ test) po przeniesieniu logiki ilości (`HabitQtyPopover` zostaje); Test: `habits-view.test.tsx`.

**Interfaces — Consumes:** Task 1. **Produces:** `HabitsTable({ habits, checks, progress, today, weekStart, onToggle, onEdit, onArchive, onDelete, onPin })`, `HabitsKpis({ items: HabitsKpi[] })`.

- [ ] **Step 1: Testy**: nagłówek (`ModuleHeader` webOnly): „Archiwum <N>” (liczba plakietką, bez N gdy 0), „Wpis snu”, „Dodaj nawyk”; pod nim h1 „Nawyki i sen”, podtytuł „Wtorek, 17 listopada · 3 z 6 nawyków zrobione · sen 7:40 dziś w nocy” (bez części snu, gdy brak wpisu) i `Segment` „Tydzień/Miesiąc” przełączający trzeci i czwarty kafelek; tabela: kolumny `Dziś` (przycisk 24 px, `aria-pressed`, `aria-label` „Odhacz dziś: <nazwa>” / „Cofnij odhaczenie: <nazwa>”, `disabled` i „<nazwa> — dziś nie w planie” poza harmonogramem), Nawyk (ikona z inicjałami w kolorze nawyku, link do `/nawyki/<id>`), Harmonogram (plakietka: „Codziennie” szara, inne fioletowa), Ostatnie 7 dni (7 kwadratów 12 px, `role="img"` z „Ostatnie 7 dni: 5 z 6 zrobione”), Seria („12 dni”, dla „X razy” w tygodniach), Skuteczność 30 dni (pasek i %), Przypomnienie („push 20:00” albo „—”), menu „Akcje nawyku <nazwa>” (Szczegóły i historia, Edytuj, Przypnij/Odepnij w pasku bocznym, Archiwizuj, Usuń nawyk; `Escape` zamyka); nad tabelą „Nawyki <N>” i podpis „Odhaczasz też na ekranie Dziś · 3 z 6 dziś”; nawyk ilościowy: klik w przycisk otwiera `HabitQtyPopover` jak dziś; stan pusty (nowe konto) → osobny ekran z Zadania 6.
- [ ] **Step 2:** FAIL → **Step 3:** przebranie w klasy Northwind (`nw-card`, `nwt` tabela jak w `NWHabits`: wiersz 52 px, nagłówek 12 px), `Segment` i plakietki z kontrolek (jak `SummaryCard` w Dziś). → **Step 4:** PASS. Commit `feat(northwind): tabela nawyków i kafelki podsumowania`.

### Task 3: Karta Sen (web)

**Files:** Modify `sleep-card.tsx` (+ test); Test: `sleep-card.test.tsx`.

**Interfaces — Consumes:** `sleepTimeBars`, `sleepSummary` z Zadania 1.

- [ ] **Step 1: Testy**: karta „Sen”: `Segment` „14 nocy / 30 nocy”, drugi `Segment` „Czas snu / Pory snu”; trzy statystyki (czas: „Średnio” z „cel 8:00 ✓” albo „N min do celu”, „Cel osiągnięty” „7 / 14” z „50% nocy”, „Regularność” „±N min”; pory: „Średnio zasypiasz” z „plan 23:00”, „Średnio wstajesz”, „Regularność”); wykres `role="img"` z opisem „Sen z ostatnich 14 nocy, średnio 7:58; 7 nocy z osiągniętym celem 8 godzin.”, linia celu z plakietką „cel 8 h” (czas) albo linia „Plan: zasypianie o 23:00” z osią godzin 21:00–09:00 (pory); linia statusu pod wykresem: domyślnie „Najedź na słupek, żeby zobaczyć noc.”, po najechaniu „Noc na 16.11: 23:40 → 07:20 · 7:40 · 20 min do celu” (albo „cel osiągnięty”); pasek „Ostatnia noc · 16/17.11” z godzinami, czasem, „jakość dobra” (z samopoczucia) i „Edytuj” (otwiera wpis); bez wpisów: puste słupki i „Brak wpisów snu” bez NaN; zmiana zakresu i widoku czyści najechanie.
- [ ] **Step 2:** FAIL → **Step 3:** słupki czasu snu `#6b9a78` (cel osiągnięty) / `#a7c4ae`, w „Pory” słupek pływający od `startMin`; dymek `ChartTooltip` zostaje na focus klawiatury. → **Step 4:** PASS. Commit `feat(northwind): karta Sen z porami snu`.

### Task 4: Heatmapa (web)

**Files:** Modify `habit-heatmap.tsx`, `habit-month.tsx` (+ testy); Test: `habit-heatmap.test.tsx`, `habit-month.test.tsx`.

- [ ] **Step 1: Testy**: karta „Heatmapa nawyków” z podpisem „% nawyków zrobionych danego dnia” i `Segment` „Miesiąc / 3 mies. / 6 mies. / Rok”; domyślnie „3 mies.”; widok „Miesiąc”: nazwa „listopad 2026”, strzałki „Poprzedni miesiąc” / „Następny miesiąc” (następny wyłączony w bieżącym, poprzedni wyłączony po 12 miesiącach), siatka `role="grid"` z numerami dni, dzisiejszy dzień z obrysem, przyszłość ramką; widok tygodni: siatka 7 wierszy od `weekStart` z podpisami „pn / śr / pt / nd”; po najechaniu linia statusu „12.11: 83% nawyków · 5 z 6” (dzień bez planu: „brak zaplanowanych”, przyszłość: „jeszcze przed Tobą”); stopka z zakresem („Ostatnie 13 tygodni · śr. 61%” / „listopad · śr. 58%”) i legendą „mniej … więcej” (4 poziomy: `bg-active`, `#e3ede5`, `#a7c4ae`, `#3f7350`).
- [ ] **Step 2:** FAIL → **Step 3:** logika z `heatmapMonth`/`heatmapWeeks` bez zmian; zmieniają się tryby (`"miesiac" | "13" | "26" | "52"` zostają) i wygląd. → **Step 4:** PASS. Commit `feat(northwind): heatmapa nawyków jako karta`.

### Task 5: Okna „Dodaj nawyk” i „Wpis snu” (web)

**Files:** Modify `habit-dialog.tsx`, `sleep-dialog.tsx`, `delete-habit-dialog.tsx` (+ testy).

- [ ] **Step 1: Testy**: `HabitDialog`: tytuł „Nowy nawyk” / „Edytuj nawyk”, opis „Pojawi się w tabeli nawyków i na ekranie Dziś.”, ikona z inicjałami w kolorze liczonym z nazwy (bez wyboru koloru); „Cel na dzień” (`Segment` „Zrobione / nie” / „Ilość” + ilość i jednostka, podpowiedź „Odhaczysz częściowo, np. 1 z 2 l…”), „Harmonogram” (Codziennie / Wybrane dni / X razy w tygodniu, przyciski dni 36 px, krok „razy w tygodniu”, zdanie podsumowania), „Przypomnienie” (przełącznik „Przypomnienie push”, godzina, podpowiedź „tylko w dni z harmonogramu”), „Pokazuj na ekranie Dziś” z podpowiedzią „Najwyżej 5 nawyków · teraz N z 5”, a przy 5 z 5 pomarańczowe „Na Dziś jest już 5 z 5 nawyków. Wyłącz któryś w Nawykach i sen, żeby dodać ten.” i przełącznik nie włącza się; „Podgląd w tabeli nawyków” (wiersz z przyciskiem, ikoną, plakietką harmonogramu, 7 kwadratami i godziną); stopka „Seria zaczyna się od pierwszego odhaczenia” (tylko nowy) + „Anuluj” i „Dodaj nawyk” / „Zapisz”; pusta nazwa → „Wpisz nazwę nawyku.” (`aria-invalid`). `SleepDialog`: tytuł „Wpis snu”, opis „Noc z poniedziałku na wtorek”, trzy pola „Data pobudki” (DatePicker), „Zaśnięcie”, „Pobudka” (GG:MM, błąd „Wpisz godziny w formacie GG:MM, np. 23:30.”), łuk czasu snu z „cel 8:00” i plakietką („72% celu · brakuje 80 min” / „cel osiągnięty · +N min”), 7 ostatnich nocy z bieżącą na żółto (`#facc15`), „Samopoczucie po pobudce” (5 przycisków 1–5 z podpisami Źle…Super), „Co mogło wpłynąć” (5 tagów z `SLEEP_TAGS`), „Notatka”, stopka „Zapis trafi do wykresu snu”, „Zapisz sen” wyłączone przy złych godzinach. `DeleteHabitDialog`: tekst „Zniknie też historia: N odhaczeń i M notatek. Jeśli chcesz tylko przestać go śledzić, wybierz Archiwizuj.”, przyciski „Anuluj”, „Archiwizuj”, „Usuń na zawsze”.
- [ ] **Step 2:** FAIL → **Step 3:** zmiana układu i tekstów; walidacja i akcje (`createHabit`, `updateHabit`, `saveSleepLog`) bez zmian. → **Step 4:** PASS. Commit `feat(northwind): okna nawyku i wpisu snu`.

### Task 6: Szczegóły nawyku, archiwum i stan pusty (web)

**Files:** Modify `habit-detail.tsx`, `habits-archive.tsx`, `habit-notes.tsx`, `habits-view.tsx` (`HabitsEmpty`) (+ testy); Test: `habit-detail.test.tsx`, `habits-archive.test.tsx` (nowy lub istniejący), `habits-view.test.tsx`.

**Interfaces — Consumes:** `weeklyRates`, `habitColor`, `habitInitials` z Zadania 1.

- [ ] **Step 1: Testy**: szczegóły: okruszki „rhytm / Nawyki i sen / <nazwa>”, akcje „Edytuj” i menu „Więcej akcji” (Przypnij/Odepnij, Archiwizuj, „Usuń nawyk…” otwiera `alertdialog` z Zadania 5), nagłówek z ikoną 44 px, plakietkami (harmonogram, „push 07:25”, „od 01.10.2026”, „w pasku bocznym”) i `Segment` „30 dni / Od początku”; kafelki (Obecna seria, Najdłuższa seria, Skuteczność, W tym miesiącu / Łącznie); karta miesiąca (strzałki, dni jako przyciski: zrobione zielone, pominięte czerwone, dzień bez nawyku szary, przyszłość przerywana; klik w zrobiony lub pominięty dzień przełącza; legenda i podpowiedź); „Skuteczność tygodniowa” (8 tygodni, słupki, bieżący `#facc15`, `role="img"` z opisem); kolumna po prawej: „Następny raz” (data następnego dnia z harmonogramu, „Dziś nie ma go w planie — seria się nie psuje.”, bez przycisku „Zrobiłem dziś dodatkowo”), „Notatki” (pole „Dodaj notatkę i naciśnij Enter”, błędy „Notatka jest pusta.” / „Notatka może mieć maksymalnie 500 znaków.”), „Historia harmonogramu” (wersje z datami, „aktualny” / „poprzedni”, „Zmiana harmonogramu nie przelicza przeszłych dni.”). Archiwum: okruszki, tytuł „Zarchiwizowane nawyki”, opis, wiersze „<nazwa> · zarchiwizowany 02.11 · najdłuższa seria 19 dni · 78 odhaczeń” z „Przywróć” i „Usuń na zawsze” (potwierdzenie z Zadania 5), pusty stan „Archiwum jest puste.”, „← Wróć do nawyków”. Stan pusty: ekran z lewym wyrównaniem „Dodaj pierwszy nawyk albo wpis snu”, „Dodaj nawyk” i „Zapisz sen” oraz karta „Co tu zobaczysz” z trzema wierszami (Heatmapa nawyków, Sen, Przypomnienia).
- [ ] **Step 2:** FAIL → **Step 3:** przebranie; logika serii i historii z `model.ts` bez zmian. → **Step 4:** PASS. Commit `feat(northwind): szczegóły nawyku, archiwum i stan pusty`.

### Task 7: Telefon

**Files:** Modify `mobile/m-habits.tsx`, `mobile/m-habit-detail.tsx`, `mobile/m-habit-sheet.tsx`, `mobile/m-sleep-sheet.tsx`, `habits-view.tsx` (wariant telefonu), `habits-archive.tsx` (wariant telefonu) (+ testy w `mobile/` oraz `habits-view-mobile.test.tsx`, `habit-detail-mobile.test.tsx`, `habits-archive-mobile.test.tsx`, `habits-qty-mobile.test.tsx`).

- [ ] **Step 1: Testy** (zmiany): `MHabits` — jeden przewijany ekran: nagłówek „Nawyki i sen” z podtytułem „3 z 5 zrobione dziś · sen 7:40”, ikony „Archiwum nawyków” i „Dodaj nawyk”; 4 kafelki (Dziś „x / N”, W tym tygodniu „% dni”, Najdłuższa seria, Sen średnio); lista „Dziś” (wiersz: ikona, nazwa, harmonogram, 7 kwadratów, płomień z serią, przycisk odhaczenia 44 px; nawyk poza planem: „jutro”); karta „Sen” z `Segment` „14 nocy / 30” i „Czas snu / Pory snu”, statystykami i wykresem, przyciskiem „Dodaj wpis snu”; heatmapa; `?tab=sen` przewija do karty Sen (zamiast zakładek; stare testy zakładek przepisać); `MHabitDetail` — kafelki (Seria, Najdłuższa, Skuteczność, Łącznie), siatka miesiąca, „Historia” (wiersze „wt 17.11 · Zrobione”, „Pominięte”), menu „Menu nawyku” (Edytuj, Odepnij z Dziś, Archiwizuj, Usuń); `MHabitSheet` („Nowy nawyk”: nazwa z ikoną, „Podpowiedzi” jako chipy, „Jak często” z dniami, wiersze Przypomnienie / „Przypnij do Dziś” / Cel, „Dodaj nawyk” na dole); `MSleepSheet` („Wpis snu”: wybór nocy, godziny, „Czas snu” z plakietką, samopoczucie 1–5 i tagi w wyglądzie makiety, notatka, „Zapisz noc”); archiwum telefonu („Archiwum nawyków”, wiersze z „Przywróć”, toast „Przywrócono „…””); stan pusty telefonu („Zacznij od jednego nawyku”, „Popularne na start” z „+ Dodaj”, „Wpisz ostatnią noc”).
- [ ] **Step 2:** FAIL → **Step 3:** przebranie w klasy `mn-*` z makiet (kontrolki dotykowe ≥ 44 px, `max-[799px]:[&_button]:min-h-11` zostaje). → **Step 4:** PASS. Commit `feat(northwind): nawyki i sen na telefonie`.

### Task 8: e2e, dokumentacja i przegląd

**Files:** Modify `e2e/habits.spec.ts`, `e2e/today.spec.ts` (jeśli dotyka nawyków), `e2e/visual.spec.ts`; Create `docs/superpowers/dziennik/2026-12-02.md` (wpis), update `stan-projektu.md`, `odlozone.md`.

- [ ] **Step 1:** Dostosować selektory e2e do nowych tekstów („Dodaj nawyk”, tabela zamiast siatki, jeden ekran telefonu bez zakładek) i dodać jeden test „pory snu”: wpis 23:30 → 07:00, przełączenie „Pory snu”, widoczna statystyka „Średnio zasypiasz”. Testów e2e lokalnie nie ma (Docker); kontrola w CI.
- [ ] **Step 2:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone; zrzuty makiet (`PW_CHANNEL=chrome pnpm -s mockups:shots NWHabits` itd.) porównane z aplikacją na koncie testowym (web 1440 px, telefon 390 px).
- [ ] **Step 3:** Przegląd całej gałęzi przez subagenta (model opus), poprawki, wpis do dziennika i „Do decyzji”, `stan-projektu.md`. Push gałęzi, PR, CI; scalenie dopiero po „scal do main”.
