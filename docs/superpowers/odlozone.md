# Odłożone drobne uwagi

Lista skrócona 17.12: wpisy sprzed 11.12 dotyczyły głównie telefonu i ekranów sprzed redesignu. Pełna dawna lista jest w historii gita (`git show 7b154691:docs/superpowers/odlozone.md`). Nowe sekcje dopisuj na dole.

## Osobne decyzje

- **CSP bez nonce** (działa od PR 198): skrypty mają nadal `unsafe-inline`, bo nonce wymaga renderowania każdej strony osobno, a tego nie robi `cacheComponents`.
- **Nieużywane kolumny**, usunięcie kasuje dane, więc tylko po zgodzie Mejsona: `study_field`, `referral_source`, `referral_other`, `roles`, `calendar_from_hour`, `calendar_to_hour` i `notification_settings.weekly_summary`.

## Ze starszych wpisów, nadal aktualne

- Eksport danych powstaje w pamięci (limit wywołań już jest).
- Zamknięcie karty w ciągu 5 s od usunięcia bloku wysyła zapis od razu, ale bez `keepalive`, więc przeglądarka może go przerwać i blok wróci (`use-deferred-delete.ts`).
- Polityka prywatności to jeszcze zaślepka; w treści uwzględnić zgłoszenia (`feedback`) i powiadomienia.
- Przypomnienie oznaczone jako wysłane przepada bez ponowienia, gdy trasa na Vercelu zwróci błąd.
- Statusy bloków na Dziś czytane są bez stronicowania, do 1000 wierszy (`load-today.ts`).
- `src/components/ui` (m.in. `sidebar`, `number-ticker`, `progress`) ma lokalne poprawki ze znacznikiem `// rhytm:`; ponowna instalacja z rejestru je cofnie.
- e2e: krok Supabase w CI czasem pada na limicie pobrań albo na sieci Dockera; pomaga ponowienie.

## Dziś wg Rhytm Data Design (11.12, `feat/dzis-data-design`)

- `finishBlock`/`undoFinishBlock` bez atomowości (rollback statusu jest); `undoFinishBlock` bez filtra `block_id` celu; `restoreOccurrence` nie sprawdza błędu `delete` starego klucza.
- N+1 w `insertFromTemplate` (do 50 wywołań).
- Przyciski nazw bez akcji (sen, blok bez zadań); podwójny przycisk nawyku (checkbox i nazwa).
- Błędy akcji pokazują ogólny toast zamiast komunikatu akcji (`applyOptimistic`).
- Brak „{km} w trakcie” na karcie Bieg i średniej z 4 tygodni w dymku „Czas w blokach”; karta „Bloki dziś” wlicza wczorajsze do „do potwierdzenia”.
- `dayCounts` bez osobnego testu na bloku sprzed 3 dni; wcięcie JSX przy `FreeDayBanner`.
- „Z szablonu dnia” przy różnej strefie źródłowego bloku i profilu.

## Dziś część B (11.12, `feat/dzis-czesc-b`)

- Pasek: błąd historii daje serię 0 zamiast braku płomienia; drugie zapytanie o historię sekwencyjne (można równolegle); fallback dnia w UTC przy błędzie `loadSidebar`.
- Pasek: wyścig nadpisań przy szybkim odhaczeniu dwóch nawyków; brak „tyg.” przy serii tygodniowej; mylny komentarz w `load-sidebar.test.ts:144`.
- Powiadomienia: „Oznacz wszystkie” jako zwykły button; długie klasy `TabsList` (wariant w `tabs.tsx`); brak testu powrotu do „Wszystkie”.
- Pomoc: kolory osi czasu „Co nowego” na sztywno; skróty jako jeden `Kbd` zamiast osobnych klawiszy.
- Szybkie dodawanie: pełny formularz na Dziś przez `router.push`; słaby test „jedno okno”; Ctrl ⇧ K na 404 bez sesji; brak testu błędu ładowania przy ponownym otwarciu.
- Ctrl K: dwa komunikaty naraz (błąd szukania + brak wyników).
- Ctrl K: kontekst wszystko-albo-nic (`allSettled`); brak limitu stron; duplikat Subskrypcji przy nieprzejętej stronie; data snu z zegara przeglądarki.
- Ponów: brak asercji „jeden wpis statusu po Ponów”; brak testu odmontowania; `zakonczBlok` po Ponów z domknięcia ze starymi danymi.
- 500: synchroniczny wyjątek z `retry` zostawia „Sprawdzam…”; `global-error` bez `dmSans.variable` (sprawdzić czcionkę nagłówka).

