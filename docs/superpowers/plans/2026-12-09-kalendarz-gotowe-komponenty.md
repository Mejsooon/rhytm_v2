# Kalendarz na gotowych komponentach — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** webowy Kalendarz wygląda jak makiety CMCalendar* i używa komponentów shadcn wokół naszej siatki; nowy widok Agenda; usuwanie bloku jednorazowego z „Cofnij”.

**Architecture:** silnik siatki (`time-grid.tsx`, `month-grid.tsx`, przeciąganie, serie, wyjątki) bez zmian logiki; nagłówek, popupy, okna i warstwy przepisane na `src/components/ui/*`; Agenda jako nowy komponent na tych samych danych co tydzień.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, shadcn (radix-ui), sonner, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-kalendarz-gotowe-komponenty.md`

## Global Constraints

- Makiety `docs/design/mockups/CMCalendar.dc.html` (z trybami `view` i `open`) wiążące; czytaj CSS i skrypt makiety. Teksty kopiuj dokładnie.
- Telefon (< 800 px, widoki i nagłówek telefonu kalendarza, `TabBar`) bez zmian.
- Komponenty bibliotek przez CLI shadcn do `src/components/ui/`, bez nadpisywania istniejących plików (`button`, `dialog`, `input`, `popover`, `sonner`, `checkbox`, `badge`, `radio-group`, `toggle-group`, `select`, `progress`, `card`, `tooltip`, `sidebar` itd.); nowe: `tabs`, `switch`, `calendar`, `textarea`, `label` w razie potrzeby. Zmiany w kodzie dostawcy z komentarzem `// rhytm: …`.
- Logika danych i akcji bez zmian, chyba że zadanie mówi inaczej. Istniejące testy zachowania mają przechodzić; asercje klas i ról przepisujemy.
- Kod płaski, komentarze i teksty UI po polsku, pliki CRLF zostają CRLF.
- Lokalnie po każdym zadaniu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`; e2e tylko w CI — po zmianie DOM `grep` w `e2e/` i poprawa selektorów w tym samym zadaniu.
- Sprawdzenie wyglądu: tymczasowa strona `src/app/dev/…` z danymi przykładowymi (bez logowania), zrzut Playwright (kanał Chrome) 1440 px i porównanie z makietą; strona usunięta przed commitem; `next.config.ts` i `tsconfig.json` nie trafiają do commita.
- Commit po każdym zadaniu na `feat/kalendarz-shadcn`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Przeciąganie bloków (także cyklicznych z oknem zakresu) działa jak przed zmianą — nowe popupy i warstwy nie łapią zdarzeń wskaźnika siatki.
2. Telefon: żaden wspólny komponent kalendarza nie zmienia wyglądu ani zachowania poniżej 800 px.
3. Cofanie: usunięcie bloku jednorazowego i ukrycie odnowień da się cofnąć toastem; cofnięcie przywraca blok z zadaniami.
4. Dostępność: Tabs jako nawigacja linkami (aktualny widok oznaczony), Switch z nazwami, popupy z fokusem i Esc, okna z tytułami.
5. Strefa czasu i granice: widok miesiąca 6 × 7 przy różnym `week_start`, Agenda na przełomie miesiąca, linia „teraz” w strefie profilu.

---

### Task 1: Komponenty i makiety

**Files:** `src/components/ui/{tabs,switch,calendar,textarea}.tsx` (+ zależności CLI, np. `react-day-picker`), `src/components/ui/library-smoke.test.tsx`, `docs/design/mockups/CM{Calendar,CalendarDay,CalendarMonth,CalendarRenewal,BlockDialog,CategoryDialog,ScopeDialog,DeleteBlockDialog}.dc.html`

- [ ] CLI shadcn: `tabs switch calendar textarea` (bez nadpisywania). `Calendar` po polsku (`date-fns/locale/pl`), początek tygodnia z parametru.
- [ ] Test dymny nowych komponentów; kolory z tokenów (zielony `Switch` jak w makiecie `#3f7350`).
- [ ] Commit `feat(ui): tabs, switch, calendar i textarea; makiety Kalendarza`.

### Task 2: Pasek i wiersz narzędzi

**Files:** `src/features/calendar/calendar-header.tsx`, `calendar-view.tsx`, `calendar-panel.tsx`, `category-filters.tsx`, `day-side.tsx` + testy; `e2e/calendar.spec.ts`, `e2e/search.spec.ts`, `e2e/visual.spec.ts`

