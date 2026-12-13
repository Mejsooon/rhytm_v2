# Nauka wg „Rhytm Data Design” — projekt

Data: 2026-12-13. Gałąź `feat/nauka-data-design`, jeden PR, jedna migracja.

## Po co

Kolejna sekcja redesignu webu (tylko laptop). Dziś są same Książki jako tabela z szablonu: bez stron, gatunku i celu widocznego na co dzień. Nauka łączy książki i kursy w jednym module i odpowiada na trzy pytania: co teraz czytam i robię, ile się uczę w tygodniu, czy zdążę z celem i terminami. Zastępuje też dawny etap 10 „Kursy”.

Makiety (`docs/design/mockups/`, sumy zgodne z kanwą z 13.12): `CMLearnBooks` (+ `Table`, `Add`, `Finish`, `Genres`), `CMLearnCourses` (+ `CoursesAdd`, `CoursesList`, `CoursesBlocks`, `CoursesNoRead`, `CourseSheet`, `CourseTerm`). Mejson dołożył w trakcie rozmowy listę lekcji, bloki, terminy, gatunki i nawyk czytania. **Zmieniają one dwie gotowe sekcje:** `CMHabits`/`CMHabitReading` (okno nawyku) i `CMCalendar` (znacznik terminu). Notatki na kanwie są wiążące razem z makietami.

## Cele

1. **Książki** (`/nauka`): odczyt 6 liczb, wyzwanie roczne z półką, „Czytam teraz”, biblioteka (półka i tabela), gatunki, ostatnio skończone, kursy w toku.
2. **Kursy** (`/nauka/kursy`, panel kursu: `?kurs=<id>`): odczyt, „Kontynuuj naukę”, tabela kursów, tydzień nauki, terminy, certyfikaty, „Czytam teraz”.
3. **Okna:** książka, „Skończone!”, gatunki, uzupełnianie gatunków, kurs, termin; panel kursu z boku.
4. **Jeden czas nauki** na obu ekranach: kursy + czytanie, 7 dni do dziś, wspólny cel.
5. **Nawyki:** przełącznik „Licz jako czytanie”. **Kalendarz:** bloki kursu i znacznik terminu.
6. **Dotychczasowe książki** przechodzą do Nauki bez utraty danych.

Poza zakresem: telefon, limity planu Free dla Nauki, pole celu w onboardingu, przypomnienia o terminach, wpisywanie lekcji z Kalendarza, pobieranie okładek i danych z internetu.

## Decyzje Mejsona (12–13.12)

- Lista lekcji, bloki nauki, terminy kursu, gatunki i nawyk czytania działają jak w nowych makietach i notatkach.
- **Czas kursu:** każdy kurs ma swoją długość lekcji (domyślnie 30 min). Dla kursu i dnia liczy się większa z dwóch liczb: czas zrobionych bloków albo czas lekcji.
- Z dawnej tabeli Książki przechodzą pola standardowe. Tabela znika z ekranu, dane zostają w bazie i w eksporcie.
- Zmiany w Kalendarzu i Nawykach wchodzą do tego samego PR.

## Podejścia

- **A. Własne tabele na książki i kursy, jednorazowa kopia dotychczasowych książek (wybrane).** Stara strona zostaje nietknięta, więc kopiowanie niczego nie ryzykuje.
- B. Książki dalej w wierszach strony z szablonu (jak Subskrypcje): bez kopiowania, ale sześć nowych pól trzeba dołożyć do tabeli użytkownika, a zmiana nazwy albo usunięcie kolumny psuje ekran. Subskrypcje zostały tam, bo czytają je powiadomienia i Kalendarz; książek nie czyta nikt.
- C. Wszystko, także kursy, jako strony z szablonów: lekcji, czasu nauki i bloków nie da się tak zapisać.

## Dane i migracja

`20261222100000_nauka.sql` z testem pgTAP. Tylko dokłada; stary kod działa po niej bez zmian. Tabele mają `user_id`, RLS „własne wiersze, własne powiązania”, granty i wchodzą do eksportu. Klucze złożone działają tylko między tabelami `learn_*`; bloki i kategorie Kalendarza nie mają potrzebnego unikatu, więc ich własność sprawdza polityka RLS, jak w `habit_blocks`.

