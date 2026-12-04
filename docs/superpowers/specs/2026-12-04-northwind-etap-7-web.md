# Northwind, etap 7 „Konto i reszta” (web) — projekt

## Cel

Web (≥ 800 px) w obszarze konta i ekranów pomocniczych ma wyglądać i działać jak makiety `docs/design/mockups/NW*.dc.html`:
logowanie, rejestracja, reset hasła, konto do usunięcia, onboarding w 5 krokach, Ustawienia (wszystkie zakładki, plan),
centrum powiadomień z nowymi rodzajami, pomoc, ⌘K, 404/500, pasek offline. Makiety wygrywają z tym opisem; czytamy też
skrypty makiet (`<script type="text/x-dc">`), nie tylko znaczniki.

Etap 7 w tabeli `specs/2026-11-30-northwind-design.md`; zbiera rzeczy odłożone przez `specs/2026-12-04-redesign-webu.md`
(panel podglądu na logowaniu, onboarding w 5 krokach, nowy ⌘K z wierszem zakresu, karty modułów w onboardingu, widok Pro,
podpisy w Ustawieniach).

**Poza zakresem:** telefon (`max-[799px]:`, komponenty `m-*`, katalogi `mobile/`) — bez zmian, z jednym wyjątkiem:
wspólny model onboardingu (decyzja Mejsona 2) i ikony nowych rodzajów w centrum powiadomień (bez nich lista na telefonie
by się wysypała). Ciemny motyw i wybór języka: osobny projekt. Offline: tylko pasek, bez kolejki zmian. Płatności:
„wkrótce”. Klucz odzyskiwania i reset sejfu: osobny etap (decyzja Mejsona z 27.11). Licznik prób logowania: nie ma
(decyzja Mejsona z 27.11).

## Makiety: które pliki są aliasami

`NWLoginError` (`err="bad"`) i `NWLoginLocked` (`err="locked"`) → `NWLogin`; `NWNotificationsEmpty` → `NWNotifications`
(`none`); `NWOnboarding`, `NWOnboardingUse`, `NWOnboardingCalendar`, `NWOnboardingFirstDay`, `NWOnboardingNotify` →
`NWOnboardingFlow` (`step` 1–5). Pełne makiety: `NWLogin`, `NWRegister`, `NWForgot`, `NWEmailConfirmed`,
`NWAccountDeletion`, `NWOnboardingFlow`, `NWSettings*` (7), `NWNotifications`, `NWHelp`, `NWCommandK`, `NWFeedback`,
`NWNotFound`, `NWServerError`, `NWLimitDialog`.

## Stan kodu a makiety (luki)

