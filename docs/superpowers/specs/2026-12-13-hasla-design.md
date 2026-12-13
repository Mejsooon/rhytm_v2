# Hasła (sejf) wg „Rhytm Data Design” — projekt

Data: 2026-12-13. Gałąź `feat/hasla-data-design`, jeden PR, jedna migracja `20261224100000_hasla_data_design.sql`.

## Po co

Kolejna sekcja redesignu webu (tylko laptop). Dziś Hasła to zwykła tabela z szyfrowanymi komórkami: nie widać, które hasła są słabe, powtórzone albo stare, a dodanie wpisu to wypełnianie komórek po kolei. Nowy ekran odpowiada na dwa pytania: gdzie mam to hasło i które trzeba zmienić.

Makiety (`docs/design/mockups/`, kanwa z 13.12 wieczorem): `CMPasswords`, `CMVaultLocked`, `CMVaultSetup`, `CMVaultReset`, `CMPasswordAdd`, `CMPasswordCategories`. **Notatki przy planszach są wiążące razem z makietami**; ten dokument ich nie powtarza, tylko uzupełnia.

## Cele

1. **Sejf odblokowany** (`/hasla`): pasek stanu z odliczaniem, raport bezpieczeństwa (6 liczb), tabela wpisów z kategoriami i szukaniem, szczegóły wpisu, historia dostępu.
2. **Sejf zablokowany, tworzenie i reset** według makiet, z licznikiem 5 prób.
3. **Okna:** dodawanie i edycja hasła z generatorem, kategorie.
4. **Dotychczasowe hasła** odblokowują się i odczytują tym samym hasłem głównym.

**Czego nie wolno zepsuć:** serwer nie dostaje hasła głównego ani żadnego jawnego sekretu; format szyfrogramu, klucz i sposób jego wyprowadzania zostają bez zmian; żaden zapisany wiersz sejfu nie jest przepisywany przez migrację.

Poza zakresem: telefon; `CMSettingsVault` (sekcja Ustawienia; zmieniają się tam tylko wspólne okna tworzenia i resetu sejfu); limit 25 haseł w planie Free (makieta Ustawień); Argon2id; import haseł z pliku; klucze i kody 2FA.

## Decyzje Mejsona (13.12)

- Ekran mówi prawdę o szyfrowaniu: „AES-256-GCM · PBKDF2”, nie „Argon2id”. Szyfrowanie się nie zmienia.
- 2FA to samo oznaczenie. Aplikacja nie przechowuje klucza i nie pokazuje kodów.
- Kategorie są własne, z oknem jak obszary w Projektach; nazwy kategorii, serwisy, loginy i adresy nie są szyfrowane.

## Podejścia

- **A. Nowy ekran na dotychczasowych danych (wybrane).** Wpisy zostają tam, gdzie są (strona systemowa „Hasła”), a migracja dokłada tylko dwie kolumny: „Zmienione” i „2FA”. Szyfrogramy, strażnicy w bazie, reset sejfu, Kosz, eksport i licznik w pasku działają dalej bez zmian.
- B. Osobna tabela haseł, jak w Nauce i Projektach: czystszy model, ale trzeba by przenieść szyfrogramy i napisać od nowa zabezpieczenia bazy. Ryzyko dla haseł bez korzyści dla Mejsona.
- C. Przebudowa wspólnej tabeli stron, żeby udawała makietę: najmniej nowego kodu w Hasłach, ale komplikuje tabelę, którą i tak czeka redesign w sekcji Strony.

## Dane i migracja

