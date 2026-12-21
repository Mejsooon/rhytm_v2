# Asystent, etap 4: powroty i pamięć (projekt, 21.12)

**Stan:** szkic do akceptacji Mejsona.

**Po co:** rozmowa ma mieć ciąg dalszy. Asystent wraca do tego, co ustaliliście, i pamięta, co o sobie mówisz, zamiast zaczynać od zera.

**Porażka, nawet gdyby wszystko działało:** asystent męczy kartami; zapamiętuje coś, czego nie powiedziano; wraca do tematu, o którym ktoś nie chce rozmawiać; sam wydaje pieniądze bez ograniczenia.

Makiety: `CMChat` (flaga, „Ustalenie”), `CMChatReview`, `CMChatEmpty`, `CMTodayAsk`, `CMSettingsAssistant`.

## Odpowiedzi Mejsona (21.12)

1. Pamięć zapisuje się sama, a pod odpowiedzią jest cichy wiersz „Zapamiętane: … · Zapomnij” (dodatek do makiety).
2. Trzy przełączniki są na start włączone, a nowa treść zgody mówi o nich wprost.
3. Powroty liczą się do limitu zużycia i biorą z niego najwyżej 1 USD miesięcznie. Po progu karta przychodzi z samym ustaleniem.

## Sposoby: kiedy asystent przygotowuje powrót

| Sposób | Plus | Minus |
|---|---|---|
| **A. Gdy osoba pierwszy raz danego dnia otwiera Dziś (wybrany)** | działa z prawami zalogowanej osoby; gdy jej nie ma, nic nie kosztuje; świeże dane | karta pojawia się po kilku sekundach |
| B. W nocy, zadaniem w tle | karta gotowa od razu | serwer musiałby czytać dane wszystkich osób kluczem, który omija prawa dostępu; koszt także za nieobecnych |
| C. Dopiero po „Odpowiedz” | prawie za darmo | brak gotowego wniosku z makiety |

## Co widzi osoba

**Ustalenie.** Gdy w rozmowie coś ustalicie, asystent zapisuje je z datą. Pod odpowiedzią jest linia „Ustalenie …”, w nagłówku i na liście „Wrócę pon. 23.11”. W nagłówku można datę zmienić (po weekendzie, za tydzień, za dwa tygodnie), ustawić samemu („Ustaw powrót”) albo wybrać „Nie wracaj do tego”. Rozmowa ma jeden powrót naraz, nowy zastępuje poprzedni.

**Karta na Dziś**, najwyżej jedna dziennie, pod nagłówkiem: co miał sprawdzić, co wyszło z danych i jedno pytanie. Ta sama treść jest w rozmowie jako nowa odpowiedź.
- „Odpowiedz” otwiera rozmowę i zamyka kartę.
- „Jutro” pokazuje tę samą kartę następnego dnia, bez nowego kosztu.
- „Nie wracaj do tego” kończy temat.
- Bez reakcji karta jest widoczna łącznie przez trzy dni, potem znika. Rozmowa zostaje.
- Kolejność: karta już przygotowana, ustalenia od najstarszego, „uzbierało się”, przegląd nawyków. Reszta czeka na następny dzień.

**„Czego mi brakuje”.** Gdy do wniosku jest za mało danych, karta pokazuje postęp (10 nocy, 20 zrobionych bloków) i przewidywaną datę, jeśli da się ją policzyć z tempa ostatnich 14 dni. „Daj znać, gdy się uzbiera” zapisuje powrót: asystent wraca dopiero, gdy dane są, i odpowiada na dawne pytanie. Liczy się tak samo jak we wnioskach w aplikacji: noce z ostatnich 30 dni, bloki (także zrobione częściowo) z 28 dni. Gdy tempo jest za wolne, karta mówi to wprost i nie podaje daty. Po 60 dniach bez kompletu powrót wygasa bez karty.