- [ ] Pasek górny web: okruszki, „Szukaj w kalendarzu” + Ctrl K (otwiera panel ⌘K z zakresem bloków — użyj istniejącego API zakresów w `src/features/search`), „Nowy blok”.
- [ ] Wiersz: tytuł miesiąca + `Badge` „tydz. N”, grupa ‹ Dziś ›, chipy warstw „Treningi” / „Odnowienia” ze `Switch` (stan jak dotychczasowe warstwy), `Tabs` Dzień / Tydzień / Miesiąc / Agenda jako linki `?widok=dzien|tydzien|miesiac|agenda` z `aria-current="page"`.
- [ ] Usuń z webu filtry kategorii i panel boczny dnia (mini kalendarz, „Plan dnia”) — tylko web; telefon bez zmian. Podpowiedź pod siatką z makiety.
- [ ] Commit `feat(kalendarz): pasek i narzędzia na shadcn Tabs i Switch`.

### Task 3: Tydzień i dzień

**Files:** `time-grid.tsx`, `calendar-view.tsx` + testy

- [ ] Karta siatki, nagłówki dni (dziś w czarnym kółku), wiersz „cały dzień” z odnowieniami, wygląd bloków wg makiety (kolor kategorii, trening z przerywaną ramką i ikoną, zrobione z ✓, trwający z ramką), linia „teraz” z godziną, zakreskowana przeszłość. Dzień: jedna szeroka kolumna.
- [ ] Logika układu, przeciągania i okna zakresu bez zmian (testy przeciągania przechodzą).
- [ ] Commit `feat(kalendarz): tydzień i dzień wg makiety`.

### Task 4: Miesiąc i Agenda

**Files:** `month-grid.tsx` + test; nowy `agenda-view.tsx` + test; `calendar-view.tsx`, `calendar-header.tsx` (tytuł dla agendy)

- [ ] Miesiąc 6 × 7: do 3 wpisów z godziną, „+N więcej” → widok dnia, odnowienia na górze dnia, dni spoza miesiąca wyszarzone, początek tygodnia z profilu.
- [ ] Agenda: od wybranej daty 14 dni, dni z wpisami jako sekcje (nagłówek „wt. 17 lis”, dziś wyróżnione), wiersze: godzina, kropka kategorii, tytuł, zadania „1/3”; odnowienia jako wiersze „cały dzień”; klik otwiera ten sam popup co w tygodniu; pusty stan; ‹ › przesuwa o 14 dni.
- [ ] Commit `feat(kalendarz): miesiąc wg makiety i widok Agenda`.

### Task 5: Popupy i usuwanie z cofnięciem

**Files:** `block-popover.tsx`, `renewal-popover.tsx`, `delete-block-dialog.tsx`, `new-entry-popover.tsx` + testy; akcje kalendarza tylko jeśli cofnięcie tego wymaga

- [ ] Popup bloku na `ui/popover`: zadania z `Checkbox`, `Badge` „co tydzień” / „jednorazowy”, Edytuj, czerwone Usuń (ghost).
- [ ] Usunięcie bloku jednorazowego od razu + toast „Cofnij” przywracający blok z zadaniami (sprawdź, jak dziś działa usuwanie: jeśli blok trafia do Kosza, cofnięcie = przywrócenie z kosza; inaczej dodaj minimalną akcję przywrócenia z testem). Blok cykliczny dalej przez okno zakresu.
- [ ] Popup odnowienia wg makiety: `Badge`, kwota, cykl, następne odnowienie, kategoria, „Otwórz w Subskrypcjach”, „Ukryj odnowienia” (warstwa off + toast „Cofnij”).
- [ ] Commit `feat(kalendarz): popupy na shadcn, usuwanie z cofnięciem`.

### Task 6: Okna bloku, kategorii i zakresu

**Files:** `block-dialog.tsx`, `category-sheet.tsx` (albo nowe okno kategorii), `scope-dialog.tsx` + testy

- [ ] Nowy blok / edycja wg makiety: `Dialog`, `Input` z błędem, kategorie `ToggleGroup` z kropką + „+ Nowa”, Dzień `Popover` + `Calendar` z Dziś / Jutro, Od / Do `TimePicker` (co 15 min) z długością, Powtarzanie `ToggleGroup` + dni `ToggleGroup type="multiple"`, `Textarea`, `Switch` przypomnienia w karcie, toast z „Cofnij”.
- [ ] Nowa kategoria: zagnieżdżony `Dialog`, kolor `RadioGroup` kółek (zajęte wyblakłe), podgląd, po dodaniu zaznaczona w oknie bloku.
- [ ] Zakres: `RadioGroup` w kartach, opis zmiany, wariant `destructive` przy usuwaniu.
- [ ] Commit `feat(kalendarz): okna bloku, kategorii i zakresu na shadcn`.

### Task 7: e2e i dokumenty

- [ ] Wypchnięcie, CI do zielonego (e2e desktop i mobile).
- [ ] Dokumenty (kontroler): dziennik, `stan-projektu.md`, `odlozone.md`.
