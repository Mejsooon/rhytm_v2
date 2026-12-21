# Asystent, etap 3: „Zapytaj” i pięć poprawek z porównania (projekt, 20.12)

**Stan:** szkic do akceptacji Mejsona. Odpowiedzi na pytania z 20.12: rozmowa z dymka jest nową rozmową w Rozmowach; wszystkie osiem modułów w jednym pakiecie; krótki tytuł robi Haiku; podpowiedzi stałe.

Makiety: `CMAsk` (komponent i jego skrypt), `CMTodayAsk`, `CMTodayAskChange`, `CMCalendarAsk`, `CMProjectsAsk`, `CMProjectsAskChange`, `CMProjectsAskLimit`. Porównanie z makietami: `dziennik/2026-12-20.md`.

## Co widzi osoba

1. W nagłówku Dziś, Kalendarza (tydzień i dzień), Projektów, Sportu, Nawyków i snu, Pieniędzy, Nauki, Odżywiania i Podróży jest przełącznik **„Zapytaj” z `Ctrl J`**, przed pozostałymi przyciskami, jak w makiecie. Nie ma go w Hasłach, Ustawieniach, Koszu, Stronach, w miesiącu i agendzie Kalendarza ani na kontach bez asystenta.
2. Po włączeniu na dole ekranu jest pasek „Kliknij to, o co chcesz zapytać · Esc kończy · Zakończ”. Pod kursorem pojawia się **obrys** z podpisem „Zapytaj o: …”. Kliknięcie nie robi tego, co zwykle (nie otwiera bloku ani projektu), tylko otwiera **dymek** przy tym miejscu, a obrys zostaje przypięty.
3. Dymek: u góry odznaka z nazwą miejsca, „Otwórz w Rozmowach” (ikona) i zamknięcie. Puste: „Na przykład” i trzy stałe podpowiedzi według rodzaju miejsca. Potem ta sama rozmowa co w Rozmowach: odpowiedź, kroki, karty zmian z „Cofnij”, jadłospis, błąd z „Spróbuj ponownie”. Pole „Zapytaj albo poproś o zmianę” z licznikiem. Na dole link „Otwórz w Rozmowach”.
4. Zmiana zrobiona w dymku od razu widać na ekranie pod spodem (odświeżenie danych strony), tak samo po „Cofnij”.
5. Limit: zamiast pola karta „Limit … wykorzystany” z przejściem do planów (bez „Podłącz ChatGPT”, bo innych dostawców jeszcze nie ma). Bez zgody: w dymku zdanie i przycisk do Rozmów, gdzie jest formularz zgody.
6. `Esc` zamyka dymek, drugi `Esc` wyłącza tryb. Przewinięcie przesuwa dymek z miejscem, a gdy miejsce znika z ekranu, obrys znika, dymek zostaje. Dymki podpowiedzi i atrybuty `title` milkną na czas trybu.

## Jak to działa

- **Gdzie kliknąć.** Wspólny wybór miejsca: najbliższy element z `data-ask` (ręcznie oznaczone: blok, wolne pole siatki, wiersz osi dnia, projekt, nawyk), a bez niego wiersz tabeli albo listy, a na końcu `section` z nagłówkiem. Dzięki temu moduły bez makiety działają bez osobnej pracy, a Dziś, Kalendarz i Projekty mają dokładne oznaczenia jak w makiecie.
- **Co dostaje asystent.** Do pierwszego pytania dochodzi opis miejsca: moduł, nazwa i to, co widać w wierszu (np. „Blok „Nauka do kolokwium”, dziś 18:30–20:00, 0 z 4 zadań”), a przy rzeczach z bazy także numer, którym agent ją znajdzie. Opis to dane: trafia w oznaczonym miejscu, z tą samą zasadą co nazwy w danych, że nie wykonuje się z nich poleceń. Zapisuje się przy pytaniu (w `details` wiadomości), więc działa też w dalszych pytaniach i po otwarciu w Rozmowach, gdzie widać go jako odznakę nad pierwszym pytaniem. **Bez migracji.**
- **Ta sama rozmowa.** Dymek używa tego samego stanu rozmowy co ekran Rozmów, w wersji, która nie zmienia adresu strony. Każde otwarcie dymka na nowym miejscu to nowa rozmowa; ponowne kliknięcie tego samego miejsca wraca do niej, dopóki tryb jest włączony.
- **Dane do dymka** (zgoda, limit, liczniki) wczytują się dopiero przy pierwszym włączeniu trybu, więc zwykłe ekrany nie zwalniają.
- **Bezpieczeństwo i koszt** bez zmian: te same granice co w Rozmowach (RLS, zgody, karty i „Cofnij”, limit sprawdzany na serwerze).

## Pięć poprawek z porównania

1. **Krótki tytuł rozmowy** po pierwszej odpowiedzi: jedno zapytanie do Claude Haiku 5.5 (pytanie i początek odpowiedzi, kilka słów po polsku). Ok. 0,0001 USD na rozmowę (Haiku 5.5: 0,10 USD za milion tokenów wejścia i 0,50 USD wyjścia, sprawdzone 20.12), liczone do limitu zużycia. Gdy się nie uda, zostaje dzisiejszy tytuł z pytania. Dotyczy też rozmów z dymka.
2. **Ikona rozmowy w kolorze modułu**, z którego odpowiedź korzystała, jak w makiecie.
3. **Karty:** przy usuwaniu „Nie usuwaj” / „Przenieś do Kosza” i stan „czekam na wybór”; stany w pierwszej osobie („nic jeszcze nie zmieniłem”).
4. **„Użyto N źródeł danych ›” pod odpowiedzią**, a kroki w środku po rozwinięciu (dziś wiersz „Sprawdzono…” jest nad odpowiedzią).
5. **Bez linijki „Dane: dobierane automatycznie”** nad polem.

## Testy

- Logika: wybór miejsca i jego opis, opis w pytaniu do modelu jako dane, tytuł (także gdy Haiku zawiedzie), stałe podpowiedzi.
- Zachowanie ekranu: `Ctrl J` włącza i wyłącza, `Esc` po kolei, kliknięcie w trybie nie uruchamia zwykłej akcji, limit wyłącza pole.
- e2e z podstawionym modelem: na Dziś i w Kalendarzu zapytanie o blok przesuwa go, siatka pokazuje nową godzinę, „Cofnij” wraca; „Otwórz w Rozmowach” pokazuje tę rozmowę; konto bez asystenta nie ma przełącznika.
- Zrzuty z CI do porównania z makietami przed scaleniem (jak 20.12).

## Poza zakresem

Strony, Hasła, Ustawienia, Kosz, miesiąc i agenda; „Podłącz ChatGPT” w limicie; etapy 4–6 (powroty, głosówki, ułożone plany).

## Do decyzji

| # | Propozycja | Koszt pomyłki |
|---|---|---|
| 1 | Moduły bez makiety dostają obrys na wierszach i sekcjach tym samym wzorem | mały: oznaczenia można dopisać później |
| 2 | Opis miejsca w `details` pytania zamiast nowej kolumny, więc bez migracji | mały |
| 3 | Nowe miejsce = nowa rozmowa; to samo miejsce w tym samym trybie = ta sama | mały |
| 4 | Tytuł z Haiku za ok. 0,0001 USD na rozmowę, w limicie zużycia | mały |
| 5 | Bez zgody dymek odsyła do Rozmów zamiast pokazywać formularz zgody | mały |