**Przegląd nawyków.** Raz w miesiącu, gdy któryś nawyk ma co najmniej 4 tygodnie i w ostatnich 30 dniach wyszedł w mniej niż 60% planu. Bez takiego nawyku przeglądu nie ma. Osobna rozmowa „Przegląd nawyków” mówi, co idzie najlepiej i najsłabiej, i daje wybór:
- „Zmień na N razy w tygodniu” (N z tego, co naprawdę wychodzi);
- „Odłóż na miesiąc”: nawyk idzie do archiwum, a po miesiącu wraca karta z pytaniem, czy go wznowić, także po usunięciu tej rozmowy. Jeśli nawyk już wznowiono albo zmianę cofnięto, karty nie ma;
- „Odpuść”: archiwum z historią.

Każdy wybór ma „Cofnij”. Gdy asystent nie może zmieniać nawyków, wyboru nie ma, jest sama rozmowa.

**Pamięć.** Ustawienia → Asystent → „Co o Tobie pamiętam”: każda rzecz z nazwą rozmowy i dniem, „Popraw”, „Zapomnij” z „Cofnij” do wyjścia z Ustawień, „Zapomnij wszystko”. O zapomnienie można też poprosić w rozmowie. Najwyżej 50 rzeczy po 160 znaków.

**Bez zgody albo po wyłączeniu modułu:** po wycofaniu zgody kart nie ma, a pamięć i ustalenia zostają nieużywane; pamięć nadal da się przejrzeć, poprawić i usunąć. Karta, która korzystała z wyłączonego modułu, znika z Dziś.

**Przełączniki w „Rozmowa”:** przegląd nawyków, powroty, pamięć. Wyłączona pamięć zostawia rzeczy, ale ich nie używa i nie dopisuje. Wyłączone powroty zostawiają ustalenia, ale karta nie przychodzi.

**„Nie chcę o tym rozmawiać”:** asystent kończy temat i kasuje powrót tej rozmowy. W przeglądzie to samo, tak jak „Nie wracaj do tego”, wyłącza ten nawyk z kolejnych przeglądów na stałe; inne nawyki dalej mogą się pojawić.

**Edycja i „Odpowiedz jeszcze raz”** usuwają dalszy ciąg rozmowy, więc razem z nim znikają zapisane tam ustalenia, karta i zapamiętane rzeczy. Wiadomość, którą asystent zaczął sam, nie ma „Odpowiedz jeszcze raz”.

## Jak to działa

- **Narzędzia agenta:** zapisz ustalenie z datą, skasuj powrót, zapamiętaj, zapomnij, pokaż, czego brakuje. Skutek zapisuje się dopiero po zapisaniu odpowiedzi, jak przy zmianach.
- **Pamięć tylko ze słów osoby.** Zapamiętując, model podaje fragment wypowiedzi, a kod sprawdza, że ten fragment naprawdę jest w wiadomości, na którą właśnie odpowiada. Dlatego nic nie trafi do pamięci z danych o śnie i zdrowiu, ze strony internetowej ani z nazwy bloku. Kod nie sprawdzi, czy streszczenie dobrze oddaje sens; po to jest wiersz pod odpowiedzią i „Popraw”.
- **Pamięć i ustalenia to dane.** Trafiają do modelu w oznaczonym miejscu, z zasadą, że nie są poleceniami.
- **Powrót** przygotowuje ten sam agent, z tym samym modelem, tylko do czytania: bez zmian, bez internetu, najwyżej 4 kroki i krótka odpowiedź. Zwykle to do 0,05 USD, a urwane przygotowanie liczy się jako 0,10 USD. Czyta wyłącznie moduły ze zgodą. Gdy się nie uda albo próg jest wyczerpany, karta mówi „Miałem wrócić do: …” i pyta, jak poszło.
- **Liczy kod, nie model:** postęp i datę w „Czego mi brakuje” oraz cały przegląd nawyków. Przegląd nie używa modelu, więc nic nie kosztuje i nie poda zmyślonej liczby.
- **Przygotowanie idzie osobnym zapytaniem, poza kolejką zapisów**, więc Dziś się nie zatrzymuje i kliknięcia nie giną.
- **Koszt pilnuje baza:** najwyżej jedno przygotowanie dziennie, a po 1 USD w miesiącu nowe nie ruszają (ostatnie może przekroczyć próg o kilka centów). Usunięcie rozmowy nie odnawia żadnego z tych limitów. Kwota wchodzi do limitu zużycia widocznego w Ustawieniach, pytań nie ubywa. Przygotowanie zapisuje się od razu jako zakończone, z kosztem zarezerwowanym z góry, więc nie blokuje zadania pytania w tym samym czasie.

