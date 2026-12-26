# Angielski jako drugi język aplikacji — projekt

Data: 2026-12-26. Czeka na zatwierdzenie przez Mejsona. Kodu jeszcze nie ma.

## Cel

W ustawieniach („Wygląd i region” → „Język”) można wybrać **Polski** albo **English**. Polski zostaje i wygląda tak samo jak dziś.

## Decyzje Mejsona (26.12)

1. Najpierw web z asystentem, powiadomieniami i aplikacją na komputer, potem telefon.
2. Nowa osoba dostaje język urządzenia: polski, gdy urządzenie jest po polsku, w każdym innym wypadku angielski. Obecne konta zostają po polsku, dopóki ktoś sam nie zmieni języka.
3. Tłumaczymy też gotowe nazwy: produkty i przepisy, ćwiczenia, domyślne kategorie. Tego, co wpisał użytkownik, nie ruszamy.
4. Makiety zostają po polsku. Na kanwie dochodzi działający wybór języka i kilka angielskich plansz tam, gdzie dłuższe słowa mogą zepsuć układ.

## Skala (pomiar z 26.12, przybliżony)

Skrypt policzył teksty w kodzie bez testów: około 10 tysięcy różnych tekstów w około tysiącu plików webu i telefonu. Wynik obejmuje też gotowe nazwy i trochę wartości, których się nie tłumaczy. Do tego dochodzą funkcje bazy z tekstami powiadomień i błędów oraz pięć szablonów e-maili.

## Rozważone sposoby

| Sposób | Zaleta | Wada |
|---|---|---|
| **A. Polski tekst jest kluczem (wybrany)** | kod dalej czyta się po polsku, obecne testy działają bez zmian, brak tłumaczenia pokazuje polski tekst zamiast błędu | zmiana polskiego tekstu wymaga poprawienia klucza w słowniku; pilnuje tego test |
| B. Biblioteka `next-intl` i kody typu `calendar.addBlock` | gotowe narzędzie, zwykła praktyka przy wielu językach | 10 tysięcy wymyślonych kodów, przepisanie prawie każdego pliku z tekstem, a telefon i tak potrzebuje osobnego podłączenia |
| C. Osobna angielska kopia aplikacji | najprostsze tłumaczenie | każda poprawka robiona dwa razy |

## Jak to działa

### Słownik i funkcja `t`

- `t("Dodaj blok")` zwraca „Add block” po angielsku, a po polsku ten sam tekst.
- Zmienne: `t("Zostało {amount}", { amount })`. Zdań nie sklejamy z kawałków, bo szyk w angielskim jest inny.
- Liczebniki: obecne trzy polskie formy zostają, a słownik podaje dwie angielskie, na przykład „task” i „tasks”.
- Słowo o dwóch znaczeniach dostaje dopisek, na przykład `t("Plan", undefined, "subscription")`.
- Stałe i błędy walidacji zostają po polsku w kodzie, a tłumaczymy je w miejscu pokazania. Dzięki temu zmienia się dużo mniej funkcji.
- `t` nigdy nie dostaje treści użytkownika. Nazwa bloku „Praca” wpisana ręcznie zostaje „Praca”.
- Słowniki są podzielone na działy aplikacji. Po polsku przeglądarka ich nie pobiera.

Kod leży w `src/lib/language` i nie zależy od Next.js, żeby mógł go użyć telefon.

### Skąd wiadomo, jaki to język

1. Zalogowany: nowa kolumna `profiles.language` (`pl` albo `en`, domyślnie `pl`).
2. Przed logowaniem: ciasteczko, a bez niego język przeglądarki. Konto zapisuje ten język przy rejestracji.
3. Adresy zostają bez zmian (`/dzis`). Serwer wewnętrznie kieruje żądanie do wersji `pl` albo `en`, więc obie mają własny gotowy szkielet strony i poprawne `<html lang>`. Korzysta z parametru głównego Next.js 16 (`next/root-params`).

Parametr główny nie działa w akcjach serwera ani w trasach API (dokumentacja Next.js 16.4). Akcje oddają więc polski tekst, a tłumaczy go ekran; trasy API czytają język z konta.

Punkt 3 jest najbardziej ryzykowny, bo przenosi wszystkie strony do `src/app/[lang]`. Pakiet 1 zaczyna się od próby na kilku ekranach. Jeśli zawiedzie, język będzie czytany z ciasteczka, a szkielet strony nie będzie miał tekstów.

Po zmianie języka strona odświeża się raz. Drugie urządzenie dostaje nowy język przy następnym wejściu.

