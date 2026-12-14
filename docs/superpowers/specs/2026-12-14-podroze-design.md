# Podróże wg „Rhytm Data Design”: projekt (14.12)

## Po co

Wyjazd w jednym miejscu: termin, rezerwacje z kodami i płatnościami, plan dni na mapie, budżet, lista do spakowania. Reszta aplikacji wie o wyjeździe: Kalendarz pokazuje pasek i bloki, stałe zajęcia znikają na jego czas, Dziś ma kartę wyjazdu, a Pieniądze dostają tylko to, co zapłacone.

Makiety (kanwa 14.12 wieczór, commit `4a03fc9b`): `CMTravel`, `CMTravelAdd`, `CMTravelEmpty`, `CMTravelDelete`, `CMTrip`, `CMTripNew`, `CMTripEdit`, `CMTripBooking`, `CMTripDeposit`, `CMTripPoint`, `CMTripPlace`, `CMTripPacking`, `CMCalendarTrip`, `CMTodayTripSoon`, `CMTodayTripFly`, `CMTodayTrip`, zmieniony `CMMoney`. Notatki kanwy (klucze `tr-cmn-*`, `cal-cmn-CMCalendarTrip`, `cmn-CMTodayTrip*`, `pn-cmn-CMMoney*`) są częścią wymagań. Gdy spec i makieta się różnią, wygrywa spec.

Poza zakresem (sekcja Ustawienia): powiadomienia o wylocie, check-inie i płatności, limit 3 zaplanowanych podróży w planie Free. Poza zakresem (Onboarding): krok modułów. Tylko laptop.

## Odpowiedzi Mejsona

1. Mapa trasy: prawdziwe dane (OpenStreetMap). Zewnętrzne darmowe serwery mogą widzieć oglądany obszar i szukane nazwy.
2. Pieniądze, Kalendarz, Dziś i brakujące ekrany: według nowych makiet.

## Podejścia

- **Stałe bloki na czas wyjazdu.** (a) Liczyć pominięcia przy każdym odczycie: około 15 miejsc w kodzie i wysyłka powiadomień w SQL, łatwo któreś przeoczyć. (b) **Wybrane:** zapisać je jako istniejące odwołania (`block_exceptions`, `template_skips`) z kolumną `trip_id`; wszystkie miejsca już je szanują. Zgodność pilnuje baza (wyzwalacze).
- **Płatności.** (a) Osobna tabela wpłat i lustrzane transakcje: dwa źródła prawdy. (b) **Wybrane:** jedna tabela `money_transactions` z `trip_id` i `booking_id`; wyjazd „poza Pieniędzmi” ma transakcje z `outside = true`, których Pieniądze nie liczą.
- **Bloki wyjazdu w Kalendarzu.** (a) Prawdziwe bloki: liczyłyby się do statystyk i pytały o potwierdzenie, a makieta tego zabrania. (b) **Wybrane:** wpisy liczone z planu i rezerwacji (jak terminy kursów), z przeciąganiem zapisującym plan.

## Dane (migracja `20261226100000_podroze.sql`, tylko dokłada)

Wszystkie tabele: `user_id default auth.uid()`, RLS na właściciela, klucze złożone `(id, user_id)`, kaskada z konta, `deleted_at` tam, gdzie jest Kosz.

- **trips**: title (1–60), country (≤60), route (≤60, np. „WAW → LIS”), lat/lon/tz (puste = miejsca nie znamy), start_date, end_date (0–30 nocy), people 1–20, budget 1–100000, stay, stay_address, stay_lat, stay_lon, template (`city|mountain|beach` albo null), color (5 kolorów makiety: `#c2410c #3f7350 #2f5fd0 #be185d #3f3f46`), in_calendar, in_money, keep text[] (nazwy zabranych stałych zajęć), restored text[] (pojedynczo przywrócone: `b:<blok>:<data>` albo `t:<szablon>:<data>`), packing_seen, created_at, deleted_at.
- **trip_points**: trip_id, day (1..31, numer dnia wyjazdu), start_min, end_min (minuty, oba opcjonalne; koniec > start), title (1–120), cost ≥ 0, in_calendar, place, address, lat, lon, kind (`see|food|transit|air|bed`), at_stay (punkt przy noclegu), created_at, deleted_at.
- **trip_bookings**: trip_id, kind (`flight|stay|ticket|other`), title, details, code, price ≥ 0, per (`person|group`), date, start_min, end_min, date2, start2, end2 (lot powrotny; lądowanie mniejsze niż wylot = następnego dnia), in_calendar, due_date, created_at, deleted_at.
- **trip_items**: trip_id, grp (`Dokumenty|Ubrania|Elektronika|Sprzęt`), title, done, from_template, position. Nazwa niepowtarzalna w wyjeździe.
- **money_transactions**: + `trip_id` (on delete set null), `booking_id` (on delete set null), `outside boolean not null default false`. Warunek kwoty dopuszcza wydatek ujemny, gdy ma `trip_id` (zwrot). `money_balances`, `money_months`, `money_account_use` pomijają `outside`.
- **money_categories.system_key**: + `trip`. Migracja: kto ma Pieniądze, dostaje kategorię „Podróże” (`#0e7490`) przed „Inne”; istniejąca o tej nazwie staje się systemową. `ensure_money` zakłada ją nowym kontom. Kategorii nie da się usunąć ani przenieść do niej innej kategorii.
- **block_exceptions**, **template_skips**: + `trip_id` (on delete cascade).