## Kalendarz K1 (11.12, `feat/kalendarz-k1`)

- Wspólne id toastu przeciągnięcia i edycji bloku (konwencja z `BlockDialog`).
- Zmiana tygodnia nie animuje wejścia bloków (animacja tylko po montażu siatki).
- Brak wskaźnika ładowania między „Niezrobione” a oknem przeniesienia.
- Hoverowy „+” w komórce miesiąca zasłania licznik „3/4” (jak w makiecie).
- Agenda bez odznaki tygodnia.
- Ok. 10 zapytań przy otwarciu okna bloku (`loadBlockInsight` liczy cały wniosek z 28 dni) — węższe zapytanie.
- „Ponów” w toastach Kalendarza (`useCalendarStore` bez ponowienia).

## Niestabilny e2e nawyku (11.12, `feat/e2e-nawyk-dzis`)

- `shell.spec.ts:78` padł raz na 4 powtórzenia: Ctrl+\ naciśnięte zaraz po odświeżeniu nic nie zrobiło. Prawdopodobnie skrót wysłany przed hydratacją (niesprawdzone); podobny test Ctrl+Shift+K w `today.spec.ts` ponawia skrót do skutku.

## Sport (12.12, `feat/sport-data-design`)

- Powiadomienie o 8:00 może objąć szkic wpisu z tego samego dnia.
- Wąskie okno przy kasowaniu pustego szkicu w drugiej karcie oraz w `switchDraftTemplate` i `cancelGymLog` (sprawdzenie, potem kasowanie): seria wpisana w tej chwili przepadnie; funkcja w bazie, gdy to się zdarzy.
- Podwójny klik w „niezrobiony” nadpisałby powód na serwerze (ekran blokuje przycisk).
- Ponowienie „Zapisz jako szablon” po zerwanym połączeniu może dać drugi szablon.
- Ponowne dodanie ćwiczenia w 6 s po usunięciu jego ostatniej serii, gdy dodanie nowej się nie uda.
- „Anuluj” planu bez szablonu i bez wpisanych serii nie ostrzega o usuniętych ćwiczeniach.
- „Anuluj” na skopiowanym treningu odtwarza ćwiczenia z szablonu, nie z kopii.
- Pusty szkic użyty ponownie po edycji szablonu ma jeszcze stare ćwiczenia (`openGymLog`).
- Kolory na sztywno w siatkach Kalendarza; podwójny komparator kolejki w `sport-side`.
- Statystyki biegu: podpisy osi i słupków cyframi mono zamiast Inter z makiety; karta odczytu niższa o 6 px.

## Nawyki i sen (12.12, `feat/nawyki-data-design`)

- `setHabitArchived`: gdy nawyk ma wersję harmonogramu z wczoraj i z dziś, archiwizacja nadpisuje wczorajszą dzisiejszą. Poprzedni stan oddaje tylko „Cofnij”.
- `setHabitArchived`: zwykłe „Przywróć” w dniu archiwizacji zostawia dzisiejszą wersję harmonogramu z wczorajszą datą.
- Edycja nawyku to kilka zapisów bez transakcji: po częściowym błędzie i ponowieniu „Cofnij” oddaje stan w połowie zmieniony.
- Limit 5 nawyków na Dziś nie jest atomowy: dwa zapisy naraz mogą dać 6.
- Okno nawyku otwarte z Dziś nie proponuje serii bloków, która zaczyna się po wczytanym zakresie dni. W Nawykach ją widać.
- Zapytania o harmonogramy i powiązania na liście nawyków nie są stronicowane (limit 1000 wierszy). Harmonogramy idą od najstarszych, więc po przekroczeniu limitu pierwsze wypadną najnowsze wersje. Szczegóły mają już osobne zapytanie.
- Trzy drobne różnice od makiety: strzałka dymka w odczycie jest na środku, kwadraty „Ostatnie 7 dni” są ok. 2,5 px niżej, zakładki historii ucinają długie nazwy.
- `CMHabitDetail` (makieta): najechanie na słupek tygodnia psuje ekran makiety; dymek odtworzony ze stylów.
- Licznik przy „Przypięte nawyki” w pasku bocznym liczy każdy nawyk, który da się dziś odhaczyć; główny licznik pomija te ze spełnionym celem tygodnia.
- Pasek boczny: odhaczenie częściowej ilości i ponowne kliknięcie (zamiast „Cofnij”) kończy na 0.