| Obszar | Jest | Makieta | Luka |
|---|---|---|---|
| Ramka ekranów konta (`AuthShell`) | tło `panel`, karta na środku, logo i akcja w nagłówku | `NWLogin` `.lx`: dwie kolumny 1fr/1fr na białym; lewa: nagłówek `padding 20px 32px`, formularz bez ramki karty (`max-width 380px`); prawa `<aside class="lx-r">`: `margin 12px`, `rounded 20px`, tło `#f1f6f2`, kropki `radial-gradient(rgba(63,115,80,.18) 1px)` co 20 px wygaszane maską, `padding 48px 0 0 48px`; poniżej 1100 px panel znika | panel podglądu i układ dwóch kolumn |
| Logowanie | błąd tekstem nad przyciskiem; walidacja e-maila przeglądarki | błąd w czerwonej ramce `role="alert"` (`#fef2f2`), pole e-mail na czerwono; e-mail sprawdzany po „Zaloguj się”: pusty „Wpisz adres e-mail, na który założyłeś konto.”, zły „To nie wygląda na adres e-mail. Sprawdź, czy ma @ i domenę.”; panel: plakietka „Kalendarz bloków”, „Cały tydzień na jednym ekranie.”, „Bloki czasu, treningi, nawyki i sen razem w kalendarzu.”, okno tygodnia i dwa chipy („Bieg 10 km zakończony · 52:14 · tempo 5:13 /km”, „Woda 2 l · seria 12 dni”) | ramka błędu, komunikaty e-maila, panel |
| Rejestracja | jak makieta (siła hasła, reguły, „Sprawdź skrzynkę”) | panel: „Plan Free · bez karty”, „Zacznij od dobrego tygodnia.”, „Konfiguracja zajmuje 2 minuty. 5 stron i wszystkie moduły za darmo.”, to samo okno tygodnia | panel |
| Reset hasła (`ResetSteps`, `/nowe-haslo`) | 3 kroki, pasek postępu | panel zmienia się z krokiem: 1 „reset hasła / Zdarza się każdemu. / Wyślemy link na Twój e-mail. Działa godzinę i tylko raz.” + skrzynka odbiorcza; 2 „sprawdź skrzynkę / Mail już leci. / Kliknij przycisk w wiadomości. Nie widzisz jej? Zajrzyj do spamu albo do zakładki Oferty.” + podgląd maila; 3 „ostatni krok / Wybierz nowe hasło. / Po zmianie wylogujemy Cię z pozostałych urządzeń.” + lista urządzeń i notka „Sejf z hasłami bez zmian” | panel (statyczny, `aria-hidden` poza tekstem) |
| E-mail potwierdzony, Link wygasł | karta na środku | bez panelu, karta 400 px | bez zmian (nowa ramka bez panelu zostaje jak dziś) |
| Konto do usunięcia (`/konto-usuniete`) | karta „Konto czeka na usunięcie” | plakietka „Zaplanowane usunięcie”, tytuł „Konto zaplanowane do usunięcia”, lista „Strony, kalendarz, sport, nawyki · zachowane do DD.MM”, „Sejf z hasłami · zachowany do DD.MM”, „Przywróć konto”, „Eksport danych”, „Wyloguj się” w nagłówku; panel: „usunięcie na stałe / Masz 30 dni na zmianę decyzji. / Do DD.MM wszystko jest na miejscu. Potem danych nie da się odzyskać.” + oś: dziś „Zgłoszono usunięcie”, −7 dni „Przypomnienie na e-mail (7 dni przed)”, dzień usunięcia „Usunięcie na stałe: konto, strony, sejf” | nowy układ i panel; „Subskrypcja Pro anulowana” pomijamy (płatności brak); „Przypomnienie na e-mail” pomijamy (nie wysyłamy go) |
| Onboarding | 4 kroki: Profil, Do czego, Pierwszy dzień, Przypomnienia | 5 kroków: Profil, Moduły, Kalendarz, Pierwszy dzień, Przypomnienia; postęp „Krok N z 5 · Nazwa” | patrz „Onboarding” niżej |
| Ustawienia: układ | zakładki w kolumnie 180 px z grupami „Konto”/„Moduły”, karty jedna pod drugą | zakładki poziomo nad treścią (`.st-tabs`: odstęp 22 px, wysokość 40 px, 14/500 `#52525b`, aktywna `#18181b` z kreską 2 px `#18181b`, plakietka „Free”/„Pro” przy „Plan i płatności”), bez grup; nagłówek „Ustawienia” + opis zakładki + po prawej „Zmiany zapisują się automatycznie”; sekcje w dwóch kolumnach (260 px tytuł i opis, 40 px odstępu, treść w białej ramce `rounded 12px`), oddzielone kreską `rgba(0,0,0,.07)`, `padding 28px 0` | nowy układ (tylko web) |
| Ustawienia: opisy zakładek | „Profil i cele aplikacji.”, „Twój plan i wykorzystanie limitów.”, „Blokada i hasło główne modułu Hasła.” | „Profil, cele oraz wygląd i region aplikacji.”, Free „Twój plan, wykorzystanie limitów i faktury.” / Pro „Twój plan, metoda płatności i faktury.”, „Blokada, hasło główne i odzyskiwanie dostępu do modułu Hasła.” | teksty |
| Ustawienia → Ogólne | Profil, Cele, Twój sport, Kosz | + „Wygląd i region” (Motyw, Język, Format godziny, Format daty) przed Koszem; pod spodem link „E-mail, hasło, sesje i usunięcie konta są w Konto i bezpieczeństwo →” | karta „Wygląd i region” tylko z „Format godziny” (24 h / 12 h, podpis „np. 14:30 – 15:45” / „np. 2:30 PM – 3:45 PM”), link do Konta |
| Ustawienia → Konto | E-mail, Hasło, Sesje, Eksport, Usuń konto | „Usuń konto”: trzy etapy (Od razu · Konto wyłączone · Wylogujemy Cię wszędzie i usuniemy zdjęcie profilowe; Przez 30 dni · Możesz wrócić · Zaloguj się, a konto wróci z wszystkimi danymi; Po 30 dniach · Usunięcie na stałe · Strony, sejf i dane modułów znikną bez możliwości odzyskania) i „Eksport danych pobierzesz wyżej, w sekcji „Eksport danych”.” | oś trzech etapów |
| Ustawienia → Powiadomienia | 3 rodzaje (nawyki, start bloku, odnowienia) | 7 rodzajów: + „Trening w planie” (Rano o 8:00 w dniu zaplanowanego treningu), „Nowe rekordy” (Po zapisaniu treningu, w którym padł rekord), „Serie nawyków” (Przy 7, 10, 14, 21 i 30 dniach, potem co 30), „Odnowione subskrypcje” (W dniu odnowienia) | migracja i 4 przełączniki |
| Ustawienia → Kalendarz | Widok, Kategorie | „Godziny siatki”; kategorie z liczbą bloków („7 bloków · kolor bloku zależy od kategorii”), po usunięciu „Cofnij” | liczba bloków przy kategorii (odmiana blok/bloki/bloków); „Godziny siatki” nie wraca (decyzja z PR 35); „Cofnij” po usunięciu pomijamy (usuwanie zostaje z oknem) |
| Ustawienia → Sejf | stan, blokada, hasło główne | + klucz odzyskiwania, reset sejfu | bez zmian (osobny etap) |
| Plan i płatności (Free) | karta planu, porównanie, „9,99 zł / mies.” | przełącznik „Miesięcznie / Rocznie · 2 mies. gratis” (9,99 zł / mies. ↔ 99,99 zł / rok, przycisk „Przejdź na Pro” ↔ „Przejdź na Pro rocznie”), karty „Metoda płatności” („Karta albo BLIK, dodasz ją przy przejściu na Pro.”, „Brak zapisanej metody płatności.”) i „Faktury” („Do pobrania jako PDF. Dane do faktury podasz przy płatności.”, „Brak faktur · Pojawią się tu po pierwszej płatności.”) | przełącznik i dwie karty |
| Plan i płatności (Pro) | karta „Obecny plan: rhytm Pro”, wykorzystanie | + metoda płatności, faktury, „Anuluj subskrypcję” z oknem | karty i przycisk z oknem; potwierdzenie niczego nie anuluje (decyzja 3) |
| Centrum powiadomień | Dziś/Wcześniej, filtr, ikony 3 rodzajów | 5 typów ikon (rekord `#f0fdf4`/`#15803d`, odnowienie `#fff7ed`/`#c2410c`); pusty: „Tu zobaczysz przypomnienia o blokach, nawykach, odnowieniach subskrypcji i nowe rekordy.” | ikony nowych rodzajów, tekst pustego stanu |
| Pomoc | menu, skróty, co nowego, opinia | skróty z „Ctrl” i notką „Na macOS zamiast Ctrl użyj ⌘.” | teksty skrótów |
| ⌘K | pole, grupy, akcje, stopka | wiersz zakresu pod polem: „Wszystko”, „Strony”, „Sport”, „Nawyki”, „Akcje” z licznikami (`aria-pressed`); liczba pozycji przy nagłówku grupy; kolorowe ikony grup (bieg `#fef6e0`/`#92400e`, siłownia `#f4f4f5`/`#3f3f46`, nawyk `#f1f6f2`/`#2f5239`, moduł `#ecfdf3`/`#15803d`, strona i kalendarz `#eff6ff`/`#1d4ed8`, akcja `#e3ede5`/`#2f5239`); w stopce „hasła nie są przeszukiwane” | wiersz zakresu, liczniki, kolory ikon, tekst stopki |
| 404 | tekst na środku, „Wróć do Dziś”, „Szukaj” | `.er`: dwie kolumny (1,1fr / 1fr, odstęp 40 px, `padding 48px 56px`, do 1180 px); „404” 96 px z żółtym podkreśleniem `#fde68a`; „Wróć do Dziś”, „Otwórz kosz”; prawa karta „Czego szukasz?” (Ctrl K) z polem „Szukaj strony lub modułu” filtrującym listę ekranów | nowy układ i karta wyszukiwania |
| 500 | tekst na środku, kod, trzy przyciski | `.er`: kod w szarym polu z „Kopiuj”/„Skopiowano”, „Odśwież” → „Sprawdzam…”, komunikat `role="status"`; prawa karta „Status usług” | nowy układ, kopiowanie kodu; „Status usług” pomijamy (brak prawdziwych danych) |
| Okno limitu | zgodne | — | bez zmian |
| Toasty i błędy pól (`NWFeedback`) | sonner na dole, 4 s, „Cofnij”/„Ponów” w wielu miejscach | + pasek „Jesteś offline…” pod górnym paskiem | pasek offline (web) |

