# Ustawienia i Kosz wg „Rhytm Data Design”

Makiety: `CMSettings` (i `…Account`, `…Plan`, `…PlanPro`, `…Notifications`, `…Calendar`, `…Vault`), `CMTrash`, `CMTrashEmpty`. Pliki w repo są takie same jak na kanwie (SHA-256, 16.12). Komentarzy do tych ekranów na kanwie nie ma.

## Po co

Ostatnie ekrany aplikacji w starym wyglądzie. Przy okazji wchodzą rzeczy odłożone do tej sekcji: limity Free, nowe powiadomienia i karta „Cele”.

## Odpowiedzi Mejsona (16.12)

1. **Plan Free:** teraz ceny 19 zł / 190 zł i limity z kanwy, pilnowane w bazie. Wybór 3 modułów i kredyty AI to osobny pakiet.
2. **Co się liczy:** w Pieniądzach 15 subskrypcji, w Odżywianiu 20 przepisów. Transakcje, import i plan posiłków bez limitu.
3. **Powiadomienia:** cały zestaw z kanwy, do tego płatność za rezerwację i pora snu. Rekordy, serie i odnowione subskrypcje zostają.
4. **Kosz:** trafiają do niego też nawyki, bloki i transakcje.
5. **Stare limity:** 10 nawyków i 3 szablony treningów zostają i są na liście (razem 9 wierszy).
6. **Wygląd i region:** wszystkie wiersze z kanwy; motyw, język i format daty nieaktywne z dopiskiem „wkrótce”.
7. **E-mail:** bez wysyłki i bez wiersza „E-mail”. Podsumowanie tygodnia idzie pushem i do dzwonka.
8. **„Przejdź na Pro”:** okno z okresem i ceną, zamiast metod płatności „Płatności będą dostępne wkrótce”.

## Wcześniejsze decyzje, które zostają

- Bez „Godziny siatki” (2.12, 11.12): siatka ma całą dobę.
- Pytanie „Jak poszło?” i wieczorne podsumowanie włącza się w Ustawieniach → Kalendarz; powiadomienia o nich mają osobne przełączniki.
- „Pytaj o hasło przy podglądzie” wyłącza się dopiero po podaniu hasła głównego.

## Podejścia

| Temat | Wybrane | Odrzucone |
|---|---|---|
| Kosz nawyków i bloków | Migawka w `trash_items`, wiersz znika z tabel. Bloki używają istniejących `block_snapshot` i `restore_blocks`. | Kolumna `deleted_at`: trzeba by dopisać warunek w dziesiątkach odczytów i w funkcjach crona; pominięty pokazałby usunięty blok. |
| Nowe powiadomienia | Osobna funkcja `add_module_notifications(p_now)` dopisuje je do `notifications`, a istniejący cron wysyła je jak rekordy i serie. | Dopisanie wszystkiego do `claim_due_notifications` (ponad 400 linii SQL). |
| Autozapis | Jeden zapis częściowy na zmianę (`saveGoals`, `saveProfile` z samym zmienionym polem). | Wysyłanie całej karty: dwie karty nadpisywałyby sobie pola. |

## Ekran Ustawień

- Okruszki „rhytm / Ustawienia / sekcja”; po prawej znacznik „Autozapis włączony” → „Zapisuję…” → „Zapisano · przed chwilą”, przy błędzie „Nie zapisano”.
- Nagłówek `:: 01`, tytuł „Ustawienia / ogólne”, zakładki mono z ikonami i odznaką planu. Adresy `/ustawienia/<zakladka>` bez zmian.
- Sekcja: opis po lewej (260 px), panel po prawej, kreska między sekcjami. Treść na całą szerokość okna.
- Znika „Zapisz / Cofnij”. Pola tekstowe zapisują się chwilę po wpisaniu, gdy są poprawne; błąd zostaje przy polu. Zmiana w trakcie zapisu nie ginie przy wyjściu z ekranu.

**Ogólne.** Profil; Cele (sen, pora snu, treningi, nauka, kcal i cel, makro, początek tygodnia); Twój sport; Wygląd i region; Kosz z liczbą i najbliższym terminem. Cel kilometrów biegu i sesji innych sportów ustawia się w wierszu sportu, bo kanwa pokazuje tam cel, ale nie daje miejsca na zmianę.

**Konto.** E-mail, hasło (okno zamiast formularza), sesje, eksport, usunięcie konta (okno z USUŃ). Wariant Google bez zmian w działaniu.

