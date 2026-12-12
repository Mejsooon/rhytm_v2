# Sport i trening siłowy wg „Rhytm Data Design” — projekt

Data: 2026-12-12. Gałąź `feat/sport-data-design`, jeden PR (decyzja Mejsona), z jedną migracją.

## Po co

Kolejna sekcja pełnego redesignu webu (tylko laptop). Makiety z kanwy wiążą w sprawach wyglądu, razem z ich skryptami i animacjami. Wzór stylu w kodzie: gotowe Dziś (`src/features/today/*`) i Kalendarz (`src/features/calendar/*`).

Makiety (`docs/design/mockups/`, odświeżone 12.12):
- główny ekran `CMSport` i jego stany: `CMSportCalendar` (`mode=cal`), `CMSportEmpty`, `CMSportPole`; okna `CMRunDialog`, `CMRunResult`, `CMActivityDialog`, `CMGymPlan`, `CMGymPlanEdit`; okno „niezrobiony” i dymek kafelka są w samym `CMSport`;
- `CMRunStats` (nowy ekran), `CMGymLog`, `CMGymSummary`, `CMExerciseDetail`, `CMWorkoutTemplates` (lista i `mode=edit`).

Zachowania ze skryptów: `2026-12-12-sport-zachowania.md`. Gdy ten spec mówi inaczej niż makieta albo spis zachowań, wygrywa spec.

## Cele

1. **Główny ekran** (`/sport`): masthead, odczyt 6 liczb, cel tygodnia z 7 kolumnami i luką do celu, czas wg sportu z 8 tygodniami, prawa kolumna (Teraz / Następny / Dziś zrobione, Nadchodzące, Rekordy), tabela treningów z zakładkami, filtrami, sortowaniem, zaznaczaniem i szerokościami kolumn, widok Kalendarz, nowe konto, wariant „Twój sport”.
2. **Niezrobiony trening jak blok na Dziś:** okno „zostaw (z powodem) albo przenieś”, „Cofnij”, jednolite słowo „niezrobiony” zamiast „pominięty”.
3. **Okna** biegu, wyniku, innego sportu, planu i zmiany terminu wg makiet.
4. **Statystyki biegu** — nowy ekran `/sport/bieg`.
5. **Siłownia tylko jako wpis po treningu:** bez licznika czasu, przerw i odhaczania serii. Do tego podsumowanie, szczegóły ćwiczenia, lista i edycja szablonów.
6. **Dwa drobiazgi z tych samych makiet:** „+” przy „Przypięte nawyki” w pasku bocznym (lista z ptaszkami) i dymek treningu w Kalendarzu z przyciskiem „Przejdź do treningu”.

## Decyzje Mejsona

- 12.12: jeden PR. Miniony trening z szablonu, którego nie wpisano, jest „niezrobiony” (dziś znika). Przełącznik „Zaktualizuj szablon” zapisuje listę ćwiczeń i liczbę serii, nie ciężary.
- 9.12 (porzucony Sport A, nadal w mocy): zapisane widoki tabeli znikają z ekranu, tabela `sport_views` zostaje w bazie. Samopoczucie po biegu to nowa kolumna.
- Z kanwy (9–11.12): tylko wpis po treningu; tempo biegu na osobnym ekranie; znaczek zmiany obok wyniku z dymkiem po najechaniu; stonowane kolory wykresów; klik w trwający trening najpierw pyta „zrobiony / niezrobiony”; w zaplanowany daje przeniesienie, edycję i pominięcie.

## Dane i migracja

Jedna migracja `20261219100000_sport_niezrobione.sql` z testem pgTAP. Tylko dokłada kolumny, więc stary kod działa po niej bez zmian. Mejson puszcza ją przed scaleniem, kod scalamy po potwierdzeniu.

- `runs.feeling text` (nullable, check `great | good | hard | pain`).
- `sport_sessions.skip_reason text` (nullable, check `no_time | tired | injury | weather | unexpected`; niepusty tylko przy `skipped_at is not null`). Kto czyści `skipped_at`, czyści też powód.
- `workout_templates.plan_since date not null default current_date` — od kiedy minione dni szablonu liczą się jako niezrobione. Istniejące szablony dostają dzień migracji, więc historia nie zaleje się wstecz. Zmiana dni tygodnia ustawia tę datę na dziś, ale najpierw zapisuje dotychczasowe minione niezrobione dni jako sesje z `skipped_at`; tak samo usunięcie szablonu. Historia i statystyki nie znikają.
- `sport_sessions.draft boolean not null default false` — wpis siłowni otwarty z marszu i jeszcze niezapisany (patrz „Wpis siłowni a plan”).

