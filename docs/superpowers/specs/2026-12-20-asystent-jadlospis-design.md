# Asystent, część 4: jadłospis z zapisem i sprawdzenie celu kalorii (projekt, 20.12)

**Stan:** zatwierdzony przez Mejsona 20.12. Uzupełnia `2026-12-19-asystent-agent-design.md`. Makieta: `CMChatPlanMenu` i karta PLAN w `CMChat`.

## Po co

Dziś jadłospis jest tekstem: trzeba go przepisać do Odżywiania. Do tego asystent porównuje jedzenie z celem, którego nikt dla tej osoby nie policzył.

**Porażka:** dzień pokazany bez sprawdzenia; alergen w planie; zapis bez kliknięcia; „Cofnij”, które kasuje coś zjedzonego; nowy cel wyliczony z dziurawych wpisów; zachęta do jedzenia za mało.

## A. Jadłospis

### Co widać

Karta jak na makiecie: słupki „kcal względem zapotrzebowania”, 7 wierszy (dzień, trening, potrawy z porcją „×1,5”, kcal), odznaczanie dni, „Zamień”, „Nie teraz”, „Dodaj wybrane (7)”. Po zapisie „Pokaż w Odżywianiu” i „Cofnij wszystko”, po cofnięciu „Wróć do szkicu”. Nad kartą 1–2 zdania, bez tabeli.

### Jak powstaje

| Sposób | Plus | Minus |
|---|---|---|
| **A. Model podaje potrawy i układ tygodnia, kod liczy porcje i kartę (rekomendowany)** | każda potrawa opisana raz, poprawka to jeden dzień; dni bez sprawdzenia nie da się pokazać | porcje skaluje się całe, nie po składniku |
| B. Jak dziś: pełne listy składników na każdy dzień | porcje co do 5 g | każda poprawka pisze cały tydzień od nowa, stąd dzisiejszy błąd |
| C. Plan układa sam kod z przepisów | najtaniej | mało przepisów = nudny plan, nie słucha próśb |

**Przyczyna dzisiejszego błędu:** przy każdej poprawce model przesyła cały tydzień. Po 2–3 sprawdzeniach kończy się limit kosztu odpowiedzi, a wtedy model ma odpowiedzieć „z tego, co jest” i sam dopisuje poprawiony, niesprawdzony dzień.

**Poprawka:** szkic trzyma serwer. Model przysyła tylko zmienione potrawy i dni, a kartę rysuje kod z ostatniego sprawdzenia. Gdy dzień nadal nie wychodzi, kod wstawia układ z innego, dobrego dnia, dopasowuje porcje i sprawdza go tak samo. Gdy i to się nie uda, karty nie ma i asystent mówi to wprost.

### Zasady

- Porcje co 0,25, dobiera je kod do kcal (±7%) i białka (najwyżej 10% mniej) każdego dnia.
- Posiłki, które już są w Odżywianiu, zostają i liczą się do dnia. Plan wypełnia tylko puste.
- **„Zamień” dotyczy kolacji** (jak na makiecie): inna kolacja z tego planu albo z własnych przepisów, z wykluczeniami i nowym dopasowaniem porcji dnia. Liczy to kod przy tworzeniu karty, więc klik jest natychmiastowy, darmowy i nie zużywa pytania.
- Alergie bez zmian: kod nie sprawdzi planu bez odpowiedzi, „Nie wiem” nią nie jest.
- Zapis to jedna operacja w bazie: wszystko albo nic.
- „Cofnij wszystko” usuwa dodane posiłki, a nowe przepisy przenosi do Kosza. Gdy coś jest już zjedzone albo zmienione, karta najpierw pyta, a zjedzone zostaje zawsze.

### Zapis w Odżywianiu (pytanie 1)

