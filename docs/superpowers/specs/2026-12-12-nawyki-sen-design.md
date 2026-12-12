# Nawyki i sen wg „Rhytm Data Design” — projekt

Data: 2026-12-12. Gałąź `feat/nawyki-data-design` (kopia robocza `.claude/worktrees/nawyki`), jeden PR, jedna migracja.

## Po co

Kolejna sekcja pełnego redesignu webu (tylko laptop). Makiety z kanwy wiążą w sprawach wyglądu, razem ze skryptami i animacjami. Wzór stylu w kodzie: `src/features/sport/*` (odczyt, `Znaczek`, panele) i `src/features/today/*` (tabela nawyków, animacja odhaczenia).

Makiety (`docs/design/mockups/`, sumy SHA-256 sprawdzone 12.12): `CMHabits` (pulpit, oba okna, pusty stan), `CMHabitDetail`, `CMHabitsArchive`; `CMHabitDialog`, `CMSleepDialog` i `CMHabitsEmpty` to `CMHabits` z innym parametrem. Od kopii w repo zmieniła się tylko `CMHabits` (animacja kwadratów). Dziś, Kalendarz i Sport na kanwie bez zmian.

## Cele

1. **Pulpit** (`/nawyki`): tytuł z zakresem 7/14/30 dni, odczyt 6 liczb z dymkami, oś dnia z odhaczaniem, tabela z klikalnymi 7 dniami, historia 26 tygodni, ostatnia noc, wniosek, sen (długość / pora).
2. **Szczegóły** (`/nawyki/[id]`): odczyt 4 liczb, miesiąc w kwadratach z panelem dnia, notatki do dnia, następny raz, 8 tygodni, oś harmonogramu.
3. **Okna** nawyku i snu oraz **pusty stan** wg makiet.
4. **Archiwum:** odczyt, wyszukiwarka, tabela z 12 tygodniami, przywracanie z „Cofnij”, usuwanie po zaznaczeniu zgody.
5. **Nawyk jako zadanie w bloku**, z jednym wspólnym stanem w Nawykach, na Dziś i w Kalendarzu.

Poza zakresem: telefon, nawyki w Koszu (sekcja Kosz), zmiana liczby nawyków w planie Free, jednorazowe przypomnienia.

## Decyzje Mejsona

- 12.12: **pełne powiązanie** nawyku z blokiem. **Limit Free zostaje 10** (makieta pokazuje 8). **Limit 5 nawyków na Dziś zostaje** i ma działać wszędzie, nie tylko w jednym oknie.
- Z kanwy (9–12.12): dodatkowe informacje odczytu w dymku, jak na Dziś; znaczek zmiany obok wyniku; paski z równo zaokrąglonymi końcami; jasna linia nad stopką okna; kwadraty „Ostatnie 7 dni” odbijają przy odhaczeniu jak na Dziś, a dzisiejszy reaguje też na odhaczenie w tabeli i na osi.

## Podejścia do powiązania z blokiem

- **A. Powiązanie z zakresem dat, pozycje liczone przy wyświetlaniu (wybrane).** Tabela pamięta, od kiedy do kiedy nawyk należy do serii bloków, a ekrany dokładają go do bloku z nawyków i odhaczeń. Stan jest tylko w `habit_checks`, więc nie ma czego synchronizować.
- B. Jedna kolumna `habits.block_id`: prościej, ale zmiana serii od przyszłej daty („ten i następne” od stycznia) zabrałaby nawyk z bloku już dziś. Odrzucone po recenzji.
- C. Prawdziwe wiersze w `tasks` dla każdego wystąpienia: dwa stany do uzgadniania i generowanie wierszy w przód.

## Dane i migracja

Migracja `20261220100000_nawyki_data_design.sql` z testem pgTAP. Dokłada kolumny i tabelę, podmienia jedną funkcję i nie usuwa danych; stary kod działa po niej bez zmian. Mejson puszcza ją przed scaleniem.

- `habits.icon text not null default 'act'` (10 kluczy z makiety) i `habits.color text not null default 'szalwia'` (5 kluczy), oba z `check`.
- Nowa tabela `habit_blocks` (`habit_id`, `user_id`, `block_id`, `valid_from`, `valid_to null`, klucz `habit_id, valid_from`), kasowana razem z nawykiem i z blokiem, z RLS: własne wiersze, własny nawyk i własny blok. Dochodzi do eksportu danych.
- `sleep_logs.wakeups smallint null`, `check` 0–9; `null` = nie podano (stare wpisy).
- `split_block_series` przy edycji „ten i następne” zamyka powiązanie dzień przed zmianą i otwiera je na nowej serii. Przy usunięciu „ten i następne” powiązania nie rusza, bo seria i tak się kończy.
- Wyzwalacz na `blocks`: gdy seria staje się blokiem jednorazowym, powiązania znikają (także na ścieżkach, które omijają `split_block_series`). Nowy blok jednorazowy po podziale też ich nie dostaje.