Reguły:
- **Minione wystąpienie szablonu** (od `plan_since` do wczoraj, dzień w `weekdays`, bez sesji z tym `template_date` i bez wpisu w `template_skips`) jest pozycją „niezrobiony”, liczoną przy odczycie, bez zapisu do bazy.
- **Pominięcie albo „zostaw niezrobiony” wystąpienia szablonu** tworzy sesję z `template_id`, `template_date`, `skipped_at` i powodem. `template_skips` służy dalej tylko do „usunięte, nie pokazuj”. „Cofnij” usuwa tę sesję bez dopisywania `template_skips`.
- **Przeniesienie** wystąpienia (także minionego) używa istniejącego planowania z `originalDate`, sesji — `rescheduleSession`; jedno i drugie czyści `skipped_at` i powód.
- Status liczy jedna funkcja `sportStatus`, używana w Sporcie i Kalendarzu: zrobiony / niezrobiony / trwa / do potwierdzenia / zaplanowany. „Trwa” = dziś, między początkiem a końcem. „Do potwierdzenia” = dziś, po końcu. Od następnego dnia „niezrobiony”. `started_at` przestaje wpływać na status; rozpoczęte i porzucone treningi sprzed wdrożenia podlegają tym samym regułom.
- Niezrobione treningi: w Kalendarzu szare z ×, na Dziś nie wchodzą do planu dnia ani do liczb.

## Zachowania, których makieta nie rozstrzyga (decyzje Claude)

