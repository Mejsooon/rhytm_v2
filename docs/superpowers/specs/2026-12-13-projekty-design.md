# Projekty wg „Rhytm Data Design” — projekt

Data: 2026-12-13. Gałąź `feat/projekty-data-design`, jeden PR, jedna migracja `20261223100000_projekty.sql`.

## Po co

Kolejna sekcja redesignu webu (tylko laptop). Dziś Projekty to tabela z szablonu: nazwa, status, obszar, termin, repo. Nie widać, co w projekcie zostało do zrobienia ani czy zdążysz. Nowy moduł odpowiada na trzy pytania: co jest zagrożone, co robić dalej, ile czasu naprawdę idzie na projekt.

Makiety (`docs/design/mockups/`, kanwa z 13.12): `CMProjects` (+ `Board`, `Add`, `Blocks`, `Finish`, `Keep`, `Areas`), `CMProject` (+ `List`, `Task`, `Edit`), a w Kalendarzu `CMBlockProject` (pole w oknie bloku i odnośnik w dymku). Mejson dołożył pięć z nich w trakcie rozmowy. **Notatki przy planszach są wiążące razem z makietami**; ten dokument ich nie powtarza, tylko uzupełnia.

## Cele

1. **Portfel** (`/projekty`): odczyt, tabela i tablica projektów, oś czasu, „Wymaga uwagi”, terminy, czas w tygodniu, obszary.
2. **Strona projektu** (`/projekty/<id>`): odczyt, kamienie na osi, zadania (tablica i lista), czas z 6 tygodni, bloki, kondycja, dziennik.
3. **Okna:** dodawanie i edycja projektu, zadanie, obszary, zakończenie/wstrzymanie/usunięcie.
4. **Kalendarz i Dziś:** pole „Projekt” w oknie bloku, odnośnik w dymku, wspólne odhaczanie zadań.
5. **Dotychczasowe projekty** przechodzą bez utraty danych.

Poza zakresem: telefon, powiadomienie „Zagrożony projekt” i limit 8 projektów w planie Free (wejdą z sekcją Ustawienia, gdzie są ich makiety), terminy projektów w Kalendarzu (makieta Kalendarza ich nie pokazuje), import z GitHuba.

## Decyzje Mejsona (13.12)

- Stara tabela przechodzi jak Książki: pola standardowe, także z Kosza. Własne kolumny nie przechodzą; stara tabela zostaje w bazie i w eksporcie.
- Zadanie z blokiem odhacza się w obie strony: w projekcie oraz w Kalendarzu i na Dziś.
- Przypinanie bloków, plan bloków, tempo, zakończenie, los bloków i obszary: według nowych makiet i notatek.

## Podejścia

- **A. Własne tabele i jednorazowa kopia starych projektów (wybrane).** Ten sam układ co w Nauce, sprawdzony na produkcji: zapis i „Cofnij” jedną funkcją SQL, stara strona nietknięta.
- B. Projekty dalej w wierszach strony: bez kopiowania, ale zadań, kamieni, bloków i dziennika nie ma tam gdzie zapisać.
- C. Zadania projektu jako zadania Kalendarza: jedno źródło, ale zadanie Kalendarza nie istnieje bez bloku (ograniczenie w bazie od 24.11), a większość zadań projektu bloku nie ma.

## Dane i migracja

Tylko dokłada; stary kod działa po niej bez zmian. Tabele mają `user_id`, RLS „własne wiersze, własne powiązania”, granty i wchodzą do eksportu.

