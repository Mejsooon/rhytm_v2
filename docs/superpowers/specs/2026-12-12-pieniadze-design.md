# Pieniądze wg „Rhytm Data Design” — projekt

Data: 2026-12-12. Gałąź `feat/pieniadze-data-design`, jeden PR, jedna migracja.

## Po co

Kolejna sekcja redesignu webu (tylko laptop). Dzisiejszy moduł Subskrypcje zna tylko odnowienia. Pieniądze łączą go ze starym pomysłem „Budżet” (etap 12 z `stan-projektu.md`, który przez to znika z planu): ile przyszło, ile wyszło, na co i ile jeszcze można wydać.

Makiety (`docs/design/mockups/`, sumy zgodne z kanwą z 12.12 wieczorem): `CMMoney` (miesiąc; inne parametry to `CMMoneyPrev`, `CMMoneyAdd`, `CMMoneyTransfer`, `CMMoneyAccount`, `CMMoneyCategory`) i `CMMoneySubs` (subskrypcje; `CMMoneySubsAdd`, `CMMoneySubsCards`). Mejson dołożył konta, przelewy, własne kategorie i poprzednie miesiące w trakcie rozmowy. W gotowych sekcjach nic się na kanwie nie zmieniło.

## Cele

1. **Miesiąc** (`/pieniadze`, starszy: `?miesiac=2026-10`): odczyt 6 liczb z dymkami, wydatki dziennie, budżety kategorii, transakcje, najbliższe płatności, struktura wydatków, konta, ostrzeżenie o limicie.
2. **Subskrypcje** (`/pieniadze/subskrypcje`): odczyt, podział na rodzaje, tabela i karty, najbliższe 30 dni, przełączniki Kalendarza i Dziś, wniosek o dwóch chmurach.
3. **Okna:** transakcja (wydatek, przychód, stała płatność, przelew), konto, kategoria, subskrypcja, usuwanie.
4. **Każde odnowienie to prawdziwa transakcja** w „Stałych płatnościach”, zapisana raz z ceną z chwili zapisu.
5. **Import wyciągu** z pliku CSV banku.

Poza zakresem: telefon, połączenie z bankiem, kategoria Podróże (dojdzie z sekcją Podróże), powiadomienie „Przekroczony limit” i limity planu Free (sekcja Ustawienia), transakcje w Koszu (sekcja Kosz), moduł Pieniądze do wyboru w onboardingu.

## Decyzje Mejsona (12.12)

- Konta, przelewy, kategorie i starsze miesiące działają tak, jak w nowych makietach i notatkach na kanwie.
- Import wyciągu od razu, prosty kreator.
- Odnowienie w Kalendarzu zostaje **w dniu płatności**. Dzień wcześniej przychodzi powiadomienie i kartka na Dziś. Teksty „trafiają do Kalendarza dzień wcześniej” z makiet zmieniamy na „przypomnienie dzień wcześniej”.
- Stara tabela Subskrypcji (własne kolumny i widoki) znika z ekranu. Dane zostają w bazie i w eksporcie.
- Limity na start puste.

## Podejścia

- **A. Subskrypcje zostają w wierszach strony systemowej, nowe tabele tylko na pieniądze (wybrane).** Bez migracji istniejących danych. Powiadomienia, Kalendarz, Dziś, Kosz, Ctrl K i pasek boczny czytają to, co dotąd.
- B. Subskrypcje w osobnej tabeli: czystszy model, ale wymaga przeniesienia danych z produkcji i przepisania wszystkich tych miejsc, a na ekranie nic nie zmienia.
- C. Odnowienia liczone w locie, bez zapisu: zmiana ceny, wstrzymanie albo usunięcie przepisywałyby historię i salda.

## Dane i migracja

`20261221100000_pieniadze.sql` z testem pgTAP. Tylko dokłada; stary kod działa po niej bez zmian. Wszystkie tabele mają `user_id` (kasowane z kontem użytkownika), RLS „własne wiersze, własne powiązania” i granty dla `authenticated` i `service_role`, i wchodzą do eksportu danych.