1. **„Do potwierdzenia”:** dzisiejszy trening po godzinie końca zostaje w karcie „Teraz” z plakietką „do potwierdzenia” i tymi samymi trzema przyciskami; klik w kafelek działa jak przy „trwa”. Koszt: jedna plakietka.
2. **Siłownia:** „Oznacz jako zrobiony”, „Zapisz wynik” i „Zacznij trening” prowadzą do wpisu treningu (okno „Zapisz wynik” jest tylko dla biegu). Inny sport otwiera swoje okno z danymi planu. Koszt: mały.
3. **Dni do wyboru w „przenieś”:** najbliższe 6 dni od jutra, jak okno na Dziś, a nie tylko reszta tygodnia (w niedzielę lista byłaby pusta). Opis: „Trening wróci do planu w wybranym dniu.” Godzina zostaje ta sama. Koszt: jedna linia.
4. **„Wydłuż do X km”** zwiększa dystans najbliższego pod koniec tygodnia zaplanowanego biegu o brakujące kilometry i proporcjonalnie wydłuża blok; toast z „Cofnij”. Bez takiego biegu przycisk brzmi „Zaplanuj bieg”. Gdy cel km jest wyłączony, karta liczy treningi i proponuje „Zaplanuj trening”. Gdy oba cele są wyłączone, karta pokazuje sam tydzień. Koszt: mały.
5. **Plan biegu po zapisie wyniku** nie jest zachowywany (wynik nadpisuje dystans i czas), jak dziś. Plan tempa = długość bloku / dystans, dlatego szacowany czas w oknie planu jest co do minuty, a nie co 5 minut. Koszt: dwie kolumny, gdyby porównanie plan–wynik było potrzebne później.
6. **Zmiana terminu** działa w oknie „Zmień termin” dla każdego rodzaju (makieta dla biegu i innego sportu odsyła toastem do Kalendarza). Koszt: brak.
7. **Usuwanie** bez pytania, z „Cofnij” (odroczone usunięcie, wzór z Kalendarza). Koszt: zamknięcie karty w trakcie toastu = usunięte.
8. **Wariant „Twój sport”** włącza się, gdy w ustawieniach nie ma biegu ani siłowni. „Nowe figury” i „Ostatnia figura” nie mają danych, więc zamiast nich są: śr. trudność i ostatnia sesja z notatką. Przycisk „Statystyki biegu” jest wtedy ukryty. Koszt: kosmetyka.
9. **Szukaj treningów** otwiera Ctrl K z zakresem Sport. Skrót `P` poza polami tekstowymi otwiera „Zaplanuj trening”.
10. **Liczby tylko z danych.** Gdy nie ma z czym porównać, nie ma znaczka. W trwającym miesiącu znaczek pokazuje tylko wzrost, bo niepełny miesiąc to nie spadek. „Najlepszy miesiąc od …” pomijamy. Koszt: kosmetyka.
11. **Statystyki biegu** dotyczą bieżącego miesiąca i 8 tygodni, rekordy całej historii. W górnym pasku jest dzwonek, a główną akcją „Zapisz bieg” (w makiecie został tam pasek z Dziś). „Najszybsze 10 km” = czas biegu o długości 9,8–10,4 km, jak dziś. „Spokojne” = bez interwałów, tempa i zawodów.
12. **Zapis na bieżąco we wpisie siłowni zostaje** (serie trafiają do bazy podczas pisania), żeby odświeżenie nie kasowało pracy. Szczegóły w sekcji „Wpis siłowni a plan”. Koszt: jedna kolumna.
13. **Data, start i czas trwania** wpisuje się ręcznie; domyślnie z planu, a bez planu dziś, z czasem trwania oszacowanym z szablonu (serie, przerwy, 5 min rozgrzewki) i końcem „teraz”. Blok wystąpienia szablonu w Kalendarzu i na osi „trwa” ma nadal 90 minut, jak dziś. Zmiana szablonu przy wpisanych seriach wymaga potwierdzenia.
14. **Przełącznik szablonu** ma opis „dzisiejsze ćwiczenia i liczba serii staną się planem na następny raz”, domyślnie wyłączony (w makiecie włączony), bo jednorazowa zmiana nie powinna po cichu przerabiać szablonu. Bez szablonu zamiast niego jest „Zapisz jako szablon”. Koszt: jedna wartość domyślna.
15. **Przerwa w szablonie** zostaje jako pole i wchodzi do szacowanego czasu; zdanie o minutniku znika.
16. **„Cel na ostatnią serię”** liczy istniejące `nextGoal`; bez danych karta go nie pokazuje.
17. **Historia pokazuje jeden miesiąc** (lista i kalendarz), ze strzałkami ‹ › i „Dziś”, których makieta nie ma; szukanie obejmuje całą historię. Koszt: mały.
18. **Godzina startu szablonu** zostaje w edycji, choć makieta jej nie ma, bo z niej bierze się godzina planu. Koszt: jedno pole.

## Wpis siłowni a plan

- Każdy wpis otwarty bez istniejącej sesji (pusty, z szablonu, z wystąpienia szablonu) to wiersz z `draft = true`. Szkiców nie widać w Kalendarzu, na Dziś, w tabeli, liczbach ani w wyszukiwarce; wystąpienie szablonu dalej stoi jako plan, a klik w nie otwiera szkic.
- Porzucony szkic pokazuje się na ekranie Sport jako jedna linia „Niedokończony wpis: Push · 17.11” z „Dokończ” i „Odrzuć”.
- **„Anuluj”** przy wpisanych seriach pyta „Odrzucić trening?”. Szkic jest usuwany. Trening zaplanowany wcześniej (`draft = false`) zostaje w planie z terminem, a jego serie wracają do pustych serii z szablonu.
- **„Zapisz trening”** zdejmuje `draft`, ustawia `completed`, start i koniec z wpisanej daty, startu i czasu trwania.
- **Który dzień planu zamyka wpis:** przy zapisie, jeśli szablon wypada w dniu wpisu i ten dzień nie ma jeszcze sesji, `template_date` = dzień wpisu; w przeciwnym razie zostaje dzień planu, z którego wpis otwarto (trening z czwartku zrobiony w środę zamyka czwartek). Trening zaplanowany wcześniej zachowuje swój dzień zawsze. Drugi wpis z tego samego szablonu jednego dnia jest osobnym treningiem bez `template_date`.
- **Edycja zakończonego treningu** działa jak dziś: zapis na bieżąco i „Gotowe”, bez „Anuluj”.

## Pułapki w obecnym kodzie (z recenzji, do uwzględnienia w planie)

