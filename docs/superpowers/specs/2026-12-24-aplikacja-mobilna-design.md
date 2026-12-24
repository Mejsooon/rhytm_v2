# Aplikacja na iOS i Androida (Expo)

**Stan:** projekt z 24.12.2026, czeka na zatwierdzenie przez Mejsona. Kod zaczyna się dopiero, gdy Mejson obejrzy makiety i napisze, że są gotowe.

## Po co

rhytm ma być pod ręką tam, gdzie dzieje się dzień: na siłowni, w drodze i wieczorem w łóżku. Telefon pyta „Jak poszło?”, zapisuje trening w trakcie i odhacza nawyki, a dane są te same co na komputerze.

**Dobrze zrobione oznacza:**
- każdy ekran zgadza się z makietą z artefaktu „Rhytm Mobile Design”;
- zmiana na telefonie jest widoczna na komputerze po odświeżeniu i odwrotnie;
- zasady (serie, limity, powtarzanie bloków) mają jedno źródło w kodzie;
- brak zasięgu nie kasuje treningu ani odhaczeń.

**Porażka to:** strona w ramce, zasady napisane drugi raz albo aplikacja, która przestaje działać po wdrożeniu webu.

**Nie wchodzi:** widok na tablety, ciemny motyw, widżety, zegarki, Garmin i Zdrowie Apple, podpowiadanie haseł w innych aplikacjach, wersja angielska.

## Decyzje Mejsona (24.12.2026)

| Sprawa | Decyzja |
|---|---|
| Telefony do testów | ma iPhone'a i Androida |
| Konto Apple Developer | za 2–3 tygodnie; do tego czasu na iPhonie podgląd w Expo Go |
| Systemy | oba z jednego kodu, od początku |
| Zakres pierwszej wersji | wszystkie ekrany z makiet |
| Start kodu | gdy Mejson jeszcze raz obejrzy makiety i napisze, że gotowe |
| Dane | przez serwer rhytm, tymi samymi funkcjami co web |
| Bez internetu | podgląd, trening oraz odhaczanie nawyków, zadań i bloków |
| Android | wygląda jak iPhone; systemowe są tylko przycisk wstecz, zgody, klawiatura, odcisk palca i Google Play |

Wcześniejsze: Expo (19.12), Face ID do sejfu i hasło główne co 14 dni (23.12), nawyk z własną godziną dzwoni także w cichą noc (23.12).

## Rozważone podejścia