- **`learn_settings`** (jeden wiersz): cel książek na rok (1–1000, bo tyle pozwala stara tabela; przyciski 1–60), kategoria „Kursy” w Kalendarzu (`set null`).
- **`learn_genres`**: nazwa do 40 znaków bez powtórzeń, kolor z 12 z makiety, pozycja, `deleted_at`.
- **`learn_books`**: tytuł, autor, status (`now`/`want`/`read`/`drop`), liczba stron (może być pusta), strona, `progress_pct` (tylko książki przeniesione bez liczby stron), ocena 0–5, data skończenia, gatunek, notatka, `source_row_id` (id wiersza starej tabeli, niepowtarzalne u użytkownika, **bez klucza obcego**: czyszczenie Kosza kasuje stare wiersze i nie może zabrać książki), `created_at`, `deleted_at`.
- **`learn_courses`**: nazwa (do 120 znaków, jak tytuł bloku), platforma, `lessons` (lista nazw, pusta nazwa = „Lekcja N”, 1–500), `done` (ile ukończonych, zawsze po kolei), długość lekcji, „ukończ do”, status (`plan`/`active`/`fin`), data ukończenia, `block_plan` (termin bloków czekający na start kursu), `deleted_at`. Baza pilnuje: `fin` wtedy i tylko wtedy, gdy ukończone są wszystkie lekcje.
- **`learn_lesson_log`**: własne id, kurs (po trwałym usunięciu kursu pusty, żeby czas z tygodnia nie zniknął), numer lekcji (może być pusty), dzień, minuty. Usunięcie lekcji i podmiana listy przenumerowują wpisy, a te bez lekcji tracą numer. Minuty zapisane w chwili ukończenia, więc zmiana długości lekcji nie przepisuje historii.
- **`learn_course_blocks`**: kurs ↔ blok w Kalendarzu. Jeden kurs może mieć wiele bloków (po edycji „ten i przyszłe” powstaje nowy).
- **`learn_terms`**: kurs, nazwa do 80 znaków, data, opcjonalna godzina, odhaczenie, `deleted_at`.
- **`profiles.learn_goal_hours`** (1–20, domyślnie 5), **`habits.counts_reading`** (domyślnie nie), **`habit_checks.minutes`** (minuty z dnia pełnego celu, tylko przy celu w minutach).
- **Zmieniane funkcje:** `split_block_series` (nowa seria dostaje powiązanie z kursem; stara zachowuje swoje), `purge_trash` (usunięte ponad 30 dni temu książki, kursy, terminy, gatunki; błąd w jednym wierszu nie może zatrzymać czyszczenia), `check_plan_limit` i wyzwalacz stron (strona Książek nie zajmuje już miejsca w limicie 5 stron; to samo w licznikach planu w aplikacji).

## Przejęcie dotychczasowych książek

1. Przy pierwszym wejściu do aplikacji (nie dopiero do Nauki, żeby pasek i Ctrl K działały od razu) jedna funkcja SQL z blokadą zakłada ustawienia, 10 gatunków i kopiuje książki. Dwa równoległe wejścia nie zrobią tego dwa razy. Błąd nie blokuje reszty aplikacji; próba powtarza się przy następnym wejściu.
2. Kolumny szukamy po nazwie i typie z szablonu. Gdy nazwę statusu albo oceny zmieniono, bierzemy jedyną kolumnę tego typu. Postęp musi być liczbą w procentach, a data i autor muszą mieć nazwę z szablonu, żeby „Data zakupu” nie weszła jako data skończenia. Tytuł to zawsze kolumna tytułowa.
3. Statusy: „Czytam”, „Przeczytane”, „Chcę przeczytać” → „Do przeczytania”, „Porzucone” → „Porzucone”. Inny status: z datą skończenia → „Przeczytane”, z postępem → „Czytam”, reszta → „Do przeczytania”. Przejęcie nigdy nie zeruje postępu, oceny ani daty. Brak tytułu → „Bez tytułu”. Cel roczny przechodzi z ustawień tabeli. Gatunek pusty.
4. **Postęp w procentach bez liczby stron** zostaje w procentach. Karta „Czytam teraz” pokazuje wtedy pasek i „Podaj liczbę stron” zamiast −10/+10. Po wpisaniu stron procent zamienia się na numer strony.
5. **Kosz:** usunięte książki kopiujemy jako usunięte, z tą samą datą, więc da się je przywrócić jak dotąd. Gdy w Koszu leży cała strona Książek, jej książki trafiają do Kosza pojedynczo, z datą usunięcia strony; samej strony się nie przywraca. `source_row_id` pilnuje, żeby nic nie weszło dwa razy.
6. **Każda wartość jest czyszczona osobno:** zły typ, liczba spoza zakresu albo zła data dają pustą wartość, za długi tytuł lub autor nie jest obcinany (bez limitu dla przejętych). Jeden zły wiersz nie może zablokować przejęcia.
7. Stara strona nie jest zmieniana ani usuwana. Kod przestaje ją pokazywać w pasku, katalogu, Ctrl K, liczniku na Dziś i w Koszu, a jej adres prowadzi do `/nauka`. Onboarding nie zakłada już tej strony, a zaległe „Books” w kolejce jest pomijane.