## Onboarding w 5 krokach

Kroki i adresy: `/onboarding/1` Profil, `/2` Moduły, `/3` Kalendarz, `/4` Pierwszy dzień, `/5` Przypomnienia.
`profiles.onboarding_step` ma już `check (between 1 and 7)`, więc bez migracji. Konto w połowie starego kreatora
(zapisany krok 3 lub 4) wznawia od tego numeru w nowym kreatorze; bloki i przypomnienia zapisują się dalej po treści
kroku, nie po numerze.

- **Krok 1 Profil:** bez zmian treści (imię, wykryte strefa/tydzień/zegar pod „Zmień”).
- **Krok 2 Moduły** (zastępuje „Do czego”): „Dodaj moduły” / „Podstawy są zawsze w aplikacji. Moduły dodasz albo
  schowasz w każdej chwili, przyciskiem „+” w pasku bocznym.”; „Zawsze w aplikacji”: Dziś, Kalendarz, Sport, Nawyki
  i sen, Subskrypcje; „Moduły do wyboru · wybrane N” (albo „żaden nie wybrany”): kafelki tylko istniejących modułów —
  Hasła, Książki, Projekty, Strony WWW (Filmy, Budżet, Przepisy, Podróże, Kursy dojdą w etapach 8–12); „Jakie sporty?”:
  Bieganie, Siłownia, Inne sporty (przy „Inne sporty” lista Pole dance, Tenis, Rower, Joga, Pływanie, Wspinaczka i pole
  „Dodaj”); cele tygodniowe: bieganie km / tydz., siłownia treningi, każdy inny sport sesje; „Twój tydzień to głównie”:
  Studia, Praca, Klienci i zlecenia, Dom i sprawy.
  Zapis: Subskrypcje zawsze w `pending_pages`; Książki, Projekty, Strony WWW według wyboru (`Websites` jest już
  w `PENDING_TO_TEMPLATE`); inne sporty → `activity_kinds` (nazwa, kolor z palety) i `profiles.tracked_sports`
  (`{"on": true, "goal": N}`); cele biegu i siłowni jak dziś; cel snu znika z kreatora (zostaje domyślny 480).