1. **Nowe ekrany w Expo, dane przez serwer rhytm (wybrane).** 322 funkcje zapisu z webu działają dalej jako jedyne źródło zasad. Koszt: serwer musi rozumieć starsze wersje aplikacji.
2. **Nowe ekrany, dane prosto z Supabase.** Łatwiej bez internetu, ale walidację, limity i „Cofnij” trzeba utrzymywać dwa razy.
3. **Web w ramce.** Brak widoków telefonu w webie i zgodności z makietami. Apple wymaga więcej niż [przepakowanej strony](https://developer.apple.com/app-store/review/guidelines/) (punkt 4.2).

Osobne repo odpadło, bo wspólne pliki trzeba by kopiować. Przebudowa repo na wspólne paczki też: dotknęłaby całego webu, a telefon może czytać te same pliki tam, gdzie leżą.

## Stan makiet

Artefakt ma 17 stron i 370 plansz (bez 18 plansz ze źródłami komponentów). Wszystkie zaplanowane ekrany są narysowane, nie ma tam żadnych komentarzy. Potwierdzone przez Mejsona są tylko pojedyncze rzeczy, reszta czeka na jego ocenę.

### Czego brakuje

Te stany są potrzebne w aplikacji, a nie mają planszy. Najlepiej dorysować je, zanim Mejson napisze „gotowe”:

1. „Zanim zaczniesz”: wiek 16+ i zgoda na dane o zdrowiu (web ma to od 23.12) oraz ekrany Dziś, Sport, Nawyki, Odżywianie i Asystent bez tej zgody.
2. Brak sieci na zwykłym ekranie: znak, że dane są z telefonu, przyciski, które czekają na internet, i zmiana, której nie udało się wysłać.
3. „Zaktualizuj aplikację”, gdy wersja jest za stara.
4. Sprawdzenie, czy nie jesteś robotem (Turnstile), przy logowaniu, rejestracji i resecie hasła.
5. Odmowa mikrofonu przy głosówce.
6. Zakup w Google Play (jest tylko App Store) i odcisk palca zamiast Face ID.
7. Ładowanie i błąd odczytu zwykłego ekranu.

### Różnice względem działającego webu

| Makieta telefonu | Web dziś | Co robimy |
|---|---|---|
| Kontynuuj z Apple | tylko Google i e-mail | dochodzi logowanie Apple |
| Serie w trakcie treningu, przerwa, stoper, także bez sieci | każda seria od razu na serwer, bez sieci się nie zapisze | zapis w telefonie i nowa wysyłka całego treningu (niżej) |
| Nawyk dzwoni w cichą noc, rano jedno zbiorcze powiadomienie | w cichą noc wychodzą tylko loty i pora snu | migracja i zmiana opisu w Ustawieniach webu |
| Odpowiedź „Zrobiony” z ekranu blokady i z listy | lista tylko prowadzi do bloku | nowa wysyłka na telefon |
| Rekord na wioślarzu, cofnięcie dzisiejszego odhaczenia | nieco inne zasady | wspólna funkcja, web też się zmienia |
| Kamień ma tylko datę końca | web ma początek i koniec | telefon liczy początek z poprzedniego kamienia |
| Własna kolejność modułów | brak: baza przy każdym zapisie układa `profiles.modules` w stałej kolejności i zna tylko pięć modułów | nowe pole w bazie, migracja |
| „Połącz Kalendarz Google” | tylko w makietach, kodu nie ma | **do decyzji** (niżej) |
| Asystent przez własne konto ChatGPT albo Claude | „wkrótce” | na telefonie też „wkrótce” |
| Zakup planu | web nie ma płatności | osobny pakiet po projekcie płatności |
| Brak importu wyciągu z banku | web ma | zostaje tylko w webie |

## Jak to działa

### Miejsce i narzędzia

- Folder `mobile/` z własnym `package.json` i plikiem blokady, jak `desktop/`. Web go nie instaluje, a `tsconfig.json`, ESLint i Vitest webu go pomijają.
- Expo w najnowszej stabilnej wersji z dnia startu. Dziś to [SDK 58](https://expo.dev/changelog/sdk-58) z React 19.3; [SDK 59](https://expo.dev/changelog/sdk-59-beta) ma wyjść na początku stycznia. Expo Go na iPhonie obsługuje [tylko najnowszą wersję](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch.md), więc do czasu konta Apple trzeba nadążać za wydaniami.
- Expo Router do nawigacji, TypeScript, StyleSheet z jednym plikiem kolorów i odstępów z makiet. Czcionki Inter i Geist Mono, jak na planszach; ta sama na obu systemach.
- Identyfikator aplikacji `pl.rhytm.app` (program na komputer ma `pl.rhytm.desktop`). Po pierwszej publikacji nie da się go zmienić.
- Nazwy plików, funkcji i testów po angielsku. `scripts/english/english.test.mjs` obejmie też `mobile/`.

### Wspólny kod

Telefon importuje z `src/` tylko pliki bez Next.js, Reacta i przeglądarki. Jest ich około 240, m.in. schematy zod, powtarzanie bloków, serie nawyków, prognoza projektu, makro i rekordy. Metro czyta je przez [`watchFolders`](https://metrobundler.dev/docs/configuration/), a paczki takie jak `zod` bierze z `mobile/`.

- Test w `mobile/` pilnuje, że importowany plik nie ciągnie `next`, `react-dom`, `server-only` ani `node:`.
- Gdy plik miesza obliczenia z przeglądarką (np. `limits.ts` ma `window`), część wspólną wydzielamy w webie w tym pakiecie, który jej potrzebuje.
- Ekranów, kontrolek i stylów webu nie współdzielimy.

### Serwer

**Logowanie do serwera.** Telefon trzyma sesję Supabase i wysyła `Authorization: Bearer <token>`. Zmieniają się cztery miejsca:

1. `createClient()` w `src/lib/supabase/server.ts` rozpoznaje token i tworzy klienta w imieniu tej osoby, więc RLS działa jak dotąd. Przy tokenie ciasteczka są ignorowane.
2. `src/proxy.ts` dla żądań z tokenem sprawdza go w Supabase i stosuje te same bramki co web (wiek i zgoda, onboarding, konto do usunięcia). Zamiast przekierowania odpowiada JSON-em 401 albo 403 z powodem. Dziś bramka patrzy na adres strony, a tu wszystkie funkcje mają jeden adres. Dlatego bramkę dla `/api/telefon` sprawdza samo wejście, po nazwie funkcji: potwierdzenie wieku, kroki onboardingu, eksport i przywrócenie konta przechodzą wtedy, gdy reszta jest zablokowana.
3. Nowe wejście `POST /api/telefon` przyjmuje nazwę i argumenty, a uruchamia tylko funkcje z jawnej listy. Lista rośnie z każdym pakietem. Zwraca wynik funkcji bez zmian.
4. Osobne publiczne wejście `POST /api/telefon/konto` obsługuje logowanie, rejestrację, kod i reset hasła, bo wtedy nie ma jeszcze tokenu. Korzysta z zasad z `src/features/auth/actions.ts` (Turnstile, wyciek hasła, ta sama odpowiedź dla istniejącego konta) i oddaje sesję telefonowi.

Istniejące trasy asystenta, głosówek, sejfu, powiadomień i eksportu zaczynają działać z tokenem dzięki punktom 1 i 2.

**Zasady wejścia:**
- `/api/telefon` bez tokenu zawsze odpowiada 401, także z ważnym ciasteczkiem, żeby obca strona nie mogła nic wywołać;
- argumenty sprawdzają te same schematy co w webie; funkcja bez walidacji nie trafia na listę;
- funkcje webu kończą się czasem `redirect()`. Przekierowanie na `/logowanie` to 401, a każde inne to sukces z adresem, który telefon zamienia na ekran;
- odczyty idą przez istniejące `load-*.ts`, które przyjmują klienta Supabase jako argument. Trzy z nich (`load-page`, `load-pages`, `load-passwords`) tworzą go same i trzeba je do tego dostosować;
- zmiana e-maila i hasła oraz wylogowanie w Supabase wymagają pełnej sesji, a sam token nie wystarcza (`updateUser` i `signOut` w `account-actions.ts`). Te funkcje dostają w pakiecie `ustawienia` osobną drogę z tymi samymi sprawdzeniami;
- jeden ekran to jedno żądanie. Bez odpytywania w tle, bo Vercel liczy każde wywołanie.

**Stare wersje.** Aplikacji nie da się zaktualizować wszystkim naraz. Dlatego na liście wolno dodawać funkcje i pola nieobowiązkowe, a zmiana łamiąca dostaje nową nazwę. Telefon wysyła swoją wersję w nagłówku. Gdy jest starsza niż ustawione minimum, serwer odpowiada 426 i widać „Zaktualizuj aplikację”. Test zapisuje listę funkcji i kształt argumentów, żeby CI wykryło przypadkową zmianę.

### Logowanie

- **E-mail:** przez `/api/telefon/konto`, kod z 6 cyfr wysyłany po ostatniej cyfrze. Blokadę po 5 próbach web trzyma w ciasteczku, więc telefon liczy próby u siebie; właściwym zabezpieczeniem są Turnstile i limity Supabase. Bezpośrednio z Supabase telefon tylko odświeża sesję.
- **Turnstile** [nie działa natywnie](https://developers.cloudflare.com/turnstile/get-started/mobile-implementation/), a Supabase wymaga jego tokenu. Mała strona rhytm otwiera się w widoku sieciowym i oddaje token.
- **Google:** systemowe okno przeglądarki i PKCE, bez dodatkowej biblioteki. Do sprawdzenia dopiero w pełnej wersji próbnej, bo [Expo Go nie obsługuje własnego adresu powrotu](https://docs.expo.dev/guides/authentication.md).
- **Apple:** systemowy przycisk na iOS. Przy logowaniu Google Apple wymaga równorzędnej, prywatnej metody (punkt 4.8). Na Androidzie zostaje przycisk przez przeglądarkę, bo makieta go ma, a inaczej ktoś z kontem Apple nie wejdzie. Klucz tej drogi [trzeba odnawiać co pół roku](https://supabase.com/docs/guides/auth/social-login/auth-apple).
- **Sesja** leży zaszyfrowana w telefonie, a klucz w pęku kluczy (`expo-secure-store`). Lista sesji w Ustawieniach pokaże „rhytm · iPhone” albo „rhytm · Android”.

**Czy `rhytm://` nadaje się na telefon?** Technicznie tak, bo to inne urządzenie niż komputer. Telefon dostanie jednak własny adres `pl.rhytm.app://`: aplikacje z iPhone'a można uruchomić na Macu, gdzie `rhytm://` należy już do programu na komputer. Sam kod logowania jest bezużyteczny bez drugiej połowy (PKCE) z telefonu.

Linki z e-maili i powiadomień używają zwykłych adresów rhytm (Universal Links i App Links). Zadziałają, gdy będą konto Apple i stały podpis Androida. Wcześniej otwierają się w przeglądarce, a rejestrację kończy się kodem.

### Bez internetu

**Podgląd.** Ostatnio pobrane ekrany leżą w bazie SQLite w pamięci aplikacji. Sejfu w niej nie ma. Wylogowanie i zmiana konta ją czyszczą, a kopie zapasowe systemu ją pomijają.

**Kolejka.** Bez sieci działają tylko: odhaczenie nawyku i jego postęp, odhaczenie zadania, status bloku oraz trening. Pozostałe przyciski mówią, że potrzebują internetu.

- Każda pozycja zapisuje stan docelowy („zrobione”), nie „przełącz”, więc powtórne wysłanie nic nie psuje. Kilka zmian tej samej rzeczy skleja się w jedną.
- Pozycja pamięta stan, który widział użytkownik. Przed zapisem serwer porównuje go z obecnym:
  - bez zmian: zapisuje;
  - już taki jak docelowy: nic nie robi;
  - inny (np. na komputerze blok dostał „częściowo”): zostaje wersja z serwera, a telefon pokazuje obie i pozwala wybrać swoją.
- Liczy się chwila odhaczenia, nie wysłania. Telefon dołącza jej godzinę, a serwer przyjmuje ją tylko z przeszłości i najwyżej sprzed 7 dni. `toggleTask` i `setBlockStatus` dostają na to pole nieobowiązkowe, bo dziś wpisują czas serwera. Web działa bez zmian.
- Rzecz usunięta na komputerze wypada z kolejki z krótką informacją.
- „Cofnij” przed wysłaniem usuwa pozycję z kolejki.
- „Zakończ blok” z niezrobionymi zadaniami zapisuje bez sieci sam status. Przeniesienie zadań czeka na internet.
- Kolejka należy do konta. Wylogowanie z niewysłanymi zmianami najpierw o nich mówi.

**Trening** zapisuje się w telefonie po każdej serii i przeżywa zamknięcie aplikacji. Dotyczy to siłowni. Bieg i inne sporty wpisuje się po fakcie, z internetem.

- Bez sieci można zacząć zaplanowany trening, szablon albo pusty trening i dodać ćwiczenie z listy już pobranej do telefonu. Zmiana samego szablonu czeka na internet.
- Po „Zakończ” telefon wysyła cały trening naraz, z seriami. To nowa funkcja serwera, bo `saveGymLog` serii nie przyjmuje: czyta te, które web zapisał wcześniej pojedynczo. Obliczenia rekordów, kalorii i dnia planu zostają wspólne.
- Trening ma identyfikator nadany w telefonie, więc powtórzona wysyłka nie zrobi drugiego.
- Gdy ten sam trening z planu zapisano już na komputerze, nic nie ginie: oba zostają w historii, a drugi nie zajmuje dnia planu. Tak samo działa dziś web. Szkic bez wpisanych serii zostaje zastąpiony.

### Powiadomienia

- Baza dalej decyduje, co i kiedy wysłać. Telefony dostają osobną tabelę na adresy, bo `push_subscriptions` przyjmuje tylko adresy przeglądarek. Rodzaje i ustawienia są wspólne. Warunek „ma włączone urządzenie” w funkcji wysyłki musi objąć obie tabele, inaczej osoba z samym telefonem nic nie dostanie.
- Wysyła istniejąca trasa `/api/cron/powiadomienia` przez [bezpłatną usługę Expo](https://docs.expo.dev/push-notifications/faq.md). Treść przechodzi przez Expo oraz Apple albo Google, co trzeba dopisać do polityki prywatności. Na ekranie blokady nie ma kwot.
- „Zrobiony” i „Niezrobiony” działają bez otwierania aplikacji i trafiają do tej samej kolejki.
- Koniec przerwy między seriami to powiadomienie lokalne.
- Wylogowanie usuwa adres telefonu.
- Przed włączeniem: ta sama osoba dostaje powiadomienie na telefon, komputer i w przeglądarce. Każde urządzenie wyłącza się osobno, jak dziś.

### Sejf

- Ten sam algorytm co w webie: PBKDF2-SHA-256, 600 000 powtórzeń, AES-GCM-256. Kod webu używa WebCrypto, którego telefon nie ma, a `expo-crypto` nie opisuje PBKDF2. Potrzebna jest [`react-native-quick-crypto`](https://github.com/margelo/react-native-quick-crypto), więc Haseł nie da się sprawdzić w Expo Go.
- Pakiet zaczyna się od próby na danych testowych: sejf z webu otwiera się na telefonie i odwrotnie. Bez tego nie powstają ekrany.
- Hasło główne nie jest nigdzie zapisywane. Po jego wpisaniu klucz danych trafia do pęku kluczy, dostępny tylko po Face ID albo odcisku palca, najwyżej 14 dni. Znika po resecie sejfu, zmianie hasła głównego, wylogowaniu i zmianie odcisków lub twarzy w telefonie.
- Sejf blokuje się w tle, podgląd na liście aplikacji jest zasłonięty, a schowek czyści się jak w webie. Hasła nigdy nie trafiają do pamięci podręcznej, logów ani asystenta.
- Szyfrowanie spoza systemu oznacza [deklarację we Francji](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption), jeśli aplikacja będzie tam dostępna. Na start sklepy tylko w Polsce.

### Edytor Stron

Web używa BlockNote, który działa tylko w przeglądarce. To największa niewiadoma całej aplikacji. Pakiet zaczyna się od próby: BlockNote w widoku sieciowym z natywnym paskiem nad klawiaturą. Zapis musi zachować bloki, których telefon nie umie edytować. Gdy próba wypadnie słabo, Mejson wybiera między prostym edytorem natywnym a samym czytaniem stron na telefonie.

### Asystent

Rozmowy idą przez istniejące trasy, a odpowiedź pojawia się na bieżąco. Zgoda i wybór danych są takie jak w webie, co spełnia wymóg Apple o [zgodzie na wysłanie danych do zewnętrznego AI](https://developer.apple.com/app-store/review/guidelines/) (5.1.2). Google wymaga [zgłaszania złych odpowiedzi w aplikacji](https://support.google.com/googleplay/android-developer/answer/13985936); makieta ma już kciuk w dół, trzeba sprawdzić, czy to wystarczy.

### Budowanie i testy

| Etap | Android | iPhone |
|---|---|---|
| Do konta Apple | plik APK na telefonie Mejsona | Expo Go |
| Po założeniu konta | bez zmian | pełna wersja próbna z EAS Build |
| Beta | test zamknięty w Google Play | TestFlight |

- [Darmowy plan Expo](https://expo.dev/pricing) daje 15 budów na Androida i 15 na iOS oraz wysyłkę do sklepów. Strona nie mówi wprost, że to limit miesięczny. Większość zmian to sam kod JavaScript i nie wymaga nowej budowy. Płatny plan (od 19 USD miesięcznie) tylko, gdy zabraknie.
- EAS buduje iOS na swoich Macach, więc wystarczy Windows. Pakuje [całe repo](https://github.com/expo/fyi/blob/main/eas-build-archive.md), dlatego wspólne pliki z `src/` powinny się znaleźć; potwierdza to pierwszy pakiet.
- GitHub Actions: osobny plik `mobile.yml`, tylko przy zmianach w `mobile/` i wspólnych plikach. Typy, lint, testy i sprawdzenie, że oba systemy się pakują. Bez budowania na Macu i bez certyfikatów, bo repo jest publiczne.
- Testy: logika i zachowanie (kolejka, konflikty, sesja, sejf). Wygląd sprawdza zrzut z telefonu obok planszy. Nowe trasy serwera mają zwykłe testy webu, a migracje pgTAP.
- Aktualizacje bez sklepu (EAS Update) rozstrzygamy przed betą.

**Co działa w Expo Go na iPhonie:** ekrany, dane, logowanie e-mailem, podgląd i kolejka, nagrywanie. **Nie działa:** logowanie Google, Face ID, sejf, zakupy. Powiadomienia z serwera na iPhonie też czekają na konto Apple. Biblioteka spoza Expo Go nie może zatrzymać startu całej aplikacji: jej ekran pokazuje wtedy „Tylko w pełnej wersji”.

## Sklepy i pieniądze

| Sprawa | Zasada (sprawdzone 24.12.2026) |
|---|---|
| Konta | Apple 99 USD rocznie, Google Play [25 USD raz](https://support.google.com/googleplay/android-developer/answer/6112435) |
| Test w Google Play | nowe konto osobiste: [12 testerów przez 14 kolejnych dni](https://support.google.com/googleplay/android-developer/answer/14151465), zanim aplikacja może wyjść publicznie |
| Dane publiczne | przy sprzedaży Google pokazuje [pełny adres osoby](https://support.google.com/googleplay/android-developer/answer/13628312); Apple pokazuje sprzedawcom z UE [adres albo skrytkę, telefon i e-mail](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/) |
| Plan kupiony w webie | działa na iPhonie, ale ten sam plan musi być też do kupienia w aplikacji (3.1.3(b)) |
| Prowizja | około 15%: Apple [w programie dla małych firm](https://www.apple.com/newsroom/2026/08/apple-announces-changes-for-apps-in-the-european-union/), Google [10% i 5% za płatność](https://support.google.com/googleplay/android-developer/answer/16954621) |
| Usuwanie konta | w aplikacji (jest w makietach), a dla Google także [adres strony](https://support.google.com/googleplay/android-developer/answer/13327111) |
| Zdrowie | deklaracja w Google Play; danych o zdrowiu nie wolno używać do reklam |
| Wiek | rhytm jest od 16 lat, więc ocena w App Store musi być podniesiona do 16+ |

Nie potwierdziłem, co sklepy mówią o działalności nierejestrowanej, i to jest pytanie do doradcy. Prawne opisy w tabeli to streszczenia, przed wysłaniem aplikacji czytamy oryginały.

## Pakiety

Każdy ma własną gałąź `feat/mobile-…`, pull request i sprawdzenie na telefonie. Funkcje dopisuje do listy serwera ten pakiet, który ich potrzebuje. Plansze z arkuszy należą do pakietu swojego ekranu.

| Nr | Pakiet | Co powstaje | Wymaga |
|---|---|---|---|
| 1 | `szkielet` | folder, nawigacja, kolory, pasek na dole, wspólny kod, CI, APK i Expo Go | „gotowe” od Mejsona |
| 2 | `serwer` | token, bramki po nazwie funkcji, `/api/telefon`, wersje; bez zmian dla webu | 1 |
| 3 | `logowanie` | publiczne wejście, e-mail, kod, reset, Turnstile, wiek i zgoda, konto do usunięcia | 2; plansze 1 i 4 z listy braków |
| 4 | `dane` | pamięć ekranów, kolejka, konflikty, znak braku sieci | 3; plansza 2 i decyzja 4 |
| 5 | `dzis` | ekran Dziś i arkusze bloku | 4 |
| 6 | `dzis-dodawanie` | szybkie dodawanie, podsumowanie dnia | 5 |
| 7 | `kalendarz` | Dzień, 3 dni, Miesiąc, Lista, szczegóły | 4 |
| 8 | `kalendarz-zmiany` | formularz, powtarzanie, przeciąganie, warstwy | 7 |
| 9 | `nawyki` | lista, szczegóły, dodawanie, archiwum | 4 |
| 10 | `sen` | ekran snu i tarcza | 9 |
| 11 | `start` | onboarding: cele, plan dnia, nawyk | 8, 9 |
| 12 | `powiadomienia` | lista, wysyłka na telefon, odpowiedzi, cicha noc | 5; **migracja**; Firebase dla Androida, konto Apple dla iPhone'a |
| 13 | `moduly` | kafelki, kolejność, szukanie | 4; **migracja** |
| 14 | `ustawienia` | ustawienia, konto (osobna droga dla e-maila, hasła i wylogowania), eksport, usunięcie konta | 3 |
| 15 | `kosz-pomoc` | Kosz, Pomoc i opinie | 14 |
| 16 | `sport` | tydzień, historia, plan, bieg i inne sporty | 13 |
| 17 | `trening` | serie w trakcie, przerwa, stoper, bez sieci | 16; możliwa migracja |
| 18 | `sport-szablony` | szablony, ćwiczenia, statystyki | 16 |
| 19 | `pieniadze` | miesiąc, transakcje, budżety | 13 |
| 20 | `subskrypcje` | subskrypcje, konta, kategorie | 19 |
| 21 | `nauka` | kursy, książki, terminy | 13 |
| 22 | `projekty` | projekty, zadania, kamienie, oś czasu | 13 |
| 23 | `odzywianie` | dzień, plan, zakupy | 13 |
| 24 | `przepisy` | przepisy i produkty | 23 |
| 25 | `podroze` | wyjazdy, plan, rezerwacje, budżet, mapy | 13 |
| 26 | `strony` | lista stron, bazy i ich widoki, wiersze | 13 |
| 27 | `edytor` | próba BlockNote, potem edytor | 26 |
| 28 | `asystent` | rozmowy, odpowiedzi, zmiany z „Cofnij”, pytanie o blok | 5, 7 |
| 29 | `asystent-plany` | głosówki, ułożone plany, powroty | 28 |
| 30 | `google-apple` | logowanie Google i Apple, linki z e-maili | konto Apple |
| 31 | `hasla` | próba szyfrowania, sejf, Face ID, generator | pełna wersja na Androidzie; iPhone po koncie Apple |
| 32 | `plan` | zakup Pro i Ultra w sklepach | osobny projekt płatności |
| 33 | `sklepy` | ikony, opisy, prywatność, test zamknięty, TestFlight | wszystkie, a pakiet 32 zależnie od decyzji 9 |

Pakiety 30 i 31 można przesunąć wcześniej, gdy tylko będzie konto Apple. Ponieważ sejf i edytor mogą zmienić plan, ich **próby** (kilka godzin pracy bez ekranów) robimy zaraz po pakiecie 3.

Konto założone na telefonie przed pakietem 11 zobaczy informację, żeby dokończyć start w przeglądarce. Do tego czasu testujemy na kontach, które onboarding już przeszły.

Od pakietu 5 Mejson ma aplikację, której może używać codziennie, a po każdym następnym dochodzi kolejny kawałek.

## Pierwszy pakiet: `feat/mobile-szkielet`

**Wynik:** Mejson otwiera rhytm na obu telefonach i przechodzi między pięcioma pustymi miejscami z makiet. Bez logowania i bez jego danych.

1. **Projekt.** `mobile/` z Expo Router i TypeScriptem, własny plik blokady. Web, jego testy i Vercel działają bez zmian; sprawdza to CI i podgląd na Vercelu.
2. **Wygląd.** Kolory, odstępy, promienie, cienie i czcionki odczytane z `MToday`. Obsługa zmniejszonego ruchu i powiększonego tekstu.
3. **Nawigacja.** Dolny pasek z makiety: Dziś, Kalendarz, Nawyki, Moduły i osobno buźka asystenta. Pasek jest własny, nie systemowy, bo ma wyglądać tak samo na obu systemach. Każde miejsce ma tytuł i pusty ekran. Przycisk wstecz na Androidzie działa.
4. **Części wspólne.** Przycisk, karta, wiersz, arkusz i pasek „Cofnij”. Arkusz idzie za palcem i zamyka się przeciągnięciem, X albo dotknięciem tła, jak w skrypcie `MToday`. Podgląd na ekranie widocznym tylko w wersji deweloperskiej.
5. **Dowód wspólnego kodu.** Ekran deweloperski liczy powtarzające się bloki przez `expandOccurrences` z `src/features/calendar/occurrences.ts` na danych przykładowych. Test sprawdza ten sam wynik co w webie i pilnuje listy zakazanych importów.
6. **CI.** `mobile.yml`: typy, lint, testy i pakowanie na oba systemy. `english.test.mjs` obejmuje `mobile/`.
7. **Telefony.** APK z EAS Build na Androidzie, Expo Go na iPhonie. To zarazem próba, czy EAS widzi pliki z `src/`.

**Gdy coś nie zadziała:** jeśli Metro albo EAS nie poradzi sobie z plikami spoza `mobile/`, najpierw próbujemy pnpm workspace tylko dla `mobile` i `src`. Kopiowanie plików jest ostatecznością i wymaga zgody Mejsona.

**Gotowe, gdy:** CI jest zielone, web bez zmian, Mejson potwierdził oba telefony, a pasek i arkusz zgadzają się z planszami „Dziś, 16:20” i „Szczegóły bloku”.

**Na starcie:** skill `animate-expo` z `emilkowalski/skills` (nie `mobile-native`) i oficjalne [skille Expo](https://github.com/expo/skills), po przeczytaniu ich treści.

## Do decyzji

Pierwsza opcja to rekomendacja. Pakiet 1 wymaga tylko odpowiedzi 2. Pakiety 3 i 4 czekają na 1, a pakiet 4 także na 4.

| Pytanie | Rekomendacja | Koszt pomyłki |
|---|---|---|
| 1. Kto dorysuje siedem brakujących stanów? | rozmowa od makiet telefonu, zanim napiszesz „gotowe” | średni: ekran wejścia i brak sieci dotyczą całej aplikacji |
| 2. Identyfikator `pl.rhytm.app` | tak | duży po publikacji: zmiana to nowa aplikacja w sklepie |
| 3. „Połącz Kalendarz Google” | usunąć z makiet telefonu do czasu, aż powstanie w webie | mały: przycisk można przywrócić |
| 4. Konflikt po powrocie sieci | zostaje wersja z serwera, a telefon pyta | średni: inna zasada zmienia kolejkę |
| 5. Edytor Stron | najpierw próba BlockNote w widoku sieciowym | duży: edytor natywny to najdroższy ekran |
| 6. Sprzedaż planów na telefonie | zakup w sklepach obsługiwany przez RevenueCat ([darmowy do 2500 USD miesięcznie](https://www.revenuecat.com/pricing)), te same ceny co w webie | średni: około 15% z każdej sprzedaży |
| 7. Publiczny adres i telefon | przed sprzedażą ustalić z doradcą adres do korespondencji i osobny numer | duży: opublikowanych danych nie da się wycofać |
| 8. Kraje na start | tylko Polska | mały: kraje można dodać |
| 9. Czy aplikacja może wyjść do sklepów bez zakupu planu? | testy (TestFlight i test zamknięty) tak, wersja publiczna dopiero z zakupem | średni: czekanie na płatności może przesunąć premierę |

## Do zrobienia przez Mejsona

| Kiedy | Co | Koszt |
|---|---|---|
| Teraz | obejrzeć makiety i napisać, że gotowe; odpowiedzieć na „Do decyzji” | 0 |
| Przed pakietem 1 | konto na expo.dev z logowaniem dwuetapowym; Expo Go na iPhonie; zgoda na instalowanie plików na Androidzie | 0 |
| Za 2–3 tygodnie | konto Apple Developer, to samo dla programu na macOS | 99 USD rocznie |
| Pakiet 3 | dopisać adresy powrotu w Supabase, według instrukcji z pakietu | 0 |
| Pakiet 12 | projekt Firebase do powiadomień na Androidzie; migracja na produkcję | 0 |
| Pakiet 30 | logowanie Apple w Supabase | 0 |
| Najpóźniej miesiąc przed premierą | konto Google Play i 12 osób z Androidem na 14 dni | 25 USD |
| Przed sprzedażą | doradca: działalność nierejestrowana a sprzedaż w sklepach, publiczny adres; prawnik: polityka z Expo, Apple i Google | wycena |

Kluczy i certyfikatów nie wpisujemy w czacie ani do repo. Trafiają do Expo, Supabase i Vercela.

## Proponowana zmiana w `CLAUDE.md`

Dopiero po słowie „gotowe”. Punkt 3 „Kierunku” i akapit pod nim:

> 3. **Telefon w Expo (iOS i Android)**, od decyzji Mejsona z 24.12.2026: osobna aplikacja w `mobile/` według artefaktu „Rhytm Mobile Design”. Spec: `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`.
>
> Web zostaje tylko na laptopa: widoków poniżej 800 px, makiet telefonu w `docs/design/mockups` i przebiegu `mobile` w e2e nadal nie ma.

## Zostaje dla wykonawcy

Nazwy plików, biblioteki gestów i wykresów, dostawca map, kształt tabeli na adresy telefonów i kolejność prac w pakiecie. Mapy: sprawdzić najpierw to, co działa w Expo Go, i te same kafelki co w webie.