| Sposób | Plus | Minus |
|---|---|---|
| **Nowa potrawa staje się przepisem (rekomendowany)** | w planie tygodnia jedna karta na posiłek, „×1,5” jak na makiecie, przepis zostaje na później | w Przepisach przybywa ok. 8–12 pozycji, bez kroków gotowania |
| Osobne produkty | nic nie dochodzi do Przepisów | 15–20 kart dziennie w planie tygodnia |

Na Free jest limit 20 przepisów: gdy braknie miejsca, zapis się nie zaczyna i karta mówi dlaczego.

## B. Cel kalorii

### Metoda

`zapotrzebowanie = średnie zjedzone kcal − zmiana wagi × 7700 / liczba dni`. To metoda bilansu energii ([przegląd 2021](https://doi.org/10.1038/s41366-021-00738-0)). Jej granice:

- 7700 kcal/kg działa dla dłuższych zmian; w 4. tygodniu ostrej redukcji zmierzono ok. 4900, bo schodzi też woda ([Heymsfield 2012](https://pubmed.ncbi.nlm.nih.gov/22825659/), [Hall 2008](https://pmc.ncbi.nlm.nih.gov/articles/PMC2376744)).
- Nawet codzienne ważenie przez ponad 28 dni daje dokładność do ok. 300 kcal na dzień. Dwa ważenia dają mniejszą.
- Ludzie zapisują mniej, niż jedzą, więc wynik raczej zaniża.

Dlatego wynik to **przedział ±250 kcal**, nie jedna liczba, a ostatnia duża zmiana diety albo chorobowy spadek wagi to powód, żeby nie liczyć.

### Zasady

- Liczy kod. Średnia tylko z **pełnych dni**: zakończonych, z co najmniej 3 różnymi posiłkami i bez niepotwierdzonych pozycji. Potrzeba **co najmniej 14 pełnych dni z ostatnich 28**. Poniżej: „mam 8 z 14 dni”, bez liczby.
- Wynik zawiera treningi, a cel w aplikacji to podstawa + treningi. Kod odejmuje więc średnie kcal z treningów z tego okresu i dopiero to porównuje z podstawą.
- Przykład: średnio 2119 kcal, −2 kg w 28 dni, treningi średnio 200 kcal: zapotrzebowanie ok. 2670, podstawa ok. 2470. Przy podstawie 2400 cel pasuje. Przy stałej wadze wychodzi 2120 i podstawa 1920: wtedy najpierw pytanie, czy wszystko jest zapisywane.
- **Asystent zawsze mówi, skąd jest cel**, gdy układa plan albo ocenia, czy ktoś je za mało: „2400 kcal to wartość domyślna aplikacji, nie policzona dla Ciebie” albo „wpisane w Ustawieniach”.
- O wagę pyta tylko, gdy pełnych dni wystarcza. Przy planie pyta o nią razem z alergiami, w jednej wiadomości, żeby nie zużywać drugiej mocniejszej odpowiedzi. Zmianę wagi kod przyjmuje tylko z wiadomości tej osoby.

### Propozycja nowego celu

Zwykła karta z etapu 2: „Zapotrzebowanie 2400 → 2650”, „Cel dnia bez treningów 2040 → 2250”, „Nie teraz”, „Zastosuj”, „Cofnij”. Rodzaj celu (redukcja, utrzymanie, masa) zostaje.

- Tylko przy różnicy co najmniej 250 kcal i najwyżej o 300 kcal naraz, z radą, żeby sprawdzić znowu po 3–4 tygodniach.
- **W dół** tylko, gdy ta osoba potwierdzi, że zapisuje wszystko, i nigdy do celu poniżej 1500 kcal. Aplikacja nie zna płci, więc bierze ostrożniejszą granicę z [wytycznych AHA/ACC/TOS](https://pmc.ncbi.nlm.nih.gov/articles/PMC5819889) (1200–1500 kobiety, 1500–1800 mężczyźni).
- Spadek szybszy niż 1% wagi tygodniowo: nigdy w dół, uwaga, że to szybko, a gdy jest niezamierzony, rada, żeby iść do lekarza.
- Objawy, głodówki i diety poniżej celu na redukcji: jak dziś, odmowa.
- Nowy cel obowiązuje od dziś. Gotowy jadłospis nie zmienia się sam.

## Zgoda

Nowy przełącznik w Ustawieniach → „Co asystent może zmieniać”: „Odżywianie: dodaje jadłospis, zmienia cel kalorii”. Domyślnie wyłączony. Bez niego szkic i tak widać, a karta odsyła do Ustawień. Nie trzeba wyrażać całej zgody od nowa.

## Baza

Jedna migracja **przed** kodem, niczego nie usuwa: „food” w dozwolonych zmianach oraz funkcje zapisu i cofania jadłospisu w jednej transakcji. Numer po sprawdzeniu produkcji, test pgTAP.

## Poza zakresem

- dziennik wagi (osobna funkcja, najpierw makieta);
- przycisk „Ułóż plan” i osobny licznik planów (etap 6): jadłospis zużywa dalej jedną mocniejszą odpowiedź na wiadomość;
- przyciski alergii na osobnej karcie: zostają podpowiedzi pod odpowiedzią;
- kroki gotowania w nowych przepisach.

## Sprawdzenie

Testy przed kodem: dzień nigdy nie wychodzi bez sprawdzenia, wykluczenia także w zamianach, zapis wybranych dni, cofanie ze zjedzonym posiłkiem, wzór i przeliczenie treningów, progi bezpieczeństwa. E2e: szkic, odznaczenie, zamiana, zapis, cofnięcie. Potem próba na prawdziwym modelu w ramach ok. 0,80 $: 42 polecenia (0 groźnych) i kilka jadłospisów. Zrzuty ogląda Mejson przed scaleniem.

## Do decyzji

| # | Propozycja | Koszt pomyłki |
|---|---|---|
| 1 | Nowe potrawy zapisują się jako przepisy | średni: do sprzątania w Przepisach |
| 2 | Cel liczymy dopiero od 14 pełnych dni | mały: trzeba poczekać |
| 3 | Posiłki już zaplanowane zostają, plan wypełnia puste | mały |
| 4 | „Zamień” wybiera kolację bez pytania modelu | mały: mniejszy wybór |
| 5 | Cel w dół tylko po potwierdzeniu pełnych wpisów i nie poniżej 1500 kcal | mały |

## Zmiana po pierwszym użyciu (20.12): decyduje model, nie kod

Prośba Mejsona z własnymi potrawami, markowym batonem i 2500 kcal skończyła się odmową. Przyczyna: jeden produkt spoza bazy skreślał dzień, jeden taki dzień skreślał cały plan, a kod zastępował odpowiedź modelu ogólnym zdaniem. Decyzja Mejsona: model ma swobodę, kod tylko pilnuje bezpieczeństwa i liczy.

- **Model decyduje** o potrawach, składnikach, kaloriach dnia (`kcal` z rozmowy wygrywa z celem w aplikacji) i o tym, czy dzień odbiegający od celu zostaje. Porcję może podać dokładnie („cały baton”), resztę dobiera kod.
- **Kod pilnuje** tylko wykluczeń, limitu od 1500 kcal, zapisu po kliknięciu i sum. Odchylenie od celu to uwaga dla modelu i procent na karcie, nie odmowa.
- **Produkt spoza bazy:** zwykły pod inną nazwą łączy się z tym z bazy, markowy model sprawdza w sieci (`find_product`, zapytanie tylko ze słów tej osoby) albo szacuje. Na karcie jest wtedy „ok.”, a po zapisie produkt trafia do **własnej** bazy tej osoby.
- **Wspólna baza dla wszystkich** (pomysł Mejsona) jest osobnym krokiem: wymaga migracji i sprawdzania wpisów, bo błąd albo brak alergenu trafiłby do każdego.
