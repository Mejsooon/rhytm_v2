# Dziś na gotowych komponentach (shadcn / ReUI / Kibo / Magic UI)

Data: 2026-12-08. Gałąź: `feat/dzis-shadcn` od `main` (`b65029e`, po Dziś v3).

## Cel

Ekran Dziś (web), jego okna i pasek boczny całego webu przechodzą z ręcznie pisanych kart na gotowe komponenty z bibliotek wskazanych w notatce pod makietą „Dziś — z gotowych komponentów (shadcn / ReUI / Kibo)” na kanwie „Rhytm Design”. Kod ma być jednolity i wzorowany na sprawdzonych wzorcach; zachowanie i teksty z Dziś v3 zostają bez zmian.

## Decyzje Mejsona (8.12)

- Zakres: treść Dziś, okna „Zostaw albo przenieś” i „Podsumuj dzień”, górny pasek Dziś **oraz pasek boczny** (shadcn Sidebar w całym webie).
- shadcn jest bazą, stopniowo: komponenty bibliotek w `src/components/ui/` w kolorach z naszych tokenów; Dziś i pasek boczny używają ich bezpośrednio; inne ekrany przechodzą przy swoich pakietach. `@/components/controls` zostaje dla reszty aplikacji. Zasada w `CLAUDE.md` zmieniona.
- Animacje z notatki: Motion (wejście kart) i Magic UI Number Ticker (liczby), wyłączone przy „ograniczonym ruchu”.
- Makieta wygrywa z domyślnym wyglądem biblioteki: używamy gotowego komponentu i dopasowujemy jego klasy do makiety.

## Mapa: element → komponent (notatka pod makietą CMToday)

| Element Dziś | Komponent |
|---|---|
| Pasek boczny | shadcn `Sidebar` (wzór sidebar-07, `collapsible="icon"`) |
| Karta hero | shadcn `Card` + `Progress` (segmenty bloków dnia) + shadcn Charts `Bar Chart` (stacked, tooltip; przyszłe dni kreskowane jako plan) |
| 4 kafelki KPI | shadcn dashboard-01 „section cards” (`Card`, `CardHeader`, `CardAction`, `Badge`) + Magic UI `NumberTicker` |
| Donut bloków tygodnia | shadcn Charts `Pie` (donut z tekstem w środku) |
| Nawyki na dziś | shadcn Data Table (`Table` + `@tanstack/react-table`) + `Badge` + `Progress` + `Checkbox` |
| Rok nawyków | Kibo UI `Contribution Graph` |
| Prawa kolumna („Teraz”, „Dalej dziś”, „Do potwierdzenia”, odnowienie, wniosek, wskazówka) | `Card` + `Badge` + ReUI `Button` |
| Okna | shadcn `Dialog` + `RadioGroup` + `ToggleGroup` + `Select` (+ nasz `TimePicker`, którego biblioteki nie mają) |
| Stany puste, nowe konto | shadcn `Empty`, `Alert`, `Skeleton`, `Card` + `Progress` + `Checkbox` |
| Toast z „Cofnij” | `sonner` (już jest) |
| Wejście kart | `motion` |

## Zasady

- Komponenty instalujemy CLI shadcn (`pnpm dlx shadcn@latest add …`) z rejestrów: shadcn (`new-york`), Kibo (`https://www.kibo-ui.com/r/contribution-graph.json`), Magic UI (`https://magicui.design/r/number-ticker.json`), ReUI (`https://reui.io/r/button.json`). Kod ląduje w repo (`src/components/ui/`), nowe zależności npm: `recharts`, `@tanstack/react-table`, `date-fns`, `motion` (i to, co dociągnie CLI).
- Istniejące `ui/dialog.tsx`, `ui/input.tsx`, `ui/popover.tsx`, `ui/sonner.tsx` nie są nadpisywane bez przeglądu różnic (mają poprawki dostępności i wyglądu).
- Kolory przez tokeny: `--chart-1…5`, `--sidebar-*` i pozostałe zmienne shadcn mapujemy w `globals.css` na paletę Northwind; kolory kategorii (pastele z `today-stats.ts`) zostają.
- Telefon (< 800 px, `mobile/`, `m-*.tsx`, `TabBar`) bez zmian. shadcn Sidebar na telefonie się nie renderuje (bez arkusza `Sheet` z jego trybu mobilnego).
- Zachowanie, teksty, role i nazwy dostępne z Dziś v3 zostają; testy zachowania przechodzą, testy sprawdzające klasy przepisujemy na nowe komponenty.
- Zwijanie paska: dotychczasowy stan (`useSidebarState`, zapamiętany, skrót `Ctrl+\`) steruje `SidebarProvider` (`open` / `onOpenChange`); przycisk w górnym pasku to `SidebarTrigger` z tymi samymi nazwami („Schowaj / Pokaż pasek boczny”).
- Ograniczony ruch: Motion i NumberTicker respektują `prefers-reduced-motion` (bez animacji, od razu wartość końcowa).

## Poza zakresem

Inne ekrany webu (poza paskiem bocznym), telefon, sekcja „Strony” w pasku, zmiany danych i akcji.

## Ryzyka

- recharts w SSR (Next 16, cacheComponents): wykresy jako komponenty klienckie; test renderu w jsdom wymaga `ResponsiveContainer` z wymiarami — w testach mock szerokości.
- shadcn Sidebar zmienia DOM całej powłoki → e2e `shell.spec.ts`, `search.spec.ts` i zrzuty `visual.spec.ts` do przejrzenia.
- Rozmiar paczki: recharts + motion zwiększają JS strony Dziś; akceptowane decyzją Mejsona.
