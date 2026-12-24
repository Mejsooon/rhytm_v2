# Makiety telefonu a makiety webowe: porównanie funkcji, 2026-12-24

**Stan (24.12): poprawione w artefakcie.** Wyjątki i decyzje: `dziennik/2026-12-24.md`. Lista poniżej opisuje makiety sprzed poprawek.

Porównane: „Rhytm Mobile Design” (388 plansz) z „Rhytm Web Design” w wersji po PR 203. Porównywaliśmy treść i logikę plików makiet. Nikt ich nie klikał ani nie oglądał na zrzutach. Makiety nie zostały zmienione.

`CM*` to pliki webu, `M*` to pliki telefonu. Część 1 jest sprawdzona drugi raz w plikach. Część 2 to pełne listy z porównania modułów: pozycje, których nie ma w części 1, trzeba potwierdzić przed poprawką. Wagi są oceną, nie decyzją.

## 1. Najważniejsze, sprawdzone drugi raz

### Najpierw: zgoda, utrata danych i błędne zapisy
1. **Zgoda na dane o zdrowiu i wiek 16+.** Telefon nie ma ich w rejestracji, onboardingu, Ustawieniach, Śnie, Sporcie i Odżywianiu. Słowa o danych o zdrowiu ma tylko zgoda asystenta.
2. **Zgoda asystenta.** W `MSettings` nie ma „Wycofaj zgodę” ani „Szukaj w internecie”, a `MAssist` obiecuje, że wszystkie zgody zmienisz w Ustawieniach. Przy odnowieniu zgody nie da się czytać starych rozmów.
3. **Brak internetu i nieudany zapis.** Telefon nie ma wspólnego komunikatu, tylko „Spróbuj ponownie” na pojedynczych ekranach.
4. **Kosz.** Nawyk i hasło na telefonie znikają na zawsze, w webie trafiają do Kosza na 30 dni. W kodzie aplikacji hasła też są w Koszu. Opróżnienie Kosza na telefonie nie wymaga wpisania OPRÓŻNIJ.
5. **Bazy w Stronach.** Usunięcie opcji kolumny przesuwa wartości wierszy na następną opcję (`cv` w `MPages`), bez ostrzeżenia.
6. **Sport.** Wynik zapisany przed terminem dostaje datę z planu (`saveF`). „Porzuć trening” kasuje bez pytania (`fiX`). Treningu siłowego nie da się zapisać po fakcie (`fin`: dzień na stałe).
7. **Serie w Kalendarzu.** Web mówi, że zadania z usuniętych wystąpień znikną, telefon, że zadania z odhaczonych bloków zostają. Telefon nie ma blokad zakresu ani daty końca powtarzania.

### Potem: brakujące funkcje
- **Pieniądze:** import wyciągu i subskrypcji z CSV, „Stan na dzień” przy koncie, przełącznik odnowień na Dziś.
- **Nauka:** „Długość lekcji” (na telefonie zawsze 30 min) i „Nie licz czasu”.
- **Sport:** powielenie treningu, zapis i aktualizacja szablonu po treningu, edycja i ukrywanie ćwiczeń.
- **Podróże:** ustawienie noclegu, sposób dojazdu, szczegóły rezerwacji, podpis źródła map (OpenStreetMap), karty wyjazdu na Dziś.
- **Projekty:** zakończenie projektu, który nie jest w toku, „Bez kamienia” w oknie zadania.
- **Dziś:** szablon dnia w wolny dzień; „Wybierz inny termin” to przycisk bez akcji.
- **Strony:** podsumowanie pod kolumną, zmiana układu widoku, limit i podpis zdjęcia.
- **Hasła:** wymaganie „bez łatwych wzorów”.

### Telefon obiecuje za dużo albo przeczy sam sobie
- W webie „wkrótce”, na telefonie działa: inni dostawcy asystenta, język, format daty, import kalendarza Google i Outlook.
- „100 głębokich analiz” w planie Ultra nie ma w webie.
- Cel biegania: 20 km w `MSettings`, 25 km w `MSport` i `MModules`, 30 km w `MNotif`.
- Eksport: ZIP w `MAuth`, JSON w `MSettings`.
- Przypomnienie w `MOnboarding` 10 minut przed blokiem.
- Limity: kategoria od 1 zł (web od 10 zł), cel nauki do 20 h (web do 40 h). Kalorie tego samego sportu liczone innymi wartościami MET.

## 2. Pełne listy z porównania modułów

### Logowanie, onboarding, Ustawienia, Kosz

#### Porównanie: Logowanie i onboarding, Ustawienia, Kosz (web = źródło prawdy)

Pliki webu: `w/CM*.txt`, telefonu: `m/M*.txt`. Nic nie zmieniałem.

**Najważniejsze (wysokie):**
1. Na telefonie nie ma w ogóle zgody na dane o zdrowiu ani potwierdzenia 16 lat: ani przy rejestracji, ani dla istniejących kont, ani wycofania, ani stanów „bez zgody”.
2. W Ustawieniach telefonu nie ma „Wycofaj zgodę” dla asystenta.
3. Ekran konta do usunięcia obiecuje rzeczy, które z webu usunięto 23.12 jako nieprawdziwe.
4. Dostawcy ChatGPT, Claude i Gemini działają na telefonie, a w webie są „wkrótce”.

---

##### 1. LOGOWANIE I ONBOARDING

###### BRAKUJE
- **Ekran „Zanim zaczniesz”** (wysokie). Wymagane 16+, dobrowolna zgoda na dane o zdrowiu, nic nie zaznaczone z góry, błąd bez 16+, „Wyloguj się”. Web: `CMLoginBoard`, `screen=start` / `CMStartBoard`, szukaj „16 lat”. Na telefonie rejestracja, Apple i Google idą od razu do „Konto działa” i celów (`MAuth` → `MOnboarding`). Szukanie „zdrowi” i „16 lat” we wszystkich `m/*.txt` nie znajduje tej zgody.
- **Ta sama zgoda dla istniejących kont** (wysokie). Informuje, że bez zgody zapisane dane znikną, a po 30 dniach zostaną skasowane. Web: `CMStartBoardExisting`, szukaj `zOld`.
- **Onboarding bez zgody** (wysokie). Moduły bez treningu, snu i odżywiania oraz zdanie, gdzie to włączyć. Web: `CMOnboardingNoHealth`, szukaj `nohealth`.
- **Limit 3 modułów w planie Free w kroku 1** (średnie). Web: `CMOnboarding`, szukaj `atLim` / „Plan Free ma 3 moduły”. Telefon pozwala zaznaczyć wszystkie cele, a `MModules` potem blokuje przy 3.
- **Strona potwierdzenia linku z e-maila** (średnie). Web: `CMConfirmBoard`, szukaj `cLink`. Telefon ma tylko kod, więc nie widać, co się dzieje po kliknięciu linku.
- **Pole e-mail przy wygasłym linku** (niskie). Web pyta o adres i odpowiada neutralnie („Jeśli konto istnieje…”). Telefon wysyła „na ten sam adres”, bez pola.
- **„Powtórz hasło” i adres konta na ekranie nowego hasła; opcja „Nie wylogowuj mnie”** (niskie).

###### NIEZGODNE
- **Konto do usunięcia** (wysokie). Web (`CMAccountDeletionBoard` w `CMLoginBoard`): dwa wiersze (dane, sejf) i „Eksportuj dane (JSON)” od razu; bez przypomnienia i bez subskrypcji. Telefon (`MAuth`, szukaj `isDel`; plansza `MAuthDeletion`): „Subskrypcja Pro anulowana”, przypomnienie e-mailem tydzień wcześniej, eksport ZIP z linkiem w e-mailu, po przywróceniu zdanie o planie Pro. ZIP przeczy też formatowi JSON w `MSettings`.
- **Zgoda prawna** (średnie). Web: akceptacja tylko regulaminu, polityka prywatności to informacja. Telefon: „Akceptuję regulamin i politykę prywatności” (rejestracja), podobnie na powitaniu.
- **„Wczytaj z kalendarza”** (średnie). Web: nieaktywne, „Google, Outlook · wkrótce”. Telefon: działa z Google, Outlook i iCloud (`MOnbCal`).
- **„Wyślij ponownie”** (niskie). Web odlicza 60 s, na telefonie przycisk jest od razu aktywny.
- **Blokada po 5 próbach** (niskie). Web: „w tej przeglądarce”. Telefon: dla podanego adresu.
- **Podgląd przypomnienia** (niskie). `MOnboarding`: „za 10 minut”. Wszędzie indziej, też w `MSettings`, `MCalendar` i `MToday`, jest 5 minut.

###### TYLKO NA TELEFONIE
- Ekran powitania.
- Logowanie Apple.
- „Otwórz Mail”.
- Osobny krok zgody na powiadomienia (web pyta dopiero na Dziś).
- Arkusz bloku z długością.

###### ZGODNE
Kod 6 cyfr ważny godzinę; zły i wygasły kod; zmiana adresu; wymagania hasła; licznik prób i 5 minut blokady; reset (godzina, raz); neutralny komunikat o istnieniu konta; wylogowanie innych urządzeń; sejf bez zmian po resecie; przywrócenie konta; cele i sporty; oś 7–23; minimum 2 bloki; Pomiń; „wieczorem jutro”; własny blok z walidacją; nawyk z porą i częstotliwością.

###### NIEPEWNE
- Turnstile jest tylko w webie. Na telefonie pewnie niepotrzebny, ale notatki o tym nie mówią.

---

##### 2. USTAWIENIA (`CMSettings` / `MSettings`)

###### BRAKUJE
- **Karta „Dane o zdrowiu” w Koncie** (wysokie). Status i data zgody, „Cofnij zgodę…” z oknem (dane znikają od razu, kasowane po 30 dniach), ponowne włączenie. Web: `CMSettings`, szukaj „Dane o zdrowiu”; `CMSettingsAccountNoHealth`.
- **Wszystkie stany bez zgody** (wysokie). Web: `CMSettingsNoHealth`, `…NotificationsNoHealth`, `…AssistantNoHealth`. Ukryte: waga, wzrost, cele snu, treningów i jedzenia, Twój sport oraz część powiadomień; pamięć asystenta wyłączona.
- **„Wycofaj zgodę” asystenta** (wysokie). Web: `CMSettingsAssistant`, szukaj „Wycofaj”. W `MSettings` i `MAssist` nie ma tego słowa. Na telefonie można tylko wyłączać pojedyncze moduły w „Co może czytać”.
- **„Szukaj w internecie” i „Jak się do Ciebie zwracać” w Ustawieniach** (średnie). Web: `aform` i „Szukaj w internecie”. Telefon ma je tylko przy pierwszym uruchomieniu (`MAssist`), gdzie obiecuje: „Wszystkie zgody zmienisz w Ustawieniach”. To nieprawda, a więc też sprzeczność wewnętrzna.
- **Limit 3 modułów w Planie i w porównaniu planów** (średnie). Web ma też limity: 10 nawyków i 3 szablony Sportu. Telefon ma 7 wierszy (`LIM`, `CMP`) bez tych trzech, choć `MModules` / `MModLimit` limit 3 modułów egzekwuje.
- **Zużycie modelu w USD** (średnie; Free 3, Pro 10, Ultra 10). Brak w `MSettings` i `MAssist`, więc brak też stanu, gdy skończy się zużycie, a nie pytania.
- **„Co może zmieniać”** (średnie). Web 8 modułów, telefon 4 (Kalendarz, Sport, Nawyki, Projekty). Szukaj `CHG`.
- **5 rodzajów powiadomień** (średnie). Nowe rekordy, serie nawyków, pora snu, odnowione subskrypcje, płatność za rezerwację. Web 18, telefon 13 (`MSetNotif` → Rodzaje). Tekst przy porze snu obiecuje przypomnienie, którego nie da się włączyć.
- **Usuwanie kategorii kalendarza** (średnie). Web: „Usunąć kategorię…”, „Bloki zostaną bez kategorii”. Arkusz na telefonie ma tylko nazwę, kolor, ukrycie i kolejność.
- **Twój sport** (średnie). Brak zmiany celu dla sportu, własnego sportu („Inny, np. żagle”) i blokady „Zostaw co najmniej jeden sport”; telefon pozwala wyłączyć wszystkie.
- **Drobne** (niskie):
  - waluta GBP;
  - informacja, że stare kopie otwiera stare hasło;
  - limit i format zdjęcia;
  - oznaczenie „dane o zdrowiu” w „Co może czytać” (`MAssist` je ma, `MSettings` nie).

