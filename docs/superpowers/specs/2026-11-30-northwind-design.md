# Przebudowa UI/UX „Northwind” — projekt (2026-11-30)

## Cel

Cała aplikacja (web i telefon) ma wyglądać i działać jak makiety `docs/design/mockups/NW*.dc.html` i `MN*.dc.html`
(kanwa „Rhytm Design”, strony „Web Design — Northwind” i „Mobile Design — Northwind”). Makiety wygrywają z tym
opisem w sprawach wyglądu i zachowań (trzeba czytać też skrypt makiety, nie tylko zrzut).

**Poza zakresem:** widok trenera (`TN*`, `MT*`, `TX*`), płatności, import z Garmin i Amazfit.

## Podejścia

1. **Fundament, potem ekrany po kolei (wybrane).** Najpierw tokeny, kontrolki i powłoka, potem każdy obszar w webie
   i na telefonie razem. Każdy etap to osobny PR, który działa sam. Koszt: przez kilka etapów stare ekrany mają już
   nowe kolory, ale stary układ.
2. **Obok starego, przełączenie na końcu.** Spójnie dla użytkownika, ale podwójny kod, długa gałąź i sprawdzanie
   wszystkiego naraz.
3. **Najpierw cały web, potem cały telefon.** Każdy ekran i jego testy dotykane dwa razy.

## Decyzje Mejsona (2026-11-30)

- Zakres: wszystko, etapami, łącznie z nowymi modułami.
- Zostają tylko gotowe moduły wbudowane w aplikację. Puste i własne strony, edytor stron i kreator „Nowa strona”
  usuwamy całkowicie.
- Każdy etap: PR, zielone CI, scalenie po „scal do main”; następny na sygnał Mejsona.

## Decyzje Claude'a (do poprawienia przy czytaniu)

| Decyzja | Koszt pomyłki |
|---|---|
| Edytor znika też ze stron modułów: bloki tekstowe nad i pod tabelą są usuwane razem z nim. | Treści po migracji nie da się odzyskać. |
| Na koncie może być jeden moduł każdego rodzaju; drugiego nie da się przywrócić z kosza. | Mały: dziś duplikaty są tylko w koszu. |
| Wyłączenie modułu ukrywa go, danych nie kasuje. | Mały. |
| Status bloku bez nowej kolumny: przyszły = Zaplanowany; trwający = W toku; miniony z zadaniami i żadnym zrobionym = Pominięty; reszta minionych = Zrobiony. | Jeśli status ma być klikany ręcznie, dochodzi migracja i przerobienie Dziś. |
| „Wysiłek” treningu to istniejąca „trudność” 1–10. | Mały. |
| Ciemny motyw i wybór języka: osobny projekt po przebudowie; w Ustawieniach na razie ich nie ma. | Makieta Ustawień nie będzie w 100% zgodna. |
| Offline: tylko pasek „Jesteś offline”, bez kolejki niezapisanych zmian. | Kolejka to osobny, ryzykowny projekt. |
| Limity planu Free zostają jak w bazie; moduły liczą się jak dziś strony. | Użytkownik Free może nie zmieścić wszystkich modułów; zmiana to jedna migracja. |
| Pakiety 1–4 z `zmiany-29-11-dla-claude-code-v2.md` nie idą osobno, tylko w etapach 2, 5 i 7. | Poczekają dłużej. |

## Etapy

Każdy etap obejmuje web i telefon, testy jednostkowe, e2e i porównanie ze zrzutami makiet.
„Migracja” = Claude pisze ją z testem pgTAP, uruchamia Mejson.

