# Asystent AI: tryb „Zapytaj” i Rozmowy (projekt, 18.12)

Makiety: strona „Asystent” na kanwie „Rhytm Data Design” (`CMProjectsAsk`, `CMProjectsAskChange`, `CMProjectsAskLimit`, `CMChat`, `CMChatDo`, `CMChatVoice`, `CMChatApply`, `CMChatReview`, `CMChatPlanWeek`, `CMChatPlanTraining`, `CMChatPlanMenu`, `CMChatNew`, `CMChatStart`, `CMChatEmpty`, `CMTodayAsk`, `CMTodayAskChange`, `CMCalendarAsk`, `CMSettingsAssistant`, komponent `CMAsk`).

## Co widzi użytkownik

- **Tryb „Zapytaj”:** przełącznik w górnym pasku każdego ekranu z danymi, skrót Ctrl J. W trybie sekcje i wiersze obrysowują się pod kursorem; klik otwiera dymek przy tym miejscu zamiast zwykłej akcji. Esc zamyka dymek, drugi Esc kończy tryb.
- **Dymek:** podpowiedzi pytań, odpowiedź z „na podstawie: …”, przeniesienie do Rozmów.
- **Rozmowy:** pozycja w głównej grupie paska bocznego (pod Nawykami i snem). Wątki z trybu „Zapytaj” i założone tutaj; dane dokłada się przez „@”.
- **Powroty:** gdy coś ustalicie, asystent zapisuje datę powrotu i wraca kartą na Dziś (najwyżej jedna dziennie).
- **Ustawienia → Asystent:** dostawca, limit, dostęp do danych per moduł, powroty, pamięć, usuwanie historii.

## Jak asystent rozmawia

Instrukcja rhytm, dokładana do każdego pytania niezależnie od dostawcy: najpierw dopytuje, potem coś zauważa, rad daje mało; jedno pytanie naraz; bez pochwał na zapas; zawsze mówi, z jakich danych korzysta.

## Co asystent może zrobić

| Sytuacja | Co robi | Kto zatwierdza |
|---|---|---|
| Prośba wprost („przesuń bieg na jutro”) | zmienia od razu, pokazuje „było → jest” i „Cofnij” | prośba jest zgodą |
| Prośba niejasna (dwa pasujące bloki, zajęta godzina, zakaz z ustawień) | nic nie zmienia, daje 2–3 wybory | użytkownik wybiera |
| Własny pomysł asystenta | karta propozycji: co, od kiedy, do kiedy | „Zastosuj” albo „Nie teraz” |
| Usuwanie, zmiana całej serii | zawsze pyta, także przy prośbie wprost; usunięte idzie do Kosza | użytkownik wybiera |
| Trening z głosówki | wypełnia wpis, pyta tylko o braki | „Zapisz trening” |
| Przegląd nawyków raz w miesiącu | pyta o nawyk, który długo nie idzie: zmień, odłóż, odpuść | użytkownik wybiera |

**Gdzie:** w Rozmowach i w dymku „Zapytaj”; zmieniony element od razu odświeża się na ekranie pod dymkiem. Głosówki tylko w Rozmowach.

**Zakres:** Kalendarz i Dziś, Sport, Nawyki i sen, Projekty; zgoda osobno dla każdego, tylko gdy moduł wolno czytać. Hasła, konto i płatności nigdy.

**Cofanie:** każda zmiana trafia na listę „Ostatnie zmiany” (30 dni) i da się ją cofnąć w całości. Jeśli blok zmieniono później ręcznie, „Cofnij” mówi o tym i pyta. Cofnięcie i kliknięcia na kartach nie zużywają pytań.

**Głosówka:** do 2 minut, jedno pytanie z limitu. Nagranie znika po przepisaniu, zostaje tekst, który można poprawić.

**Bezpieczeństwo:** model tylko wskazuje działanie z zamkniętej listy, a wykonuje je serwer z prawami użytkownika i tą samą walidacją co formularze. O pytaniu przed usunięciem decyduje kod, nie model. Treść notatek, stron i nazw bloków to dane, nigdy polecenia.

**Granice rozmowy:** „Nie chcę o tym rozmawiać” kończy temat bez dopytywania i bez powrotu. Przy objawach i poważnych sprawach samopoczucia asystent nie ocenia, tylko odsyła do specjalisty.

## Dostawcy (stan na 12.2026, sprawdzony 18.12)

| Konto użytkownika | Co działa |
|---|---|
| ChatGPT Plus / Pro | „Sign in with ChatGPT”: zapytania z planu użytkownika, tygodniowy limit ustawiany przez użytkownika. Aplikacja komercyjna czeka na client ID z listy oczekujących OpenAI. ChatGPT Free nie korzysta z planu w innych aplikacjach. |
| Claude | Tylko konto Claude Platform (API) przez „linked billing”, płatne za zużycie. Plan Pro/Max z claude.ai nie działa w innych aplikacjach. |
| Gemini | Klucz API z Google AI Studio (darmowy próg Google; do sprawdzenia przy wdrożeniu). |
| Model rhytm | Nasz klucz przez Vercel AI Gateway; koszt po naszej stronie. |

## Plany (zatwierdzone przez Mejsona 18.12)

| Plan | Własne konto | Model rhytm |
|---|---|---|
| Free | 30 pytań tygodniowo | 30 pytań i 1 plan w miesiącu |
| Pro (19 zł) | bez limitu rhytm | 300 pytań i 8 planów w miesiącu |
| Ultra (49 zł, 490 zł za rok) | bez limitu rhytm | 1000 pytań, 30 planów i 100 głębokich analiz w miesiącu |

