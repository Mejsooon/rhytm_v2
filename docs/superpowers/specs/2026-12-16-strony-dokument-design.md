# Strony na wzór Notion: projekt

Makiety (stan kanwy z 16.12): `CMPage*` oraz osadzane `CMEditor`, `CMRowEditor`, `CMDatabase`, `CMIconPicker`. Notatki `pg-cmn-*`. Zaakceptowane przez Mejsona 16.12 razem z dwiema rekomendacjami (r. 6 i r. 14). Reguły kolumn, liczb, filtrów, podwierszy, importu i „+1 odcinek” ze specu `2026-12-15-strony-design.md` obowiązują dalej, o ile ten dokument ich nie zmienia.

## Cel

Strona to dokument z blokami, a tabela to blok „baza danych”. Poza zakresem: telefon, komentarze, współdzielenie, formuły, relacje, oś czasu, wykres, mapa, formularz, szukanie w treści stron (⌘K szuka tytułów i wierszy jak dotąd), własne zdjęcie jako okładka.

## Podejście

Rozważone: (a) własny edytor na `contenteditable` jak w makiecie: trudne cofanie, wklejanie i IME; (b) **wybrane:** BlockNote 0.58 (`@blocknote/core`, `@blocknote/react`, MPL-2.0), wskazany na kanwie, z własnymi menu zamiast gotowych; (c) BlockNote z gotowym wyglądem shadcn: inny niż makieta. Próba 16.12: pola i okienka w bloku bazy, „/”, skróty, pasek, przeciąganie i cofanie działają.

Silnik tabeli (kolejka zapisów, „Cofnij”, konflikt wersji) zostaje; każda baza ma swój. Dane tabel zostają na miejscu: `page_blocks` już pozwala na kilka tabel na stronie.

## Reguły

**Strona**
1. Dokument leży w `pages.body` (bloki BlockNote) z wersją `body_version`. Zapis 600 ms po ostatnim znaku, przy wyjściu i ukryciu karty. Konflikt z drugą kartą jest odrzucany z komunikatem, nic nie ginie po cichu. W nagłówku „Zapisano” / „Zapisuję…” / „Nie zapisano”.
2. `body = null` to strona sprzed zmiany: dokument powstaje przy odczycie z opisu strony (pierwszy akapit) i jej tabel po kolei. Zapisuje się dopiero po pierwszej zmianie.
3. Żywa baza albo podstrona, której dokument nie wymienia (zerwany zapis, przywrócenie z Kosza), jest dokładana na końcu dokumentu przy odczycie. Dzięki temu nic nie staje się nieosiągalne.
4. Tytuł do 200 znaków, Enter i ↓ przechodzą do treści, ↑ z pierwszej linii wraca. Pusta nazwa to „Nowa strona”. Ikona (r. 20), okładka (5 gradientów po kolei, „Usuń”), „Wąska kolumna” (852 px). Bez niej strona zajmuje całe okno (zasada z 12.12).
5. „Zacznij od” (Baza danych, Lista zadań, Podstrona) widać, gdy dokument to jeden pusty akapit.
6. **Podstrony:** blok „Strona”; w okruszkach powrót do nadrzędnej; w pasku bocznym tylko strony główne, a nadrzędna jest podświetlona. Usunięcie strony zabiera podstrony do Kosza jako jeden wpis i razem je oddaje. Usunięcie bloku podstrony przenosi ją do Kosza z „Cofnij”. Link do cudzej (nie swojej) podstrony to tylko link: jego usunięcie niczego nie rusza.
7. Menu „⋯”: Kopiuj link, Duplikuj, Wąska kolumna, Przenieś do Kosza. Duplikat kopiuje dokument i wszystkie bazy z wierszami i treścią; podstrony nie są kopiowane, kopia prowadzi do tych samych. Link do bloku to `#<id>`; wejście z nim przewija do bloku.
8. „+” w pasku i „Nowa strona” w ⌘K od razu zakładają pustą stronę i otwierają ją z kursorem w tytule. Okna wyboru już nie ma, razem z wklejaniem listy linków.

**Edytor**
9. Bloki: akapit, nagłówki 1–3, listy punktowana, numerowana, zadań i zwijana, wyróżnienie z ikoną, cytat, kod, strona, separator, zdjęcie z podpisem, link z podglądem, baza danych. Skróty i słowa do szukania jak `TX`, `OB`, `DBV` w makiecie (`>` to lista zwijana, `"` cytat).
10. Menu „/” (też z „+” przy bloku), menu uchwytu (Zamień na, Kolor, Duplikuj, Kopiuj link, Usuń z „Cofnij”; baza bez zamiany i koloru), pasek zaznaczenia (typ, kolor i tło z 8, B I U S, kod, link, wyczyść), skróty klawiszy z notatki `pg-cmn-CMPageFormat`.
11. Zdjęcia jak dotąd: prywatny `page-images`, PNG/JPG/WebP/GIF do 5 MB, także wklejone i upuszczone. Link: tylko http/https, nazwę pobiera serwer, zamiast ikony litera.
12. Granice: strona do 1 MB i 2000 bloków, wiersz do 500 KB. Zmiana ponad granicę nie zapisuje się i mówi dlaczego.
13. Wklejony drugi raz blok bazy staje się jej kopią, a nie drugim widokiem tych samych danych.