- **Krok 3 Kalendarz:** „Masz już kalendarz?” / „Pokażemy Twoje wydarzenia obok bloków, żeby nic się nie nakładało.
  Tylko do odczytu, niczego nie zmienimy.”; karta Google Calendar z plakietką „wkrótce” i nieaktywnym „Połącz”
  (decyzja Mejsona 1); „Bez połączenia też wszystko działa. Kalendarz podłączysz później w Ustawieniach › Kalendarz.”; przyciski
  „Pomiń” i „Dalej bez kalendarza”. Krok nic nie zapisuje poza postępem.
- **Krok 4 Pierwszy dzień:** dzisiejszy krok 3 („Zaplanuj dzisiaj”, podpowiedzi, własny blok, „Pomiń”).
- **Krok 5 Przypomnienia:** dzisiejszy krok 4 („Przed blokiem · 5 min wcześniej” zostaje, makieta ma 10 min —
  decyzja C4), „Skąd o nas wiesz?”, „Zacznij korzystać”.
- **Podgląd:** podpisy kroków z makiety: „Podgląd zmienia się, gdy wpisujesz”, „Pasek boczny buduje się z Twoich
  wyborów”, „Wydarzenia z kalendarza trafią do planu dnia”, „Tak będzie wyglądał Twój dzisiejszy plan”,
  „Przypomnienie przyjdzie przed pierwszym blokiem”; pasek boczny podglądu: stałe pozycje + „Moduły” z wybranymi
  albo „Brak dodatkowych modułów”.

