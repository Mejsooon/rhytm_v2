# Odżywianie wg „Rhytm Data Design” i zmiany w Sporcie — projekt

Data: 2026-12-14. Gałąź `feat/odzywianie-data-design`, jeden PR, jedna migracja `20261225100000_odzywianie.sql`.

## Po co

Kolejna sekcja redesignu webu (tylko laptop). Nowy moduł odpowiada na trzy pytania: ile dziś jeszcze zjeść, co zaplanować na tydzień i co kupić. Zastępuje dawny etap 9 „Przepisy”. Treningi ze Sportu podnoszą zapotrzebowanie, więc w tym samym pakiecie Sport zaczyna liczyć kcal tak samo. Mejson dołączył też resztę zmian Sportu z kanwy z 13.12 (strona „Ćwiczenia”).

Makiety (`docs/design/mockups/`, kanwa z 14.12 po południu):
- **Odżywianie:** `CMNutrition` (+ `Add`, `Pending`), `CMNutritionPlan` (+ `Next`, `Copied`), `CMNutritionRecipes` (+ `Recipe`, `RecipeAdd`, `Product`).
- **Ustawienia:** wiersze „Zapotrzebowanie podstawowe” i „Cele makro” z `CMSettings`.
- **Dziś:** posiłki w „Podsumuj dzień” z `CMTodayFlow` / `CMDaySummary`.
- **Sport:** `CMExercises`, `CMExerciseNew`, `CMExerciseDetail`, `CMGymLog`, `CMGymPlan`, `CMGymPlanEdit`, `CMGymSummary`, `CMWorkoutTemplates`, `CMSport`.

**Notatki przy planszach są wiążące razem z makietami.** Ten dokument ich nie powtarza, tylko uzupełnia.

## Decyzje Mejsona (14.12)

- Kcal z każdego treningu liczą się ponad spoczynek, tym samym wzorem w Sporcie i Odżywianiu.
- Cele makro, miary produktów, tygodnie i minione dni: według makiet i notatek dodanych 14.12.
- Na start duża biblioteka samych produktów: ok. 800 podstawowych z tabel USDA, polskie nazwy i typowe miary. Bez przykładowych przepisów.
- Reszta zmian Sportu z kanwy wchodzi do tego samego pakietu.

## Poza zakresem

Telefon; powiadomienie „Posiłek do odhaczenia”, limit 8 przepisów w planie Free i przebudowa całych Ustawień (sekcja Ustawienia); kroki onboardingu z kcal (sekcja Logowanie i Onboarding); produkty markowe i kody kreskowe; nowy wygląd Kosza.

## Podejścia

- **A. Biblioteka w kodzie, własne produkty w bazie (wybrane).** Produkt z biblioteki trafia do tabeli użytkownika przy pierwszym użyciu albo edycji. Tak samo działa dziś biblioteka ćwiczeń. Poprawka biblioteki nie wymaga migracji, a baza nie trzyma 800 wierszy na konto.
- B. Wspólna tabela biblioteki w bazie: wyszukiwanie po stronie serwera, ale każda poprawka to migracja na produkcji.
- C. Kopia 800 produktów na konto: najprostszy kod, ale cudzych poprawek nie da się dosłać, a eksport puchnie.

## Dane i migracja

Tylko dokłada i przelicza kcal. Stary kod działa po niej bez zmian. Tabele mają `user_id`, RLS „własne wiersze, własne powiązania”, granty i wchodzą do eksportu.

- **`food_goals`** (użytkownik + `valid_from`): podstawowe kcal (1200–5000), cel (`cut`/`keep`/`bulk`), czy makro własne, białko i tłuszcz w gramach (puste = brak wagi). Wiersz obowiązuje od swojego dnia do następnego. Węgle i kcal dnia liczą się z niego.
- **`food_products`**: nazwa (do 80), jednostka `g`/`ml`, kcal, białko, tłuszcz, węgle na 100, opcjonalna miara z listy i jej waga, dział zakupów, klucz z biblioteki (pusty = własny), daty, `deleted_at`. Nazwa niepowtarzalna wśród żywych.
- **`food_recipes`**: nazwa (do 120), posiłek, czas 1–600 min, porcje 1–8, kroki, ulubiony, daty, `deleted_at`.
- **`food_recipe_items`**: produkt, ilość, czy w mierze, kolejność.
- **`food_entries`**: dzień, posiłek, kolejność, przepis albo produkt, ilość (porcje albo g/ml), ilość w mierze, stan `plan`/`eaten`/`skipped`, `eaten_at` i migawka (nazwa, kcal, makro).
- **`food_shopping`** (użytkownik + produkt): „mam w domu”, ile kupione i kiedy.
- **`exercises`** dostaje `hidden`. **`sport_sessions`** dostaje `kcal` (tylko siłownia).
- **Funkcje:** `food_apply_entries` (dodaje, zmienia i usuwa pozycje jednym zapisem), `save_food_recipe` (przepis ze składnikami), `delete_food_recipe` i `delete_food_product` z cofnięciem, `purge_trash` rozszerzone o przepisy i produkty.
- **Przeliczenie kcal w Sporcie:** biegi = waga z dnia biegu × km; inne sporty = stara liczba × (MET − 1) / MET, więc nie trzeba znać dawnej wagi; zrobiona siłownia = wzór z makiety i obecna waga. Wszystko do 10. To nadpisuje szacunki; dystansów, czasów i serii nie rusza.

