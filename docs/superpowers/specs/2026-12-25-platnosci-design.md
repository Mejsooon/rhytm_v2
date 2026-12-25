# Płatności za Pro i Ultra (Stripe)

**Stan:** zatwierdzony przez Mejsona 25.12.2026, razem z propozycjami z „Do decyzji”. Kodu jeszcze nie ma.

## Po co

Dziś plan nadaje się ręcznie, a okno zakupu mówi „Płatności będą dostępne wkrótce”. Po tej pracy każdy kupi Pro albo Ultra na stronie, zmieni plan, zrezygnuje i odstąpi od umowy bez pisania do nas. Plan jest przypisany do konta, więc działa też w aplikacji na komputer i na telefon.

**Ten projekt nie obejmuje:** zakupu w App Store i Google Play (pakiet 32 telefonu), kodów rabatowych, okresu próbnego, planów dla firm, cen w innych walutach i MCP.

## Decyzje Mejsona

| Sprawa | Decyzja |
|---|---|
| Operator | Stripe (25.12) |
| Ceny | Pro 29 zł / mies. albo 290 zł / rok, Ultra 59 zł / mies. albo 590 zł / rok (25.12) |
| Odstąpienie w 14 dni | zwrot całej kwoty (18.12) |

## Rozważone podejścia

1. **Stripe, strona płatności i panel klienta po ich stronie (wybrane).** Odnowienia, dopłaty, zmiana karty i ponawianie nieudanych płatności są gotowe, a dane karty nigdy nie przechodzą przez rhytm. Kosztuje około 1,65 zł z 29 zł.
2. **Stripe jako sprzedawca (Managed Payments).** Dodatkowe 3,5% za rozliczanie podatków w wielu krajach. Przy klientach z Polski mało daje.
3. **Polski operator (Tpay, Autopay).** Niższa prowizja, ale odnowienia i dopłaty w dużej części piszemy sami. To plan zapasowy, gdy Stripe odmówi.

Osobno: formularz karty wbudowany w nasze okno odpada. Wyglądałby bliżej makiety, ale wymaga skryptów Stripe na stronie, luźniejszych zabezpieczeń CSP i własnej obsługi BLIK-a.

## Co widzi użytkownik

| Sytuacja | Co się dzieje |
|---|---|
| **Zakup** | okno z makiety: plan, okres, kwota, przycisk „Przejdź do płatności”. Potem polska strona Stripe: karta albo BLIK, zgoda na regulamin, „Zapłać”. Powrót na `/ustawienia/plan` z zieloną kartą „Płatność przyjęta” |
| **Płatność jeszcze trwa** | po powrocie „Czekamy na potwierdzenie płatności”, ekran sam się odświeża. Plan włącza dopiero potwierdzenie od Stripe, nigdy sam powrót na stronę |
| **Pro → Ultra, miesiąc → rok** | od razu, z dopłatą różnicy za resztę okresu. Kwotę pokazuje i pobiera Stripe |
| **Ultra → Pro, rok → miesiąc** | od następnego odnowienia, do tego czasu zostaje obecny plan |
| **Rezygnacja** | okno z makiety. Plan działa do końca opłaconego okresu, do tego dnia można się rozmyślić |
| **Odstąpienie** | przez 14 dni od zakupu przycisk „Odstąp od umowy”. Osobne potwierdzenie, potem od razu Free, zwrot całej kwoty i e-mail z datą i godziną |
| **Nieudane odnowienie** | plan działa jeszcze 7 dni, Stripe ponawia płatność. Na ekranie planu pasek „Nie udało się pobrać płatności” z przyciskiem „Zmień metodę”. Po 7 dniach Free, dane zostają |
| **Zmiana karty** | przycisk otwiera panel Stripe |
| **Potwierdzenia** | lista płatności z PDF od Stripe. Rachunek na życzenie, e-mailem |
| **Usunięcie konta** | odnawianie wyłącza się od razu. Jeśli to się nie uda, konto nie zostaje usunięte, żeby nikt nie płacił za skasowane konto. Przywrócenie konta nie włącza odnawiania z powrotem |

W aplikacji na komputer płatność otwiera się w przeglądarce. Po powrocie do okna plan odświeża się sam.

## Jak to działa

**Jedno źródło prawdy: Stripe.** rhytm trzyma tylko kopię stanu abonamentu i z niej wylicza plan.

- **Tabela `billing_subscriptions`**, jeden wiersz na konto: identyfikatory klienta i abonamentu, plan, okres, stan, koniec okresu, kiedy wygasa i data zakupu. Zaplanowana zmiana i data ostatniej dopłaty dochodzą w pakiecie 3. Użytkownik czyta tylko swój wiersz, zapisuje wyłącznie serwer.
- **Funkcja w bazie `apply_subscription`** w jednej transakcji zapisuje wiersz i ustawia `profiles.plan`. Stany `active` i `past_due` dają plan, każdy inny daje Free. Tylko klucz serwera może ją wywołać.
- **Konta z planem nadanym ręcznie** nie mają wiersza, więc nic im nie zmienia planu.
- **`/api/stripe/webhook`** sprawdza podpis, a potem pobiera aktualny abonament ze Stripe, zamiast ufać treści zdarzenia. Dzięki temu powtórzone albo spóźnione zdarzenie niczego nie psuje. Błąd zapisu zwraca 500 i Stripe próbuje ponownie. Obsługuje powstanie, zmianę i koniec abonamentu; odnowienie i nieudana płatność też są jego zmianą. Spory i zwroty zrobione ręcznie Mejson prowadzi w panelu Stripe, a anulowany tam abonament wyłącza plan tą samą drogą.
- **Akcje serwera** w `src/features/billing/`: rozpoczęcie zakupu, zmiana planu, rezygnacja i jej cofnięcie, zmiana karty, odstąpienie. Serwer sam bierze konto z sesji i cenę z listy, przeglądarka podaje tylko plan i okres. Zakup jest zablokowany, gdy abonament już trwa.
- **Ceny** mają w Stripe stałe nazwy (`pro_month`, `pro_year`, `ultra_month`, `ultra_year`). Zakłada je skrypt, a test pilnuje zgodności z `src/features/plan/limits.ts`.
- **E-mail o odstąpieniu** idzie przez Resend, z którego korzystają już wiadomości konta. Potwierdzenia płatności i przypomnienie 7 dni przed odnowieniem wysyła Stripe.
- **Wyłącznik `BILLING_ENABLED`.** Bez niego zostaje dzisiejsze „wkrótce”, więc kod może trafić do `main` przed startem sprzedaży.