###### NIEZGODNE
- **Dostawca asystenta** (wysokie). Web: tylko model rhytm, reszta „wkrótce”. Telefon: domyślnie ChatGPT, można podłączyć wszystkich i wkleić klucz Gemini (`PRV`, plansza `MSetProv`), jest też limit tygodniowy. Przeczy to `MAssist`, gdzie odpowiada model rhytm i limit jest miesięczny.
- **Cicha noc** (średnie). Web: przechodzą tylko wylot i pora snu. Telefon: dzwonią nawyki z godziną, reszta czeka do rana.
- **Porównanie planów** (średnie). Telefon ma „100 głębokich analiz” w Ultra, których nie ma w żadnej makiecie webu. Historia statystyk, zegarki i plany trenera są bez „(wkrótce)”.
- **Motyw, Język, Format daty** (średnie). Web: wyłączone, „wkrótce”. Telefon: działają.
- **Kanał „E-mail” w powiadomieniach** (średnie). Web go usunął, telefon ma.
- **„Godziny” kalendarza od–do** (średnie). Web usunął „Godziny siatki” (cała doba), telefon ma (`grid`, `ga/gb`).
- **„Strony” jako dane asystenta** (średnie). Web: „wkrótce”. `MSettings`: działający przełącznik (9 modułów), a `MAssist` ma 8 modułów bez Stron.
- **Widok domyślny** (niskie). `MSettings` oferuje „Tydzień”, a `MCalendar` ma tylko Dzień, 3 dni, Miesiąc i Listę.
- **Zmiana e-maila** (niskie). Web: potwierdzenie w obu wiadomościach. Telefon: jeden link.
- **Cele treningów** (niskie, sprzeczność wewnętrzna). Siłownia „cel 3”, a w Celach „Treningi 4”.
- **Drobne teksty** (niskie):
  - sesje z nazwą miasta (web podaje tylko czas);
  - nazwy limitów, np. „książki i kursy” zamiast „nieukończone”;
  - przy urządzeniach „Usuń” zamiast „Włącz/Wyłącz”.

###### TYLKO NA TELEFONIE
- Face ID.
- „Zarządzaj w App Store” i zakup przez App Store.
- Stan zablokowanych powiadomień systemowych.
- Propozycja eksportu w oknie usuwania konta.

###### ZGODNE
- **Profil i region:** nazwa, waga, wzrost, strefa, cele snu, nauki, kcal i makro, początek tygodnia, format godziny.
- **Kalendarz i powiadomienia:** godziny nawyków, test powiadomień, długość bloku, odnowienia, daty ze Stron, numery tygodni, „Jak poszło?”, rutyny, podsumowanie, duplikat nazwy kategorii.
- **Sejf i konto:** automatyczna blokada, schowek, reset sejfu po „RESETUJ”, zmiana hasła, wylogowanie sesji, eksport JSON, usunięcie konta po „USUŃ” z 30 dniami.
- **Asystent:** cofanie ostatnich zmian, pamięć, historia. Pełna treść zgody (Anthropic, USA, 30 dni, Vercel/Microsoft) jest w `MAssist`.
- **Plan:** ceny 19/49 i 190/490, pytania 30/300/1000, plany 1/8/30, anulowanie do końca okresu.

###### NIEPEWNE
- Usunięcie konta przy aktywnej subskrypcji z App Store: okno w `MSettings` nic o niej nie mówi, a `MAuth` twierdzi, że jest anulowana. O ile wiem, aplikacja nie może sama anulować subskrypcji Apple, więc trzeba to ustalić.

---

##### 3. KOSZ (`CMTrash` / `MSettings`, `page=kosz`)

###### BRAKUJE
- **Wyszukiwarka „Szukaj w koszu”** (niskie). Telefon ma tylko filtr modułów.
- **Data usunięcia** (niskie). Telefon pokazuje tylko, za ile dni element zniknie.
- **Co dokładnie zniknie z elementem** (niskie). Web pisze to zależnie od rodzaju, np. „a zapisane płatności zostaną” przy subskrypcji (szukaj `EFF`). Telefon podaje samą liczbę wpisów w środku; przy Disney+ sugeruje to utratę 3 wpisów.

###### NIEZGODNE
- **Hasła w Koszu** (średnie, do decyzji). Web: moduł Hasła jest w Koszu (`CMTrash`, „Router w domu”, „Wpis w sejfie”). Telefon: hasła nie trafiają do Kosza (`MVault`, arkusz usuwania, i notatka), a `MOD` nie ma Haseł. Na telefonie usunięcie hasła jest więc trwałe, poza chwilowym „Cofnij”.
- **Opróżnianie** (średnie). Web wymaga wpisania OPRÓŻNIJ i pokazuje listę elementów. Telefon: samo okno z przyciskiem (`CF.ex`, plansza `MSetBin`), choć operacja jest nieodwracalna.
- **„Cofnij” po przywróceniu** (niskie). Web nie daje go przy bazie, projekcie, wyjeździe, punkcie i rezerwacji. Telefon daje zawsze, też przy punkcie planu „Oceanarium”.

###### TYLKO NA TELEFONIE
- Arkusz szczegółów elementu.

###### ZGODNE
30 dni; sortowanie od najszybciej znikających; ostrzeżenie przy 3 dniach i mniej; filtr modułów; przywracanie; usuwanie na zawsze z potwierdzeniem; liczba wpisów w środku; pusty kosz.

###### NIEPEWNE
- W `CMPasswords` nie znalazłem tekstu mówiącego, co dzieje się z usuniętym hasłem. Web opieram tylko na `CMTrash`.

---

**Czego nie sprawdziłem:** porównałem tekst i logikę plików, bez renderowania plansz i klikania. `MAssist`, `MModules`, `MVault`, `MCalendar` i `MToday` przeszukałem tylko pod kątem powyższych punktów. Nie sprawdzałem działającej aplikacji, więc „web” oznacza tu makiety i ich notatki.

### Dziś, Moduły, szukaj, powiadomienia, pomoc, asystent

#### Raport: Dziś, Moduły, Szukaj, Szybkie dodawanie, Powiadomienia, Pomoc, Komunikaty/błędy, Asystent


##### Najważniejsze
1. **Telefon nie ma wersji bez zgody na dane o zdrowiu (wysokie).** Dotyczy Dziś, szybkiego dodawania, szukania i asystenta.
2. **Brak ogólnych stanów błędów (wysokie):** pasek offline, nieudany zapis z „Ponów”, sejf tylko do odczytu offline, ekran 500.
3. **Podsumowanie dnia zapisuje pominięte posiłki jako zjedzone i nie daje cofnięcia (średnie).**
4. **Przy odnowieniu zgody nie da się czytać starych rozmów (średnie).**
5. **Cel biegania ma trzy różne wartości w telefonie: 20, 25 i 30 km (średnie).**

---

##### 1. DZIŚ (CMTodayFlow, CMEmptyToday ↔ MToday)

**BRAKUJE**
- **Wersja bez zgody na zdrowie. Wysokie.** Web: `CMTodayFlow`, „nohealth”, plansza CMTodayNoHealth. Web chowa sen, odnośniki do Sportu oraz zapis biegu, treningu i snu. MToday zawsze pokazuje sen i kroki „Zapisz pierwszą noc” i „Zapisz trening”. W głównych komponentach telefonu słowo „zdrowi…” pada tylko w zgodzie i opisie asystenta, w podpowiedzi o pamięci (MSettings) i w nazwach kategorii. Nie znalazłem też przełącznika tej zgody w MSettings ani w onboardingu.
- **Wyjazd na Dziś. Średnie.** Web: „tcSoon”, „tcAway”, plansze CMTodayTripSoon, TripFly, Trip. Chodzi o 3 dni przed (opłać, spakuj, zaplanuj), dzień wylotu z kodem rezerwacji oraz plan dnia, budżet i szybki wydatek w trakcie. Część jest w MTravel (MTrvLive) i MCalendar, ale Dziś nic o wyjeździe nie mówi.
- **„Z szablonu dnia” w wolny dzień. Średnie.** Web: „tpOn”, CMTodayTemplate (4 bloki do wyboru, „Wstaw (n)”). W telefonie szablony są tylko w Sporcie i pakowaniu.
- **Przeniesienie samych niezrobionych zadań. Średnie.** Web: „Co przenieść?” (tylko niezrobione zadania albo cały blok). Telefon zawsze przenosi cały blok, także w MCalendar.
- **Własny termin przy przenoszeniu. Średnie.** W MToday „Wybierz inny termin” to przycisk bez akcji. W MCalendar ten sam przycisk działa (`mvOwn`). Arkusz przenoszenia w podsumowaniu dnia i w MNotif w ogóle go nie ma.
- **Bezpośrednie akcje pod „+”. Średnie/niskie.** Web: CMTodayAdd (bieg, trening, aktywność, sen, nawyk, pełny formularz bloku). Telefon otwiera tylko szybkie dodawanie. Te same rzeczy są w modułach i Kalendarzu.
- **Powód przy „Niezrobione” w podsumowaniu dnia. Niskie.**
- **Pierwsze kroki. Niskie/średnie.** Brak „Ukryj”/„Pokaż”, a kroki od drugiego tylko się odhaczają, zamiast otworzyć formularz.
- **Drobne. Niskie:** oznaczenie projektu przy zadaniu, podgląd zrobionego bloku z zadaniami, % nawyku z 30 dni, filtr kategorii, pytanie o zakończenie bloku, gdy wszystkie zadania są zrobione.

**NIEZGODNE**
- **Niedokończone zadania po bloku. Średnie.**
  - Web: „Przenieś na jutro” jest wyłączone („Jutro nie ma bloku tej kategorii”), a następny blok to czwartkowy „Bieg regeneracyjny 6 km”.
  - Telefon: przenosi na środę i podaje jako następny bieg sobotnie 14 km.
  - MCalendar ma czwartkowy bieg o 7:00 (`'d1', 3`), więc telefon przeczy sam sobie.
- **Posiłki w podsumowaniu dnia. Średnie.** Web zostawia niewybrane na jutro. W telefonie „Resztę zapisz tak, jak podpowiadamy” zapisuje je jako zjedzone, choć tekst obok mówi, że bez odpowiedzi wrócą jutro.
- **Cofnięcie podsumowania dnia. Średnie.** Web ma komunikat z „Cofnij”. Telefon nie, wbrew własnej notatce, że każdą zmianę bloku można cofnąć.
- **Miniona noc. Niskie.** Telefon: 23:20 i 7:40, web: 23:40–07:20.

**TYLKO NA TELEFONIE:** podsumowanie jako jedna decyzja na raz, ekran „Dzień podsumowany”.

**ZGODNE:** trwający blok i zadania, +15 min, zakończ, pomiń, „Jak poszło?”, do potwierdzenia, 3 propozycje terminu, „Zostaw” z 4 powodami, wniosek 92/62%, odnowienie, tydzień, nawyki, karta powrotu asystenta, cofanie przez 6 s (poza podsumowaniem dnia).

##### 2. MODUŁY (CMModules, CMPins ↔ MModules)

**BRAKUJE**
- Cena „19 zł / mies.” w oknie limitu. Niskie.
- Przypięte nawyki (CMPins). To element paska bocznego, więc raczej nie błąd.

**NIEZGODNE**
- **Cel tygodnia biegania. Średnie.** W telefonie: 25 km (MModules, MSport `gk: 25`), 30 km (MNotif „cel tygodnia 30 km”), 20 km (MSettings „cel 20 km w tygodniu”). Web w CMSport ma 25 km.

**TYLKO NA TELEFONIE:** zmiana kolejności, cofnięcie usunięcia modułu, kafelki z liczbami, menu po przytrzymaniu, wybór modułów na nowym koncie.

**ZGODNE:** limit 3 z 5 w Free, Sport i Hasła zawsze, dodawanie, ostrzeżenie przy usuwaniu, zachowanie danych.