## Reguły

### Kcal i cele

1. Jedna funkcja liczy kcal treningu dla Sportu i Odżywiania. Zapisana liczba wygrywa; gdy jej nie ma, liczymy na żywo z obecnej wagi.
2. Zapotrzebowanie dnia = kcal celu + suma treningów dnia. Zaplanowany i trwający liczy się z planu, zrobiony z wyniku, niezrobiony jako 0. Status jest ten sam co w Sporcie.
3. Zrobiony trening bez czasu (siłownia, inny sport) albo brak wagi: nic nie dokładamy, karta „Trening dziś” mówi, co uzupełnić. Bieg nie potrzebuje czasu.
4. Kilka treningów jednego dnia: suma, w Planie „Push +1”, w karcie na Dziś lista.
5. Zmiana wagi w Profilu przy liczeniu automatycznym przelicza cele od dziś. Zmiana celów też działa od dziś. Dzień sprzed pierwszego zapisu ma cele z pierwszego wiersza, a konto bez wiersza 2400 kcal i utrzymanie.
6. Węgle nigdy nie schodzą poniżej zera.

### Talerz i plan

7. Pozycja niezjedzona liczy się na żywo z przepisu i produktów. Odhaczenie zapisuje migawkę; późniejsze zmiany jej nie ruszają. Cofnięcie odhaczenia wraca do liczenia na żywo.
8. Dzień i „miniony” liczą się w strefie profilu. Siatka zaczyna się zgodnie z ustawieniem początku tygodnia.
9. Poprawiać można 7 minionych dni, planować do końca czwartego następnego tygodnia. Serwer pilnuje obu granic, nie tylko ekran.
10. Kafel „Uzupełnij jak w zeszłym tygodniu” dotyczy ostatniego dnia tygodnia, gdy jest pusty, a tydzień wcześniej nie był.
11. Pasek „Wczoraj” pokazuje tylko wczorajszy dzień. Te same posiłki są wieczorem w „Podsumuj dzień”.
12. Podpowiedzi na pusty posiłek: przepisy mieszczące się w zostałych kcal, których dziś nie ma, najpierw z tego posiłku, potem z największą ilością białka. Bez przepisów pusty posiłek zachęca do dodania pierwszego.
13. „Najczęściej” i „Gotow.” liczą zjedzone pozycje od pierwszego dnia bieżącego miesiąca.
14. „Do planu” w panelu przepisu pokazuje 5 następnych dni, także gdy wychodzą poza tydzień.

### Zakupy

15. Lista obejmuje niezjedzone pozycje z wybranego okresu, bez pominiętych.
16. „Kupione” to ilość i chwila zakupu. Od kupionej ilości odejmujemy to, co od tej chwili zjedzono, więc zakupy z tego tygodnia nie odhaczają następnego.
17. „Mam w domu” jest trwałe, dopóki go nie cofniesz. Na Dziś taki produkt jest odhaczony, a odznaczenie przywraca go na listę.
18. Ilości sumują się w g/ml. Miary zaokrąglają się w górę.
19. Dział produktu z biblioteki jest znany. Własny produkt dostaje dział produktu o podobnej nazwie z biblioteki, inaczej „Inne”.

### Przepisy i produkty

20. Tabela „Produkty” pokazuje jedną listę: najpierw produkty używane i własne, potem resztę biblioteki alfabetycznie. Bez szukania widać 10, „Pokaż więcej” dokłada po 50.
21. Edycja produktu z biblioteki zapisuje go u użytkownika i zastępuje oryginał na liście.
22. **Usunięcie przepisu** zabiera jego niezjedzone pozycje od dziś, o czym mówi komunikat. Zjedzone zostają z migawką. „Cofnij” oddaje wszystko, przywrócenie z Kosza sam przepis.
23. **Produktu użytego w przepisie albo w planie nie da się usunąć**; okno mówi, gdzie jest używany.
24. Szukanie nie zwraca uwagi na wielkość liter ani polskie znaki.

### Sport