## Reguły

### Książki

1. Wyzwanie liczy książki „Przeczytane” z datą w bieżącym roku. Tempo na dziś = cel × dzień roku / liczba dni roku; „brakuje” od pół książki w dół.
2. Data skończenia najpóźniej dziś. Ocena jest opcjonalna i widać ją tylko przy przeczytanych.
3. Liczba stron jest wymagana przy nowej książce; przy edycji przejętej może zostać pusta, żeby dało się zmienić ocenę albo gatunek. Strona jej nie przekracza. Szybkie kliknięcia −10/+10 zapisują się po kolei i wygrywa ostatnie.
4. „Do przeczytania” zeruje stronę. Zmiana z „Przeczytane” na inny status zachowuje ocenę i datę, ale książka wypada z wyzwania.
5. Usunięty gatunek zostawia książki „bez gatunku”; „Cofnij” przywraca gatunek razem z nimi.

### Kursy i lekcje

6. Postęp idzie po kolei: zaznaczenie lekcji 14 kończy też wcześniejsze, odznaczenie cofa od niej w górę. Ostatnia lekcja kończy kurs.
7. Każda ukończona lekcja dopisuje do dzisiaj długość lekcji. Przy kilku naraz toast mówi, o ile naprawdę urósł tydzień (z regułą 18, więc czasem o 0), i ma „Nie licz czasu” obok „Cofnij”, bo to może być nadrabianie starego postępu. Ustawienie statusu „Ukończone” nie dodaje czasu.
8. Odznaczenie lekcji zabiera jej czas. Usunięcie lekcji, podmiana listy i usunięcie kursu (także na zawsze) nie zabierają: czas już się odbył.
9. Z „Ukończone” na „W trakcie” wraca z przedostatnią lekcją, na „Planowane” z zerem.
10. Wklejona lista jest czyszczona według notatki „Lista lekcji”. Krótsza od postępu ostrzega, że kurs będzie ukończony.

### Bloki nauki

11. Jeden powtarzalny blok z nazwą kursu, w kategorii „Kursy”. Istniejąca kategoria o tej nazwie jest używana (najpierw widoczna; ukryta zostaje odkryta), inaczej powstaje nowa.
12. Podpowiedź terminu sprawdza prawdziwy Kalendarz na 14 dni: bloki, treningi i inne kursy. Zajęty termin tylko ostrzega i podaje tytuł.
13. Kurs planowany pamięta termin i tworzy bloki dopiero przy starcie. Powrót do „Planowane” usuwa przyszłe bloki i znów zapamiętuje termin.
14. **Każde ukończenie kursu** (ostatnia lekcja, status, krótsza lista) usuwa przyszłe bloki i zapamiętuje termin. Powrót do „W trakcie” zakłada je od nowa od najbliższego dnia, jak w makiecie.
15. Panel i „następny blok” czytają to, co naprawdę jest w Kalendarzu, także po zmianach zrobionych tam.
16. **„Przyszłe bloki”** to wystąpienia, które się jeszcze nie zaczęły i nie mają decyzji (zrobione, częściowo, niezrobione). Przeszłe zostają. Wystąpienie przeniesione na wcześniej i już rozliczone też zostaje, choć jego pierwotna data jest w przyszłości: seria kończy się wtedy po nim, a nierozliczone dni przed nim są odwołane. Dlatego nie używamy do tego `split_block_series`.
17. Zmiana terminu kończy starą serię i zakłada nową. Zmiana nazwy kursu zmienia tytuły bloków, które wciąż mają starą nazwę.