1. Strona systemowa „Hasła” każdego konta dostaje kolumny **„Zmienione”** (data) i **„2FA”** (pole wyboru), na pozycjach 6 i 7. `ensure_passwords_page` zakłada je nowym kontom. Druga próba niczego nie dubluje. Kolumny są stałe jak pozostałe.
2. **Migracja nie rusza wierszy.** Wpis bez daty zmiany pokazuje dzień, w którym go dodano (z `page_rows.created_at`, w strefie z profilu). Hasło nie może być starsze, niż mówi ta data, chyba że wpis powstał przez „Duplikuj” w dawnej tabeli.
3. Konto bez żadnej kategorii dostaje Praca, Studia, Prywatne (funkcja `hasla_domyslne_kategorie`, zawężona teraz do strony Haseł, bo obejmuje już także Subskrypcje).
4. **Kategorie** zostają opcjami kolumny „Kategoria”; wpis trzyma id. Trzy funkcje SQL, każda w jednej transakcji i z blokadą kolumny, żeby dwie karty nie zgubiły sobie zmian:
   - zapis (dodanie albo zmiana nazwy): 1–30 znaków bez zbędnych spacji, bez powtórzeń niezależnie od wielkości liter, nazwa „Wszystkie” zajęta;
   - usunięcie z przeniesieniem wpisów; ostatniej kategorii nie da się usunąć; gdy znika domyślna, domyślną zostaje ta, do której poszły wpisy; zwraca dane do cofnięcia;
   - cofnięcie usunięcia: kategoria wraca na swoje miejsce, a wpisy, których nikt w międzyczasie nie przeniósł, wracają do niej.
5. Wpisy w Koszu przechodzą do innej kategorii po cichu razem z żywymi. Gdy kategoria ma wpisy tylko w Koszu, idą do „Prywatne”, a gdy jej nie ma, do pierwszej.
6. Wpis bez kategorii albo z nieistniejącą należy do kategorii domyślnej (`default_option`, potem „Prywatne”, potem pierwsza). Tak samo liczą to ekran i funkcje SQL.
7. Funkcja SQL liczy osobno hasła i notatki do okna resetu (z Koszem).
8. Stary kod działa po migracji (pokaże dwie dodatkowe kolumny). Nowy kod na starej bazie nie działa, więc migracja idzie przed scaleniem.

## Reguły

### Raport bezpieczeństwa

1. Po odblokowaniu przeglądarka odszyfrowuje wszystkie hasła, liczy dla każdego siłę, długość i powtórzenia, a jawny tekst od razu porzuca. Zostają wyniki i odciski haseł (HMAC z losowym kluczem, który żyje tylko w pamięci); po nich okno i szczegóły rozpoznają powtórzenia. Notatek nie odszyfrowuje. Po zmianie wpisu raport liczy się od nowa. Blokada kasuje wyniki.
2. Siła (0–4), progi, kolory, „stare” (ponad 365 dni) i wynik (85% hasła bez problemów + 15% włączone 2FA) jak w skrypcie makiety. Teksty o słabym haśle mówią „za krótkie albo za proste”, bo opis z makiety („mniej niż 12 znaków albo bez cyfr i symboli”) nie zgadza się z jej własnym liczeniem.
3. **Wpis bez hasła** (po resecie) ma problem „brak hasła” i obniża wynik, ale nie liczy się jako słaby, powtórzony ani stary. Makieta daje takim wpisom dobry wynik.
4. **Hasło, którego nie da się odszyfrować**, ma problem „nie da się odczytać” i też obniża wynik. Nie można go skopiować ani pokazać; edycja nie rusza go, dopóki nie wpiszesz nowego. Tak samo notatka.
5. Pusty sejf: wynik „—”, zera w pozostałych, w tabeli „Brak haseł” z „Dodaj hasło”.

### Tabela i szczegóły

6. Na start wybrany jest pierwszy wpis z listy; po usunięciu żaden. Filtr problemu, zakładka i szukanie działają razem; klik w problem wraca do „Wszystkie”. Wybrany wpis zostaje w szczegółach, nawet gdy filtr go ukrył.
7. Podgląd i kopiowanie działają jak dziś: odszyfrowanie na żądanie, w pamięci. „Pytaj o hasło przy podglądzie” obejmuje podgląd, kopiowanie hasła i otwarcie edycji, także z nowym hasłem. Zmiana wybranego wpisu chowa odsłonięte hasło i notatkę.
8. Schowek czyści się po 30 s, przy blokadzie i przy wyjściu z ekranu, jak dziś, chyba że Mejson wyłączył to w Ustawieniach; wtedy komunikat nie obiecuje czyszczenia.
9. Adres otwiera się w nowej karcie tylko jako `http` albo `https`; adres bez przedrostka dostaje `https://`. Wszystko inne jest zwykłym tekstem. Pusty adres to „—”.
10. **Historia dostępu:** ostatnie 5 zdarzeń wpisu na tym urządzeniu („Odszyfrowano tutaj”, „Skopiowano hasło”, „Zmieniono hasło”) i na końcu data ostatniej zmiany. W pamięci przeglądarki leżą tylko id wpisu, rodzaj i godzina; bez nazw i haseł, osobno dla każdego konta, najwyżej 200 zdarzeń. Reset sejfu ją kasuje.

