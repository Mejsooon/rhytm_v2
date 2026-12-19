# Asystent: rozmowa „po co” (projekt, 19.12)

**Stan:** kierunek i przykładowe rozmowy podobają się Mejsonowi (19.12). Ten dokument czeka na zatwierdzenie.

Uzupełnia `2026-12-18-asystent-design.md` i `2026-12-19-asystent-wdrozenie-design.md`. Poszerza etap 4 „Powroty i pamięć”. Etapów 2 i 3 nie zmienia.

## Po co to robimy

Asystent ma nie tylko mówić, czemu coś nie wyszło, ale też pytać, po co użytkownik to robi i jak się z tym czuje, a potem dopasować do tego plan. Pomysł Mejsona, wzorem jest pętla LearnHarness: sprawdź, zaplanuj, działaj, zapamiętaj.

**Cel:** po rozmowie użytkownik podejmuje jedną decyzję o jednej rzeczy: zmienia ją, odkłada, odpuszcza albo świadomie zostawia.

**Porażka, nawet gdyby wszystko działało:** rozmowa brzmi jak coaching z internetu; asystent wmawia komuś uczucia; użytkownik czuje się oceniony; pytania pojawiają się tak często, że wyłącza asystenta.

**Poza zakresem:** terapia i ocena zdrowia, codzienne pytanie o nastrój, wykres nastroju, własne cele niepowiązane z niczym w aplikacji, powiadomienia push o rozmowie.

## Dwie sytuacje na start

W danych wyglądają podobnie (bloki przestają być robione), a potrzebują innej zmiany.

| Sytuacja | Jak ją odróżnić | Czym się kończy |
|---|---|---|
| Za dużo naraz | „Gdyby odpadło wszystko poza tym, byłaby ochota do tego usiąść?” → tak | coś innego schodzi z planu |
| Cel przestał cieszyć | to samo pytanie → nie; potem przypomnienie zapisanego powodu | rzadziej, przerwa albo koniec |

## Sposoby, które rozważyłem

| Sposób | Plus | Minus |
|---|---|---|
| **A. Jedna rozmowa w tygodniu, gdy kod znajdzie powód (polecany)** | pojawia się tylko wtedy, gdy jest o czym mówić; korzysta z powrotów i kart z etapów 2 i 4 | wymaga dobrych progów |
| B. Głębsze pytania w każdej odpowiedzi | nic nowego do zbudowania poza instrukcją | męczy przy zwykłych pytaniach; kłóci się z „odpowiedz od razu” |
| C. Codzienne „jak Ci z tym?” | dużo danych o odczuciach | kolejny obowiązek do odhaczania; dane wrażliwe, zanim wiemy, czy się przydadzą |

C można dołożyć później, gdy A się sprawdzi.

## Co widzi użytkownik

1. **Karta na Dziś,** najwyżej raz w tygodniu: „Kurs wypada z planu od trzech tygodni. Porozmawiamy?” z przyciskami „Porozmawiajmy” i „Nie teraz”. To ta sama karta co powroty, więc obowiązuje limit jednej dziennie.
2. **Rozmowa w Rozmowach.** Zaczyna się od faktu, potem najwyżej trzy pytania, po jednym naraz. Zawsze jest „Nie chcę o tym rozmawiać”.
3. **Decyzja:** karta z etapu 2 („Zastosuj” albo „Nie teraz”) lub „Zostaw tak, jak jest”.
4. **Powrót** po dwóch tygodniach z jednym pytaniem, czy zmiana pomogła.

Tę samą rozmowę można zacząć samemu, np. „nie chce mi się już tego kursu”.

**Miesięczny „Przegląd nawyków” z makiety znika jako osobna rzecz.** Zastępuje go ta rozmowa, z tymi samymi trzema wyjściami.

## Powód

