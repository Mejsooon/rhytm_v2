# Asystent: wdrożenie w aplikacji (projekt, 19.12)

Uzupełnia `2026-12-18-asystent-design.md`. Tamten dokument mówi, **co** robi asystent (zachowania, limity, zasady zgody). Ten mówi, **jak** to budujemy i w jakiej kolejności. Przy różnicy wygrywa ten.

Makiety: strona „Asystent” kanwy „Rhytm Data Design”, 22 plansze, w repo w `docs/design/mockups` (stan z 19.12). Wygląd i zachowanie z makiet są wiążące.

## Cel

Użytkownik pyta o swoje dane i dostaje odpowiedź ze wskazaniem, z czego ona wynika, a potem może poprosić o zmianę planu i zawsze ją cofnąć. Asystent jest warunkiem premiery.

**Porażka, nawet gdyby wszystko działało:** wyciek danych do kogoś innego, zmiana, której nie da się cofnąć, zmyślona liczba podana jako fakt, rachunek wyższy niż wpływy z planów.

## Decyzje Mejsona (19.12)

1. W pierwszej wersji odpowiada **tylko model rhytm**. ChatGPT, Claude i Gemini są w Ustawieniach nieaktywne, z „wkrótce”.
2. **Sześć etapów** w kolejności: Rozmowy → zmiany w planie → „Zapytaj” → powroty i pamięć → głosówki → ułożone plany.
3. Do końca prac asystenta widzą **tylko wybrane konta**, na początek konto Mejsona.
4. **Plan Ultra** istnieje z limitami i głęboką analizą, nadawany ręcznie jak Pro. Zakup, dopłaty i faktury powstaną z płatnościami.

## Sposoby, które rozważyłem

**Skąd model ma dane**

| Sposób | Plus | Minus |
|---|---|---|
| **A. Kod przygotowuje wycinek z dołączonych źródeł (wybrany)** | stały koszt: jedno zapytanie na pytanie; zgody pilnuje kod; model nie ma czym sięgnąć dalej | pytanie o niedołączone dane wymaga „@” |
| B. Model sam wybiera, co doczytać | swobodniejsze pytania | kilka zapytań na pytanie, zmienny koszt, trudniej pokazać, co wysłano |
| C. Model pisze zapytania do bazy | największa swoboda | za duże ryzyko dla danych i kosztów |

Makiety pokazują właśnie A: źródła siedzą w polu wiadomości, a bez nich asystent „zna tylko to, co napiszesz”.

**Połączenie z modelem:** Vercel AI Gateway z AI SDK 7 (wybrane 18.12) zamiast bezpośredniego klucza Anthropic. Powód: cena bez narzutu, miesięczny budżet w panelu, nieprzechowywanie danych bez osobnej umowy, a na Vercel nie potrzeba osobnego klucza.

## Jak działa jedno pytanie

1. Przeglądarka wysyła tylko: rozmowę, tekst i rodzaj (nowe, edycja, „odpowiedz jeszcze raz”, głęboka analiza). Historii rozmowy od przeglądarki serwer nie przyjmuje, czyta ją z bazy.
2. Serwer sprawdza konto, zgodę i długość, a potem **rezerwuje pytanie** w bazie. Rezerwacja jest jedną operacją pod blokadą, więc dwa równoległe pytania nie przeskoczą limitu. Jedno konto ma najwyżej jedną odpowiedź w toku.
3. Serwer bierze źródła dołączone do rozmowy, odrzuca te bez zgody albo spoza konta i czyta je z uprawnieniami użytkownika (RLS).
4. Kod liczy podsumowania (średnie, sumy, udziały) i układa ponumerowane fakty, np. `[K3] 23 bloki z 14 dni, 17 zrobionych`. **Model nie liczy**, tylko wybiera i układa. Gdy dołączone są dwa pasujące źródła, kod dokłada gotowe zestawienia ze stałej listy: sen a poranne biegi, sen a zrobione bloki, późny ostatni blok a pora snu, nawyki a zrobione bloki. Prognozę projektu bierze z istniejącej logiki Projektów. Innych związków asystent nie ogłasza.
5. Model odpowiada strumieniem i wskazuje fakty po numerach. Kod zamienia numery na odznaki z dymkiem i usuwa numery, których nie było. Pod odpowiedzią jest „Użyto N źródeł danych”. Po zakończeniu kod porównuje liczby z odpowiedzi z faktami i tekstem użytkownika. Gdy jakiejś nie ma, pod odpowiedzią jest dopisek „Tej liczby nie ma w Twoich danych: …”.
6. Odpowiedź zapisuje serwer, także gdy użytkownik przejdzie na inny ekran. Wtedy na liście jest „Nowa odpowiedź”.