## Pieniądze (12.12, `feat/pieniadze-data-design`)

- Transakcja dodana w drugiej karcie w chwili usuwania jej konta albo kategorii zostaje przy ukrytym koncie lub kategorii.
- „Cofnij” pierwszego z dwóch usunięć kategorii (A → B, potem B → C) przywraca A pustą; transakcje zostają w C.
- Wyciąg: dwa naprawdę równoczesne zapisy tego samego podglądu mogą zdublować import (baza nie ma na to ograniczenia).
- Wyciąg: okno otwarte od wczoraj nie porówna wierszy z odnowieniem zapisanym dziś.
- Wyciąg: „01/02/2026” to zawsze 1 lutego; plik z datami amerykańskimi zamieni dzień z miesiącem.
- Wyciąg: osobne kolumny „Obciążenia” i „Uznania” oraz pliki bez wiersza nagłówka.
- Gdy odnowienia były kiedyś ukryte w menu starej tabeli, teksty na liście subskrypcji wspominają o przypomnieniu, dopóki użytkownik nie włączy przełącznika.
- `FormDialog` i `ConfirmDialog` (stare okna): klik w komunikat nadal je zamyka; nowe okna już nie.
- Niskie okno przeglądarki (poniżej ok. 790 px): komunikat po „+ Nowa” przez 6 s zasłania stopkę okna transakcji.
- Podwójny klik w „Usuń” przy kategorii z transakcjami zamyka okno bez usuwania.
- Subskrypcje: kwoty rzędu miliona nachodzą na siebie w tabeli przy oknie ok. 1280 px.
- Przejście między miesiącami na produkcyjnym buildzie (mignięcie nagłówka) sprawdzone tylko na serwerze dev.

## Nauka (13.12, `feat/nauka-data-design`)

- Grupa „Gatunek” w oknie książki ma `display: contents`; niektóre czytniki mogą przez to pominąć jej nazwę.
- Stałe stylów `CHIP_OKNA`, `ETYKIETA` i `LINK` leżą w plikach okna gatunków i bocznej kolumny, a używa ich pięć innych plików.
- „Od kiedy” w formularzu bloków liczy się od godziny wczytania strony; po długim otwarciu może pokazać blok, który już się zaczął. Serwer liczy od bieżącej godziny.
- Edycja książki w chwili, gdy jej gatunek jest usunięty, zapisuje „Bez gatunku”; „Cofnij” usunięcia gatunku już jej nie przypisze.
- W logu serwera w CI powtarza się błąd `loadBlockInsight: cookies was called outside a request scope`. Był już na `main` przed tą gałęzią.
- `e2e/pages.spec.ts:86` przeszedł w CI dopiero przy ponowieniu.

## Projekty (13.12, `feat/projekty-data-design`)

Stałe bloki (rzadkie, nic nie ginie bez ostrzeżenia, chyba że napisano inaczej):
- Seria podzielona w Kalendarzu („To i następne”) ma dwa odcinki, a aplikacja zna jeden. Skrócenie terminu obetnie tylko późniejszy, a przy zmianie dni zadania projektu z pierwszego odcinka tracą blok bez komunikatu.
- Termin skrócony, gdy któreś z dalszych wystąpień było rozliczone z góry: dni między nowym terminem a tym wystąpieniem zostają odwołane, a późniejsze przedłużenie terminu nie wydłuża serii.
- Pytanie o bloki przy zakończeniu nie widzi przypiętej serii z Kalendarza, która zaczyna się za ponad 28 dni. Seria wtedy zostaje.
- Po wstrzymaniu z zostawionym wystąpieniem i wznowieniu, gdy nową serię usunięto w Kalendarzu, okno edycji pokaże to jedno wystąpienie jako włączony stały blok.
- „Cofnij” zmiany dni albo godziny kasuje zadania dopisane w międzyczasie do nowej serii. W Nauce jest tak samo.
- Dziennik nie ma wpisu o stałych blokach, gdy seria wraca po przedłużeniu minionego terminu albo gdy zabrakło na nią miejsca.
- „Termin wolny” może być na wyrost, gdy projekt zaczyna się za ponad 60 dni.