## Nowe rodzaje powiadomień (migracja)

Plik `supabase/migrations/20261215100000_powiadomienia_nowe_rodzaje.sql`, test `supabase/tests/powiadomienia_nowe_rodzaje.test.sql`.

1. `notification_settings`: `sport_enabled boolean not null default true`, `records_enabled boolean not null default true`,
   `streaks_enabled boolean not null default true`, `renewed_enabled boolean not null default false` (domyślne jak
   w skrypcie `NWSettingsNotifications`). Granty tabeli są na całe wiersze (`grant select, insert, update`), więc
   kolumny je dziedziczą.
2. `notifications.kind` i `push_log.kind`: check rozszerzony o `'sport'`, `'renewed'`, `'record'`, `'streak'`.
3. Nowa funkcja `public.add_event_notification(p_kind text, p_ref text, p_title text, p_body text, p_url text) returns boolean`
   (`security definer`, `search_path = ''`): tylko `record` i `streak`, tylko dla `auth.uid()`, pomija wyłączony rodzaj,
   limity długości, `for_date` = dzisiejsza data w strefie profilu, `on conflict do nothing`; `execute` tylko dla
   `authenticated`. Zwraca `true`, gdy wpis powstał.
4. `claim_due_notifications(timestamptz, boolean)` (`create or replace`, ta sama sygnatura) dostaje:
   - **sport:** okno [08:00, 08:15) czasu profilu, tytuł „Dziś w planie: {nazwa}”, treść „Sport · start HH:MM”,
     adres `/sport`. Dwa źródła, tak jak w `src/features/sport/model.ts` (`sessionItems`, `templateItems`):
     zapisane sesje `sport_sessions` z dniem `start_local::date` = dziś, niepominięte (`skipped_at is null`), w planie
     (bieg: brak wiersza `runs` albo `runs.duration_s is null`; siłownia i inne: `not completed`); oraz treningi
     z szablonów bez wiersza: `workout_templates` z dzisiejszym dniem ISO w `weekdays`, bez `template_skips` na dziś
     i bez sesji z `template_id` i `template_date` = dziś (godzina z `start_time`).
   - **renewed:** te same wiersze i to samo okno co odnowienia, termin = dziś (zamiast dziś + `renewal_days_before`);
     tytuł „Odnowiono: {nazwa}”, treść „Subskrypcje · {kwota}” (jak w odnowieniach).
   - **zdarzenia:** wpisy `record` i `streak` z `notifications` utworzone w ostatnich 15 minutach i bez wpisu
     w `push_log` idą do pusha na tych samych zasadach (urządzenie, cicha noc).