### Czas nauki

18. Okres to 7 dni do dziś w strefie z profilu. Kursy: suma po dniach i kursach z większej z dwóch liczb. Blok liczy się, gdy jest zrobiony albo częściowo zrobiony, pełną długością, jak „Czas w blokach” na Dziś.
19. Ręczne bloki w kategorii „Kursy” bez powiązania z kursem też się liczą, pełnym czasem.
20. Czytanie: minuty z nawyków „Licz jako czytanie”, z dnia pełnego celu i częściowe, także z nawyków w archiwum.
21. Ta sama funkcja liczy tydzień dla obu ekranów; licznik w pasku i Ctrl K = książki „Czytam” + kursy „W trakcie”.

### Nawyki i Kalendarz

22. Odhaczenie nawyku z celem w minutach zapisuje minuty przy odhaczeniu, częściowe zostają tam, gdzie są. Dzięki temu ekrany Nawyków, Dziś, Kalendarza i paska nie zmieniają działania. Zmiana ilości w odhaczonym dniu aktualizuje zapis. „Cofnij” po odznaczeniu oddaje odhaczenie z zapisanymi minutami także wtedy, gdy cel w międzyczasie wzrósł (dziś zrobiłoby z niego dzień częściowy).
23. „Licz jako czytanie” widać tylko przy celu w minutach; zmiana jednostki je wyłącza. Odhaczenia bez zapisanych minut (sprzed wdrożenia albo sprzed ustawienia celu) liczą się jako bieżący cel.
24. „Dodaj nawyk” w Nauce otwiera okno nawyku wypełnione jak w makiecie (`/nawyki?nowy=czytanie`).
25. Termin kursu jest w Kalendarzu na górze dnia we wszystkich widokach, niezależnie od warstwy Odnowienia; dymek prowadzi do kursu. „Ukończ do” w Kalendarzu nie pokazujemy, tak jak makieta.

### Zapisy wieloetapowe i „Cofnij”

26. Kurs z listą, postępem, dziennikiem lekcji i blokami zapisuje jedna funkcja SQL, w całości albo wcale.
27. „Cofnij” przywraca dokładny stan sprzed zmiany: postęp i dziennik lekcji, status, listę, termin bloków, a przy usuniętych blokach także ich zadania, wyjątki, decyzje i nawyki w bloku. Książki, kursy, gatunki i terminy usuwamy miękko.
28. Przywrócenie kursu z Kosza nie odtwarza bloków; panel ma wtedy „Zaplanuj”.

## Zachowania, których makieta nie rozstrzyga (decyzje Claude)

1. **Nauka jest zawsze w pasku**, jak Pieniądze i Hasła. „Książki” znikają z „+” przy Modułach, a w onboardingu pozycja nazywa się „Nauka”. Koszt: przełącznik widoczności.
2. **Edycja kursu:** makieta nie ma gdzie poprawić nazwy, platformy, terminu ani długości lekcji. Dokładam „Edytuj” w menu i w panelu, to samo okno. Koszt: jeden przycisk.
3. **Pole „Długość lekcji”** w oknie kursu (domyślnie 30 min). Teksty „30 min” pokazują długość z kursu. Koszt: jedno pole.
4. **„25 str. dziennie”** to stała z makiety, nie Twoje prawdziwe tempo. Koszt: jedna stała albo małe zadanie na liczenie tempa.
5. **Tydzień to ostatnie 7 dni**, nie tydzień od poniedziałku (tak liczy makieta). Koszt: jeden zakres dat.
6. **Cel nauki** zmienisz na Kursach i w Ustawieniach (Cele), to jedna wartość. Koszt: brak.
7. **Cel książek** to jedna liczba, przechodzi na kolejny rok. Koszt: tabela celów po latach.
8. **Dymek „Ukończ lekcję przesuwa blok na następną”** znika, bo blok się nie zmienia. Koszt: tekst.
9. **Podpisy „ścieżka”, „22 h wideo”** przy kursie znikają; zostaje platforma i liczba lekcji. Koszt: jedno pole tekstowe.
10. **Odhaczony termin** zostaje w Kalendarzu przekreślony. Koszt: jeden warunek.
11. **Puste konto:** te same ekrany z krótkimi tekstami i przyciskiem dodawania w pustych kartach, bez osobnego ekranu. Koszt: jeden ekran.
12. **Kosz:** książki i kursy dochodzą do obecnej listy bez zmiany jej wyglądu; terminy i gatunki mają tylko „Cofnij”. Koszt: mały.
13. **Limit 5 stron w planie Free** zostaje w bazie, ale bez Książek nowe konto go nie osiągnie (zostają Projekty i Strony WWW). Rozstrzygnie go sekcja Strony. Koszt: brak.
14. **Szerokość:** ekrany na całe okno mimo `max-width` w makiecie. Koszt: jedna klasa.

