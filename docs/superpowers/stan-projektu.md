# Stan projektu rhytm (aktualizuj na koniec każdego etapu)

Ostatnia aktualizacja: 2026-12-23 (makiety porównane z aplikacją i poprawione).

## Następny krok (start w nowym czacie)

**Makiety zgodne z aplikacją, scalone 23.12 (PR 203)**: około 250 poprawek, osiem nowych plansz (razem 232 pliki) i trzy poprawki w aplikacji, bez migracji. Lista i uproszczenia: `makiety-porownanie-2026-12-23.md`.

**Poprawki po decyzjach o zgodzie i makiety, scalone 23.12 (PR 200)**: pamięć asystenta, eksport, rejestracja i czternaście plansz na kanwie; migracja `20270119100000_health_export.sql` na produkcji (`dziennik/2026-12-23.md`).

**Zgoda na dane o zdrowiu i wiek 16+, scalone 23.12 (PR 199)**, migracja `20270118100000_health_consent.sql` na produkcji (`dziennik/2026-12-23.md`). Czeka na sprawdzenie przez Mejsona na żywo.

**Drobne zabezpieczenia i CSP, scalone 23.12 (PR 198)**, migracja `20270117100000_account_row_limits.sql` na produkcji (`dziennik/2026-12-23.md`).

**Asystent: karty, zgody i limit planów, scalone 23.12 (PR 196)**, migracja `20270116100000_assistant_counted_plans.sql` na produkcji (`dziennik/2026-12-23.md`).

**Sesje, urządzenia i sejf, scalone 23.12 (PR 195)**, migracja `20270115100000_push_devices_by_session.sql` na produkcji (`dziennik/2026-12-23.md`).

**Logowanie i konto, scalone 23.12 (PR 194)**, migracja `20270114100000_account_limits.sql` na produkcji (`dziennik/2026-12-23.md`).

**Wspólny zakres dat i limity, scalone 23.12 (PR 193)**, bez migracji (`dziennik/2026-12-22.md`).

**Nocne czyszczenie Kosza konto po koncie, scalone 22.12 (PR 192)**, migracja `20270113100000_purge_trash_per_account.sql` na produkcji (`dziennik/2026-12-22.md`).

**Odporność powiadomień, scalona 22.12 (PR 191)**: migracja `20270112100000_notification_limits.sql` jest na produkcji (ostatnia na liście). „Do decyzji” 1–4 w `dziennik/2026-12-22.md`.

**Asystent nie jest skończony (Mejson, 20.12): następne są etapy 3–6, nie dokumenty prawne ani MCP.** Zrobione: etap 1 (Rozmowy) i etap 2 (zmiany z „Cofnij”), rozszerzone 20.12 na osiem modułów przez jednego agenta, karta jadłospisu, miesięczny limit kosztu, usunięcie starego kodu (PR 160–167, wszystko scalone, migracje do `20270109100000` na produkcji). Kolejność według `specs/2026-12-19-asystent-wdrozenie-design.md`:
1. **Zgodność z makietami:** pięć różnic wybranych przez Mejsona poprawionych razem z etapem 3 (lista w `dziennik/2026-12-20.md`).
2. **Etap 3 „Zapytaj”, scalony 21.12 (PR 168), bez migracji** (`dziennik/2026-12-21.md`): przełącznik i Ctrl J, obrys, dymek z tą samą rozmową i kartami. Najpierw Dziś, Kalendarz (tydzień i dzień) i Projekty, potem tym samym wzorem Sport, Nawyki, Pieniądze, Nauka, Odżywianie i Podróże. Bez przełącznika: Hasła, Ustawienia, Kosz i Strony (miesiąc i agenda mają go od 22.12).
3. **Etap 4 „Powroty i pamięć”, scalony 21.12 (PR 170)** (`dziennik/2026-12-21.md`): migracja `20270110100000_assistant_returns_memory.sql` jest na produkcji, zgoda ma wersję 6. Czeka na sprawdzenie przez Mejsona na żywo. **Etap 5 „Głosówki”, scalony 21.12 (PR 172), czeka na sprawdzenie przez Mejsona na żywo:** dostawcą jest Microsoft przez Vercel AI Gateway, zgoda ma wersję 7. Próba na nagraniach Mejsona po wdrożeniu. Klucz `AI_GATEWAY_API_KEY` jest w Vercel od 22.12 i mikrofon w Rozmowach działa; mikrofon w dymku „Zapytaj” scalony 22.12 (PR 190). Migracja `20270111100000_assistant_voice.sql` jest na produkcji.
4. **Etap 6 „Ułożone plany”, scalony 21.12 (PR 169), bez migracji, czeka na sprawdzenie przez Mejsona na żywo:** ułożony tydzień, trening na 4 tygodnie, druga kolacja w jadłospisie i limit planów (`dziennik/2026-12-21.md`).
Dokumenty prawne i MCP dopiero po asystencie.

**Makiety po uproszczeniu, scalone 21.12 (PR 173), bez zmian w kodzie aplikacji** (`dziennik/2026-12-21.md`): ekrany bez prawej kolumny, z równym paskiem czterech kafelków, bloki dodatkowe pod przyciskami obok tytułu, dodawanie w 2–3 krokach, bez szarego napisu pod tytułem. Makiety asystenta są dopasowane do aplikacji. Nowe układy wdrażamy w aplikacji sekcja po sekcji, każda w nowym czacie; następna rusza dopiero po scaleniu poprzedniej.

