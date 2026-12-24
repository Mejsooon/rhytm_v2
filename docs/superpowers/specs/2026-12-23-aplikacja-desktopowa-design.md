# Aplikacja na Windows i macOS (Electron)

**Stan:** zatwierdzony przez Mejsona 23.12.2026, razem z propozycjami z „Do decyzji”.

## Po co

rhytm ma być na komputerze zwykłym programem: ma ikonę, sam przypomina o blokach i jest pod ręką bez szukania karty w przeglądarce. Ekrany są te same co w webie.

**Pierwsza wersja nie obejmuje:** pracy bez internetu, własnego paska tytułu, skrótów działających w innych programach, Linuksa i telefonu.

## Decyzje Mejsona (23.12.2026)

| Sprawa | Decyzja |
|---|---|
| Ekrany | z internetu, z produkcyjnego adresu |
| Zakres | powiadomienia systemowe, Ctrl ⇧ B i Ctrl ⇧ R, ikona przy zegarze, start z systemem |
| Pasek tytułu | systemowy |
| Windows | zwykły instalator, na razie bez certyfikatu |
| macOS | Mejson nie ma Maca; konto Apple Developer opłacone przed betą |
| Nowe wersje | GitHub Releases |

O certyfikacie Mejson zdecydował po uwadze o ostrzeżeniach, na przykładzie [LearnHarness](https://github.com/amosblomqvist/learnharness): ten program ma niepodpisany instalator Windows i u Mejsona zainstalował się bez problemu. Jego wersja na Maca jest podpisana.

## Rozważone podejścia

1. **Okno Electrona z webem z internetu (wybrane).** Jeden kod i poprawki od razu. Wymaga internetu.
2. **Ekrany w instalatorze.** Strony rhytm liczy serwer (Server Components, Server Actions), więc trzeba by przebudować dużą część webu, a dane i tak są w sieci.
3. **Microsoft Store.** Podpis i aktualizacje za darmo, ale Mejson woli instalator. Można dołożyć później.

## Co web zakłada o przeglądarce

| Obszar | Jak jest w webie | W aplikacji |
|---|---|---|
| Logowanie hasłem | ciasteczka Supabase, `src/lib/supabase/*` | działa w trwałym profilu okna |
| „Nie wylogowuj mnie” odznaczone | sesja znika z zamknięciem przeglądarki | znika dopiero po „Zakończ”, nie po schowaniu okna |
| Google | przekierowanie w tym samym oknie | [Google zabrania](https://developers.google.com/identity/protocols/oauth2/policies) okien aplikacji, więc przez przeglądarkę (niżej) |
| Linki z e-maili | `/auth/confirm` → `/potwierdz` | otwierają się w przeglądarce. Rejestrację można dokończyć kodem w aplikacji, a po resecie hasła trzeba się w niej zalogować |
| Turnstile | skrypt i ramka Cloudflare | działa: token wydany w oknie Electrona 23.12 na produkcyjnym logowaniu |
| CSP | nagłówki w `next.config.ts` | bez zmian, bo strona przychodzi z tego samego adresu |
| Push | service worker i `PushManager` | [nie działa w Electronie](https://github.com/electron/electron/issues/3095), powiadomienia idą inną drogą (niżej) |
| Sejf | klucz tylko w pamięci strony, blokada po bezczynności, schowek czyszczony przy aktywnym oknie | dodatkowe blokady i czyszczenie w tle (niżej) |
| Głosówki | `getUserMedia({ audio: true })` | zgoda tylko na mikrofon; na macOS opis w `Info.plist` i uprawnienie w podpisie |
| Pobieranie, eksport, CSV | `<a download>` z adresem `blob:` | systemowe okno „Zapisz jako” |
| Linki zewnętrzne | `target="_blank"`, `window.open` | zawsze w domyślnej przeglądarce |
| Niezapisane zmiany | `beforeunload` w `autosave.tsx` i `page-context.tsx` | Electron nie pokazuje pytania sam i okno po prostu się nie zamyka; potrzebna obsługa `will-prevent-unload` |
| Offline | `OfflineBar` | pasek działa dalej; start bez sieci pokazuje własny ekran z „Spróbuj ponownie” |

## Jak to działa

**Miejsce w repo:** folder `desktop/` z własnym `package.json` i plikiem blokady, poza instalacją webu, żeby Vercel nie pobierał Electrona. TypeScript, `electron-builder` i `electron-updater`. Wersja Electrona: najnowsza stabilna w dniu startu (dziś 45.8.2).

**Okno:** produkcyjny adres jest wpisany na stałe przy budowaniu. Adres lokalny działa tylko w wersji deweloperskiej. Najmniejszy rozmiar to 1024 × 700, bo web nie ma widoków telefonu. Aplikacja pamięta rozmiar i położenie. Drugie uruchomienie pokazuje istniejące okno.

**Mostek:** web dostaje mały obiekt `window.rhytmDesktop`. Może przez niego tylko:
- odczytać system i wersję aplikacji;
- odczytać i zmienić ustawienia „Powiadomienia” i „Start z systemem”;
- pokazać powiadomienie;
- wyczyścić schowek po sekrecie;
- odebrać polecenia „dodaj blok”, „zapisz bieg”, „sprawdź powiadomienia” i „zablokuj sejf”.

Web rozpoznaje aplikację po tym obiekcie, a serwer po dopisku `RhytmDesktop/<wersja>` w `User-Agent`. Dzięki temu lista sesji w Ustawieniach pokaże „rhytm · Windows”.

**Google:**
1. Web w aplikacji prosi Supabase o powrót na nową stronę `/auth/desktop`.
2. Aplikacja zatrzymuje przejście do `<projekt>.supabase.co/auth/v1/authorize` i otwiera je w przeglądarce.
3. Po zalogowaniu `/auth/desktop` pokazuje „Otwórz rhytm” i wywołuje `rhytm://auth/callback?code=…`.
4. Aplikacja sprawdza kształt kodu i to, czy sama zaczęła logowanie w ostatnich 10 minutach. Potem otwiera u siebie istniejące `/auth/callback`.

Kod przechwycony po drodze jest bezużyteczny, bo drugi składnik (PKCE) leży w ciasteczku okna aplikacji. Mejson dopisuje `/auth/desktop` do Redirect URLs w Supabase.

**Powiadomienia:** wpisy do dzwonka robi już co minutę baza.
- Aplikacja co 60 s daje oknu sygnał, a okno pyta Supabase o nowe wpisy (tabela `notifications`, istniejące RLS). Zapytanie omija Vercel, bo co minutę dla każdej osoby byłoby to około 43 tys. wywołań miesięcznie. Nowa migracja nie jest potrzebna.
- Do dzwonka trafia wszystko, także w cichą noc. Aplikacja sama ją więc stosuje, z tymi samymi wyjątkami co push: wylot i pora snu.
- Pierwsze uruchomienie nie pokazuje starych wpisów. Po uśpieniu komputera pomijane są starsze niż godzina, tak jak w pushu (`TTL: 3600`).
- Kliknięcie otwiera okno na adresie z wpisu, tylko w obrębie rhytm.
- Gdy ktoś ma też push w Chrome na tym komputerze, dostanie powiadomienie dwa razy. Mówi o tym opis w Ustawieniach.

**Ikona przy zegarze:** „Otwórz rhytm”, „Dodaj blok”, „Zapisz bieg”, „Zakończ”. Zamknięcie okna je chowa, a za pierwszym razem powiadomienie mówi, gdzie jest rhytm. Na macOS to samo jest w pasku menu.

**Skróty:** działają przy aktywnym oknie i robią to samo, co pozycje w Ctrl K. Na macOS zamiast Ctrl jest ⌘. Wpis w „Skróty klawiszowe” widać tylko w aplikacji.

**Start z systemem:** domyślnie wyłączony. Włączony uruchamia rhytm schowany przy zegarze.

**Sejf:** blokuje się też po schowaniu okna, zablokowaniu komputera i uśpieniu. Schowek czyści się po 30 s także wtedy, gdy aktywny jest inny program, ale tylko jeśli nadal jest w nim skopiowany sekret.

**Świeżość webu:** okno schowane całymi dniami trzyma starą wersję strony. Po powrocie z ukrycia dłuższego niż 12 godzin strona wczytuje się od nowa, chyba że ma niezapisane zmiany.

**Aktualizacje:** aplikacja sprawdza GitHub Releases przy starcie i co 6 godzin, pobiera w tle i instaluje przy „Zakończ”. W menu ikony pojawia się wtedy „Uruchom ponownie i zaktualizuj” i raz pokazuje się powiadomienie, bo kto tylko wyłącza komputer, nigdy nie wybiera „Zakończ”. Na macOS działa to [dopiero po podpisaniu](https://www.electron.build/docs/features/auto-update).

## Zasady bezpieczeństwa okna

Podstawa: [lista Electrona](https://www.electronjs.org/docs/latest/tutorial/security).

1. `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity` włączone, bez `<webview>`.
2. Okno przechodzi tylko pod adres rhytm, porównywany jako `origin`, nie początek tekstu. Dotyczy to także przekierowań. Jedyny wyjątek, logowanie Google, idzie do przeglądarki.
3. Nowe okna są zawsze blokowane. Do przeglądarki trafiają tylko adresy `https:`, `http:` i `mailto:`.
4. Uprawnienia: mikrofon i zapis do schowka, tylko dla rhytm. Reszta odmowa, także kamera, lokalizacja i urządzenia USB.
5. Mostek nie wystawia `ipcRenderer`. Każda wiadomość sprawdza, czy przyszła z głównej ramki rhytm, i waliduje dane. Ramka Turnstile nie ma do niego dostępu.
6. `rhytm://` przyjmuje jeden adres (`auth/callback`) i jeden parametr. Aplikacja sama składa z niego adres strony.
7. Ekran „Brak połączenia” jest z pliku aplikacji, bez mostka i bez skryptów.
8. Bezpieczniki Electrona: wyłączone `runAsNode`, `nodeOptions` i `nodeCliInspect`; włączone `onlyLoadAppFromAsar`, `embeddedAsarIntegrityValidation` i `cookieEncryption`.
9. W wydanej wersji narzędzia deweloperskie są wyłączone. Aplikacja nie zapisuje w logach adresów z parametrami, treści powiadomień ani ciasteczek.
10. Electron aktualizujemy co najmniej raz na 8 tygodni, a przy poważnej luce od razu. Wspierane są tylko trzy ostatnie główne wersje.
11. Certyfikaty i hasła do podpisu wpisuje Mejson w GitHub Secrets. Nie trafiają do czatu ani do repo. Wydanie uruchamia tylko tag, a job budujący ma najmniejsze potrzebne uprawnienia.

## Pakiety

Każdy pakiet to osobna gałąź i pull request. Zmiany widoczne na ekranie trafiają na kanwę w tym samym pakiecie.

1. **Działające okno na Windows.** `desktop/`, zasady bezpieczeństwa, nawigacja i linki, pobieranie, mikrofon, ekran bez sieci, pytanie o niezapisane zmiany, instalator z CI.
   - Najpierw próba Turnstile, logowania hasłem i głosówki. Jeśli Turnstile nie przejdzie, wracamy z tym do Mejsona przed dalszą pracą.
   - Kanwa: ekran „Brak połączenia”.
   - **Gotowe, gdy** Mejson instaluje plik, loguje się hasłem, nagrywa głosówkę, robi eksport i otwiera link zewnętrzny.
2. **Logowanie Google.** `/auth/desktop`, `rhytm://`, nazwa aplikacji na liście sesji.
   - Kanwa: strona „Otwórz rhytm”.
   - **Gotowe, gdy** logowanie działa przy zamkniętej i otwartej aplikacji, a obcy kod jest odrzucany.
3. **Przy zegarze.** Ikona, chowanie okna, start z systemem, skróty, blokady sejfu, schowek, odświeżanie po długim ukryciu.
   - Kanwa: karta „Aplikacja” w Ustawieniach, menu ikony, skróty w pomocy.
4. **Powiadomienia.** Sygnał co minutę, cicha noc, kliknięcie, przełącznik.
   - Kanwa: „Powiadomienia” w Ustawieniach w wersji dla aplikacji, bez „Push na tym urządzeniu”.
5. **Wydania i aktualizacje na Windows.** Wersja z tagu, GitHub Releases, aktualizacja w tle.
   - **Gotowe, gdy** wersja 0.1.0 sama przechodzi na 0.1.1.
6. **macOS.** Budowanie i testy na Macu w GitHub Actions, menu i ⌘, `dmg` i `zip` dla Apple Silicon i Intela. Potem podpis, notaryzacja i aktualizacje.
   - Zrobione 24.12 bez konta Apple: program, menu, `dmg` i testy w CI, podpis tymczasowy, bez publicznego wydania.
   - Po założeniu konta Apple: certyfikat w miejsce `identity: "-"`, `hardenedRuntime` z uprawnieniem do mikrofonu (`com.apple.security.device.audio-input`), notaryzacja, `zip` i `latest-mac.yml` w wydaniu, włączenie aktualizacji w `updates.ts`.
   - Do podpisu potrzebne jest konto Apple. Przed betą ktoś z Makiem robi godzinny test według listy.

**Testy:** logika bez Electrona (dozwolone adresy, `rhytm://`, cicha noc, wybór nowych wpisów) w Vitest. W CI na Windows i macOS krótki test Playwrighta uruchamia zbudowaną aplikację na stronie testowej: otwiera się okno, obcy adres nie wchodzi, a mostek ma tylko dozwolone funkcje.

## Koszty

| Co | Ile | Kiedy |
|---|---|---|
| GitHub Releases i GitHub Actions | 0 zł, dopóki repo jest publiczne | od pakietu 1 |
| Apple Developer | [99 USD rocznie](https://developer.apple.com/programs/enroll/) | przed betą, pakiet 6 |
| Certyfikat Windows, opcjonalny | [Certum od 209 € rocznie](https://shop.certum.eu/standard-code-signing-in-the-cloud.html), także dla osoby prywatnej | tylko gdy ostrzeżenia przeszkadzają |

Azure Artifact Signing (ok. 10 USD miesięcznie) [nie przyjmuje osób prywatnych z Polski](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options). Ceny sprawdzone 23.12.2026.

## Ryzyka

| Ryzyko | Co robimy |
|---|---|
| Turnstile nie przepuści okna Electrona i nie da się zalogować | sprawdzone 23.12: Turnstile przechodzi; zostaje logowanie prawdziwym hasłem |
| Windows [ostrzega przed niepodpisanym plikiem](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation), a Smart App Control może go zablokować. Popularny program zbiera reputację szybciej niż nowy rhytm | przed betą instalacja na 2–3 obcych komputerach; jeśli przeszkadza, certyfikat bez zmiany instalatora |
| Bez certyfikatu Windows nie sprawdza, kto wydał aktualizację. Przejęte konto GitHub mogłoby rozesłać złośliwą wersję | 2FA na GitHubie, wydania tylko z CI, suma SHA-512. Podpisany opis aktualizacji ma `electron-builder` 27, dziś w wersji alfa: włączyć, gdy będzie stabilny |
| Luka XSS w webie dostaje dostęp do mostka | mostek nie czyta plików i niczego nie uruchamia; najgorszy skutek to fałszywe powiadomienie albo zmiana dwóch ustawień |
| Komputer wyłączony w kilka sekund po „Zakończ” przerywa instalację nowej wersji i programu może nie być. Tak działa każdy instalator z `electron-builder`; danych to nie dotyczy | instalator pobiera się jeszcze raz ze strony wydań; gdyby się zdarzało, instalować tylko po „Uruchom ponownie i zaktualizuj” |
| Zmiana webu psuje starszą aplikację | web sprawdza, czy dana funkcja mostka istnieje; funkcji mostka nie usuwamy |
| Zmiana domeny (dziś `vercel.app`) odcina zainstalowane aplikacje | najlepiej ustalić domenę przed betą; aplikacja musi dostać aktualizację z nowym adresem, zanim stary zacznie przekierowywać, bo okno blokuje przekierowania na obce adresy i zostałoby puste |
| Błędy tylko na macOS, bo Mejson nie ma Maca | testy w CI i test z osobą z Makiem przed betą |
| Repo stanie się prywatne i aktualizacje przestaną działać | najpierw przenieść pliki i wydać wersję z nowym adresem |
| Hasło zostaje w historii schowka Windows (Win + V) | to samo dzieje się w przeglądarce; poza zakresem |

## Do decyzji przy zatwierdzaniu

Decyzje Claude'a, przyjęte przez Mejsona 23.12:

1. **Zamknięcie okna chowa rhytm przy zegarze**, zamiast go kończyć. Koszt pomyłki: mały.
2. **Sejf blokuje się przy schowaniu okna.** Bezpieczniej, ale częściej wpisuje się hasło główne. Koszt: mały.
3. **Aktualizacja instaluje się sama przy „Zakończ”**, bez pytania. Koszt: mały.
4. **Odznaczone „Nie wylogowuj mnie” działa do „Zakończ”.** Kto chowa okno na wspólnym komputerze, zostaje zalogowany. Koszt: średni.
5. **Domena:** aplikacja startuje na obecnym adresie. Koszt: duży, jeśli domena zmieni się po becie, bo zainstalowane aplikacje znają stary adres.