Reszta:
- Kalendarz: gdy zapis bloku się uda, a padnie poprawka jego zadań albo wyjątków, „Spróbuj ponownie” może przesunąć serię drugi raz. Istniało przed tą gałęzią.
- Wersję zadania sprawdza akcja, nie baza: zmiana z drugiej karty w ułamku sekundy między odczytem a zapisem może zostać nadpisana.
- Po cofnięciu odznaczenia zadania `tasks.done_at` to południe UTC dnia zrobienia. Aplikacja czyta dziś tylko `done`.
- „Przywróć” projektu i zadania w Koszu nie ma „Cofnij” (książki i kursy mają).
- Push o odnowieniu (SQL) czyta też ukryte dawne strony Projektów i Książek, jeśli ktoś dodał w nich kolumnę „Data odnowienia”.
- Podpisy na osi kamieni nachodzą na siebie, gdy kilka kamieni zaczyna się tego samego dnia. Kamienie wpisane nie po kolei nie są sortowane.
- Tablica zadań: po nieudanym zapisie karta wraca, ale fokus ginie.
- Nieznane id w `/kalendarz?projekt=` zostaje w adresie.
- `stronami` (odczyt po 1000 wierszy) leży w `learn/load-learn.ts`, a używają go też Projekty.
- Niestabilne e2e, które przechodzą przy ponowieniu: `pages.spec.ts` (trzy testy) i `shell.spec.ts:78`.

## Hasła (13–14.12, `feat/hasla-data-design`)

- Sesja wygasła w trakcie zapisu hasła: akcja przenosi na logowanie, a pełne przeładowanie strony kasuje szkic okna.
- Gdy sieć padnie po zapisie na serwerze, a przed odpowiedzią, ponowne „Dodaj do sejfu” utworzy drugi wpis. Tak samo w innych oknach.
- Próby hasła głównego bez sieci nie są liczone (decyzja 15 w dzienniku), więc offline można zgadywać bez limitu.
- Gdy szkicu nie da się odczytać, a „Pytaj o hasło przy podglądzie” jest włączone, okno z hasłem głównym może pojawić się dwa razy.
- Po zapisie wpisu raport liczy się dwa razy (raz od razu, raz po odświeżeniu z serwera).
- Pasek siły na karcie tworzenia sejfu liczy polskie litery jako symbole, a lista wymagań obok traktuje je jak litery. O przyjęciu hasła decyduje lista.
- Nazwa kategorii z samym tabulatorem: baza obcina tylko spacje, resztę obcina akcja.
- Wpisy czytane są po 1000; usunięcie w drugiej karcie dokładnie między stronami może pominąć jeden wpis do odświeżenia. Dotyczy tylko sejfów powyżej 1000 wpisów.
- „Cofnij” zmiany nazwy kategorii bierze starą nazwę osobnym odczytem przed zapisem. Zmiana z drugiej karty w tym ułamku sekundy da przy cofnięciu starszą nazwę.
- Konto, które założy stronę Haseł dokładnie w trakcie migracji, może zostać bez dwóch nowych kolumn. Naprawia to `select public.hasla_nowe_kolumny();`.
- Brakujące testy: cofnięcie usunięcia kategorii z cudzymi danymi i przy 100 kategoriach (pgTAP), pusty tekst przy zapisie ze sprawdzaniem (`strict`), reset sejfu w trakcie zmiany hasła głównego.

## Podróże (14.12, `feat/podroze-data-design`)

- Zmiana celu wyjazdu przy niedostępnej mapie zostawia stare współrzędne; kolejna edycja sama tego nie naprawi, dopóki nie zmieni się nazwa albo kraj.
- Wydatek dodany na Dziś u celu, gdy jest tam już jutro, ma datę ze strefy profilu i nie wchodzi do „dziś”.
- Limit wyszukiwania miejsc (30 na minutę) jest w pamięci procesu i nie obejmuje pytań przy zapisie wyjazdu.
- Dwa wyjazdy w to samo miejsce mają na mapie znaczniki jeden na drugim.
- „Pokaż na mapie” na karcie Dziś otwiera wyjazd bez zaznaczenia punktu.
- Rzeczy z listy do spakowania nie da się usunąć pojedynczo.
- Usunięcie trwającego wyjazdu i „Cofnij”: minione pominięte dni zostają zwykłymi odwołaniami.
- Po trwałym usunięciu rezerwacji jej zostawiona zapłata traci dopisek „(odwołane)”.
- Zmiana samych ćwiczeń szablonu (długości treningu) nie przelicza pominięć w dniu wylotu do następnego zapisu.
- Gdy Photon i Nominatim nie odpowiadają, zapis kliknięty zaraz po szukaniu czeka do ok. 8 s.

## Kanwa z 15.12: zmiany w gotowych sekcjach (decyzja Mejsona: po Stronach, osobne pull requesty)