##### 3. SZUKAJ (CMPanelCmd ↔ MModules)

**BRAKUJE**
- **Bez zgody na zdrowie. Wysokie, część punktu ogólnego.** Web (CMCommandKNoHealth) chowa Sport, Odżywianie i ich akcje.
- **Szybkie akcje z wyszukiwarki. Średnie/niskie.** Web: blok, bieg, trening, sen, posiłek, wyjazd, nawyk, strona.
- **Zadania projektów w wynikach. Niskie/średnie.**
- **Filtr zakresu z liczbami. Niskie.**

**NIEZGODNE**
- **Hasła. Średnie/niskie.** Web: „hasła nie są przeszukiwane”, czyli nigdy. Telefon: nie przeszukujemy, „dopóki sejf jest zablokowany”, co sugeruje, że po odblokowaniu tak.

**TYLKO NA TELEFONIE:** ostatnio otwierane, szukanie bez polskich znaków.

##### 4. SZYBKIE DODAWANIE (CMPanelQuick ↔ MToday, arkusz „quick”)

**BRAKUJE**
- **Blokada bez zgody na zdrowie. Wysokie.** Web: „To dane o zdrowiu. Włącz je w Ustawieniach, w zakładce Konto.”, zapis wyłączony, przykłady tylko blok i nawyk. Telefon zapisze sen, bieg i trening bez pytania.
- **Inne sporty. Średnie.** Web rozpoznaje „tenis sob 10–12” jako trening, telefon jako blok.
- **„Otwórz pełny formularz”. Średnie.**
- **Czas trwania i informacja, gdzie wpis trafi. Niskie.**

**NIEZGODNE**
- **Sen. Niskie/średnie.** Web: „ostatnia noc” i od–do. Telefon: dzisiejsza data.
- **Nawyk. Niskie.** Telefon pokazuje dzień i godzinę „wybierz”, web kreskę. Pól „wybierz” nie da się dotknąć.

**ZGODNE:** rozpoznawanie dnia i godziny z tekstu, bieg, trening z szablonem Push/Pull, blok, nawyk, sen.

**Szablony bloków w szybkim dodawaniu:** nie ma ich w CMPanelQuick. W webie szablon dnia jest tylko na Dziś (patrz punkt 1).

##### 5. POWIADOMIENIA (CMPanelNotif ↔ MNotif)

**BRAKUJE**
- **Rodzaje na liście. Średnie/niskie.** Brakuje: blok za 5 min, przekroczony limit, zagrożony projekt, „Podsumuj dzień”, podsumowanie tygodnia treningów, wyciszenie przed snem. Posiłek jest tylko jako baner. Wszystkie poza wyciszeniem da się włączyć w MSettings (`KND`), więc brakuje tylko ich wyglądu na liście.
- **„Plan na dziś” bez liczby posiłków. Niskie.** MSettings obiecuje „z blokami, nawykami i posiłkami”.

**NIEZGODNE:** „cel tygodnia 30 km” (patrz punkt 2).

**TYLKO NA TELEFONIE:** odpowiedzi z listy i z ekranu blokady, „Zapytaj za godzinę”, baner, powiadomienie zbiorcze po cichej nocy, błąd wczytania z ponowieniem.

**ZGODNE:** zakładki, oznacz wszystkie, 30 dni, pusto, wszystko przeczytane, przejście do ustawień.

##### 6. POMOC I OPINIE (CMPanelHelp ↔ MHelp)

**BRAKUJE**
- Zdanie, z jakiego adresu odpowiadamy (`kontakt@rhytm.pl`). Niskie.
- Zgłoszenie z kodem błędu po ekranie 500. Średnie, razem z punktem 7.

**NIEZGODNE**
- **Wersja. Niskie/średnie.** Web 0.1.0, telefon 3.0.
- **„Co nowego”. Niskie.** Inne daty tych samych nowości, np. Strony 22.11 i 9.11, Subskrypcje 24.11 i 2.11, Kosz 27.11 i 26.10. Lista w webie sięga 11.12.

**TYLKO NA TELEFONIE:** gesty, wybór ekranu przy błędzie, zachowany szkic, limit 4000 znaków, błąd wysyłki z ponowieniem.

**ZGODNE:** pomysł, błąd, inne, zgoda na kontakt, informacja o dołączanych danych, regulamin, prywatność, stan „wysłane”.

##### 7. KOMUNIKATY I BŁĘDY (CMFeedback, CMServerError)

W telefonie nie ma słów „offline”, „Ponów” ani ekranu 500. Są tylko lokalne błędy: MNotif (wczytanie), MHelp (wysyłka), MAssist (połączenie).

**BRAKUJE**
- **Offline w całej aplikacji. Wysokie, bo grozi utratą wpisów.** Web: „Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.” i „Znów online.”.
- **Nieudany zapis z „Ponów”. Wysokie.** Web: CMFeedback, „Nie udało się zapisać”.
- **Sejf tylko do odczytu offline. Średnie.** Web: CMFeedback, „tylko do odczytu”. W MVault brak.
- **Błąd aplikacji. Średnie.** Web: CMServerError (kod do skopiowania, Odśwież, Wróć do Dziś, Zgłoś błąd).
- **Szkielety wczytywania. Niskie.** Jest tylko „Wczytuję…” w MNotif.

**ZGODNE:** komunikat z „Cofnij” przez 6 s.

##### 8. ASYSTENT (CMChat, CMAsk ↔ MAssist)

**BRAKUJE**
- **Stare rozmowy przy odnowieniu zgody. Średnie.** Web: „Stare rozmowy da się otworzyć”, a zamiast pola jest pasek „Wybierz” (`ncOn`). Telefon (`mode=renew`) pokazuje tylko formularz, a „Nie teraz” zamyka asystenta. Tekst obiecuje przy tym „Rozmowy zostają”.
- **Asystent bez zgody na zdrowie. Wysokie, część punktu ogólnego.** Web: brak dostępu do Sportu, snu i Odżywiania oraz wyłączona pamięć (CMSettingsAssistantNoHealth). W telefonie można włączyć wszystko.
- **Informacje w zgodzie. Średnie/wysokie, bo to treść prawna.** Arkusz „Co trafia i dokąd” i ekran zgody nie mówią, że:
  - zapytania do internetu trafiają do wyszukiwarki używanej przez Anthropic;
  - nagranie według zasad firm nie jest przechowywane ani używane do uczenia modeli;
  - nigdy nie trafia całe konto.
- **Pytanie o dowolny element. Średnie.** Web: CMAsk na Dziś, w Kalendarzu i Projektach (blok, wolna godzina, nawyk, projekt, sekcja). Telefon ma „Zapytaj o ten blok” tylko w Kalendarzu (`hmA`) i na planszy MAstHold. MToday, MProjects i MHabits mają tylko ogólny przycisk asystenta, bez wskazania elementu.
- **Ostrzeżenie przy stronach z internetu. Niskie/średnie.** Web: „Asystent nie wskazał, co pochodzi z której strony. Warto to sprawdzić.”.
- **Licznik pytań w rozmowie. Niskie.** Web: 41 / 300. W telefonie w rozmowie go nie ma, limity są w Ustawieniach.
- **Wyczerpany limit planów. Niskie/średnie.** Web wyłącza układanie i podaje datę 1.12. Telefon pokaże „zostało 0 z 8” i dalej pozwoli układać.
- **Jadłospis. Niskie/średnie.** Brak wielkości porcji (×1,5), kcal z zapotrzebowaniem i informacji, że nowe potrawy trafią do Przepisów, a lista zakupów ułoży się sama.
- **Podróże w „Zawsze uwzględnij”. Niskie.** Web pokazuje je z „Włącz w Ustawieniach”. W telefonie nie ma ich na liście, choć są w zgodzie.

**NIEZGODNE**
- **Obietnica przy internecie. Średnie, zgoda.** Web: asystent „ma nie wpisywać” niczego osobistego, ale może się pomylić. Telefon: „Nie wpisuje danych osobistych”, czyli mocniejsza obietnica.
- **Co nowego w zgodzie. Średnie.** Telefon wymienia tylko głosówki i pamięć. Web także powroty, comiesięczny przegląd nawyku, zmiany w modułach, szukanie w internecie i zmianę dostawców.

**TYLKO NA TELEFONIE:** arkusz na pół ekranu, menu wiadomości, wyjaśnienie, czemu wiadomości nie da się poprawić.

**ZGODNE:** nic nie zaznaczone przy pierwszej zgodzie, start bez danych, forma zwracania się, lista i szukanie rozmów, powroty (3 terminy i „nie wracaj”), „Zapomnij”, źródła i kroki, tabela, głosówka do 2 min, zatrzymanie, błąd bez utraty pytania, karty zmian z „Cofnij” i „Przywróć”, usuwanie po potwierdzeniu, szkice tygodnia, treningu i jadłospisu, pytanie o ból, przegląd nawyków, za mało danych, poprawianie, oceny, usunięcie rozmowy, limit z datą 1.12. Limity planów 30/300/1000 pytań i 1/8/30 planów zgadzają się z MSettings.

##### NIEPEWNE / niesprawdzone
- Obie strony mówią w kilku miejscach w formie męskiej (telefon: „Zapisałem”, „mógłbym”), choć domyślna jest forma „bez form”. Wspólna sprawa, nie różnica.
- Notatki webu opisują kartę przeglądu nawyków na Dziś, powrót do odłożonego nawyku i „Zastosuj” powyżej 5 zmian. Komponenty webu, które czytałem, tych kart na Dziś nie mają, a „Zastosuj” nie sprawdzałem, więc nie liczę ich jako braków telefonu.
- `web-plansze.md` i `makiety-porownanie-2026-12-23.md` przejrzałem wyszukiwaniem, nie w całości.
- Braki oznaczone jako niskie sprawdzałem głównie w komponencie swojego modułu.
- Czytałem kod, nie oglądałem zrzutów ani nie klikałem makiet.

Ryzyko: brak zgody na zdrowie wychodzi poza mój zakres, bo dotyczy też Ustawień, onboardingu, Sportu, Snu i Odżywiania. Warto rozstrzygnąć to raz dla całego telefonu.

### Kalendarz, Nawyki i sen, Hasła

Porównanie makiet: Kalendarz, Nawyki i sen, Hasła. Tylko czytanie, nic nie zmieniłem.


##### Najważniejsze (wysokie)
1. **Zgoda na dane o zdrowiu nie istnieje w tych modułach telefonu.** Nie ma jej w MCalendar i MHabits, a także w MSettings ani MOnboarding.
2. **Usunięcie nawyku:** telefon kasuje na zawsze, web przenosi do Kosza na 30 dni. Telefon przeczy też sam sobie, bo w jego Koszu leży nawyk.
3. **Usunięcie hasła:** telefon pisze „Nie trafią do Kosza”, a web ma w Koszu moduł „Hasła” z wpisem z sejfu.
4. **Zmiana lub usunięcie serii bloków:** telefon uspokaja, że zadania zostają, a web mówi, że zostaną usunięte.
5. **Zakres zmiany serii:** telefon nie ma blokad z webu.

---

##### KALENDARZ

**1. BRAKUJE**
- **Konto bez zgody na zdrowie.** `w/CMCalendar` szukaj `nohealth`, `NH`, plansza `CMCalendarEntryNoHealth`: treningi znikają, a nowy wpis to tylko blok. MCalendar nie ma takiego trybu ani planszy, zawsze pokazuje treningi i warstwę „Treningi”. **Wysokie**
- **Blokady zakresu serii z wyjaśnieniem.** `w/CMCalendar` szukaj `const why`. **Wysokie**
  - „Tylko to” jest wyłączone po zmianie kategorii, projektu, notatki albo przypomnienia.
  - Zmiana dnia jest niedostępna dla „To i następne”, a przy serii codziennej i w dni robocze także dla „Wszystkie”.
  - W MCalendar (`scO`) zawsze są trzy aktywne opcje.