- `finishWorkout` kasuje serie z `done = false`, a objętość, rekordy i „Poprzednio” też patrzą na `done`. `done` trzeba wyliczać z wartości przy każdym zapisie serii. `copyWorkout` ma kopiować serie bez wartości, inaczej niewykonane by się liczyły.
- `finishWorkout` liczy koniec z licznika; ma brać wpisany czas. Nowy wpis nie woła `startWorkout` ani `startSession` (nadpisują start); warunki `started_at is null` w pomijaniu i przenoszeniu znikają, żeby stare rozpoczęte treningi nie utknęły.
- `discardWorkout` kasuje wiersz, także zaplanowany; potrzebne rozróżnienie wyżej.
- `loadSportMonth` szuka sesji tylko po `start_local`. Przeniesione wystąpienie poza zakres pokazałoby stary dzień jako niezrobiony, więc potrzebne też zapytanie po `template_date` (jak w `loadCalendar`). `template_skips` trzeba czytać dla całego pokazywanego zakresu, nie od dziś.
- `saveRun` i `saveActivity` nie ruszają `end_local`: zapis wyniku z późniejszym startem może odrzucić baza. Wynik ustawia koniec ze startu i czasu. Planowany bieg zapisuje koniec z tempa docelowego; starsze plany bez końca pokazują samo „plan 10 km”, bez tempa.
- Pominięcie wystąpienia nie może iść przez `createGymSession` (dodaje serie i zmienia „ostatnio używany”).
- Miejsca, które liczą `planned` po swojemu i muszą przejść na wspólny status: kilometry w planie i propozycje terminów na Dziś, `calendar/actions.ts`, Ctrl K, Agenda i miesiąc w Kalendarzu.

## Poza zakresem

Telefon, dane o figurach, planowane ciężary w szablonie, eksport GPS i zegarki, powiadomienia push o treningu, kasowanie `sport_views`, odczyt sejfu przez GET (osobna propozycja z PR 74).

## Czego unikać

- Dwóch definicji „niezrobiony” w Sporcie i Kalendarzu.
- Zalania istniejących kont minionymi dniami szablonów.
- Utraty wpisanych serii przy odświeżeniu, błędzie zapisu i „Cofnij”.
- Zmyślonych liczb i obietnic funkcji, których nie ma (licznik przerw).

## Ograniczenia

- Kod płaski, komentarze i teksty po polsku, `AS` w SQL, kontrolki z `src/components/ui`.
- Testy: stare testy ekranów Sportu usuwamy; nowe tylko na zachowanie (niżej). Testy logiki, akcji i pgTAP zostają i rosną. W e2e poprawiamy selektory.
- Z `origin/feat/sport-shadcn` wolno przenosić kawałki (komponenty `timeline`, `alert`, `item`, wynik `runs.feeling`, `restoreSession`, szerokości kolumn), ale makieta karty celu i wykresów jest już inna.
- Testy zachowania i logiki, minimum: szkic nie pojawia się w planie ani w liczbach; zapis wpisu nie gubi serii z wartościami; zmiana dni szablonu nie kasuje historii niezrobionych; przeniesione wystąpienie nie liczy się dwa razy; „Cofnij” po niezrobionym i po usunięciu przywraca trening; miniony dzień szablonu jest niezrobiony dopiero od `plan_since`; bieg bez czasu zapisuje się jako plan; wydłużenie biegu domyka cel; seria bez powtórzeń nie zapisuje się; anulowanie zaplanowanego treningu zostawia plan; walidacja czasu i dystansu.

## Podejścia

1. **Jeden PR, przebudowa na miejscu (wybrane przez Mejsona):** nowe ekrany zastępują stare w `src/features/sport`, akcje i modele zostają i są rozszerzane. Całość widać naraz, ale scalenie czeka na migrację i większy przegląd. Dlatego w środku idzie to osobnymi zadaniami z recenzją każdego.
2. Dwa PR (główny ekran, potem siłownia) — rekomendowane przez Claude, odrzucone przez Mejsona.
3. Dokończenie `feat/sport-shadcn` — odrzucone: gałąź stoi na starszej makiecie i starym `main`.

## Dla wykonawcy

Podział na komponenty, nazwy, kolejność i lista testów do usunięcia — w planie `docs/superpowers/plans/2026-12-12-sport.md`.
