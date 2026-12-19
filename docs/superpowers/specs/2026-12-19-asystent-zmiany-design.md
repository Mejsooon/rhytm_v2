# Asystent, etap 2: zmiany w planie (projekt i plan, 19.12)

Uzupełnia `2026-12-18-asystent-design.md` (co robi asystent) i `2026-12-19-asystent-wdrozenie-design.md` (jak budujemy). Makiety: `CMChatDo`, `CMChatApply`, `CMChatStart`, `CMSettingsAssistant`.

## Cel

Użytkownik pisze „przesuń czwartkowy bieg na jutro na 7:30” i to się dzieje, a on widzi, co było i co jest, i może to cofnąć.

**Porażka:** zmiana, o którą nikt nie prosił; zmiana nie tego bloku; „Cofnij”, które nie przywraca wszystkiego; napis „gotowe”, gdy nic się nie zapisało.

## Decyzje Mejsona (19.12)

1. Kalendarz, Sport, Nawyki i Projekty wchodzą w **jednym wdrożeniu**.
2. Zapis zrobionego treningu (serie, kilogramy) powstaje **razem z głosówkami**, w etapie 5.

## Zamknięta lista działań

| Moduł | Od razu, gdy użytkownik prosi | Zawsze pyta |
|---|---|---|
| Kalendarz i Dziś | przesuń blok, zmień jego długość, dodaj pojedynczy blok | usuń blok, zmień godzinę całej serii, usuń serię |
| Sport | przesuń zaplanowany bieg albo trening, zaplanuj bieg, zaplanuj siłownię z szablonu, zmień dystans planu | — |
| Nawyki i sen | odhacz i cofnij odhaczenie (dziś, wczoraj), zmień częstotliwość | wstrzymaj (do archiwum) |
| Projekty | dodaj zadanie, oznacz jako zrobione, zmień termin zadania albo projektu | — |

- Najwyżej 5 zmian na pytanie. Wszystkie z jednej karty udają się albo wszystkie wracają.
- **Poza etapem 2:** nowe serie, nazwy i notatki bloków, usuwanie treningów i zadań, zapis snu, „Odłóż na miesiąc” (potrzebuje powrotów z etapu 4), „Ułóż plan” (etap 6).

## Sposoby, które rozważyłem

| Sposób | Plus | Minus |
|---|---|---|
| **A. Model raz wskazuje działanie z listy, resztę robi kod (wybrany)** | jedno zapytanie na pytanie, stały koszt; o zgodzie, kolizji i tekście „zrobione” decyduje kod | model nie widzi wyniku, więc zdanie o wyniku pisze kod z szablonów |
| B. Model sam wywołuje narzędzia w pętli | naturalniejsze zdania | kilka zapytań na pytanie, model mógłby zmieniać coś dalej pod wpływem danych |
| C. Tylko propozycje, zawsze „Zastosuj” | najbezpieczniej | sprzeczne z makietą i decyzją z 18.12: prośba jest zgodą |

## Jak działa jedna zmiana

1. Do pytania, oprócz faktów, kod dokłada **listę rzeczy do zmiany** z numerami, np. `[B4] Bieg regeneracyjny, czw. 19.11 7:00–8:00, seria`. Tylko z dołączonych źródeł, które wolno zmieniać, od dziś na 14 dni. Prawdziwe identyfikatory zostają na serwerze.
2. Model odpowiada tekstem i może raz wskazać działanie: rodzaj, numer rzeczy, dzień, godzinę. Nieznany numer albo działanie spoza listy odpada.
3. Kod sprawdza zgodę na zmiany, świeży stan rzeczy, termin w przyszłości, północ i **kolizje**, po czym wybiera jedno z trzech:
   - **zrobione**: wyraźna prośba, jedna pasująca rzecz, wolny termin;
   - **wybór**: kolizja, kilka pasujących rzeczy, usuwanie albo cała seria; 2–3 przyciski z terminami policzonymi przez kod i zawsze „Zostaw”;
   - **propozycja**: pomysł asystenta, „Nie teraz” albo „Zastosuj”.
4. **Czy to prośba, sprawdza też kod, nie tylko model.** Wiadomość użytkownika musi zawierać polecenie („przesuń”, „dodaj”, „skróć”…) albo odpowiadać wprost na kartę zmiany („i siłownię w piątek na 16”). W pozostałych przypadkach karta staje się propozycją. Podstawiona nazwa bloku nie wywoła więc zmiany przy zwykłym pytaniu.
5. Przy „zrobione” i „wyborze” zdanie nad kartą pisze kod. Przy propozycji zostaje tekst modelu, bo tłumaczy powód.
6. Zmianę wykonują **istniejące akcje aplikacji** z prawami zalogowanego użytkownika (RLS) i tą samą walidacją co formularze. Kliknięcia na kartach nie wołają modelu i nie zużywają pytań.

**Kolejność:** odpowiedź z kartą zapisuje się przed wykonaniem, a karta pokazuje „zrobione” dopiero po potwierdzonym zapisie. „Zatrzymaj” przed tym momentem oznacza brak zmiany. Podwójny klik wykona zmianę raz, bo stan karty zajmuje jedna operacja w bazie.

## Cofanie