### Dodawanie i edycja

11. Nowy wpis wymaga serwisu, loginu i hasła. Przy edycji wymagane pole może zostać puste tylko wtedy, gdy było puste wcześniej (wpisy sprzed zmiany i po resecie) albo nie da się go odczytać, więc da się zmienić kategorię bez wpisywania hasła.
12. Dodawanie otwiera się z wygenerowanym, ukrytym hasłem, jak w makiecie. Generator losuje kryptograficznie (`crypto.getRandomValues`), bez przewagi żadnego znaku, i zawsze daje co najmniej jeden znak z każdego włączonego zestawu.
13. Edycja zapisuje tylko zmienione pola. „Zmienione” przestawia się na dziś tylko wtedy, gdy zmieniło się hasło.
14. **Dwie karty:** zapis niesie wersję wpisu, sprawdzaną w samym zapisie. Gdy wpis zmienił się albo zniknął gdzie indziej, okno zostaje otwarte z treścią, mówi o tym i nie nadpisuje nowszego hasła. Tak samo „Cofnij” i usuwanie: komunikat o sukcesie jest tylko wtedy, gdy coś naprawdę się zmieniło. Zapis do kategorii usuniętej w innej karcie też jest odrzucany.
15. **„Cofnij”** po edycji przywraca poprzednie szyfrogramy, a po usunięciu wyjmuje wpis z Kosza. Cofnięte dodanie trafia do Kosza. Po blokadzie „Cofnij” nadal działa, bo nie potrzebuje klucza; po resecie sejfu odmawia.
16. Usunięty wpis leży w Koszu 30 dni, jak dziś.
17. **Nowe hasło nie ginie przez automatyczną blokadę.** Typowy przypadek: generujesz hasło, zmieniasz je w serwisie w innej karcie, a sejf w tym czasie się blokuje. Okno znika razem z jawnym tekstem, ale szkic zostaje w pamięci karty zaszyfrowany kluczem sejfu i po odblokowaniu okno wraca z treścią. Szkic nie trafia na dysk ani na serwer; znika po zapisie, odrzuceniu, resecie i zamknięciu karty. Zamknięcie okna ze zmienionym hasłem (Esc, tło, X, „Anuluj”) najpierw pyta, czy je odrzucić. Jawny tekst żyje tylko w otwartym oknie. Pola nie są przechwytywane przez menedżery haseł (te same zabezpieczenia co dziś).
18. „Zmień na nowe hasło” i „Wygeneruj nowe” otwierają edycję z nowym, widocznym hasłem; stare działa, dopóki nie zapiszesz.

### Blokada, tworzenie i reset

