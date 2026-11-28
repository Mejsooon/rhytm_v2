# Pakiet Telefon, część 1: Sport

## Po co
Web dostał w pakiecie Sport przegląd, inne aktywności, planowanie siłowni i nowe szczegóły ćwiczenia. Telefon ma stary ekran i ukrywa inne aktywności. Cel: telefon robi to co web, w układzie makiet `CM*`.

Pakiet Telefon ma 3 części (decyzja Mejsona): **1 Sport**, 2 codzienne ekrany (Dziś, Kalendarz, Nawyki i sen, tabele), 3 reszta (Ustawienia, powiadomienia, nowe ekrany, onboarding, odłożone uwagi).

## Podejścia
- **A, osobny ekran telefonu (wybrane przez Mejsona):** `m-sport.tsx` przepisany według makiety na danych i obliczeniach webu. Web bez zmian wyglądu; układy utrzymywane osobno.
- **B, jeden wspólny ekran:** mniej kodu, ale układy mocno się różnią i rośnie ryzyko zepsucia webu.

## Zakres
- **Ekran Sportu** (`CMSport`, `CMSportCalendar`): nagłówek z podsumowaniem miesiąca, przycisk Szablonów i „+”; zakładki Przegląd / Kalendarz; filtry Wszystko / Bieg / Siłownia / Inne.
  - Przegląd: karta okresu (Tydz. / Mies. / Rok, porównanie z poprzednim, słupki), „Ten tydzień” z następną aktywnością, lista „Aktywności” tygodniami z rozwijanymi szczegółami, „Rekordy”.
  - Kalendarz: miesiąc z kropkami, legenda, lista wybranego dnia z „+ dodaj”.
  - Dzisiejsze karty „Bieganie”, „Kilometry”, „Zaplanowane” i „Ostatnie” znikają.
- **Pusty stan** (`CMSportEmpty`).
- **Dodawanie** (`CMSportAdd`): arkusz z biegiem, treningiem siłowym (i szablonami) oraz inną aktywnością.
- **Planowanie siłowni** (`CMGymPlan`, `CMGymPlanEdit`): arkusz „Trening siłowy” i „Zmień termin”. Wybór szablonu w arkuszu dodawania otwiera planowanie z tym szablonem; od razu startuje się przez „Dziś” → „Rozpocznij teraz”.
- **Inna aktywność** (`CMActivityNew`, `CMActivityForm`): wybór rodzaju, własny rodzaj, formularz.
- **Szczegóły ćwiczenia** (`CMExerciseDetail`): nowy układ, także dla ćwiczeń na czas i dystans (dziś „—”).
- **Szablony** (`CMWorkoutTemplates`): tylko różnice względem makiety.

## Nie robimy
Zmian wyglądu webu, nowych funkcji spoza makiet, migracji, ekranów trenera. Pozostałe wejścia do treningu (Dziś, ⌘K, szablony, ćwiczenie, kalendarz główny) działają jak dotąd.

## Ograniczenia
- Makiety wygrywają w sprawach wyglądu; czytać też ich skrypty (zachowania).
- Dane i liczby te same co w webie (`load-sport.ts`, `overview-model.ts`). To, co dziś siedzi w `overview.tsx` (szczegóły wiersza, rekordy siłowe), przenieść do wspólnego modułu zamiast kopiować.
- Próg 800 px, jak w całej aplikacji.

## Decyzje Claude'a (do potwierdzenia)
| Decyzja | Koszt pomyłki |
|---|---|
| Okna planowania i aktywności to te same komponenty co w webie, z układem telefonu poniżej 800 px | różnice z makietą poprawia się klasami |
| Usuwanie z potwierdzeniem jak w webie, nie z „Cofnij” z makiety | jedno stuknięcie więcej |
| Kalendarz i karta okresu bez strzałek ‹ ›, jak w makiecie | na telefonie nie obejrzysz starszych miesięcy |

## Co zostaje dla wykonawcy
Podział plików, testy (Vitest dla ekranu i wspólnych obliczeń, e2e mobilne).