- **`project_settings`** (jeden wiersz): kategoria „Projekty” w Kalendarzu; wiersz oznacza też, że przejęcie już było.
- **`project_areas`**: nazwa do 30 znaków, bez powtórzeń (bez względu na wielkość liter), pozycja. Baza nie usunie obszaru, który ma projekty (także w Koszu), dopóki się ich nie przeniesie; usunięcie całego konta działa.
- **`projects`**: nazwa (do 120 znaków, jak tytuł bloku), obszar, stan (`plan`/`wip`/`hold`/`done`), start, termin, data oddania, `resumed_on` (dzień ostatniego wejścia w „W toku”), repo, opis, plan godzin (1–40), `plan_history` (od kiedy jaki plan), `block_plan` (zapamiętane dni i godzina stałego bloku), kolor, `source_row_id` (bez klucza obcego, jak w Nauce), `created_at`, `updated_at`, `deleted_at`. Data oddania tylko przy `done`; może być pusta (projekty przejęte).
- **`project_milestones`**: nazwa, od, do, pozycja.
- **`project_tasks`**: tytuł (do 200 znaków, jak zadanie w Kalendarzu), kamień (może być pusty), status, priorytet, termin, dzień zrobienia, notatka, `created_at`, `updated_at`, `deleted_at`. Wersja zadania (`updated_at`) zmienia się przy każdym zapisie, także z Kalendarza; wersji projektu to nie rusza.
- **`project_blocks`**: blok Kalendarza → projekt i **skąd blok pochodzi**: `series` (stały blok), `project` (inny dodany z projektu) albo `calendar` (przypięty w Kalendarzu). Blok ma najwyżej jeden projekt.
- **`project_log`**: dzień i tekst zdarzenia.
- **`tasks.project_task_id`**: zadanie na liście bloku, które jest zadaniem projektu (`on delete set null`). To jedyne powiązanie zadania z blokiem.
- **Zmieniane funkcje:** `split_block_series` (nowa seria dostaje też projekt i pochodzenie), `check_plan_limit` i `pages_plan_limit` (dawna strona Projektów nie zajmuje miejsca w limicie 5 stron), `purge_trash` (projekty i zadania po 30 dniach).
- **Wspólne funkcje bloków:** kończenie przyszłych bloków i ich odtwarzanie wychodzą z funkcji Nauki do wspólnych, działających na liście bloków. Migawka obejmuje teraz **powiązania z kursem i z projektem**, więc „Cofnij” w jednym module nie gubi drugiego, a nowa seria kursu przejmuje projekt starej. Przy odtwarzaniu zadania projektu wygrywa jego obecny stan, a powiązanie ze skasowanym zadaniem jest pomijane. Dotychczasowe testy pgTAP Nauki zostają bez zmian; dochodzą testy powiązań w obie strony.

## Przejęcie dotychczasowych projektów

1. Tak jak w Nauce: raz, przy pierwszym wejściu do aplikacji, pod blokadą, każda wartość czyszczona osobno (nazwa dłuższa niż limit zostaje cała, skraca się tylko tytuł bloku), błąd nie blokuje aplikacji i próba się powtarza. `source_row_id` pilnuje, żeby nic nie weszło dwa razy.
2. Statusy: „W toku” → W toku, „Do zrobienia” → Planowany, „Wstrzymane” → Wstrzymany, „Zrobione” → Zrobiony. Nieznany status → Planowany. Zmienioną nazwę kolumny statusu, obszaru, terminu i repo rozpoznajemy po jedynej kolumnie tego typu.
3. **Obszary:** na start Studia, Własne, Klient, Praca, a do tego każda inna opcja użyta w starej tabeli (nazwa skrócona do 30 znaków, powtórzenia scalone, „Wszystkie” zmienione na „Wszystkie (obszar)”). Brak obszaru → „Własne”.
4. Termin i repo przechodzą bez zmian; repo, które nie pasuje do walidacji okna, zostaje zapisane i nie blokuje późniejszej edycji innych pól.
5. Projekt „W toku” dostaje `resumed_on` = dzień przejęcia, więc po dopisaniu zadań jest przez tydzień „Za wcześnie”, a nie od razu „Zagrożony”; do tego czasu ma „—”. Zrobione nie mają daty oddania, więc nie wchodzą do „Oddane w roku”.
6. **Kosz:** usunięte wiersze przechodzą jako usunięte, z tą samą datą. Gdy w Koszu leży cała strona Projektów, jej wiersze trafiają tam pojedynczo.
7. Kod przestaje pokazywać starą stronę w pasku, katalogu, Ctrl K i Koszu; jej adres prowadzi do `/projekty`. Onboarding jej nie zakłada, a zaległe „Projects” w kolejce jest pomijane.

## Reguły

### Kondycja i postęp