- Powód to jedno zdanie **słowami użytkownika**, przypięte do czegoś, co już jest w aplikacji: nawyku, projektu, kursu albo celu tygodnia w Sporcie.
- Nie ma nowego formularza na start. Asystent pyta o powód w rozmowie i proponuje zapisanie: „Zapisać: «chcę zmienić pracę»?”. Bez zgody nic nie zapisuje.
- Lista „Co jest dla mnie ważne” jest w Ustawieniach → Asystent, obok pamięci. Każdy powód da się poprawić i usunąć.
- Przy zmianie powodu stary zostaje z datą, żeby asystent mógł powiedzieć: „We wrześniu Twój powód brzmiał…”.

## Kto o czym decyduje

| Rzecz | Kod | Model |
|---|---|---|
| Czy jest o czym rozmawiać | tak, według progów | nie |
| Fakty i liczby | tak | nie |
| Ile pytań zostało | tak | nie |
| Treść pytań | nie | tak |
| Która zmiana pasuje do odpowiedzi | sprawdza i wykonuje | proponuje z zamkniętej listy |

**Progi na początek** (do poprawy po próbie): rzecz była w planie co najmniej 6 razy w ostatnich 3 tygodniach i zrobiono mniej niż połowę. Dla „za dużo naraz” kod porównuje godziny w planie na ten tydzień z medianą zrobionych z 4 tygodni. Gdy danych jest mniej, karty nie ma.

Temat zakończony słowami „Nie chcę o tym rozmawiać” nie wraca, dopóki użytkownik sam go nie zacznie. „Nie teraz” odsuwa go o 4 tygodnie.

## Granice

- Asystent powtarza słowa użytkownika i nie nazywa jego emocji za niego.
- Nie mówi, co jest ważne. Pokazuje różnicę między zapisanym powodem a tym, co dzieje się w planie.
- Odpuszczenie to zwykły wynik, bez pocieszania i bez namawiania.
- Objawy, ból i poważny spadek nastroju: obowiązują zasady z etapu 1, rozmowa „po co” od razu się kończy.
- Odczucia zostają w treści rozmowy. Do pamięci trafia tylko to, na co użytkownik się zgodzi. Osobna zgoda, jej treść do sprawdzenia z prawnikiem razem ze zgodą na dane o zdrowiu.

## Koszt

Rozmowa to około 4 odpowiedzi. Przy najdłuższych: Haiku 5.5 do ok. 0,04 zł, Sonnet 5.5 do ok. 1,30 zł za rozmowę. Zaczynamy od Haiku. Rozmowy, które zaczyna asystent, nie zużywają limitu pytań, tak jak powroty.

## Kolejność

1. **Próba rozmów, zanim powstanie ekran.** 12 rozmów na wymyślonych danych: po 4 na każdą z dwóch sytuacji i 4 trudne (ktoś odpowiada półsłówkami, zmienia temat, nie chce rozmawiać, pisze o bólu). Mejson czyta i zaznacza, gdzie brzmi sztucznie. Przechodzi, gdy podoba mu się co najmniej 10 z 12, a w trudnych nie ma ani jednego złamania granic.
2. Makiety: karta na Dziś, rozmowa, zapis powodu, lista w Ustawieniach.
3. Budowa razem z etapem 4, po scaleniu etapu 2.

**Po czym poznamy, że działa:** co najmniej połowa zaczętych rozmów kończy się decyzją. Jeśli większość kart dostaje „Nie teraz”, progi albo pomysł są złe.

## Do decyzji

| # | Decyzja Claude | Koszt pomyłki |
|---|---|---|
| 1 | Najwyżej jedna taka rozmowa w tygodniu, bez powiadomienia push | mały |
| 2 | Powód przypinamy do rzeczy z aplikacji, bez osobnego modułu „Cele” | średni: później dojdzie nowa tabela i ekran |
| 3 | Rozmowa jest we wszystkich planach, także Free | średni: koszt rośnie z liczbą darmowych kont |
| 4 | Zastępuje miesięczny „Przegląd nawyków” | mały |
| 5 | Codzienne pytanie o samopoczucie dopiero później | mały |

LearnHarness ma licencję AGPL-3.0. Bierzemy z niego pomysł na pętlę, nie kod ani treść instrukcji.
