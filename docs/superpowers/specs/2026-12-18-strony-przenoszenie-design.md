# Strony: przenoszenie wierszy i zaznaczanie (kanwa z 18.12)

Źródło: makiety `CMDatabase`, `CMEditor`, `CMRowEditor` i notatki `CMPageRows`, `CMPageBulk`, `CMPageBlock`. Dwa pull requesty: **1. wiersze** (A i B, z migracją), **2. bloki** (C, bez migracji, na gałęzi pierwszego).

## A. Przenoszenie wierszy

1. Przeciąganie za uchwyt (próg 5 px, `useDrag`). Klik otwiera menu, klik tuż po upuszczeniu nie.
2. Cel z położenia kursora na wierszu: górna część = przed, dolna = po, środek (30–70%) = do środka jako ostatni podwiersz. Pod rozwiniętym wierszem dolna część = pierwszy podwiersz. Na podwierszu: przed nim albo po nim w tym samym bloku. Pole „Nowy podwiersz”: ostatni podwiersz albo zwykły wiersz pod blokiem.
3. Wiersz z podwierszami jedzie z nimi i może stanąć tylko między wierszami głównymi.
4. Grupy: wiersz stający na poziomie głównym dostaje wartość grupy. Przy kolumnach Tekst, Liczba i Link przenosi się tylko w obrębie grupy (link dostałby sam adres strony zamiast swojego).
5. Sortowanie: przeniesienie na poziomie głównym zapisuje kolejność widoczną na ekranie i wyłącza sortowanie widoku. Podwiersze sortowania nie zmieniają.
6. Zaznaczenie: uchwyt zaznaczonego wiersza bierze całe widoczne zaznaczenie w kolejności z ekranu, najwyżej 500 wierszy.
7. Esc przerywa, przy krawędzi ekranu (48 px) strona się przewija.
8. Klawiatura na uchwycie: Alt i strzałki. Fokus zostaje na uchwycie.
9. Menu podwiersza: „Zmień w zwykły wiersz” (staje pod dawnym nadrzędnym).
10. Jedno „Cofnij” przywraca miejsca, nadrzędne, wartości grup i sortowanie. Komórka zmieniona w międzyczasie zostaje.

### Zapis
- `planMove` (czysta funkcja) liczy nowe miejsca. Kolejność wierszy bloku to jedna lista z rosnącym `position`; przeniesienie rozdaje te same numery od nowa, a do bazy idą numery wszystkich wierszy z ekranu (baza mogła nadać nowemu wierszowi inny numer niż ekran) i zmieniają się tylko różne. Dzięki temu wiersz dodany w innej karcie zostaje na swoim miejscu, a cofnięcie to zapis poprzednich numerów.
- `move_page_rows(p_block_id, p_positions, p_parents, p_values, p_settings)` robi wszystko w jednej transakcji. Gdy przenoszonego wiersza już nie ma: `row_missing` i nic się nie zapisuje.
- `page_rows_parent_guard` pozwala zmienić `parent_id`, ale pilnuje: jeden poziom (nadrzędny nie jest podwierszem, przenoszony nie ma żywych podwierszy), żywy nadrzędny, ten sam blok i osoba (klucz obcy), brak podwierszy na stronach systemowych.
- Podwiersz z Kosza, którego nadrzędny sam stał się podwierszem, po przywróceniu trafia do wiersza wyżej. Dzięki temu Kosz nie blokuje przenoszenia, a cofnięcie przeniesienia niczego nie gubi.

## B. Zaznaczanie prostokątem

Przeciągnięcie (próg 6 px) od pustego miejsca strony albo panelu wiersza, albo od komórki. Shift, Ctrl lub Cmd dokłada. Klik w puste miejsce odznacza, Esc przywraca poprzednie zaznaczenie, puszczenie myszy nie otwiera komórki. Podwiersz zaznaczonego wiersza nie wchodzi osobno. Gdy prostokąt zaczęty poza komórką dotknie innego bloku strony, wiersze zostają puste; w PR 2 zaznaczają się wtedy całe bloki.

## C. Zaznaczanie bloków

- Stan: lista id w edytorze, jak w makiecie. Zaznaczenie ProseMirror nie wystarcza: nie obejmuje bloków rozłącznych (Shift, Ctrl) ani bazy bez wejścia do jej środka.
- Prostokąt z pustego miejsca albo przeciągnięcie z tekstu do innego bloku.
- Delete i Backspace, Ctrl D, Ctrl C, Ctrl X, Ctrl A, Enter, Esc; uchwyt i jego menu działają na wszystkie zaznaczone. Zwinięta lista zabiera to, co jest w niej schowane: w aplikacji to bloki zagnieżdżone, więc jadą razem z każdym blokiem.
- Usunięcie, wycięcie i „Cofnij” przechodzą przez `removeBlocks` i `insertBlocks`, więc `refTracker` odsyła bazy i podstrony do Kosza i z powrotem tak samo jak przy jednym bloku.

## Poza zakresem
Telefon, Tablica, Lista i Karty, przenoszenie między bazami, makiety asystenta.
