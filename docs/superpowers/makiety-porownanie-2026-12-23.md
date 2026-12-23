# Porównanie makiet z aplikacją, 2026-12-23

Porównane 224 pliki z `docs/design/mockups` z kodem `main` (`1e9a8a72`). Makiety czytane razem ze skryptem, aplikacja tylko z kodu: kolory, odstępy i ucinanie tekstu nie są sprawdzone. Numery linii bywają przybliżone, przed poprawką szukaj po cytacie.

**Stan po poprawkach (23.12):** makiety i kanwa poprawione według tej listy, z siedmioma nowymi planszami. Trzy decyzje poniżej przyjęte według rekomendacji: makiety pokazują stan dzisiejszy (plansze planów Pro i Ultra z dopiskiem „stan po uruchomieniu płatności”), zdanie o kontakcie jest też w aplikacji, „zaktualizuj szablon” domyślnie wyłączony. Trzy pozycje „Do poprawy w aplikacji” też są poprawione.

**Świadome uproszczenia makiet:**
- Sport: strzałki miesięcy w historii nic nie robią, a poprawiony bieg w statystykach nie zmienia tabeli.
- Pieniądze: daty tylko od 01.09.2026, bo tam zaczynają się przykładowe dane.
- Strony: import z CSV nie tworzy nowych opcji, strony nie da się przeciągnąć między sekcjami paska.
- Podróże: odległości i czasy dojazdu są szacowane.
- Hasła: „bez łatwych wzorów” sprawdza prosta reguła.
- Powiadomienia: panel pokazuje 15 z 18 rodzajów.
- Nowe konto: po pierwszym bloku zostaje prosta lista.
- Stany z części „bez planszy”, poza siedmioma dorobionymi, nadal nie mają plansz.

**Uwaga na pewność:** listę zebrało pięć osobnych przeglądów. Z najważniejszych pozycji sprawdzonych drugi raz dwie były fałszywe i są usunięte (brak „Cofnij” w Projektach, plakietka „co tydzień” w Kalendarzu). Każdą pozycję potwierdź w kodzie przed zmianą makiety.

**Już rozstrzygnięte w dzienniku, do poprawy jest makieta:**
- Sejf pokazuje PBKDF2 (13.12, 16.12), bo tego naprawdę używa.
- Bez „Godziny siatki” w Ustawieniach (11.12, 16.12), siatka pokazuje całą dobę.
- Ekran błędu bez „Statusu usług” (22.12).
- Okno zadania w Projektach ma „Bez kamienia” i przełącznik nowego bloku zamiast listy istniejących (21.12).

**Decyzje (rozstrzygnięte 23.12, patrz wyżej):**
- Czy makiety pokazują rzeczy zaplanowane na później: płatności, faktury i anulowanie planu, e-mail jako kanał powiadomień.
- Zdanie „Odpowiadamy z kontakt@rhytm.pl” w oknie opinii: aplikacja go nie ma, bo skrzynki wtedy nie było.
- Domyślny stan „zaktualizuj szablon” po treningu: makieta włączony, aplikacja wyłączony.

**Do poprawy w aplikacji (zrobione 23.12):**
- Wynik biegu z przyszłą datą otwiera okno „Edytuj bieg” zamiast okna wyniku (`sport-view.tsx`, `run-dialog.tsx`).
- Przy limicie modułów Free okno radzi „ukończ, zarchiwizuj albo usuń”, a moduł można tylko usunąć z konta (`limit-dialog.tsx`).
- Formy męskie: „zapisałeś”, „zdążyłeś” (`server-error.tsx:115`), „Nie dostałeś” (`resend-form.tsx:59`).

## Dziś, moduły w menu, asystent

Ścieżki względem ``: makiety w `docs/design/mockups/` (bez końcówki `.dc.html`), aplikacja w `src/`. Skrót „TF” = CMTodayFlow. Gdzie przy pliku aplikacji nie ma numeru linii, tekst był czytany w tym pliku, ale nie mam zapisanego numeru.

#### 1. Różnice

##### Dziś
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| TF, TripSoon | podpowiedź „Czas w blokach”: wiersz `Średnio dziennie (4 tyg.)` (TF:1477, 1484) | tylko Zrobione / W planie / Do potwierdzenia (features/today/readouts.tsx:99–101) | drobna | makieta albo dodać wiersz |
| CMTodayTrip* | podpowiedź „Nawyki na dziś”: jeden wiersz `Zostały` (TF:1485) | `Zrobione` + każdy pozostały nawyk z godziną albo „bez godziny” (readouts.tsx:123–124) | drobna | makieta |
| CMTodayTripFly | sen: `krócej przez wylot` (TF:1486) | zawsze `… min poniżej celu` (readouts.tsx:138, flow-model.ts:179) | drobna | makieta |
| TF | pasek dnia: tylko bloki i plany wyjazdu (TF:1318–1323) | także szare odcinki snu `#d9dfe9` (day-flow.tsx:314) | drobna | makieta |
| TF | nawyk połączony z blokiem ma własny wiersz `nawyk · odhaczy go blok „Czytanie”` (TF:1300) | bez własnego wiersza (flow-model.ts:222–226); jest w rozwiniętym bloku (day-flow.tsx:646, 753) | średnia | makieta |
| CMTodayEnded | zakończenie bloku: `Dołącz do następnego biegu` (TF:1336) | `Dołącz do następnego bloku`; zawsze widoczne, bez celu wyłączone z „Brak następnego bloku tej kategorii”. Przy przenoszeniu na jutro: „Jutro nie ma bloku tej kategorii” (finish-dialog.tsx:73–79) | średnia | makieta |
| TF, dymek „Przenieś” | powody `Najlepsza pora: 92% bloków zrobionych`, `Wolne · później niż teraz`, `Wolne rano`; etykieta `Jutro · 7:30–…` (TF:1267–1269) | `start 10–13: kończysz 92% bloków`, `ta sama pora`, `pierwsze wolne …`, `najdłuższy wolny czas w tym tygodniu`; etykieta z dniem i datą (slots-model.ts:124–155) | średnia | makieta |
| CMMoveBlock, CMDaySummary | powody `od razu po wykładzie…`, `między „Nauką C#” a „Sprzątaniem”`, `przed siłownią`, `wolny wieczór` (TF:1363–1371) | aplikacja nigdy ich nie tworzy (slots-model.ts:124–155) | średnia | makieta |
| CMMoveBlock | „Co przenieść?” przy każdym bloku z zadaniami (TF:1400) | tylko gdy zrobiona jest część zadań (move-dialog.tsx:62, 173) | drobna | makieta |
| CMDaySummary | dopiski `z Kalendarza Google`, `nawyk „Czytanie 20 min” odhaczony` (TF:1379), `zrobiony — wykład z planu zajęć` (TF:1374) | tylko postęp, np. `0/1 nawyków` (day-summary-dialog.tsx:94–97, 159), i `zrobiony — blok bez zadań` (status-model.ts:133) | średnia | makieta |
| CMDaySummary | najpierw blok z wczoraj (TF:1422) | najpierw dzisiejsze (status-model.ts:110) | drobna | do decyzji |
| TF, Wniosek | przycisk `Przenieś naukę na czwartek, 12:00` (TF:1458); okno otwiera się na 1. propozycji (TF:1457) | `Przenieś na czwartek, 12:00` (today-panels.tsx:106); okno otwiera się na „Własny termin” (move-dialog.tsx:66, today-view.tsx:935) | drobna | makieta |
| TF, baner wieczorny | `3 bloki i 2 posiłki czekają na decyzję.` (TF:1463) | `3 bloki czekają na decyzję, posiłki do potwierdzenia: 2.` (model.ts:98–105, free-day.tsx:47) | drobna | makieta (jej okno, TF:1430, ma już formę z aplikacji) |
| TF, Odnowienia puste | `Brak odnowień w najbliższych dniach` (TF:1537) | `Brak odnowień z przypomnieniem dziś i jutro` albo `Pojawią się, gdy dodasz subskrypcje w Pieniądzach` (today-panels.tsx:146) | drobna | makieta |
| TF, „Skąd to wiem?” | `39 bloków z 4 tygodni.` (TF:872) | `Bloki z 4 tygodni: 39.` (today-panels.tsx:128) | drobna | makieta |
| CMTodayFree | „Z szablonu dnia” daje tylko komunikat `Szablon „Wtorek” — 4 bloki… Wybierz, które wstawić.` (TF:1466) | okno `Szablon „Wtorek”` z polami wyboru i `Wstaw (n)` (template-dialog.tsx:82, 115) | średnia | makieta: brak planszy okna |
| CMTodayTrip | `Casa Alfama opłacona · 620 zł z konta Karta`; zaznaczenie da się cofnąć w wierszu (TF:1494) | `Opłacone: Casa Alfama, 620 zł · w Pieniądzach z konta Karta` (trip-card.tsx:74); wiersza nie da się odznaczyć, cofa tylko komunikat (trip-card.tsx:115–116) | drobna | makieta |
| CMEmptyToday | „Zobacz przykłady” pokazuje komunikat z listą (CMEmptyToday:798) | przenosi do /nawyki (today-habits.tsx:97–98) | drobna | makieta |
| CMEmptyToday | „Włącz przypomnienia” odhacza krok (:780), z komunikatem `„…” — zrobione` (:775) | link do /ustawienia/powiadomienia, bez komunikatu (first-steps.tsx:27) | drobna | makieta |
| CMEmptyToday po dodaniu pierwszych rzeczy | `Dodaj kolejny blok` (:720), `Dodaj kolejny nawyk` (:732), uproszczona lista i tabela, `Dziś nie masz bloków` / `Najbliższy: …` (:790–791) | nie ma ich; od razu zwykły przebieg dnia (day-flow.tsx:349–367) | średnia | makieta |

##### Powiadomienia (CMNotifications → CMPanelNotif)
Makieta ma 7 wpisów i 5 typów ikon (CMPanelNotif:183–189), aplikacja 18 rodzajów (features/notifications/inbox.tsx:40 i dalej). **Waga: duża, poprawić makietę.** „M1” = `supabase/migrations/20270112100000_notification_limits.sql`.

**Siedem wspólnych rodzajów:**
| rodzaj | makieta | aplikacja |
|---|---|---|
| blok | `Za 10 min: rhytm — kod` / `10:00–12:30 · Projekty · 5 zadań` | `Za 5 min: {tytuł}` / `Kalendarz · 10:00–12:30` (M1, kandydaci `bloki` i :656). 10 min nie wystąpi: dozwolone jest tylko 5 (notifications/actions.ts:20, kinds.ts:14) |
| nawyk | `Bez telefonu po 23:00 czeka na odhaczenie` / `Przypomnienie nawyku · codziennie` | `Pora na: {nazwa}` / `Przypomnienie nawyku` (M1:262, 653–655) |
| odnowienie | `Netflix odnawia się jutro` / `Subskrypcje · 18.11.2026 · 43,00 zł` | `Jutro odnowienie` (też `Dziś odnowienie`, `Odnowienie za n dni`) / `Netflix · 43,00 zł` (M1:452–456) |
| odnowione | `Odnowiono: iCloud+` / `Subskrypcje · następne odnowienie …` | tytuł zgodny / `Subskrypcje · {kwota}` (M1:451, 456) |
| sport | `Dziś w planie: Bieg 10 km` / `Sport · start 16:00 · cel tygodnia 30 km` | tytuł zgodny / tylko `Sport · start 16:00` (M1:570–571) |
| seria | `Woda 2 l: 12 dni z rzędu` / `Nawyki · najdłuższa seria to 38 dni` | teksty zgodne (habits/actions.ts:647–648), ale progi to 7, 10, 14, 21, 30, potem co 30 (:642), więc „12 dni” nie wystąpi |
| rekord | `Nowy rekord: wyciskanie na ławce` / `Sport · szacowany 1RM 84,5 kg` | zgodne (sport/gym-records.ts:41–45) |

**Jedenaście rodzajów, których makieta nie ma** (`supabase/migrations/20270101100000_plan_dnia_i_zgloszenia.sql:47–268` i `20261230100000_ustawienia_kosz.sql:146–362`):
1. `Plan na dziś` / `n bloków · n nawyków · n posiłków`
2. `Podsumuj dzień` / `Zrobione x z n bloków · do potwierdzenia n`
3. `Jak poszło: …?` / `HH:MM–HH:MM · potwierdź na Dziś`
4. `Twój tydzień: n treningów` / czas · km · kcal
5. `Limit przekroczony: …` / `x z y zł w tym miesiącu`
6. `Projekt zagrożony: …` lub `Projekt po terminie: …` / `Do zrobienia: n zadań · termin DD.MM`
7. `Jutro termin płatności: …` / `kwota · wyjazd`
8. `Odhacz śniadanie / obiad / przekąskę / kolację`
9. `Wylot za 3 godziny: …` / `Start HH:MM · …`
10. `Odprawa online: …` / `Wylot jutro o HH:MM · …`
11. `Pora się wyciszyć` / `Cel snu: 8 h`

Do tego (drobna, makieta): klik we wpis w makiecie tylko oznacza go jako przeczytany (CMPanelNotif:203), a w aplikacji także zamyka panel i otwiera stronę wpisu (inbox.tsx:115, 135, 221).

