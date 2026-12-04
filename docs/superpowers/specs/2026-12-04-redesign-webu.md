# Redesign webu (makiety NW z 2026-12-04) — projekt

## Cel

Web (≥ 800 px) ma wyglądać i działać jak nowe makiety `docs/design/mockups/NW*.dc.html` z commitu `497c6cd`
(kanwa „Rhytm Design”, wersja 1796387941). Źródłem prawdy jest różnica `git diff 497c6cd~1 497c6cd -- docs/design/mockups`:
39 makiet web zmienionych, arkusze `docs/design/mockups/coss/*.css` bez zmian. Makiety wygrywają z tym opisem;
czytamy też skrypty makiet, nie tylko znaczniki.

**Poza zakresem:** układ telefonu (`max-[799px]:`, komponenty `m-*`, `mobile/`) — bez zmian; moduły, których
jeszcze nie ma w aplikacji (Filmy, Przepisy, Kursy, Podróże, Budżet — etapy 8–12 projektu Northwind); ekrany etapu 7
w nowym układzie (panel z hasłem na logowaniu, onboarding w 5 krokach, nowy ⌘K) — tu tylko to, co da się nałożyć na
istniejący kod (logo, kolory, teksty).

## Decyzje Mejsona (2026-12-04)

1. Jeden pakiet: jedna gałąź (`feat/redesign-webu`), jeden PR, jedno sprawdzenie na końcu. Wykonanie przez
   subagentów (wykonawca i recenzent na zadanie, na końcu przegląd całej gałęzi).
2. Kalendarz w szczegółach nawyku: klik w miniony dzień przełącza go zrobiony → pominięty → bez wpisu, przez
   istniejący zapis odhaczenia (`setHabitCheck`), bez migracji. Dni przyszłe nie są klikalne.
3. Z Nawyków znika widok miesiąca w heatmapie; dane snu zostają.
4. Filmy: pola Sezon i Odcinek w szablonie Filmów, żeby działały „+1 odcinek” i „Koniec sezonu”.

## Stan kodu a makiety (ustalenia)

- **Filmów nie ma w aplikacji.** `TEMPLATE_KEYS` to `books`, `projects`, `websites`, `subscriptions`; katalog nie
  oferuje Filmów, a migracja `20261211100000_katalog_modulow.sql` usunęła strony bez szablonu. Nie istnieje żadna
  tabela Filmów, więc decyzji 4 nie ma do czego przyłożyć w tym pakiecie. **Migracja nie jest potrzebna.** Gdy etap 8
  zbuduje Filmy, Sezon i Odcinek wejdą do definicji modułu od początku (przy szablonie: przez `buildTemplateBlocks`,
  bez migracji). Zmiany makiet NWFilms, NWRecipes, NWCourses, NWTravel i NWBudget zostają zapisane jako wejście
  do etapów 8–12 (sekcja „Dla etapów 8–12”).
- **„Pominięty” nie jest zapisywany.** `habit_checks` trzyma tylko odhaczenia; pominięty = zaplanowany miniony dzień
  bez odhaczenia (`habit-month.tsx`, `stanDnia`). Cykl z decyzji 2 sprowadza się więc do przełączania odhaczenia:
  zrobiony → (odznaczenie) pominięty, gdy dzień był w planie, albo „sam numer”, gdy nie był; pominięty → zrobiony.
  Osobny stan „bez wpisu” dla dnia z planu wymagałby migracji (patrz „Do decyzji”).
- **Widok miesiąca** w Nawykach to opcja „Miesiąc” heatmapy (`habit-heatmap.tsx`); karta Sen nie ma widoku
  miesiąca. Decyzję 3 czytamy jako usunięcie tej opcji (makieta: zakresy „3 mies.”, „6 mies.”, „12 mies.”).
- **Web używa Tailwinda, nie klas `nw-*`.** Każdą regułę z makiety przenosimy na klasy w komponencie.
  Wspólne komponenty (web i telefon) zmieniamy tylko wariantem `min-[800px]:` albo wewnątrz bloków web.
- `e2e/visual.spec.ts` tylko robi zrzuty (pada, gdy nie ma nagłówka); po zmianie tekstów i struktur trzeba
  poprawić selektory, a zrzuty porównać ręcznie z `pnpm mockups:shots`.

## Zmiany wspólne