Tagi snu w bazie zostają. Zmieniają się tylko podpisy („Kawa po 16” → „Kawa po 16:00”, „Trening” → „Trening wieczorem”) i dochodzi „Późny posiłek”.

## Nawyk w bloku — reguły

1. Do wyboru są powtarzalne bloki, które jeszcze trwają, posortowane po godzinie. Gdy ich nie ma, okno mówi o tym i prowadzi do Kalendarza. Gdy blok nie obejmuje wszystkich dni nawyku, podpis to wyjaśnia; w pozostałe dni nawyk jest tylko na liście. Gdy seria się skończyła, nawyk jest „osobno na liście”. Zmiana bloku działa od dziś, przeszłość zostaje.
2. Nawyk pojawia się w wystąpieniu, które wypada w dniu z jego harmonogramu i w zakresie powiązania (liczy się dzień wyświetlany, nie oryginalny). Gdy przeniesione wystąpienie trafi na dzień, który ma już własne, nawyk jest tylko w tym własnym. „X razy w tygodniu” znika z dzisiejszego i przyszłych wystąpień po spełnieniu celu tygodnia; minione się nie zmieniają.
3. **Jeden stan:** odhaczenie zapisuje `setHabitCheck` na dzień wystąpienia, także w bloku z wczoraj. Ekran liczy pozycje z nawyków i odhaczeń, nie z listy zadań, więc tabela, oś, blok i postęp zmieniają się razem od razu. Dni z przyszłości są zablokowane. Nawyk ilościowy otwiera okienko ilości.
4. **Dwa liczniki.** Wyświetlany postęp („2/3”) liczy zadania i nawyki. Okna „Przenieś” i „Zakończ” oraz podpowiedź „przenieś resztę” liczą tylko prawdziwe zadania, bo tylko je da się przenieść. W „Zakończ” nawyk można odhaczyć, ale nie przenieść ani usunąć. Rutyna kończy się sama, gdy odhaczone są i zadania, i nawyki.
5. **Status bloku nie zmienia nawyku.** „Zrobione”, „Pomiń” i „Podsumuj dzień” go nie odhaczają.
6. W bloku nawyk nie ma ×, tylko link do szczegółów. Na Dziś znika jego osobny wiersz w „Przebiegu dnia”, ale tylko wtedy, gdy naprawdę widać go w bloku. W tabeli „Nawyki” zostaje.
7. Archiwizacja chowa go z bloku, przywrócenie oddaje. Usunięcie bloku przywraca „osobno na liście”.

## Limit 5 na Dziś

Pilnują go akcje serwera przy dodaniu i przy zmianie przełącznika z wyłączonego na włączony (liczą się aktywne nawyki z „Pokazuj na ekranie Dziś”). Okno blokuje przełącznik i wyjaśnia dlaczego, także otwarte z Dziś i ze szczegółów. Szybkie dodawanie i „Przywróć” na ekranie archiwum przy pełnej liście zapisują nawyk bez pokazywania na Dziś i mówią o tym w toaście. Konto, które ma już więcej niż 5, niczego nie traci, a „Cofnij” po archiwizacji zawsze oddaje nawyk w poprzednim stanie.

## Zachowania, których makieta nie rozstrzyga (decyzje Claude)