- Przed zmianą kod zapisuje stan „przed”. Dla bloków to ta sama migawka co w Koszu: seria, wyjątki, zadania, statusy i powiązania. Pozostałe moduły mają własne cofanie w akcjach i z niego korzystamy.
- „Cofnij” przywraca wszystko z karty, a potem jest „Przywróć zmianę”. Działa 30 dni, z rozmowy i z Ustawień → „Ostatnie zmiany”.
- **Gdy coś zmieniono później ręcznie,** nic nie cofa się po cichu: karta mówi, co się zmieniło, i pyta „Cofnij mimo to” albo „Zostaw”.
- Usunięcie rozmowy nie usuwa „Ostatnich zmian”.
- Przy usunięciu jednego dnia z serii karta pisze „usunięte”, nie „w Koszu” jak w makiecie: Kosz nie trzyma pojedynczych dni. „Cofnij” przywraca też zadania z tego dnia. Cały blok i cała seria trafiają do Kosza jak dziś.

## Zgoda

- Ustawienia → „Co asystent może zmieniać”: cztery przełączniki, aktywne tylko dla modułów, które asystent może czytać. Domyślnie wyłączone, także na koncie Mejsona. Zmiana zapisuje się w `assistant_consents`.
- Pierwsze uruchomienie: jeden przełącznik „Zmieniaj plan na moją prośbę”, który włącza zmiany dla zaznaczonych modułów.
- Wyłączenie czytania wyłącza też zmiany. Cofnąć można zawsze, także po wycofaniu zgody.
- Prośba bez zgody: asystent mówi, że nie może tego zmienić, i daje link do Ustawień. Bez dołączonego źródła prosi o dodanie go przez „@”.
- Hasła, konto i płatności nigdy.

## Baza

Jedna migracja `20270104100000_assistant_changes.sql`, niczego nie usuwa, idzie **przed** kodem:

- `assistant_settings.change_modules` i ta sama kolumna w `assistant_consents`;
- `assistant_changes`: rozmowa i wiadomość (znikają bez usuwania zmiany), skąd (prośba, propozycja), stan, wiersze karty, działania, stan „przed” i „po”, daty; RLS; sprzątanie po 30 dniach;
- funkcja przywracająca blok z migawki w jednej transakcji, także gdy blok istnieje.

Tabela dochodzi do eksportu danych.

## Koszt

Nadal jedno zapytanie na pytanie. Zmierzone polecenie z czterema źródłami to ok. 11,6 tys. tokenów, czyli ok. 0,006 zł. Najgorsze pytanie (wszystkie źródła, pełna lista i historia) to ok. 25 tys. tokenów i ok. 0,02 zł, dwa razy więcej niż zakładał spec etapu 1; pełny limit Pro kosztuje wtedy ok. 6 zł, Ultra ok. 60 zł miesięcznie. Limity sprawdzimy na prawdziwym użyciu przed startem sprzedaży. Głęboka analiza nie zmienia niczego.

**Próg jakości przed ekranem:** 30 polskich poleceń na wymyślonych danych, w tym niejasne i z podstawionymi nazwami. Co najmniej 27 dobrze, **zero** wykonanych zmian nie tej rzeczy, nie na ten termin albo bez prośby. Test kosztuje do 0,50 $ razem z powtórkami. Gdy Haiku nie przejdzie, najpierw poprawiamy instrukcję, potem wracam z wyborem modelu i ceną.

## Plan

Cztery pull requesty jeden na drugim, scalane razem. Na każde zadanie wykonawca i recenzent, na końcu przegląd całej gałęzi.

1. **`feat/assistant-changes-data`:** migracja z pgTAP (obce konto nic nie widzi, zgoda zapisana, migawka przywraca serię z wyjątkami i zadaniami), typy, eksport, przełączniki w Ustawieniach i na starcie.
2. **`feat/assistant-changes-engine`:** lista rzeczy do zmiany, schemat działań, decyzja zrobione / wybór / propozycja, kolizje, wykonanie, cofanie i wykrywanie późniejszych zmian, dla czterech modułów. Testy przed kodem. Na początku próba, że akcje aplikacji działają po wyjściu użytkownika ze strony.
3. **`feat/assistant-changes-model`:** instrukcja, jedno wskazanie działania, połączenie z `/api/rozmowy`, test 30 poleceń.
4. **`feat/assistant-changes-cards`:** karty w Rozmowach, „Ostatnie zmiany” w Ustawieniach, e2e: przesunięcie i cofnięcie, kolizja, usunięcie z serii, propozycja, brak zgody.

**Na żywo do obejrzenia:** przesunięcie i „Cofnij”, zajęta godzina, usunięcie z serii, propozycja na tydzień, blok zmieniony ręcznie przed „Cofnij”, odhaczenie nawyku, termin zadania.

## Do decyzji

| # | Decyzja Claude | Koszt pomyłki |
|---|---|---|
| 1 | Zdania o wyniku pisze kod z szablonów, nie model | mały |
| 2 | Bez słowa polecenia karta jest propozycją, więc czasem trzeba kliknąć „Zastosuj” | mały |
| 3 | Zmiany są domyślnie wyłączone na każdym koncie | mały |
| 4 | Nowych serii asystent jeszcze nie tworzy | mały |
| 5 | Wstrzymanie nawyku pyta, choć to nie usunięcie | mały |
| 6 | Treningów i zadań asystent nie usuwa | mały |