1. **Okno tempa:** `od` = późniejszy z dni: start i `resumed_on`. Wiek = dni od `od` do dziś. Długość okna = wiek, najmniej 1, najwięcej 14 dni (bez żadnej z dat: 14). Liczą się zadania zrobione od początku okna, także dziś. Tempo = liczba × 7 / długość okna.
2. Kolejność ocen: Zrobiony → „Oddany” (z wynikiem, gdy coś pominięto); Wstrzymany, Planowany, bez terminu albo bez zadań → „—”; wszystko zrobione → „Gotowy”; termin minął → „Po terminie”; wiek poniżej 7 dni → „Za wcześnie”; prognoza co najmniej 3 dni przed terminem → „Na czas”; reszta, także tempo zero → „Zagrożony”.
3. Jedna funkcja liczy kondycję dla portfela i strony projektu.
4. „Zadania w tygodniu”: zrobione w tym tygodniu z (zrobione + otwarte z terminem do końca tygodnia, razem z zaległymi). Tydzień zaczyna się jak w ustawieniach profilu.
5. „Bieżący kamień” to pierwszy niezrobiony: ma otwarte zadania albo jest pusty i jeszcze się nie skończył. Kamień ze wszystkimi zadaniami zrobionymi jest pomijany, jak w makiecie.

### Projekt i zadania

6. Start, termin i kamienie są opcjonalne w obu oknach. „Zacznij teraz” przy starcie w przyszłości przestawia start na dziś. Bez dat projekt nie ma osi ani wykresu spalania; w ich miejscu jest krótki tekst i „Edytuj”. Zadania bez kamienia mają w liście grupę „Bez kamienia”.
7. W „Dodaj projekt” kamień ma tylko koniec; początek to dzień po poprzednim albo start projektu. W „Edytuj” są obie daty.
8. Kamień z zadaniami w Koszu traci je przy usunięciu: po przywróceniu zadanie jest bez kamienia.
9. Szybkie dodanie Enterem wpisuje zadanie do wybranego filtrem kamienia, inaczej do bieżącego.
10. Każde wejście w „W toku” (nowy projekt, „Zacznij teraz”, „Wznów”, „Przywróć”, przeciągnięcie, edycja) ustawia `resumed_on` na dziś.
11. Stan zmienia się tylko ręcznie. Dzień startu nie zaczyna projektu sam.
12. Dzień zrobienia i wpisy dziennika liczą się w strefie z profilu, także przy odhaczaniu w Kalendarzu; zła strefa nie blokuje odhaczenia.
13. Dziennik zapisuje zdarzenia z makiety; karta pokazuje 6 ostatnich i liczbę wszystkich. „Cofnij” usuwa wpisy cofniętej zmiany.

### Obszary

14. Licznik i pytanie „dokąd przenieść” widzą tylko żywe projekty. Projekty z Kosza przechodzą po cichu razem z nimi, a przy obszarze bez żywych projektów do „Własne” (gdy go nie ma: do pierwszego). „Cofnij” oddaje wszystko. Nazwa „Wszystkie” jest zajęta.

### Bloki

15. **Czas projektu** = zrobione i częściowo zrobione wystąpienia przypiętych bloków, pełną długością, jak „Czas w blokach” na Dziś i czas nauki. Zaplanowane są osobno. Liczą się też po zakończeniu projektu.
16. Plan godzin z wcześniejszych tygodni to ten, który wtedy obowiązywał.
17. **Kategoria:** wszystkie bloki dodane z projektu trafiają do „Projekty” (istniejąca o tej nazwie, najpierw widoczna; ukryta zostaje odkryta; inaczej nowa).
18. **Stały blok** (`series`) ma nazwę projektu i trwa do terminu. Istnieje tylko przy „W toku”; w innych stanach projekt pamięta dni i godzinę. **Okno edycji przy „W toku” pokazuje to, co naprawdę jest w Kalendarzu,** razem ze zmianami zrobionymi tam; seria usunięta w Kalendarzu to wyłączony przełącznik.
19. **Zmiana stałego bloku nie kasuje Twoich zadań:**
    - sam termin tylko wydłuża albo skraca serię; znikają wystąpienia po nowym terminie;
    - zmiana dni, godziny albo długości działa od najbliższego wystąpienia; zadania z dni, które zostają w serii, przechodzą do nowej;
    - gdy przepadłyby zadania spoza projektu, okno najpierw o tym mówi i czeka na potwierdzenie. Zadania projektu tracą wtedy tylko blok.