- **`money_settings`** (jeden wiersz na użytkownika): `default_account_id`, `renewals_from` (od którego dnia szukać niezapisanych odnowień).
- **`money_accounts`**: nazwa, typ (`own`/`card`/`cash`/`savings`), bank albo podpis, `start_amount` i `start_date` (puste = saldo nieustawione), `start_set_at`, pozycja, `archived_at`, `deleted_at`. Nazwa bez powtórzeń.
- **`money_categories`**: nazwa, kolor z 12 z makiety, `system_key` (`fixed` = Stałe płatności, `other` = Inne), pozycja, `deleted_at`.
- **`money_limits`** (`category_id`, `month`): kwota albo brak limitu od tego miesiąca. Obowiązuje najnowszy wpis nie późniejszy niż oglądany miesiąc, więc zmiana nie przepisuje historii.
- **`money_transactions`**: rodzaj (`expense`/`income`/`transfer`/`correction`), data, opis, kwota `numeric(12,2)` (dodatnia; korekta ze znakiem), kategoria (tylko wydatek), „inne” przy przychodzie, konto, konto docelowe (tylko przelew), `subscription_row_id` i `renewal_date` (razem niepowtarzalne), `import_id` i `import_key` (data, kwota i opis z pliku banku), `created_at`, `deleted_at`. O tym, że to odnowienie, mówi samo `renewal_date`.
- **`money_subscriptions`** (`row_id` → wiersz strony): konto, z którego schodzi płatność. Brak wpisu albo konto w archiwum = konto domyślne.
- **`profiles.today_show_renewals`** (domyślnie tak).
- **Klucze obce:** trwałe usunięcie subskrypcji zeruje tylko `subscription_row_id` (bez `check` na parę z datą) i zostawia transakcję. Usunięte konto zeruje konto domyślne i konto subskrypcji. Limity znikają z kategorią.
- `purge_trash` usuwa też skasowane ponad 30 dni temu transakcje, a potem konta i kategorie, do których nic się nie odwołuje. Pomija transakcje z `renewal_date` nie wcześniejszym niż `renewals_from`, bo inaczej usunięte odnowienie by wróciło. Ta funkcja czyści Kosz wszystkim, więc błąd w jednym wierszu nie może jej zatrzymać (test pgTAP).
- `claim_due_notifications` zostaje bez zmian: powiadomienia prowadzą na `/strony/<id>`, a kod przekierowuje dalej.

**Start:** pierwsze wejście zakłada 3 konta bez salda (Konto osobiste, Karta — domyślne, Oszczędności), 7 kategorii z makiety bez limitów i ustawia szukanie odnowień od 1. dnia bieżącego miesiąca. Jedna funkcja SQL z blokadą, więc dwa równoległe wejścia nie założą zestawu dwa razy.

## Reguły

### Odnowienia jako transakcje

1. Przy wejściu do Pieniędzy zapisujemy brakujące odnowienia aktywnych subskrypcji od `renewals_from` do dziś (strefa z profilu), z bieżącą ceną i kontem; daty liczy istniejące `renewalDates`. Powtórzenie jest niemożliwe (para subskrypcja i data), także dla transakcji usuniętej przez użytkownika. Dopiero po udanym zapisie `renewals_from` przesuwa się na dziś.
2. **Zaległe odnowienia zapisujemy także przed każdą zmianą subskrypcji:** edycją, wstrzymaniem, wznowieniem, usunięciem i przywróceniem (również z Kosza). Inaczej wstrzymanie zgubiłoby opłacony miesiąc, zmiana ceny zapisałaby złą kwotę, a wznowienie dopisałoby okres przerwy.
3. Historia się nie zmienia, gdy potem zmieni się subskrypcja. Transakcję z odnowienia można edytować i usunąć jak każdą inną; odznaka „subskrypcja” zostaje, także po usunięciu subskrypcji. „Duplikuj na dziś” tworzy zwykły wydatek, bez powiązania z subskrypcją i importem.
4. **Subskrypcja bez ceny, z ceną 0 albo bez daty** (takie wiersze mogą już być w bazie) nie tworzy transakcji i nie blokuje pozostałych. Liczy się jako aktywna, do sum wnosi 0, a w tabeli ma „—”.
5. **Nowa data odnowienia** najwcześniej jutro. Dzień bazowy zostaje, gdy w edycji nie zmieniono ani daty, ani cyklu, więc płatność z 31. nie przesunie się na stałe na 28. Przy zmianie cyklu bazą jest data widoczna w oknie.

### Liczby

6. Wydatki i przychody to tylko te dwa rodzaje. Przelew i korekta zmieniają wyłącznie salda.
7. **Limit „Stałych płatności”** bez ręcznej kwoty = zapłacone + odnowienia do końca miesiąca; w zamkniętym miesiącu = zapłacone.
8. **Limit dzienny** = suma limitów bez „Stałych” / dni miesiąca. **Tempo** porównuje wydatki w kategoriach z limitem z planem na dziś. Kategorie bez limitu nie wchodzą do żadnej z tych liczb.
9. **Saldo** = kwota startowa + wszystko po dniu startu; z samego dnia startu tylko to, co dopisano później ręcznie (wiersze z importu z tego dnia są już w saldzie). W starszym miesiącu: stan na jego koniec, a konto zaczęte później jest ukryte i nie wchodzi do sumy.
10. „Saldo teraz” podaje stan docelowy, a różnicę liczy baza w chwili zapisu i zapisuje jako korektę z dziś.
11. Jedna definicja dla wszystkich ekranów: aktywne subskrypcje, suma miesięczna i następne odnowienie liczy ta sama funkcja, zawsze ze strony systemowej, dla Pieniędzy, paska bocznego, Dziś i Ctrl K.