5. Aplikacja tworzy zdarzenia (funkcja SQL ich nie liczy, bo rekordy i serie mają logikę w TypeScripcie):
   - seria nawyku po odhaczeniu (`setHabitCheck`, `currentStreak`): progi 7, 10, 14, 21, 30, potem co 30 dni, tylko
     serie dniowe (nawyki codzienne i w wybrane dni); nawyki X/tydz. liczą serię w tygodniach i nie dostają
     powiadomienia (makieta mówi tylko o dniach, „Do decyzji”);
   - rekord siłowni po zakończeniu treningu (`finishWorkout`, `recordSetIds`: seria cięższa niż wcześniejsze maksimum
     ćwiczenia);
   - rekord biegu po zapisie biegu (`saveRun`) i najdłuższa trasa aktywności z dystansem po `saveActivity`
     (`runRecords` z `src/features/sport/overview-model.ts`: najlepszy czas 5 km i 10 km, najdłuższy bieg, najdłuższa
     trasa każdej aktywności); rekordem jest klucz, którego wynik należy do zapisanej sesji i który istniał już przed
     zapisem (pierwszy wynik nie jest rekordem, jak w siłowni).

   Błąd RPC nie psuje zapisu (stara baza bez funkcji też).

**Kolejność wdrożenia:** kod najpierw, migracja potem. Obecna trasa `/api/cron/powiadomienia` odrzuca całą paczkę
z nieznanym rodzajem, a obecna lista w aplikacji nie ma ikon dla nowych rodzajów, więc migracja przed kodem zgubiłaby
pushe i wysypała centrum powiadomień. Kod tego etapu działa na starej bazie: nowe przełączniki chowa, gdy brak kolumn,
a błąd RPC (brak funkcji `add_event_notification`) ignoruje we wszystkich czterech akcjach (`setHabitCheck`,
`finishWorkout`, `saveRun`, `saveActivity`). Przy pełnym zakresie kolejność nadal działa: nowe CTE (treningi z sesji
i szablonów, odnowione, zdarzenia) czytają tylko istniejące tabele, a nowe rodzaje trafiają do trasy crona i centrum
dopiero po migracji, gdy nowy kod już je rozumie. Po scaleniu i wdrożeniu na Vercel Mejson uruchamia `pnpm exec supabase db push --remote`.
Migracja niczego nie usuwa.

## Ograniczenia

- Makiety wiążące; kod płaski; teksty UI i komentarze po polsku, odmiana liczebników przez istniejące wzorce (`rowsForm`).
- SQL: aliasy zawsze z jawnym `AS`; test pgTAP dla migracji.
- Kontrolki z `@/components/controls`, ikony `lucide-react`, bez nowych zależności.
- Tokeny: `brand` `#3f7350`, `brand-soft` `#f1f6f2`, `brand-foreground` `#2f5239`, `brand-border` `#a7c4ae`, `subtle` `#f4f4f5`.
- Telefon bez zmian poza dwoma wyjątkami z „Poza zakresem”.
- Lokalnie `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`; e2e i pgTAP tylko w CI.

## Decyzje Mejsona (2026-12-04)

1. **Krok „Kalendarz” w onboardingu:** zostaje; karta Google Calendar z plakietką „wkrótce”, nieaktywne „Połącz”,
   przycisk „Dalej bez kalendarza”.
2. **Onboarding na telefonie:** te same 5 kroków (treść), układ telefonu bez zmian.
3. **Plan Pro:** przycisk „Anuluj subskrypcję” i okno jak w makiecie, mimo że płatności nie działają. Okno mówi
   prawdę: „Płatności nie są jeszcze aktywne, więc niczego nie anulujemy. Pro zostaje na koncie bez opłat.”;
   potwierdzenie zamyka okno i pokazuje toast „Płatności nie są jeszcze aktywne. Nic nie zostało anulowane.”, bez
   wywołania serwera. Bez dat odnowienia i końca okresu z makiety (nie istnieją).
4. **Nowe powiadomienia w pełnym zakresie:** rekordy także z biegów (i najdłuższej trasy aktywności), „Trening
   w planie” także dla treningów z szablonów bez wiersza w bazie, serie nawyków z progami z makiety.

## Do decyzji (rozstrzygnięte w projekcie, z kosztem pomyłki)