## Baza: `20270110100000_assistant_returns_memory.sql`, przed kodem, niczego nie usuwa

- `assistant_returns`: rozmowa, rodzaj, treść, data, stan, przygotowana wiadomość, w ilu dniach karta była widoczna. Znika razem z rozmową.
- `assistant_memories`: treść i rozmowa, z której pochodzi. Po usunięciu rozmowy zostaje („z usuniętej rozmowy”), a okno usuwania mówi o tym wprost.
- `assistant_habit_reviews`: który nawyk i kiedy był w przeglądzie, czy go pomijać i kiedy zapytać o wznowienie. Nie zależy od rozmowy.
- `assistant_settings`: trzy przełączniki i dzień ostatniej karty. `assistant_requests`: nowy rodzaj `return` i osobna funkcja rezerwacji tylko dla serwera.
- RLS na własnych wierszach, wszystkie nowe tabele w eksporcie danych.

**Zgoda w wersji 6:** asystent zapisuje, co o sobie mówisz, dokłada to do następnych pytań i sam wraca do ustaleń, czytając przy tym dozwolone dane. Każdy akceptuje od nowa.

## Testy

- Logika: wybór powrotu na dziś, trzy dni widoczności, tempo i data, najsłabszy nawyk, fragment wypowiedzi w pamięci, próg kosztu i karta zastępcza, wyłączone przełączniki.
- pgTAP: obce konto nic nie widzi; druga rezerwacja tego samego dnia i po 1 USD odrzucona; użytkownik nie wywoła rezerwacji sam; usunięcie rozmowy usuwa powrót, a zostawia pamięć.
- Zachowanie ekranu: trzy przyciski karty, zmiana daty, „Zapomnij” i „Cofnij”, „Popraw”.
- e2e z podstawionym modelem: ustalenie → karta na Dziś → „Odpowiedz”; zapamiętanie → Ustawienia → „Zapomnij”; „Daj znać”; przegląd i „Cofnij”.
- Zrzuty z CI obok makiet przed scaleniem.
- Prawdziwy model tylko po zgodzie Mejsona na kwotę.

## Poza zakresem

Powiadomienia push o powrocie, własna data w menu (można o nią poprosić w rozmowie), głosówki (etap 5), ułożone plany (etap 6), zmiany makiet.

## Do decyzji

| # | Propozycja | Koszt pomyłki |
|---|---|---|
| 1 | Bez reakcji karta znika po trzech dniach | mały, jedna liczba |
| 2 | Przegląd tylko przy nawyku poniżej 60% planu | mały, jedna liczba |
| 3 | Przegląd układa kod, bez modelu | mały |
| 4 | „Odłóż na miesiąc” to archiwum i powrót po miesiącu, a nie samo wznowienie | mały |
| 5 | Pamięć zostaje po usunięciu rozmowy | średni: ktoś może oczekiwać, że zniknie razem z nią |
| 6 | „Nie wracaj do tego” w przeglądzie pomija ten nawyk na stałe | mały |
| 7 | Menu powrotu ma „za tydzień” zamiast „w dniu terminu” z makiety, bo większość rozmów nie ma terminu | mały |
| 8 | Zmiana nawyku z przeglądu działa od dziś, nie „od jutra” jak w makiecie, bo tak działają Nawyki | mały |
| 9 | Treść zgody i pamięć o zdrowiu sprawdza prawnik przed testerami | duży, jeśli pominięte |