**Baza danych**
14. Wstawiana w treść strony albo wiersza. Wiersz bazy z wnętrza wiersza otwiera się w tym samym panelu, z przyciskiem powrotu do poprzedniego wiersza.
15. Nowa baza: kolumna „Nazwa”, jeden widok wybranego rodzaju i ramka „Od czego zacząć?” (pusta, CSV, 6 szablonów). Ramka znika po wyborze, po „×” albo pierwszym wierszu. Szablon i CSV zastępują kolumny pustej bazy; CSV rozpoznaje typy. Pusty tytuł bazy dostaje nazwę szablonu.
16. **Widoki:** Tabela, Tablica, Karty, Lista, Kalendarz; dowolnie wiele, każdy ma nazwę, filtr, sortowanie, ukryte kolumny, „Grupuj według” (Tablica), „Kolumna z datą” (Kalendarz) i „Pokaż tytuł bazy” (domyślnie włączone). Zapisują się same. Ostatniego nie da się usunąć. Dawny zapis zamienia się przy odczycie: „Wszystkie” staje się pierwszym widokiem (nazwa od układu), zapisane widoki następnymi.
17. Widok bez potrzebnej kolumny dokłada ją sam: „Status” (Do zrobienia szare, W trakcie żółte, Gotowe zielone) albo „Data”, z komunikatem.
18. „Nowy”, „Nowy wiersz” na Tablicy i „+” w dniu Kalendarza dodają wiersz i od razu go otwierają z fokusem w nazwie; wiersz dostaje wartości z warunków „to” filtra, kolumnę Tablicy albo dzień. „Nowy wiersz” pod tabelą przyjmuje nazwę i Enter. Nazwa może być pusta („Bez nazwy”) i może się powtarzać.
19. Tabela: klik w komórkę, także w nazwę, edytuje; „Otwórz” po najechaniu otwiera panel. Menu uchwytu wiersza: Otwórz, Dodaj podwiersz, Duplikuj, Koniec sezonu (seriale w trakcie), Usuń. Podwiersze ma każda baza. Suma pod tabelą tylko w Tabeli. Karty i Lista pokazują widoczne kolumny bez pustych; okładka karty: pierwsze zdjęcie z treści, potem początek tekstu, potem litera z kolumny Link. Tablica: przeciąganie, z klawiatury ←/→; kolumna „Bez statusu” tylko, gdy są takie wiersze. Kalendarz: miesiąc, „Bez daty: N”.
20. **Ikona** strony, wiersza i wyróżnienia: Lucide w 6 kolorach, emoji (pełny zestaw, szukanie po polsku) albo własny plik PNG/JPG/WebP/SVG do 1 MB. Własne pliki zostają w „Twoje ikony”. Plik jest zamieniany w przeglądarce na PNG 128 px, więc SVG z kodem nigdy nie trafia do magazynu. Zapis tekstowy: `lucide:<nazwa>#<0–5>`, `emoji:<znak>`, `own:<ścieżka>`, pusty = brak. Dawna ikona bez koloru dostaje najbliższy do koloru strony.
21. Usunięcie bloku bazy przenosi ją do Kosza z „Cofnij”. Wpis w Koszu: „baza danych · strona X · N wierszy”.

**Poza Stronami**
22. Plan Free: 3 bazy danych (żywe, także w wierszach). Stron jest dowolnie dużo. Bazy na dawnej stronie `websites` i w stronach systemowych się nie liczą. Kto ma więcej, zachowuje je, ale nie doda i nie przywróci ponad limit.
23. Kalendarz, ⌘K i powiadomienia czytają bazy jak dotąd; w Kalendarzu „dzień” zamiast „cały dzień”. Pasek boczny pokazuje ikony stron bez liczników. Karta planu bez ceny, limit „bazy danych”. Półka książek: napis „tempo na dziś” nie wychodzi poza półkę.
24. Onboarding zakłada stronę z bazą z szablonu `sites` jak dotąd.

## Baza

Migracja `20261229100000_strony_dokument.sql`, **przed** wdrożeniem kodu. Tylko dokłada kolumny, funkcje i wyzwalacze oraz poluzowuje ograniczenia; żadnych danych nie zmienia ani nie usuwa. Stara aplikacja działa na nowej bazie. Po wdrożeniu nowego kodu nie wolno wrócić do starego: nie odczyta dokumentów ani nowej treści wierszy.

- `pages`: `body jsonb null`, `body_version int`, `parent_id uuid` (klucz do `pages`, kaskada), `row_id uuid`, `cover smallint`, `narrow boolean`; szerszy `pages_icon_format`.
- `page_blocks`: `row_id uuid` (baza w treści wiersza). `page_rows`: `icon text`; większa granica `body`.
- `row_id` bez klucza obcego: drugi związek `page_blocks`↔`page_rows` zepsułby zapytania PostgREST obecnego kodu. Pilnują go wyzwalacze.
- Kosz: strona → podstrony, wiersz → jego bazy i podstrony, baza → bazy i podstrony z jej wierszy. Wspólny `deleted_at`, przywrócenie oddaje dokładnie tę grupę.
- `save_page_body`, `save_row_body` (nowe argumenty: usunięte i przywrócone odnośniki), `create_page_database`, `set_page_database`, `clone_page_database`, `duplicate_page`, `trash_page_databases`; limit w `check_plan_limit`; `stale_page_images` liczy też dokumenty stron i nową treść wierszy.
- Bucket `page-icons`: prywatny, PNG do 256 KB, folder użytkownika.

## Ryzyka

- BlockNote jest przed wersją 1.0: wersja przypięta, w bazie czysty JSON bloków.
- Wiersze ładują się z treścią (jak dotąd); przy wielu długich treściach strona będzie wolniejsza.
- Dokument z wieloma dużymi bazami: wiersze powyżej 200 rysują się w okienku, jak dotąd.
