# Logowanie i Onboarding wg „Rhytm Data Design” (2026-12-16)

Gałąź `feat/logowanie-onboarding-data-design`. Makiety: kanwa `9fcc947b-…`, wersja `1797453088-3b87`, sumy SHA-256 porównane 16.12. Na kanwie zmieniło się 13 plików (9 ekranów konta, `CMOnboarding`, `CMOnboardingDone`, `CMOnboardingToday`, `CMEmptyToday`), doszły 2 (`CMOnboardingHabit`, `CMOnboardingLate`), a zniknęło 10 (7 `…Runner`, `CMOnboardingModules`, `CMOnboardingCalendar`, `CMOnboardingNotify`). Reszta kanwy jest taka sama jak w repo.

## Odpowiedzi Mejsona (16.12)

1. **Potwierdzenie e-maila:** w jednym mailu kod 6 cyfr i link. Oba ważne godzinę (jeden wspólny czas w Supabase, reset hasła też ma działać godzinę).
2. **Blokada po 5 błędnych hasłach:** 5 minut, liczona w tej przeglądarce w podpisanym ciasteczku.
3. **Moduły:** nowe konto ma tylko wybrane. Plan Free: najwyżej 3, więcej w Pro. Moduł można usunąć z konta i dodać przez „+” przy „Moduły”.
4. **Liczy się pięć modułów:** Pieniądze, Nauka, Projekty, Podróże, Odżywianie. Hasła, Sport, Nawyki i sen oraz Kalendarz ma każde konto (tak mówi cennik na stronie).
5. **Usunięcie modułu chowa go, dane czekają.** Znika z paska, szukania, Dziś i Kalendarza, jego powiadomienia milkną. Po dodaniu wraca wszystko.
6. **Istniejące konta zachowują wszystkie moduły.** Limit działa dopiero przy dodawaniu.
7. **Pora nawyku z onboardingu:** godzina końca bloku; „rano” 8:00, „wieczorem” 20:00.
8. **„Wczytaj z kalendarza”** widoczne, nieaktywne, z „wkrótce”.

## Podejścia

- **Scena 3D:** (a) płótno z makiety przeniesione 1:1 do jednego komponentu, (b) three.js, (c) film. Wybrane (a): wygląda tak samo jak na kanwie, bez nowej paczki.
- **Moduły na koncie:** (a) kolumna `profiles.modules` i jeden filtr w powłoce, (b) osobna tabela modułów, (c) chowanie tylko w pasku. Wybrane (a): pięć stałych wartości nie potrzebuje tabeli, a (c) nie spełnia odpowiedzi 5.
- **Bloki z kroku 2:** (a) zapis po „Dalej”, ponowny zapis zastępuje bloki tego dnia, (b) zapis wszystkiego na końcu. Wybrane (a): odświeżenie karty niczego nie gubi.

## A. Moduły na koncie

- Migracja `20261231100000_moduly_konta.sql` (tylko dokłada):
  - `profiles.modules text[] not null`, wartości `pieniadze`, `nauka`, `projekty`, `podroze`, `odzywianie`. Istniejące konta po onboardingu dostają wszystkie pięć, nowe i w trakcie kreatora pustą listę.
  - Wyzwalacz: konto Free nie może dodać modułu, gdy po zmianie miałoby ich więcej niż 3 (`limit_free:modules`). Usuwanie zawsze wolno.
  - Wyzwalacz na `notifications` i `push_log`: rodzaje z modułu, którego nie ma na koncie, nie powstają.
- Pasek boczny i szyna: „Moduły” pokazują Hasła i to, co jest na koncie. „+” otwiera listę modułów do dodania (ikona, nazwa, jedno zdanie). Na Free z 3 modułami klik otwiera okno limitu. „⋯” przy module: „Usuń z konta” z oknem potwierdzenia, które mówi, że dane zostają.
- Wejście na adres usuniętego modułu pokazuje ekran „Tego modułu nie ma na koncie” z przyciskiem „Dodaj moduł”.
- Ctrl K, /szukaj, szybkie akcje, Dziś (posiłki, wyjazd, odnowienie, projekty) i Kalendarz (odnowienia, wyjazdy, terminy kursów, projekty) pomijają moduły, których nie ma.
- Ustawienia → Plan: wiersz „Moduły · 2 / 3” i pozycja w porównaniu planów.

## B. Ekrany konta

