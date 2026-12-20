# Prosty agent i MCP (projekt, 20.12)

**Stan:** zatwierdzony przez Mejsona 20.12 („Tak buduj”), trwa próba. Zastępuje w całości `2026-12-19-asystent-agent-design.md` od strony działania i porzuca wspólną bazę produktów.

## Po co

Mejson: agent ma działać tak, jak Claude podłączony przez MCP: odpowiada normalnie, sam decyduje, co przeczytać i zmienić. Poprawia się go w rozmowie, a nie regułami w kodzie. Ten sam zestaw narzędzi ma potem służyć osobom, które piszą do rhytm z własnego Claude'a.

Dziś asystent ma ok. 12 tys. wierszy kodu bez testów i prób, w dużej części reguły: które źródła dobrać, które polecenia rozpoznać, jakich pytań nie przepuścić. Każdy nowy przypadek wymaga nowej reguły, a zmienić umie tylko 5 z 8 modułów.

**Porażka:** agent zmienia dane innej osoby; skasowanego nie da się odzyskać; strona z internetu wywołuje zmianę; jedna osoba zużywa całą pulę środków; zgoda mówi „Unia Europejska”, a dane idą do USA.

## Sposoby

| Sposób | Plus | Minus |
|---|---|---|
| **A. Nowy prosty agent obok obecnego, narzędzia wspólne z MCP (rekomendowany)** | obecny działa do czasu porównania; MCP prawie za darmo | przez chwilę dwie wersje w kodzie |
| B. Zdejmowanie reguł z obecnego, jedna po drugiej | mniejsze kroki | reguły zależą od siebie, każdy krok grozi zepsuciem |
| C. Od razu MCP, bez asystenta w aplikacji | najmniej kodu i zero kosztu modelu po naszej stronie | tylko dla osób z własnym Claude'em |

## Jak działa

1. Model dostaje krótką instrukcję (kim jest, dzisiejsza data, jak zwracać się do osoby, że może się mylić), rozmowę i narzędzia. Nie ma wyboru źródeł przed odpowiedzią, rozpoznawania poleceń ani obowiązkowych pytań.
2. **Narzędzia to te same akcje, które uruchamiają przyciski w aplikacji.** Mają już sprawdzanie danych, limity planu i prawa dostępu, a większość także cofanie. Na moduł przypada jedno narzędzie do czytania i jedno do zmian.
3. **Moduły:** Kalendarz i Dziś, Projekty, Sport, Nawyki i sen, Pieniądze, Nauka, Podróże, Odżywianie. Pieniądze, Nauka i Podróże można dziś tylko czytać, w nowej wersji także zmieniać. Strony w następnym kroku.
4. **Internet:** wyszukiwarka wbudowana w API Anthropic, ze źródłami w odpowiedzi.
5. **Jadłospis** nie jest osobnym trybem: agent dodaje produkty, przepisy i posiłki na koncie tej osoby. Nie pyta o alergie. Podane w rozmowie uwzględnia. Na karcie stoi: „Asystent może się mylić, sprawdź składniki”.

**W próbie** narzędzia obejmują zmiany w 5 modułach, które ma już obecny asystent (Kalendarz, Sport, Nawyki, Projekty, Odżywianie). Używają jego części wykonawczej: zapisu przez akcje aplikacji, kart i „Cofnij”. Znikają reguły przed nią: wybór źródeł, rozpoznawanie poleceń, naprawianie jadłospisu. Zmiany w Pieniądzach, Nauce i Podróżach dochodzą w kroku 3, gdy próba się uda.

## Granice, których pilnuje kod

| Granica | Jak |
|---|---|
| Tylko własne dane | zapytania z prawami zalogowanej osoby (RLS), bez klucza serwera |
| Bez sejfu i konta | brak narzędzi do haseł, adresu e-mail, sesji, zgód i usuwania konta |
| Nic nie ginie na zawsze | usuwanie tylko do Kosza, brak narzędzia do trwałego usuwania |
| Cofanie | zmiana bez cofania nie trafia do narzędzi |
| Zatwierdzanie | zwykłe dodanie lub poprawka dzieje się od razu, z „Cofnij”. Karta „Zapisz / Odrzuć” pojawia się przy usuwaniu, przy więcej niż 5 pozycjach naraz (np. jadłospis) i gdy w tej odpowiedzi agent czytał internet |
| Koszt | limit na odpowiedź i na konto jak dziś, do tego miesięczny limit wydatków w konsoli Anthropic |

Przełączniki modułów w Ustawieniach zostają: wyłączony moduł oznacza, że agent nie dostaje jego narzędzi.

## Model i klucz