- Tekst „5 stron” w materiałach publicznych (np. strona we Framerze) do sprawdzenia przez Mejsona po zmianie limitu na 3.
- Plan tygodnia w Odżywianiu: etykieta „kcal plan /” wystaje ok. 9 px ze swojej kolumny (tak było przed zmianą czytelności).

## Strony na wzór Notion, 2026-12-16 (PR 100)

- **Podstrona wycięta i wklejona na innej stronie** trafia do Kosza, a wklejony blok prowadzi do strony z Kosza. Da się ją przywrócić na dawne miejsce. Prawdziwe przeniesienie wymaga zmiany strony nadrzędnej w zapisie dokumentu.
- **Baza wycięta i wklejona na innej stronie** to kopia, a oryginał leży w Koszu 30 dni. Kopia ma nowe adresy wierszy, więc dawne linki do wierszy prowadzą do oryginału.
- **Plan Free z 3 bazami:** przeciągnięcie bazy ze strony wprost do otwartego wiersza trafia na limit, bo kopia powstaje przed usunięciem oryginału. Oryginał zostaje w Koszu.
- Kosz: powyżej 200 podstron w wierszach usuniętych baz reszta dostaje własne wpisy.

## Ustawienia i Kosz, 2026-12-16 (PR 104)

- Motyw, język i format daty są na ekranie nieaktywne („wkrótce”). Kanału e-mail i płatności nie ma.
- Kredyty AI w planie Pro (tak mówi strona): osobny pakiet.
- Przywrócenie z Kosza wyjazdu, projektu, punktu, rezerwacji i bazy danych nie ma „Cofnij”.
- Plan Free z 10 aktywnymi nawykami: zarchiwizowany nawyk usunięty z ekranu szczegółów nie wróci z Kosza, dopóki nie zwolni się miejsce, choć nie zwiększyłby liczby aktywnych.
- Blok i nawyk w nim usunięte kolejno, a przywrócone w odwrotnej kolejności (najpierw blok): wracają oba z historią, ale bez powiązania ze sobą.
- Powiadomienia z modułów co minutę przechodzą po wszystkich kontach i ich blokach. Wystarczy przy obecnej liczbie kont, przy tysiącach trzeba to podzielić.

## Logowanie i Onboarding, 2026-12-16 (PR 105)

- „Wczytaj z kalendarza” (Google, Outlook, iCloud) jest nieaktywne z „wkrótce”: osobny pakiet, wymaga weryfikacji aplikacji przez Google.
- Wyniki szukania z modułu spoza konta odpadają po wczytaniu, więc przy wielu trafieniach w usuniętym module reszty może być mniej niż zwykle.
- Nawyk wybrany wieczorem, przy układaniu jutra, jest do odhaczenia już dziś.
- Po przekroczeniu godziny ekran „Kod wygasł” liczy czas od wysłania w tej karcie; Supabase nie odróżnia złego kodu od wygasłego.

## Asystent, etap 1, 2026-12-19

- Wczytywanie danych do pytania nie ma limitu czasu. Przy głębokiej analizie na bardzo wolnej bazie funkcja mogłaby zostać zabita po opłaceniu modelu, a pytanie wróciłoby za darmo. Poprawka: błąd „source”, gdy wczytywanie trwa ponad 40 s.
- Gdy model zakończy się błędem po samym „myśleniu”, bez tekstu, zużyte tokeny nie są zapisywane przy zwrocie.
- Wolne miejsce małego źródła nie przechodzi na większe przy dzieleniu limitu danych.

## Asystent, etap 2, 2026-12-19

- „Przesuń bieg na jutro i skróć do 5 km”: zmienia się pierwsza rzecz, a o drugiej nikt nie mówi.
- Zmiana zrobiona ręcznie między sprawdzeniem konfliktu a samym cofnięciem (ułamek sekundy) nie jest zauważona.
- Nieudana zmiana też blokuje „Odpowiedz jeszcze raz”.
- Dzielenie serii od jej pierwszego dnia w Kalendarzu gubi statusy (stary błąd `changeOccurrence`, asystent go omija).
- Limit 100 zmian dziennie da się lekko przekroczyć równoległymi kliknięciami.

## Asystent, dane i braki, 2026-12-19

- „Przywróć zmianę” po częściowym cofnięciu karty „Uzupełnij” odmawia w całości, gdy jednej rzeczy już nie ma.
- Nazwa projektu brzmiąca jak moduł („Budżet domowy”) czasem niepotrzebnie dołącza Pieniądze.
- Dawne przesunięcia z okienka „Przenieś” mogą obejmować zmianę godziny w tym samym dniu.