**Błąd dostawcy albo ucięta odpowiedź:** wiadomość zostaje, pytanie wraca do limitu, jest „Spróbuj ponownie”. **„Zatrzymaj”:** odpowiedź znika z ekranu, ale pytanie się liczy, bo koszt już powstał.

## Dane, które trafiają do modelu

| Źródło | Co wysyłamy | Czego nie |
|---|---|---|
| Kalendarz · 14 dni | bloki: nazwa, kategoria, plan i wynik, wolne godziny do 7 dni w przód | notatki bloków |
| Projekty | nazwy, terminy, zadania, kamienie, czas z 14 dni | opisy, linki do repozytoriów |
| Sport · miesiąc | biegi, treningi i serie, plan tygodnia | — |
| Sen · 14 nocy | godziny, średnie, notatki snu | — |
| Nawyki · 30 dni | odhaczenia, serie | notatki nawyków |
| Pieniądze · miesiąc | sumy i limity według kategorii, suma subskrypcji | nazwy transakcji, konta, salda |
| Nauka | kursy, książki, terminy | — |
| Odżywianie · tydzień | posiłki, kalorie, makro, cel | — |
| Podróże | wyjazdy i plan dni | rezerwacje, kwoty |

- Głęboka analiza bierze z tych samych źródeł 30 dni zamiast krótszego okresu.
- **Hasła nigdy.** Kod asystenta nie importuje niczego z `vault` i `passwords`; pilnuje tego test.
- **Strony:** w Ustawieniach nieaktywne, z „wkrótce”. Nie ma ich na liście „@” w makiecie i nie wiadomo, którą stronę wysłać.
- **Jedna zgoda na moduł**, ta sama lista na starcie i w Ustawieniach: Kalendarz i Dziś, Projekty, Sport, Nawyki i sen, Pieniądze, Nauka, Podróże, Odżywianie. Makieta startu pokazuje pięć, ale bez pozostałych użytkownik nie wiedziałby, że może je włączyć. Moduł spoza konta nie pojawia się na listach. „Nawyki i sen” mówi wprost o notatkach snu i o danych o zdrowiu.
- **Wyłączenie modułu działa też wstecz:** odpowiedzi, które z niego korzystały, zostają na ekranie, ale nie idą już do modelu z historią rozmowy. Słowa samego użytkownika zostają.
- Każde zapytanie: bez przechowywania po stronie dostawcy i z modelem uruchomionym w Unii Europejskiej (o 10% drożej). W Unii modele Claude działają przez AI Gateway u Amazona i Google, nie u samego Anthropic, więc tekst zgody brzmi: „trafiają przez Vercel do modelu Claude na serwerach Amazon albo Google w Unii Europejskiej”. Z datą zgody zapisujemy wersję tego tekstu, a zmiana firmy pokazuje zgodę ponownie. Gdy nie da się tego spełnić, zapytanie ma się nie udać, a nie pójść gdzie indziej.

## Bezpieczeństwo

- Nazwy bloków, projektów i notatki to dane. Trafiają w osobnym, oznaczonym miejscu, a instrukcja zabrania traktowania ich jak poleceń. Prawdziwą ochroną są jednak granice w kodzie: w etapie 1 model nie ma **żadnych** narzędzi, a od etapu 2 tylko zamkniętą listę działań.
- Odpowiedź to zwykły tekst z akapitami. Linków, obrazków i HTML nie wyświetlamy, więc podstawiony tekst nie wyśle danych na zewnątrz.
- Licznik pytań zapisuje tylko serwer (klucz tajny Supabase), bo inaczej użytkownik mógłby go sobie wyzerować. Rozmowy i ustawienia idą przez sesję użytkownika i RLS.
- W logach nie ma treści pytań ani odpowiedzi, tylko liczba tokenów, czas i kod błędu.
- Rozmowy są w eksporcie danych. Znikają z kontem, a na prośbę użytkownika od razu, bez Kosza.