19. Przy zamkniętym sejfie **nie wyświetlamy wpisów**: pod kartą jest rozmyty szkielet i sama ich liczba. Dziś pod rozmyciem leży prawdziwa tabela z nazwami serwisów. To prywatność ekranu: serwisy, loginy i adresy nie są szyfrowane, więc serwer nadal wysyła je do zalogowanej przeglądarki.
20. **Licznik prób:** 5 błędnych haseł głównych z rzędu blokuje zgadywanie na 5 minut. Wspólny dla wszystkich kart tej przeglądarki i dla każdego miejsca, które pyta o hasło główne (odblokowanie, podgląd, zmiana hasła). Liczy się osobno dla każdego konta. Dobre hasło i reset go zerują. Próba liczy się dopiero po sprawdzeniu z aktualnym kluczem z serwera, więc hasło zmienione na innym urządzeniu ani błąd sieci nie zabierają prób. Karta pokazuje, ile zostało prób albo czasu. To ochrona przed kimś przy Twoim komputerze: kto skopiuje zaszyfrowane dane, ten ją obejdzie, więc właściwą ochroną pozostaje mocne hasło główne.
21. Nowe hasło główne musi spełniać wszystkie trzy wymagania z makiety **i** dotychczasowy próg „Mocne”. Istniejące hasło główne działa bez względu na nowe wymagania. Zmiana hasła w Ustawieniach zostaje przy obecnych zasadach do sekcji Ustawienia.
22. Na `/hasla` tworzenia sejfu nie da się anulować (makieta), bo bez sejfu nie ma tu co robić; w Ustawieniach „Anuluj” zostaje.
23. Okno resetu liczy osobno hasła i notatki, razem z Koszem, bo reset czyści też Kosz. Gdy liczby nie da się odczytać, pokazuje „—”, jak dziś.
24. Reset zostawia serwisy, loginy, adresy, kategorie, oznaczenia 2FA i daty.
25. Przeglądarka bez wymaganego szyfrowania widzi sam komunikat. Gdy nie uda się wczytać sejfu, ekran pokazuje błąd i „Spróbuj ponownie” (dziś zostaje pusty).
26. Czas auto-blokady w tekstach i na pasku pochodzi z Ustawień (1, 5, 15 albo 60 min), a nie ze stałych 5 min z makiety. Blokada po błędnych próbach trwa zawsze 5 min.

## Co znika

Z tabelą stron odchodzą z Haseł: edycja w komórkach, sortowanie, grupowanie, ukrywanie kolumn, własne widoki, tablica, zaznaczanie wielu wierszy i eksport CSV jawnych kolumn. Makieta ich nie ma; pełny eksport JSON w Ustawieniach zostaje. Kod tabeli stron obsługujący tylko Hasła (komórka Sekret, tryb modułu) usuwamy. Zabezpieczenia po stronie serwera i bazy oraz ich testy zostają bez zmian.

## Zachowania, których makieta nie rozstrzyga (decyzje Claude)

1. **Wpisy bez daty zmiany** pokazują dzień dodania (Dane 2). Koszt pomyłki: jeden warunek.
2. **Brak hasła i nieczytelne hasło obniżają wynik** (reguły 3–4). Koszt: jeden warunek.
3. **Licznik prób działa w przeglądarce**, wspólnie dla kart (reguła 20). Koszt: mały.
4. **Historia dostępu** pamięta 5 zdarzeń na wpis (reguła 10). Koszt: jedna stała.
5. **Edycja nie wymaga pól, które były puste** (reguła 11). Koszt: walidacja.
6. **Nowe hasło główne musi mieć wielką literę, cyfrę i symbol**, nawet bardzo długie (reguła 21, makieta). Koszt: jeden warunek.
7. **Cofnięte dodanie trafia do Kosza** (reguła 15). Koszt: mały.
8. **Znikają sortowanie, grupowanie i eksport CSV** (sekcja „Co znika”). Koszt: średni, trzeba by je zaprojektować na nowo.
9. **Przy zamkniętym sejfie nie widać nazw serwisów** (reguła 19, makieta). Koszt: jeden ekran.
10. **Ekran na całą szerokość** mimo `max-width` w makiecie. Koszt: jedna klasa.
11. **„Odporne na komputery kwantowe”** zostaje, bo to prawda o AES-256. Dymek wyjaśnia PBKDF2 zamiast Argon2id. Koszt: tekst.
12. **Szkic wraca po odblokowaniu, a zamknięcie okna z nowym hasłem pyta** (reguła 17); makieta gubi je bez słowa. Koszt: jedno pytanie.
13. **Poprzednie hasło nie jest przechowywane.** Po zapisie nowego stare odzyskasz tylko przyciskiem „Cofnij”. Koszt: średni, historia haseł byłaby osobną funkcją.
14. **Szukanie w Ctrl K** nadal nie pokazuje wpisów sejfu. Koszt: brak, tak jest dziś.

## Pułapki w obecnym kodzie