## Asystent jako agent, 2026-12-19

- Blok o nazwie ogólnego słowa („Sen”) blokuje też ogólne podpowiedzi z tym słowem.
- Po odpowiedzi z wagą pytanie tylko o sport nie widzi tej odpowiedzi w historii.
- Parallel jest darmowy w trybie `fast` do 31.01.2027, potem 5 $ za 1000 wyszukiwań.

## Agent w każdym module, 2026-12-20

- Gdy serwer padnie dokładnie między dzieleniem serii a zapisem numeru nowego bloku, „Cofnij” go nie znajdzie i zostanie duplikat.
- Po cofnięciu zostają drobiazgi, jak przy „Cofnij” w samej aplikacji: produkt z bazy użyty pierwszy raz, kategoria „Kursy” albo „Projekty”, nowe ćwiczenie w bazie ćwiczeń.
- Bloki zadań i stałe bloki projektu agent dodaje bez sprawdzania, czy ten czas jest zajęty (aplikacja też na to pozwala).

## Asystent: po usunięciu starego kodu (20.12)

- W bazie zostały rzeczy, których kod już nie używa: funkcja `upgrade_assistant_request`, rodzaj `deep` w `assistant_limit` i `assistant_usage`, kolumna `assistant_messages.deep`. Do usunięcia w osobnej migracji, po tym jak nowy kod będzie na produkcji.

## Asystent, tryb „Zapytaj”, 2026-12-21

- Dymki `title` elementów, które pojawią się dopiero w trakcie trybu, nie są wyciszone.
- Skróty klawiatury ekranu (np. Delete na zaznaczonym bloku) działają także w trybie „Zapytaj”.
- Pasek trybu ma `role="status"`, a zawiera przycisk.
- Po utracie połączenia przy pierwszym pytaniu z dymka ponowne kliknięcie tego miejsca zaczyna nową rozmowę; dawna jest w Rozmowach.
- Odpowiedź odzyskana po utracie połączenia z kartą już zastosowaną nie odświeża ekranu (tak było wcześniej).
- Koszt tytułu dopisuje się po odpowiedzi (do 3 s), więc pytanie zadane w tym czasie jest sprawdzane bez ułamka centa.

## Asystent, powroty i pamięć, 2026-12-21

- Limit 50 zapamiętanych rzeczy pilnuje kod, więc dwa okna naraz mogą go przekroczyć o kilka.
- Nawyk usunięty do Kosza i przywrócony traci oznaczenie „nie wracaj do tego” i datę wznowienia.
- W odległej strefie czasowej dwa dni osoby mogą wypaść w jednym dniu warszawskim; druga karta jest wtedy bez sprawdzania danych.
- Każde otwarcie Dziś bez karty na ten dzień czyta z bazy czekające powroty i nawyki (bez modelu, więc bez kosztu).
- „Otwórz w nowej karcie” z menu przeglądarki na „Odpowiedz” zamyka kartę tylko wtedy, gdy rozmowa jest oznaczona jako nowa.
- Odświeżenie Dziś dokładnie w chwili przygotowywania karty może ją ukryć do następnego wejścia.

## Asystent, ułożone plany, 2026-12-21

- Na karcie treningu słupek tygodnia maleje po odznaczeniu siłowni wypadającej we własny dzień szablonu, choć ten trening i tak zostaje w planie.

## Rejestracja w trybie deweloperskim, 2026-12-22

- W `next dev` StrictMode uruchamia sprzątanie `CodeScreen` (`features/auth/register-form.tsx`) zaraz po pokazaniu, więc zamiast ekranu kodu wraca pusty formularz. Na produkcji tego nie ma.

## Makiety z 22.12 w aplikacji, 2026-12-22

- Blok nawyku: gdy status się zapisze, a nawyk nie, „Ponów” odhacza nawyk, ale „Cofnij” cofa wtedy tylko blok (`checkOwnHabit` w `today-view.tsx`).
- Licznik „Nawyki i sen” przez chwilę pokazuje „3/3” zamiast „3/4” po odhaczeniu nawyku tygodniowego ponad cel; poprawia się po odświeżeniu danych.

## Drobne zabezpieczenia, 2026-12-23