- **Data końca powtarzania** („do…”, „bez końca”). `w/CMCalendar` szukaj `Powtarzaj do`, `until`. W MCalendar jest tylko rodzaj i dni. **Średnie, blisko wysokiego**
- **Informacja, że „Wszystkie” dolicza lub odejmuje minione bloki od projektu.** `w/CMCalendar` szukaj `note2`. Opis zmian na telefonie (`scCh`) nie wymienia też zmiany projektu. **Średnie**
- **Odpięcie zadania projektu od bloku i usunięcie zwykłego zadania z bloku.** `w/CMCalendar` szukaj `canOff`, `Odepnij od bloku`, `canDel`, `Usuń zadanie`. **Średnie**
- **„Co przenieść?”: tylko niezrobione zadania albo cały blok.** `w/CMCalendar` szukaj `Co przenieść`, `whats:`. W arkuszu przenoszenia w MCalendar tego nie ma. MToday ma tylko teksty „Resztę możesz przenieść”, bez wyboru. **Średnie**
- **Notatka bloku w szczegółach.** `w/CMCalendar` szukaj `O.hasN`. Na telefonie widać ją tylko w edycji. **Średnie**
- **Zadania z projektu już w oknie nowego lub edytowanego bloku**, z uwagą „Trafią do pierwszego terminu”. `w/CMCalendar` szukaj `BD.ptOn`. Na telefonie wybiera się je dopiero z arkusza istniejącego bloku. **Średnie/niskie**
- **Stan „Częściowo” bloku.** `w/CMCalendar` szukaj `part`. MCalendar (`NM`) go nie zna, a MToday zna, więc telefon jest też niespójny wewnątrz. **Średnie/niskie**
- **Fakty treningu w okienku** (rodzaj, plan, czas). `w/CMCalendar` szukaj `factsOf`. Telefon odsyła do Sportu. **Niskie/średnie**
- **Zmiana długości bloku z planu wyjazdu.** `w/CMCalendar` szukaj `rsz`. Telefon pozwala tylko przenieść. **Niskie/średnie**
- **Drobne teksty i liczniki. Niskie**
  - „Bez „do” przyjęliśmy godzinę”.
  - Po „Usuń z Kalendarza” informacja, że lot zostaje w rezerwacjach, a punkt w planie wyjazdu.
  - Część lotu po północy (`tf2b`).
  - Licznik zrobionych bloków w dniu miesiąca (`m.sum`).
  - Komunikat „Taka kategoria już jest.”: telefon tylko wyłącza przycisk i rozróżnia wielkość liter, więc przyjmie „studia” obok „Studia”.

**2. NIEZGODNE**
- **Zadania przy zmianie serii.** **Wysokie**
  - Web (`w/CMCalendar`, `sc.mode === 'del' ?`): „Zadania z usuniętych wystąpień zostaną usunięte razem z nimi” oraz „Zadania z wystąpień, które znikną ze zmienionej serii, zostaną usunięte”.
  - Telefon (`m/MCalendar`, `scN`): „Zadania z odhaczonych bloków zostają w historii” i „…nie przepadają”.
- **Wartości domyślne nowego bloku.** W webie przypomnienie jest włączone, a kategoria pusta („Bez kategorii” dozwolone). Na telefonie przypomnienie jest wyłączone, kategoria to „Studia” i nie da się jej wyczyścić (`c: 'Studia'`, `rem: false`). **Średnie**
- **Import kalendarza.** **Średnie**
  - Web w onboardingu: „Google, Outlook · wkrótce”.
  - Telefon pokazuje to jako działające: MCalendar ma „Połącz Kalendarz Google” w pustym stanie i źródło „Kalendarz Google” przy wykładzie, a MOnboarding wczytuje wydarzenia z Google, Outlooka i iCloud.
- **Dodawanie zadań z projektu do bloku zakończonego lub minionego.** Web tego nie pozwala (`canP`), telefon tak. **Niskie/średnie**
- **Nowe konto.** Formularz na telefonie pokazuje podpowiedź „62% / 92%” i listę projektów, web je ukrywa (`P.only`). **Niskie/średnie**
- **Godziny.** Oś telefonu zaczyna się o 6:00, a koło pozwala wybrać 00–05, więc blok wypadłby poza oś. Web pozwala wybrać 7:00–22:45. **Niskie**

**3. TYLKO NA TELEFONIE**
- Szukanie w kalendarzu.
- Widok 3 dni.
- Wcześniejszy i kolejny tydzień na liście.
- Menu po przytrzymaniu bloku.
- „Przenieś na inny termin” przy każdym bloku.
- „Zakończ blok”.

**4. ZGODNE:** dzień, miesiąc i lista; warstwy Treningi, Odnowienia, Strony; rodzaje powtarzania i wybrane dni; trzy zakresy przy edycji, przeniesieniu i usunięciu; usunięcie jednorazowego z „Cofnij”; Zrobione / Niezrobione z powodami i propozycjami terminu; zadania projektu według kamieni; projekt tylko przy kategorii Projekty; podpowiedź pory; odnowienia, terminy kursów i daty ze Stron; wyjazd (pasek, pominięte bloki, przywracanie, płatność, lot nieprzesuwalny, punkt tylko w dniach wyjazdu); przypomnienie 5 min; notatka w edycji; nowa kategoria.

**5. NIEPEWNE**
- Telefon od razu otwiera formularz bloku, bez wyboru Blok / Bieg / Siłownia (`CMCalendarEntry`). Notatka telefonu opisuje to jako świadome.
- „Zakończ blok” w MCalendar kończy bez pytania o niezrobione zadania, a na Dziś jest do tego arkusz (`MTodayFinish`). Do ujednolicenia.
- Nie szukałem w innych plikach telefonu: faktów treningu, zmiany długości bloku wyjazdu i drobnych tekstów z końca listy braków.

---

##### NAWYKI I SEN

**1. BRAKUJE**
- **Konto bez zgody na zdrowie.** `w/CMHabits` szukaj `closed`, `hcNo`, „Sen: potrzebna Twoja zgoda”; plansze `CMHabitsClosed`, `CMHabitsEmptyNoHealth`. **Wysokie**
  - Web zamyka tylko sen, pokazuje pełną treść zgody i „Włącz”, a nawyki działają dalej.
  - W MHabits nie ma ani propsa, ani planszy. W MSettings nie ma też sekcji „Dane o zdrowiu” z cofnięciem zgody, a w MOnboarding samej zgody.
- **Limit 10 aktywnych nawyków we Free.** Web: `w/CMSettings` szukaj `'aktywne nawyki', 5, 10`; pełny limit blokuje też przywrócenie z archiwum. **Wysokie/średnie**
  - MHabits dodaje i przywraca bez limitu, bez okna limitu.
  - Tabela planów w MSettings (`const LIM`) ma 7 pozycji. Brakuje „Nawyki 10” i „Sport, szablony treningów 3”.
- **Dodanie lub edycja starszej nocy z wykresu.** W webie klik w słupek otwiera noc, także brakującą (`openNight(i)`). Na telefonie wykres tylko się czyta (`scrub`), a arkusz sięga 3 ostatnich nocy. **Średnie**
- **Częściowe odhaczanie nawyku z ilością** („10 z 20, dzień liczy się po osiągnięciu celu”). `w/CMHabits` szukaj `goalHint`; reguła minut do Nauki jest w `web-plansze.md` przy „Nawyk czytania”. MHabits zna tylko zrobione / niezrobione i nie podaje reguły. **Średnie**
- **Próg 10 nocy dla wniosku o śnie.** W webie przycisk jest nieaktywny z „Pojawi się po 10 nocach z wpisem snu”. W MHabits blok „Co pomaga spać” (34 min, 14 nocy) pokazuje się, gdy jest choć jedna ostatnia noc (`hasS`), także na nowym koncie po pierwszym zapisie. Telefon obiecuje „Wykres pojawi się po trzech nocach”, ale takiej logiki nie ma. **Średnie**
- **Szczegóły: zakres 7 / 30 dni / od początku.** Telefon ma stałe 30 dni. **Niskie**
- **Szukanie w archiwum** i **przypinanie nawyku**. Przypięte żyją w pasku bocznym, którego telefon nie ma. **Niskie**
- **W formularzu. Niskie**
  - „Dziś już w planie / Pierwszy raz: …”.
  - Informacja, że zmiana celu nie przelicza przeszłości. W szczegółach telefon mówi tylko o harmonogramie.
- **Zmiana wskaźników względem poprzedniego okresu (▲/▼) dla nawyków.** Sen ma takie porównanie. **Niskie**

**2. NIEZGODNE**
- **Usunięcie aktywnego nawyku.** **Wysokie**
  - Web (`w/CMHabitDetail`, „Trafi do Kosza”): Kosz na 30 dni, zadanie znika z bloku, można zamiast tego archiwizować. Na liście jest też „Cofnij”.
  - Telefon (`m/MHabits`, `xT`, `xGo`): „Zniknie też historia i notatki”, przycisk „Usuń na zawsze”, bez cofania.
  - Kosz telefonu ma nawyk „Medytacja 10 min” (`m/MSettings` `TRS`, `m/MModules` `trash`), więc telefon przeczy sam sobie.
- **Seria przy „Kilka razy w tygodniu”.** **Średnie**
  - Web: „pełne tygodnie z N odhaczeniami”.
  - Telefon pisze to samo w formularzu, ale `streak()` liczy pojedyncze dni i przerywa serię po jednym dniu bez odhaczenia, a `rate()` liczy każdy dzień jak przy codziennym.
- **Usunięcie z archiwum.** Web wymaga zaznaczenia „Rozumiem, historia zniknie”, na telefonie wystarcza jeden przycisk. **Średnie/niskie**
- **Bloki do wyboru w „W planie dnia”.** Web: Poranna rutyna 07:00, Nauka 16:00, Wieczór 21:00, a na nowym koncie ukryte. Telefon: Poranna rutyna 07:00, Nauka do kolokwium 18:30, Czytanie 21:30 (zgodne z jego kalendarzem), ale widoczne też na nowym koncie. **Niskie**
- **Zmiana nocy w arkuszu na telefonie.** Przełączenie na wczoraj wczytuje tylko godziny. Samopoczucie, czynniki, pobudki i notatka zostają z bieżącego formularza, więc zapis nadpisałby tamtą noc (`zN` w `m/MHabits`). **Średnie**

**3. TYLKO NA TELEFONIE**
- Tarcza snu z przeciąganiem.
- Licznik „Następny o…, za…”.
- Ranking skuteczności z 30 dni.
- Liczba nocy z celem 8 h i krótszych niż 7,5 h.

**4. ZGODNE:** odhaczanie z 7 ostatnich dni i dni poza planem; mapa 26 tygodni z wyborem nawyku; 10 ikon i 5 kolorów; cel zrobione / ilość i „Licz jako czytanie” tylko przy minutach; codziennie / wybrane dni / 1–6 razy; podpowiedź z archiwum „Przywróć z historią”; przypomnienie z godziną (domyślnie 08:00); „Pokazuj na ekranie Dziś”; kalendarz miesiąca ze statusem i notatkami; 8 tygodni; harmonogram; 5 szybkich startów; archiwum z 12 tygodniami i przywracaniem z „Cofnij”; sen: godziny, samopoczucie 1–5, 6 czynników, pobudki 0–9, notatka, 7/14/30, Długość / Pora, cel 8 h, wniosek 7:52 i 7:18.

**5. NIEPEWNE**
- Czy web w oknie snu też gubi samopoczucie przy zmianie nocy: nie sprawdzałem.
- W pliku `w/CMHabits` częściowe odhaczanie znalazłem tylko jako regułę w formularzu, bez samej kontrolki.

---

##### HASŁA

**1. BRAKUJE**
- **Wymaganie „bez łatwych wzorów” dla hasła głównego.** Web ma 4 wymagania (`w/CMPasswords` szukaj `easy`), telefon 3 (`rq`). Telefon przyjmie hasło, które web odrzuci. **Średnie, blisko wysokiego**
- **„+ Nowa” kategoria w oknie dodawania hasła.** `w/CMPasswords` szukaj `D.newCt`. Na telefonie trzeba wyjść do „Kategorie”. **Niskie/średnie**
- **Wynik i lista „Bez logowania dwuetapowego”, gdy nie ma innych problemów.** Wejście „Do poprawy” znika, gdy nie ma słabych, powtórzonych ani starych haseł (`hN: !!nb.length`), a innego wejścia nie ma. W webie wynik i filtr 2FA są zawsze. **Średnie/niskie**
- **Odliczanie do auto-blokady.** Telefon ma tylko zdanie „po 5 minutach bez ruchu”. **Niskie**
- **Limit 30 znaków nazwy kategorii.** **Niskie**