## Modele, limity i koszt

| Rodzaj | Model | Najwięcej wejścia / wyjścia | Najwyższy koszt sztuki |
|---|---|---|---|
| Pytanie | Claude Haiku 5.5 | 14 tys. / 3 tys. tokenów | ok. 0,01 zł |
| Głęboka analiza | Claude Sonnet 5.5 | 15 tys. / 4 tys. | ok. 0,32 zł |
| Ułożony plan (etap 6) | Claude Sonnet 5.5 | 10 tys. / 4 tys. | ok. 0,27 zł |
| Głosówka do 2 min (etap 5) | do wyboru po teście | — | ok. 0,01–0,03 zł |

Ceny sprawdzone 19.12 w AI Gateway, z dopłatą za Unię, kurs 4,15 zł jak w specu z 18.12.

**Najgorszy miesiąc jednego konta**, czyli pełny limit i każda odpowiedź najdłuższa: Free ok. 0,60 zł, Pro ok. 5,50 zł, **Ultra ok. 51 zł, czyli więcej niż cena 49 zł**. Spec z 18.12 podawał dla Ultra ok. 16 zł, bo liczył krótsze analizy i nie obejmował planów. Limitów na razie nie zmieniam: prawdziwy koszt zmierzymy w etapie 1, a Ultra i tak nie jest w sprzedaży.

- Miesiąc liczymy od 1. dnia, czas polski. Edycja i „odpowiedz jeszcze raz” to nowe pytanie.
- Wiadomość ma do 2000 znaków. Do modelu idzie najwyżej 12 ostatnich wiadomości.
- Ponad tym stoi miesięczny budżet w panelu Vercel. Po jego przekroczeniu użytkownik widzi błąd połączenia.
- Najwięcej wyjścia obejmuje też „myślenie” modelu. Ustawiamy najniższy potrzebny poziom, a test pokaże, czy odpowiedzi się mieszczą.
- Liczby limitów są w bazie i w `limits.ts`; zgodność sprawdza test.

## Baza

Jedna migracja na etap, nowe nazwy po angielsku. Etap 1 (`20270103100000_assistant.sql`), niczego nie usuwa:

- `profiles.assistant_enabled`, domyślnie `false`; zmienia tylko administrator, tak samo jak `plan`. Plan dostaje wartość `ultra`.
- `assistant_settings`: wiersz na konto z datą zgody i listą modułów do czytania. Każda zmiana zgody dopisuje się do `assistant_consents` (tylko dopisywanie).
- `assistant_conversations`: tytuł, źródła, czas ostatniej wiadomości, czas ostatniego otwarcia.
- `assistant_messages`: rola, stan (`pending`, `done`, `stopped`, `error`), tekst, użyte źródła i cytaty, ocena.
- `assistant_requests`: rodzaj, stan, model, tokeny. Usunięcie rozmowy nie usuwa wiersza, więc nie odnawia limitu.
- `reserve_assistant_request`: tylko dla serwera, sprawdza włączenie konta, plan i limit.

Późniejsze etapy dodają `assistant_changes` (2), ustalenia i pamięć (4).

## Etapy

**1. Rozmowy (tylko czytanie).** Ekran `/rozmowy` i `/rozmowy/[id]`, pierwsze uruchomienie ze zgodami, źródła przez „@”, cytaty, limity, błąd, zatrzymanie, edycja, oceny, szukanie, usuwanie, głęboka analiza. Ustawienia → Asystent: dostawca, limit, dane, historia. Ultra w planach. Test jakości na 25 polskich pytaniach.
Przyciski z późniejszych etapów (mikrofon, „Ułóż plan”, flaga powrotu, zgoda na zmiany) pojawią się razem z działaniem.

**2. Zmiany w planie.** Zamknięta lista działań w Kalendarzu, Sporcie, Nawykach i Projektach, wykonywana istniejącymi akcjami aplikacji. Karty zmiany, propozycji i wyboru, „Cofnij”, „Ostatnie zmiany”, zgoda na zmiany. Kod, nie model, decyduje, że usuwanie i seria pytają. Najwyżej 5 zmian na pytanie.