##### Pomoc (CMHelp → CMPanelHelp)
| makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|
| `Czytamy każdą. Odpowiadamy z kontakt@rhytm.pl.` (:168) | `Czytamy każdą.` (help/feedback-dialog.tsx:115) | średnia | do decyzji |
| `Dołączymy automatycznie… przeglądarkę (Chrome · Parrot OS)…`, bez warunku (:172) | bez nazwy przeglądarki, tylko przy „Błąd” (feedback-dialog.tsx:139–143) | drobna | makieta |
| `Co było kliknięte, co miało się stać, a co się stało?` (:219) | `Co zostało kliknięte, co miało się stać i co się stało?` (:20) | drobna | makieta |
| `Jeśli chcesz odpowiedzi, odpiszemy na adres z Twojego konta.` (:181) | `Jeśli kontakt był zaznaczony, odpiszemy na {email}.` (:105) | drobna | makieta |
| skrót `Dzień / Tydzień / Miesiąc w kalendarzu`, osobne klawisze (:191) | `Widok dnia / tygodnia / miesiąca (Kalendarz)`, jeden klawisz `D / W / M` (help-menu.tsx:28) | drobna | do decyzji |
| „Co nowego”: 4 wpisy, `Tabele 2.0`, `Zmiany w Rhytm` (:198–203) | 7 wpisów (dodatkowo 11.12, 10.12, 08.12, 27.11; bez 04.12), `Strony 2.0`, `Zmiany w rhytm` (help-menu.tsx:35–41, 206) | średnia | makieta; w aplikacji pisownia „Rhytm” |
| `wersja 3.0` (:159) | `wersja 0.1.0` (help/version.ts:2, help-menu.tsx:173) | drobna | makieta |

##### Szybkie dodawanie (CMQuickAdd → CMPanelQuick), aplikacja: today/quick-add-dialog.tsx
| makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|
| 5 przykładów, np. `bieg 8 km jutro 7:00`, `blok Nauka C# czw 14–16` (:183) | 6 innych, w tym `tenis sob 10–12` (:27–34) | drobna | makieta |
| brak typu „Aktywność” (:177–181) | typ `Aktywność`, „Zapiszemy jako trening w Sporcie, w jej kolorze.” (:39) | średnia | makieta |
| inne opisy wszystkich typów, np. bieg: `Pojawi się w kalendarzu i w Sporcie. Kilometry doliczymy do celu tygodnia.` (:177–181) | `Zapiszemy jako zaplanowany bieg w Sporcie i w kalendarzu. Czas i tempo uzupełnisz po treningu.` itd. (:37–42) | średnia | makieta |
| etykiety `Start`, `Długość`, `bez szablonu` (:177–181) | `Godzina`/`Godziny`, `Czas trwania`, `pusty`; przy śnie `ostatnia noc` (:100, 118–124) | średnia | makieta |

##### Szukaj (CMCommandK → CMPanelCmd)
| makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|
| 5 zakresów: Wszystko, Kalendarz, Sport, Nawyki, Moduły (:179) | do 10: + Nauka, Projekty, Podróże, Odżywianie, Strony; zależą od modułów konta (search/command-menu.tsx:36–49) | duża | makieta |
| 4 szybkie akcje (:163–166), `z szablonu Push / Pull / Nogi` | 9: + Dodaj posiłek, Nowy wyjazd, Szybkie dodawanie, Nowy nawyk, Nowa strona; `z szablonu albo od zera` (:81–92) | średnia | makieta |
| skróty `Ctrl ⇧ B`, `Ctrl ⇧ R` (:163–164, 190) | nie ma takich skrótów | średnia | makieta |
| „Moduły”: Subskrypcje, Książki, Netflix (:175–177) | Pieniądze, najbliższe odnowienie, Nauka, Projekty, Podróże, Odżywianie (search/context-actions.ts:289–318); książki, projekty, wyjazdy, przepisy i strony mają własne grupy (:253–281, 334) | średnia | makieta |

##### Komunikaty i błąd serwera
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMFeedback | offline: `Zmiany zapiszą się, gdy wróci internet.`, `3 zmiany czekają`, `Znów online. Zapisano…` (:760, też :685) | `Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.` / `Znów online.` (shell/offline-bar.tsx:36, 43) | **duża**: odwrotna obietnica | makieta |
| CMFeedback | pasek offline pod górnym paskiem (:704) | nad nim (shell/app-shell.tsx:102) | drobna | do decyzji |
| CMFeedback | usuwanie nawyku: `Zniknie też jego historia: 48 odhaczeń. Tego nie da się cofnąć.` (:719) | `Trafi do Kosza razem z historią: … Przywrócisz…` (habits/delete-habit-dialog.tsx:63) | średnia | makieta |
| CMServerError | sekcja `02 · Status usług` z 5 usługami i `Zakłócenia synchronizacji` (:670–692) | nie ma (errors/server-error.tsx) | duża | makieta |
| CMServerError | po 2 próbach `Wróć do aplikacji` i `Usługi wróciły. Możesz kontynuować.` (:727, 730) | `Nadal nie działa (próba n). Spróbuj za chwilę.` (:112) | średnia | makieta |
| CMServerError | `…Niezapisane zostają w tej karcie, dopóki jej nie zamkniesz.` (:685) | `To, co zapisałeś przed błędem, jest bezpieczne. Zmiany…, których nie zdążyłeś zapisać, mogły przepaść.` (:115) | średnia | makieta; w aplikacji formy męskie |
| CMServerError | `Zgłoś błąd` otwiera menu pomocy (:729) | okno opinii na „Błąd” z kodem (:101, 121) | drobna | makieta |

##### Moduły w menu
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMModulesAdd / Menu | nagłówek na Pro: `Dodaj moduł` (CMModules:89) | `Dostępne moduły` (modules/module-menu.tsx:52) | drobna | do decyzji |
| CMModulesAdd | po dodaniu zostaje na stronie, komunikat (:90) | dodatkowo przechodzi do modułu (:66) | drobna | makieta |
| okno limitu | `…usuń z konta moduł, którego nie używasz. Jego dane zostaną.`; przycisk `Porównaj plany` (CMModules:50) | `…ukończ, zarchiwizuj albo usuń coś, czego nie używasz. To, co już masz, zostaje.`; `Porównaj plany · 19 zł / mies.` (plan/limit-dialog.tsx:59, 34) | drobna | tekst: aplikacja (makieta jest konkretniejsza); przycisk: makieta |

##### Pasek boczny
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| przypięte nawyki | seria jako `12 d`, bez ikony (CMPins:18, TF:77–78) | płomień i sama liczba, bez „d” (shell/app-sidebar.tsx:607–608) | drobna, na każdym ekranie | aplikacja |

##### Asystent
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMSettingsAssistant | karta Limit: pytania, USD zużycia, ułożone plany (CMSettings:1079–1080) | pytania, ułożone plany, USD zużycia (settings/assistant-tab.tsx:136–138) | drobna | do decyzji |
| CMAsk | w trakcie odpowiedzi tylko `Czytam dane: …` (CMAsk:70) | potem także kolejne kroki na żywo | drobna | makieta |
| CMAsk | przy wiadomościach Kopiuj, Dobra, Słaba (CMAsk:69) | także `Edytuj` (assistant/chat-messages.tsx:117–122) i ponowna odpowiedź (answer-message.tsx:134) | drobna | makieta |
| CMAsk | brak podpowiedzi dla zadania | `Od czego zacząć?`, `Ile to zajmie?`, `Przenieś na jutro` (assistant/ask/suggestions.ts:9) | drobna | makieta |

#### 2. Stany aplikacji bez planszy
**Dziś**
- okno szablonu dnia;
- dymek nawyku z ilością;
- grupa „Nawyki · odhacz, jeśli zrobione” w oknie zakończenia bloku;
- „Brak wolnych terminów w 7 dniach.”;
- karty asystenta „uzbierało się”, „przegląd nawyków”, „wracam do odłożonego nawyku”;
- błędy częściowego zapisu podsumowania („Posiłki zapisane. Bloki: …” i odwrotnie);
- „Na dziś nic nie zostało”; „Nic w planie / Dodaj plan dnia”; „Nic więcej o stałej godzinie”; „Wszystko opłacone, spakowane i zaplanowane.”

**Panele**
- Powiadomienia: „Wczytywanie…”, „Nie udało się wczytać powiadomień.” (inbox.tsx:265).
- Szybkie dodawanie: „Nie rozpoznano: …”, „Dopisz nazwę.”, „Podaj godziny snu…”, „Blok nie może przechodzić przez północ.” (quick-add-dialog.tsx:134–138, 271), wczytywanie i jego błąd.

**Powłoka**
- strona 404 (app/not-found.tsx);
- „Modułu „X” nie ma na Twoim koncie” (module-menu.tsx:165);
- zwinięty pasek boczny; menu konta (Konto / Wyloguj się);
- niepewne, bo mogą być na planszach „Strony”: „Ulubione” z polem upuszczania, zmiana nazwy strony w miejscu, puste menu przypiętych nawyków.

**Rozmowy**
- wczytywanie rozmowy i błąd wczytania (chat-screen.tsx:36–55);
- brak zgody: „Żeby pytać dalej, wybierz, co asystent może czytać.” (:170);
- „Limit zużycia na ten miesiąc wykorzystany” (chat-composer.tsx:175); licznik znaków (:327);
- „Włącz zmiany w Ustawieniach” w Ułóż plan (plan-menu.tsx:72);
- karta „Uzupełnij” (fill-rows.tsx); karta propozycji „Nie teraz / Zastosuj” (change-card.tsx:66–68); konflikt „Cofnij mimo to / Zostaw”; plan „niżej jest nowszy”;
- ostrzeżenia jadłospisu (menu-card.tsx:46–49); „Serie w tygodniu” (plan-card.tsx:21);
- „Źródła” (answer-body.tsx:149); „Tej liczby nie ma w Twoich danych…” (answer-message.tsx:111);
- brak dostępu do mikrofonu i błędy głosu (voice-bar.tsx:73, 97); pozostałe błędy odpowiedzi (use-assistant-chat.ts:87–92).

**Dymek „Zapytaj”**
- brak zgody z „Przejdź do Rozmów” (ask-bubble.tsx:166–168), wczytywanie i jego błąd, limit zużycia, nagrywanie głosu.

#### 3. Plansze bez różnic
- CMNotificationsEmpty, CMTodayAdd, CMTodayAddNoHealth, CMTodayPole, CMTodayAsk, CMModulesMenu (poza nagłówkiem na Pro), CMModulesRemove.
- Wszystkie 15 plansz CMChat* (lista, zgoda, karty, limit, błąd, głos, plany, usuwanie).
- CMProjectsAsk, CMProjectsAskChange, CMProjectsAskLimit, CMTodayAskChange, CMCalendarAsk: układ i teksty zgodne poza trzema wierszami CMAsk powyżej.
- CMTodayNoHealth, CMQuickAddNoHealth, CMCommandKNoHealth: brak różnic właściwych tylko dla nich; dotyczą ich różnice plansz podstawowych.
- Górny pasek i reszta paska bocznego.

#### 4. Plansze niesprawdzone do końca
- **CMSettingsAssistantNoHealth**: teksty zgodne, także wyłączona pamięć. Nie prześledziłem stanu przełączników „Sport” i listy modułów bez zgody na dane o zdrowiu (makieta: CMSettings:1371–1372).
- **CMSettingsAssistantUltra**: teksty i liczby planów porównane, bez osobnego sprawdzenia widoku.
- **Wszystkie plansze**: porównanie wyłącznie z kodu, bez renderowania. Kolory, odstępy i rozmiary nie są potwierdzone.

Pominięte: rendery i testy; w repo nic nie zmieniłem. Ryzyko: 11 brakujących powiadomień spisałem z migracji w repo, nie z bazy produkcyjnej, a kolumna „poprawić” to moja sugestia, nie decyzja właściciela.

## Kalendarz, nawyki i sen, logowanie, onboarding, ustawienia, kosz

Numery przy makietach to linie w `docs/design/mockups/<plik>.dc.html`. Małe plansze odsyłają do dużego pliku: Kalendarz = CMCalendar, logowanie = CMLoginBoard, onboarding = CMOnboarding, Ustawienia = CMSettings, Kosz = CMTrash. Pliki aplikacji leżą w `src/`. Przy części wierszy podaję sam plik aplikacji: tekst odczytałem przy porównaniu, ale numeru linii już nie sprawdziłem.

W prawie każdym wierszu do poprawy jest makieta. Wyjątki (do decyzji) są oznaczone.

#### 1. Różnice