1. **Zakres 7/14/30 dni** zmienia średni sen i wykres snu, jak w skrypcie makiety. Reszta ma stałe okresy w podpisach. Koszt: mały.
2. **Ostatnia noc** to wpis z dzisiejszą datą pobudki. Bez niego odczyt pokazuje „—”, a karta „Zapisz sen”; dotąd była tam starsza noc. Koszt: jeden warunek.
3. **Najsłabszy nawyk:** najniższa skuteczność z 30 dni wśród nawyków z co najmniej 7 dniami z planu. Koszt: jedna stała.
4. **Ten tydzień:** odsetek odhaczonych od początku tygodnia do dziś, porównany z tymi samymi dniami poprzedniego. Spadek pokazujemy dopiero, gdy dzisiejszy plan jest odhaczony, bo niepełny dzień zaniża wynik. Bez danych nie ma znaczka. Koszt: jeden warunek.
5. **Najdłuższa seria** na pulpicie to najdłuższa trwająca (tak mówi dymek), w szczegółach rekord. Tygodnie porównujemy jako 7 dni. Koszt: mały.
6. **Wniosek** porównuje sen po wieczorach z odhaczonym nawykiem i bez niego, z 30 nocy; bierze nawyk z największą różnicą na plus. Próg: 10 nocy z wpisem, po 3 w każdej grupie i co najmniej 10 min różnicy. Poniżej progu: „zbieramy dane 6/10” albo „brak wyraźnego związku”. Koszt: trzy stałe.
7. **„Przypomnij o 22:30”** ustawia stałe przypomnienie tego nawyku na 30 min przed porą snu z profilu, z „Cofnij”. Gdy powiadomienia o nawykach są wyłączone, toast prowadzi do Ustawień. Koszt: mały.
8. **Historia:** „Wszystkie” i trzy nawyki (najpierw przypięte), pozostałe pod „Więcej”. Koszt: kosmetyka.
9. **Wpis snu** ma trzy ostatnie noce jak w makiecie. Starszą noc, także bez wpisu, otwiera klik w jej słupek na wykresie; zastępuje to wybór daty z 60 dni. Zmiana nocy wczytuje jej zapisany wpis (skrypt makiety tego nie robi i nadpisałby go pustym). „Nowy wpis” otwiera najnowszą noc bez wpisu, a gdy wszystkie trzy są zapisane, edycję ostatniej. Noc starsza niż 30 dni nie ma wejścia. Koszt: jedno pole daty.
10. **Usuwanie z tabeli** bez pytania, z 5 s na „Cofnij” (wzór z Kalendarza). Zamknięcie karty w tym czasie usuwa. Ze szczegółów i z archiwum zawsze z oknem. Koszt: jedno okno.
11. **„Cofnij”** działa też po dodaniu i edycji nawyku, po zapisie snu i po usunięciu notatki. Przywraca dokładnie poprzedni stan: poprzedni wpis snu (albo jego brak), powiązanie z blokiem z tą samą datą i częściową ilość. Koszt: brak.
12. **Przypadkowo nowy nawyk z archiwum:** gdy nazwa jest taka sama jak w archiwum, okno proponuje przywrócenie. Porównanie bez wielkości liter. Koszt: brak.
13. **„Pominięte”** w szczegółach to miniony dzień z planu bez odhaczenia, liczony jak dotąd; nie ma osobnego zapisu. Przy „X razy w tygodniu” dzień jest „niezrobiony”. Koszt: brak.
14. **Notatki** dodaje się do wybranego dnia, jedną na dzień. Każdą można usunąć. Dni, które mają już kilka, pokazują wszystkie. Koszt: brak.
15. **Obecne nawyki** dostają ikonę „Ruch” i kolor „Szałwia”; zmienia się je w oknie. Archiwum pokazuje inicjały na kolorze, jak w makiecie. Koszt: jednorazowe ustawienie ikon.
16. **Pusty stan** znika po pierwszym nawyku albo wpisie snu i od razu widać pełny ekran. W makiecie zostaje z listą dodanych. Koszt: jeden ekran przejściowy.
17. **Zakres w szczegółach** (7 dni / 30 dni / od początku) zmienia tylko skuteczność, jak w makiecie. Koszt: brak.
18. **Dni tygodnia i godziny** w formacie z profilu (początek tygodnia, 12/24 h), choć makieta ma tylko pn i 24 h. Koszt: brak.

## Pułapki w obecnym kodzie

- **Częściowa ilość:** lista, szczegóły i Kalendarz znają dziś tylko dzisiejszy postęp (albo same daty). Klik w miniony dzień z zapisanym „1,5 z 2 l” pokazałby 0 i nadpisał wynik, więc ilości wczytujemy dla wszystkich dni, które da się kliknąć.
- **Szybki wpis snu** („sen 23:30–7:00”) składa cały wpis od nowa i skasowałby liczbę pobudek; musi ją przekazać dalej. Pola pominięte w edycji nawyku (ikona, kolor, blok) zostają bez zmian.
- **Akcje:** `addHabitNote` zapisuje zawsze dzisiejszą datę; brakuje usuwania notatki i wpisu snu.
- **Odświeżanie:** akcje nawyków nie odświeżają `/kalendarz`, a akcje kalendarza `/dzis` i `/nawyki`.

## Animacje

Z makiet: wejście paneli, odbicie kwadratu i pola, przesuwanie liczb, wzrost słupków, rośnięcie paska snu i kropek na osi, łuk w oknie snu. `prefers-reduced-motion` je wyłącza.

## Testy i sprawdzenie

- Stare testy ekranów nawyków usuwamy. Nowe sprawdzają zachowania: „Cofnij” po usunięciu, klik w miniony dzień, limit 5, walidację okien, wspólny stan z blokiem.
- Testy logiki: odczyt, wniosek, pozycje w bloku (przeniesione wystąpienie, dwa w jednym dniu, X/tydz., zakres dat, archiwum), dwa liczniki. Akcje: limit 5, notatka do dnia, cudzy blok, „Cofnij” po edycji i po śnie.
- pgTAP: kolumny i ograniczenia, RLS `habit_blocks` i cudzy blok, `split_block_series` od przyszłej daty (edycja i usunięcie), zmiana serii w blok jednorazowy, usunięcie bloku.
- e2e: poprawione selektory i jeden nowy test: nawyk w bloku odhaczony w Kalendarzu jest odhaczony w Nawykach.
- Wygląd: zrzuty 1440 px obok makiet na tymczasowej stronie `src/app/dev/…`, usuwanej przed commitem.

## Wdrożenie

Zielone CI → Mejson puszcza `pnpm exec supabase db push --remote` → sprawdzenie listy migracji na produkcji → „scal do main”. Nowy kod nie działa na starej bazie, więc tej kolejności nie można odwrócić.