- Przed włączeniem płatności przejrzeć liczenie limitów planu Free: strony ze starych szablonów, kolejność blokady stron i subskrypcje po zamianie strony na moduł.
- Lista oczekujących nie ma Turnstile ani własnego limitu.
- Ważność kodu z maila ustawia się w panelu Supabase, nie w repo.
- Nazwy stron z linków mają limit na konto, bez limitu na jedną witrynę.

## Porządki, 2026-12-23

- Escape wciśnięty w tej samej chwili, w której pojawia się drugie okno, zamyka okno pod spodem razem z nim (Radix przepina obsługę klawisza po pokazaniu okna). To milisekundy, więc w użyciu nie powinno się zdarzyć.
- Zmiana szablonu treningu z ułożonego planu usuwa też ciężar wpisany ręcznie bez powtórzeń, bo wygląda tak samo jak ciężar z planu.

## Aplikacja na komputer, pakiet 1 (23.12, `feat/desktop-okno`)

- Brak menu pod prawym przyciskiem myszy (kopiuj, wklej) i podpowiedzi pisowni.
- Zamykanie Windows z niezapisaną zmianą: nie sprawdzono, czy ostatnie znaki zdążą się zapisać.
- Logowanie Google bez „Nie wylogowuj mnie”: po zamknięciu programu przed powrotem z przeglądarki trzeba zacząć od nowa (jest komunikat).
- Dwa kliknięcia „Kontynuuj z Google” i dokończenie starszej karty: logowanie się nie uda, trzeba kliknąć jeszcze raz. Naprawa wymaga identyfikatora próby w adresie powrotu.

## Aplikacja na komputer, pakiet 3 (23.12, `feat/desktop-zegar`)

- Skrót P na ekranie Sport nie działa, gdy w dokumencie jest ukryty formularz sejfu z `role="dialog"` (`sport-view.tsx`, warunek na otwarte okna). Znalezione w kodzie, nieodtworzone; w aplikacji sprawdzamy już tylko widoczne okna.

## Aplikacja na komputer, pakiet 4 (23.12, `feat/desktop-powiadomienia`)

- Kliknięcie starego powiadomienia w centrum powiadomień Windows po zamknięciu programu nie otworzy właściwego ekranu. Electron ma na to `Notification.handleActivation`.
- Strona wczytana ponownie po awarii przy zminimalizowanym oknie rusza dopiero po jego otwarciu, więc do tego czasu nie ma powiadomień.

## Aplikacja na komputer, pakiet 5 (23.12, `feat/desktop-aktualizacje`)

- Program otwarty w kilka sekund po „Zakończ”, gdy instaluje się nowa wersja, zostanie zamknięty przez instalator i nie wróci sam. Naprawa wymaga własnego makra `customCheckAppRunning`.

## Telefon, szkielet (24.12.2026)

- Pasek „Cofnij” na iPhonie nie jest widoczny nad asystentem. Naprawić przed pierwszym „Cofnij” w tym miejscu.
- Pierwszy wspólny plik z paczką, np. `zod`, wymaga wpisu w `paths` w `mobile/tsconfig.json`, inaczej typy nie przejdą w CI.

## Telefon, serwer (24.12.2026)

- Przycisk „Zaktualizuj” na iPhonie otwiera sam App Store. Po założeniu aplikacji w sklepie wpisać jej adres w `mobile/src/screens/update.tsx`, przed pierwszym podniesieniem najniższej wersji.
- `own-icons.ts` i `row-images.ts` czytają `getSession()`, które z tokenem jest puste. Dostosować, zanim ich funkcje trafią na listę telefonu.
- Odpowiedź asystenta zapisuje się tokenem z pytania. Telefon ma odświeżyć sesję przed pytaniem, gdy zostało jej mniej niż 3 minuty, inaczej gotowa odpowiedź przepadnie.
- Na `main` strona 404 pod `/icons/…`, `/landscape/…` i `/api/cron/…` przyjmuje Server Actions z ciasteczkiem bez bramek wieku i usuwania konta. Dotyczy tylko własnego konta. Dla tokenu zamknięte.

## Telefon, logowanie (24.12.2026)

- „Kontynuuj z Apple” i „Kontynuuj z Google” pokazują na razie komunikat, że to jeszcze nie działa. Podłączyć w pakiecie 30, przed sklepami.
- Link do nowego hasła otwiera się w przeglądarce, więc „Sprawdź skrzynkę” ma inne zakończenie niż plansza. Po pakiecie 30 (linki otwierają aplikację) przywrócić tekst z planszy.
- „Dokończ start w przeglądarce” (plansza 33) znika razem z pakietem 11, gdy start powstanie w telefonie.
- Plansza 28 (konto z planem Pro) czeka na płatności.

