# Strony wg „Rhytm Data Design”: projekt

Makiety: `CMPage` i jego tryby (`CMPageRows, Row, RowFull, ColumnEdit, Column, Number, Wide, Filter, Views, Bulk, Import, Cards, Board, Films, Empty, New`), warstwa „Strony” w `CMCalendar`, przełącznik w `CMSettings`. Stan kanwy z 15.12, pobrany po odpowiedziach Mejsona. Notatki: `pg-cmn-*`, `cal-cmn-CMCalendarMonth`.

## Cel

Strona to dowolna tabela użytkownika: z szablonu, pusta, z CSV albo z wklejonych linków. Dziś można mieć tylko jedną stronę „Strony WWW” z katalogu. Poza zakresem: telefon, komentarze, współdzielenie, więcej poziomów podwierszy, grupowanie, pozostałe zmiany kanwy w gotowych sekcjach (decyzja Mejsona: po Stronach, osobno).

## Podejście

Rozważone: (a) nowy moduł z osobnymi tabelami, (b) przerobienie starych komponentów tabeli, (c) **wybrane:** dane i akcje Stron zostają (`pages`, `page_blocks`, `page_fields`, `page_rows`, `features/pages`), ekran powstaje od nowa. (a) wymagałoby przenoszenia danych, (b) ciągnęłoby ok. 5 tys. linii starego wyglądu.

## Reguły

**Strona**
1. Strona ma nazwę, opis (do 300 znaków, edycja w miejscu, puste pole pokazuje „Dodaj opis strony…”), kolor z sześciu (`NCOL` z makiety; nowa pusta: szary `#71717a`) i ikonę w pasku. Kafel pokazuje inicjały (dwa pierwsze słowa bez jednoliterowych, z jednego słowa dwie litery: FS, ZA). Nazwę edytuje się klikiem w tytuł, kolor i ikonę klikiem w kafel.
2. Nadtytuł: strona z szablonu „tabela z szablonu”, bez szablonu z jedną kolumną i bez wierszy „pusta tabela”, inaczej „nowa tabela”.
3. Szablony: sześć z makiety (`TPL`), klucze `sites, plugins, films, shop, people, ideas`, kolumny i kolory z makiety. Dawna strona `websites` zostaje ze swoimi kolumnami i wierszami jako zwykła strona z szablonu; nie da się jej utworzyć drugi raz. Onboarding („Websites” w `pending_pages`) zakłada teraz `sites`.
4. Nowa strona: okno `CMPageNew`, cztery sposoby startu. CSV przy zakładaniu rozpoznaje typy (liczba, data, link, checkbox, ocena 1–5 gdy nagłówek zawiera „ocena”, wybór gdy najwyżej 12 różnych wartości powtarza się, inaczej tekst). Wklejone linki: zły link nie blokuje pozostałych; do 100 linków.
5. Plan Free: 3 strony. Nie liczą się `books`, `projects`, `websites` ani strony systemowe. Kto ma więcej, zachowuje je; nie doda nowej i nie przywróci z Kosza ponad limit. Bloki Pro bez zmian.

**Kolumny**
6. Osiem typów. `recurring`, `renewal` i `secret` zostają w kodzie tylko dla Subskrypcji i Haseł. Typ `select` = Wybór, `url` = Link. Nazwy kolumn bez powtórzeń (bez wielkości liter).
7. Opcje Wyboru i Statusu mają kolor z makiety (`pal`) zapisany przy utworzeniu; istniejące opcje `websites` zachowują swój kolor. Zmiana nazwy opcji nie dotyka wierszy (wartością jest id opcji).
8. Liczba: format `plain | percent | pln | eur | usd`, pokaż jako `num | bar | ring`, kolor 0–4, pełne wypełnienie `max` (puste = największa w kolumnie wśród wierszy głównych, przy % zawsze 100), „Pod tabelą” `none | sum | avg`: kwoty domyślnie suma, reszta nic, % bez sumy.
9. Data: „Pokaż w Kalendarzu” domyślnie wyłączone (`show_in_calendar === true`; brak wpisu = wyłączone).
10. Edycja kolumny: klik w nagłówek, zachowanie jak `CE` w makiecie. Zmiana typu mówi przed zapisem, ile pól będzie pustych. Cofnięcie zmiany i usunięcia kolumny przywraca nazwę, typ, ustawienia, miejsce, wartości wszystkich wierszy i odwołania w filtrach oraz widokach.
11. Kolumna nazwy: zawsze Tekst, nie da się jej usunąć ani ukryć; można ją przesunąć i przemianować.
12. Szerokość 72–640 px, strzałki co 16 px, dwuklik przywraca domyślną. Kolejność i szerokość zapisują się od razu.

**Wiersze**
13. Nazwa wiersza jest wymagana; nowy wiersz główny o nazwie już istniejącej (bez wielkości liter) jest odrzucany „Taki wiersz już jest.”. Import ma własną regułę (r. 25).
14. Wartości nowego wiersza: opcja domyślna szablonu, inaczej pierwsza opcja Statusu; „Dodano” z szablonu = dziś; reszta pusta. Nowa kolumna Status nadaje pierwszą opcję wszystkim wierszom; nowa Data jest pusta. (Makieta wstawia przykładową drugą opcję i datę.)
15. Podwiersze: jeden poziom. Liczby (poza %) wiersza z podwierszami to suma podwierszy, tylko do odczytu; własna liczba wiersza zostaje w bazie i wraca po usunięciu podwierszy. Podwiersz nie staje się wierszem głównym i odwrotnie. Strona z szablonu `films` nie ma podwierszy.
16. Usunięcie wiersza zabiera podwiersze do Kosza razem z nim; „Cofnij” i Przywróć oddają dokładnie tę grupę (podwiersz usunięty wcześniej zostaje w Koszu). W Koszu grupa to jeden wpis. Przywrócenie samego podwiersza, którego nadrzędny jest w Koszu, jest odrzucone: „Najpierw przywróć wiersz „X”.”.
17. Sortowanie dotyczy wierszy głównych, puste zawsze na końcu, podwiersze zostają w swojej kolejności. Szukanie i filtr: jak `okR`, `kidsV` w makiecie.
18. „+1” i „Koniec sezonu” działają w szablonie `films`, gdy Typ = Serial i Status = Oglądam. Kolumny i opcje rozpoznaje stały klucz `role` w ustawieniach pola i opcji, więc przemianowanie niczego nie psuje; po usunięciu kolumny przyciski znikają.