### Daty, liczby i pieniądze

- Angielski: „26 Dec 2026”, „72.5 kg”, „1,250.50 zł”. Polski bez zmian.
- Format godziny, waluta i początek tygodnia mają własne ustawienia i język ich nie zmienia.
- Pola liczbowe przyjmują przecinek i kropkę w obu językach.

### Gotowe nazwy

- **Domyślne kategorie:** w bazie zostaje polska nazwa. Tłumaczymy ją przy pokazaniu tylko wtedy, gdy to kategoria systemowa i nikt nie zmienił jej nazwy.
- **Produkty i przepisy z biblioteki, ćwiczenia:** słownik nazw. Wyszukiwarka i asystent rozumieją polską i angielską nazwę w obu językach.
- Wartości zapisane w bazie i format eksportu się nie zmieniają.

### Asystent

- Instrukcje zostają po polsku, a jedna z nich mówi, w jakim języku odpowiadać. Tytuły rozmów, karty zmian, kroki i błędy idą przez `t`.
- Asystent odpowiada w języku aplikacji. Gdy ktoś napisze w drugim, odpowiada w języku pytania.
- Próba na płatnym modelu dopiero po zgodzie Mejsona.

### Powiadomienia, e-maile i komputer

- Powiadomienia składa funkcja bazy, więc angielskie teksty dostaje w migracji.
- E-maile: szablony Supabase wybierają wersję po języku zapisanym w danych konta. Do sprawdzenia w pakiecie 2: czy tak samo da się wybrać temat wiadomości.
- Aplikacja na komputer: menu przy zegarze, okna i ekran bez internetu. To wymaga wydania nowej wersji.

## Czego nie robimy

- trzeciego języka i tłumaczenia treści użytkownika;
- angielskich adresów stron;
- zmiany cen i walut planów;
- strony we Framerze i dokumentów prawnych. Angielska rejestracja prowadzi do regulaminu, więc jego angielska wersja jest osobną decyzją przed premierą.

## Pakiety

Każdy pakiet to osobny pull request. Do pakietu 10 wiersz „Język” zostaje oznaczony „wkrótce”, a angielski można włączyć tylko w podglądzie. Dzięki temu nikt nie zobaczy aplikacji przetłumaczonej do połowy.

| Nr | Zawartość |
|---|---|
| 1 | Podstawa: kolumna z językiem, `t`, liczebniki, daty i liczby, wersje `pl` i `en`, menu boczne, test brakujących tłumaczeń |
| 2 | Logowanie, rejestracja, onboarding, strony błędów, e-maile |
| 3 | Dziś i Kalendarz |
| 4 | Nawyki i sen, Sport z ćwiczeniami |
| 5 | Pieniądze i Nauka |
| 6 | Projekty i Podróże |
| 7 | Odżywianie z biblioteką produktów i przepisów |
| 8 | Strony, Hasła, wyszukiwarka, kosz |
| 9 | Ustawienia, plany, pomoc, powiadomienia, aplikacja na komputer |
| 10 | Asystent, przegląd całości po angielsku, makiety, włączenie wyboru języka |
| 11 i dalej | Telefon, na tej samej podstawie; podział powstanie w czacie telefonu |

Migracje są w pakietach 1 i 9 i tylko dodają kolumnę albo podmieniają funkcje. Wykonuje je Mejson.

## Sprawdzanie

- **Test kompletności:** czyta kod i zgłasza polski tekst na ekranie bez `t` oraz `t` bez angielskiego tłumaczenia. Działa na działach oznaczonych jako gotowe, tak jak `english.test.mjs`.
- **Obecne testy** zostają po polsku i pilnują, że polska wersja się nie zmieniła.
- **e2e:** jeden krótki przebieg po angielsku: rejestracja, Dziś, dodanie bloku, zmiana języka w obie strony.
- **Wygląd:** zrzuty każdego działu po angielsku, szukamy uciętych i zawiniętych tekstów.
- **Słowniczek:** jedno słowo na jedno pojęcie w całej aplikacji. Mejson dostaje go do przejrzenia w pakiecie 1.

## Ryzyka

- Pliki z tekstami zmienią się prawie wszędzie, więc inne duże zmiany w webie robione w tym samym czasie będą dawać konflikty. Telefon korzysta z części kodu webu i jego testy muszą przechodzić w każdym pakiecie.
- Nowy ekran dodany w trakcie musi od razu dostać angielskie teksty. Pilnuje tego test kompletności.