## Pułapki w obecnym kodzie

- Edycja „ten i przyszłe” tworzy blok o nowym id, a decyzje przepina osobny zapis po funkcji SQL.
- Usuwanie serii w Kalendarzu cofa się tylko przez 5 s przed zapisem. Funkcji odtwarzającej serię nie ma, trzeba ją napisać.
- Wyszukiwarka nie filtruje ukrytych stron przy wierszach, więc stare książki wyszłyby obok nowych.
- Next zapamiętuje takie same odczyty w jednym wejściu: po założeniu modułu czytać pod innym adresem.
- PostgREST ucina odczyt do 1000 wierszy (stara tabela, dziennik lekcji).
- Menu przyjmuje kliknięcia w czasie zamykania („Lekcja”, „Przenieś do”).
- Piętnaście miejsc w e2e (`pages`, `search`, `visual`) zakłada stronę Książek przez `utworzBooks`; przechodzą na stronę z innego szablonu z tymi samymi kolumnami. Do poprawy są też testy katalogu modułów, onboardingu, limitu stron i eksportu. Kod szablonu Książek zostaje do sekcji Strony.
- W `components/ui` nie ma panelu bocznego; dochodzi `sheet.tsx` z shadcn.

## Animacje

Z makiet: wejście paneli, grzbiety książek wyrastające po kolei z dymkiem, rośnięcie pasków i słupków, przeliczanie liczb (`NumberTicker`), panel wjeżdżający z boku, „ptaszek” przy lekcji i terminie jak na Dziś. `prefers-reduced-motion` je wyłącza.

## Testy i sprawdzenie

- Logika: wyzwanie i tempo, czas nauki (blok i lekcja tego samego dnia, dwa kursy, ręczny blok, częściowy nawyk, granica dnia), czyszczenie listy lekcji, podpowiedź terminu, terminy po dacie, przejęcie książek (zmienione nazwy kolumn, nieznany status, procent bez stron, książki i strona w Koszu, śmieciowe wartości).
- pgTAP: RLS i cudze powiązania, przejęcie dwa razy, ukończenie i cofnięcie lekcji z dziennikiem, usunięcie lekcji w środku i ponowne ukończenie, książka po skasowaniu starego wiersza, start i koniec bloków, cofnięcie usunięcia serii z zadaniami i decyzjami, podział serii w Kalendarzu, limit stron, czyszczenie Kosza, brak dostępu dla `anon`.
- Ekrany: kilka testów zachowania („Cofnij”, walidacja okien, „Nie licz czasu”, uzupełnianie gatunków).
- e2e: dodanie książki i „Skończyłem” z „Cofnij”; kurs z listą i blokami widoczny w Kalendarzu, lekcja zmienia tydzień; stara tabela Książek widoczna w Nauce; nawyk czytania liczony w Nauce; termin w Kalendarzu.
- Wygląd: zrzuty 1440 i 1920 px obok 12 makiet, okna nawyku i dymku terminu, na tymczasowej stronie `src/app/dev/…`, usuwanej przed commitem.

## Wdrożenie

Zielone CI → Mejson puszcza migrację → sprawdzenie listy migracji → „scal do main”. Nowy kod nie działa na starej bazie. Po wdrożeniu nie cofać aplikacji: stary kod pokazałby starą tabelę bez książek dodanych w Nauce.
