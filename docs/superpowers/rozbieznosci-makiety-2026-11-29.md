# Rozbieżności aplikacja ↔ makiety (29.11.2026)

Produkcja obejrzana przez Playwright na koncie Mejsona, bez zapisywania czegokolwiek. Web 1440×900, telefon 390×844.
Pominięte różnice wynikające tylko z danych i planu konta.

## A. Brakujące funkcje i elementy

| # | Ekran | Makieta | Aplikacja |
|---|---|---|---|
| 1 | Ustawienia → Ogólne | karta „Wygląd i region” (motyw, język, format godziny i daty) | brak karty |
| 2 | Ustawienia → Kalendarz → Kategorie | ołówek (edycja) i kosz, liczba bloków, „+ Nowa kategoria” w nagłówku | strzałki, „Ukryj”, „Usuń”, „+ Kategoria” w stopce; brak edycji i liczby bloków |
| 3 | Ustawienia → Sejf | „Klucz odzyskiwania”, „Otwórz Hasła”, przełącznik „Blokuj po zamknięciu karty” | brak klucza i przycisku; napis „Zawsze włączona” |
| 4 | Telefon → Szukaj | 6 szybkich akcji | 4: brak „Szybko dodaj…”, „Rozpocznij trening”, „Dodaj aktywność” |
| 5 | Telefon → Strony | podpis wiersza z liczbą („11 wierszy · czytam 2”), „Szukaj stron i wierszy” | sama liczba wierszy, „Szukaj stron” (podpis sprawdzony w kodzie) |
| 6 | Ustawienia → Sesje | miejscowość przy sesji | brak |

## B. Układ i wygląd

| # | Ekran | Makieta | Aplikacja |
|---|---|---|---|
| 7 | Sport, Nawyki i sen | okruszki „Moduły / …” | sam tytuł; w Nawykach brak też dużego tytułu w treści |
| 8 | Kalendarz, tydzień | nazwa dnia nad dużą liczbą, wyśrodkowane; siatka od 08:00 | „pon 23” w jednej linii po lewej; etykieta 07:00 przycięta |
| 9 | Kalendarz, miesiąc | siatka od krawędzi, liczby po prawej, bez numerów tygodni w siatce | siatka w ramce z marginesem, liczby po lewej, numery tygodni (włączone w ustawieniach) |
| 10 | Kalendarz, miesiąc, nagłówek | „Listopad 2026” | dodatkowo „0 wpisów widocznych” |
| 11 | Dziś → Pierwsze kroki i nawyki | sekcje i kafle na całą szerokość | karta „Pierwsze kroki” węższa; kafle nawyków nie wypełniają rzędu |
| 12 | Subskrypcje → karty | wartość 20 px | 26 px, karty wyższe (mój błąd z dzisiejszego wdrożenia) |
| 13 | Subskrypcje → tabela | kolumny „Kwota”, „Cykl”, „Odnowienie”, bez ikon typów | „Kwota cykliczna” z cyklem w środku, „Data odnowienia”, ikony typów, w stopce „0 w kalendarzu” |
| 14 | Sport → nagłówek | „+ Dodaj aktywność ⌄”, „Szablony” bez ramki | bez plusa i strzałki, „Szablony” z ramką |
| 15 | Sport → dni tygodnia (web i telefon) | pn, wt, śr, cz, pt, sb, nd | pon, wt, śr, czw, pt, sob, nd |
| 16 | Sport → teksty | „km w listopadzie”, „Listopad: …”, ikona biegacza | „km w miesiącu”, „listopad: …”, ikona śladów |
| 17 | Telefon → Sport, filtry | 4 chipy mieszczą się w ekranie | chipy większe, czwarty ucięty, widać pasek przewijania (sprawdzić na prawdziwym telefonie) |
| 18 | Nawyki → heatmapa „Rok” | podpisy miesięcy | brak podpisów (możliwe, że przy pustych danych) |
| 19 | Nawyk → szczegóły | statystyki w jednym pasku, plakietka „od …” z ramką | cztery osobne karty, „od …” bez ramki |
| 20 | Telefon → Nawyki, kółko 0 z N | puste | zielona kropka przy 0 % |
| 21 | Nowa kategoria | 8–9 kolorów z różem i zielenią, mały podgląd w linii | inny zestaw kolorów, podgląd w ramce w dwóch kolumnach |
| 22 | Nowa strona | domyślnie „Książki” | domyślnie „Pusta strona” |
| 23 | Hasła, zablokowane | „Klucz zostaje tylko w pamięci tej karty…”, neutralny link resetu na środku | krótszy tekst, czerwony link po lewej, kłódka w polu; pasek tabeli w tle w jednym rzędzie |
| 24 | Telefon → Strony | Moduły pod stronami, ikona Subskrypcji „odnawianie”, „stały moduł · sejf zablokowany” | Moduły na górze, ikona portfela, „sejf · zablokowany” |

## C. Teksty

| # | Ekran | Makieta | Aplikacja |
|---|---|---|---|
| 25 | Ustawienia (opisy) | „Profil, cele oraz wygląd i region aplikacji.” | „Profil i cele aplikacji.” |
| 26 | Ustawienia, telefon (podpisy) | „Limity, Pro, faktury”, „…połączone kalendarze”, „Centrum pomocy…” | inne podpisy (funkcji nie ma) |
| 27 | Konto → wymagania hasła | „10+ znaków, litery i cyfry” | „10+ znaków, wielka litera, cyfra, znak” |
| 28 | Szablony treningów, opis | „…z wypełnionymi ciężarami z ostatniego razu” | „…wyniki z ostatniego razu widać w kolumnie „Poprzednio”” |
| 29 | Kosz, przypis | wymienia też ⌘K | bez ⌘K |

## D. Różnice zamierzone (wcześniejsze decyzje)
- Plan i płatności bez metody płatności, faktur i anulowania.
- Menu pomocy bez „Centrum pomocy”.
- Pole „Pora snu” w Celach (z pakietu Nawyki).

## Czego nie sprawdzono
- Tabele stron (Książki, Projekty, WWW, pusta strona, menu kolumn, filtry, CSV): na koncie nie ma żadnej strony.
- Trening siłowy, szczegóły ćwiczenia, okno biegu i „Inna aktywność”, dymki bloków w kalendarzu (brak danych).
- Odblokowany sejf, limit planu Free, puste stany innych modułów.
- Logowanie, rejestracja, onboarding, strony błędów.
- Większość arkuszy telefonu.
- `/powiadomienia` na komputerze pokazuje układ telefonu (na webie dzwonek otwiera dymek, który się zgadza).
