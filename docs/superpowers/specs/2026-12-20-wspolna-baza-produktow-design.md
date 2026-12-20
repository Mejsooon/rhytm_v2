# Wspólna baza produktów (projekt, 20.12)

**Stan:** szkic, czeka na zgodę Mejsona. Pomysł Mejsona z 20.12: gdy produktu nie ma w bazie, agent dopisuje go dla wszystkich.

## Po co

Dziś produkt znaleziony przez asystenta zostaje tylko na koncie jednej osoby. Następna osoba z tym samym batonem czeka i płaci za szukanie od nowa.

**Porażka:** zmyślone kalorie u wszystkich; alergen, którego ktoś nie wpisał; prywatna nazwa („ciasto cioci Krysi”) widoczna dla obcych; strona z internetu, która wpisuje do bazy, co chce.

## Sposoby

| Sposób | Plus | Minus |
|---|---|---|
| **A. Własna wspólna baza, tylko wartości potwierdzone na stronie (rekomendowany)** | rośnie o to, co ludzie naprawdę jedzą; dane są nasze | na początku pusta |
| B. Open Food Facts | gotowa, duża baza z kodami kreskowymi | licencja ODbL: baza połączona z ich danymi też musi być otwarta; wpisy użytkowników, bez gwarancji; jakość polskich danych do sprawdzenia |
| C. Wszystko, co dopisze agent | najprościej | szacunki i pomyłki trafiają do wszystkich |

B zostaje możliwe później, razem ze skanowaniem kodów na telefonie i po rozmowie z prawnikiem o licencji.

## Kiedy produkt trafia do wszystkich

Decyduje kod, nie model. Wszystkie warunki naraz:

1. Wartości pochodzą ze strony znalezionej w tej odpowiedzi, a nie z szacunku.
2. Kalorie, białko, tłuszcz i węglowodany **stoją w tekście tej strony**, a nazwa produktu w jej treści albo tytule.
3. Liczby do siebie pasują (kalorie z makro, na 100 g najwyżej 100 g makro).
4. Osoba zapisała plan z tym produktem, czyli go nie odrzuciła.

W innym razie produkt zostaje tylko na jej koncie, jak dziś. Punkt 2 wyklucza też prywatne nazwy: „ciasta cioci Krysi” nie ma na żadnej stronie.

## Co widać

- W wyszukiwarce produktów wspólne stoją obok tych z biblioteki, ze źródłem („z etykiety: rossmann.pl”) i datą.
- Wybranie tworzy własną kopię, jak przy produkcie z biblioteki. Poprawka działa tylko na koncie tej osoby.
- Alergeny ze strony są pokazane z dopiskiem, żeby sprawdzić etykietę. Asystent nigdy nie nazwie takiego produktu bezpiecznym.
- „Zgłoś błąd” przy produkcie. Po dwóch zgłoszeniach z różnych kont produkt znika ze wspólnej bazy do sprawdzenia.

## Baza i prywatność

Jedna migracja, niczego nie usuwa: tabela wspólnych produktów (nazwa, wartości, alergeny, adres strony, data) i zgłoszenia. Czytać może każdy zalogowany, zapisuje tylko serwer po sprawdzeniu warunków. W tabeli nie ma, kto dodał produkt. Treść zgody trzeba uzupełnić o jedno zdanie: nazwa i wartości produktu znalezionego w sieci mogą trafić do wspólnej bazy.

## Poza zakresem

Kody kreskowe, zdjęcia, ręczne dodawanie do wspólnej bazy, import cudzych baz.

## Do decyzji

| # | Propozycja | Koszt pomyłki |
|---|---|---|
| 1 | Dla wszystkich tylko wartości potwierdzone na stronie, szacunki zostają u jednej osoby | mały: baza rośnie wolniej |
| 2 | Wystarcza jedna strona; przy dwóch różnych wynikach produkt nie trafia do wszystkich | średni: błąd sklepu przejdzie do pierwszego zgłoszenia |
| 3 | Dwa zgłoszenia ukrywają produkt, a Mejson go sprawdza | mały |
