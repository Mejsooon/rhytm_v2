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
- `workout_templates.plan_since date not null default current_date` — od kiedy minione dni szablonu liczą się jako niezrobione. Istniejące szablony dostają dzień migracji, więc historia nie zaleje się wstecz. Zmiana dni tygodnia w szablonie ustawia tę datę na dziś.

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
5. **Plan biegu po zapisie wyniku** nie jest zachowywany (wynik nadpisuje dystans i czas), jak dziś. Plan tempa = długość bloku / dystans. Koszt: dwie kolumny, gdyby porównanie plan–wynik było potrzebne później.
6. **Zmiana terminu** działa w oknie „Zmień termin” dla każdego rodzaju (makieta dla biegu i innego sportu odsyła toastem do Kalendarza). Koszt: brak.
7. **Usuwanie** bez pytania, z „Cofnij” (odroczone usunięcie, wzór z Kalendarza). Koszt: zamknięcie karty w trakcie toastu = usunięte.
8. **Wariant „Twój sport”** włącza się, gdy w ustawieniach nie ma biegu ani siłowni. „Nowe figury” i „Ostatnia figura” nie mają danych, więc zamiast nich są: śr. trudność i ostatnia sesja z notatką. Przycisk „Statystyki biegu” jest wtedy ukryty. Koszt: kosmetyka.
9. **Szukaj treningów** otwiera Ctrl K z zakresem Sport. Skrót `P` poza polami tekstowymi otwiera „Zaplanuj trening”.
10. **Liczby tylko z danych.** Gdy nie ma z czym porównać, nie ma znaczka. „Najlepszy miesiąc od …” liczymy z rekordów; bez danych podpisu nie ma.
11. **Statystyki biegu** dotyczą bieżącego miesiąca i 8 tygodni, rekordy całej historii. W górnym pasku jest dzwonek, a główną akcją „Zapisz bieg” (w makiecie został tam pasek z Dziś). „Najszybsze 10 km” = czas biegu o długości 9,8–10,4 km, jak dziś. „Spokojne” = bez interwałów, tempa i zawodów.
12. **Zapis na bieżąco we wpisie siłowni zostaje** (serie trafiają do bazy podczas pisania, trening jest nieukończony do „Zapisz trening”), żeby odświeżenie nie kasowało pracy. Seria liczy się, gdy ma powtórzenia (przy ćwiczeniach na czas lub dystans: czas albo dystans); puste znikają przy zapisie. Opuszczony wpis wraca jako plan na swój dzień. „Anuluj” przy wpisanych seriach pyta „Odrzucić trening?”; nowy trening wtedy znika, a zaplanowany wraca do planu bez serii.
13. **Data, start i czas trwania** wpisuje się ręcznie; domyślnie z planu albo dziś, teraz minus czas trwania szablonu. Zmiana szablonu przy wpisanych seriach wymaga potwierdzenia.
14. **Przełącznik szablonu** ma opis „dzisiejsze ćwiczenia i liczba serii staną się planem na następny raz”, domyślnie wyłączony (w makiecie włączony), bo jednorazowa zmiana nie powinna po cichu przerabiać szablonu. Bez szablonu zamiast niego jest „Zapisz jako szablon”. Koszt: jedna wartość domyślna.
15. **Przerwa w szablonie** zostaje jako pole i wchodzi do szacowanego czasu; zdanie o minutniku znika.
16. **„Cel na ostatnią serię”** liczy istniejące `nextGoal`; bez danych karta go nie pokazuje.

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
- Testy zachowania, minimum: „Cofnij” po niezrobionym i po usunięciu przywraca trening; miniony dzień szablonu jest niezrobiony dopiero od `plan_since`; bieg bez czasu zapisuje się jako plan; wydłużenie biegu domyka cel; seria bez powtórzeń nie zapisuje się; anulowanie zaplanowanego treningu zostawia plan; walidacja czasu i dystansu.

## Podejścia

1. **Jeden PR, przebudowa na miejscu (wybrane przez Mejsona):** nowe ekrany zastępują stare w `src/features/sport`, akcje i modele zostają i są rozszerzane. Całość widać naraz, ale scalenie czeka na migrację i większy przegląd. Dlatego w środku idzie to osobnymi zadaniami z recenzją każdego.
2. Dwa PR (główny ekran, potem siłownia) — rekomendowane przez Claude, odrzucone przez Mejsona.
3. Dokończenie `feat/sport-shadcn` — odrzucone: gałąź stoi na starszej makiecie i starym `main`.

## Dla wykonawcy

Podział na komponenty, nazwy, kolejność i lista testów do usunięcia — w planie `docs/superpowers/plans/2026-12-12-sport.md`.
