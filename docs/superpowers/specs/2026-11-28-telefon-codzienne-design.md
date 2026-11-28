# Pakiet Telefon, część 2: codzienne ekrany

## Po co
Web dostał nowości w Dziś, Nawykach, Kalendarzu i tabelach, a telefon został w tyle. Cel: telefon zgadza się z makietami `CM*` i nie gubi codziennych danych ani ustawień.

## Decyzje Mejsona
- Zakres „makiety i dane”: wszystko z makiet `CM*` oraz to, co wpływa na codzienne dane i ustawienia, nawet gdy makiety milczą.
- Widoki w zakładkach, tablica, CSV i zaznaczanie wielu wierszy zostają w webie.

## Podejścia
- **A (wybrane): dopisać brakujące rzeczy do istniejących ekranów `mobile/`** na logice webu. Układ już zgadza się z makietami, braki są punktowe.
- B: przepisać ekrany od nowa: dużo pracy i ryzyko regresji bez zysku (w Sporcie było potrzebne, bo makieta zmieniła cały ekran).
- C: wspólne ekrany web i telefon: układy za bardzo się różnią.

## Zakres
**Dziś**
- „Ten tydzień” (`CMToday`): zmiana względem poprzedniego tygodnia pod każdym paskiem, liczona jak w webie.
- Szybko dodaj (`CMQuickAdd`): brakujące typy (Siłownia, Aktywność, Sen) z polami i skryptem makiety.
- „Plan dnia” i „Pierwsze kroki” bez zmian (makiety ich nie zmieniają).

**Nawyki i sen**
- „Archiwum” w nagłówku, ekran archiwum (`CMHabitsArchive`) i „Archiwizuj nawyk” w szczegółach (`CMHabitDetail`).
- Cel „Ilość”: stuknięcie otwiera okienko jak w webie (− / +, liczba, „Cały cel”), na liście i na Dziś.
- Porównać `CMHabits`, `CMSleep`, `CMHabitNew`, `CMHabitsEmpty` i poprawić różnice.

**Kalendarz**
- Adres bez widoku otwiera domyślny widok z Ustawień; osie dnia i tygodnia pokazują godziny z Ustawień (rozszerzane przez bloki poza nimi, jak w webie). Domyślna długość bloku i warstwy już działają.

**Tabele**
- Arkusz „Filtr i widok” (`CMFilterSheet`): „Grupuj według” po każdej kolumnie poza Sekretem; naprawa łamiącego się wiersza warunku.

## Nie robimy
Zmian wyglądu webu, migracji, dzwonka i powiadomień na telefonie (część 3), „Pory snu” w Ustawieniach (część 3), widoków/tablicy/CSV na telefonie, tworzenia celu „Ilość” z telefonu (istniejący cel zostaje przy edycji).

## Ograniczenia
Makiety wygrywają w wyglądzie, czytać też ich skrypty. Dane i liczby te same co w webie. Próg 800 px, cele dotyku ≥ 44 px.

## Decyzje Claude'a (do potwierdzenia)
| Decyzja | Koszt pomyłki |
|---|---|
| Domyślny widok z Ustawień działa też na telefonie. Domyślnie to „Tydzień”, więc kto nie zmieniał ustawienia, zobaczy na telefonie tydzień zamiast dnia | zaskoczenie; cofnięcie to jeden warunek |
| Tworzenie i zmiana celu „Ilość” tylko w webie (`CMHabitNew` nie ma tego pola) | trzeba będzie dodać pole w arkuszu |
| Zapis zmiany filtra działa jak dotąd; „Zapisz jako domyślny” z makiety traktowane jako obecny zapis widoku | inna nazwa albo zachowanie przycisku |

## Co zostaje dla wykonawcy
Podział plików i testy (Vitest, e2e mobilne).