**2. NIEZGODNE**
- **Kosz.** **Wysokie, do decyzji Mejsona**
  - `w/CMTrash` ma moduł „Hasła” i wpis „Router w domu, Wpis w sejfie”, z opisem „razem z hasłem i notatką”.
  - `m/MVault` (`dl`): „Hasło i notatka znikną ze wszystkich urządzeń. Nie trafią do Kosza”. Kosz w MSettings (`MOD`, `TRS`) nie ma modułu Hasła.
  - Notatka telefonu podaje brak Kosza jako świadomą decyzję, ale opiera się na założeniu sprzecznym z webem.
- **Generator.** Web 8–32 znaki, telefon 8–40. **Niskie/średnie**
- **Domyślna kategoria nowego hasła.** Web: otwarta zakładka, potem kategoria ostatnio dodanego hasła. Telefon: otwarta zakładka, potem „Prywatne”. **Niskie**

**3. TYLKO NA TELEFONIE**
- Face ID i hasło główne co 14 dni.
- Osobny ekran „Za dużo prób”.
- Osobny arkusz „Zmień na nowe” z radą, by najpierw zmienić hasło w serwisie.
- Pytanie przed usunięciem.
- Okno limitu 25 haseł.
- Pusty sejf jako osobny stan.

**4. ZGODNE:** ten sam wzór wyniku i oceny siły; słabe, powtórzone, stare (ponad 365 dni), bez 2FA; ostrzeżenie o powtórzonym haśle; pola wpisu i ich wymagalność; notatka szyfrowana i ukryta; schowek czyszczony po 30 s; historia tylko lokalnie; szukanie tylko po serwisie i loginie; 5 prób, potem 5 min blokady; min. 12 znaków i potwierdzenie, że hasła nie da się odzyskać; reset słowem RESETUJ (zostają serwisy, loginy, adresy, kategorie); kategorie (zmiana nazwy, przeniesienie przy usuwaniu, ostatniej nie da się usunąć, pusta z „Cofnij”); limit Free 25; auto-blokada 1/5/15/30 min, „Czyść schowek” i „Pytaj przy podglądzie” w Ustawieniach.

**5. NIEPEWNE**
- Web nie ma w `CMPasswords` stanu osiągniętego limitu 25, choć limit jest w CMSettings. To raczej luka webu.
- Telefon na sztywno pisze „w planie Free”; stanu Pro nie ma.

---

**Czego nie sprawdziłem:** stanów błędu sieci i wczytywania osobno (w MHabits nie znalazłem żadnego tekstu błędu) ani zrzutów. Porównanie opiera się na kodzie makiet. Wagi to moja ocena. Przed poprawkami trzeba rozstrzygnąć Kosz dla haseł, bo makiety webu i telefonu mówią co innego.

### Sport i Odżywianie


**Najważniejsze (waga wysoka)**
1. Na telefonie nie ma zgody na dane o zdrowiu: ani ekranu blokady w Sporcie i Odżywianiu, ani sekcji w Ustawieniach.
2. Bieg lub inny trening zapisany przed terminem dostaje na telefonie datę z planu, czyli z przyszłości.
3. Na telefonie nie da się zapisać treningu siłowego po fakcie.
4. „Porzuć trening” kasuje na telefonie trening bez pytania i bez „Cofnij”.

---

#### SPORT

##### 1. BRAKUJE na telefonie

**Wysokie**
- **Konto bez zgody na dane o zdrowiu.**
  - Web: `w/CMSport.txt` i `w/CMSportClosed.txt`, „Sport: potrzebna Twoja zgoda”, z „Włącz” i „Wróć do Dziś”.
  - `m/MSport.txt` nie ma takiego trybu.
  - Brakuje też miejsca, do którego ten ekran odsyła. `w/CMSettings.txt` ma „Dane o zdrowiu” z „Zgadzam się, żeby…”, „Włącz” i „Cofnij zgodę…”. Bez zgody web chowa tam wagę, cel snu, zapotrzebowanie i „Twój sport” (`hlOn`).
  - W `m/MSettings.txt` strona Konto (`id === 'kon'`) ma tylko logowanie, urządzenia, eksport i usunięcie konta. Te trzy teksty (nagłówek, treść zgody, cofnięcie) nie występują w żadnym pliku `m/`.
- **Wynik przed terminem.**
  - Web: `w/CMSport.txt` (`early: rIt.d > 17`) i `w/CMRunResultEarly.txt` mają pola Data i Start.
  - Telefon: `saveF` w `m/MSport.txt` zapisuje `d: src ? src.d : f.d`. Długi bieg z 21.11 zapisany 17.11 trafia do historii jako zrobiony 21.11, a okno wyniku biegu nie pokazuje daty.
  - Przy innym sporcie z planu wybór dnia widać, ale zapis go pomija.
- **Siłownia po fakcie.**
  - Web: `w/CMGymLog.txt`, „Dane treningu” (Data, Start, Czas trwania).
  - Telefon: siłownię można tylko zacząć na żywo. `fin()` wpisuje na sztywno dzień 17, a czas bierze ze stopera. Późniejsza edycja też nie zmienia daty ani czasu (`g.eid ? old.d`, `old.sec`).
- **Potwierdzenie porzucenia treningu.**
  - Web: `w/CMGymLog.txt`, „Odrzucić trening?”.
  - Telefon: `fiX` od razu czyści trening (`g: null`), bez pytania i bez „Cofnij”. Przycisk jest w arkuszu zakończenia, obok zapisu.

**Średnie**
- **Powielenie treningu** („Duplikuj na inny dzień”): `w/CMGymSummary.txt`, `w/CMGymDuplicate.txt`.
- **Szablon po treningu:** przełącznik „Zaktualizuj szablon…” / „Zapisz jako szablon” w `w/CMGymLog.txt` (`tplT`) i „Zapisz jako szablon” w `w/CMGymSummary.txt`. W `m/MSport.txt` nie ma żadnego z nich.
- **Niezrobiony trening:** web ma „Przywróć do planu”, „Przenieś na inny dzień” i „Zapisz wynik”. Telefon ma tylko „Zaplanuj ponownie”, które tworzy nowy wpis (bez `eid`), a stary zostaje jako niezrobiony.
- **Dowolna data:** web ma „Inny dzień”. Telefon planuje tylko 17–23.11, a bieg i inny sport zapisuje tylko z ostatnich 7 dni.
- **Godzina i kolizja:** telefon nie pyta o start przy zapisie biegu i innego sportu. Web ostrzega „O tej porze masz już…” z nazwą i godzinami, telefon tylko „Tego dnia masz już…”. Własna godzina ustawiona kołem może więc nałożyć się bez ostrzeżenia.
- **Historia:** brak szukania, filtrów (stan, wysiłek, rekord, notatka), sortowania, zaznaczania i usuwania wielu oraz zmiany miesiąca. Telefon filtruje tylko po rodzaju.
- **Ćwiczenia:** brak „Edytuj”, „Usuń”, „Ukryj z wyboru”, zakładki „Ukryte” z „Przywróć” oraz przerwy i notatki ćwiczenia (`w/CMExercises.txt`). Własnego ćwiczenia z literówką nie da się poprawić.
- **Szablony** (`w/CMWorkoutTemplates.txt`): brak dni tygodnia i „Start o”, planu tygodnia z szablonów, edycji celu serii i przerwy, „Duplikuj”, szukania i filtra „Z dniem / Bez dnia”.
- **Inne sporty:**
  - Brak na liście: Piłka nożna, Koszykówka, Boks, Narty (web 16, telefon 12).
  - Własny sport nie ma koloru ani opcji „Z dystansem”.
  - Czas tylko 45/60/75/90/120 min, w webie dowolny.

**Niskie**
- „Pomiń” zaplanowany trening.
- Statystyki biegu (`w/CMRunStats.txt`): filtr tempa „Spokojne”, „Rodzaje biegów”, rekordy „Najwięcej w tygodniu” i „Najszybsze 10 km”, „Następny bieg”.
- Strona ćwiczenia (`w/CMExerciseDetail.txt`): zakres 3/6 mies./Wszystko, „Z masą ciała”, zestaw czterech rekordów.
- Notatka do ćwiczenia w trakcie treningu; bieg w planie bez czasu; „Powtórz ostatni”; kcal w oknie biegu.
- Wariant z jednym sportem i celem w sesjach (`w/CMSportPole.txt`). `m/MSettings.txt` pozwala wybrać sporty, ale `m/MSport.txt` ma na stałe cele 25 km i 4 treningi.

##### 2. NIEZGODNE

**Średnie**
- **Kalorie (MET):** ten sam trening daje inny wynik. Listy: `w/CMSport.txt` (`SPORTS`), `m/MSport.txt` (`MET`).

| Sport | Web | Telefon |
|---|---|---|
| Rower | 7,5 | 7 |
| Squash | 12 | 8 |
| Padel | 6 | 6,5 |
| Wspinaczka | 8 | 7 |
| Taniec | 5 | 5,5 |

- **Objętość siłowni:** web pomija rozgrzewkę (`w/CMGymLog.txt`, `isW`). Telefon (`vol(ex)`) liczy każdą odhaczoną serię, także R. Telefon pomija rozgrzewkę tylko przy 1RM.
- **Cennik:** web pisze „Import z Garmin i Amazfit (wkrótce)” i „Historia statystyk (wkrótce)”. `m/MSettings.txt` podaje oba bez „(wkrótce)”, a w Pro ma „Pełna historia i import z zegarka”. Obiecuje więc funkcje, których jeszcze nie ma.
- **Cele wewnątrz telefonu:** Sport ma 25 km i 4 treningi, a `m/MSettings.txt` „Twój sport” ma 20 km i 3 treningi w tygodniu. Liczby przeczą sobie na samym telefonie.

**Niskie**
- Planowany bieg: web 0,1–100 km z ułamkiem i dowolnym tempem, telefon pełne km 1–60 i tempo 3:20–9:00 co 5 s.
- Rekordy: nowy bieg na telefonie dostaje oznaczenie tylko za dystans, nigdy za tempo.
- Serie w szablonie: web 1–10, telefon 1–9.
- Edycja biegu bez czasu: web zamienia go w plan, telefon blokuje zapis.

##### 3. TYLKO NA TELEFONIE
- Zapis serii w trakcie treningu: przerwa z licznikiem, stoper, zwinięty pasek, klawiatura liczb (świadome, jest w notatkach).
- Porównanie objętości z poprzednim takim treningiem.
- Zmiana celów krokami na pustym koncie.

##### 4. ZGODNE
Rodzaje biegu, limit 0,1–100 km, tempo na żywo, wolne godziny, powody niezrobienia i przenoszenie z planu, samopoczucie, wzór kcal biegu, wydłużenie długiego biegu, „Cofnij” po usunięciu, puste konto, wykres 8 tygodni, lista i kalendarz, partie mięśni, 5 sposobów mierzenia, serie R/D/F, własne ćwiczenie.

##### 5. NIEPEWNE
- Trudność: w webie wymagana, na telefonie nie. To świadoma decyzja z notatek, ale bez oceny kcal siłowni liczą się jak dla średniej (MET 5).
- Import treningów: w webowych makietach Sportu go nie ma, jest tylko w cenniku. Nie jest to więc brak telefonu.
- Limitu szablonów w planie Free nie znalazłem ani w webie, ani na telefonie.

---

#### ODŻYWIANIE

##### 1. BRAKUJE na telefonie

**Wysokie**
- **Ekran bez zgody:** `w/CMNutrition.txt` i `w/CMNutritionClosed.txt`, „Odżywianie: potrzebna Twoja zgoda”. `m/MFood.txt` ma tylko tryby zwykły, `empty`, `pend` i `notime`.

**Średnie**
- **Brak wagi:** `w/CMNutrition.txt` (`noKg`), „Podaj wagę” i „Otwórz Ustawienia →”. Telefon nie mówi, co zrobić, gdy nie da się policzyć celów.
- **Uzupełnienie częściowo zapełnionego tygodnia:** `w/CMNutritionPlan.txt` (`canCopy`), „Uzupełnij z poprzedniego”. Telefon kopiuje tylko do całkiem pustego dnia albo tygodnia.