20. Zmiana nazwy projektu zmienia tytuły bloków, które wciąż mają starą.
21. **„Przyszłe bloki”** mają tę samą definicję co w Nauce: jeszcze się nie zaczęły i nie mają decyzji. Minione, trwające i rozliczone zostają.
22. **Wyjście z „W toku”, zakończenie i usunięcie** (także zmiana na „Planowany”): przyszłe bloki `series` i `project` znikają bez pytania; o `calendar` pyta okno. Przyszłe wystąpienie `series` albo `project`, na którego liście są zadania spoza projektu, liczy się jak `calendar`: zostaje samo to wystąpienie, a reszta serii znika.
23. **Pamięć stałego bloku:** wstrzymanie i powrót do „Planowany” zapamiętują termin z żywej serii. Zakończenie go czyści. Wejście w „W toku” zakłada serię od najbliższego dnia i omija dni, w których zostało wystąpienie starej. Gdy termin projektu już minął, serii nie ma, a komunikat o tym mówi.
24. Przy usunięciu projektu zostawione bloki Kalendarz od razu pokazuje jako „Bez projektu”, ale powiązanie znika dopiero z trwałym usunięciem. Dzięki temu „Cofnij” i przywrócenie z Kosza je oddają. Przywrócenie z Kosza i przywrócenie zakończonego nie odtwarzają usuniętych bloków.
25. **Blok zadania:** jednorazowy `project`, z nazwą projektu, z zadaniem na liście. „Blok zadania” to najbliższe przyszłe wystąpienie, które ma je na liście.
    - Gdy to jednorazowy blok `project` tylko z tym zadaniem, okno zadania zmienia jego termin albo go usuwa.
    - Gdy to inny blok (seria, blok z Kalendarza, blok z innymi zadaniami), wyłączenie zdejmuje z niego samo zadanie, a nowy termin przenosi je do nowego bloku. Cudzego bloku okno nigdy nie usuwa.
    - Zadanie może być też na liście minionych bloków; zostaje tam.
26. **Wspólne odhaczanie** robi wyzwalacz w bazie, w obie strony i na wszystkich blokach z tym zadaniem, więc działa z każdego miejsca. Odznaczenie daje „Do zrobienia”. Zmiana nazwy też idzie w obie strony. Usunięcie zadania z bloku albo całego bloku w Kalendarzu nie usuwa zadania z projektu. Odhaczenie w Kalendarzu dopisuje jedno zdarzenie do dziennika.
27. **Usunięcie zadania projektu:** jego przyszły jednorazowy blok `project` bez innych zadań znika, inne tracą tylko to zadanie. Minione bloki zostają i liczą czas (makieta usuwa też minione, ale to kłóci się z notatką „minione zawsze zostają”). „Cofnij” oddaje blok, przywrócenie z Kosza nie.
28. **„Wymaga uwagi”** proponuje wolne 2 h, po jednym dziennie, od jutra do terminu, na podstawie prawdziwego Kalendarza i treningów. Każdy blok dostaje kolejne otwarte zadanie bez bloku, według terminu. Najwyżej 14 bloków naraz. Gdy wszystkie otwarte zadania mają już bloki, karta pokazuje „N bloków w Kalendarzu”. Po terminie albo bez wolnych miejsc mówi, że trzeba przesunąć termin.

### Okno bloku i przenoszenie na Dziś