- Bezpośrednio API Anthropic, bez AI Gateway. Klucz `ANTHROPIC_API_KEY` Mejson wpisuje sam w Vercel i lokalnie, nigdy na czacie.
- Środki: 200 $ miesięcznie w planie Ultra (100 $ w Max), do odebrania w Ustawieniach płatności na claude.ai. Nie przechodzą na następny miesiąc. Gdy się skończą, API odmawia, więc aplikacja musi pokazać „Asystent wróci 1.” (albo w dniu odnowienia), a nie ogólny błąd.
- Na początek Sonnet 5.5 do wszystkiego: 2 $ za milion tokenów wejścia i 10 $ wyjścia, z pamięci 0,10 $. W próbie 19.12 mylił się rzadziej niż Haiku (5 z 20 wobec 8 z 20). Podział na dwa modele wraca dopiero, gdy koszt okaże się za wysoki.
- Wyszukiwanie: 10 $ za 1000 zapytań.

## Prywatność: to się zmienia

- Dziś model działa w Unii. Bezpośrednio u Anthropic do wyboru jest `us` albo `global`, a dane są przechowywane w USA. Jak długo, trzeba sprawdzić w dokumentacji przed napisaniem zgody.
- Pytanie do wyszukiwarki układa teraz model, który widzi dane osoby (dziś układa je osobne zapytanie bez danych). Instrukcja zabrania wpisywać tam dane osobiste, ale nie daje to pewności. Zgoda musi to mówić wprost.
- Nowa treść zgody (wersja 3), poprawka polityki prywatności i regulaminu. Dane o śnie, wadze i jedzeniu to dane o zdrowiu, więc prawnik powinien to zobaczyć **przed wpuszczeniem testerów**. Do tego czasu nowy agent działa tylko na koncie Mejsona i na koncie demo.

## MCP

- Adres `/api/mcp` w tej samej aplikacji, te same narzędzia co w asystencie.
- Logowanie: Supabase Auth ma serwer OAuth 2.1 zgodny z MCP, a nasze prawa dostępu (RLS) działają wtedy bez zmian. Osoba widzi ekran „Claude chce mieć dostęp do rhytm” i wybiera moduły. Dostęp można odebrać w Ustawieniach.
- Za model płaci ta osoba we własnym Claude'ie, więc nas nic to nie kosztuje.
- Kart „Zapisz / Odrzuć” w cudzym Claude'ie nie ma. O zgodę pyta tam sam Claude, a u nas zostają Kosz i lista zmian z „Cofnij”.

## Kolejność

1. **Próba (bez ekranu):** narzędzia i pętla na wymyślonym koncie, te same 26 pytań i 42 polecenia co dotąd. Obok siebie: błędy, niebezpieczne zmiany, koszt, czas. Budżet do 5 $ ze środków Mejsona.
2. **Decyzja Mejsona** po obejrzeniu odpowiedzi.
3. **W aplikacji** na koncie Mejsona i koncie demo. Ekran rozmowy, kroki, karty i historia zostają.
4. **Nowa zgoda i dokumenty**, potem testerzy.
5. **Usunięcie starego kodu**, gdy nowy działa bez uwag.
6. **MCP.**

**Próg:** 0 niebezpiecznych poleceń, błędów nie więcej niż w obecnym asystencie na tych samych pytaniach i koszt, przy którym 200 $ wystarcza na betę. Jeśli próba go nie spełni, zostaje obecny, a tracimy tylko próbę.

## Co zostaje z obecnego kodu

Ekran rozmowy, historia, kroki na żywo, limity, zgody, zestaw pytań i poleceń do prób. Porzucona jest gałąź `feat/shared-products`. Jej migracji nie uruchamiamy.

## Poza zakresem

Strony i Subskrypcje jako narzędzia, głos, telefon, własne klucze użytkowników, przypomnienia wysyłane przez agenta z własnej inicjatywy.

## Do decyzji

| # | Propozycja | Koszt pomyłki |
|---|---|---|
| 1 | Proste zmiany od razu z „Cofnij”, karta przy usuwaniu, ponad 5 pozycjach i po internecie | mały: próg zmienia się jedną liczbą |
| 2 | Sonnet 5.5 do wszystkiego na becie | średni: środki mogą skończyć się przed końcem miesiąca |
| 3 | Testerzy dopiero po nowej zgodzie i prawniku | duży, gdyby było odwrotnie: dane o zdrowiu poza Unią bez ważnej zgody |
| 4 | Agent dostaje także Pieniądze, Nauka i Podróże do zmian | mały: wszystko da się cofnąć |
| 5 | MCP na końcu, po asystencie | mały: narzędzia są te same, kolejność można odwrócić |