**Plan.** Free: plan, 9 limitów z paskami, porównanie z przełącznikiem okresu i samym przyciskiem „Przejdź na Pro · cena”, metoda płatności, faktury. Pro: plan, wykorzystanie bez limitów, metoda płatności i faktury puste. Nie ma „Anuluj subskrypcję” ani zmiany okresu, bo nikt jeszcze nie płaci. „Historia statystyk”, „Import z Garmin i Amazfit” i „Plany od trenera” mają dopisek „wkrótce”.

**Powiadomienia.** Kanały (push, cicha noc, test), Rodzaje pogrupowane modułami z licznikami, godziny nawyków, urządzenia.

**Kalendarz.** Widok, potwierdzanie, kategorie z dodawaniem w wierszu. Dochodzi długość 45 min.

**Sejf.** Pasek stanu, blokada i schowek (lista 1, 5, 15, 30 min; zapisana 1 h zostaje na liście), hasło główne w oknie, reset.

## Limity Free

| Rodzaj | Co liczy | Limit |
|---|---|---|
| `subscriptions` | subskrypcje poza Koszem | 15 |
| `learn` | książki „chcę” i „czytam” oraz nieukończone kursy | 10 |
| `projects` | projekty poza „Zrobiony” | 8 |
| `passwords` | wpisy w sejfie | 25 |
| `recipes` | przepisy | 20 |
| `trips` | wyjazdy, które się nie skończyły | 3 |
| `pages` | bazy danych | 3 |
| `habits` | aktywne nawyki | 10 |
| `templates` | szablony treningów | 3 |

- Limit blokuje tylko dodanie kolejnej pozycji, także powrót z Kosza, z archiwum albo ze stanu ukończonego. Nikt niczego nie traci.
- Przeniesienie danych ze starych tabel (Nauka, Projekty) nie trafia na limit.
- Każde dodanie ponad limit otwiera wspólne okno planu.

## Powiadomienia

Godziny w strefie profilu. Każde trafia na listę pod dzwonkiem, a pushem, gdy urządzenie jest włączone i nie trwa cicha noc.

| Rodzaj | Kiedy | Domyślnie |
|---|---|---|
| Plan dnia rano `today` | 7:30: bloki, nawyki, posiłki; pusty dzień nic nie wysyła | wł. |
| Podsumowanie dnia `summary` | o godzinie z Ustawień → Kalendarz, gdy tam włączone i był blok | wył. |
| Jak poszło? `ask` | po końcu bloku bez decyzji, gdy pytanie jest włączone | wł. |
| Podsumowanie tygodnia `week` | niedziela 19:00: czas, dystans, kcal; bez treningów nic | wył. |
| Przekroczony limit `limit` | gdy wydatki kategorii przekroczą limit miesiąca, raz na miesiąc | wł. |
| Zagrożony projekt `risk` | 9:00, gdy projekt wchodzi w „Zagrożony” albo „Po terminie”; najwyżej raz na 7 dni | wł. |
| Posiłek `meal` | godzinę po porze posiłku z planu, gdy nieodhaczony | wł. |
| Wylot `flight` | 3 h przed | wł. |
| Check-in `checkin` | 24 h przed | wł. |
| Płatność za rezerwację `payment` | dzień przed terminem, 9:00 | wł. |
| Pora snu `bedtime` | o porze snu z Celów | wył. |

Pora snu jest domyślnie wyłączona, bo zaczęłaby przychodzić każdemu bez pytania.

## Kosz

- Odczyt (6 liczb z dymkami), zakładki modułów z licznikami, szukanie, tabela od najszybciej znikających, pasek „znika za”.
- „Przywróć” z „Cofnij” tam, gdzie moduł to umie; „Usuń na zawsze” po pytaniu; „Opróżnij kosz” po wpisaniu OPRÓŻNIJ.
- Zostają wszystkie dzisiejsze grupy, razem z bazami danych i podstronami. Dochodzą: nawyk, blok, transakcja. Subskrypcje i hasła mają własny moduł zamiast „Strony”.
- „Przywrócone” liczy zdarzenia z tego miesiąca (tabela `trash_restores`).
- Cofnięte dodanie (toast „Cofnij” po utworzeniu) nie trafia do Kosza.
- Usunięcie jednego dnia z serii i „to i następne” ma tylko „Cofnij”, jak dziś.

## Poza zakresem

Wybór 3 modułów, kredyty AI, prawdziwe płatności, wysyłka e-maili, ciemny motyw, języki, format daty, telefon.

## Wdrożenie

Jedna migracja `20261230100000_ustawienia_kosz`. Nie usuwa danych. Kolejność: migracja, potem scalenie (kod czyta nowe kolumny i tabele).