**Niskie**
- Starsze tygodnie: web bez limitu, telefon tylko jeden wstecz (`pvN: w <= -1`).
- „Makro tygodnia”: telefon pokazuje średnie kcal i białko, tylko dla bieżącego tygodnia, bez tłuszczu i węgli.
- Zakupy na dalszy tydzień (+2…+4) i informacja „bez planu: …”.
- Stan „Liczone z wyniku” po zrobionym treningu: telefon zawsze pisze „z planu na 16:00”.
- „Ostatnio dodane”, sortowanie przepisów po nazwie, tłuszczu i węglach, przejście „Zmień cele” (na telefonie samo zdanie).

##### 2. NIEZGODNE

**Średnie**
- **Usunięcie przepisu:** web usuwa też jego pozycje z planu i mówi ile (`w/CMNutritionRecipes.txt`, `del`, „z planu zniknęły…”). Telefon (`m/MFood.txt`, `rcD`) tylko oznacza przepis jako usunięty, więc posiłki i zakupy zostają. Pisze też „W Koszu: …”.
- **Usunięcie produktu:** web blokuje, gdy produkt jest w przepisie albo w planie, i wyjaśnia dlaczego. Telefon (`pdX`) sprawdza tylko przepisy, więc usunie produkt, który jest w planie.
- **Przenoszenie posiłku:** lista dni w arkuszu to zawsze dziś do +12, a plan sięga +4 tygodni. Posiłek z dalszego tygodnia nie ma na liście własnego dnia i nie da się go przenieść w obrębie tego tygodnia.

##### 3. TYLKO NA TELEFONIE
- Pole „Dział na liście zakupów” w produkcie (w webie go nie ma, warto zdecydować).
- Okres „Dziś” na liście zakupów i „Potrzebne do” pod pozycją.
- „Zostaw też w starym miejscu” zamiast „Duplikuj”.
- Ulubione na górze listy dodawania.

##### 4. ZGODNE
„Wczoraj” (Zjedzone/Pominięte) z „Cofnij”, 2400 kcal + trening, cele 130/70/310 g, brak godziny treningu, porcje 0,5–10, ilość 1–2000, miary, poprawianie do 7 dni, norma ±10%, plan do 4 tygodni w przód, okresy zakupów, „Mam w domu”, kopiowanie listy, szukanie po składnikach, limity przepisu i produktu (porcje 1–8, 1–600 min, 900 kcal/100 g, kcal a makro ±15%), duplikaty nazw, zjedzone bez zmian po edycji, nowy produkt w trakcie przepisu, pusty stan.

##### 5. NIEPEWNE
- Nie sprawdziłem, czy Kosz obejmuje przepisy. Od tego zależy, czy komunikat „W Koszu: …” jest prawdziwy.

---

**Nie sprawdzono:** czytałem wyciągi tekstowe, nie klikałem makiet i nie oglądałem zrzutów. Stron statystyk biegu na telefonie nie przeczytałem w całości, więc braki w statystykach warto potwierdzić okiem. Stanów wczytywania i błędu sieci osobno nie porównywałem.
**Ryzyko:** cztery pozycje „wysokie” dotyczą zgody albo poprawności i utraty danych, więc trzeba je naprawić przed pisaniem aplikacji na telefon.

### Pieniądze i Nauka

#### Pieniądze i Nauka: web a telefon


**Najważniejsze:**
- Na telefonie nie ma importu wyciągu ani importu subskrypcji.
- Nie da się ustawić długości lekcji, a telefon liczy każdą lekcję jako 30 min.
- Nie ma „Nie licz czasu”.
- Nie ma daty salda startowego.
- Opis odnowień w Kalendarzu jest sprzeczny z kalendarzem telefonu.
- Limity różnią się w dwóch miejscach: limit kategorii i cel tygodnia.

##### PIENIĄDZE

###### 1. BRAKUJE

**Wysokie**
- **Import wyciągu z banku (CSV)** – `w/CMMoney.txt` „Importuj wyciąg” i `w/CMMoneyImport.txt`.
  - Trzy kroki: Plik → Konto i kolumny → Podgląd. Limity to 1 MB i 2 000 wierszy.
  - Każdy wiersz ma kategorię albo przelew. Duplikaty są odznaczone z powodem, pominięte wiersze mają listę, na końcu jest „Saldo po imporcie” i „Popraw saldo”.
  - W `m/*.txt` słowa „wyciąg” i „CSV” są tylko w Stronach, a „wyciąg” także jako ćwiczenie w Sporcie. Notatki telefonu nie podają tego jako świadomej decyzji.

**Średnie**
- **Import subskrypcji z CSV** – `w/CMMoneySubs.txt` „Importuj z CSV”: mapowanie kolumn, pomijanie istniejących, podsumowanie, do 5 000 wierszy.
- **„Stan na dzień” przy nowym koncie albo koncie bez salda** – `w/CMMoney.txt` `askDay`, od 01.09 do dziś. Telefon zawsze liczy od dziś.
- **Przełącznik „Odnowienia na ekranie Dziś”** – `w/CMMoneySubs.txt` `todayOn`. `m/MToday.txt` pokazuje wiersz „Netflix odnawia się jutro”, ale nie znalazłem, gdzie go wyłączyć. `m/MSettings.txt` ma tylko przełącznik dla Kalendarza i powiadomienie.

**Niskie**
- Rodzaj subskrypcji „Inne” – `w/CMMoneySubs.txt` `CAT` (7 rodzajów), `m/MMoney.txt` `KR` (6).
- Ostrzeżenie „Sprzed salda startowego konta…” przy starszej transakcji – `w/CMMoney.txt` `oldT`.
- Porównanie z poprzednim miesiącem (± %) – `w/CMMoney.txt` `cmp`.
- „Największy wydatek” w zamkniętym miesiącu – `w/CMMoney.txt`. Telefon ma tam „Stałe płatności”.
- Przychód „Inne” – `w/CMMoney.txt` `CM.other`. Telefon ma jeden rodzaj przychodu.
- Zmiana Wydatek ↔ Przychód przy edycji – `w/CMMoney.txt` `kinds`. Telefon ukrywa wybór (`fKi: !f.id`).
- Informacja po usunięciu wydatku z wyjazdu, że w wyjeździe znów jest do opłacenia – `w/CMMoney.txt` `del`.
- Wyszukiwarka subskrypcji – `w/CMMoneySubs.txt` „Szukaj subskrypcji”.
- Podróże na wykresie dziennym. Web wlicza je do dnia i pokazuje w legendzie, telefon pokazuje tylko „Podróże poza limitem”.

###### 2. NIEZGODNE
- **Dzień odnowienia w Kalendarzu (średnie, sprzeczność w samym telefonie).**
  - Web: „w dniu płatności”, a przypomnienie dzień wcześniej (`w/CMMoneySubs.txt` `calHint`).
  - `m/MMoney.txt`: przełącznik „Odnowienia w Kalendarzu dzień przed płatnością”.
  - `m/MCalendar.txt` pokazuje Netflix 18., czyli w dniu płatności, zgodnie z webem. Do poprawy jest tylko tekst w `MMoney`.
- **Najmniejszy limit kategorii (średnie).** Web od 10 zł (`w/CMMoney.txt` „Podaj kwotę od 10 zł”), telefon od 1 zł (`m/MMoney.txt` „Limit to co najmniej 1 zł.”). Web zaokrągla też do pełnych złotych, telefon do groszy (niskie).
- **Data następnego odnowienia (niskie).** Web bez górnej granicy, telefon do 366 dni.
- **Płatność za wyjazd (niskie).** Web otwiera wyjazd, telefon kategorię Podróże.
- **Pusty stan płatności (niskie).** Web wspomina odnowienia i wyjazdy, telefon tylko odnowienia.

Różnice, których nie liczę jako błędy:
- Opis transakcji jest na telefonie opcjonalny.
- Subskrypcja usuwa się od razu z „Cofnij”. Web najpierw pyta i proponuje „Wstrzymaj”.

###### 3. TYLKO NA TELEFONIE
- szukanie transakcji we wszystkich miesiącach
- historia kategorii z trzech miesięcy
- suma dnia na liście transakcji
- przyszłe odnowienia na wykresie
- pusty ekran z trzema startami
- „Pokaż w Kalendarzu” przy subskrypcji
- usuwanie korekty salda
- informacja, że rhytm nie anuluje subskrypcji u dostawcy

###### 4. ZGODNE
„Zostało do wydania” i tempo, poprzednie miesiące, przelewy (salda przed i po, ostrzeżenie poniżej zera, poza budżetem), konta (typy, domyślne, korekta, archiwum, usuwanie), kategorie z przeniesieniem przy usuwaniu, edycja, duplikat i usunięcie z „Cofnij”, stałe płatności, wstrzymanie i wznowienie subskrypcji.

##### NAUKA

###### 1. BRAKUJE

**Wysokie**
- **„Długość lekcji” przy dodawaniu i edycji kursu** – `w/CMLearnCourses.txt` „Podaj od 5 do 480 minut.”, domyślnie 30. W `m/MLearn.txt` nowy kurs ma na stałe 30 min, a edycja nie ma tego pola. Czasu nauki nie da się więc poprawić.

**Średnie**
- **„Nie licz czasu” po ukończeniu kilku lekcji naraz**, z komunikatem o ich liczbie i doliczonym czasie – `w/CMLearnCourses.txt` `noTime`, `ntq`. Telefon zawsze dolicza czas i podaje tylko ostatnią lekcję.

**Niskie**
- **Notatka po skończeniu książki** – `w/CMLearnBooks.txt` `D.note`: pole jest też w edycji i przy dodawaniu książki od razu jako przeczytanej. Na telefonie notatkę wpisuje się tylko w oknie „Skończona!”. Potem jest do odczytu.
- **Lista „Certyfikaty”** – `w/CMLearnCourses.txt` `certs`. Telefon ma tylko filtr „Ukończone”.
- **Blokada 500 lekcji przy „Dodaj lekcję”** – `w/CMLearnCourses.txt` „Kurs może mieć najwyżej 500 lekcji.”. `m/MLearn.txt` `aL` tego nie sprawdza. Tworzenie kursu i wklejanie listy limit mają.
- **Limit 40 znaków nazwy gatunku** – `w/CMLearnBooks.txt` `maxlength="40"`. Telefon go nie ma.
- **Plansza „bez nawyku czytania”** – web ma CMLearnCoursesNoRead. W `m/MLearn.txt` tryb `noread` istnieje, ale nie ma planszy.

###### 2. NIEZGODNE
- **Czas lekcji (wysokie, ta sama przyczyna co brak pola).** Web liczy długość danego kursu. Telefon liczy każdą lekcję jako 30 min („Lekcja liczy się jako 30 min”), choć jego własne karty kursów pokazują ok. 20, 45 i 60 min.
- **Cel tygodnia (średnie).** Web 1–40 h (`goalUp`: `Math.min(40…)`), telefon 1–20 h (`wgU`: `Math.min(20…)`).
- **Platforma kursu (niskie).** Web bierze inicjały i kolor z platformy, telefon ma je osobno i nie zmienia ich razem z platformą. Kurs Framer ma platformę „Framer Academy”, której nie ma na liście wyboru telefonu.
- **„Dodaj nawyk” czytania (niskie).** Web otwiera wypełnione okno, telefon dodaje nawyk od razu.
- **Najwięcej stron książki (niskie).** Web 4 999 (`pg < 5000`), telefon 5 000.

###### 3. TYLKO NA TELEFONIE
- zmiana liczby lekcji i statusu w edycji kursu
- szukanie kursu we wszystkich statusach naraz
- pusty ekran z celem tygodnia
- skróty +25 i +50 stron
- po ostatniej stronie od razu okno oceny

###### 4. ZGODNE
- **Kursy:** ukończenie i cofnięcie lekcji, nazwy i wklejanie listy, terminy z opcjonalną godziną, bloki nauki (zajęta godzina, północ), usuwanie z „Cofnij”.
- **Książki:** statusy, oceny, data skończenia, sortowanie.
- **Wyzwanie:** cel 1–60, tempo, miesiące, strony.
- **Gatunki:** kolor, duplikat, nazwa „Bez gatunku” zajęta, usuwanie, uzupełnianie.