**Nowe układy w aplikacji, kolejność (Mejson może ją zmienić):**
1. **Dziś i części wspólne**: scalone 21.12 (PR 174), bez migracji, czeka na obejrzenie przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–7.
2. **Sport**: scalony 21.12 (PR 176), bez migracji, czeka na obejrzenie przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–9 (`dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Sportu”).
3. **Nawyki i sen**: scalone 21.12 (PR 177), bez migracji, czekają na obejrzenie przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–8 (`dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Nawyków i snu”).
4. **Projekty**: scalone 21.12 (PR 182), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–9 (`dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Projektów”).
5. **Podróże**: scalone 22.12 (PR 185), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–10 (`dziennik/2026-12-22.md`, wpis „Aplikacja: nowy układ Podróży”).
6. **Pieniądze**: scalone 21.12 (PR 179), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–9 (`dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Pieniędzy”).
7. **Nauka**: scalone 21.12 (PR 180), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–9 (`dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Nauki”).
8. **Odżywianie**: scalone 21.12 (PR 181), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” (`dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Odżywiania”).
9. **Hasła**: scalone 21.12 (PR 178), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–8 (`dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Haseł”).
10. **Drobne ekrany** (Ustawienia, Kosz, Strony, moduły i panele): scalone 22.12 (PR 183), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–7 (`dziennik/2026-12-22.md`).
11. **Logowanie, onboarding, logo i ikona**: scalone 22.12 (PR 184), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–6 (`dziennik/2026-12-22.md`).
12. **Kontrola spójności całej aplikacji**: scalona 22.12 (PR 186), bez migracji, do obejrzenia przez Mejsona na żywo i odpowiedzi na „Do decyzji” 1–4 (`dziennik/2026-12-22.md`, wpis „Aplikacja: kontrola spójności wszystkich sekcji”).

14. **Powiadomienia wysuwane spod dzwonka**: scalone 22.12 (PR 189), bez migracji; zastępuje okno na środku z punktu 13 (`dziennik/2026-12-22.md`).
13. **Makiety z 22.12 i powiadomienia na środku**: scalone 22.12 (PR 188, razem z makietami z PR 187), bez migracji, do obejrzenia przez Mejsona na żywo. „Do decyzji” 1–6 (nr 3 rozstrzygnięty) w `dziennik/2026-12-22.md`, wpis „Aplikacja: makiety z 22.12 i powiadomienia na środku”.

Jak używać części wspólnych: `dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Dziś i części wspólne”.

**Wcześniej 20.12: limit zużycia i usunięcie starego asystenta** (`feat/assistant-cost-limit`, PR 166). Kolejność: Mejson uruchamia migrację `20270109100000_assistant_cost_limit.sql`, potem „scal do main”. Po scaleniu odpowiada tylko agent (`src/features/assistant/write-simple-answer.ts` i `simple/`), zgoda ma wersję 5. Scalony (PR 166).

**Asystent: zmiana kierunku 20.12.** Prosty agent z narzędziami jak w MCP i klucz Anthropic zamiast AI Gateway: projekt `specs/2026-12-20-prosty-agent-design.md`, zatwierdzony. Scalony 20.12 (PR 163), migracja `20270108100000` jest na produkcji; odpowiada, gdy w Vercel jest `ANTHROPIC_API_KEY`. Czeka na sprawdzenie przez Mejsona. Dalej: dokumenty prawne, usunięcie starego kodu, MCP. Wspólna baza produktów (`feat/shared-products`) porzucona. Na produkcji działa dotychczasowy asystent (PR 161). Scalony 20.12 (PR 164, bez migracji): agent robi w każdym module to, co człowiek ręcznie, ze wspólnym „Cofnij” (`src/features/assistant/app-actions/`).

**Asystent w aplikacji: etap 1 z 6 scalony do `main` 19.12.** Spec `specs/2026-12-19-asystent-wdrozenie-design.md`, plan `plans/2026-12-19-asystent-rozmowy.md`. Pull requesty: 145 (dokumentacja), 146 (`feat/assistant-data`), 147 (`feat/assistant-server`), 148 (`feat/assistant-chat`), 149 (`feat/assistant-settings`). Migracja `20270103100000_assistant.sql` jest na produkcji (19.12). Asystenta widać tylko na kontach z `profiles.assistant_enabled`. „Do decyzji” i lista do obejrzenia w `dziennik/2026-12-19.md`. Działa na produkcji na koncie Mejsona. Etap 2 (zmiany w planie): projekt `specs/2026-12-19-asystent-zmiany-design.md`, PR 150–153 scalone 19.12, migracja `20270104100000_assistant_changes.sql` jest na produkcji. Zmiany włącza się w Ustawienia → Asystent. Poprawka po pierwszym użyciu (PR 154): dane dobierane automatycznie i karta „Uzupełnij”, spec `specs/2026-12-19-asystent-zrodla-i-braki-design.md`. Asystent jako agent (`specs/2026-12-19-asystent-agent-design.md`): części 1–3 (PR 156, 158, 159) scalone 20.12, migracja `20270106100000_assistant_agent.sql` jest na produkcji (20.12). Każde konto wyraża zgodę od nowa. Część 4, jadłospis z zapisem do Odżywiania i sprawdzenie celu kalorii (spec `specs/2026-12-20-asystent-jadlospis-design.md`, PR 160), scalona 20.12, migracja `20270107100000_assistant_meals.sql` jest na produkcji (20.12). Czeka na obejrzenie przez Mejsona. Następny: etap 3, „Zapytaj” na ekranach.

**W toku (18.12): przenoszenie i zaznaczanie w Stronach** (spec `specs/2026-12-18-strony-przenoszenie-design.md`). Część 1, wiersze: gałąź `feat/pages-move-rows` z migracją `20270102100000_move_page_rows.sql`, która idzie PRZED scaleniem kodu (uruchamia Mejson). Część 2, bloki: gałąź `feat/pages-select-blocks` od części 1, bez migracji. Makiety asystenta to osobny temat.

**Przejście kodu na angielski zakończone 18.12 (PR 112–137). Następny krok: aplikacja desktopowa w Electronie.** Zasady są w `CLAUDE.md`, a narzędzie, słownik i kolejność modułów w `scripts/english/README.md`. Gotowe: `src/features/notifications` (próba, scalona w PR 112) oraz części wspólne `src/components` i `src/lib` (scalone w PR 113). Potem `profile`, `tasks`, `modules`, `plan`, `help`, `categories` i `search` (scalone w PR 115). Potem `auth` i `onboarding` (scalone w PR 116). Potem `vault` i `passwords` (scalone w PR 117). Potem `settings` (scalone w PR 118). Potem `food` (scalone w PR 119). Potem `learn` (scalone w PR 125). Potem równolegle `projects`, `money` i `habits` (scalone w PR 126–128). Potem `sport` i `pages` (scalone w PR 130 i 131). Potem `travel` i `today` (scalone w PR 133 i 134). Potem `calendar` (scalony w PR 136). Na końcu `src/app` z `e2e` (scalone w PR 137). Lista ekranów do obejrzenia na żywo: `dziennik/2026-12-18.md`.

**Wcześniej (17.12): sprzątanie odłożonych uwag (od 17.12).** Lista w `odlozone.md` jest skrócona; pakiet 1 (drobiazgi bez migracji) scalony w PR 110, pakiet 2 (bezpieczeństwo i dane) scalony w PR 111 z migracją `20270101100000_plan_dnia_i_zgloszenia.sql`, a po nim Electron. Wcześniej: Strony z grupowaniem i sumami pod kolumną (PR 107–109). Logowanie i Onboarding scalone (PR 105) i sprawdzone przez Mejsona (spec `specs/2026-12-16-logowanie-onboarding-design.md`, „Do decyzji” 1–12 w `dziennik/2026-12-16.md`). Razem z modułami na koncie: plan Free ma 3 z 5. Migracja `20261231100000_moduly_konta` jest na produkcji (ostatnia na liście). Maile idą przez Resend z domeny `rhytm.pl` (OVH); rejestrację kodem i onboarding Mejson sprawdził 16.12 i działają; „Do decyzji” 1–12 czekają. To ostatnia sekcja redesignu webu; następne: jedno sprzątanie `odlozone.md`, potem Electron.

**Wcześniej: Ustawienia i Kosz są scalone (PR 104); czekamy, aż Mejson je sprawdzi** (spec `specs/2026-12-16-ustawienia-kosz-design.md`, „Do decyzji” 1–14 w `dziennik/2026-12-16.md`). Migracja `20261230100000_ustawienia_kosz` jest na produkcji (ostatnia na liście). Nie cofać aplikacji do wersji sprzed scalenia: nawyki i bloki w Koszu nie byłyby widoczne.

**Wcześniej: Strony na wzór Notion (kanwa z 16.12) są scalone (PR 100); czekamy, aż Mejson je sprawdzi** (spec `specs/2026-12-16-strony-dokument-design.md`, plan `plans/2026-12-16-strony-dokument.md`, „Do decyzji” 1–12 w `dziennik/2026-12-16.md`). Strona jest dokumentem z blokami, a tabela blokiem „baza danych” z własnymi widokami. Migracja `20261229100000_strony_dokument` jest na produkcji. Po wdrożeniu nie cofać aplikacji: stara wersja nie odczyta dokumentów.

**Wcześniej: Strony są scalone (PR 95) i na produkcji; czekamy, aż Mejson je sprawdzi** (spec `specs/2026-12-15-strony-design.md`, dziennik i „Do decyzji” w `dziennik/2026-12-15.md`).
- **Gubione zapisy** (odczyty poza kolejką akcji, szkic wpisu treningu): scalone 16.12 (PR 103), bez migracji, czeka na sprawdzenie przez Mejsona. Opis w `dziennik/2026-12-16.md`. **Następna sekcja: Ustawienia i Kosz**, potem Logowanie i Onboarding, na koniec webu jedno sprzątanie `odlozone.md`.
- **Duży podgląd i pobieranie zdjęć w Stronach** (wzór: Notion, bez makiety): scalone 16.12 (PR 102), bez migracji, czeka na sprawdzenie przez Mejsona. Opis w `dziennik/2026-12-16.md`.
- **Ukrywanie tytułu bazy i szersze tło zaznaczonego bloku** (kanwa z 16.12): scalone 16.12 (PR 101), bez migracji, czeka na sprawdzenie przez Mejsona. Opis w `dziennik/2026-12-16.md`.
- **Czytelność na gotowych ekranach** (kanwa z 15.12): scalona 15.12 (PR 96), bez migracji, czeka na sprawdzenie przez Mejsona. „Do decyzji” 1–5 w `dziennik/2026-12-15.md`.
- **Zwijanie paska i okno bloku** (kanwa z 15.12): scalone 15.12 (PR 97), bez migracji, czeka na sprawdzenie przez Mejsona. „Do decyzji” 1–5 w `dziennik/2026-12-15.md`.
- **Okna Sportu w krokach** (kanwa z 15.12): scalone 15.12 (PR 98), bez migracji, czeka na sprawdzenie przez Mejsona. „Do decyzji” 1–6 w `dziennik/2026-12-15.md`.
- **Zadania z projektu w bloku i powód niezrobionego na Dziś** (kanwa z 15.12): scalone 15.12 (PR 99), bez migracji, czeka na sprawdzenie przez Mejsona. „Do decyzji” 1–4 w `dziennik/2026-12-15.md`. Potem sekcje: Ustawienia i Kosz, Logowanie i Onboarding.
- Zrobione w PR 104: powiadomienia Podróży i posiłku, limity Free modułów, karta „Cele”. Do Onboardingu: krok z kcal. Osobno: produkty markowe.
- Zacząć od świeżej kopii roboczej z `origin/main`. Kolejność pracy i wskazówki dla wszystkich sekcji są w punkcie „Pieniądze” niżej.
- `cacheComponents` trzyma opuszczony ekran w `<Activity>`: stan zostaje po wyjściu, więc to, co ma zniknąć, czyścić w sprzątaniu `useLayoutEffect`.

**Kierunek od 2026-12-10 (Mejson):** pełny redesign webu A–Z (tylko laptop) → aplikacja desktopowa w Electronie → telefon dopiero na końcu, osobnym projektem. Kod i makiety telefonu usunięte i scalone (PR 57, `a50280e`); „Do decyzji” w `dziennik/2026-12-10.md`. Wszystko poniżej o telefonie (etap 6 część 2b, pakiety telefonu) jest nieaktualne.

0. **Makiety:** wiążąca kanwa „Rhytm Data Design” (`9fcc947b-…`), komplet 171 ekranów w `docs/design/mockups` (stan kanwy z 16.12 wieczorem, razem z logowaniem i onboardingiem).
00. **Dziś wg „Rhytm Data Design” (części A i B) scalone 11.12**, razem z poprawkami paska, logo i animacjami. Migracja `20261217100000_status_czesciowo` jest na produkcji.
000. **Kalendarz wg „Rhytm Data Design” scalony 11.12:** K1 (PR 70), K2 — potwierdzanie bloków (PR 71), animacja dymków i bloków (PR 72, `5afd19d`). Migracja `20261218100000_potwierdzanie_blokow` jest na produkcji.
0000. **Sport i trening siłowy wg „Rhytm Data Design” scalony 12.12** (PR 75; spec `specs/2026-12-12-sport-design.md`, plan `plans/2026-12-12-sport.md`). Migracja `20261219100000_sport_niezrobione` jest na produkcji (ostatnia na liście). Nie cofać aplikacji do wersji sprzed scalenia. Czeka na sprawdzenie przez Mejsona i odpowiedzi na „Do decyzji”.
00000. **Nawyki i sen wg „Rhytm Data Design” scalone 12.12** (PR 76; spec `specs/2026-12-12-nawyki-sen-design.md`, plan `plans/2026-12-12-nawyki-sen.md`). Migracja `20261220100000_nawyki_data_design` jest na produkcji (ostatnia na liście). Nie cofać aplikacji do wersji sprzed scalenia. Czeka na sprawdzenie przez Mejsona i odpowiedzi na „Do decyzji”.
000000. **Pieniądze wg „Rhytm Data Design” scalone 12.12** (PR 78; spec `specs/2026-12-12-pieniadze-design.md`, plan `plans/2026-12-12-pieniadze.md`). Migracja `20261221100000_pieniadze` jest na produkcji (ostatnia na liście). Nie cofać aplikacji do wersji sprzed scalenia. Czeka na sprawdzenie przez Mejsona (także importu na prawdziwym pliku z banku) i odpowiedzi na „Do decyzji”. Obejmuje dawny etap 12 „Budżet”. Wskazówki dla wszystkich sekcji:
   - pobrać aktualne makiety z kanwy do `docs/design/mockups` (porównać sumy SHA-256 z `list_files` artefaktu) i sprawdzić, czy zmieniło się coś w gotowych Dziś, Kalendarzu, Sporcie i Nawykach;
   - ekrany na całą szerokość okna, nawet gdy makieta ma `max-width` (Mejson, 12.12); oprócz 1440 px sprawdzać też 1920 px;
   - w makietach czytać też skrypt i style animacji, nie tylko zrzut; komentarze Mejsona na kanwie (`read_comments`) wyjaśniają intencje;
   - kolejność pracy: pytania z rekomendacją → spec → plan → wykonanie przez subagentów (wykonawca i recenzent) → PR → „scal do main”.
   - **Kopie robocze:** pracować w `git worktree` od `origin/main`. Główny folder stoi na starej gałęzi `feat/dzis-czesc-b`; jego 29 niezacommitowanych makiet to wersja z kanwy z 11.12, od 12.12 jest też w repo. Na Windowsie zwykłe `git worktree remove` pada na „Filename too long”: kopię usuwa PowerShell `Remove-Item -LiteralPath "\\?\C:\…" -Recurse -Force`, potem `git worktree prune`.
   - Nieobejrzane przez Claude na prawdziwym koncie: Dziś B, Kalendarz K1/K2, Sport, Nawyki i sen (brak logowania lokalnie); wygląd sprawdza Mejson.
0000000. **Nauka wg „Rhytm Data Design” scalona 13.12** (PR 79; spec `specs/2026-12-13-nauka-design.md`, plan `plans/2026-12-13-nauka.md`, dziennik `dziennik/2026-12-13.md`). Obejmuje dawny etap 10 „Kursy” oraz zmiany w oknie nawyku i w Kalendarzu. Migracja `20261222100000_nauka` jest na produkcji. Nie cofać aplikacji do wersji sprzed scalenia: stara tabela nie ma książek dodanych w Nauce. Mejson sprawdził Naukę 13.12 i działa; „Do decyzji” 1–28 nadal czekają na odpowiedzi.
00000000. **Projekty wg „Rhytm Data Design” scalone 13.12** (PR 80; spec `specs/2026-12-13-projekty-design.md`, plan `plans/2026-12-13-projekty.md`, dziennik `dziennik/2026-12-13.md`). Migracja `20261223100000_projekty` jest na produkcji (ostatnia na liście). Nie cofać aplikacji do wersji sprzed scalenia: stara tabela nie ma projektów dodanych w module. Mejson sprawdził 13.12 po wdrożeniu, że liczba projektów zgadza się ze starą tabelą; „Do decyzji” 1–28 nadal czekają na odpowiedzi.
000000000. **Hasła (sejf) wg „Rhytm Data Design” scalone 14.12** (PR 82; spec `specs/2026-12-13-hasla-design.md`, plan `plans/2026-12-13-hasla.md`, dziennik `dziennik/2026-12-13.md`). Migracja `20261224100000_hasla_data_design` jest na produkcji (ostatnia na liście). Mejson potwierdził 14.12 na swoim koncie, że stare hasło odczytuje się na nowym ekranie; próbnego wpisu i menedżera haseł osobno nie potwierdził. Cofnięcie aplikacji jest bezpieczne. „Do decyzji” 1–23 w dzienniku.
0000000000. **Odżywianie i zmiany w Sporcie wg „Rhytm Data Design” scalone 14.12** (PR 84; spec `specs/2026-12-14-odzywianie-design.md`, plan `plans/2026-12-14-odzywianie.md`, dziennik `dziennik/2026-12-14.md`). Obejmuje dawny etap 9 „Przepisy” i stronę „Ćwiczenia”. Migracja `20261225100000_odzywianie` jest na produkcji (ostatnia na liście). Cofnięcie aplikacji jest bezpieczne. Czeka na sprawdzenie przez Mejsona i odpowiedzi na „Do decyzji” 1–17.
00000000000. **Podróże wg „Rhytm Data Design” scalone 14.12** (PR 85; spec `specs/2026-12-14-podroze-design.md`, plan `plans/2026-12-14-podroze.md`, dziennik `dziennik/2026-12-14.md`), razem ze zmianami w Kalendarzu, Dziś i Pieniądzach. Migracja `20261226100000_podroze` jest na produkcji (ostatnia na liście). Po dodaniu wyjazdu nie cofać aplikacji: stara wersja nie zna wyjazdów, a pominięte bloki pokaże jako odwołane. Mejson sprawdził 14.12, że działa; poprosił o przesuwaną mapę z drogami i trasy pieszo lub samochodem: scalone 14.12 (PR 90), migracja `20261227100000_podroze_trasy` jest na produkcji (ostatnia na liście). „Do decyzji” 1–19 i 1–4 przy trasach czekają.
01. **Szybsze testy (PR 54) i szybsze e2e (PR 56)** scalone 10.12: unit ok. 55–85 s, e2e ok. 5 min.

0. **Dziś i Kalendarz na gotowych komponentach scalone** (PR 50 `e69bc80`, PR 52 `1ad4c50`). Czekają na sprawdzenie przez Mejsona i odpowiedzi na „Do decyzji” z `dziennik/2026-12-09.md`. Kolejne ekrany webu przechodzą na shadcn (`src/components/ui/`) przy swoich pakietach, na sygnał Mejsona.
0a. **Kolejne sekcje webu na gotowych komponentach** (jak Dziś i Kalendarz), każda na sygnał Mejsona: pobrać makiety i notatki ze strony kanwy (plik `project/canvas.json`, notatki „… — z czego się składa”), skopiować do `docs/design/mockups`, zadać pytania z rekomendacją, spec + plan, wykonanie przez subagentów. Wskazówki:
   - zrzuty makiet w 1440 px: `node .superpowers/shots.mjs docs/design/mockups <katalog> <Nazwa…>` (plik lokalny, poza repo; `pnpm mockups:shots` robi zrzuty w szerokości telefonu);
   - CLI shadcn 4.24.1 dopisuje fałszywą paczkę `cn` i przepisuje importy na `"cn"`, a czasem próbuje nadpisać `globals.css` i istniejące pliki `ui/*` — cofać, nie nadpisywać; zmiany w kodzie dostawcy oznaczać `// rhytm:`;
   - ReUI nie ma własnego Button; ReUI Event Calendar stoi na Base UI (Mejson 9.12: nie instalujemy, nasza siatka);
   - wygląd sprawdzać na tymczasowej stronie `src/app/dev/…` z danymi przykładowymi (bez logowania), usuwać przed commitem; działający `pnpm dev` potrafi serwować stary HTML (plakietka „1 Issue”) — restart;
   - trailer commitów: `Co-Authored-By` + `Claude-Session:` z linkiem do bieżącej sesji (wymóg `CLAUDE.md`).
1. **Etap 8 web: Filmy i seriale**, nowy moduł, na sygnał Mejsona. Gałąź `feat/northwind-etap-8-filmy` od `main`.
   - Najpierw krótki projekt modelu danych w `specs/` (etap 8–12 to małe osobne aplikacje, nie szablony tabel; do ich czasu moduł nie pojawia się w katalogu).
   - Decyzja Mejsona (4.12): Filmy od początku mają pola **Sezon** i **Odcinek**, żeby karta „Oglądam teraz” z przyciskami „+1 odcinek” i „Koniec sezonu” działała.
   - Makiety: `NWFilms` (web, wiążąca), `MNFilm*` (telefon, później). Zmiany z redesignu zapisane w `specs/2026-12-04-redesign-webu.md`, sekcja „Dla etapów 8–12”.
   - Migracja z testem pgTAP; puszcza Mejson (`pnpm exec supabase db push --remote`).
2. Etapy 9–12 są gotowe: 11 Podróże scalone 14.12 (9 Przepisy wszedł do sekcji Odżywianie, 10 Kursy wchodzi do sekcji Nauka, 12 Budżet wszedł do sekcji Pieniądze; tylko web; telefon odłożony decyzją z 5.12).
3. **Telefon odłożony:** etap 6 część 2b stoi na `feat/northwind-moduly-telefon-2b` (zadania 1–6 gotowe, zadanie 7 jako WIP `fc7cb8c`).
4. Proces bez zmian: przed pakietem pytania z rekomendacją, spec → plan → wykonanie z recenzjami, PR, zielone CI, scalenie po „scal do main”, potem czekanie na sprawdzenie.

## Czym jest rhytm

Aplikacja Mejsona do organizacji życia. Moduły:
- **Dziś:** plan dnia, statystyki tygodnia, nawyki na dziś.
- **Kalendarz:** bloki czasu z zadaniami.
- **Sport:** biegi, siłownia, szablony treningów.
- **Nawyki i sen:** heatmapa i dziennik snu.
- **Nauka:** książki i kursy.
- **Projekty:** kamienie, zadania i bloki w Kalendarzu.
- **Odżywianie:** kcal i makro dnia, plan tygodnia, przepisy, produkty, zakupy.
- **Podróże:** wyjazdy z mapą, planem dni, rezerwacjami, budżetem i pakowaniem.
- **Strony:** własne tabele użytkownika z szablonu, puste, z CSV albo z linków (od sekcji Strony; wcześniej katalog modułów).
- **Hasła:** sejf zero-knowledge.
- **Onboarding i ustawienia.** Nowe konto wybiera moduły (Pieniądze, Nauka, Projekty, Podróże, Odżywianie; Free najwyżej 3), resztę dodaje „+” w pasku.

Wygląd COSS według makiet na kanwie „Rhytm Design”.

## Zrobione (w `main`)

- **Etapy 1–2g:** migracja wyglądu na COSS w całym webie (Kalendarz, Nawyki, Sport, Strony, Ustawienia, logowanie, onboarding).
  - Plany: `docs/superpowers/plans/2026-11-20-*` … `2026-11-22-*`.
  - Spec: `docs/superpowers/specs/2026-11-20-coss-ui-design.md`.
- **Sejf haseł:** `docs/superpowers/specs/2026-11-21-sejf-design.md`.
- **Strony 2.0** (spec: `docs/superpowers/specs/2026-11-22-strony-2-design.md`, sekcja „Kolejność wdrożenia” i decyzje po krokach):
  - **Krok 1** (merge `adba866`): jeden blok tabeli `PageTable` dla każdej strony, ikony stron tylko Lucide, okno „Nowa strona” z szablonami, menu strony, chowany pasek boczny. Plan: `plans/2026-11-23-strony-2-krok-1.md`.
  - **Krok 2** (merge `d4a1564`):
    - edycja w komórkach jak w Notion (`table-cell.tsx`) i okienko opcji (`option-picker.tsx`);
    - szerokości kolumn i kart;
    - karty statystyk ustawiane przez użytkownika (`pinned-cards.tsx`, `card-dialog.tsx`);
    - „Nowa strona” z paska bocznego otwiera wybór szablonu.

    Plan: `plans/2026-11-23-strony-2-krok-2.md`. Migracje wykonane na produkcji.
  - **Pakiet poprawek** (merge `feeece8`): kalendarz według makiet, ciemny tekst w kolumnach, URL jak tekst, „Pusta strona” bez tabeli.
  - **Krok 3** (merge `a69a5b1`): Hasła jako moduł systemowy `/hasla` (strona `is_system`, stałe kolumny, przy zamkniętym sejfie sama karta „Odblokuj sejf”), nowy onboarding. Plan: `plans/2026-11-23-strony-2-krok-3.md`. Migracja `20261125100000_passwords_module.sql` wykonana na produkcji.

## Przebudowa „Northwind” (od 2026-11-30, gałąź `docs/makiety-northwind`, PR 30)

- Makiety `NW*`/`MN*` pobrane; projekt `specs/2026-11-30-northwind-design.md`. Spec zaakceptowany; plan etapu 0: `plans/2026-11-30-northwind-etap-0-fundament.md`.
- Zastępuje listę „Następne (od 2026-11-29)” niżej.

- **Etap 6 (Moduły), część 2a (telefon)** zrobiona (przegląd całej gałęzi, testy lokalne zielone), PR czeka na CI i „scal do main”; gałąź `feat/northwind-moduly-telefon`. Plan: `plans/2026-12-03-northwind-etap-6-moduly-telefon-2a.md`. Ekrany MNBooks, MNProjects (Lista + Tablica z webu), MNWebsites, MNSubs + MNSubAdd, MNPasswords + MNPasswordDetail, wspólny arkusz wiersza `MRowDetail`; pole „Postęp” (%) w Książkach. Migracja `20261214100000_ksiazki_postep.sql` (dokłada „Postęp” istniejącym Książkom) — puszcza Mejson; kod działa i bez niej. Dalej: część 2b (MNTableMenu, MNFilterSheet, MNImportCSV, MNTrash, MNAddField, MNVault).
- **Etap 6 (Moduły), część 1 (web)** scalona 3.12 (`cb84ece`, PR 41), bez migracji. Plan: `plans/2026-12-03-northwind-etap-6-moduly-web.md`.
- **Etap 5 (Sport), część 2 (telefon)** scalona 3.12 (`4c139ec`, PR 40), bez migracji (plan `plans/2026-12-02-northwind-etap-5-sport-telefon.md`). Decyzje Mejsona 2.12: bez Trasy i Butów, plan siłowni tylko w układzie makiety, „Jak się czułeś?” jako trudność 8/5/3, „Twój sport” na telefonie w tym pakiecie.
- **Etap 5 (Sport), część 1 (web i migracja)** scalona 2.12 (`9e0403f`); migracja `20261213100000_sport_northwind.sql` na produkcji (puścił Mejson).
- **Etap 4 (Nawyki i sen)** scalony 2.12 (PR 37, `d49ff95`), poprawka kolorów karty Sen i heatmapy: PR 38 (`de44255`); bez migracji; czeka na sprawdzenie. Telefon zawężony do jednego ekranu (reszta MNHabit* do osobnego pakietu). Dalej: etap 5 (Sport), gałąź `feat/northwind-sport`.
- **Etap 3 (Kalendarz)** scalony 2.12 (PR 34, `a22e322`), poprawki: PR 35 (cała doba, bez ustawienia „Godziny siatki”, `8864668`), PR 36 (bez ramki „Brak bloków w tym dniu”, `76a3973`); bez migracji; czeka na sprawdzenie.
- **Etap 2 (Dziś)** scalony 1.12 (PR 33, `07990c2`), migracja `20261212100000_twoj_sport.sql` wykonana na produkcji; czeka na sprawdzenie.
- Etap 0 (Fundament) scalony 30.11 (PR 31, z makietami i projektem z PR 30); bez migracji; czeka na sprawdzenie. Etap 1 (powłoka i katalog modułów) scalony 1.12 (PR 32), migracja `20261211100000_katalog_modulow.sql` wykonana na produkcji; czeka na sprawdzenie. Dalej: etap 2 (Dziś), na sygnał Mejsona. Plan: `plans/2026-12-01-northwind-etap-1-powloka.md`. Zadania 1–7 zrobione (migracja `20261211100000_katalog_modulow.sql` usuwa strony bez szablonu i bloki nie-tabelowe; e2e przepisane na katalog modułów, nieuruchomione lokalnie). Dalej: PR, policzenie danych do usunięcia na produkcji, `db push` przez Mejsona, potem scalenie po „scal do main”.

## W toku

- **Kalendarz na gotowych komponentach (9.12)** scalony `1ad4c50` (PR 52), bez migracji: pasek z zakładkami i warstwami, tydzień/dzień/miesiąc wg makiet CMCalendar*, nowy widok Agenda, popupy i okna na shadcn, usuwanie bloku jednorazowego i edycje z „Cofnij”; panel dnia i filtry kategorii usunięte z webu; telefon bez zmian. Spec `specs/2026-12-09-kalendarz-gotowe-komponenty.md`, plan `plans/2026-12-09-kalendarz-gotowe-komponenty.md`, dziennik `dziennik/2026-12-09.md`.
- **Dziś na gotowych komponentach (9.12)** scalony `e69bc80` (PR 50), bez migracji: Dziś, jego okna i pasek boczny webu na shadcn/ui, wykresach shadcn (recharts), Kibo Contribution Graph, Magic UI Number Ticker i motion. Spec `specs/2026-12-08-dzis-gotowe-komponenty.md`, plan `plans/2026-12-08-dzis-gotowe-komponenty.md`, dziennik `dziennik/2026-12-09.md`.
- **Dziś v3 (8.12, gałąź `feat/dzis-v3`)**: nowy ekran Dziś z makiety CMToday z potwierdzaniem bloków („Do potwierdzenia”, „Zostaw albo przenieś”, „Podsumuj dzień”), nowy pasek boczny i górny pasek w całym webie; telefon bez zmian. Spec `specs/2026-12-08-dzis-v3.md`, plan `plans/2026-12-08-dzis-v3.md`, dziennik `dziennik/2026-12-08.md`. Scalony `b65029e` (PR 48); migracja `20261216100000_statusy_blokow.sql` na produkcji (sprawdzone 8.12). Czeka na sprawdzenie przez Mejsona.
- **Poprawki onboardingu (5.12):** kreator na całą wysokość okna (PR 45, `f04be76`) i kroki bez czekania na serwer, zapis w tle (PR 46, `ceffbbc`). Dziennik `dziennik/2026-12-05.md`.
- **Etap 7 web (Northwind)** scalony 4.12 (PR 44, `add6941`); migracja `20261215100000_powiadomienia_nowe_rodzaje.sql` na produkcji (sprawdzone 5.12). Zadania 1-12 zrobione (konto z panelem podglądu, onboarding w 5 krokach, układ Ustawień i „Wygląd i region”, Plan i płatności z oknem anulowania Pro, ⌘K z zakresami, Pomoc, 404/500, pasek offline, nowe powiadomienia: trening w planie, rekordy, serie nawyków, odnowione), testy lokalne zielone; PR do otwarcia, scalenie po zielonym CI i „scal do main”. **Migracja `20261215100000_powiadomienia_nowe_rodzaje.sql` czeka na Mejsona i idzie PO scaleniu i wdrożeniu kodu na Vercel:** `pnpm exec supabase db push --remote` (kod działa na starej bazie; cztery nowe przełączniki powiadomień pojawią się dopiero po niej; odwrotna kolejność gubi pushe). Projekt: `specs/2026-12-04-northwind-etap-7-web.md`, plan: `plans/2026-12-04-northwind-etap-7-web.md`, dziennik `dziennik/2026-12-04.md`, odłożone: `odlozone.md`. Dalej: etapy 8-12 web (Filmy, Przepisy, Kursy, Podróże, Budżet), na sygnał Mejsona.
- **Pakiet „Redesign webu” (2026-12-04, gałąź `feat/redesign-webu`)** scalony `0dba856` (PR 43), bez migracji; czeka na sprawdzenie przez Mejsona. Projekt: `specs/2026-12-04-redesign-webu.md`, plan: `plans/2026-12-04-redesign-webu.md`. Web dopasowany do odświeżonych makiet (logo i pasek boczny, zielony akcent, Dziś, Kalendarz, Sport, Nawyki i szczegóły nawyku, szybkie dodawanie, Książki i Subskrypcje, ⌘K, onboarding, Ustawienia); telefon zmienia się tylko w pięciu miejscach (logo, paleta kategorii, kolor „Studia”, ceny 9,99 zł, etykiety serii). Nowy test e2e: kalendarz w szczegółach nawyku. Do decyzji: dziennik `dziennik/2026-12-04.md`. Odłożone drobne: `odlozone.md`.
- **Etap 6 część 2b (telefon) wstrzymana** na gałęzi `feat/northwind-moduly-telefon-2b`: zadania 1-6 zrobione, zadanie 7 jako commit WIP `fc7cb8c`. Wraca po „Redesignie webu”, na sygnał Mejsona.

- **Zmiany przed Trenerem (od 2026-11-29):** makiety „Web Design” odświeżone na `docs/makiety-2026-11-29` (Subskrypcje jako moduł, koniec kart statystyk użytkownika); wdrożenie wg `specs/2026-11-29-subskrypcje-modul-design.md`: karty (PR 23) i moduł (PR 24, migracja `20261210100000_subskrypcje_modul.sql` na produkcji) scalone 29.11; czeka na sprawdzenie.

- **Pakiet Plan Free/Pro (od 2026-11-29, gałąź `feat/plan-pro`):** spec `specs/2026-11-29-plan-free-pro-design.md`, scalony 29.11, migracja `20261209100000_plan_free_pro.sql` na produkcji; czeka na sprawdzenie. Następny w serii: Trener, po decyzji Mejsona.

- **Pakiet Telefon (od 2026-11-28), 3 części:** 1 Sport (gałąź `feat/telefon-sport`, spec `specs/2026-11-28-telefon-sport-design.md`) — scalona 28.11, bez migracji, czeka na sprawdzenie; 2 codzienne ekrany (Dziś, Kalendarz, Nawyki i sen, tabele; gałąź `feat/telefon-codzienne`) — scalona 28.11, bez migracji, czeka na sprawdzenie; 3 reszta (powiadomienia, pomoc, indeks Ustawień, odczuwalne uwagi; gałąź `feat/telefon-reszta`) — scalona 29.11, bez migracji, czeka na sprawdzenie. Pakiet Telefon zbudowany w całości; następny w serii: Plan Free/Pro, na sygnał Mejsona.

- **Poprawki webu (28.11, gałąź `feat/web-poprawki`):** kontrast, grupowanie po dowolnej kolumnie, planowanie treningu siłowego (spec `specs/2026-11-28-web-poprawki-design.md`); scalone 28.11, bez migracji; czeka na sprawdzenie. Następny w serii: Telefon — na sygnał Mejsona.

- **Pakiet „Ustawienia, kosz i nowe ekrany” (od 2026-11-27):** część A (Ustawienia i kosz) scalona 27.11, migracja `20261206100000_ustawienia_sejfu.sql` na produkcji; czeka na sprawdzenie. Część B podzielona: B1 (⌘K, 404/500, Pomoc i opinie, błędy logowania; gałąź `feat/nowe-ekrany`, spec `specs/2026-11-27-nowe-ekrany-b1-design.md`) scalona 27.11, migracja `20261207100000_opinie.sql` na produkcji; czeka na sprawdzenie. B2 (centrum powiadomień, gałąź `feat/powiadomienia`, spec `specs/2026-11-28-centrum-powiadomien-design.md`) scalona 28.11, migracja `20261208100000_powiadomienia.sql` na produkcji; czeka na sprawdzenie. C (onboarding w 4 krokach, gałąź `feat/onboarding-v2`, spec `specs/2026-11-28-onboarding-v2-design.md`) scalona 28.11, bez migracji; czeka na sprawdzenie. Pakiet zbudowany w całości; następny w serii: Telefon — na sygnał Mejsona.

- **Pakiet „Dziś, Nawyki i sen” (od 2026-11-27, gałąź `feat/dzis-v2`):** część A (Dziś, spec `specs/2026-11-27-dzis-v2-design.md`) scalona 27.11, migracja `20261204100000_pierwsze_kroki.sql` na produkcji; czeka na sprawdzenie. Część B (Nawyki i sen, gałąź `feat/nawyki-v2`): spec `specs/2026-11-27-nawyki-v2-design.md`, scalona 27.11, migracja `20261205100000_nawyki_v2.sql` na produkcji; czeka na sprawdzenie. Następny w serii: Ustawienia, kosz i nowe ekrany — na sygnał Mejsona.

- **Pakiet 2 Kalendarz:** scalony 27.11, sprawdzony przez Mejsona.

- **Pakiet 3 Sport** (spec `specs/2026-11-27-sport-v2-design.md`): część A (przegląd i inne aktywności) scalona 27.11, migracja `20261202100000_inne_aktywnosci.sql` na produkcji; czeka na sprawdzenie. Część B (dziennik siłowni i podsumowanie, web i telefon; spec `specs/2026-11-27-silownia-v2-design.md`) scalona 27.11, migracja `20261203100000_silownia.sql` na produkcji; czeka na sprawdzenie. Część C (szczegóły ćwiczenia i opis szablonów, web; spec `specs/2026-11-27-cwiczenia-v2-design.md`) scalona 27.11, bez migracji; czeka na sprawdzenie. Pakiet 3 Sport zbudowany w całości; następny w serii: Dziś, Nawyki i sen — na sygnał Mejsona.

- **Filtr tabeli jak w makiecie:** scalony do `main`.

- **Porządek i captcha (2026-11-27):** `feat/martwy-kod` i `feat/captcha-w-supabase` scalone do `main`. Do zrobienia przez Mejsona po wdrożeniu: CAPTCHA (Turnstile) w Supabase włączona przez Mejsona (29.11).

- **Nowe makiety (2026-11-26):** kanwa „Rhytm Design” mocno zmieniona przez Mejsona (95 ekranów zmienionych, 79 nowych, sekcja Trener). Kopie w `docs/design/mockups` na gałęzi `docs/makiety-2026-11-26`, różnice w dzienniku 26.11. Seria „nowe makiety” w toku. **Pakiet 1 Tabele v3** scalony do `main` (`05063b0`) (spec `specs/2026-11-26-tabele-v3-design.md`, plan `plans/2026-11-26-tabele-v3.md`); migracja `20261130100000_szablony_po_polsku.sql` do uruchomienia przez Mejsona.

- **Seria autonomiczna (2026-11-24):** Dziś → Subscriptions → sprzątanie uwag webu → Etap 3 (telefon). Decyzje podjęte bez Mejsona: `docs/superpowers/do-decyzji-seria.md`.
- **Projekt Dziś:** scalony (`02a36ba`) i wdrożony; spec `specs/2026-11-24-dzis-design.md`. Migracja `20261126100000_tasks_only_in_blocks.sql` wykonana 24.11 (6 zadań usuniętych).
- **Sprzątanie uwag webu:** scalone (`effe78c`), wdrożone, obie migracje wykonane 24.11.
- **Etap 3 — telefon:** spec `specs/2026-11-24-telefon-design.md`, 10 pakietów (plany `plans/2026-11-24-telefon-<pakiet>.md`): fundament → kalendarz → dzis → nawyki → sport → strony → hasla → subskrypcje → konto → szukaj. Fundament scalony 24.11 (pasek zakładek, nagłówek, arkusz, kontrolki dotykowe, `ConfirmDialog`). Makiety CM* uzupełnione 24.11 o 22 ekrany. Kalendarz scalony 24.11 (dzień, tydzień, miesiąc, arkusz bloku, szczegóły, nowy wpis, kategoria). Dziś scalone 24.11 (wariant F, pusty stan, szybkie dodawanie). Nawyki scalone 24.11. Sport i strony scalone 24.11, hasła, subskrypcje i konto 25.11. Szukaj scalony 25.11 — Etap 3 (telefon) zakończony. Następny krok: decyzje Mejsona z `do-decyzji-seria.md`; seria autonomiczna zakończona (wraca zasada „scal do main”).
- **Subscriptions:** scalony (`d7db6f0`), wdrożony, migracja `20261127100000_subscriptions.sql` wykonana 24.11; spec `specs/2026-11-24-subscriptions-design.md`, plan `plans/2026-11-24-subscriptions.md`; migracja `20261127100000_subscriptions.sql`.

- Nic. Ostatnie scalenie: `98746b2` (strony i Hasła na całą szerokość).

## Dalej (kolejność ustalona z Mejsonem 2026-11-23; kroki 1–3 zamykają obecny etap aplikacji)

1. **Projekt Dziś:**
   - wariant F według makiety S2Today i pusty stan S2EmptyToday;
   - zadania tylko w blokach, w bazie `NOT NULL`;
   - **decyzja Mejsona (2026-11-23):** 6 zadań bez bloku na produkcji usuwa migracja tego projektu (wykonuje ją Claude przez konektor Supabase po wyraźnym potwierdzeniu Mejsona, bo usuwa dane), nie ręczne kasowanie;
   - szczegóły w `docs/superpowers/odlozone.md`, sekcja „Poprawki webu — Dziś”.
2. **Etap 3: telefon** według makiet CM* na kanwie, prawdopodobnie w kilku pakietach. Zbiera odłożone uwagi oznaczone „Etap 3” w `odlozone.md` (m.in. edycja Sekretu na telefonie, zakładka Hasła w dolnym pasku, ujednolicone okna usuwania).
3. **Sprzątanie odłożonych uwag webu** z `odlozone.md`: niestabilne e2e, drobne poprawki tabeli, obrona w głąb w bazie dla Haseł (strażnik `page_rows`). Jeden mały pakiet.
4. **Opcjonalnie:** podział dużych plików `src/features/pages/table/page-table.tsx` i `use-table-store.ts` (tylko jeśli tabele będą dalej rozbudowywane).
5. **Poza obecnym etapem — Subscriptions:** osobny projekt (nowa wersja), opisany w specu Stron 2.0 w „Poza zakresem”.

## Ważne miejsca w kodzie

- **Strony:**
  - `src/features/pages/` zawiera `actions.ts` (Server Actions), `fields.ts`, `table-model.ts`, `templates.ts` i `page-icons.ts`;
  - tabela jest w `table/`;
  - edytor bloków w `editor/`.
- **Powłoka:** `src/components/shell/`, z paskiem bocznym, `sidebar-state` i ciasteczkiem `rhytm_sidebar`.
- **Kontrolki:** `src/components/controls/`.
- **Testy:**
  - e2e w `e2e/`, helpery w `e2e/helpers/`;
  - `e2e/visual.spec.ts` robi zrzuty do porównania z makietami;
  - pgTAP w `supabase/tests/`.

## Następne (od 2026-11-29)

- Pakiety 1–4 z opisu `zmiany-29-11-dla-claude-code-v2.md` (w Pobranych Mejsona), każdy osobną gałęzią i PR: limit 5 nawyków na Dziś i „Więcej”, „Twój sport” (migracja), nowe powiadomienia, drobne poprawki. Makiety są już w `docs/design/mockups`.
- Potem Trener, po decyzji Mejsona.
- Ten plik nie opisuje prac z 27–29.11; szczegóły są w dzienniku.