| Rozstrzygnięcie | Koszt pomyłki |
|---|---|
| Panel podglądu na ekranach konta jest statyczny (przykładowy tydzień z makiety), `aria-hidden` poza nagłówkiem i akapitem. | Mały. |
| Logowanie bez licznika prób i blokady („Zostały 2 próby”, „Spróbuj ponownie za …”), zgodnie z decyzją Mejsona; zostaje komunikat „Nieprawidłowy e-mail lub hasło.” w ramce z makiety. | Mały; licznik to osobna funkcja po stronie serwera. |
| Konto do usunięcia: bez „Subskrypcja Pro anulowana” i bez „Przypomnienie na e-mail (7 dni przed)”, bo ani płatności, ani takiego maila nie ma. | Mały. |
| „Wygląd i region” tylko z „Format godziny” (`profiles.clock`); motyw i język osobnym projektem, „Format daty” wymaga kolumny i zmiany formatowania w całej aplikacji. | Makieta Ogólne nie jest w 100% zgodna. |
| „Godziny siatki” nie wracają (decyzja z PR 35: cała doba). | Mały. |
| Kategorie: liczba bloków tak, „Cofnij” po usunięciu nie (usuwanie zostaje z oknem potwierdzenia). | Mały. |
| Sejf bez klucza odzyskiwania i resetu (osobny etap). | Brak. |
| 500 bez karty „Status usług” (nie mamy prawdziwych danych o usługach); prawa kolumna zostaje pusta, układ jednokolumnowy. | Mały. |
| 404: lista „Czego szukasz?” tylko ze stałymi adresami (Dziś, Kalendarz, Sport, Nawyki i sen, Subskrypcje, Hasła, Kosz, Ustawienia); Książki i Projekty mają adres z identyfikatorem, więc ich nie ma. „Otwórz kosz” bez licznika. | Mały. |
| Pasek offline tylko na webie, tekst „Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.” (bez obietnicy kolejki); po powrocie „Znów online.” przez 4 s. | Mały; telefon dostanie pasek w etapie telefonu. |
| Onboarding: przypomnienie „Przed blokiem” zostaje „5 min wcześniej” (decyzja C4), makieta ma 10 min. | Mały. |
| Onboarding: cel snu znika z kreatora (makieta go nie ma); konto dostaje domyślne 8 h. | Mały. |
| Zakładki Ustawień na webie bez grup „Konto”/„Moduły” (makieta ich nie ma); podkreślenie aktywnej `#18181b` z makiety, nie zielone. | Mały. |
| Cztery nowe przełączniki rodzajów tylko na webie (`max-[799px]:hidden`); `MNSettingsNotifications` ma z nich tylko „Nowe rekordy”, więc telefon czeka na swój etap, a do tego czasu działa na wartościach domyślnych. | Mały. |
| Okno „Anuluj subskrypcję” w Pro: potwierdzenie tylko zamyka okno i pokazuje toast „Płatności nie są jeszcze aktywne. Nic nie zostało anulowane.”; tekst okna zamiast daty końca okresu mówi, że płatności nie działają. Karta „Metoda płatności” w Pro: „Płatności w rhytm nie są jeszcze aktywne. Pro działa bez opłat.” zamiast „Pobieramy płatność automatycznie…”. | Mały; użytkownik nie jest wprowadzany w błąd, a po uruchomieniu płatności przycisk dostaje prawdziwą akcję. |
| Seria nawyku X/tydz. (seria w tygodniach) bez powiadomienia; makieta podaje progi w dniach. | Mały; progi tygodniowe (np. 4, 8, 12 tygodni) to jedna gałąź w `setHabitCheck`, bez migracji. |
| Rekord biegu lub aktywności liczy się dopiero wtedy, gdy klucz rekordu miał wcześniejszy wynik (pierwszy bieg 10 km nie daje powiadomienia), jak w siłowni. | Mały. |
| Edycja starego biegu, która poprawia rekord, też daje powiadomienie (rekord liczony przy każdym `saveRun`). | Mały. |
| Migracja po wdrożeniu kodu (nie przed), bo stara trasa crona odrzuca nieznane rodzaje. | Średni, jeśli kolejność zostanie odwrócona: pushe z jednej minuty przepadną. |