Funkcje (wszystkie `security invoker`, `search_path = ''`):

- `sync_trip_skips()`: dla wyjazdów niebędących w Koszu, dni od dziś (strefa profilu), ustawia odwołania z `trip_id` dokładnie na zbiór pomijanych wystąpień (r. 5–7). Wołają ją wyzwalacze po zmianach `trips`, `trip_bookings`, `blocks` (cykl, start, długość, nazwa) i `workout_templates`.
- `trip_snapshot(p_id)` zwraca wyjazd ze wszystkim (punkty, rezerwacje, rzeczy, transakcje); `trip_restore(p_snapshot)` przywraca dokładnie ten stan. Na tym stoi każde „Cofnij” na stronie wyjazdu.
- `create_trip(p jsonb)` zakłada wyjazd, rzeczy z szablonu i stosuje wybory dla bloków jednorazowych; zwraca id i dane do cofnięcia. `undo_create_trip(p jsonb)`.
- `delete_trip(p_id, p_payments)` (`keep|remove|null`) i `restore_trip(p_id)`: Kosz na 30 dni; usunięte zapłaty mają ten sam `deleted_at` co wyjazd i wracają razem z nim.
- `save_trip_booking(p jsonb)`: rezerwacja i jej wpłaty w jednej transakcji. `delete_trip_booking(p_id, p_keep)`.
- `purge_trash()`: ostatnie ciało plus wyjazdy, punkty i rezerwacje po 30 dniach.

## Reguły

**Wyjazd**
1. Dni wyjazdu są numerowane od 1. Zmiana dat przesuwa plan razem z wyjazdem (punkt zostaje w swoim dniu nr N). Skrócenie wyrzuca punkty spoza zakresu do Kosza dopiero po zaznaczeniu zgody.
2. Nadchodzący = koniec ≥ dziś. „za N dni”, „trwa”, „minione”. Najbliższy = pierwszy nadchodzący.
3. Trasa w miejscu: środek transportu „lot”, gdy wyjazd ma rezerwację lotu albo jest dalej niż 600 km, inaczej „pociąg / auto”. Kilometry w linii prostej.
4. Miasto startu to Warszawa, dopóki w trasie (pole „Trasa”) nie wpisano innego kodu. Kod celu: lotnisko znane z wbudowanej listy ok. 100 miast, inaczej trzy pierwsze litery.

**Stałe zajęcia na czas wyjazdu**
5. Pomijamy wystąpienia serii i szablonów treningów w dni wyjazdu, których nazwy nie ma w `keep`. Nie ruszamy: bloków jednorazowych, wystąpień przeniesionych albo zmienionych ręcznie, odwołanych wcześniej, przywróconych (`restored`), już rozliczonych, dni sprzed dziś oraz szablonów z treningiem na ten dzień.
6. Dzień wylotu: zostają zajęcia kończące się co najmniej 2 h przed pierwszym wylotem. Dzień powrotu: zostają zaczynające się po ostatnim lądowaniu. Bez godziny lotu (albo gdy lądowanie jest po północy) pomijamy cały dzień.
7. Pominięte nie liczą się do statystyk ani jako niezrobione. Nawyki zostają zawsze, także powiązane z pominiętym blokiem. Po usunięciu wyjazdu wracają przyszłe pominięte; minione zostają odwołane.
8. `keep` nowego wyjazdu = `keep` ostatnio utworzonego (gdy brak: puste). Porównanie nazw bez wielkości liter i skrajnych spacji.
9. Blok jednorazowy w dniach nowego wyjazdu: zostaw (domyślnie), przenieś na dzień po powrocie o tej samej godzinie, usuń. Każdy pytany osobno.