##### 5. NIEPEWNE / NIESPRAWDZONE
- Porównywałem treść i logikę plików tekstowych. Makiet nie klikałem i nie oglądałem zrzutów.
- Plansz „konto bez dostępu” i „limit planu” dla tych modułów nie ma na listach plansz ani na webie, ani na telefonie. Obsługi limitu w Modułach nie sprawdzałem.
- Stanów wczytywania i błędu sieci nie sprawdzałem osobno.
- Małych webowych plansz CMLearn* (samych parametrów) nie otwierałem pojedynczo. Znam je z listy plansz i głównych komponentów.

Ryzyko: wagi to moja ocena. Import wyciągu może być celowo tylko na komputerze, ale wtedy brakuje o tym zdania w notatkach telefonu.

### Projekty i Podróże

#### Projekty i Podróże: makiety telefonu względem webowych


**Najważniejsze:**
1. Podróże: brak podpisu źródła map. Dotyczy całego telefonu.
2. Podróże: nie da się ustawić noclegu wyjazdu ani sposobu dojazdu.
3. Podróże: lot z nowej rezerwacji nie trafia do planu dnia.
4. Podróże: dopłata przez „Edytuj” dostaje starą datę.
5. Projekty: planowanego i wstrzymanego nie da się zakończyć, a żadnego nie da się cofnąć do planowanych.

**Czego nie ma także w makietach webowych** (więc to nie braki telefonu):
- W Projektach: podzadania, zależności między zadaniami, pliki i linki poza polem „repozytorium”.
- W Podróżach: załączniki do rezerwacji, inne waluty (tylko zł), rozliczanie kosztów między osobami. Jest tylko cena „za osobę / za grupę”.
- Drobna niespójność w samym webie: `w/CMSettings.txt` wspomina o „plikach rezerwacji”, a `w/CMTrip.txt` ich nie ma.

---

#### PROJEKTY (`m/MProjects.txt`)

##### 1. BRAKUJE

**Średnie**
- **Zakończenie projektu planowanego lub wstrzymanego.** Web: menu w `w/CMProjects.txt`, „Zakończ projekt” (`actsOf`). Telefon pokazuje „Zakończ” i „Wstrzymaj” tylko dla projektu w toku (`T0x`).
- **Przeniesienie projektu do planowanych.** Web: `w/CMProject.txt`, `STATES` i „do planowanych?”. Telefon wybiera stan tylko przy dodawaniu („Na później / Zaczynam teraz”), a edycja nie ma tego pola.
- **„Bez kamienia” w oknie zadania.** Web: `w/CMProject.txt`, „Bez kamienia” (`hasMs`). Lista na telefonie zna taką grupę, ale w arkuszu (`tMs`) są same kamienie, więc zadania nie da się odpiąć.
- **Dowolna długość bloku.** Web: godziny od–do, „co najmniej 15 minut” (`w/CMProject.txt`). Telefon: tylko 1 h, 1,5 h, 2 h albo 3 h (`bL`).
- **„Dziennik” zmian projektu.** Web: `w/CMProject.txt`, „Dziennik” (`hpD`).

**Niskie**
- Czas z 6 tygodni i lista „Zrobione w tym tygodniu” (`w/CMProject.txt`). Telefon ma tylko bieżący tydzień.
- Bloki projektu, który nie jest w toku. Na telefonie sekcja bloków znika (`bB: wip`), więc bloków zostawionych po wstrzymaniu nie widać w projekcie.
- Data „od” kamienia. Telefon ma tylko datę końcową.
- „Wyczyść start” (projekt bez daty startu). Telefon pozwala wyczyścić tylko termin.
- Sortowanie po terminie. Na telefonie jest stałe, według kondycji.
- Kamienie i terminy projektów w liście najbliższych terminów. Telefon pokazuje tylko zadania do 7 dni.
- W edycji: informacja o pojedynczych blokach poza stałymi („Dodatkowo do pojedynczych bloków…”).

##### 2. NIEZGODNE (wszystkie niskie)

| Co | Web | Telefon |
|---|---|---|
| Plan czasu | 1–40 h | od 0 h („bez planu”) |
| Nazwa obszaru | maks. 30 znaków, zakaz „Wszystkie” | sprawdza tylko powtórzenie, bez limitu znaków |
| Repozytorium | „bez spacji” | brak walidacji |
| Termin równy dacie startu | dozwolony | termin musi być późniejszy |
| Kamień po terminie projektu, w edycji | wolno, oś się wydłuża | blokuje zapis (`stray`) |
| Obszar nowego projektu | z filtra albo ostatnio dodany | zawsze „Własne” lub pierwszy (`pr0`) |
| Projekt po terminie | nie proponuje terminów | szuka godzin, a podpis arkusza mówi „po 2 h przed” datą, która minęła |
| Oddany projekt | edycja ukrywa stałe bloki, można dodać zadanie | edycja pokazuje stałe godziny, „Dodaj zadanie” znika |
| Okno wstrzymania | mówi, że stały blok wróci po wznowieniu | nie mówi |
| Blok w oknie zadania | tylko nowy blok | istniejący albo nowy; w webie to decyzja otwarta (P1) |

##### 3. TYLKO NA TELEFONIE
- Przypięcie zadania do istniejącego bloku.
- Edycja i usuwanie bloku oraz wybór jego zadań wprost w projekcie.
- „Trzeba X na tydzień” przy tempie.
- Odczyt wykresu palcem.
- Szukanie we wszystkich stanach naraz.

##### 4. ZGODNE
Kondycja i prognoza (14 dni, 3 dni zapasu, pierwszy tydzień bez oceny), wykres spalania, wstrzymanie i wznowienie, zakończenie z pominiętymi lub zrobionymi zadaniami, bloki zostaw/usuń, przywrócenie oddanego, usuwanie projektu, podpowiedź zakończenia po ostatnim zadaniu, obszary z przeniesieniem projektów, usuwanie tylko pustego kamienia, filtr kamienia, pola zadania (status, priorytet, termin, notatka), stałe bloki z ostrzeżeniem o zajętej godzinie, plan ratunkowy po 2 h, oś czasu, stan pusty, „Cofnij”.

##### 5. NIEPEWNE
- **Limit planu Free.** Obie makiety Ustawień podają 8 aktywnych projektów (8 z 8), ale stanu „limit osiągnięty” nie ma ani w `w/CMProjects.txt`, ani w `m/MProjects.txt`. To wspólna luka, do decyzji.
- Stanów błędu i wczytywania nie ma w żadnej z tych makiet.

---

#### PODRÓŻE (`m/MTravel.txt`)

##### 1. BRAKUJE

**Wysokie (prawo)**
- **Podpis źródła map.** Web: `w/CMTravel.txt` i `w/CMTrip.txt`, „© OpenStreetMap”, „© OpenMapTiles”, „OpenFreeMap”. Szukałem we wszystkich plikach `m/*.txt` i pełnych plikach HTML telefonu: zero wyników, a notatki telefonu o tym nie wspominają. Jeśli mapy na telefonie będą z tego samego źródła, podpis jest wymagany licencją.

**Średnie**
- **Nocleg wyjazdu (nazwa i adres).** Web: `w/CMTrip.txt`, „Adres noclegu” (okno „Edytuj wyjazd”). Telefon liczy od noclegu odległości i sortuje według niego miejsca (`st`), ale nie da się go ustawić. Dodanie rezerwacji noclegu też go nie ustawia. Nowy wyjazd nigdy nie ma tego punktu.
- **Sposób dojazdu między punktami.** Web: „Zmień sposób” (`legM`), Pieszo / Samochodem / W linii prostej, z czasem, a na mapie przełącznik dla dnia lub całego wyjazdu. Telefon pokazuje tylko tekst i kilometry, bez czasu i bez zmiany.
- **„Szczegóły” rezerwacji** (adres, numer lotu, bagaż). Web: `w/CMTrip.txt`, „np. adres, numer lotu, bagaż”. Telefon je wyświetla, ale nie da się ich wpisać ani zmienić. Dotyczy to też numeru lotu.
- **Skutek przełącznika „W Pieniądzach”.** Web: „zapłacone … zniknie z Pieniędzy i sald kont” albo „dojdzie” (`monT`). Telefon ma stały opis, choć zmienia to salda.
- **Wyjazd na ekranie „Dziś”.** Web: `w/CMTodayTrip.txt`, `w/CMTodayTripSoon.txt` oraz dymek „Od 7 dni przed wyjazdem jest też na Dziś” w `w/CMTrip.txt`. W `m/MToday.txt` nie ma nic o wyjeździe i nie ma takiej planszy. Do sprawdzenia razem z zakresem „Dziś”.

**Niskie**
- Zmiana szablonu, gdy lista już istnieje (web zostawia własne i odhaczone rzeczy). Telefon daje szablony tylko przy nowym wyjeździe i pustej liście.
- Kraj, trasa i kolor w edycji. Kraj i kod telefon bierze z bazy miast, więc przy nieznanym mieście kraj zostaje pusty.
- Mapa całej trasy wyjazdu. Telefon ma tylko mapę jednego dnia, a mapy są nieruchome: bez przybliżania i bez dotykania znaczników.
- Wybór miejsca: grupa „W tym wyjeździe” z noclegiem na górze, „szukaj dokładniej”, „Szukam…”. Noclegu nie da się wskazać z listy.
- „Zabierz na wyjazd”: „3 zadania do zrobienia” przy pomijanym bloku oraz zdania „Zapamiętamy wybór” i „Nawyki zostają zawsze”.
- Godziny zameldowania w rezerwacji noclegu. Zapis na telefonie zawsze je czyści (`tm: bed ? null`), więc edycja skasowałaby godziny wpisane w webie.
- Okienko „Szablony pakowania”, rok w 12 miesiącach, najdalszy wyjazd i liczba krajów.
- Przejście do Kalendarza z wyjazdu („Pokaż w Kalendarzu”). Telefon ma własną listę wpisów.

##### 2. NIEZGODNE

**Średnie**
- **Loty w planie dnia.** Web dokłada je z rezerwacji i liczy taki dzień jako zaplanowany (`flights`, `busy`). Na telefonie loty Lizbony to punkty wpisane na sztywno, a rezerwacja lotu nie zmienia planu. Nowy lot nie pojawi się w dniu, a dzień zostanie „bez planu”.
- **Data dopłaty.** Gdy w edycji zmienisz „Zaliczka” na „Opłacona”, web ustawia dzisiejszą datę. Telefon zostawia datę zaliczki (`bkF`, `pyM`), więc reszta zapisze się w Pieniądzach ze starą datą, jeśli jej ręcznie nie poprawisz. Przycisk „Oznacz jako opłacone” działa dobrze.

**Niskie**
- Budżet: web 1–100 000 zł, telefon bez górnej granicy.
- Punkt bez godziny „od”: web blokuje „do” i Kalendarz („potrzebna godzina startu”). Telefon pozwala zapisać samo „do” i włączyć Kalendarz, pokazując „00:00–01:00”, a blok i tak nie powstaje.
- Lot: na telefonie godzina wylotu jest obowiązkowa, w webie nie. Telefon nie sprawdza, czy powrót tego samego dnia jest po wylocie ani czy lądowanie różni się od wylotu.
- Płatność „Później”: telefon podpisuje termin „Reszta do”, web „Termin płatności”. W formularzu telefonu nie ma też informacji o przypomnieniu dzień przed terminem.
- „Zabierz na wyjazd” znika na telefonie po wyłączeniu Kalendarza, w webie zostaje.
- Usunięcie wyjazdu: telefon nie mówi, że pominięte stałe bloki wrócą ani o ile wzrosną salda.

##### 3. TYLKO NA TELEFONIE
- Wspólna lista „Do zrobienia” ze wszystkich wyjazdów.
- Plan na dziś i „Dodaj wydatek” w trakcie wyjazdu.
- Edycja wydatku i wybór konta.
- Wybór konta przy „Oznacz jako opłacone”.
- Ostrzeżenie o dwóch punktach o tej samej porze.
- Usuwanie rzeczy z listy pakowania oraz grupy Apteczka i Inne.
- Koszt na osobę i na dzień.
- Historia wpłat w rezerwacji.
- Lista wpisów wyjazdu w Kalendarzu.