##### Kalendarz (CMCalendar; aplikacja `features/calendar/`)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMScopeDialog, CMDeleteBlockDialog | „Zadania z odhaczonych wystąpień zostają w historii.” / „…nie przepadają.” (1499) | „Zadania z usuniętych wystąpień zostaną usunięte razem z nimi.” / „Zadania z wystąpień, które znikną ze zmienionej serii, zostaną usunięte.” (scope-dialog.tsx:145–147) | **duża** (odwrotny sens) | makieta; komentarz w kodzie (143) mówi, że jej obietnica jest nieprawdziwa |
| CMScopeDialog | opcje zakresu zawsze aktywne (1489–1498) | część opcji wyłączona z powodem: „Kategoria, projekt, notatka i przypomnienie zmieniają się dla całej serii.” (block-dialog.tsx:461–463), „Zmiana dnia działa dla tego wystąpienia albo dla całej serii (tygodniowej).” (scope.ts:46–49) | średnia | makieta |
| CMBlockDialog, CMBlockProject, CMBlockTasks | powtarzanie: samo zdanie „Co tydzień: wt., od 17 lis. …” (798, 1380–1385) | dodatkowo pole „do” z datą i „bez końca” (block-dialog.tsx:758–766); zdanie „Co tydzień we wtorki, bez końca. …” (recurrence-text.ts:33–48) | średnia | makieta |
| te same trzy | przypomnienie w nowym bloku wyłączone, kategoria „Projekty” wybrana (1143) | „Dodaj blok”: przypomnienie włączone, kategoria pusta (calendar-view.tsx:800–814) | drobna | makieta |
| te same trzy | lista „Koniec” z czasem trwania przy godzinach (1462–1469) | wybór godziny ze stopką „Długość: …” i „Gotowe” (block-dialog.tsx:661–667) | drobna | makieta |
| CMBlockTasks | nagłówek listy „Otwarte zadania · {projekt}” (1455) | bez nagłówka, zadania pogrupowane po kamieniach (project-task-list.tsx:37–45) | drobna | makieta |
| CMCalendarRenewal | „Odnowienia pochodzą z modułu Subskrypcje…” (671, 720) | „…z modułu Pieniądze…” (renewal-popover.tsx:169) | średnia | makieta |
| CMCalendar, okienko bloku | „Brak zadań.” (1253) | „Brak zadań. Dodaj pierwsze.” (block-popover.tsx:483) | średnia | makieta |
| CMCalendar, okienko bloku | bez nawyków, notatki i usuwania zwykłego zadania | nawyki z odhaczaniem i ilością (409–478), notatka (568), × „Usuń zadanie” (397), stan „Częściowo” (63) | średnia | makieta |
| CMCalendar, okienko treningu | tylko „Szczegóły treningu są w module Sport.” (1253) | także Rodzaj, Plan lub Dystans, Czas (training-popover.tsx:70–78) | średnia | makieta |
| CMCalendar, okno „Niezrobione” | „Podpowiadamy wolne miejsca w kalendarzu.” (853); podtytuł z datą (1116); ostrzeżenie o nachodzeniu na inny blok (1124) | „…albo wybierzesz własny termin.” (features/today/move-dialog.tsx:147); „Dziś 10:00–11:30 · kategoria · 1/3 zadań” (80–92); bez ostrzeżenia (256) | drobna | teksty: makieta; ostrzeżenie: do decyzji |

##### Nawyki i sen (aplikacja `features/habits/`)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMHabitDetail, okno usuwania | „Zniknie też historia: …” i „Usuń na zawsze” (950–951) | „Trafi do Kosza razem z historią: … Przywrócisz go przez 30 dni.” i „Usuń nawyk” (delete-habit-dialog.tsx:63, 84) | **duża** | makieta |
| CMHabits, mapa | stały przełącznik Wszystkie / Woda / Czytanie / Telefon (1615) | Wszystkie, 3 pierwsze nawyki pełną nazwą i menu „Więcej” (habit-heatmap.tsx:42, 74–110) | średnia | makieta |
| CMHabitsEmpty | po dodaniu nawyku albo nocy pusty ekran zostaje: „seria startuje dziś”, „Wykres pojawi się po 3 nocach.” (1056–1059, 1645) | od razu pełny widok (habits-view.tsx:73, 247) | średnia | makieta |
| CMHabits, wykres snu | słupek reaguje tylko na najechanie (1133, 1446) | kliknięcie otwiera wpis nocy (sleep-panel.tsx:229) | drobna | makieta |
| CMHabits, wniosek | „14 ostatnich nocy: …” (1043) | „14 nocy z ostatniego miesiąca: …” (insight-panel.tsx:109) | drobna | makieta |
| CMHabitDetail, skuteczność | „z 7 dni z planu w listopadzie” (1077) | „z 13 dni z planu w ostatnich 30” (habit-detail.tsx:219) | drobna | makieta |
| CMHabitDialog, CMHabitReading | dwa komunikaty: „Wybierz przynajmniej jeden dzień.” (1189) i „Zaznacz co najmniej jeden dzień.” (1521) | tylko drugi (habit-dialog.tsx:425) | drobna | makieta |

##### Logowanie (CMLoginBoard)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| wszystkie 11 plansz poza onboardingiem | stopka „Prywatność · Pomoc” (549) | „Prywatność · Regulamin” (components/auth/auth-frame.tsx:83) | średnia | makieta |
| CMRegisterCodeBoard | „Kod działa 10 minut.” (508, 824) | „Kod działa godzinę.” (features/auth/code-step.tsx:52, components/auth/scenes.ts:68) | **duża** | makieta |
| CMRegisterCodeExpiredBoard | „Kody działają 10 minut.” (509); „Wysłany o 13:40, ważny do 13:50.” (825) | „Kody działają godzinę.” (code-step.tsx:56); „Kliknij „Wyślij nowy kod”. Przyjdzie na ten sam adres.” (scenes.ts:60–61) | **duża** | makieta |
| CMRegisterCodeBoard | „Wyślij ponownie” od razu aktywne (772, 974), dymek (800) | odliczanie „Wyślij ponownie za 01:00”, bez dymka (resend-form.tsx:61) | drobna | makieta |
| CMForgotBoard, krok 2 | „Ustaw nowe hasło” z przyciskiem, „Link wygasa o 13:50.” (520, 827) | „Ustaw nowe hasło w Rhytm”, bez przycisku, „Link wygasa po godzinie.” (reset-steps.tsx:47–48); pod spodem „Nie dostałeś wiadomości?” (resend-form.tsx:59) | średnia | makieta |
| CMForgotBoard, krok 3 | bez adresu (522); „Hasło nie spełnia wymagań poniżej.” (761); po zapisie logowanie i dymek „Zaloguj się nowym hasłem.” (795) | „Konto {e-mail}. …” (new-password-form.tsx:43); „Co najmniej 10 znaków, litera i cyfra, bez nazwy z e-maila.” (53); po zapisie od razu /dzis (auth/actions.ts:436) | średnia | makieta |
| CMLoginBoardError | „Hasło nie pasuje do tego konta.” (761) | „Sprawdź hasło i adres e-mail.” (login-form.tsx:167); nie zdradza, czy konto istnieje | średnia | makieta |
| CMLoginBoardLocked | „…prób z tym adresem.” (484) | „…prób w tej przeglądarce.” (login-form.tsx:113) | drobna | makieta |
| CMEmailConfirmedBoard | „Za chwilę ustawimy profil i cele, zajmie to około minuty.”, „Dalej ↵” (530) | „Za chwilę wybierzesz cele i ułożysz pierwszy dzień, zajmie to około 2 minut.” (app/(auth)/potwierdzono/page.tsx:28), „Twoje konto: …” (18), „Dalej” | średnia | makieta |
| CMAccountDeletionBoard | wiersz „Subskrypcja Pro, anulowana” (540); „Przypomnienie wyślemy na e-mail 10.12” (541); „Eksportuj dane (ZIP)” z pakowaniem i linkiem na 7 dni (543–545); po przywróceniu zdanie o planie Pro (547) | dwa wiersze, bez przypomnienia (features/settings/restore-account.tsx:75), „Eksportuj dane (JSON)” pobierane od razu (91); bez zdania o Pro | **duża** (obiecuje e-mail i ZIP, których nie ma) | makieta |

##### Onboarding (CMOnboarding; aplikacja `features/onboarding/`)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMOnboardingToday, CMOnboardingLate | działające „Wczytaj z kalendarza”: Google, Outlook, iCloud (237–239, 373) | wyłączone, „Google, Outlook · wkrótce” (steps/step-day.tsx:280) | średnia | makieta |
| CMOnboarding, Today, Habit, Late, NoHealth: podgląd | „:: 01 · dziś”, „Dzień dobry, X!”, kafelki Bloki / Nawyki / Sport / Nauka, „plan dnia” (279–285, 359–360, 380) | „:: 01 · Dziś · tydz. N · nowe konto” (live-preview.tsx:92), „Cześć, X!” (94), kafelki „Zrobione bloki”, „Czas w blokach”, „Nawyki na dziś”, „Sen tej nocy” (od 29), „przebieg dnia” (110) | średnia | makieta |
| CMOnboarding, CMOnboardingNoHealth | przy wielu celach tylko „To sporo na start…” (225, 368) | dodatkowo blokada 4. modułu: „Plan Free ma 3 moduły do wyboru. Odznacz jeden z nich…” (steps/step-goals.tsx:154) | średnia | makieta |
| wszystkie kroki | „Hasła” w podglądzie tylko po wybraniu celu (273–274, 379); kroki postępu to tekst (213) | „Hasła” zawsze (live-preview.tsx:73); kroki klikalne (wizard.tsx:274) | drobna | makieta |
| CMOnboardingToday, Late | kolory kategorii #7c5cb8, #2f5fd0, #b98a1f, #3f7350 (296) | m.in. #7c3aed dla Projektów (model.ts:53), pozostałe też inne | drobna | makieta |

##### Ustawienia (CMSettings; aplikacja `features/settings/`, `plan/`, `notifications/`)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMSettings, CMSettingsNoHealth: Wygląd | Motyw, Język (Polski / English / Deutsch) i Format daty działają (956–959, 1257) | wszystkie trzy wyłączone, „wkrótce”, „Na razie tylko jasny” (appearance-card.tsx:28–32); waluta ma też GBP (14) | średnia | makieta |
| CMSettings: Twój sport | „Od tego zależą kafelki „Ten tydzień” na ekranie Dziś i filtr w Sporcie.” (951); cel jako tekst (1281); „wszystkie są już na liście” (953) | „Od tego zależy filtr w Sporcie.” (sport-card.tsx:72); cel zmieniany przyciskami; pole „Inny, np. żagle” (142); błąd „Zostaw co najmniej jeden sport.” (124) | średnia | makieta |
| CMSettings, NoHealth: Pora snu | „…przypomnimy o wyciszeniu się” (941), lista 21:30–00:30 (1257) | dopisek „, jeśli włączysz to w Powiadomieniach” (goals-card.tsx:74), lista 20:00–03:00 (75) | drobna | makieta |
| CMSettingsAccount(+NoHealth): E-mail | „…i dostajesz przypomnienia.” (968); „Ostatnia zmiana: marzec 2026”; „Wysłaliśmy link na …” (1410) | „Tu przychodzą też linki do zmiany hasła i adresu.” (account-card.tsx:82); „Zmiana wymaga potwierdzenia na nowym adresie” (45); „Kliknij link w obu wiadomościach…” (48) | średnia | makieta |
| CMSettingsAccount(+NoHealth): sesje, hasło | miasto przy sesji (1306); hasło „Ostatnia zmiana: …” (1413) | sam czas (sessions-card.tsx:152–156); „Po zmianie wylogujemy inne urządzenia” (password-card.tsx:70) | średnia | makieta |
| CMSettingsAccount(+NoHealth): usunięcie | „Konto wyłączone — wylogujemy Cię wszędzie.” (989) | dodatkowo „…i usuniemy zdjęcie profilowe.” (delete-account-card.tsx:17) | drobna | makieta |
| CMSettingsPlan: limity | „Limity dotyczą tylko liczby elementów w modułach.” (995); 6 wierszy (1333–1335) | „Limity dotyczą liczby modułów i elementów w nich.” (plan-view.tsx:70); 10 rodzajów, także Nawyki 10 i Sport „szablony treningów” 3 (limits.ts:3–15); inne nazwy jednostek | średnia | makieta |
| CMSettingsPlan: porównanie | bez wierszy Nawyki i Sport; Historia statystyk, Garmin i plany trenera bez zastrzeżeń (1426) | oba wiersze są; te trzy funkcje z „(wkrótce)” (plan-view.tsx:204) | średnia | makieta |
| CMSettingsPlan: płatność | okno „:: Plan · płatność” z Kartą, BLIKIEM, Przelewy24 i „Zapłać …” (1156–1168) | „Płatności będą dostępne wkrótce. Teraz niczego nie zapłacisz ani nie zmienisz.” (plan-view.tsx:273) i „Rozumiem” (256) | **duża** | do decyzji: makieta to stan po uruchomieniu płatności |
| CMSettingsPlan: metoda, faktury | „…dodasz ją przy wyborze płatnego planu.” (1005); „Pierwsza pojawi się po pierwszej płatności.” (1009) | „…przy przejściu na Pro.” (227); „…po opłaceniu Pro.” (239) | drobna | makieta |
| CMSettingsPlanPro | odnowienie, „Przejdź na roczny”, VISA i „Zmień”, faktury, „Anuluj subskrypcję…”; 7 wierszy zużycia (1014–1030) | „bez opłat, dopóki płatności nie są aktywne” (84), „Brak zapisanej metody płatności” (229), „Brak faktur” (239), bez anulowania; 10 rodzajów | **duża** | do decyzji jak wyżej; wiersze zużycia: makieta |
| CMSettingsNotifications(+NoHealth): kanały | kanał „E-mail: Tylko podsumowanie tygodnia i ważne sprawy konta” (1038) | brak tego kanału (notifications-card.tsx) | **duża** | makieta albo nowa funkcja: do decyzji |
| CMSettingsNotifications(+NoHealth): rodzaje | 13 rodzajów, grupa „Nawyki”, ogólne opisy („Rano w dniu treningu”) (1317–1324) | 18 rodzajów: dochodzą Nowe rekordy, Serie nawyków, Pora snu, Odnowione subskrypcje, Płatność za rezerwację; grupa „Nawyki i sen”; dokładne godziny (notifications/kinds.ts:3–60) | **duża** | makieta |
| CMSettingsNotifications(+NoHealth): opisy | „Reszta zostanie tylko w aplikacji.” (1042); „…czekają do rana” (1442) | „Bez pusha wybrane powiadomienia i tak znajdziesz pod dzwonkiem.” (72); „…bez pusha. Wylot i pora snu przychodzą zawsze” (170) | średnia | makieta |
| CMSettingsNotifications(+NoHealth): nawyki, urządzenia | godzina nawyku jako tekst (1046, 1447); „Testuj / Usuń / Jak włączyć?” (1448) | wybór godziny (habit-reminders-card.tsx); „Włącz / Wyłącz”, plakietka „To urządzenie” (devices-card.tsx:100) | średnia | makieta |
| CMSettingsCalendar | wiersz „Godziny siatki” od–do (1056) | brak (calendar-card.tsx) | **duża** | makieta albo nowa funkcja: do decyzji |
| CMSettingsCalendar: kategorie | „14 bloków w tym miesiącu” (1452) | „14 bloków · systemowa” (categories-card.tsx:204); klik w nazwę otwiera edycję, można usunąć kategorię (283) | średnia | makieta |
| CMSettingsVault | „AES-256-GCM · Argon2id” (1116) | „AES-256-GCM · PBKDF2” (vault-card.tsx:61) | **duża** (nieprawda o zabezpieczeniach) | makieta |
| CMSettingsVault | zablokowany: „Otwórz Hasła” i „Odblokuj” (1116, 1457); siła Słabe / Średnie / Dobre / Silne (1286); „Ostatnia zmiana: …” (1413) | zablokowany: tylko „Odblokuj” (vault-card.tsx:74); Za krótkie / Słabe / Średnie / Mocne / Bardzo mocne (20); „Stare kopie zapasowe nadal otwiera stare hasło” (167) | średnia | makieta |