**Panel wiersza i treść**
19. Panel bez przyciemnienia, 560 px, tabela obok klikalna; pełny ekran 760 px treści; animacje i skróty z notatek. Adres strony z `?wiersz=<id>` otwiera panel (⌘K i Kalendarz).
20. Treść wiersza to lista bloków `{ id, t: 'text'|'h'|'todo'|'img'|'link', v, on?, path?, title? }`, do 200 bloków, tekst do 5000 znaków. Zapis po 600 ms bez pisania oraz przy zamknięciu, zmianie wiersza i wyjściu ze strony. Zmiana tej samej treści w drugiej karcie nie ginie po cichu: zapis ze starą wersją jest odrzucony z komunikatem.
21. Zdjęcia: prywatny bucket `page-images`, folder użytkownika, PNG/JPG/WebP/GIF do 5 MB, adresy podpisane na godzinę i odświeżane przy błędzie wczytania. SVG odrzucone.
22. Plik znika, gdy od doby nie wskazuje na niego żaden wiersz (także w Koszu). Sprząta codzienne zadanie w bazie przez nową trasę `/api/cron/zdjecia` z tym samym sekretem co powiadomienia. Tak samo znikają zdjęcia usuniętego konta.
23. Tytuł strony z linku (blok Link i „Wklej linki”) pobiera serwer: tylko http/https na portach 80/443, adres IP sprawdzony po DNS i użyty do połączenia (żadnych prywatnych, lokalnych ani metadanych chmury, także po przekierowaniu), do 3 przekierowań, 4 s, pierwsze 128 KB strony, bez ciasteczek i danych użytkownika. Gdy się nie uda, nazwą jest domena bez końcówki. Ikona to litera na kolorowym kaflu, jak w makiecie. Tekst makiety „Nazwę i ikonę…” zmieniony na „Nazwę każdej strony pobierzemy automatycznie.”, bo prawdziwej ikony nie pobieramy.

**Filtry, widoki, zaznaczanie, CSV**
24. Filtry i widoki wg `CMPageFilter` i `CMPageViews`, zapisane w ustawieniach tabeli (dotychczasowy kształt `FilterCond`, dochodzą `not_contains` i `equals`; „od” jest włącznie). Dawne widoki `websites` działają dalej, grupowanie znika. Bieżący filtr i wybrany widok zostają po odświeżeniu; szukanie nie.
25. CSV wg `CMPageImport`: istniejący parser (Excel, BOM, `;`, polskie liczby i daty), do 5000 wierszy i 1 MB. Nieznana opcja Wyboru/Statusu z pliku tworzy opcję (do 100), bo inaczej dane przepadłyby. „Pomiń wiersze…” domyślnie włączone. „Cofnij” usuwa wiersze i kolumny z importu na zawsze, bez Kosza. Eksport: podwiersze jako osobne wiersze z dodatkową kolumną „Wiersz nadrzędny”; import jej nie rozumie jako podwierszy, chyba że kolumna ma dokładnie tę nazwę: wtedy odtwarza podwiersze.
26. Zaznaczanie wg `CMPageBulk`; do 500 wierszy naraz. Duplikat: „X (kopia)”, razem z treścią; zdjęcia wskazują na ten sam plik.

**Karty i Tablica**
27. Karty wymagają kolumny Link, Tablica kolumny Status albo Wybór (Status ma pierwszeństwo). Wybrany widok zapisuje się. Tablica: przyciski „→” z makiety i dotychczasowe przeciąganie. Wiersze bez opcji mają na końcu kolumnę „Bez statusu” / „Bez wyboru”, tylko gdy takie są (makieta je gubi).

**Poza Stronami**
28. Kalendarz: warstwa „Strony” (dzień, tydzień, miesiąc, agenda), wpisy na cały dzień, okienko z makiety, „Ukryj daty ze Stron” z „Cofnij”. Ustawienie w profilu, to samo w Ustawienia → Kalendarz. Podwiersze też się pokazują. Wiersz z Kosza i strona z Kosza nie.
29. Pasek: grupa „Strony” z „+” (okno Nowa strona) i listą z licznikiem wierszy głównych; menu „⋯” strony, kolejność i ulubione jak dotąd. Grupa „Moduły” traci „+”, bo katalog jest pusty. ⌘K: „Nowa strona” zamiast „Dodaj moduł”; wynik wiersza otwiera panel.
30. Czytelność z 15.12 (tekst min. 11 px, szary `#6b6b73`, ramki pól wyboru `#8a8a86`, obszar kliknięcia 24–28 px) obowiązuje na nowych ekranach.

## Baza

Migracja `20261228100000_strony.sql`, przed wdrożeniem kodu; stary kod musi na niej działać. Niczego nie usuwa.

## Ryzyka

Duże tabele (do 5000 wierszy): tabela renderuje pierwsze 200 wierszy głównych i dokłada kolejne przy przewijaniu; filtr, suma i licznik liczą całość. Zdjęcia zajmują miejsce w Supabase: bez limitu łącznego, koszt w „Do decyzji”.