##### 4. ZGODNE
Dodawanie wyjazdu (cel, daty, maks. 30 nocy, 1–20 osób, budżet, szablon), pomijanie stałych bloków, blok jednorazowy zostaw/przenieś/usuń, potwierdzenie skrócenia, ostrzeżenie o rezerwacjach poza terminem, punkty planu (dzień, godziny, koszt, miejsce, Kalendarz, przeniesienie na inny dzień), punkt bez miejsca, wskazanie miejsca na mapie, czas lokalny, rezerwacje (4 rodzaje, lot powrotny, kod z kopiowaniem, cena za osobę lub całość), zaliczka większa od zera i mniejsza od ceny, zwrot do wpłaconej kwoty na wybrane konto, usunięcie opłaconej rezerwacji z pytaniem o zapłatę, budżet i przekroczenie, inne wydatki, pakowanie z „Odznacz wszystko”, usunięcie wyjazdu z pytaniem o zapłaty i Koszem na 30 dni, stan pusty, brak nadchodzących, „Cofnij”. Kwoty Lizbony, Tatr i Gdańska zgadzają się z webem.

##### 5. NIEPEWNE
- **Limit planu Free.** Obie makiety Ustawień podają 3 zaplanowane podróże, ale stanu „limit osiągnięty” nie ma ani w webie, ani na telefonie. Wspólna luka, do decyzji.
- Mapa dnia na telefonie działa tylko dla Lizbony (`t.id === 'lis'`). Uznałem to za uproszczenie makiety.
- Brak zgody na dane zdrowotne nie dotyczy tych modułów. Stanów błędu i wczytywania nie ma w żadnej z tych makiet, poza „Szukam…” w webowym wyborze miejsca.

---
Pominięte: porównanie wizualne i klikanie makiet. Kosz, Pieniądze, Kalendarz i „Dziś” na telefonie sprawdziłem tylko wyszukiwaniem słów, nie czytałem ich w całości.

### Strony

#### Strony (edytor i bazy danych): telefon a web


**Najpilniejsze: usunięcie opcji w kolumnie na telefonie po cichu zmienia dane (2.1).**

##### 1. BRAKUJE

**Średnie**
1. **Podsumowanie pod kolumną (Nic / Suma / Średnia).** CMDatabase: „Podsumowanie pod kolumną”. Telefon ma stały wiersz „Razem” i sumuje tylko kwoty.
2. **Zmiana układu istniejącego widoku.** CMDatabase: „Układ” w ustawieniach widoku. Na telefonie układ wybiera się tylko w „Nowy widok”.
3. **Grupowanie według dowolnej kolumny.** CMDatabase: „Ukryj puste”, `GP:`. W webie działa też dla daty, liczby, pola wyboru, oceny i tekstu, z ukrywaniem, kolejnością i zwijaniem grup oraz „Nowy wiersz w grupie”. Telefon grupuje tylko po Statusie i Wyborze, bez tych opcji.
4. **Kolumna dodawana razem z widokiem.** CMDatabase: „bo ten widok”. Web dodaje Status dla Tablicy i Datę dla Kalendarza. Telefon w takiej sytuacji pokazuje Tabelę (`y === 'board' && !bC`).
5. **Kolejność wierszy i zamiana na podwiersz albo zwykły wiersz.** CMDatabase: „Zmień w zwykły”. Telefon ma „Przenieś wyżej/niżej” tylko dla bloków.
6. **Zaznaczone wiersze: „Duplikuj” i eksport samych zaznaczonych.** CMDatabase: `blkDup`, `blkExp`. Telefon ma tylko status i usuwanie, a eksportuje całą bazę.
7. **Zdjęcie w treści.** CMEditor: „Podpis zdjęcia”, „Powiększ zdjęcie”, „Pobierz zdjęcie”, „a limit to 5 MB”. Na telefonie nie ma edycji podpisu, powiększenia, pobrania, limitu ani błędów pliku. Po wyborze widać samą nazwę `IMG_2041.jpg`.
8. **Ikony.** CMIconPicker: zakładki „Ikony” (rysunkowe w 6 kolorach) i „Własna” (PNG, JPG, WebP, SVG do 1 MB) oraz „Ostatnie”. Telefon ma tylko emoji. Nie zmienia też ikony wyróżnienia (CMEditor: „Zmień ikonę wyróżnienia”), stale jest 💡.

**Średnie/niskie**
9. **Usunięcie linku z tekstu i „Wyczyść formatowanie”.** CMEditor: `unlink`, „Wyczyść formatowanie”. Na telefonie przycisk „Link” zawsze otwiera wstawianie, więc wstawionego linku nie da się zdjąć.
10. **Kalendarz bazy.** CMDatabase: „Kolumna z datą”. Telefon nie daje wyboru kolumny, gdy dat jest kilka, ani dodania wiersza w wybranym dniu. Arkusz nowego wiersza nie ma pola daty. Nie ma też informacji o wierszach bez daty.
11. **Filtry.** CMDatabase: „wypełnione”, „w ciągu … dni”. Obu warunków brakuje w `OPS` telefonu. Istniejący warunek można tylko usunąć, nie zmienić.
12. **Szablony „Kontakty” i „Pomysły”.** Web ma 6 szablonów, telefon 4.
13. **Seriale: „+1 odcinek” i „Koniec sezonu”.** CMDatabase: „Koniec sezonu”. Szablon „Filmy i seriale” na telefonie jest, tych akcji nie ma.
14. **Import CSV.** CMDatabase: „wybrana dwa razy”, „Nie pasuje do typu”. Telefon nie ostrzega przed tym samym celem dla dwóch kolumn ani przed wartościami, które się nie wczytają. Nie ma „Zmień plik”.
15. **Kolejność stron na liście.** CMPage: przenoszenie w górę i w dół w menu strony.

**Niskie**
16. Zaznaczanie kilku bloków naraz (CMEditor: `nBl`), „Pokaż tytuł bazy”, poprzedni/następny wiersz, stan „Zapisuję…” (CMPage), liczba wierszy przy opcji kolumny.

##### 2. NIEZGODNE

1. **WYSOKIE: usunięcie opcji Wyboru lub Statusu.**
   - Web (CMDatabase: „Usunięta opcja była w”) ostrzega, ile pól będzie pustych, i je czyści.
   - Telefon nie ostrzega, bo `lost` liczy się tylko przy zmianie typu.
   - Do tego zamienia wartości. Usunięcie skraca listę (`f.op.filter((_, j) => j !== i)`), a zapis bierze nową opcję po starym numerze (`f.op[j]` w `cv`). Wiersze usuniętej opcji i wszystkich po niej dostają więc następną opcję z listy, a wiersze ostatniej zostają puste.
2. **Średnie: zmiana typu kolumny.** Web zachowuje pasujące wartości (np. tekst na datę, link, ocenę) i przy zmianie na Wybór lub Status tworzy opcje z istniejących wartości. Telefon przy linku, dacie, ocenie i polu wyboru czyści wszystko, a opcje zaczynają się puste. Uprzedza o liczbie pustych pól.
3. **Średnie: duplikat wiersza.** Web kopiuje też podwiersze i wstawia kopię pod oryginałem. Telefon kopiuje sam wiersz na koniec listy (`D.rows.concat`).
4. **Średnie/niskie: duplikowanie bazy w treści strony.** Web to robi (CMEditor: `_dup` kopiuje `store`). Telefon odmawia: „Bazę zduplikujesz razem ze stroną”.
5. **Średnie/niskie: filtr a podwiersze.** Web pokazuje wszystkie podwiersze pasującego wiersza, a gdy pasuje tylko podwiersz, sumuje tylko pasujące. Telefon pokazuje tylko pasujące podwiersze, a sumę bierze z całego wiersza nadrzędnego.
6. **Średnie/niskie: kolory statusu.** Web ma stałe kolory: Do zrobienia szare, W trakcie żółte, Gotowe zielone (`dn` w `pal`). Telefon koloruje według kolejności, więc przy tej kolejności „Do zrobienia” jest zielone, a „Gotowe” szare.
7. **Niskie/średnie: zmiana statusu zaznaczonych.** W webie zaznaczenie wiersza nadrzędnego obejmuje podwiersze, na telefonie nie.
8. **Niskie: usunięcie bazy lub podstrony z treści.** Web mówi, że jest w Koszu (CMEditor: „Usunięto bazę danych, jest w Koszu”). Telefon zawsze pisze „Usunięto blok”.
9. **Niskie: usunięcie strony z listy.** Web pyta i uprzedza o skutkach (CMPage: `RM`). Telefon usuwa od razu, z „Cofnij”.
10. **Niskie: nowy wiersz.** Web przejmuje wartość z filtra widoku i pozwala na brak nazwy. Telefon wymaga nazwy i nie przejmuje wartości, więc nowy wiersz może od razu zniknąć z filtrowanego widoku.
11. **Niskie: nowa kolumna Status.** Web podpowiada trzy opcje, telefon daje puste pola.
12. **Niskie: szablon zakupów.** Web: „Lista zakupów” (Rzecz, Sklep, Kwota, Kupione). Telefon: „Zakupy” (rzecz, status, cena, zebrane, termin).
13. **Niskie: teksty i stany.**
    - „Bez statusu/Bez wyboru” w webie, „Bez wartości” na telefonie.
    - Pusty wynik filtra na Tablicy: web pisze „Żaden wiersz nie pasuje.”, telefon nic.
    - Kwota 0: web pisze „za darmo”, telefon nie.
    - „Pełne wypełnienie”: web wymaga liczby większej od zera, telefon tego nie sprawdza.
14. **Niskie: listy.** Enter w rozwiniętej liście zwijanej tworzy w webie blok w środku, na telefonie kolejną listę obok. Wcięcia: web do 4 poziomów, telefon do 3.

##### 3. TYLKO NA TELEFONIE
- Wyszukiwarka stron, także w treści i wierszach.
- Podpis strony na liście (liczba wierszy, ile do zrobienia).
- Ekran limitu Free i licznik „X z 3 baz danych”.
- Lista wierszy pod kalendarzem z „Najbliższy termin”.
- Grupowanie w widoku Lista.
- Arkusz nowego wiersza z wyborem statusu i kategorii.

##### 4. ZGODNE
- **Edytor:** 11 bloków tekstowych, podstrona, separator, link z podglądem, 8 kolorów tekstu i tła, B/I/U/S/kod, wstawianie linku, zamiana typu, duplikowanie zwykłego bloku, link do bloku, wcięcia, usuwanie z „Cofnij”.
- **Strona:** 5 okładek, „Zacznij od”, ulubione, duplikowanie strony, przeniesienie do Kosza.
- **Baza:** 5 widoków (dodaj, zmień nazwę, duplikuj, usuń), 8 typów kolumn, 5 formatów liczb, pasek i pierścień, „Pokaż w Kalendarzu”, ukrywanie kolumn, sortowanie, pozostałe warunki filtra, szukanie, podwiersze i ich suma, import CSV z pomijaniem powtórzonych, eksport całej bazy.
- **Limit planu:** 3 bazy w Free po obu stronach (`w/CMSettings.txt`, `m/MSettings.txt`).
- **Formuły i relacje:** celowo nie ma ich w webie, więc to nie brak.
- **Podstrona w treści wiersza:** oba komponenty odmawiają.

##### 5. NIEPEWNE
- **Baza w treści wiersza:** telefon odmawia. Makieta webu też jej nie ma, ale komentarz w `w/CMRowEditor.txt` mówi, że w aplikacji „/” działa tam tak samo. Trzeba rozstrzygnąć.
- **Kosz:** po obu stronach potwierdziłem tylko wiersze baz. Nie sprawdziłem, czy da się z niego przywrócić całą stronę albo bazę.
- **Zdjęcie na telefonie:** może być tylko uproszczeniem makiety, ale notatki telefonu tego nie mówią.

Pominięte: nie klikałem makiet, a plansz MPag* nie czytałem w całości, sprawdziłem tylko ich wywołania. Ryzyko: wnioski o zachowaniu, zwłaszcza 2.1, wynikają z kodu, więc przed poprawką warto kliknąć raz usunięcie środkowej opcji.