##### Kosz (CMTrash; aplikacja `features/settings/`)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMTrash | 8 modułów, bez Haseł (1411) | 9 modułów, z „Hasła” (trash-model.ts:9–18) | średnia | makieta |
| CMTrash, okno usuwania | „…, razem z N wpisami w środku” (1438) i lista elementów (1376) | skutek zależny od rodzaju, np. „a zapisane płatności zostaną”, „razem z odhaczeniami i notatkami” (trash-list.tsx:64–103); przy jednym elemencie bez listy | średnia | makieta |
| CMTrash | „seria 6 dni, 41 wpisów” (1415); „Subskrypcja · 29,99 zł / mies. · 3 płatności” (1422) | „Nawyk · 41 wpisów”; „Subskrypcja” (trash-model.ts) | drobna | makieta |
| CMTrash | po przywróceniu zawsze „Cofnij” | brak „Cofnij” dla bazy, projektu, wyjazdu, punktu i rezerwacji (brak `revert`, trash-list.tsx:72, 84–93) | drobna | makieta |
| CMTrash, dymki | „Wpisy, podzadania, notatki i płatności…” (1457) | „Wiersze, zadania, odhaczenia i notatki…” (trash-list.tsx:255) | drobna | makieta |

#### 2. Stany aplikacji bez planszy
- **Logowanie, całe ekrany:**
  - /potwierdz w 3 wersjach (rejestracja, reset, zmiana e-maila) z ostrzeżeniem „Masz już otwarte konto” (confirm-link-form.tsx:50);
  - /link-wygasl (link-expired.tsx:36); w makiecie jest tylko ukryty stan (531) ze starym tekstem „24 godziny”;
  - /nowe-haslo i „Konto przywrócone”, dostępne tylko po kliknięciu w innej planszy.
- **Logowanie, komunikaty:** konto oznaczone do usunięcia, nieudane logowanie przez Google, za dużo prób, weryfikacja „nie jesteś botem”, hasło z wycieku.
- **Kalendarz:**
  - okienka: blok (notatka, nawyki, Częściowo), trening, termin projektu, data ze strony;
  - okna: „Niezrobione”, „Przenieść blok cykliczny?” po przeciągnięciu;
  - pusty widok listy (agenda-view.tsx:132), „Ukryte kategorie: N” (calendar-view.tsx ok. 1046), błędy zapisu, błędy walidacji bloku (block-dialog.tsx:229, 231).
- **Nawyki i sen:**
  - okienko ilości, edycja nawyku i snu, brak wpisu z ostatniej nocy, wykres snu bez danych, puste filtry tabeli;
  - szczegóły nawyku w archiwum i nawyku „X razy w tygodniu”;
  - archiwum w planie Free („N z 10”, „limit pełny”; habits-archive.tsx:119).
- **Onboarding:** „Oś zaczyna się o 7:00.” (model.ts:122), limit 12 bloków, błąd zapisu.
- **Ustawienia:**
  - sejf nieustawiony, niedostępny, „Odblokuj sejf, żeby wydłużyć czas.” (vault-card.tsx:129);
  - konto tylko z Google, stan automatycznego zapisu, limit eksportów;
  - push zablokowany lub nieobsługiwany, brak urządzeń;
  - okna edycji i usunięcia kategorii oraz okno limitu planu (plan/limit-dialog.tsx).
- **Kosz:** błąd wczytania (trash-list.tsx:219), „dziś w nocy” (108), „jeszcze nic” (261).

#### 3. Plansze bez różnic
- **Kalendarz:** CMCalendarDay, CMCalendarMonth, CMCalendarEntry, CMCalendarEntryNoHealth, CMCategoryDialog, CMCalendarTrip. Wspólne okienka (blok, trening, „Niezrobione”) mają różnice z tabeli.
- **Nawyki i sen:** CMSleepDialog, CMHabitsArchive, CMHabitsClosed, CMHabitsEmptyNoHealth. Nagłówek zgody na sen jest zgodny; pozostałe ich części pochodzą z CMHabits i CMHabitsEmpty, więc te poprawki dotyczą też ich.
- **Logowanie (poza stopką):** CMLoginBoard, CMRegisterBoard, CMStartBoard, CMStartBoardExisting.
- **Kosz:** CMTrashEmpty.

#### 4. Nie sprawdzone do końca
- **CMOnboardingDone:** to import CMEmptyToday (sekcja „Dziś”), nie oceniałem jego treści.
- **CMSettingsPlanUltra:** istnieje w repo, ale README przypisuje ją do Asystenta, więc jej nie sprawdzałem.
- **Kalendarz, widok listy (niepewne):** makieta wydaje się pokazywać podpowiedź pod siatką także tutaj (763), aplikacja ją ukrywa. Nie renderowałem.
- **CMCalendarTrip (niepewne):** nie potwierdziłem w kodzie tytułu płatności „Zapłać: …” (1063).

Pominięte: niczego nie renderowałem ani nie uruchamiałem, to porównanie tekstów i kodu, więc odstępy, kolory i układ wizualny są niesprawdzone.
Ryzyko: wiersze „do decyzji” (płatności, kanał e-mail, godziny siatki) wymagają odpowiedzi Mejsona przed zmianą makiet. W repo nic nie zmieniłem.

## Sport i odżywianie

