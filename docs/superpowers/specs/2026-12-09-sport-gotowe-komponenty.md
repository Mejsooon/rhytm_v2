# Sport na gotowych komponentach (web), część A

Data: 2026-12-09. Gałąź: `feat/sport-shadcn` od `main` (`5db0dec`).

## Cel

Redesign głównego ekranu Sportu w webie (≥ 800 px) według makiet ze strony „Sport” na kanwie „Rhytm Design”. Kopie leżą w `docs/design/mockups`:
- ekran: CMSport (lista), CMSportCalendar (`mode=cal`), CMSportEmpty (`empty`), CMSportPole (`pole`);
- okna: CMRunDialog (`open=run`), CMRunResult (`result`), CMActivityDialog (`activity`), CMGymPlan (`plan`), CMGymPlanEdit (`planEdit`).

Budujemy z bloków z notatek „… — z czego się składa” pod makietami. Pełna lista zachowań ze skryptu makiety: `specs/2026-12-09-sport-makieta-zachowania.md`.

Część B (osobny PR, później): CMGymLog, CMGymSummary, CMExerciseDetail, CMWorkoutTemplates.

## Decyzje Mejsona (9.12)

- Dwie części; ta to A.
- Zapisane widoki tabeli (`sport_views`, stopka „Nowy widok”) znikają z webu. Tabela i dane w bazie zostają, bez migracji.
- Samopoczucie w „Zapisz wynik biegu”: nowa kolumna `runs.feeling` z migracją i testem pgTAP. Migrację puszcza Mejson. Kod działa na starej bazie: dopóki kolumny nie ma, chipy są ukryte.
- Siatki (miesiąc) nasze, na shadcn, jak w Kalendarzu. „Nadchodzące” na ReUI Timeline w wariancie Radix (`https://reui.io/r/styles/radix-nova/timeline.json`, zależność `radix-ui` już jest; wersja domyślna ciągnie Base UI, jej nie bierzemy).
- Telefon (< 800 px) bez zmian, jak w Kalendarzu.

## Decyzje Claude (z kosztem pomyłki, do „Do decyzji”)

1. **Plan biegu bez nowej kolumny.** Planowany bieg ma `distance_km` (plan) i blok `start_local`–`end_local`, którego długość wynika z tempa docelowego; plan tempa = długość bloku / km. „Zapisz wynik” pokazuje plan z tych pól, a zapis nadpisuje dystans i czas (plan po zapisie nie jest przechowywany, jak dziś). Koszt: mały.
2. **„Trwa”:** trening planowany dziś, gdy teraz jest między początkiem a końcem bloku, albo rozpoczęty (`started_at`, jak dziś). Koszt: mały.
3. **„Oznacz jako zrobiony”** = zapis wyniku z wartościami planu (bieg: dystans planu, czas = długość bloku; inny sport: `done` z długością bloku). Siłownia: link do wpisu treningu, jak dziś „Rozpocznij”. Koszt: mały.
4. **Usuwanie z „Cofnij”** przez odroczone usuwanie, jak w Kalendarzu (`use-deferred-delete`): wiersz znika od razu, kasowanie w bazie po zniknięciu toastu. Okno „Usunąć trening?” znika z webu. Koszt: mały (zamknięcie karty w trakcie toastu = usunięte).
5. **Pomiń / Przywróć do planu z „Cofnij”:** nowa akcja zerująca `skipped_at` (dla wystąpień szablonu: usunięcie wpisu z `template_skips`). Koszt: brak.
6. **„Zmień termin” dla wszystkich rodzajów** w oknie „Zaplanuj trening” w trybie edycji (makieta: siłownia w oknie, reszta toast „zmienisz w Kalendarzu”). Zastępuje `RescheduleDialog` w webie. Koszt: mały, odstępstwo od makiety na korzyść.
7. **Liczone, nie stałe:** plakietka nagłówka („Plan tygodnia pokrywa cel” albo „Brakuje X km do celu”), zmiany na KPI (do poprzedniego miesiąca), „najlepszy miesiąc od …”. Koszt: kosmetyka.
8. **Wariant „Twój sport”** (gdy w Ustawieniach → Twój sport nie ma biegu ani siłowni, logika `ownSport` z telefonu): cel w sesjach, słupki sesji, karta „Twój sport”. Nie mamy danych o figurach, więc KPI to: Sesje, Czas, Śr. trudność, Pominięte, a kafelki: Ostatnia sesja (z notatką), Śr. sesja, Śr. trudność. Koszt: kosmetyka.
9. **„Szukaj treningów”** otwiera ⌘K z zakresem „Sport” (`openSearch`). Skrót `P` otwiera „Zaplanuj trening” (poza polami tekstowymi). Koszt: brak.
10. **Okno „Nowy bieg” nie blokuje przyszłych dni** (inaczej niż makieta): wpis bez czasu z przyszłą datą to plan, jak dziś. Koszt: mały.