| Element | Było | Jest (makieta) | Gdzie w kodzie |
|---|---|---|---|
| Logo | ciemne kwadraty z kryciem + zielony akcent `#15803d`, napis tekstem | znak 26 px bez kafelka: kolory kwadratów wierszami `#18181b #3f7350 #c9dccd / #3f7350 #c9dccd #fde68a / #c9dccd #18181b #3f7350`; napis „rhytm” jako wektor 44,7×12,7 (`viewBox="0 36 494 140"`, `fill #18181b`, ścieżki z `NWSidebar.dc.html`) | `src/components/brand/rhytm-logo.tsx` (pasek, ekrany konta, onboarding, strona startowa) |
| Pasek boczny | tło `#fafafa`, nagłówek 40 px, aktywna pozycja biała z cieniem | tło `#fff`, padding 12px 8px, odstęp 3 px; nagłówek 48 px (`padding 0 4px 0 8px`); „Szukaj” na `#f4f4f5`, `rounded-lg`, margines dolny 6 px; aktywna pozycja `#f1f6f2`, bez cienia, etykieta `#2f5239` (Kosz bez zielonej etykiety); przyklejony (`sticky`, 100vh) | `src/components/shell/app-sidebar.tsx` (pełny pasek i szyna 56 px) |
| Tło treści | białe | `<main>` na webie `#fafafa`; Kalendarz `#fff` | `src/components/shell/app-shell.tsx`, `src/features/calendar/calendar-view.tsx` |
| Nagłówek modułu (`.nw-top`) | 52 px, `px-6`, bez tła | min. 56 px, `padding 8px 32px`, tło `#fff` | `src/components/shell/module-header.tsx` |
| Strona (`.nw-page`) | `p-6`, odstęp 16 px | `padding 30px 32px 40px`, odstęp 20 px (Dziś, Nawyki: 24 px) | kontener każdego ekranu web |
| Nagłówek strony (`.nw-head p`) | `muted-foreground` | margines 4 px, `#52525b` | ekrany z podtytułem |
| Kafelki KPI (`.nw-kpi-l`) | 13 px, `muted-foreground` | 13 px, 500, `#52525b` | `src/components/controls/kpi-strip.tsx` |
| Nagłówek tabeli (`.nwt th`) | jak było | wysokość 42 px, tło `#f4f4f5` | `habits-table.tsx`, `sport-table.tsx`, `day-plan.tsx`, `page-table.tsx` |
| Wiersz „W toku” | bez paska | pasek 3 px `#1d4ed8` na pierwszej komórce (`inset 3px 0 0`) | `day-plan.tsx`, `sport-table.tsx` |
| Wiersz zaplanowany (Sport) | bez paska | pasek 3 px `#a7c4ae` | `sport-table.tsx` |
| Podkreślenie aktywnej zakładki | `#18181b` | `#3f7350` | `sport-web.tsx`, `subscription-tiles.tsx`, `templates-list.tsx`, `view-tabs.tsx`, `settings-tabs.tsx` |
| Przełącznik włączony | tło `primary`, gałka limonkowa | tło `#3f7350`, gałka biała (tylko web) | `src/components/controls/switch.tsx` |
| Pole szukania w module (`.srch`) | tło przezroczyste | tło `#fff` | `subscription-tiles.tsx`, `sport-web.tsx` |
| Niebieski kategorii | `#0070f3` | `#1d4ed8` | `src/features/categories/colors.ts`, `src/features/onboarding/model.ts` |
| Myślniki w tekstach | „X — y” | kropka albo przecinek (lista w planie, zadanie 3) | teksty UI i komunikaty |

## Zmiany ekranów

- **Dziś (`NWToday`):** lewa kolumna wskaźnika tygodnia na `#f1f6f2`, padding 20px 24px, odstęp 8 px; liczby
  wskaźnika `#2f5239`; link „Kalendarz” w karcie `#2f5239`; wiersz planu „W toku” z niebieskim paskiem; odstęp
  strony 24 px.
- **Kalendarz (`NWCalendar`):** dziś zielony (`#3f7350`, biały tekst, hover `#2f5239`) w siatce miesiąca, nagłówkach
  tygodnia/dnia i małym kalendarzu panelu; w małym kalendarzu wybrany dzień `#e3ede5`/`#2f5239`, a dziś
  i wybrany naraz: zielony z obwódką `#a7c4ae`; nagłówek `padding 14px 32px`; tło `#fff`. Komórka miesiąca:
  gdy wpisów (z odnowieniami) jest najwyżej 4, wszystkie; gdy więcej, 3 i „+N więcej” (makieta: `cap`).