Porównanie z kodu źródłowego (bez zalogowanej aplikacji). Skróty: makiety = `docs\design\mockups\<Nazwa>.dc.html`, aplikacja = `src\features\sport\` albo `…\food\`. „≈” przy numerze: linia przybliżona. Różnic dużych (brak całego ekranu lub sekcji) nie ma.

#### 1. Różnice

##### Sport: CMSport i warianty
| Makieta(y) | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMSport | panel „Nadchodzące · do niedzieli” (:1068); pusty: „Nic więcej w planie na ten tydzień” (:2297) i „Nic więcej w tym tygodniu…” (:1076) | „Nadchodzące · 14 dni”, „Nic w planie na najbliższe 14 dni” (sport-panels.tsx:18, 54–60) | średnia | makieta |
| CMSport | w tym panelu „Siłownia · szablon Push · 13 serii” (:2077) | „szablon Push · 13 serii”, bez „Siłownia” (sport-panels.tsx:20–26) | drobna | makieta |
| CMSport | „Rekordy”: „72,5 kg × 5 · wyciskanie”, „5:18 /km · najszybsze tempo”, figura (:1648) | czasy na 5 i 10 km, najdłuższy bieg, „… · najdłuższa trasa”, „… · 1RM” (overview-model.ts:93–137) | średnia | makieta |
| CMSport | „Rekordy” nieaktywne: „Pojawią się, gdy pobijesz pierwszy rekord” (:2297) | „W tym miesiącu jeszcze bez rekordów” (sport-panels.tsx ≈:128) | drobna | makieta |
| CMSport | KPI rekordów: „najlepszy miesiąc od sierpnia” (:1567, 2041) | „w październiku N” (stats-model.ts ≈:99) | drobna | makieta |
| CMSport, CMSportCalendar | brak zmiany miesiąca (:1207–1212) | ‹ „Dziś” › pod tabelą i nagłówek miesiąca nad kalendarzem; przy szukaniu „w całej historii” (sport-history.tsx:94–113, 199–210) | średnia | makieta |
| CMSport „Niezrobiony?” | „…w wybranym dniu tego tygodnia.” (:1495), dni do niedzieli (:1709) | „…w wybranym dniu.” (missed-dialog.tsx:100), 6 najbliższych dni (week-model.ts `moveDays`) | średnia | makieta |
| CMSport, kafle tygodnia | klik w „niezrobiony” i „zrobiony” nic nie robi (:2209) | niezrobiony: menu „Przywróć do planu” / „Przenieś na inny dzień” / „Zapisz wynik”; zrobiony otwiera trening (sport-week.tsx:205–225, 252) | drobna | makieta |
| CMSportCalendar | dymek niezrobionego: tylko „Przywróć do planu” (:2154) | także „Przenieś na inny dzień” i „Zapisz wynik” (item-popover.tsx:148–155), powód pominięcia w plakietce (:189) | średnia | makieta |
| CMActivityDialog, CMGymPlanWhat, CMGymPlanEdit | 12 sportów (:1787), w edycji 10 (:1890) | 16: dochodzą Piłka nożna, Koszykówka, Boks, Narty (activities.ts:9–25; plan-dialog.tsx:335) | średnia | makieta |
| CMActivityDialog, własny sport | pola Nazwa i Kolor (:1346–1349) | także pole wyboru „Z dystansem” (activity-steps.tsx:255–257) | średnia | makieta |
| CMSport „Edytuj trening” | „Anuluj” / „Zapisz zmiany” (:1313) | także „Usuń trening” (activity-dialog.tsx:149–152) | średnia | makieta |
| CMSport „Zapisz wynik” zaplanowanego sportu | okno w krokach (:1729–1735, 2147) | jedno okno „Zapisz wynik” / „Zapisz trening” (activity-dialog.tsx:144, 159) | średnia | do decyzji |
| CMSport, wynik biegu z przyszłą datą | okno wyniku (:2147) | okno „Edytuj bieg” / „Zapisz bieg” (sport-view.tsx:681–685; run-dialog.tsx:181, 195) | średnia | raczej aplikacja (tytuł nie pasuje do czynności) |
| CMSport „Edytuj bieg” | brak podpowiedzi | „Bez czasu bieg zostanie zaplanowany.” (run-dialog.tsx:190) | drobna | makieta |
| CMSportPole | KPI: „Sesje w listopadzie”, „Czas na drążku”, „Nowe figury” (:1567, 2032–2036) | „… w tym tygodniu”, „Sesje w…”, „Czas w…”, „Średnia trudność” (stats-model.ts:44, 202–210) | średnia | makieta |
| CMSportPole | kafel „Ostatnia figura · … · rekord” (:1136) | „Ostatnia sesja” z notatką albo „bez notatki” (sport-own.tsx:13) | średnia | makieta |
| CMSportPole | jedna zakładka „Pole dance” (:2118); „Kolumna „Tydzień” sumuje kilometry biegu.” (:1228) | zakładka na każdy własny sport (sport-history.tsx:84–87); „…liczy sesje: …” (:238) | drobna | makieta |
| CMSport, menu dodawania | ikona siłowni zielona (:2176, 2301) | szara #eef1f5/#334155 (sport-icon.tsx:13) | drobna | makieta |
| CMGymPlanWhen, CMGymPlanEdit | błąd godziny zawsze „Koniec musi być po początku.” (:1421, 1468) | dodatkowo „Podaj godzinę w formacie GG:MM.” (plan-steps.tsx:420; plan-dialog.tsx:469) | drobna | makieta |

##### Sport: pozostałe plansze
| Makieta(y) | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMRunStats | wiersze tabeli nieklikalne (:807) | klik otwiera edycję albo wynik (run-stats.tsx:438–449, 494–507) | średnia | makieta |
| CMRunStats | KPI „Najdłuższy bieg” (:872) | „Najdłuższy bieg w listopadzie” (run-stats-model.ts:94) | drobna | makieta |
| CMRunStats | bez luki: „Z tym biegiem cel tygodnia, 25 km, będzie zrobiony.” (:864) | „Plan tygodnia nie ma luk w kilometrach.” (run-stats.tsx:116) | drobna | do decyzji |
| CMGymLog | okno końca: przełącznik szablonu włączony (:1243), „ciężary z dzisiaj staną się planem na następny raz” (:960) | domyślnie wyłączony (gym-log.tsx:130); „dzisiejsze ćwiczenia i liczba serii staną się planem…” (gym-dialogs.tsx:244); bez szablonu: „Zapisz jako szablon” (:249) | średnia | tekst: makieta; stan domyślny: do decyzji |
| CMGymLog | KPI „zostało N” (:1095) | „N pusta / puste / pustych” (gym-log.tsx:263) | drobna | makieta |
| CMGymLog | filtr partii: Klatka, Barki, Plecy, Nogi, Biceps, Triceps, Brzuch (:1230) | Klatka, Plecy, Barki, Biceps, Triceps, Nogi, Brzuch, Inne (library.ts:4) | drobna | makieta |
| CMGymLog | „Anuluj” zawsze pyta, też „Nic jeszcze nie zapisano.” (:1244) | bez wpisów zamyka od razu (gym-log.tsx:407); przy planowanym dopisek „Trening zostanie w planie.” (:628–630) | drobna | makieta |
| CMGymLog | „Zapisz trening” zawsze aktywny (:865) | nieaktywny do pierwszej serii (gym-log.tsx:410) | drobna | makieta |
| CMGymLog, CMGymSummary | „plan 4 × 5–6 · 72,5 kg” (Log :1158; Summary :928–931) | bez ciężaru (gym-exercise-card.tsx:145; gym-summary.tsx:165) | drobna | makieta |
| CMGymLog, CMGymSummary, CMExerciseDetail | masa ciała nie liczy się do objętości (Log :1142; Summary :930, 947), rozgrzewka się liczy (Detail :1014, 1069) | odwrotnie: masa ciała z profilu się liczy (gym-summary.tsx:173), rozgrzewka nie (model.ts:304), w historii „—” (exercise-detail.tsx:145) | drobna | makieta |
| CMGymSummary | „Duplikuj na inny dzień”: sam komunikat „…wybierz dzień w oknie planowania” (:953) | osobne okno z datą i „Duplikuj” (gym-summary.tsx:511–534), komunikat „Zaplanowano „…”” (:246) | średnia | makieta (okno bez planszy) |
| CMGymSummary | „Zapisz jako szablon”: „ciężary z tego treningu” (:822) | „ćwiczenia i liczba serii” (gym-summary.tsx:280) | średnia | makieta |
| CMGymSummary | „Cel · ostatnia seria wyciskania” (:834); legenda „dziś” (:861) | „Cel · ostatnia seria” + nazwa niżej (:346, 351); „ten trening”, gdy to nie dziś (:482) | drobna | makieta |
| CMGymSummary | trudność „ciężko, ale czysto technicznie” (:944); „drop set na koniec” (:931); nazwy ćwiczeń zwykłym tekstem (:851) | tylko lekko / umiarkowanie / ciężko / maksymalnie (sport-dialog.tsx:300–301); brak takich dopisków; nazwy to linki (gym-summary.tsx:414) | drobna | makieta |
| CMExerciseDetail | „Następny trening” bez statusu i przycisku (:818–824) | status „zaplanowany” / „trwa” (exercise-detail.tsx:227), przycisk „Zapisz trening” (:244–262) | średnia | makieta |
| CMExerciseDetail | rekordy: „Szac. 1RM”, „Najcięższa seria”, „Objętość w treningu”, „Najwięcej powtórzeń”; „72,5 kg × 5” (:1072) | „Szacowany 1RM”, „Najcięższa seria”, „Najwięcej powtórzeń”, „Objętość treningu”; „72,5 × 5” (exercise-stats.ts `exerciseRecords`) | drobna | makieta |
| CMExerciseDetail | wykres: „objętość”, „kg objętości” (:1027, 1055) | „objętość ostatniego treningu”, „kg” (exercise-stats.ts, miary) | drobna | makieta |
| CMExercises | każda nazwa jest linkiem, w menu zawsze „Historia i rekordy” (:811, 815) | nieużywane wbudowane: bez linku i bez tej pozycji (exercises-view.tsx:251–260, 291–296) | drobna | makieta |
| CMWorkoutTemplates | edytor: same dni tygodnia (:846–848) | po wybraniu dni także „Start o” z godziną (template-editor.tsx:324–327) | średnia | makieta |
| CMWorkoutTemplates | „Przerwa w formacie m:ss — od niej liczy się minutnik w treningu.” (:865) | „Przerwa w formacie m:ss, liczy się do szacowanego czasu.” (template-editor.tsx:445) | średnia | makieta (minutnika w kodzie treningu nie znalazłem) |
| CMWorkoutTemplates | „czw. 12.11” / „nieużywany” (:1006–1009); po zapisie jest „Cofnij” (:1081) | „ostatnio …” / „jeszcze nieużywany” (templates-list.tsx:381); bez „Cofnij” (template-editor.tsx:192) | drobna | makieta |

##### Odżywianie
| Makieta(y) | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMNutritionRecipe | w panelu tylko gwiazdka i × (Recipes :1342–1343) | także menu „…” z „Edytuj” i „Usuń” (recipe-sheet.tsx:85–96) | średnia | makieta |
| CMNutritionProduct, wersja edycji | bez usuwania (Recipes :1441) | „Usuń produkt” (product-dialog.tsx:347) i „Nie da się go usunąć, bo jest używany: …” (:285–287) | średnia | makieta |
| CMNutritionPlan (+PlanNext, PlanCopied) | menu „Dodaj” ma tylko przepisy (:1256, 1460) | na dole „Produkt…”, dalej wyszukiwarka, ilość i „Dodaj” (plan-add-menu.tsx:97–153); najpierw przepisy na dany posiłek (:74) | średnia | makieta |
| CMNutritionPlan (+warianty) | karty ze skrótami: „Owsianka”, „Shake białkowy” (:1327–1334, 1398) | pełna nazwa, ucinana (plan-card-menu.tsx:124); tak samo w „Niedziela pusta” i komunikatach | drobna | makieta |
| CMNutritionPlan | dymek: „Plan (ze zjedzonym) podzielony…” (:1507) | „Plan ze zjedzonym podzielony…” (plan-model.ts:118) | drobna | makieta |
| CMNutritionPlan | jeden niepełny dzień: „niepełne: …” (:1506) | „niepełny: …” (plan-model.ts:106) | drobna | makieta |
| CMNutritionPlan | skrót treningu: „Pull”, „Nogi” (:1360) | tytuł treningu ze Sportu (plan-grid.tsx:218) | drobna, niepewne: nie sprawdziłem budowy tytułu | makieta |
| CMNutrition | ikona zależna od przepisu (:1468–1476, 1524); tak samo w tabeli i panelu przepisów (Recipes :1566–1573) | jedna ikona na posiłek (food-ui.tsx:69–79) | drobna | makieta |
| CMNutrition | bilans: „dziś 16:00–17:00 · trwa”, „dziś 16:00–16:58 · zrobiony” (:1491) | „dziś 16:00 · trwa”, „16:00–16:58 · zrobiony” (day-charts.tsx:58–62) | drobna | makieta |
| CMNutrition | „Najczęściej” nieaktywne: „Pojawi się po pierwszych odhaczonych posiłkach” (:1624) | „Pojawi się po dodaniu pierwszego przepisu”; bez odhaczonych pokazuje „najnowsze” (today-panels.tsx:82–89) | drobna | makieta |
| CMNutrition | „Usunięto z śniadania: …” (:1527) | „Usunięto ze śniadania: …” (plate.tsx:168) | drobna | makieta (błąd językowy) |
| CMNutritionAdd | „Wpisz ilość większą od zera, do 2000 g po przeliczeniu.” (CMNutrition :1604) | „Wpisz ilość od 1 do 2000 g po przeliczeniu.” (add-meal-dialog.tsx:311) | drobna | makieta |
| CMNutritionRecipes | „Pokaż wszystkie (33)” (:1769); przy szukaniu „N z 33” (:1328) | „Pokaż więcej”, po 50 (products-table.tsx:115); przy szukaniu „N z liczby trafień” (:108) | drobna | makieta |
| CMNutritionProduct | zebrany wybór w kroku 2: sama nazwa (Recipes :1734) | „nazwa · na 100 g” (product-dialog.tsx:306) | drobna | makieta |
| CMNutritionProduct otwarte z przepisu | w krokach brak podtytułu (Recipes :1425) | „Po zapisie wrócisz do przepisu, a produkt trafi do składników.” (product-dialog.tsx:305) | drobna | makieta |
| CMNutritionRecipe | „Do planu”: komunikat bez „Cofnij” (Recipes :1652) | zapis przez wspólny mechanizm z „Cofnij” (recipes-view.tsx:192; use-food-save.ts:17) | drobna | makieta |

#### 2. Stany aplikacji bez planszy
**Sport, ekran główny**
- Pasek „Niedokończony wpis: … Dokończ / Odrzuć” (sport-view.tsx:534–549) i komunikat „Zapisać nowy trening siłowy? / Otwórz wpis” (:339).
- „Do potwierdzenia” i „Pokaż kolejny (N)” (sport-now.tsx:113–125).
- Tydzień bez celów (sport-week.tsx:83), „Ustaw cele” (sport-empty.tsx:163), brak zrobionych treningów w miesiącu (sport-time.tsx:97).
- Planowanie: „Szukam wolnych godzin…” i „Nie udało się sprawdzić Kalendarza…” (plan-steps.tsx:380–383).

**Bieganie** (run-stats.tsx)
- Pusty ekran „Nie ma jeszcze zapisanych biegów” (:214).
- „Nie ma zaplanowanego biegu.” z przyciskiem „Zaplanuj bieg” (:116, 144–146).
- Plakietki „do potwierdzenia” i „niezrobiony” (:457–458), puste miesiące (:406, 472), opisy nieaktywnych przycisków (:159, 184).

**Wpis siłowy**
- Tryb edycji z „Gotowe” (gym-log.tsx:402–404, 423), okno „Zmienić szablon?” (:641–656), błędy daty, startu i czasu (:174–180).
- „Ta seria się nie zapisała. Ponów”, „Uzupełnij wagę w profilu…” (gym-exercise-card.tsx:262–268), „Nie ma jeszcze ćwiczeń tej partii.” (gym-dialogs.tsx:151).

**Podsumowanie, ćwiczenia, szablony**
- Okno „Duplikuj na inny dzień” (gym-summary.tsx:511–534), nieaktywne „Następny…” i „Rekordy” (:310, 333).
- Ćwiczenie bez treningów (exercise-detail.tsx:315–320), brak treningów w 3 miesiącach (:107), za mało danych na wykres (:373), wersje dla masy ciała, czasu i dystansu.
- Błąd „Takie ćwiczenie jest ukryte…” (exercise-dialog.tsx:80).
- „Nie masz jeszcze szablonów” (templates-list.tsx:234–245), pusta zakładka (:427), błędy edytora (template-editor.tsx:435, 438).

**Odżywianie, Dziś**
- Konto bez przepisów (plate.tsx:173–179; add-meal-dialog.tsx:247).
- Brak wagi: „bez celu, brak wagi” (today-view.tsx:34) i „Podaj wagę” (day-charts.tsx:182).
- Dzień bez treningu (:65), kilka treningów z „Razem.” (:102), brak dystansu (:42), trening do potwierdzenia (:60).
- Pozycja „pominięte” (plate.tsx:69), cel inny niż utrzymanie (today-view.tsx:47; day-charts.tsx:116).
- Zakupy bez planu: „Zaplanuj posiłek, a jego składniki…” (today-panels.tsx:30).
- „Widać 50 z N…” w oknie dodawania (add-meal-dialog.tsx:55).

**Odżywianie, Plan**
- Wybór produktu w „Dodaj” i „Nie masz jeszcze przepisów…” (plan-add-menu.tsx:90, 105–153).
- Brak wagi (plan-model.ts:124, 146), nieaktywne „Kopiuj listę” i błąd schowka (shopping-list.tsx:40, 118).
- Tydzień od niedzieli: „Sobota pusta”, „Do soboty” (plan-model.ts:43).

**Odżywianie, Przepisy**
- Okno „Edytuj przepis”: jedno okno, 760 px (recipe-dialog.tsx:407–431).
- „Nie masz jeszcze przepisów” (recipes-table.tsx:182–190).
- Usunięcie przepisu z „· z planu zniknęła N…” (recipes-view.tsx:136).
- Usunięcie własnej wersji produktu z biblioteki (product-dialog.tsx:145).

#### 3. Sprawdzone, bez różnic
CMSportClosed, CMSportEmpty, CMRunDialog, CMRunWhen, CMRunHow, CMRunResult, CMRunResultHow, CMActivityWhen, CMActivityHow, CMGymPlan, CMGymPlanRun, CMExerciseNew, CMNutritionClosed, CMNutritionPending, CMNutritionRecipeAdd.

#### 4. Niesprawdzone do końca
- Wszystkie 36 plansz przeczytałem razem z kodem. Obrazu aplikacji nie widziałem, więc odstępy, kolory i ucinanie tekstu są niesprawdzone.
- Zrzut zrobiłem tylko dla CMGymLog. Notatka z prawej (320 px) zgadza się z aplikacją.
- Kolor ikony partii „Brzuch”: aplikacja nie ma jej na liście kolorów (gym-dialogs.tsx:16–24). Koloru zastępczego nie sprawdziłem.

Pominięte: testy, dane przykładowe, telefon. Ryzyko: część numerów linii w Sporcie pochodzi z wcześniejszego czytania, więc przed edycją szukaj po cytacie. Pliki w repo bez zmian, doszedł tylko zrzut w ignorowanym `test-results`. Na początku zapisałem też teksty makiet Sportu i Odżywiania do wspólnego `scratchpad/m/`, co mogło nadpisać pliki innego agenta o tych samych nazwach.

## Pieniądze, nauka, hasła, podróże

Ścieżki: makiety w `docs\design\mockups\` (skrót `CMMoney:1097` = `CMMoney.dc.html`, linia 1097). Aplikacja w `...\audyt-reszta\src\features\<moduł>\`. Poza jednym zastrzeżeniem (na końcu) wszystkie różnice poprawiłbym w makiecie.

#### 1. Różnice

##### PIENIĄDZE (`money/`)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMMoney, CMMoneyPrev: wykres dzienny | dymek „Limit i słupki nie obejmują podróży, bo mają własny budżet”; legenda „w limicie, ponad limit, stałe, limit” (1097); słupki i suma dnia bez podróży (1408-1409, 1591) | „Limit nie obejmuje podróży, bo mają własny budżet” (daily-chart.tsx:44); osobny segment i pozycja legendy „podróże” (:70-73), czasem „ponad skalę” (:76-81); suma w dymku z podróżami (:29, :235) | duża | makieta |
| CMMoney: „Importuj wyciąg” | tylko toast „Import wyciągu otworzy kreator: plik CSV z banku → mapowanie kolumn” (1636) | okno w 3 krokach „Plik / Konto i kolumny / Podgląd” (import-dialog.tsx:26, 152-190) | duża | makieta (nowa plansza) |
| CMMoneySubs: „Importuj z CSV” | tylko toast (1331) | okno CsvImportDialog (subs-view.tsx:282-291) | średnia | makieta (nowa plansza) |
| CMMoneyAdd, CMMoneyTransfer, CMMoneyAccount, CMMoneySubsAdd: daty | pola tekstowe „dd.mm” / „dd.mm.rrrr” z błędami „Data od 01.09 do 30.11, np. 12.11.”, „Data od jutra, np. 01.12.2026.”, „Dzień od 01.11 do dziś, np. 17.11.” (1177, 1180, 1204) | przycisk z kalendarzem, bez tych błędów (transaction-dialog.tsx:425, 445; account-dialog.tsx:215-224, tam też skróty Dziś/Wczoraj) | średnia | makieta |
| CMMoneyAccount: konto domyślne | przełącznik wygląda na klikalny, „Zaznaczone od razu przy nowej transakcji.” (1207) | na koncie domyślnym zablokowany, z dopiskiem „Zmienisz to na innym koncie.” (account-dialog.tsx:242-244) | średnia | makieta |
| CMMoneySubs: panel Kalendarz | „blok przypomnienia dzień przed płatnością” (1319); przełącznik „Kartka na ekranie Dziś” / „dzień przed płatnością, np. „Jutro: Netflix”” (965) | „w dniu płatności” (subs-panels.tsx:103); „Odnowienia na ekranie Dziś” / „w przycisku „Odnowienia” dzień przed płatnością i w jej dniu” (:122-123) | średnia | makieta |
| CMMoneySubs: KPI „Następne odnowienie” | jeden wiersz Kalendarz „blok dd.mm” / „bez bloku”; „Blok w Kalendarzu i kartka na Dziś pojawiają się dzień przed płatnością.” (1296) | wiersze Subskrypcja, Termin, Kalendarz „przypomnienie dd.mm”; „W Kalendarzu widać je w dniu płatności. Przypomnienie pojawia się dzień wcześniej. Na ekranie Dziś są w przycisku „Odnowienia”…” (model.ts:434, 481-487) | średnia | makieta |
| CMMoneySubsCards: stopka karty | „kalendarz dd.mm” / „bez kalendarza” (1215); „Wstrzymana od 03.01” (1213) | „przypomnienie dd.mm” / „bez przypomnienia” (model.ts:239-240, subs-list.tsx:377); samo „Wstrzymana” (subs-list.tsx:364) | średnia | makieta |
| CMMoney: KPI „Następna płatność” | wiersze Płatność, Termin; „…Przypomnienie jest w Kalendarzu dzień wcześniej.” (1577); pusty: „Żadna subskrypcja nie odnawia się w najbliższych 30 dniach.” | dodatkowo „Z konta” albo „Wyjazd”; „…Przypomnienie przyjdzie dzień wcześniej.” (model.ts:398, 404); pusty: „W najbliższych 30 dniach nie ma odnowień ani płatności za wyjazdy.” (:411) | średnia | makieta |
| CMMoney, CMMoneyPrev: dymki pozostałych KPI | „Zostało do wydania” bez „Zostaje z przychodów” (1572); „Wydatki” bez zapasu (1575); miniony miesiąc: Dokładnie, W tym podróże, Wydatków, Suma limitów (1568); „Największy wydatek” bez wierszy (1569) | „Zostaje z przychodów” (model.ts:298); „Zapas do planu” / „Ponad plan” (:385); miniony miesiąc dodatkowo „Dziennie bez podróży” i „W tym stałe płatności” (:330-337); „Kategoria” (:344) | drobna | makieta |
| CMMoneySubs: inne KPI | „Koszt miesięczny” bez „Wstrzymane”, choć Disney+ jest wstrzymany (1293) | wiersz „Wstrzymane” (model.ts:448); „Do zapłaty” ma też „Udział w wydatkach bez podróży” (:469) | drobna | makieta |
| CMMoney: okienko limitu | puste pole to błąd „Podaj kwotę od 10 zł.”; limit automatyczny wpisany w pole (1128, 1419-1422) | puste dozwolone; podpowiedź „bez limitu” / „automatyczny” (budgets.tsx:263-273, 296) | drobna | makieta |
| CMMoney, CMMoneyPrev: panel Płatności | nazwa wyjazdu to zwykły tekst (1073); zawsze „Brak płatności w najbliższych 30 dniach” (1619) | link „Otwórz wyjazd” (month-panels.tsx:71-78); w minionym miesiącu „Bez stałych płatności w tym miesiącu” (:53) | drobna | makieta |
| CMMoneyAdd: stała płatność | „Odnowienie trafi do Kalendarza dzień wcześniej.” (1470); toast „· w kalendarzu dzień wcześniej” (1475) | „Przypomnienie dzień wcześniej.” (transaction-dialog.tsx:519); „· przypomnienie dzień wcześniej” (:191) | drobna | makieta |
| CMMoneySubs: filtr w sekcji 02 | przycisk „Pokaż wszystkie” (991) | chip z kropką, nazwą i X, „Usuń filtr: …” (subs-view.tsx:178-183) | drobna | makieta |
| CMMoneySubs: „Wniosek” | zawsze aktywny (1322-1323) | nieaktywny bez dwóch chmur: „Pojawi się, gdy będziesz mieć co najmniej dwie aktywne chmury z ceną” (subs-panels.tsx:138) | drobna | makieta |
| CMMoneySubs: okno subskrypcji | „Odnowienie pokażemy w kalendarzu dzień wcześniej.” (1056); błąd „Wpisz datę jako dd.mm.rrrr, np. 17.12.2026.” (1066) | „Przypomnimy dzień przed płatnością.” (subscription-dialog.tsx:365); „Podaj datę od jutra, np. …” (:248) | drobna | makieta |

##### NAUKA (`learn/`)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMLearnCoursesAdd, CMLearnCoursesList, krok 2 „Ile ma lekcji?” | tylko „Liczba lekcji” i „Ukończ do” (CMLearnCourses:1323-1326) | także „Długość lekcji” (min, domyślnie 30, błąd „Podaj od 5 do 480 minut.”) (course-dialog.tsx:209-230) | duża | makieta |
| te same: „Ukończ do” | pole „dd.mm.rrrr” z błędem „Wpisz datę jako dd.mm.rrrr, nie wcześniej niż dziś.” (1325) | kalendarz i „Wyczyść”, bez błędu (course-dialog.tsx:237-247) | średnia | makieta |
| CMLearnCourseTerm | data jako tekst, ten sam błąd (1263, 1265, 1303, 1305) | kalendarz, „Wybierz datę, nie wcześniej niż dziś.” (term-form.tsx:187, 217) | średnia | makieta |
| CMLearnCourseSheet | karta Platforma / Ukończ do bez przycisku (1246) | przycisk „Edytuj” otwiera „Edytuj kurs” (course-sheet.tsx:161-162) | średnia | makieta |
| CMLearnCourses: menu wiersza | Otwórz kurs / Przenieś do… / Usuń kurs (1219) | Otwórz kurs / **Edytuj** / Przenieś do… / Usuń kurs (courses-table.tsx:214-230) | średnia | makieta |
| CMLearnBooksAdd, CMLearnBooksFinish: data skończenia | pole „dd.mm.rrrr”, „Wpisz datę jako dd.mm.rrrr.” (CMLearnBooks:1280) | kalendarz ze skrótami Dziś/Wczoraj, „Wybierz datę skończenia.” (book-dialog.tsx:328-344) | średnia | makieta |
| CMLearnBooksAdd, krok 2 | „Postęp N%” tylko w jednym oknie edycji (1284, 1506) | także w kroku 2 (book-dialog.tsx:395) | drobna | makieta |
| CMLearnBooks: dymki KPI | „Czas czytania dodaje nawyk „Czytanie 20 min”.” (1536); „Kursy to lekcje i bloki w Kalendarzu, czytanie to nawyk…” (1540) | „Książki liczą strony. Czas czytania dodaje nawyk „…”.” (model.ts:253); „Kursy: śr 1:00 … (lekcje i bloki „Kursy” w Kalendarzu). Czytanie: nawyk „…”, pt–pn po 20 min…” (:274-276) | drobna | makieta |
| CMLearnBooks: przycisk Gatunki | nieaktywny, gdy nic nie przeczytano w tym roku: „Pojawią się po pierwszej przeczytanej książce” (1546) | nieaktywny tylko bez książek i gatunków: „Pojawią się po pierwszej książce”; inaczej panel z „Brak przeczytanych w 2026.” (books-side.tsx:36, 65) | drobna | makieta |
| CMLearnCourses: podtytuł kursu | „TryHackMe · ścieżka · 32 lekcje”, „Udemy · 22 h wideo · 64 lekcje” (1432-1433) | zawsze „Platforma · N lekcji” (course-feature.tsx:90, course-sheet.tsx:125) | drobna | makieta |
| CMLearnCourses, panel „Kursy w toku” w CMLearnBooks (1542) | inicjały i kolor osobne dla kursu | inicjały i kolor platformy (6, w tym „Inna”) (model.ts:9-21) | drobna | makieta |
| CMLearnCourses: dymki KPI | „„Ukończ lekcję” przesuwa blok na następną.” (1597); „…czytanie to minuty z nawyku czytania…” (1599) | „Blok „Kursy” w Kalendarzu.” (model.ts:347), czasem wiersz „Temat” (:344); „…minuty z nawyku „…”, N × 20 min. Ta sama liczba jest w Książkach.” (:319-322, 372) | drobna | makieta |
| CMLearnCourses: toast po kilku lekcjach | „Ukończono: <lekcja>” (1476) | „Ukończono N lekcji · +… dziś” i przycisk „Nie licz czasu” (courses-view.tsx:49-53, 140-145) | drobna | makieta |
| CMLearnCourses: cel tygodnia | maks. 20 h (1632) | maks. 40 h (courses-side.tsx:66) | drobna | makieta |

##### HASŁA (`passwords/`, `vault/`; plik CMPasswords)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMPasswords i warianty z otwartym sejfem: pasek sejfu | „AES-256-GCM · **Argon2id** · serwer nie widzi haseł”, tak samo w dymku (1080) | „AES-256-GCM · **PBKDF2** · serwer nie widzi haseł” (vault-bar.tsx:20, 24) | średnia | makieta |
| CMVaultSetup: wymagania | 3: „min. 12 znaków”, „małe i wielkie litery”, „cyfra i symbol” (1415) | 4, trzecie to „bez łatwych wzorów” (vault-setup.tsx:39-43) | średnia | makieta |
| CMVaultSetup: błędy | tylko „Hasła się różnią.” (ok. 1171) | także „Powtórz hasło.” (vault-setup.tsx:46) i „Zaznacz, że rozumiesz.” (:150-152) | drobna | makieta |
| CMPasswords: ostrzeżenia w szczegółach | „Sejf był zresetowany — ustaw nowe hasło.”, „Ma mniej niż 12 znaków albo brakuje cyfr i symboli.” (1396) | „Ten wpis nie ma hasła. Ustaw nowe.”, „Jest za krótkie albo za proste.” (entry-details.tsx:167, 169) | drobna | makieta |

##### PODRÓŻE: lista (`travel/`; plik CMTravel)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMTravel i warianty: mapa wyjazdów | statyczny rysunek bez sterowania (1455-1475) | żywa mapa: „Przybliż”, „Oddal”, „Pokaż całość” i podpis OpenFreeMap / OpenMapTiles / OpenStreetMap (travel-map.tsx:57-68; base-map.tsx:228-258) | średnia | makieta |
| CMTravelAdd: daty | pola „dd.mm.rrrr” (1548-1549), „Wpisz obie daty jako dd.mm.rrrr, np. 23.04.2027.” i podobne (1775) | kalendarze (trip-form-dialog.tsx:230-243), „Wybierz obie daty.” / „Wybierz datę wyjazdu.” / „Wybierz datę powrotu.” (:63-74) | średnia | makieta |
| CMTravelAdd: po zapisie | zostaje lista z zaznaczonym wierszem i toastem (1796-1797) | otwiera się strona wyjazdu `/podroze/<id>` (trip-form-dialog.tsx:157-158) | średnia | makieta |
| CMTravel: panel Budżet | „Bez limitu miesiąca, liczy się budżet wyjazdu.” (1433) | to samo i „W 2026 wydane X.” (travel-side.tsx:89) | drobna | makieta |
| CMTravel: KPI „Do zapłaty” przy zerze | zawsze „Wszystko opłacone” (1664) | „Brak rezerwacji”, gdy nie ma żadnej (list-model.ts:52) | drobna | makieta |
| CMTravelAdd: „Zabierz na wyjazd” | przy bloku tylko termin (1562) | czasem też „N zadań do zrobienia” (keep-picker.tsx:12, 69) | drobna | makieta |

##### PODRÓŻE: wyjazd (`travel/`; plik CMTrip)
| Makieta | makieta ma | aplikacja ma | waga | poprawić |
|---|---|---|---|---|
| CMTrip i warianty: dojazdy w planie dni | punkty idą jeden pod drugim, nic między nimi (1430-1438) | między punktami wiersz dojazdu, np. „Pieszo 12 min · 0,9 km”, z menu Pieszo / Samochodem / W linii prostej „pociąg, metro, prom” (day-plan.tsx:201, 341-359; model.ts:529-531) | duża | makieta |
| CMTrip: mapa trasy | schemat SVG bez sterowania (1398-1419); legenda „pieszo”, „metro, tramwaj, pociąg” (1421) | mapa ulic z +, − i „Pokaż całość”; na niej przełącznik „Pieszo / Samochodem” (route-map.tsx:152-169); legenda „pieszo / samochodem / linia prosta” (:187-191) | duża | makieta |
| CMTrip: lot w planie dni | zwykły punkt: numer, miejsce, „Brak kwoty” (1421-1438, 1847), X „Usuń” (1850), liczony jako „punkt” (1837) | samolot zamiast numeru, „numer · miasto → miasto”, „w rezerwacji”, bez „Usuń” (day-plan.tsx:218, 232, 252, 283); nagłówek „2 punkty · lot” (:48-51) | średnia | makieta |
| CMTripPlace | puste pole: „W pobliżu noclegu” i propozycje (1900); brak wyników to sam tekst „Nic nie znaleźliśmy. Zmień nazwę albo kliknij miejsce na mapie.” (1544); podpis „© dane mapy” (1557) | puste pole: „W tym wyjeździe” (place-picker.tsx:169); przy braku wyników także „Enter: szukaj dokładniej” (:160-166); stan „Szukam…” (:169); pełny podpis map (base-map.tsx:18-22) | średnia | makieta |
| CMTripEdit: szablon pakowania | 3 opcje: Miasto · zima, Góry, Plaża (1657) | 4., „Bez listy” (edit-trip-dialog.tsx:23) | średnia | makieta |
| CMTripEdit: osoby | maks. 12 (2015) | maks. 20 (edit-trip-dialog.tsx:26, 170) | drobna | makieta |
| CMTripEdit: komunikaty | przy Pieniądzach zawsze „plan i wydatki wyjazdu” (1595) | po przełączeniu „zapłacone X dojdzie do / zniknie z Pieniędzy i sald kont…” (:97-101); po zmianie szablonu „Z obecnej listy zostaną rzeczy własne i odhaczone, reszta zniknie.” (:247); „N rezerwacji ma daty poza nowym terminem. Popraw je po zapisie.” (:203) | drobna | makieta |
| CMTrip: KPI „Do wyjazdu” | „Długość: 4 noce”; „W dniu wyjazdu karta wyjazdu pojawi się na Dziś.” (2063) | „5 dni, 4 noce” (trip-view.tsx:56); „Od 7 dni przed wyjazdem jest też na Dziś.” (:58) | drobna | makieta |
| CMTrip: KPI „Zaplanowane dni” | „Dni z co najmniej jednym punktem planu.” (2066) | „…punktem planu albo lotem.” (trip-view.tsx:92) | drobna | makieta |
| CMTripNew: KPI „Do zapłaty za rezerwacje” | zawsze „Kody skopiujesz w panelu Rezerwacje.” (2065) | bez rezerwacji „Kody rezerwacji będą w panelu Rezerwacje.” (trip-view.tsx:80) | drobna | makieta |
| CMTrip: stopka planu | „…w Kalendarzu, godziny lokalne” (2077) | przy innej strefie także „(Lizbona −1 h)” (day-plan.tsx:328) | drobna | makieta |
| CMTripBooking: zła data powrotu lotu | ogólny błąd „Data w terminie wyjazdu (…), godzina 00:00–23:59.” (1953) | „Powrót: data po wylocie i w terminie wyjazdu.” (schemas.ts:107 i dalej) | drobna | makieta |

#### 2. Stany w aplikacji bez planszy
- **Pieniądze:**
  - import wyciągu (3 kroki, błędy, pominięte, podsumowanie) i import subskrypcji z CSV;
  - edycja transakcji, także płatności i zwrotu rezerwacji;
  - „Brak transakcji / W tym miesiącu nic jeszcze nie ma.”, „Brak subskrypcji”, „Brak aktywnych subskrypcji z ceną.”, „Żadne konto nie miało jeszcze salda.”;
  - tylko w skrypcie makiety: usuwanie kategorii z przenoszeniem, edycja i usuwanie subskrypcji, archiwum kont. Przy wstrzymanej subskrypcji okno usuwania nie ma „Wstrzymaj” (subs-view.tsx:327, 332).
- **Nauka:**
  - „Edytuj kurs”; tylko w skrypcie: „Edytuj książkę”, okno Gatunki, edycja bloków i listy lekcji w panelu kursu;
  - pusta biblioteka i brak kursów;
  - książka bez liczby stron („Podaj liczbę stron”);
  - „Pokaż następne (n)” przy ponad 20 książkach bez gatunku.
- **Hasła:**
  - pusty sejf „Brak haseł”;
  - „Odrzucić nowe hasło?”, „Potwierdź hasłem głównym”;
  - „Sejf wymaga nowoczesnej przeglądarki i połączenia HTTPS.”;
  - „Wczytywanie sejfu…”, „Nie udało się wczytać sejfu.” / „…haseł.”, „Sprawdzamy hasła” i błąd sprawdzania;
  - blokada po 5 próbach „Spróbuj za m:ss”, „Nieczytelne hasło”, wpis zmieniony w innej karcie;
  - tylko w skrypcie: edycja hasła, usuwanie kategorii z przenoszeniem.
- **Podróże, lista:** „Brak nadchodzących wyjazdów” (w skrypcie jest `open=past`), wyjazd w trakcie „dzień N z M”, „Brak wyjazdów w tym widoku.”, „Szukamy miejsca na mapie…”, „Miasta nie ma w bazie mapy…”.
- **Podróże, wyjazd:**
  - KPI „Dzień wyjazdu” (w trakcie) i „Po powrocie” (trip-view.tsx:50);
  - pusta lista pakowania z linkiem „Edytuj wyjazd” (packing-panel.tsx:55-59);
  - nadpłata, także w oknie zwrotu (bookings-panel.tsx:74, refund-dialog.tsx:72);
  - wyjazd poza Kalendarzem albo poza Pieniędzmi: inne teksty w oknach rezerwacji, punktu, zwrotu i usuwania;
  - dopłata do częściowo opłaconej rezerwacji i kilka wpłat (booking-dialog.tsx:147-156);
  - tylko w skrypcie: „Zapisz zwrot”, „Usunąć rezerwację?”, edycja rezerwacji, otwarte panele Rezerwacje i Budżet. Teksty przy zwykłych danych są zgodne.

#### 3. Plansze bez własnych różnic
Mogą w nich zostać różnice wspólnego ekranu w tle.
- Pieniądze: CMMoneyCategory
- Nauka: CMLearnBooksTable, CMLearnBooksGenres, CMLearnCoursesBlocks, CMLearnCoursesNoRead
- Hasła: CMPasswordAdd, CMPasswordCategories, CMVaultLocked, CMVaultReset
- Podróże: CMTravelDelete, CMTravelEmpty, CMTripPoint, CMTripDeposit, CMTripPacking

#### 4. Nie w pełni sprawdzone
- Wszystkie plansze porównałem z kodem i skryptami makiet. **Nie renderowałem żadnej** i nie widziałem działającej aplikacji, więc odstępy, kolory i ułożenie etykiet na mapach są niesprawdzone.
- Zastrzeżenie, **niepewne**: przy „Argon2id / PBKDF2” wskazuję makietę, bo aplikacja nazywa tak własne szyfrowanie. Nie sprawdzałem samej funkcji szyfrującej. Jeśli zamiarem był Argon2id, to decyzja o bezpieczeństwie, a nie poprawka tekstu.

Pominąłem różnice w danych przykładowych i kilka tekstów pojawiających się tylko w rzadkich warunkach. W repo nic nie zmieniłem, testów nie uruchamiałem.

## Projekty i strony

Ścieżki w tabelach są skrócone względem ``:
- makiety: `docs/design/mockups/<Nazwa>.dc.html`;
- aplikacja „Projekty”: `src/features/projects/`;
- aplikacja „Strony”: `src/features/pages/` (inne foldery podaję w całości).

„~” przy numerze oznacza linię przybliżoną.

**Najważniejsze:**
- P1: blok w Kalendarzu w oknie zadania działa inaczej.
- S1: nagłówek na planszach Stron nie ma dwóch ikon.
- S2: przypięte strony mają w aplikacji osobną sekcję „Ulubione”.

### 1. Różnice

#### Projekty

| # | Makieta(y) | makieta ma | aplikacja ma | waga | co poprawić |
|---|---|---|---|---|---|
| P1 | CMProjectTask (i nowe zadanie, krok 2) | „Blok w Kalendarzu” jako lista wyboru: „Bez bloku / przypniesz później”, istniejące bloki projektu, „Nowy blok… / dzień i godziny” (CMProject:1405, 1754) | przełącznik „Zaplanuj blok w Kalendarzu” z „Liczy się do czasu projektu (plan X h w tygodniu)” i polami Dzień/Od/Do; istniejącego bloku nie da się wybrać (task-dialog.tsx:180–232, 317–369) | duża | makieta, chyba że wybór istniejącego bloku ma wrócić (decyzja) |
| P3 | CMProjectList | zadanie bez bloku: zielony przycisk „Przypnij”, otwiera zadanie (CMProject:1379) | „—” (tasks-list.tsx:90–94) | średnia | decyzja, razem z P1 |
| P4 | CMProjectTask | w „Kamień” tylko kamienie (CMProject:1749) | dodatkowo „Bez kamienia” (task-dialog.tsx:132); pole znika, gdy projekt nie ma kamieni (166, 312) | średnia | makieta |
| P5 | CMProjectsAdd (krok 2), CMProjectTask, CMProjectEdit | daty to pola tekstowe „dd.mm.rrrr” (CMProjects:1415–1416, 1421; CMProject:1404, 1408, 1445–1446, 1453) | przycisk z ikoną kalendarza: data albo „Wybierz”, obok „Wyczyść” (add-project-dialog.tsx:57–62; DateField w src/features/sport, sport-dialog.tsx) | średnia | makieta |
| P6 | CMProjectEdit | wymaga startu i terminu, „Termin musi wypadać po starcie.” (CMProject:1837, 1848), i co najmniej 1 kamienia, „Dodaj co najmniej jeden kamień.” (1858) | daty i kamienie nieobowiązkowe; „Termin nie może być przed startem.” (edit-project-dialog.tsx:245, 64) | średnia | makieta |
| P7 | CMProjects (przeniesienie projektu z blokami do „Planowane”) | „Wstrzymać „X”?” / „Wstrzymaj projekt” (CMProjects:1597–1599, 1667) | „Przenieść „X” do planowanych?” / „Przenieś projekt”, „Stały blok wróci po „Zacznij teraz”.” (leave-dialog.tsx:21) | średnia | makieta |
| P8 | CMProjectsAdd, CMProject | błędy formatu wpisanej daty (CMProjects:1764, 1772; CMProject:1757, 1836, 1445, 1848) | przy wyborze z kalendarza ich nie ma; jest „Wybierz datę każdego kamienia.” (add-project-dialog.tsx:146) | drobna | makieta, razem z P5 |
| P9 | CMProjectEdit | „Bloki w Kalendarzu” zawsze (CMProject:1432) | ukryte przy stanie „Zrobiony” (edit-project-dialog.tsx:216) | drobna | makieta |
| P10 | CMProjectsAdd, CMProjectsBlocks | godziny w tygodniu do 20 (CMProjects:1778) | do 40 (series-form.tsx:104) | drobna | makieta |
| P11 | CMProjects (tabela) | aktywny projekt bez planu: „—” (CMProjects:1656) | zawsze „0:00 / X:00” (projects-table.tsx:170) | drobna | decyzja |
| P12 | CMProjects (nieaktywne „Wymaga uwagi” i „Terminy”) | „Wszystkie projekty w toku idą na czas”; „Brak terminów w projektach w toku” (CMProjects:1827 i obok) | „Wszystko idzie na czas: żaden projekt w toku nie ma prognozy później niż 3 dni przed terminem.” (portfolio-side.tsx:142); drugi tekst z kropką (160) | drobna | makieta |
| P13 | CMProjects (okienko „Terminy”) | tytuły zwykłym pogrubieniem (CMProjects:1306) | tytuły są linkami do projektów (portfolio-side.tsx:178–184) | drobna | makieta |
| P14 | CMProjects (KPI) | „opóźnienie -N dni” przy zapasie (CMProjects:1685, błąd makiety); „0 dni”; „plan tygodnia zrobiony” | „zapas N dni” (kpis.ts:45); „dziś” (75); „nic na ten tydzień” (91) | drobna | makieta |
| P15 | CMProjects | podpis „wszystko zamknięte” (CMProjects:1729) | „bez zadań” (model.ts:240) | drobna | makieta |
| P16 | CMProjectEdit | po zapisie: „Zapisano „X” · planowany” (CMProject:1827) | „„X” → Planowane” (portfolio-view.tsx:95) | drobna | makieta |
| P17 | CMProject („Dziennik”) | powód nieaktywności „Pojawi się po pierwszej zmianie w projekcie” (CMProject:1895); 6 najnowszych wpisów (1917) | „Jeszcze nic się nie wydarzyło.” (project-side.tsx:69); wszystkie wczytane (328) | drobna | makieta |
| P18 | CMProject („Czas i bloki”) | bez limitu i bez pustego stanu (CMProject:1292–1294) | 6 bloków + „i jeszcze N bloków w Kalendarzu” (project-side.tsx:172), „Jeszcze nic.” (186) | drobna | makieta |
| P19 | CMProject (projekt zakończony) | etykieta „Zrobiony” (CMProject:1549, 1725) | „Oddany” (model.ts:143) | drobna | jedno słowo dla obu stron (decyzja) |
| P20 | CMProject (dymki KPI) | „Termin” z wierszem „Dziś: 17. dzień z 45” (CMProject:1726); wiersz „W blokach” i „jutro” przy następnym bloku (1727) | tylko Start i Termin, a bez terminu „Start i termin dodasz w „Edytuj”.” (kpis.ts ~175–181); „Zaplanowane w tym tygodniu” i sama data (~189) | drobna | makieta |
| P21 | CMProjectTask | brak błędu za krótkiego bloku | „Blok musi trwać co najmniej 15 minut.” (schemas.ts:70) | drobna | makieta |

#### Strony

| # | Makieta(y) | makieta ma | aplikacja ma | waga | co poprawić |
|---|---|---|---|---|---|
| S1 | wszystkie 25 plansz CMPage* | nagłówek zaczyna się od „rhytm /”, bez ikony paska bocznego; po prawej „Zapisano”, gwiazdka, „…”, bez dzwonka (CMPage:1213–1214, widać na zrzutach) | zawsze ikona „Schowaj pasek boczny” i dzwonek powiadomień (src/components/shell/module-header.tsx:31, 58). Makiety Projektów mają obie ikony | średnia | makieta |
| S2 | CMPage* (gwiazdka i pasek boczny) | gwiazdka tylko się przełącza, strona zostaje w „Strony” (CMPage:1274) | ulubiona strona przechodzi do osobnej sekcji „Ulubione” (src/components/shell/app-sidebar.tsx:627–648); wiersz strony ma też menu „…” (page-menu.tsx) | średnia | makieta |
| S3 | CMPageIcon, CMIconPicker | 6 grup emoji i ok. 38 ikon, bez „Ostatnie” (CMIconPicker:29, 34; ta sama wersja w CMDatabase:1234, 1345–1349) | sekcje „Ostatnie” i „Wszystkie” (icon-picker.tsx:201–214, 275–279, 333), pełny zestaw Lucide, dodatkowe grupy emoji „Ludzie” i „Flagi” | średnia | makieta |
| S4 | CMEditor, CMPageRow, CMPageRowFull (blok zdjęcia) | samo zdjęcie i podpis (CMEditor:73) | po najechaniu „Powiększ zdjęcie” i „Pobierz zdjęcie”, do tego podgląd na cały ekran (editor/blocks.tsx:127–136, editor/image-preview.tsx) | średnia | makieta |
| S5 | CMPageBoard | kolumny tylko z opcji; wiersz bez wartości znika z tablicy (CMDatabase:1745) | na końcu dochodzi „Bez statusu” albo „Bez wyboru”, gdy są takie wiersze (page-model.ts:1155–1160) | średnia | makieta |
| S6 | CMModules (okno limitu, Free) | „Możesz też zwolnić miejsce: usuń z konta moduł, którego nie używasz. Jego dane zostaną.”; przycisk „Porównaj plany” (CMModules:50) | ogólne „…ukończ, zarchiwizuj albo usuń coś, czego nie używasz. To, co już masz, zostaje.”; przycisk „Porównaj plany · 19 zł / mies.” (src/features/plan/limit-dialog.tsx:34, 59) | średnia | tekst: aplikacja (moduły się usuwa z konta, nie kończy); przycisk: makieta |
| S7 | CMModules (menu „+”, Pro i Ultra) | nagłówek „Dodaj moduł” (CMModules:89) | „Dostępne moduły” (src/features/modules/module-menu.tsx:52) | drobna | makieta |
| S8 | CMPageBoard, CMPageCards, CMPageList | „Żaden wiersz nie pasuje.” tylko w tabeli (CMDatabase:1847 `view === 'table'`, 1284) | także na tablicy, kartach i liście (view/database-view.tsx:247–248) | drobna | makieta |
| S9 | CMPageImport | przy błędzie dopasowania nieaktywny przycisk zachowuje „Dodaj N wierszy” (CMDatabase:1811) | zmienia się na „Dodaj wiersze” (view/import-dialog.tsx:58) | drobna | makieta |
| S10 | CMPageImport | brak ostrzeżeń przy kolumnach | „Nie pasuje do typu kolumny: N z M. Te pola będą puste.” (page-model.ts:1051), „pusta kolumna” (view/import-dialog.tsx:101), przy ponad 5 powtórkach „i jeszcze N” (136) | drobna | makieta |
| S11 | CMPageColumn, CMPageColumnEdit (typ „Liczba”) | „Kwoty sumują się pod bazą. …” (CMDatabase:1410) | „Kwoty sumują się pod kolumną. …” (page-model.ts:38) | drobna | makieta (jej własne sumy też stoją pod kolumnami) |
| S12 | CMPageColumn | puste opcje „Wyboru” przechodzą: powstają „Opcja 1” i „Opcja 2” (CMDatabase:1649, 1658) | błąd „Dodaj co najmniej jedną opcję.” pod polem (view/column-new.tsx:155, page-model.ts:798) | drobna | makieta |
| S13 | CMPageFilms („Koniec sezonu”) | „X · teraz sezon 3, odcinek 1” (CMDatabase:1841) | „X · koniec sezonu, teraz sezon 3, odcinek 1” (page-model.ts:1147) | drobna | makieta |
| S14 | CMEditor (usunięcie podstrony) | „Usunięto blok” (CMEditor:189); przy wielu blokach dopisek tylko o bazie (253) | „Usunięto podstronę, jest w Koszu”; przy wielu dopisek także o podstronach (editor/commands.ts:104–113) | drobna | makieta |
| S15 | CMEditor (za duże zdjęcie) | „Zdjęcie jest za duże, limit to 5 MB” (CMEditor:296) | „Zdjęcie ma X MB, a limit to 5 MB.” (row-images.ts:13) | drobna | makieta |
| S16 | CMPage (Przenieś do Kosza) | przejście do pierwszej strony; przy jedynej „To jedyna strona” (CMPage:1267) | przejście do strony nadrzędnej albo do Dziś, jedyną stronę też można usunąć (view/page-screen.tsx:113) | drobna | makieta |
| S17 | CMPage* (stan zapisu) | stałe „Zapisano” (CMPage:1214) | także „Zapisuję…” i „Nie zapisano” (view/page-screen.tsx:155) | drobna | makieta |

### 2. Stany aplikacji bez planszy

**Projekty**
- Puste portfolio: „Nic tu nie ma” + „Dodaj projekt” (portfolio-view.tsx:352–356).
- „Dodaj projekt”, krok 2; „Nowe zadanie” w dwóch krokach; dodawanie obszaru w oknach.
- Usuwanie obszaru z projektami („Usunąć „X”?”, „Przenieś i usuń”) i okno usuwania projektu.
- „Przenieść do planowanych?” (treść różni się od makiety, zob. P7).
- „Zmienić stały blok?” / „Zmień mimo to” / „Wróć” (edit-project-dialog.tsx:370–389).
- Otwarte okienka „Wymaga uwagi”, „Terminy”, „Kondycja”, „Czas i bloki”, „Dziennik”; menu „Więcej” obszarów i menu wiersza projektu.
- Projekt bez dat albo kamieni (milestones.tsx:18–27, 58) i bez zadań („Wykres spalania pojawi się po dodaniu zadań.”, project-side.tsx:232; „Projekt nie ma jeszcze zadań.”, tasks-list.tsx:31).
- Lista: grupa „Bez kamienia” (tasks-list.tsx:29) i status „Pominięte”.
- Strona zakończonego projektu; przycisk „Zakończ projekt” po odhaczeniu wszystkich zadań (project-view.tsx:226).

Część tych stanów (np. okienka, menu, „Zakończ projekt”) działa w makiecie po kliknięciu, ale nie ma własnej planszy.

**Strony: pasek i strona**
- Sekcja „Ulubione” z „Upuść tutaj, aby dodać do ulubionych” (app-sidebar.tsx:642).
- Menu strony w pasku: zmiana nazwy i ikony, ulubione, przenoszenie, „Usuń stronę”; zmiana nazwy w pasku; zwinięty pasek.
- Okno „Usunąć stronę „X”?” (delete-page-dialog.tsx).
- Bramka „Modułu „X” nie ma na Twoim koncie” z „Dodaj moduł” / „Wróć do Dziś” (module-menu.tsx:163–174).
- Limit Free na bazy: „Masz już 3 z 3 baz danych” (src/features/plan/limits.ts:14).

**Strony: edytor**
- Podgląd zdjęcia; „Wgrywam zdjęcie…”, „Wczytuję zdjęcie…”, „Nie udało się wczytać zdjęcia”.
- Podstrona w Koszu: „Strona jest w Koszu albo już jej nie ma”.
- Zaznaczenie wielu bloków i jego menu (w makiecie działa, brak planszy).
- „Wgrywam ikonę…” i błąd wczytania emoji.

**Strony: baza danych**
- „Kopiuję bazę danych…” i „Tej bazy danych nie ma albo jest w Koszu.” (view/database-view.tsx:45–46).
- Nowy wiersz ukryty przez filtr albo zwiniętą grupę: „Wiersz „X” jest w bazie, ale ukrywa go szukanie albo filtr. Pokaż wszystkie” / „Pokaż grupę” (view/page-grid.tsx:612–629).
- „Pokaż więcej (N)” po 200 wierszach na kartach, liście i tablicy (view/cards-view.tsx:102, view/board-view.tsx:122).
- Import, krok wyboru pliku, oraz błędy pliku: za duży, pusty, bez nazw kolumn, ponad 5 000 wierszy, ponad 100 kolumn, nie CSV (view/csv-drop.tsx:16–30).
- Menu opcji w komórce, menu wiersza, menu widoku, sortowanie, otwarte szukanie (w makiecie działają, brak plansz).
- Panel: „Wczytuję treść…” i wiersz z bazy zagnieżdżonej z przyciskiem powrotu.

### 3. Bez różnic

- **Projekty:** CMProjectsBoard, CMProjectsFinish, CMProjectsKeep, CMProjectsAreas. CMProjectsBlocks różni tylko P10.
- **Strony, bez różnic poza wspólnym nagłówkiem i paskiem (S1, S2, S17):** CMPageNew, CMPageSlash, CMPageFormat, CMPageBlock, CMPageEmpty, CMPageRows, CMPageCal, CMPageWide, CMPageViews, CMPageViewSet, CMPageGroup, CMPageFilter, CMPageNumber, CMPageBulk.
- **CMRowEditor:** brak grupy „Baza danych” w „/” to opisane ograniczenie silnika makiet (CMRowEditor:120–121), nie różnica. Zdjęcia: zob. S4.

### 4. Niesprawdzone do końca

- **CMProjectsAsk\***: pominięte zgodnie z zakresem.
- **Zrzuty:** obejrzałem 9 plansz Projektów i 4 Stron (CMPageBulk, CMPageImport, CMPageRow, CMPageEmpty). Resztę porównałem tylko w kodzie, więc odstępy, kolory i szerokości mogą się różnić.
- **Przeciąganie, zaznaczanie prostokątem i skróty klawiszowe** porównałem z kodu, bez uruchamiania.
- **Domyślne szerokości kolumn:** szablony aplikacji i makiety mają trochę inne wartości (np. „Strony internetowe”: Nazwa 156 i 170 px, templates.ts:201, CMDatabase:1419). Nie zgłaszam tego jako różnicy.

Repo bez zmian w kodzie i bez commitów; nie uruchamiałem testów. Zrzuty makiet leżą w `test-results/mockups/`.
Ryzyko: „co poprawić” to moja ocena. P1, P3, P11 i P19 wymagają decyzji właściciela, bo makieta wygrywa z kodem, a nie wiadomo, czy zmiana w aplikacji była celowa.