**Sekrety** (dodaje je Mejson w Vercelu, nie w czacie): klucz Stripe z ograniczonymi uprawnieniami, sekret webhooka, klucz Resend. Nic z tego nie trafia do przeglądarki. Do budowy wystarczy osobne środowisko testowe Stripe.

## Makiety

Kanwa i jej kopia zmieniają się w pakietach 2 i 3, razem z ekranami:
- **zmiana:** z okna zakupu znika wybór metody i pole na kod BLIK, bo są na stronie Stripe. „Faktury” to teraz „Potwierdzenia płatności”;
- **nowe:** oczekiwanie na potwierdzenie, nieudane odnowienie, odstąpienie od umowy, usuwanie konta z trwającym planem.

## Pakiety

| Nr | Co | Migracja |
|---|---|---|
| 1 | tabela, `apply_subscription`, webhook, skrypt z cenami | tak, przed wdrożeniem kodu |
| 2 | zakup, ekran planu Pro i Ultra, potwierdzenia, makiety | nie |
| 3 | zmiana planu, rezygnacja, odstąpienie z e-mailem, nieudana płatność, usuwanie konta, makiety | tak, przed wdrożeniem kodu |
| 4 | start: prawdziwe klucze, regulamin i polityka, strona, próbny zakup i zwrot | nie |

Pakiety 1–3 powstają w środowisku testowym. Pakiet 4 czeka na konto Stripe, prawnika i doradcę podatkowego.

## Testy

- **Logika:** podpis webhooka, powtórzone i spóźnione zdarzenie, każdy stan abonamentu, granica 14 dni i 7 dni, zakup przy trwającym planie.
- **pgTAP:** użytkownik nie zmieni planu ani wiersza abonamentu, nie zobaczy cudzego, zamknięte konto dostaje zmianę planu od serwera, ręcznie nadany plan zostaje.
- **e2e:** ekran w każdym stanie, bez łączenia się ze Stripe.
- **Ręcznie w środowisku testowym:** karta, BLIK, odrzucona karta, dopłata, obniżenie, odnowienie, zwrot.

## Czego nie wiemy

| Pytanie | Kto odpowie | Co blokuje |
|---|---|---|
| Czy Stripe przyjmie działalność nierejestrowaną? | wsparcie Stripe | pakiet 1 |
| Czy „Zapłać” na stronie Stripe wystarczy jako przycisk zamówienia z obowiązkiem zapłaty? | prawnik | pakiet 4 |
| Czy odstąpienie obejmuje samą dopłatę do Ultra i odnowienie roczne? | prawnik | pakiet 4 |
| Kasa fiskalna, VAT, sprzedaż osobom spoza Polski, czy PDF ze Stripe wystarczy zamiast rachunku | doradca podatkowy | pakiet 4 |

Stripe ma dodatek do naliczania podatków (Stripe Tax). Na start go nie włączamy, chyba że doradca powie inaczej.

## Zatwierdzone propozycje

| Propozycja | Koszt pomyłki |
|---|---|
| 1. Metodę płatności wybiera się na stronie Stripe, nie w naszym oknie | średni: powrót do makiety to własny formularz i jego utrzymanie |
| 2. Po nieudanym odnowieniu plan działa jeszcze 7 dni | mały: zmiana ustawienia i tekstu |
| 3. Odstąpienie liczy się od zakupu. W 14 dni od dopłaty do Ultra oddajemy samą dopłatę i wraca Pro. Odnowienia nie otwierają nowych 14 dni | średni: zależy od prawnika |
| 4. „Faktury” zmieniają się w „Potwierdzenia płatności”, rachunek na życzenie | mały: teksty |
| 5. Usunięcie konta wyłącza odnawianie, bez zwrotu za resztę okresu (poza 14 dniami) | mały: tekst i jedna zasada |

## Źródła (sprawdzone 25.12.2026)

[Cennik Stripe w Polsce](https://stripe.com/en-pl/pricing), [BLIK i inne metody](https://stripe.com/en-pl/pricing/local-payment-methods), [odnawialny BLIK i lista banków](https://docs.stripe.com/payments/blik/recurring-payments), [panel klienta](https://docs.stripe.com/customer-management), [zmiana planu w panelu](https://docs.stripe.com/customer-management/portal-deep-links), [nieudane płatności](https://docs.stripe.com/billing/revenue-recovery/smart-retries), [zasady Apple 3.1.3(b)](https://developer.apple.com/app-store/review/guidelines/).