29. Lista zawiera projekty w toku i planowane oraz ten, który blok już ma. Nowe przypięcie to `calendar`; zmiana innych pól nie rusza pochodzenia.
30. Blok cykliczny: „To i następne” i „Wszystkie wystąpienia” działają, „Tylko to” jest niedostępne, gdy zmienia się projekt. Tak samo jest dziś z kategorią.
31. „Zaplanuj blok” prowadzi do `/kalendarz?projekt=<id>`: okno otwiera się wypełnione, a blok ma pochodzenie `project`.
32. Blok kursu może mieć też projekt. Liczy się wtedy w obu miejscach.
33. **Dziś zachowuje powiązania:** przeniesienie reszty bloku i „Z szablonu dnia” kopiują projekt (z szablonu jako `calendar`, reszta z pochodzeniem oryginału, ale nigdy `series`, tylko `project`). Zadanie projektu przeniesione do bloku bez projektu przypina go jako `calendar`; blok, który ma inny projekt, zostaje przy swoim. „Cofnij” po usunięciu niezrobionych zadań oddaje je z powiązaniem.

### Zapis i „Cofnij”

34. Zmiana projektu z kamieniami, zadaniami, blokami i dziennikiem to jedna funkcja SQL: całość albo nic. Okno projektu otwarte przed zmianą w innym oknie nie nadpisuje nowszych danych. Odhaczenie zadania na Dziś nie odrzuca otwartego okna projektu.
35. „Cofnij” przywraca dokładny stan sprzed zmiany, razem z blokami, ich zadaniami, wyjątkami, decyzjami i powiązaniami. Działa, dopóki nie zmieniono tego projektu ani żadnego z zadań, których dotyczy; inaczej mówi, że dane są nowsze.
36. Projekty i zadania usuwamy miękko. Zadanie usunięte osobno jest w Koszu osobno, ale nie widać go tam, dopóki w Koszu jest jego projekt. Usunięte razem z projektem wraca razem z nim.

## Zachowania, których makieta nie rozstrzyga (decyzje Claude)

1. **Projekty są zawsze w pasku**, pod Nauką, jak Pieniądze i Hasła; licznik pokazuje wszystkie projekty (makieta: 8). Znikają z „+” przy Modułach. Koszt: przełącznik widoczności.
2. **Kondycja liczy się od późniejszego z dni: start i wejście w „W toku”.** Projekt zaczęty miesiąc temu, ale dodany dziś, przez tydzień jest „Za wcześnie”. Makieta przy dodawaniu patrzy tylko na start. Koszt: jeden warunek.
3. **Częściowo zrobiony blok liczy się cały**, jak na Dziś i w Nauce. Koszt: jeden warunek.
4. **Start, termin i kamienie opcjonalne także w edycji.** Makieta edycji ich wymaga, ale dodać projekt można bez nich, a przejęte projekty nie mają startu. Koszt: walidacja.
5. **„Zaplanuj w Kalendarzu” wpisuje do bloków konkretne zadania.** W makiecie bloki są bez zadań. Koszt: jeden krok.
6. **Zrobione zadanie z przyszłym blokiem** zostawia blok w Kalendarzu, z odhaczonym zadaniem. Koszt: jeden warunek.
7. **Kolory pasków czasu** (zielony, niebieski, brąz…) przydziela aplikacja po kolei, bez wyboru. Koszt: pole w oknie.
8. **Oś czasu** pokazuje 4 miesiące od bieżącego; wcześniejszy początek jest ucięty, późniejszy koniec też. Koszt: przewijanie osi.
9. **Repozytorium** na stronie projektu jest linkiem, gdy wygląda jak adres; inaczej zwykłym tekstem. Koszt: mały.
10. **Puste konto** widzi te same ekrany z krótkimi tekstami i przyciskiem dodawania. Koszt: jeden ekran.
11. **Kosz:** projekty i zadania dochodzą do obecnej listy bez zmiany jej wyglądu. Koszt: mały.
12. **Ctrl K:** projekty i otwarte zadania pod własnym zakresem „Projekty”. Koszt: jedna pozycja.
13. **Daty z kalendarzyka**, nie wpisywane, jak w Sporcie, Pieniądzach i Nauce. Koszt: jedno pole.
14. **Cała szerokość okna** mimo `max-width` w makiecie. Koszt: jedna klasa.
15. **Zaznaczony przycisk wyboru w Nauce** zostaje czarny po najechaniu, bo tak zmieniła się makieta Nauki z 13.12. Koszt: jedna klasa.