- Jeden układ `(auth)/layout.tsx`: lewa kolumna 600 px z formularzem, prawa z tygodniem 3D, która nie znika przy przechodzeniu między ekranami. Poniżej 1100 px sama lewa.
- Scena reaguje tak jak w makiecie i notatkach: patrzy za kursorem, przy e-mailu zagląda, przy haśle zasłania oczy, po „Pokaż” zerka, błąd, blokada, rejestracja rząd po rzędzie, cyfry kodu jako klocki, reset, potwierdzenie, usunięcie i przywrócenie konta. `prefers-reduced-motion`: bez ruchu.
- **Logowanie:** Google, e-mail, hasło, „Nie pamiętasz hasła?”, „Nie wylogowuj mnie na tym urządzeniu” (odznaczone = sesja znika z zamknięciem przeglądarki), wiersz Turnstile, ostrzeżenie o Caps Lock, licznik prób i karta blokady z odliczaniem.
- **Rejestracja:** bez pola „Nazwa” (imię jest w kroku 1 onboardingu), trzy reguły hasła z makiety, potem kod z maila z „Wyślij ponownie” i „Zmień adres e-mail”. Sprawdzenie wycieków haseł zostaje na serwerze.
- **Reset, nowe hasło, potwierdzenie, link wygasł, konto do usunięcia:** układ i teksty z makiety, zachowanie i zabezpieczenia bez zmian. Po zmianie hasła użytkownik jest zalogowany, jak mówi przycisk.
- Szablon `confirmation.html`: kod i przycisk.

Czego makieta obiecuje, a aplikacja nie ma, więc tego nie piszemy: mail przypominający przed usunięciem konta, anulowana subskrypcja Pro, eksport wysyłany mailem (pobiera się od razu), link ważny 24 h, „Pomoc” bez logowania (jest „Regulamin”).

## C. Onboarding w 3 krokach

1. **Co chcesz ogarnąć?** Imię (z Google wpisane) i 8 celów. Cele „Regularnie trenować”, „Lepiej spać” i „Uporządkować hasła” są bez limitu, z pozostałych pięciu na Free najwyżej 3; czwarty pokazuje krótką informację o Pro. Sporty pod „Regularnie trenować”. „Dalej” wymaga imienia i jednego celu. Przy 5 i więcej celach spokojna uwaga.
2. **Ułóż swój dzień:** oś 7–23 co kwadrans, przeciąganie z listy, klik wstawia w najbliższe wolne miejsce, dolna krawędź zmienia długość, strzałki i Delete z klawiatury, własny blok „18:00 Kolacja”. Miniona część dnia zakreskowana, bloki się nie nakładają. „Dalej” wymaga 2 bloków, obok „Pomiń na razie”. Od 20:00 krok układa jutro.
3. **Wybierz jeden nawyk:** co, kiedy, jak często, zdanie z podsumowaniem. „Zacznij dzień” otwiera Dziś.

- Strefa, początek tygodnia i format godziny z przeglądarki. Znikają: zdjęcie, ankieta „Skąd o nas wiesz”, pięć przełączników powiadomień, osobny krok kalendarza.
- Każde konto dostaje kategorie Praca, Dom i Zdrowie, a Sport, Naukę i Projekty według celów. Sport przestaje być kategorią systemową na nowych kontach, żeby dało się jej użyć w bloku.
- Konto w połowie starego kreatora wraca najdalej do kroku 3.
- Podgląd po prawej pokazuje moduły, liczby, plan dnia i nawyk na żywo.

**Krok z kcal:** na kanwie go nie ma. Cel kcal zostaje w Odżywianiu i Ustawieniach.

## D. Dziś zaraz po onboardingu

- Układ „nowe konto” trwa, dopóki nie ma żadnego zrobionego bloku, treningu, nocy ani odhaczenia.
- Gdy są bloki: „Dzień jest ułożony. Możesz zaczynać.” (wieczorem „Jutro masz już ułożone. Dziś możesz odpocząć.”), przebieg dnia przed „Pierwszymi krokami”.
- Nad blokami pytanie „Przypomnieć 5 minut przed …?”; „Przypominaj” otwiera zgodę przeglądarki.
- „Pierwsze kroki”: blok, nawyk, sen, trening, przypomnienia. Tego, co powstało w onboardingu, nie ma na liście; trening tylko przy celu „Regularnie trenować”. Krok „Uzupełnij profil” znika.

## Testy

- pgTAP: limit modułów, stare konta, powiadomienia usuniętego modułu.
- Logika: ciasteczko prób, kod z maila, sesja do zamknięcia przeglądarki, schematy kroków, oś dnia (wolne miejsca, nakładanie, własny blok), filtr modułów.
- Ekrany: kilka testów zachowania (kod, blokada, limit 3 celów, usunięcie modułu).
- e2e: rejestracja kodem i linkiem, onboarding, dodanie i usunięcie modułu.

## Poza zakresem

Prawdziwe połączenie z kalendarzami, płatności, kredyty AI, kanał e-mail, telefon, ciemny motyw.

## Wdrożenie

1. Mejson puszcza migrację (`pnpm exec supabase db push --remote`).
2. „scal do main”.
3. Mejson wkleja nowy szablon „Confirm signup” w panelu Supabase. Do tego czasu mail ma sam link, który nadal działa.