## Telefon, dane (24.12.2026)

- Zmiana zrobiona na innym urządzeniu w tych samych milisekundach co wysyłka z telefonu zostanie nadpisana (`save-change.ts`). Porównywać w bazie, gdyby to się zdarzało.
- Serwer porównuje stan, a nie wersję: gdy na komputerze ktoś odhaczył i cofnął to samo, telefon uzna, że nic się nie zmieniło, i zapisze swoje. Pełna ochrona wymaga daty zmiany w bazie (migracja).
- Każdy przycisk „Wyloguj” w telefonie ma iść przez `useSignOut()`, także ten w Ustawieniach (pakiet 14).
- Ekran z arkuszem musi zamykać arkusz przed pytaniem o wersję; pytanie czeka, aż żaden arkusz nie jest otwarty.

## Telefon, pakiet 5 (24.12)

- Kropka przy dzwonku na planszach „Dziś” czeka na powiadomienia (pakiet 12).

## Telefon, pakiet 6 (24.12)

- „Cofnij” po zapisaniu snu przywraca noc znaną telefonowi. Noc zapisana chwilę wcześniej na komputerze przepadnie. `saveSleepLog` mógłby zwracać poprzedni wpis.
- Odłożone posiłki w podsumowaniu dnia pamięta tylko otwarta aplikacja: po jej zamknięciu i otwarciu tego samego wieczoru pytanie wraca.

## Telefon, pakiet 7 (24.12)

- Lista w Kalendarzu kończy się po 16 tygodniach.
- Bez internetu widać tylko miesiące, które były już otwarte na tym telefonie.
- Wyszukiwarka szuka w pobranym zakresie (około trzech miesięcy) i mówi, w jakim.

## Telefon, pakiet 8 (24.12)

- Początek punktu wyjazdu da się w Kalendarzu zmienić tylko przeciągnięciem, więc z czytnikiem ekranu wcale. Zwykła edycja punktu przyjdzie z Podróżami (pakiet 25).
- Bloku i treningu nie da się przeciągnąć na dzień spoza widoku 3 dni. Do tego jest „Przenieś na inny termin”.

## Telefon, pakiet 12 (24.12)

- Serwer nie czyta potwierdzeń dostarczenia z Expo. Telefon z usuniętą aplikacją znika z listy dopiero, gdy Expo odrzuci jego adres przy wysyłce.
- „Zapytaj za godzinę” i „Przypomnij za 30 minut” wracają także wtedy, gdy w międzyczasie odhaczysz blok albo nawyk w aplikacji.

## Telefon, pakiet 15 (24.12)

- Kod błędu z telefonu pozwala połączyć zgłoszenia tego samego błędu, ale nie prowadzi do żadnego dziennika na serwerze, bo telefon nie wysyła błędów sam.
- Błąd samego szkieletu aplikacji (poza ekranami) nadal ją zamyka, bez ekranu z kodem.

## Telefon, pakiet 17 (24.12)

- Na Androidzie powiadomienie o końcu przerwy może się spóźnić w głębokim uśpieniu telefonu. Dokładny czas wymaga uprawnienia do dokładnych alarmów w `app.json` i nowego pliku APK.

## Telefon, pakiet 21 (25.12)

- Gdy ten sam kurs zmieni się w międzyczasie w webie, telefon mówi „Odśwież stronę”, a otwarty formularz trzeba zamknąć i wypełnić od nowa.
- Gdy zapis się udał, ale pobranie nowej kopii nie, formularz otwiera się ze starą. Tak samo jest w Pieniądzach.

## Telefon, pakiet 25b (25.12)

- Gdy dochodzi trasa po drogach, która wystaje poza widok, mapa sama wraca do całości i gubi przesunięcie palcem. Tak samo jest na webie.

## Telefon, pakiet 31 (25.12)

- Starsze iPhone'y z przyciskiem (SE) mają Touch ID, a sejf mówi u nich „Face ID”.

## Nowa marka w webie (26.12)

- Słońce przy rejestracji najpierw opada (noc → świt), a dopiero potem wschodzi, choć podpis mówi „Z każdym wypełnionym polem słońce jest wyżej”. Tak samo jest w makiecie (`scene.js`), więc zmiana musi objąć oba miejsca i czeka na decyzję Mejsona.
- Po kilku minutach na ekranie logowania dwie chmury mogą przeskoczyć, bo wszystkie zawijają się w tej samej chwili. Także w makiecie.