| Nr | Etap | Zawartość | Makiety | Migracja |
|---|---|---|---|---|
| 0 | Fundament | Tokeny Northwind w `globals.css` (zieleń danych, limonkowy akcent, promień 8 px), kontrolki (przyciski, karty, plakietki, przełączniki, segmenty, tabele, pola), poprawki a11y (obramowania ≥ 3:1, „Przejdź do treści”, ograniczony ruch). | `coss/*.css` | nie |
| 1 | Powłoka i katalog modułów | Pasek boczny (liczniki, „Moduły” z „+”, przypięte nawyki, karta planu), górny pasek z okruszkami; telefon: zakładka „Więcej” zamiast „Strony”, zarządzanie modułami; usunięcie edytora, pustych stron i kreatora „Nowa strona” (UI i baza). | `NWSidebar*`, `NWPageMenu`, `MNTabBar`, `MNMore`, `MNModules` | tak: ukrywanie modułu, jeden moduł każdego rodzaju, przypinanie nawyków, odmowa i **usunięcie** pustych i własnych stron |
| 2 | Dziś | Wskaźnik tygodnia, kafelki, „Godziny w blokach”, tabela „Plan dnia” ze statusami, „Ostatnio”, subskrypcje, nawyki na dziś (limit 5 + „Więcej”), Tydzień/Miesiąc, pusty stan, szybkie dodawanie. | `NWToday*`, `NWEmptyToday`, `NWQuickAdd`, `MN*` jw. | tak: „Twój sport” i cele |
| 3 | Kalendarz | Tydzień, dzień, miesiąc, panel boczny z warstwami, okna bloku, zakresu, kategorii, usuwania, odnowienia. | `NWCalendar*`, `NWBlockDialog`, `MNCalendar*` | nie |
| 4 | Nawyki i sen | Kafelki, tabela nawyków, wykres snu (czas i pory, 14/30 nocy), heatmapa z zakresami, szczegóły, archiwum, puste stany. | `NWHabit*`, `NWSleepDialog` | nie |
| 5 | Sport | Jedna tabela treningów (statusy, filtry, sortowanie, widoki), cel tygodnia, następny trening, rekordy, kalendarz, formularze, trening siłowy, „Twój sport” jako filtr. | `NWSport*`, `NWRunDialog`, `NWGym*`, `NWActivityDialog`, `NWExerciseDetail`, `NWWorkoutTemplates` | tak: zapisane widoki |
| 6 | Moduły istniejące | Książki, Projekty, Strony WWW (kafelki nad tabelą, np. roczny cel czytania), Subskrypcje, Hasła i sejf, menu tabeli i kolumn, filtr, import CSV, kosz. | `NWTable`, `NWBooks`, `NWProjects`, `NWWebsites`, `NWMain`, `NWVault*`, `NWPasswords`, `NWImport*`, `NWTrash` | tak: cel roczny |
| 7 | Konto i reszta | Logowanie i rejestracja, onboarding w 5 krokach, Ustawienia, plan, powiadomienia (nowe rodzaje), pomoc, ⌘K, 404/500, toasty i błędy pól. | `NWLogin*`, `NWOnboarding*`, `NWSettings*`, `NWNotifications*`, `NWHelp`, `NWCommandK`, `NWFeedback` | tak: nowe powiadomienia |
| 8 | Filmy i seriale | Nowy moduł. | `NWFilms`, `MNFilm*` | tak |
| 9 | Przepisy | Nowy moduł (makro, porcje, dodanie do planu dnia jako blok). | `NWRecipes`, `MNRecipe*` | tak |
| 10 | Kursy | Nowy moduł (lekcje, postęp, czas z bloków w kalendarzu). | `NWCourses`, `MNCourses` | tak |
| 11 | Podróże | Nowy moduł (plan, rezerwacje, pakowanie, wyjazd w kalendarzu). | `NWTravel`, `MNTravel` | tak |
| 12 | Budżet | Nowy moduł (transakcje, limity kategorii, import wyciągu). | `NWBudget`, `MNBudget*` | tak |

Etapy 8–12 to małe osobne aplikacje, nie szablony tabel: każdy dostaje przed startem własny krótki projekt (model
danych). Do ich czasu moduł nie pojawia się w katalogu.

## Ograniczenia

- Tylko istniejące zależności i kontrolki z `@/components/controls`; Next.js 16 według `node_modules/next/dist/docs/`.
- Dane usuwa tylko migracja etapu 1: puste i własne strony oraz bloki tekstowe. Mejson potwierdza przed uruchomieniem.
  Stan produkcji 2026-11-30: puste i własne strony są wyłącznie w koszu (11 stron, 4 wiersze, 2 bloki tekstowe);
  na aktywnej stronie Projekty jest 1 blok tekstowy (42 znaki). Przed migracją policzyć jeszcze raz.
- Etapy 0, 1 i 12 są ryzykowne (dużo plików, baza, pieniądze): wykonawca i recenzent; reszta z jednym przeglądem gałęzi.

## Do rozstrzygnięcia w planach etapów

Dokładne teksty, układ plików, kształt tabel i kolejność zadań wewnątrz etapu. Plan powstaje osobno dla każdego etapu
tuż przed jego startem.