**Rezerwacje i pieniądze**
10. Koszt rezerwacji = cena × osoby (gdy „za osobę”) minus zwroty. Do zapłaty = cena brutto minus wpłaty. Zmiana liczby osób zmienia koszt i resztę.
11. Budżet wyjazdu = rezerwacje + plan dni + inne wydatki. Koszty planu dni to szacunek i nie trafiają do Pieniędzy.
12. Wpłata to wydatek w kategorii „Podróże” w dniu zapłaty, z wybranego konta. Zaliczka ma opis „<nazwa>, zaliczka”. „Oznacz jako opłacone” dopisuje brakującą resztę dziś z konta domyślnego.
13. Edycja rezerwacji zachowuje wcześniejsze wpłaty. „Opłacona” dopisuje tylko resztę. „Do opłacenia” na opłaconej usuwa wpłaty (z „Cofnij”). Gdy cena spadnie poniżej wpłat, wpłaty zostają, a pod kwotą widać „nadpłata X zł” i można zapisać zwrot.
14. Zwrot: od 0,01 do sumy wpłat minus zwroty; ujemny wydatek tej rezerwacji. Suma płatności rezerwacji nigdy nie spada poniżej zera, także przy edycji i usuwaniu w Pieniądzach (pilnuje baza).
15. Usunięcie opłaconej rezerwacji pyta: zostawić zapłatę (jest wtedy w „Innych wydatkach” z dopiskiem „(odwołane)”) albo usunąć też ją. Zostawiona pamięta rezerwację: przywrócenie z Kosza znów czyni ją jej wpłatą, więc nic nie liczy się dwa razy.
16. „Inny wydatek” = transakcja z `trip_id` bez rezerwacji, też ta dodana w Pieniądzach albo na karcie Dziś.
17. Wyjazd „poza Pieniędzmi”: te same płatności, ale `outside = true`. Przełączenie w edycji przestawia wszystkie transakcje wyjazdu.
18. Usunięcie albo zmiana kwoty transakcji w Pieniądzach działa od razu na wyjazd (rezerwacja wraca do opłacenia).
19. Przypomnienie „Zapłać” jest w Kalendarzu dzień przed terminem, dopóki coś zostało do zapłaty.

**Plan i mapa**
20. Punkty dnia po godzinie startu; bez godziny na końcu, w kolejności dodania. Numer punktu na mapie = kolejność w dniu wśród miejsc innych niż nocleg; to samo miejsce ma jeden numer.
21. Loty z rezerwacji z datą w dniach wyjazdu są wierszami planu tylko do odczytu; ołówek otwiera rezerwację. Punktu „wylot” nie trzeba dopisywać ręcznie.
22. Koniec bloku: pole „do”, a bez niego godzina albo do następnego punktu dnia, nie krócej niż 15 min i nie po północy.
23. Trasa dnia zaczyna się przy noclegu (od dnia 2) i idzie przez punkty z miejscem. Odcinek do 2 km jest ciągły („pieszo”), dłuższy przerywany („dojazd”). Odległości w linii prostej, ze znakiem ≈.
24. Punkt bez miejsca nie wchodzi do odległości; na mapie stoi przy noclegu z dopiskiem „bez adresu”, a gdy noclegu nie ma, nie ma go na mapie.
25. Mapa pojawia się, gdy jest nocleg ze współrzędnymi albo pierwszy punkt z miejscem.
26. Mapa trasy i mapa wyjazdów: prawdziwy zarys lądu i wody, bez ulic i nazw, w kolorach makiety. Ulice są tylko w oknie „Wybierz miejsce”. Gdy kafelki nie dojdą, zostają siatka, znaczniki i trasy.
27. Szukanie miejsca: Photon w trakcie pisania (blisko noclegu albo celu), a przy braku wyników Nominatim, dopiero po Enterze. Najwyżej 30 pytań na minutę z konta. Gdy mapa nie odpowiada, edycja wyjazdu zostawia poprzednie położenie. Cel wyjazdu i adres noclegu: Nominatim, dopiero po wyjściu z pola. Zapytania idą przez nasz serwer, bez danych użytkownika. Podpis „OpenFreeMap © OpenMapTiles © OpenStreetMap” na każdej mapie.

**Czas lokalny**
28. Strefę celu liczymy ze współrzędnych. Godziny lotu są lokalne dla lotnisk, plan w czasie celu. Różnica do strefy profilu liczona na dzień wyjazdu („−1 h”), zero = bez dopisku.
29. W Kalendarzu wpisy stoją o swojej lokalnej godzinie. Lot przez północ to dwie części.
30. Dziś używa strefy celu od lądowania pierwszego lotu (bez lotu: od początku pierwszego dnia) do wylotu ostatniego (bez lotu: do końca ostatniego dnia). Dotyczy to zegara, linii „teraz” i dzisiejszej daty na ekranie Dziś. Zapisy na serwerze nadal sprawdzają datę w strefie profilu.