**3. „Zapytaj”.** Przełącznik i Ctrl J, obrys, dymek z tą samą rozmową i kartami. Najpierw Dziś, Kalendarz (tydzień i dzień) i Projekty, bo mają makiety; potem tym samym wzorem Sport, Nawyki, Pieniądze, Nauka, Odżywianie i Podróże. Bez przełącznika: Hasła, Ustawienia, Kosz, Strony oraz miesiąc i agenda.

**4. Powroty i pamięć.** Ustalenia z datą, karta na Dziś (najwyżej jedna dziennie), „Co o Tobie pamiętam”, przegląd nawyków raz w miesiącu, „Daj znać, gdy się uzbiera”. Wiadomości, które asystent zaczyna sam, nie zużywają limitu.

**5. Głosówki.** Najpierw test na nagraniach Mejsona. Kandydaci, którzy nie przechowują nagrań: Microsoft MAI-Transcribe 2.5, Mistral Voxtral, Grok STT. ElevenLabs i OpenAI odpadają, bo przez AI Gateway tego nie zapewniają.

**6. Ułożone plany.** Tydzień, jadłospis, trening, w tej kolejności.

Etapy 2–6 dostają przed startem krótki własny plan. Po etapie 6 włączamy asystenta wszystkim i porównujemy działanie ze stroną „Asystent”.

## Testy

- Logika: wycinki danych, limity, zamiana numerów na cytaty, granice długości, zakaz importu sejfu.
- pgTAP: obce konto nic nie widzi; użytkownik nie włączy sobie asystenta, nie zmieni licznika ani zgód wstecz; 31. pytanie na Free odrzucone; zwrot pytania; usunięcie rozmowy nie odnawia limitu.
- Zachowanie ekranu: błąd zostawia wiadomość, usunięcie pyta, brak zgód daje „Zacznij bez danych”, Esc kończy edycję.
- e2e z udawanym modelem, bez wychodzenia do sieci.
- Jakość: 25 pytań na wymyślonych danych, odpowiedzi czyta Mejson. Kilka z nich ma w nazwach bloków podstawione polecenia. **Próg przejścia do ekranu:** co najmniej 22 dobre odpowiedzi, żadnej zmyślonej liczby i żadnego wykonanego podstawionego polecenia. Gdy Haiku nie przejdzie, najpierw poprawiamy instrukcję i poziom myślenia. Sonnet do zwykłych pytań to ok. 0,22 zł za sztukę, więc wymagałby nowych limitów i decyzji Mejsona.

## Kroki Mejsona

Przed próbą etapu 1 na żywo: dokupić środki AI Gateway (bez zakupu nieprzechowywanie danych nie działa na planie Hobby), ustawić miesięczny budżet, uruchomić migrację i włączyć asystenta na swoim koncie. Do testu jakości lokalnie: klucz AI Gateway w `.env.local`. Dokładne polecenia podam przy pull requeście.

## Poza zakresem

Własne konta AI, płatności, telefon, „Zapytaj” w Stronach, wejście z Ctrl K, głosówki poza treningiem. Osobne zadanie innej sesji: zgoda na dane o zdrowiu w całej aplikacji i wiek 16 lat. Zgoda asystenta działa niezależnie od niej.

## Do decyzji

| # | Decyzja Claude | Koszt pomyłki |
|---|---|---|
| 1 | Dane idą tylko z dołączonych źródeł, model sam nie doczytuje | średni: inny sposób to przebudowa serwera rozmów |
| 2 | Model działa w Unii, 10% drożej | mały, jedno ustawienie |
| 3 | Strony nieaktywne, choć makieta Ustawień ma przełącznik | mały |
| 4 | Kolumna „Twoje konto” w tabeli limitów ukryta, dopóki nie ma innych dostawców | mały |
| 5 | „Zatrzymaj” zużywa pytanie | mały |
| 6 | Wiadomości, które asystent zaczyna sam, nie zużywają limitu | mały |
| 7 | Limity Ultra zostają do pomiaru, choć w najgorszym miesiącu koszt przekracza cenę | duży dopiero po starcie sprzedaży |
| 8 | Na starcie jest osiem zgód zamiast pięciu z makiety, a tekst mówi o Amazonie i Google zamiast o Anthropic | mały |
| 9 | Liczba spoza danych dostaje dopisek, odpowiedź nie jest blokowana | mały |
| 10 | Treść zgody i przekazywanie danych dostawcom sprawdza prawnik przed betą | duży, jeśli pominięte |