## Elementy (bloki z notatek pod makietami)

- **Pasek górny:** okruszki „rhytm / Sport”, „Szukaj treningów” Ctrl K, „Szablony”, „Dodaj trening ▾” (shadcn `DropdownMenu`: pozycje z ikoną i opisem, chipy szablonów, „Zaplanuj trening” z `P`).
- **Nagłówek:** „Sport”, podtytuł miesiąca, plakietka celu, „Plan w Kalendarzu →”.
- **Karta „Cel tygodnia”** (jasna `Card`): `Progress` celu z segmentami zrobione / w planie (kreskowane) / pomarańczowy brak + `Badge` „brakuje X km”, „Treningi: a / b · c w planie”; Bar Chart (shadcn Charts) dzienny; 7 kolumn dni z treningami; klik w trwający bieg = „Zapisz wynik”.
- **4 karty liczb:** section cards + `Badge` zmiany + Number Ticker.
- **„Czas wg sportu”:** Pie Chart „Donut with Text”. **„Tempo biegu”:** Line Chart „Dots” + `ToggleGroup` Wszystkie / Spokojne.
- **Prawa kolumna:** „Teraz” (`Card` + `Progress` + `Badge` z pulsującą kropką) albo „Następny trening”; „Nadchodzące” (ReUI Timeline, przyciski ghost Zmień termin / Pomiń); „Rekordy” (`Card` + shadcn `Item`).
- **Tabela „Treningi”:** shadcn Data Table: `Tabs` z licznikami, `Input`, `Popover` filtrów (chipy stanu, `ToggleGroup` wysiłku, `Switch` „Tylko z rekordem” / „Tylko z notatką”), `DropdownMenu` sortowania z kierunkiem, `Checkbox` + pasek akcji zbiorczych, zmiana szerokości kolumn, `ToggleGroup` Lista / Kalendarz.
- **Widok Kalendarz:** nasza siatka miesiąca w stylu makiety + kolumna „Tydzień”, popover treningu z akcjami wg stanu.
- **Nowe konto:** shadcn `Empty` + 3 karty ze `Skeleton` + karta „Ustaw cele tygodnia” (przycisk do Ustawień → Twój sport).
- **Okna:** shadcn `Dialog`, `ToggleGroup`, `RadioGroup` (karty szablonów, kolory, samopoczucie), `Popover` + `Calendar`, `Input` + błędy (`aria-invalid`), `Alert` (kolizja, podpowiedź planu), `Switch` „Pokaż w kalendarzu…”, `Textarea`; po zapisie `Sonner` z „Cofnij”.
- **Animacje:** `motion` (wejście kart), Number Ticker, wzrost słupków CSS; wszystko wyłączone przy `prefers-reduced-motion`.

## Zmiany w danych

- Migracja `runs.feeling text check (feeling in ('great','good','hard','pain'))` + test pgTAP. Zapis wyniku: `feeling` wysyłany tylko, gdy kolumna istnieje (wykrycie przy wczytywaniu: błąd `42703` → zapytanie bez kolumny, `feelingAvailable=false`).
- „Zaplanuj trening” planuje też bieg (`saveRun` bez czasu, z dystansem i blokiem) i inny sport (`saveActivity` z `done:false`).
- Nowa akcja „przywróć do planu” (zerowanie `skipped_at` / usunięcie `template_skips`).
- Usunięte z webu: `sport-views-bar.tsx`, `view-actions.ts`, wczytywanie `sport_views` i ich testy (tabela w bazie zostaje). `BUILTIN_VIEWS[0]` zostaje jako filtr bazowy.

## Zasady

- Teksty z makiet kopiowane dokładnie. Komponenty bibliotek przez CLI shadcn do `src/components/ui/`, bez nadpisywania istniejących plików (CLI 4.24.1 dopisuje fałszywą paczkę `cn` i przepisuje importy — cofać); zmiany w kodzie dostawcy oznaczać `// rhytm:`.
- Kod płaski, komentarze i UI po polsku. Telefon renderuje dotychczasowe drzewo (`MSport`, `MRunNew`, telefoniczne gałęzie wspólnych okien).
- Wygląd sprawdzany na tymczasowej stronie `src/app/dev/…` z danymi przykładowymi (usuwana przed commitem).
- e2e Sportu (`sport.spec.ts`, `visual.spec.ts`, `search.spec.ts`, kalendarz z treningami) przepisywane razem ze zmianą DOM.

## Poza zakresem

Część B (siłownia: wpis, podsumowanie, ćwiczenie, szablony), telefon, usunięcie tabeli `sport_views` z bazy, dane o figurach pole dance.