- **Sport (`NWSport`):** trzy karty i pasek liczb łączą się w jedną kartę: lewa kolumna 304 px na `#f1f6f2`
  (Cel tygodnia, paski na białym, link „Zobacz plan tygodnia” przełączający widok na Kalendarz), prawa: pasek 5 liczb
  (`#fafafa`, etykieta 13/500 `#52525b`, wartość 24 px) i pod nim dwie sekcje „Następny trening” i „Rekordy”.
  Poniżej 1100 px kolumny jedna pod drugą. Tabela na białej karcie; wiersze zaplanowane i trwające z paskiem.
- **Nawyki (`NWHabits`):** karta „hh”: lewa kolumna 304 px na `#f1f6f2` z pierścieniem „zrobione dziś” (148 px,
  obrys 12, `#3f7350` na białym), plakietka „zostało N” / „komplet” i zdanie „Jeszcze dziś: …”; prawa: 3 kafelki KPI
  (bez kafelka „Dziś”) i słupki „Ostatnie 7 dni” (% nawyków zrobionych danego dnia; kolory: ≥ 80 `#3f7350`,
  ≥ 50 `#6b9a78`, reszta `#a7c4ae`; minimalna wysokość 4 %; dziś pogrubiony). Tabela: wiersze nawyków spoza
  dzisiejszego planu na `#fafafa` z nazwą `#52525b`; seria ≥ 7 jako plakietka limonkowa; pasek skuteczności
  < 60 % w kolorze ostrzeżenia; kropki 7 dni 14 px. Sen: statystyki w pasku `#fafafa` z ramkami, wartości 24 px;
  ramka „Ostatnia noc” biała z obramowaniem. Heatmapa: zakresy „3 mies.”, „6 mies.”, „12 mies.” (bez „Miesiąc”).
- **Szczegóły nawyku (`NWHabitDetail`):** karta „hh”: lewa kolumna z pierścieniem „Skuteczność” (132 px; 30 dni
  albo od początku zgodnie z przełącznikiem zakresu) i „Następny raz” pod nim; prawa: 3 kafelki (bez „Skuteczność”)
  i 8 słupków tygodni z podpisem „N/cel”. Pod spodem kalendarz miesiąca (lewa) i Notatki + zwijana „Historia”
  harmonogramu (prawa, 360 px). Pominięte dni pomarańczowe (`#fff7ed`, obrys `#fdba74`, tekst `#9a3412`), dzień
  bez nawyku bez tła i ramki; legenda: zrobione, pominięte, przed Tobą, „sam numer = dzień bez nawyku”; podpowiedź
  „Kliknij zrobiony lub pominięty dzień, żeby go poprawić.” nad siatką. Klik zgodnie z decyzją 2.
- **Szybkie dodawanie (`NWQuickAdd`):** sekcja „Rozpoznane” (było „Rozumiem to tak”) tylko przy niepustym tekście;
  pusty tekst: akapit „Napisz, co chcesz dodać: bieg, trening, blok, sen albo nawyk. Dzień i godzinę rozpoznamy
  z tekstu.” i nieaktywne „Zapisz”; nierozpoznane wartości „—” wyszarzone, pod siatką linia „Nie rozpoznano: …”
  z pomarańczową kropką; notka zielona (`#f1f6f2`/`#2f5239`); wybrany przykład zielony.
- **Książki (`NWTable`):** kafelek „Przeczytane w RRRR” z paskiem postępu celu rocznego (6 px, `#6b9a78`
  na `#f4f4f5`) i plakietką szarą zamiast limonkowej; podpowiedź „Kliknij komórkę, żeby ją zmienić. Enter zapisuje,
  Esc anuluje.” w stopce obok „Nowy wiersz”; ramka tabeli 1 px; aktywny widok i przycisk paska zielone.
- **Subskrypcje (`NWMain`):** liczby nad listą jako karta KPI (4 kafelki: etykieta i wartość, bez plakietek);
  przełącznik „Odnowienia w kalendarzu” w jednym wierszu z zakładkami, po prawej; odstęp 20 px.