### Konta

12. Konto z transakcjami można tylko zarchiwizować (znika z wyboru i z sumy, da się przywrócić), puste usunąć. Ostatniego aktywnego nie można ani zarchiwizować, ani usunąć.
13. Domyślne jest zawsze aktywne. Gdy trafia do archiwum albo znika, domyślnym w tym samym zapisie zostaje pierwsze aktywne. Przełącznika nie da się wyłączyć na koncie domyślnym, tylko włączyć na innym. Subskrypcja z konta, którego już nie ma, schodzi z domyślnego.

### Zapisy wieloetapowe i „Cofnij”

14. Subskrypcja z kontem, konto z korektą, usunięcie kategorii z przeniesieniem transakcji i limit zapisują się jedną funkcją SQL albo jednym zapytaniem, w całości lub wcale.
15. „Cofnij” przywraca dokładny poprzedni stan: transakcję z tą samą datą utworzenia (od niej zależy saldo), limit albo jego brak, konto razem z korektą i poprzednim kontem domyślnym, wznowienie subskrypcji razem z odnowieniem, które zdążyło się zapisać, a przy kategorii dokładnie te transakcje, które przeniosło usunięcie. Transakcje, konta i kategorie usuwamy miękko, więc nic nie trzeba odtwarzać.

### Import wyciągu

16. Kroki: plik (CSV do 1 MB, 2000 wierszy, UTF-8 albo Windows-1250, wiersze opisu nad tabelą pomijane) → konto i kolumny data / opis / kwota, rozpoznane wstępnie → podgląd z kategorią i zaznaczeniem → zapis jednym zapytaniem, z „Cofnij” dla całości.
17. **Powtórzenia** szukamy po oryginalnych danych z banku, więc zmiana opisu po imporcie niczego nie dubluje, a transakcja usunięta po imporcie nie wraca sama. Wpis ręczny o tej samej kwocie i koncie, do 3 dni od wiersza, też go odznacza („podobna do wpisu »…«”), bo bank pisze inny opis. Powtórzenia są odznaczone; dwie takie same kawy z jednego dnia wchodzą obie.
18. **Płatność podobna do zapisanego odnowienia** (ta sama kwota, do 3 dni różnicy, dowolne konto) jest odznaczona z podpisem „już jest jako odnowienie”, a gdy konto się różni, podpis to mówi. Inaczej Netflix policzyłby się dwa razy.
19. **Przelew własny:** wiersz podobny do zapisanego przelewu (konto po dowolnej stronie, kwota, do 3 dni) jest odznaczony. Każdy inny wiersz można w podglądzie oznaczyć jako przelew i wskazać drugie konto, żeby nie wszedł jako wydatek albo przychód.
20. Kategoria pochodzi z ostatniej transakcji o tym samym opisie z banku albo wpisanym ręcznie, inaczej „Inne”. Wiersze z nieczytelną datą lub kwotą i z datą w przyszłości są pokazane jako pominięte, z powodem.
21. Podgląd pokazuje saldo konta po imporcie. Po zapisie toast ma „Popraw saldo” obok „Cofnij”, bo wcześniejsza korekta mogła już objąć te zakupy.

## Zachowania, których makieta nie rozstrzyga (decyzje Claude)