- `updateRow`, `deleteRow` i `restoreRow` nie sprawdzają wersji i odpowiadają „ok”, gdy nie zmieniły żadnego wiersza; żadna (także `addRow`) nie zwraca wersji. Wersja to tekst z bazy, bo data w JavaScript gubi mikrosekundy. Wszystkie zapisy sekretu muszą dalej przechodzić przez tę samą kontrolę kształtu i generacji.
- Zapis z nieznaną kolumną kończy się „ok” bez zapisu (błąd z Projektów). Brak którejś z ośmiu kolumn musi zatrzymać ekran komunikatem, a nie zgubić wartość.
- Odszyfrowywanie jest asynchroniczne: wynik, który przyszedł po blokadzie, zmianie wpisu albo wyjściu z ekranu, trzeba porzucić (jawny tekst i schowek).
- `ensure_passwords_page` trzeba oprzeć na najnowszej wersji (z `20261210100000`), nie na tej z kategorii. Dokładanie kolumn wymaga `rhytm.system_write`.
- `normalizeValue` zamienia nieznaną kategorię na brak i mówi „ok”.
- Szyfrogram ma limit 8192 znaków (ok. 6 KB tekstu); za długa notatka zostawia okno otwarte z komunikatem.
- `confirmReveal` po blokadzie zwraca `false`; nie wolno wtedy otworzyć okna edycji.
- Opcje kategorii z dawnych tabel mogą mieć kolory i nazwy do 60 znaków; kolor ignorujemy, a za długa nazwa zostaje, dopóki jej nie zmienisz.
- `VaultSetup` i `VaultResetDialog` są też w Ustawieniach; e2e (`sejf`, `visual`, `search`) używa tabeli, nazw okien i stopki „N haseł · sekrety nie są przeszukiwane”.

## Animacje

Z makiety: wejście paneli, pasek odliczania, pasek siły, przeliczanie liczb, wejście karty blokady. `prefers-reduced-motion` je wyłącza.

## Testy i sprawdzenie

- **Logika:** siła i progi, powtórzenia, stare (granica 365 dni), wynik (pusty sejf, brak hasła, nieczytelne), generator (długość, zestawy), domyślna kategoria, adres (`javascript:` i inne odrzucone), licznik prób (kilka kart, dwa konta, hasło zmienione na innym urządzeniu, błąd sieci, upływ czasu, cofnięty zegar, zablokowana pamięć przeglądarki), historia bez jawnych danych.
- **Bezpieczeństwo:** dotychczasowe testy sejfu, akcji i bazy zostają; w `passwords_module.test.sql` zmienia się tylko lista stałych kolumn (z 6 na 8). Dochodzi: stary szyfrogram i stary klucz odczytują się po zmianach, zapis z nieaktualną wersją nie nadpisuje, szkic po blokadzie jest zaszyfrowany i wraca, blokada w trakcie odszyfrowywania niczego nie odsłania ani nie kopiuje.
- **pgTAP:** kolumny u nowych i istniejących kont, dwukrotne uruchomienie, **wiersze i szyfrogramy identyczne przed i po**, kategorie (nazwy, powtórzenia, ostatnia, Kosz, wpisy bez kategorii, cofnięcie), cudze dane, brak dostępu dla `anon`, reset sejfu.
- **Ekrany:** kilka testów zachowania („Cofnij”, walidacja okna, blokada zamyka okno, filtr problemu).
- **e2e:** `e2e/sejf.spec.ts` przechodzi na nowy ekran i zachowuje wszystkie kontrole: żadne żądanie ani pamięć przeglądarki nie zawiera hasła, szyfrogram naprawdę wychodzi, reset czyści sekrety. Dochodzi sprawdzenie, że przy zamkniętym sejfie nie widać nazwy serwisu. Test bez zbędnych ponownych wyprowadzeń klucza, bo dziś zbliża się do limitu 120 s.
- **Wygląd:** zrzuty 1440 i 1920 px obok 6 makiet, na tymczasowej stronie `src/app/dev/…`, usuwanej przed commitem.

## Wdrożenie

Zielone CI → Mejson puszcza migrację → sprawdzenie listy migracji → „scal do main”. Migracja nie dotyka wpisów ani kluczy. Po wdrożeniu Mejson otwiera Hasła, odblokowuje sejf dotychczasowym hasłem głównym i sprawdza jedno stare hasło. Cofnięcie aplikacji do wersji sprzed scalenia jest bezpieczne: stary ekran czyta te same dane (tylko nie przestawia daty „Zmienione”).