**Karta na Dziś**
31. Od 7 dni przed wyjazdem mała karta w prawej kolumnie; w dniach wyjazdu duża karta nad „Przebiegiem dnia”; dzień po powrocie nic. Przy dwóch wyjazdach liczy się ten trwający, potem najbliższy.
32. Przed wyjazdem: niezapłacone rezerwacje, lista do spakowania, dni bez planu. Dzień 1 do pierwszego wylotu (bez lotu: cały dzień 1): niezapłacone z terminem do dziś i niespakowane rzeczy. Potem wydatki.
33. Bloki wyjazdu w „Przebiegu dnia” nie mają potwierdzania i nie wchodzą do liczb dnia. Pod tabelą „Pominięte na czas wyjazdu: …”.

**Pieniądze**
34. „Podróże”: bez limitu miesiąca, zamiast niego pasek budżetu wyjazdu, którego transakcje są w tym miesiącu (najpóźniejszy). Poza limitem dziennym i tempem. Liczą się w „Wydane” i saldach, a w słupkach dnia są osobnym, morskim kawałkiem (zmiana 15.12 po uwadze Mejsona: miesiąc z samymi podróżami miał pusty wykres).
35. Wydatek z konta oszczędności (każda kategoria) nie zmniejsza „Zostało do wydania”: wiersz „Z oszczędności”.
36. „Najbliższe płatności” (30 dni) pokazują też nieopłacone rezerwacje z Podróży.
37. Porównania „/dz.”, „% więcej” i udział stałych liczone bez podróży.

**Znaczek „=”** (Dziś, Sport, Nawyki, Pieniądze): szary, dwie kreski; gdy różnica zaokrągla się do zera w jednostce wyniku, a dla snu jest mniejsza niż 5 min. Bez poprzedniego okresu znaczka nie ma.

## Zmiana po użyciu (15.12): mapa i trasy

Mejson: mapy nie da się przybliżyć ani przesunąć, nie widać dróg, a trasa jest prostą linią. Zastępuje r. 23 i 26:

- **Mapa trasy:** ulice i nazwy, przeciąganie, + i −, „Pokaż całość”, kółko z Ctrl (samo kółko przewija stronę). Mapa wyjazdów też się przesuwa i przybliża; z daleka ma czysty kontur, po przybliżeniu drogi i nazwy.
- **Odcinek** prowadzi po drogach: pieszo albo samochodem, z czasem i kilometrami. Domyślnie do 2 km w linii prostej pieszo, dalej samochodem. Trzeci sposób to linia prosta (pociąg, metro, prom), bo transportu publicznego serwer tras nie zna. Wybór jest przy każdym odcinku w planie, a dla dnia albo całego wyjazdu na mapie.
- **Zmiana miejsca punktu** kasuje wybrany sposób dojazdu. Trasa zapisuje się przy punkcie z kluczem (skąd, dokąd, jak), więc nieaktualna sama odpada.
- **Serwer tras:** OSRM na `routing.openstreetmap.de` (FOSSGIS), darmowy, bez klucza, najwyżej jedno pytanie na sekundę. Dostaje same współrzędne. Gdy nie odpowiada, zostaje przerywana linia prosta.

## Szablony pakowania

Trzy stałe szablony; liczby z listy wyjazdów są wiążące: Miasto · zima 9 rzeczy w 3 grupach, Góry 12 w 4 grupach, Plaża 10 w 3 grupach. Zmiana szablonu w edycji usuwa nieodhaczone rzeczy starego szablonu i dokłada nowe; własne i odhaczone zostają. Dopisek przy adapterze: „niepotrzebny”, gdy kraj ma gniazdka typu C/E/F jak Polska.

## Styki

Pasek boczny (samolot, liczba nadchodzących, między Projektami a Odżywianiem), ⌘K i Szukaj, Kosz (wyjazd, punkt, rezerwacja), eksport danych, `not-found`. Adresy: `/podroze`, `/podroze/[id]`. „Pokaż w kalendarzu” otwiera tydzień początku wyjazdu.

## Kolejność wdrożenia

Migracja (Mejson, `pnpm exec supabase db push --remote`) przed kodem. Stara wersja aplikacji działa po migracji. Cofnięcie aplikacji po dodaniu wyjazdu: stara wersja pokaże pominięte bloki jako odwołane, a zwroty jako wydatki ujemne.