1. **Data transakcji** najpóźniej dziś (makieta pozwala do końca miesiąca), bo przyszły wydatek zmieniałby dzisiejsze saldo. Wstecz bez ograniczenia; starszy wpis odsłania starszy miesiąc w strzałkach. Pole daty z kalendarzykiem, jak w Sporcie. Koszt: jeden warunek.
2. **Przełącznik „w kalendarzu” przy jednej subskrypcji** ukrywa ją w Kalendarzu i wyłącza jej powiadomienie oraz kartkę na Dziś (istniejąca kolumna `remind`, dotąd zawsze włączona). Koszt: rozdzielenie na dwa przełączniki.
3. **Kartka na Dziś** pokazuje się dzień przed płatnością i w jej dniu, jak mówi makieta; dziś widać ją zawsze. To jedyna zmiana w gotowym ekranie Dziś. Koszt: jeden warunek.
4. **„+40 zł od października”** to suma subskrypcji dodanych w tym miesiącu. Zmian cen i wstrzymań nie śledzimy. Koszt: mały.
5. **Wniosek o chmurach** pojawia się przy co najmniej dwóch aktywnych w rodzaju „Chmura” i proponuje wstrzymać tańszą. Bez nich karty nie ma. Koszt: jedna reguła.
6. **Rodzaje** to dotychczasowe kategorie Subskrypcji, razem z „Inne” i własnymi, jeśli są. Koszt: brak.
7. **Bez limitów** nagłówek i odczyt nie mówią o tempie, a w „Wydatki dziennie” nie ma linii limitu. Bez przychodów „Zostaje z przychodów” pokazuje „—”. Koszt: teksty.
8. **Waluta** z profilu, sam symbol, bez przeliczania. Koszt: mały.
9. **Usunięta transakcja** nie trafia do Kosza (makieta Kosza ma tylko subskrypcje): „Cofnij” w toaście, potem znika z bazy po 30 dniach. Subskrypcja trafia do Kosza jak dotąd. Koszt: lista w Koszu.
10. **Bez limitu pozycji w planie Free** (makieta Ustawień pokazuje 15), do sekcji Ustawienia. Koszt: jeden wyzwalacz w bazie.
11. **Import CSV subskrypcji** zostaje na obecnym oknie, bez tworzenia nowych kolumn, których nie byłoby widać. Koszt: brak.
12. **Adresy:** w pasku bocznym „Pieniądze” (licznik = aktywne subskrypcje), `/subskrypcje` przekierowuje do `/pieniadze/subskrypcje`. Koszt: brak.

## Pułapki w obecnym kodzie

- `loadRenewals` nie patrzy na `remind`, a powiadomienia patrzą; Kalendarz i Dziś muszą zacząć.
- `restoreRow` z Kosza nie zna Pieniędzy: przed przywróceniem subskrypcji trzeba zapisać zaległe odnowienia.
- Niesystemowe strony z szablonu Subskrypcji dalej są w Kalendarzu; Pieniądze biorą tylko stronę systemową. `load-subscriptions-card.ts` szuka strony bez `is_system` i przy dwóch stronach gubi kartę na Dziś i dane w Ctrl K; poprawiamy przy okazji.
- Pasek boczny, Dziś i Ctrl K różnie liczą dziś subskrypcje bez ceny; po zmianie liczą tak samo.
- PostgREST ucina odczyt do 1000 wierszy: sumy miesięcy i salda liczy SQL, a listę miesiąca czytamy stronami.
- Kwoty sumujemy w groszach, nie we float.
- Dymek odnowienia w Kalendarzu, wyszukiwarka, powiadomienia i e2e mają w sobie stare adresy i nazwy.

## Animacje

Z makiet: wejście paneli, wzrost słupków po kolei, rośnięcie pasków i przyrostu w podglądzie okna, przeliczanie liczb przy każdej zmianie (`NumberTicker`), podświetlenie nowego wiersza, przygaszanie pozostałych kategorii przy filtrze. `prefers-reduced-motion` je wyłącza.

## Testy i sprawdzenie

- Logika: odczyt miesiąca bieżącego i zamkniętego, limity z historią, limit „Stałych”, tempo, saldo z dniem startu, brakujące odnowienia (31. dzień, wstrzymanie, wznowienie, zmiana ceny, usunięta transakcja), parser wyciągów, powtórzenia.
- pgTAP: RLS i cudze powiązania, start dwa razy, niepowtarzalność odnowień, korekta salda, konto domyślne w archiwum, usunięcie kategorii i cofnięcie, czyszczenie po 30 dniach (konto domyślne, konto subskrypcji, usunięta subskrypcja, usunięte odnowienie), brak dostępu dla `anon`.
- Ekrany: kilka testów zachowania („Cofnij”, walidacja okien, filtr kategorii, tylko odczyt limitu w starszym miesiącu). Stare testy ekranów Subskrypcji usuwamy.
- e2e: test pełnej tabeli z kwotą cykliczną (`pages.spec.ts:312`) przechodzi na niesystemową stronę z szablonu, zrzut starej tabeli Subskrypcji (`visual.spec.ts:837`) zastępuje nowy ekran. Reszta to poprawione selektory i dwa nowe przebiegi: dodanie wydatku z „Cofnij” oraz odnowienie widoczne jako transakcja.
- Wygląd: zrzuty 1440 i 1920 px obok makiet na tymczasowej stronie `src/app/dev/…`, usuwanej przed commitem. Ekrany na całą szerokość okna.

## Wdrożenie

Zielone CI → Mejson puszcza migrację → sprawdzenie listy migracji → „scal do main”. Nowy kod nie działa na starej bazie.