- **Archiwum nawyków i Kosz:** treść do 1400 px, bez centrowania, `padding 30px 24px 40px`, odstęp 20 px.
- **⌘K (`NWCommandK`):** wybrana pozycja `#e9f1eb` z paskiem 2 px `#3f7350`; podświetlenie dopasowania
  `#e3ede5`/`#2f5239`.
- **Onboarding (`NWOnboardingFlow`):** zaznaczone moduły i karty z obrysem `#3f7350`, przełączniki zielone, avatar
  podglądu `#e3ede5`/`#2f5239`; logo bez kafelka.
- **Konto i Ustawienia:** nowe logo na ekranach konta; teksty bez myślników; ceny planu 9,99 zł / mies.
  i 99,99 zł / rok; podtytuł logowania na webie „Wróć do swojego planu tygodnia.”; karta kalendarza w Ustawieniach
  z paddingiem 4 px góra/dół.

## Dla etapów 8–12 (bez wdrożenia teraz)

- **Filmy:** sekcja „Oglądam teraz” (karta, 2 kolumny, plakat 60×80, przycisk „+1 odcinek” / „Koniec sezonu” /
  „Obejrzałem”), grupy „Do obejrzenia” i „Obejrzane” z licznikami, siatka 6 kolumn (4 poniżej 1200 px), plakat 4:3,
  KPI jako karta, średnia z ocenionych, gwiazdki `#d97706`; Sezon i Odcinek w modelu od początku (decyzja 4).
- **Przepisy:** licznik przepisów z odmianą, legenda makro (białko `#3f7350`, tłuszcz `#d6a25e`, węgle `#a7c4ae`),
  metadane na zdjęciu.
- **Kursy, Podróże, Budżet:** wspólny wygląd strony; Kursy: procent przy postępie; Podróże: oś planu z kropkami,
  „Nowy wyjazd” w nagłówku; Budżet: „Dodaj transakcję” w nagłówku, ostrzeżenie limitu `#d97706`.

## Ograniczenia

- Bez migracji i bez nowych zależności; kod działa na obecnej bazie.
- Telefon bez zmian (poza logo, patrz „Do decyzji”).
- Testy jednostkowe lokalnie (`pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`); e2e tylko w CI.

## Do decyzji

| Rozstrzygnięcie | Koszt pomyłki |
|---|---|
| Decyzja 4 (Sezon i Odcinek w Filmach) przechodzi do etapu 8, bo modułu Filmy nie ma; bez migracji. | Mały: nic nie jest zbudowane, wymaganie jest zapisane dla etapu 8. |
| Cykl „zrobiony → pominięty → bez wpisu” działa jako przełącznik odhaczenia: dla dnia z planu „pominięty” i „bez wpisu” to ten sam stan. | Gdy Mejson chce jawnego „pominięty” różnego od „bez wpisu”: migracja (kolumna lub tabela pominięć) i przeliczenie serii. |
| Klikalne są dni ≤ dziś, które da się odhaczyć (`canCheck`) albo są odhaczone; dzień spoza planu bez odhaczenia nie jest klikalny. | Mały: zmiana warunku w jednym miejscu. |
| „Widok miesiąca” z decyzji 3 = opcja „Miesiąc” heatmapy nawyków; „Rok” to teraz „12 mies.”. | Mały: przywrócenie opcji. |
| Nowe logo także na telefonie (ten sam komponent marki), mimo że układ telefonu się nie zmienia. | Mały: wariant telefonu przez prop. |
| Niebieski kategorii `#1d4ed8` tylko dla nowych wyborów; zapisane `#0070f3` zostają i dalej przechodzą walidację. | Stare kategorie mają starszy niebieski, dopóki użytkownik ich nie zmieni; jednorazowy UPDATE to mała migracja. |
| Kolumna „Postęp” w Książkach zostaje procentowa (pakiet 2a), choć makieta pokazuje „142 / 320 str.”. | Średni: tekstowe strony to nowe pole i migracja dla istniejących Książek. |
| Ceny 9,99 / 99,99 zł widać w planie i oknie limitu na webie i telefonie (ten sam tekst), płatności dalej „wkrótce”. | Mały: tekst. |
| Panel z hasłem na logowaniu, nowy onboarding i nowy układ ⌘K czekają na etap 7; tu tylko kolory, logo i teksty. | Mały: makiety zostają źródłem dla etapu 7. |
| Link „Zobacz plan tygodnia” w karcie Sportu przełącza widok Sportu na Kalendarz (w makiecie prowadzi do `NWSportCalendar`). | Mały. |