16. **Usunięcie zadania** zostawia jego minione bloki i ich czas (reguła 27); makieta je kasuje. Koszt: jeden warunek.
17. **Zmiana dni albo godziny stałego bloku ostrzega**, gdy przepadłyby Twoje własne zadania wpisane do tych bloków. Makieta o tym nie mówi. Koszt: jedno okno.

## Pułapki w obecnym kodzie

- Trzy ścieżki na Dziś (`status-actions.ts`: reszta bloku, szablon dnia, usunięcie niezrobionych z „Cofnij”) wstawiają bloki i zadania własnym zapisem, bez nowych powiązań.
- `changeOccurrence` zmienia blok osobnymi zapisami. Przypięcie idzie pierwsze: można je powtórzyć bez szkody, a powtórzone przesunięcie serii skasowałoby zadania.
- Zmiana serii kasuje zadania z dni spoza serii. Zadanie projektu traci wtedy tylko blok.
- Toasty Kalendarza i Dziś cofają zmiany bloku własną drogą; muszą oddać też projekt i jego pochodzenie.
- Wyzwalacze odhaczania nie mogą wołać się w kółko ani dublować wpisu w dzienniku.
- Next zapamiętuje takie same odczyty w jednym wejściu; PostgREST ucina odczyt do 1000 wierszy (zadania, dziennik, bloki).
- e2e Stron (`utworzProjekty`, katalog, tablica) i test Nauki używają szablonu Projektów; przechodzą na Strony WWW albo na tabelę zasianą przez API. Kod szablonu zostaje do sekcji Strony.
- `load-pages`, `load-page`, wyszukiwarka, Kosz i `NOT_BOOKS` odfiltrowują teraz jedną dawną stronę; dochodzi druga.

## Animacje

Z makiet: wejście paneli, rosnące paski, słupki i oś, przeliczanie liczb, „ptaszek” przy zadaniu, podświetlenie kolumny przy przeciąganiu, nowy wpis dziennika. `prefers-reduced-motion` je wyłącza.

## Testy i sprawdzenie

- **Logika:** kondycja (wszystkie oceny i ich kolejność, granice 7 i 14 dni, dziś dolicza, ale nie obniża), prognoza, tydzień od poniedziałku i od niedzieli, historia planu, spalanie, długość i podpowiedź bloków, wolne terminy, początki kamieni, przejęcie (zmienione kolumny, nieznany status, własne obszary, Kosz, śmieciowe wartości).
- **pgTAP:** RLS i cudze powiązania, przejęcie dwa razy, odhaczanie w obie strony bez pętli, zakończenie z dwoma wariantami zadań i dwoma wariantami bloków, blok z obcym zadaniem, wstrzymanie i wznowienie (także po terminie), zmiana terminu i dni stałego bloku z zadaniami w przyszłych wystąpieniach, „Cofnij” każdej z tych zmian i odmowa po nowszej zmianie, blok z kursem i projektem naraz, podział serii, usunięcie konta, usunięcie obszaru z projektami, limit stron, Kosz, brak dostępu dla `anon`; niezmienione testy Nauki.
- **Ekrany:** kilka testów zachowania („Cofnij”, walidacja okien, pytanie przy zakończeniu, pole „Projekt” w bloku).
- **e2e:** projekt z kamieniami i zadaniami, zadanie z blokiem odhaczone na Dziś widoczne w projekcie; blok z Kalendarza przypięty i zrobiony podnosi czas; zakończenie z otwartymi zadaniami i „Cofnij”; stara tabela widoczna w Projektach.
- **Wygląd:** zrzuty 1440 i 1920 px obok 11 makiet, `CMBlockProject` i dymku bloku, na tymczasowej stronie `src/app/dev/…`, usuwanej przed commitem.

## Wdrożenie

Zielone CI → Mejson puszcza migrację → sprawdzenie listy migracji → „scal do main”. Nowy kod nie działa na starej bazie. Między migracją a scaleniem nie otwierać podglądu Vercel ani nie uruchamiać gałęzi na produkcyjnej bazie, bo przejęcie dzieje się raz. Po wdrożeniu nie cofać aplikacji: stara tabela nie ma nowych projektów. Otwarte karty trzeba odświeżyć. Mejson porównuje liczbę projektów przed i po.