25. Ćwiczenie „gotowe” to pozycja z biblioteki, „moje” to każde inne. Dotychczasowe partie przechodzą na listę z makiety („pośladki” → „Nogi”, nieznana → „Inne”) przy odczycie, bez zmiany danych.
26. Zmiana nazwy własnego ćwiczenia obejmuje historię, bo ćwiczenie jest jednym wierszem.
27. Ukryte ćwiczenie znika z wyboru w szablonie i treningu, ale zostaje tam, gdzie już jest.

## Zachowania, których makieta nie rozstrzyga (decyzje Claude)

1. **Edycja i usunięcie przepisu:** menu „…” w panelu przepisu z „Edytuj” i „Usuń”. Makieta ich nie ma, a Kosz pokazuje usunięty przepis. Koszt: jedno menu.
2. **Usunięcie produktu:** „Usuń produkt” w stopce okna edycji, tylko dla własnych i poprawionych. Koszt: jeden przycisk.
3. **Ikona przepisu** zależy od posiłku, a kolor kropki w Planie od przepisu (8 kolorów z makiety). Koszt: wybór ikony w oknie.
4. **Godziny posiłków** są stałe: 8:00, 13:30, 17:30, 19:30. Koszt: cztery pola w Ustawieniach.
5. **Odżywianie jest zawsze w pasku**, pod Projektami; licznik pokazuje przepisy. Koszt: przełącznik widoczności.
6. **Dzień bez posiłków** w średnich się nie liczy, jak w makiecie. Koszt: jeden warunek.
7. **Ctrl K:** przepisy pod zakresem „Odżywianie” i polecenie „Dodaj posiłek”. Koszt: jedna pozycja.
8. **Kosz:** przepisy i produkty dochodzą do obecnej listy. Koszt: mały.
9. **Cele w Ustawieniach** dochodzą do obecnej karty „Cele”, w jej stylu, z polami z makiety. Koszt: przeniesienie przy sekcji Ustawienia.
10. **Stopka z wartościami:** „Wartości produktów: USDA FoodData Central” w karcie „Jak liczymy makro”. Koszt: jedna linijka.
11. **Cała szerokość okna** mimo `max-width` w makiecie. Koszt: jedna klasa.
12. **Daty z kalendarzyka**, jak w innych modułach. Koszt: jedno pole.

## Pułapki

- PostgREST ucina odczyt do 1000 wierszy: pozycje i składniki czytać stronami albo w zakresie dat.
- `cacheComponents` trzyma opuszczony ekran: otwarte okno, wybrany tydzień i „Wczoraj” czyścić przy wyjściu.
- Północ: otwarta karta z wczoraj nie może zapisać posiłku na zły dzień; akcja dostaje datę z ekranu, a serwer sprawdza granice.
- Biblioteka ok. 800 pozycji nie może trafić do paczki każdego ekranu: tylko do Odżywiania.
- Zmiana wzoru kcal psuje stare testy Sportu i Dziś z wpisanymi liczbami.
- Wyszukiwanie po polskich nazwach: „ryz” ma znaleźć „Ryż”.

## Animacje

Z makiet: wejście paneli, rosnące paski i słupki, przeliczanie liczb, „ptaszek” przy posiłku, podświetlenie komórki przy przeciąganiu, nowy wiersz przepisu. `prefers-reduced-motion` je wyłącza.

## Testy i sprawdzenie

- **Logika:** kcal treningu (trzy rodzaje, progi trudności, brak czasu i wagi), cele (trzy cele, własne, brak wagi, zmiana w historii), makro przepisu z miarą i porcjami, dzień i tydzień z pominiętymi i czekającymi, podpowiedzi, zakupy („jeszcze …”, zużycie po zjedzeniu, okresy), kopiowanie tygodnia, odmiana miar, granice dat.
- **Biblioteka:** co najmniej 750 pozycji, nazwy bez powtórzeń, kcal zgodne z makro w granicach ±20% z listą wyjątków (alkohol, błonnik, słodziki), suma makro do 100 g.
- **pgTAP:** RLS i cudze powiązania, zapis pozycji w całości albo wcale, migawka, usunięcie przepisu z cofnięciem, blokada produktu, przeliczenie kcal, Kosz, usunięcie konta, brak dostępu dla `anon`.
- **Ekrany:** kilka testów zachowania na ekran.
- **e2e:** produkt i przepis → plan → odhaczenie na Dziś → lista zakupów; posiłek z wczoraj potwierdzony; własne ćwiczenie dodane, użyte i ukryte.
- **Wygląd:** zrzuty 1440 i 1920 px obok makiet, na tymczasowej stronie `src/app/dev/…`, usuwanej przed commitem.

## Wdrożenie

Zielone CI → Mejson puszcza migrację → sprawdzenie listy migracji → „scal do main”. Nowy kod nie działa na starej bazie. Między migracją a wdrożeniem nowe biegi zapisują się jeszcze starym wzorem; różnica to kilkadziesiąt kcal i znika przy edycji. Cofnięcie aplikacji jest bezpieczne.