Zwykłe pytania idą do Claude Haiku 5.5, głębokie analizy do Claude Sonnet 5.5.

**Zmiana planu:** Free → Pro albo Ultra to zwykły zakup. Pro → Ultra działa od razu, z dopłatą różnicy za resztę opłaconego okresu. Ultra → Pro i anulowanie działają od końca okresu, bez zwrotów.

Koszt pełnego limitu przy założeniu 8 tys. tokenów wejścia i 900 wyjścia na pytanie (kurs 4,15 zł): Free 0,16 zł, Pro 1,60 zł, Ultra ok. 16 zł. Kod musi mieć twardy limit długości pytania i odpowiedzi.

**Pytanie** to odpowiedź o jednej rzeczy z 1–2 źródeł. **Głęboka analiza** (tylko Ultra) szuka związków w danych z całego miesiąca z kilku źródeł. Użytkownik włącza ją sam w polu wiadomości w Rozmowach, na jedno pytanie; ma osobny licznik. Zawsze odpowiada na nią model rhytm, także gdy podłączone jest własne konto.

Limit dostawcy (np. tygodniowy ChatGPT) obowiązuje niezależnie od naszego.

## Ułożone plany: tydzień, trening, jadłospis

Jedno pytanie → szkic → odznaczenie i „Zamień” → „Dodaj wybrane”. Przed zapisem nic się nie zmienia, „Cofnij wszystko” zdejmuje całość naraz.

| Plan | Pytanie przed planem | Z czego korzysta | Dokąd trafia |
|---|---|---|---|
| Tydzień | co ma pierwszeństwo | Kalendarz, terminy, pora najlepszej pracy | Kalendarz |
| Trening, 4 tygodnie | ból albo kontuzja | historia w Sporcie, cel, wolne dni | Sport i Kalendarz |
| Jadłospis, 7 dni | alergie i wykluczenia | przepisy użytkownika, cel kcal, treningi | Odżywianie i lista zakupów |

- **Liczy kod, nie model:** wolne godziny, kolizje, kalorie i przyrost obciążenia. Model wybiera i układa, a serwer odrzuca pozycję, która łamie zasady.
- **Tydzień:** stałe bloki zostają na miejscu, co najmniej jeden dzień bez nowych bloków.
- **Trening:** start od tego, co użytkownik robi teraz, najwyżej około 10% więcej z tygodnia na tydzień, czwarty tydzień lżejszy. Przy bólu albo kontuzji nie ma planu, jest odesłanie do specjalisty.
- **Jadłospis:** alergie sprawdza kod na składnikach przepisów. Nie schodzi poniżej celu z Ustawień i nie układa diet leczniczych.
- **Limit:** osobny licznik, plan liczy się przy pierwszym szkicu; odznaczanie i zamiany są darmowe. Koszt szacowany na około 0,20 zł za plan na Sonnet 5.5, do potwierdzenia testem.
- **Kolejność budowy:** tydzień, jadłospis, trening.

## Pierwsze uruchomienie i puste konto

- **Zgoda przed pierwszą rozmową:** kto odpowiada, co może czytać, co może zmieniać. Nic nie jest zaznaczone z góry. Zgoda zapisuje się z datą i da się ją cofnąć w Ustawieniach. Zmiana dostawcy na innego pokazuje ten ekran ponownie.
- **Za mało danych:** asystent nie zgaduje. Mówi, czego brakuje (progi jak przy wnioskach: 10 nocy, 20 zrobionych bloków), i może wrócić, gdy się uzbiera. Od pierwszego dnia działają polecenia, zapis treningu i szkic jutra.

## Pamięć

Asystent zapamiętuje krótkie rzeczy z rozmów (np. „W środy rano pracujesz nad rhytm”). W Ustawieniach widać każdą z nazwą rozmowy; można ją poprawić, zapomnieć albo wyczyścić wszystko. Ze snu i zdrowia zapamiętuje tylko to, co użytkownik powie wprost. Wyłączona pamięć zostawia zapisane rzeczy, ale ich nie używa.

## Prywatność

Do dostawcy trafia tylko wycinek danych potrzebny do pytania. Hasła (sejf) nigdy, bez przełącznika. Moduły można wyłączać w Ustawieniach.

## Otwarte

- Czym zamieniać głosówki na tekst i ile to kosztuje; sprawdzić jakość po polsku na nazwach ćwiczeń i liczbach.
- Które modele dostawców dobrze wybierają działania z listy (test na 20–30 poleceniach).
- Strona we Framerze obiecuje „kredyty na funkcje AI” w Pro; dopasować tekst do 300 pytań.
- Sprawdzić jakość Haiku 5.5 po polsku na 20–30 prawdziwych pytaniach, zanim ogłosimy limity.
- Wniosek o client ID „Sign in with ChatGPT”.
- Tryb „Zapytaj” w Stronach oraz w widokach miesiąca i agendy Kalendarza: co jest „sekcją”.
- Zgoda na dane o zdrowiu: treść i sposób zapisu sprawdzić z prawnikiem przed betą.
- Porównanie planów obiecuje w Pro „Plany treningowe od trenera”; zdecydować, czy zastępuje je plan od asystenta.
- Na później: głosówki poza treningiem, wejście z Ctrl K, powiadomień i Pomocy.
