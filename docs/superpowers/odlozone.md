# Odłożone drobne uwagi z przeglądów (najnowsze sekcje na dole; górne linie to surowy ledger etapu 1–2a)

Task 1: complete (commits 3410de0..f502137, review clean; minor: tokens.test file-wide regex, dead geist mock in sonner.test — parked as nits)
Task 2: dispatched (BASE f502137, impl ac23f8ef63d5d20f5, sonnet). Ruling: ring/outline hex → border column except #171717→ring; shadow/gradient/var hex out of scope — plan silent, keeps focus rings consistent — costs a few manual fixes later
Task 2: complete (commits f502137..27d5d80, review clean; minors parked: brak testu mapSource toHaveClass/ring, button.test substring+nazwa → Task 3 przepisze button.test; heatmap text-soft-foreground do wizualnej kontroli w final review)
Task 3: dispatched (BASE 27d5d80, impl a03a1ed46254301c9, sonnet). Ruling: focus ring = focus-visible:shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--ring)]; disabled opacity .64 — plan leaves choice; matches coss.css — cheap to change
Task 3: minor (deferred): ui/input text 15px on phone (<16px → iOS zoom for ui/Input users)
Task 3: minor (deferred): disabled:pointer-events-none dropped (matches coss.css)
Task 3: minor (deferred): no tests for FIELD/Dropdown popup/ui/*; Dropdown compact 28px on phone (pre-existing)
Task 4: minor (deferred): stepper phone overflow-hidden clips focus ring; chip disabled hover; segment no flex-wrap; no tests for Stepper/Checkbox size/Switch disabled; StatusBadge callers lost font-mono (dropdown, step-pages, step-notify) — visual check in final
Task 5: dispatched (BASE c6b079a, impl a4dbc35b05b49327e, sonnet). Ruling: phone sheets keep layout, only colours/radii; page-menu/account-popover only MENU_* swap — phone layouts are Stage 3, Task 7 owns those files
Ruling: ActionPopover default padding back to p-2.5, menu popovers pass p-1 — .pop has no padding, .ddpop/menus 4px; content popovers need room — costs callers one className
Task 5: minor (deferred): form-dialog backdrop blur on phone unconfirmed vs mockup
Task 5: minor (deferred): ui/dialog DialogContent p-6 doubles header/footer padding + footer radius at all widths (ui/dialog has no consumers — latent)
Task 6: minor (deferred): Card lacks .card inset bottom line (inset 0 -1px 0 rgba(0,0,0,.04)); Avatar aria-hidden w/o label; EmptyState title <p>; no tests Kbd/Avatar/EmptyState
Task 7: dispatched (BASE ac85e6c, impl ae33cad980eb22c94, opus — visual fidelity pilot). Rulings: web only; .sb-i text rgba(38,38,38,.72) arbitrary ok; mockup-only features → Do decyzji
Ruling: keep „Moduły / X” crumb (no-text-change constraint + CEmptyToday) styled as .crumb; CToday title-only → Do decyzji — cost: header differs slightly from CToday
Task 7: minor (deferred): sidebar inline wordmark duplicates RhytmLogo withWordmark; page-menu builds both icon sets per render
Task 7: minor (deferred): task-7-report „Do decyzji” #1 and screenshot notes stale re. header (crumb now restored)
Task 8: minor (deferred): 5× hex #525252/#404040 → soft-foreground/foreground; selected+focused block loses focus ring; EmptyState [&>p] selectors; phone BlockDetails sheet now black Progress/primary checkbox (tokens+controls, expected)
Final review: Important #1 focus rings /20 invisible, #2 5 hex; fix wave dispatched with minors 3,4,5,6,8,14. Deferred to Stage 2/3: 9,10,11,12,13,15,16; #7/#17 → Mejson
Final fix wave: f54f88b, re-review all 8 ADDRESSED; parked: chip disabled:hover:bg-white beats selected hover (latent, no disabled chips) — Ruling: defer to Stage 2 — no caller passes disabled — cost: white hover on a future selected+disabled chip
Decisions round (Mejson approved 7 points): impl a652ccefed1d3ca57, BASE f54f88b. Ruling: now-label via new token destructive-strong #dc2626; EmptyToday header also title-only (consistency) — cost: one more token
Ruling: keep CardTitle h2 („Dzień w liczbach”, same text, mockup h2) → Do decyzji — cost: one more heading in a11y tree
Task 1: minor (deferred): today in mini calendar now border-strong outline (DatePicker style) — accepted
Task 2: minor (deferred): `ciasny` rule (<30 min no top/bottom border) not in mockup, double border on stacked 30-59 min blocks — final review to triage; day wrapper left-2→left-1 (+4px hit zone); focus outline covers selection ring band
Task 3: complete (02eee05..115036a, review clean). Renewal preview not built — app has no renewals in calendar (verified) → Do decyzji.
Ruling: month selection ring without #fff gap per month mockup/brief (constraints text describes week grid) — cost: none visible
Task 3: minor (deferred): planned training chip inline #ffffff; active-day ring-2 ring-ring ring-inset old style; no test for uncategorised selected chip
Task 4: minor (deferred): delete-block-dialog Trash2 icon + scope Info icon not in Do decyzji; duplicated class ternary pb-4/pb-5; React import for CSSProperties; scope-dialog phone radio restyled (16px custom)
Final review: Important = process (CI, Do decyzji list) → controller; fix wave minors 1,2,6,9 dispatched
Decisions round 2a (A–E per Mejson): impl a83bf11e00c6b16a5, BASE ce87588; point 1 (renewals) deferred as separate feature; 6,8,9 unchanged
Task 1: impl bf0f647 (DONE_WITH_CONCERNS: heat-2 = #4ade80 as in CHabits AND old Habits — kept per mockup, PO muted-green wish → Do decyzji); review next
**[naprawione 24.11, sprzątanie webu]** Task 1: minor (deferred): month heatmap cell focus outline overlaps ring band (offset-4); week-grid test parentElement chain fragile; --heat-2 #4ade80 → Do decyzji
Task 2: minor (deferred): mood seg duplicates Segment shadow literal rgba; bar fill border-strong .16 vs mockup .12; tooltip div structure
Ruling: keep szare = bg-panel (legend true, info preserved) over mockup's all-white — cost: slight deviation from CHabitDetail
Task 3: minor (deferred): today ring added (mockup) — accepted; phone branches interleaved in habit-month; out-of-month text faint/50 contrast
Ruling: plan Task 4 colour picker does not exist (no colour in Habit model/mockup) — skipping is correct — plan defect, no cost
Task 4: minor (deferred): phone Segment overflow in habit dialog (pre-existing, Stage 3); .btnp shadow literal duplicated
Final review: Important #1 phone delete dialog leak → fix; #2 heat-2 → Do decyzji to Mejson; fix wave 1–3 dispatched

## Z Etapu 2c (Sport), 2026-11-21
- `.seg` skopiowany w run-dialog.tsx i template-editor.tsx (aria-pressed / wielokrotny wybór) — rozszerzyć `Segment` o tryb pressed/multiple i podmienić kopie.
- Zmiany układu telefonu przez wspólne drzewo web/tel. w Sporcie (kafelki exercise-detail jako osobne karty, odstępy w template-editor/templates-list) — zweryfikować w Etapie 3 z CM*.
- **[naprawione 24.11, sprzątanie webu]** Okruszki: `<nav aria-label="Okruszki">` tylko w exercise-detail — ujednolicić na pozostałych ekranach Sportu.
- **[naprawione 24.11, sprzątanie webu]** Kruche `parentElement` w templates-list.test.tsx (l.102, ~141).

## Z Etapu 2d (Strony), 2026-11-21
- FormDialog (src/components/controls/form-dialog.tsx): aria-describedby={undefined} i <p> zamiast Dialog.Description — opis okna niepowiązany dla czytników.
- Okno usuwania strony: na telefonie arkusz (FormDialog), od 800 px karta .dlg; Sport ma kartę także na telefonie — ujednolicić w Etapie 3.
- Klasy wyzwalacza „Filtruj” w template-page-view skopiowane z Button secondary — rozszerzyć FilterPopover o render Button.
- slash-menu: min-h-11 także na desktopie.

## Sejf (feat/sejf) — odłożone po przeglądzie bezpieczeństwa (2026-11-21)
- M3: atomowość sprawdzenia g vs reset_vault — trigger BEFORE INSERT/UPDATE na page_rows (kształt + g = generation, select … for share), reset_vault z select … for update
- M6: blokada per karta — BroadcastChannel("rhytm-vault") dla lock/reset + pagehide → lock (bfcache)
- M9: telefon nie edytuje Sekretu (m-row-sheet pomija pole) — Etap 3 (CMPasswords)
- M10: brak CSP z nonce w aplikacji (XSS = kompromitacja sejfu)
- T2/T3: e2e zmiany hasła głównego, IndexedDB/Cache Storage; test zachowania reset_vault/count_secrets na Postgresie (kosz, cudze wiersze)
- updated_at z zegara aplikacji (ms) w kontroli optymistycznej rewrap
- zapisujeRef cicho ignoruje „Zapisz” innego wiersza podczas zapisu — dodać toast
- komunikat „Sejf musi być odblokowany” przy za długim ct — mylący

## E2E — niestabilne testy (zauważone 2026-11-21/22 przy etapie 2f)
- calendar.spec.ts:32 i :264, sport.spec.ts:203 — kliknięcie siatki w stałą pozycję (y=490) trafia w 14:30/16:00 zamiast 10:00; padają też na main. Prawdopodobnie przewinięcie siatki zależne od pory/obciążenia — klikać w slot przez data-testid godziny albo przewijać do 10:00 przed kliknięciem
- today.spec.ts:45 i :140 — padły przy uruchomieniu koło północy czasu Warszawy (data „dziś” po stronie serwera vs przeglądarki)

## Etap 2f — odłożone
- etykiety pól i tekst stopki 13 px vs 14 px w makietach (wspólny TextField/FIELD) — decyzja dla całej aplikacji
- nagłówki kart h2 pod h2 zakładki (formalnie h3)
- testy dosłownych klas przycisków domyślnego Stepper i wariantów przycisków zdjęcia; test ramki strefy niebezpiecznej Sejfu

## Etap 2g (odłożone)
- Token tła stopki .025 (bg-black/[.025] w AuthShell, kreatorze, kartach wyboru) — dodać do tokenów
- Etap 3: pusty kontener stopki na telefonie w kroku 1 resetu; notka sejfu alert.info na telefonie; PhoneStrengthBar hex; tytuł kroku/„Gotowe” 600 i opis muted na telefonie; Wyloguj na telefonie font-medium + hover tła z Button
- Testy: brak asertu kolejności plakietek „W kalendarzu”; nieużywany data-testid roles-calendar-phone; testy wyglądu na klasach Tailwind; brak testu strony nowe-haslo; 404 ikona Search/opacity bez testu
- Kosmetyka: zbędne justify-between/flex-wrap w header 404; zbędny min-[800px]: w step-pages; formatowanie step-notify; kolejność podpisów Onboarding 4/3 w mockups/index.html; stare nazwy makiet bez C w e2e/visual.spec.ts (moduły spoza 2g)
- RhytmLogo: napis 17 px/-0.045em vs makiety 16 px/-0.03em; akcent hex #15803d w komponencie
- coss-kolory: teoretyczny fałszywy alarm dla url(#id) w wartościach arbitralnych

## Poprawki webu — Dziś (makieta S2Today = wariant F zatwierdzona przez Mejsona 2026-11-22, wdrożenie po Stronach 2.0)
- Ten tydzień: paski celów (Treningi, Bieg, Nawyki, Sen) z „jeszcze N”
- Nawyki na dziś: kafelki z polem do odhaczenia i passą („N dni z rzędu”, płomień; od 3 dni pomarańczowy; 0 → „zacznij passę”)
- Bez „Zadania bez godziny”; plan dnia na całą szerokość, cała doba 00:00–23:00: puste godziny zwinięte w znaczniki (np. „8 h wolne” od północy, „7 h wolne” po ostatnim bloku)
- Między blokami w planie dnia: przerywana linia z „N min wolne” / „N h M min wolne” (wariant F, makieta S2Today na stronie Strony 2.0)
- DECYZJA Mejsona (22.11): zadania bez bloku znikają całkowicie, każde zadanie musi należeć do bloku. Wdrożenie w rundzie Dziś:
  - DB: tasks.block_id i occurrence_date NOT NULL (dziś constraint tasks_block_occurrence_check dopuszcza oba null). Na produkcji 6 zadań, wszystkie bez bloku: przed migracją trzeba zdecydować, co z nimi zrobić (usunąć albo przypiąć do bloku), pytanie do Mejsona.
  - Kod do usunięcia: tworzenie luźnego zadania (src/features/tasks/actions.ts, block_id: null), grupowanie luźnych zadań (src/features/tasks/model.ts), „Zadania bez godziny” na Dziś (web i telefon), opcja zadania bez bloku w szybkim dodawaniu (m-quick-add) i w CQuickAdd/S2QuickAdd.
- Dziś nowe konto (S2EmptyToday, 22.11): ten sam układ co Dziś. Paski tygodnia na 0 (0/4, 0/25 km, 0 %, sen „—”, „brak wpisów”), w nawykach kafelek „Utwórz nowy nawyk”, plan dnia pusty z jedną przerwą 00:00 „24 h wolne” i wierszem 23:00. Lista „Pierwsze kroki” znika.
- Strony 2.0 (22.11): lista wyboru w edycji wiersza (status/select) ma u góry pole „Szukaj lub dodaj opcję…”. Wpisanie nowej nazwy pokazuje „+ Utwórz «nazwa»”, a Enter tworzy opcję, dopisuje ją do pola i od razu wybiera. Makieta: S2Books. Do specu i planu Stron 2.0.
- Strony 2.0 (22.11): każda opcja na liście ma „⋯” (widoczne po najechaniu). Otwiera panel opcji: nazwa (zmiana obejmuje też wiersze), kolor (6: bez koloru, szary, niebieski, zielony, pomarańczowy, czerwony), „Usuń opcję” z informacją, ile wierszy jej używa (te wiersze zostają puste), przyciski Wstecz i Gotowe. Nowa opcja domyślnie szara. Makieta: S2Books.
- Strony 2.0 (22.11): koniec trybu edycji całego wiersza (Edytuj/Zapisz). Edytuje się pojedynczą komórkę jak w Notion: klik w tekst daje pole w miejscu (Enter lub kliknięcie obok zapisuje, Esc cofa), status i data otwierają okienko pod komórką, gwiazdki klika się od razu. Zapis natychmiastowy. Tabela ma stałe szerokości kolumn (table-layout: fixed), więc nic nie skacze. W wierszu po najechaniu zostaje tylko kosz. „+ Nowy” dodaje wiersz i od razu otwiera tytuł. Makieta: S2Books.
- Strony 2.0 (22.11): szerokość kolumn tabeli zmienia się przeciąganiem prawej krawędzi nagłówka albo strzałkami (min 80 px). Szerokości to część ustawień bloku tabeli. Tabela szersza niż ekran przewija się w poziomie suwakiem na dole ramki. Makieta: S2Books.
- Strony 2.0 (22.11): wspólny silnik tabeli w makietach (generator /home/claude/canvas-s2/gentable.py). Ma edycję komórek, listy z dodawaniem/edycją/kolorem/usuwaniem opcji, zmianę szerokości kolumn i suwak poziomy. Jest w: Books (własny kod), Projects, Websites, Subscriptions (kwota + przełącznik mies./rok, checkbox Aktywna), Hasła i Sejf (pole hasła i notatki z oczkiem, w zablokowanym sejfie komórki tylko do odczytu), oraz w nakładkach Books (AddField, CardDialog, CardMenu, TableMenu). Bez zmian: tabela-blok na Pustej stronie (osobny silnik siatki, komórki już edytowalne, bez zmiany szerokości) i statyczne tła ColumnMenu i FilterPopover.
- Strony 2.0 / web (23.11): sidebar da się schować. W nagłówku sidebara obok „rhytm” jest przycisk „Schowaj pasek boczny” (ikona panel-left-close, skrót Ctrl+\). Po schowaniu treść zajmuje całą szerokość, a w górnym pasku przed okruszkami pojawia się przycisk „Pokaż pasek boczny” (panel-left-open). Stan zapamiętany w przeglądarce (localStorage). Makiety: S2Sidebar, S2SidebarCollapsed. Pasuje do kroku 1 (fundament) albo 2.

## Strony 2.0 krok 1 — odłożone drobne uwagi (do kroku 2), stan 2026-11-23
- Task 1: minor (deferred): regex dopuszcza dowolną nazwę w formacie (nie sprawdza iconNames); pełna blokada tabeli przy migracji (mała skala).
- Task 2: minor (deferred): brak testu, że nazwy ICON_KEYWORDS ∈ iconNames (sprawdzone ręcznie); tytuł testu m-pages mówi o emoji; podwójny fallback Table w page-icon.tsx.
- Task 3: minor (deferred): brak .catch przy imporcie iconNames; mignięcie „Brak wyników” przed załadowaniem listy; pusty span licznika; brak aria-live; test leniwego importu niczego nie dowodzi (nazwa przesadzona).
- Task 4: minor (deferred): powtarzane .find(type==="table")! w testach; test Passwords używa [0]; w S2NewPage Projects ma 4 pola, w kodzie 5 (było tak już wcześniej).
- Task 5: minor (deferred): rollback moveField przywraca całą listę pól; addOption/removeOption przez patchField z domknięciem; przesuwanie liczy ukryte kolumny; renameTable bez trim; wyścig content na serwerze (był już wcześniej); PageTable bez onStaleGeneration (nie kierować tabel z sekretem — T6); minWidth heurystyka.
- Task 5: minor (deferred): removeOption nie jest atomowe (wiele zapisów, przy częściowym błędzie serwer zostaje częściowo zmieniony do resynchronizacji); rollback może nadpisać równoległą edycję; wiersze tymczasowe czyszczone tylko lokalnie.
- Task 6: minor (deferred): opóźnienie ikony na webie po „Zmień ikonę” (dwa źródła stanu: ikona i pagesStore); PageMenu align="start" przy prawej krawędzi (sprawdzić w T9); brak testów: rollback błędu addRow i zachowanie wiersza tmp- przy resynchronizacji.
- Task 7: minor (deferred): liczenie columnheader nie odróżnia kolumn tymczasowych (wyścig przy kliknięciu w menu); druga zmiana typu bez sprawdzenia okna utraty.
- Task 8: minor (deferred): fokus znika, gdy chowa się kontener przycisku; test sidebar-toggle klika bez asercji.
- Task 8: minor (deferred): regex ciasteczka w skrypcie inline bez zakotwiczenia końca (tylko szkielet, bez szkód).
- Task 9: minor (deferred): nazwa tabeli w menu „⋯” zapisuje się tylko onBlur (Escape może zgubić szkic); dwa pola aria-label „Nazwa tabeli” przy otwartym menu; aria-label sortu bez widocznego tekstu; „Usuń tabelę” bez potwierdzenia; ukryte pole 0 nie do przywrócenia z menu (brzegowe).
- Task 9: minor (deferred): ref edycjaPoZapisie nie zerowany przy szkicu „Nowy”/cancel; klik w wiersz w toku przy trwającej edycji innego wiersza nie przełącza; setMenuTabeli(false) omija zapis szkicu nazwy.
- Przegląd końcowy (odłożone): migające ikony DynamicIcon (statyczny import polecanych); funkcja page_icon_lucide zostaje w bazie z grantem dla authenticated; data-testid w app-shell; rollback moveField przywraca całą listę; „Przesuń w lewo” pozwala przesunąć kolumnę przed tytuł.
- Uwaga: część punktów z T3/T6/T9 już naprawiona (.catch importu, PageMenu align end, zapis nazwy przy zamknięciu menu, przywracanie ukrytej kolumny 0).

## Strony 2.0 krok 2 — odłożone drobne uwagi (stan 2026-11-23)
- **[naprawione 24.11, sprzątanie webu]** Task 1: minor (deferred → do T2): column_widths z serwera — tablica przechodzi przez typeof object (dodać !Array.isArray); brak walidacji wartości przy wczytaniu (konsumenci robią clamp ≥80 i Number.isFinite); brak testu górnej granicy karty 4001.
- Task 2: minor (deferred): updateCell porównanie z domknięcia (dwa wywołania tej samej komórki w jednym renderze); createOption/updateOption/updateCell nie odrzucają pola z tymczasowym id (toast po nieudanym RPC); moveField przy równych pozycjach ze starych danych — kolizja wizualna do odświeżenia.
- Task 2: minor (deferred): potwierdzenie wg kolejności zakończeń, nie kolejności na serwerze (odwrócone zakończenia); zatwierdzone z wartości saveRow/removeOption; removeOption i applyTypeChange poza zapisyPol (może przywrócić usuniętą opcję); „Pokaż w kalendarzu” bez bazy z zapisu w toku.
- Task 3: minor (deferred → do T4): nowyId w page-table nigdy się nie czyści (autoFocus może kraść fokus przy ponownym zamontowaniu wiersza po zmianie filtra).
- Task 3: minor (deferred): aria-label komórek i kosza bez tytułu wiersza (jak w makiecie); link w komórce url niedostępny z klawiatury i zmiana tekstu liczby przy fokusie (kursor może przeskoczyć).
- Task 4: minor (deferred): wielokrotne spacje w nazwie opcji nie normalizowane; pusta/zduplikowana nazwa w panelu po cichu pomijana; podwójny Enter woła onCreate dwa razy (bezpieczne przez dedup); Enter na bieżącą opcję ją czyści; „⋯” niewidoczne na dotyku.
- Task 4: minor (deferred): podświetlenie wiersza gaśnie przy najechaniu na „⋯”; „najechana” może wskazać zniknięta opcję po filtrze.
- Task 4: minor (deferred): panelRef bez cleanupu na unmount; Tab z opcji nie idzie do jej „⋯” (osobna warstwa).
- **[naprawione 24.11, sprzątanie webu]** Task 5: minor (deferred): martwe klucze usuniętych kolumn w column_widths; brak testu odfiltrowania niepoprawnych wpisów; rollback patchSettings przy dwóch szybkich zapisach nadpisuje nowszą mapę (istniejące zachowanie store).
- Task 5: minor (deferred): ucinanie nazwy i przeciąganie dotykiem/piórem do sprawdzenia w przeglądarce (T10/podgląd); brak releasePointerCapture w gałęzi buttons===0.
- Task 6: minor (deferred): onPointerUp karty bierze indeks z domknięcia (zmiana kolejności z zewnątrz w trakcie przeciągania trafi w inną kartę); key={i} — po przesunięciu fokus wraca na „⋯” karty na starym miejscu; „⋯” niewidoczne na tablecie ≥800 px bez hovera; brak aria-valuemax uchwytu; toast „Cofnij” po nawigacji używa starego onChange.
- Task 7: minor (deferred): edycja nearest_date nadpisuje field_id pierwszą kolumną status; grupy radio bez nawigacji strzałkami.
- Task 7: minor (deferred): podpowiedź limitu tylko w title (a11y); brak testów: unit zachowany przy tym samym sposobie, maxLength; unit przechodzi przy zmianie kolumny z tym samym sposobem.
- Task 8: minor (deferred): plan i spec nadal opisują page_icon_lucide jako do zrobienia.
- **[naprawione 24.11, sprzątanie webu]** Task 9: minor (deferred): stanWBazie w e2e ignoruje error zapytania; expect.poll timeout 5 s < actionTimeout 10 s; brak asercji trwałości „Cofnij” w Books.
- Task 9: minor (deferred): removeOption — cofnięcie wierszy/ustawień bez warunku „nadal z tej zmiany” przy równoległym zapisie; Promise.all wszystko-albo-nic bez resynchronizacji; settings z domknięcia przy dwóch removeOption w jednym renderze.
- Przegląd końcowy (odłożone): M1 utrata szkicu przy zamknięciu karty w 600 ms; M4 rerender całej tabeli przy zapisie komórki (memo); pozostałe Minor z final-review kroku 2; onBlur odpina przy alt-tab; dwie identyczne karty przy edycji po treści.

## Strony 2.0 krok 3 (Hasła i onboarding) — odłożone drobne uwagi (stan 2026-11-23)
- A4: brak testu pgTAP warunku wstępnego migracji (przerwanie przy polu Sekret poza modułem); „dwie karty naraz” sprawdzone tylko sekwencyjnie (`ensure_passwords_page` ma blokadę doradczą i unikalny indeks).
- B4: brak strażnika `page_rows`: właściciel przez bezpośrednie API może przenieść wiersz z modułu (`block_id`) albo wpisać jawny string pod pole Hasło. Obrona w głąb: wyzwalacz na `page_rows` (zakaz zmiany `block_id` przy stronie systemowej, kształt `SecretValue` pod polem secret).
- B5: warunek wstępny migracji pomija pola Sekret na stronach Passwords w koszu; po przywróceniu z kosza byłby Sekret poza modułem. Na produkcji takich stron nie ma.
- B6 (informacyjnie): treść błędu wyzwalacza zdradza 1 bit, czy cudzy UUID to blok modułu. Praktycznie nieosiągalne.
- Z zadania 3: status „ladowanie” chwilowo pokazuje „zablokowane”; arkusz telefonu odszyfrowuje sekrety od razu po otwarciu; klik w trakcie szyfrowania otwiera starą wartość; brak testu kopiowania z dwóch wierszy.
- Z zadania 5: `m-row-sheet.test` raz zachował się niestabilnie.

## Projekt Dziś (wariant F) — odłożone drobne uwagi (stan 2026-11-24)
- RLS `tasks`: polityki insert/update mają martwą gałąź `block_id is null` (po `20261126100000_tasks_only_in_blocks.sql`) — uprościć osobną migracją (pakiet sprzątania).
- `today-view.tsx`: `HabitDialog` woła `router.refresh()` także po „Anuluj” (zbędne odświeżenie; okno nie odróżnia zapisu od anulowania).
- Nawyki na dziś: 4 kolumny także przy 800–1100 px; długie nazwy są ucinane (`truncate`), makieta zawija. Sprawdzić na żywo.
- `StatusBadge green` („Teraz”) ma tekst `text-success`, makieta `.bdg.ok` — drobna różnica koloru kontrolki.
- `delete-block-dialog`: zdanie o zadaniach zawsze w formie „jeśli są” (okno nie zna liczby zadań).
- Scope-dialog: przy edycji „Tylko to wystąpienie” tekst o usuwaniu zadań może niepotrzebnie straszyć (zadania nie są tam usuwane).

## Subscriptions — odłożone drobne uwagi (stan 2026-11-24)
- `use-table-store.updateCell` i `szkicZmieniony()` porównują `Object.is`: obiekt kwoty `{amount, cycle}` z tą samą wartością i tak idzie na serwer (zbędne żądanie, bez szkody).
- `relativeDue`: „za N mies.” od 61 dni, makieta S2Main od 45 dni (funkcja wspólna z Projects).
- Plakietka sortu „Sort: Data odnowienia” — makieta raz pisze „Sort: Odnowienie”, a kolumnę „Data odnowienia”.
- Telefon wczytuje `loadRenewals` na `/kalendarz`, choć widoki telefonu odnowień nie pokazują (1–3 zbędne zapytania) — Etap 3.
- Arkusz „Kategorie” na telefonie przełącza źródło odnowień, którego telefon nie pokazuje — Etap 3.
- `przelaczZrodlo` nadpisuje cały `config` pola wersją z chwili wczytania (edycja z innej karty może się zgubić).
- `loadRenewals` bez paginacji `page_rows` (limit PostgREST 1000 wierszy).
- `visual.spec` Subscriptions liczy daty w UTC (tekst zrzutu koło północy może się przesunąć o dzień).
- Test pgTAP `subscriptions.test.sql` używa `"cycle":"monthly"` w danych (powinno `"month"`; bez wpływu na wynik).
- Telefon (arkusz wiersza): bez dopisku „następne: dd.mm.rrrr” — pole pokazuje od razu następne odnowienie.

## Sprzątanie webu — odłożone (stan 2026-11-24)
- `e2e/helpers/kalendarz.ts:121`: komentarz „+10 px = środek 30 minut” nieścisły (środek to +12 px); wynik poprawny.
- `duplicate_page` kopiuje wartości Sekret: dla starej niesystemowej strony z polem Sekret i szyfrogramem starej generacji duplikat zakończy się ogólnym błędem (dane bezpieczne). Na później: zerować pola `secret` w kopii.
- Strażnik `page_rows` robi przy każdym zapisie dodatkowe zapytanie do `page_blocks` (bez „szybkiego wyjścia” ze specu); koszt pomijalny.
- ~~Niestabilny `[mobile] today.spec.ts:185` (nawyk odhaczony na Dziś → 1/1)~~ — dziś to `today.spec.ts:198`; przyczyna znaleziona i naprawiona 11.12 (`feat/e2e-nawyk-dzis`, opis w `dziennik/2026-12-11.md`): czekanie na zapis łapało odczyt sejfu.

## Ustawienia i sejf — web: odłożone (stan 2026-11-24)
- `?email=potwierdzono` zostaje w adresie, komunikat wraca po odświeżeniu.
- Okno „Odblokuj sejf” (`absolute top-[160px]`) przewija się z treścią przy długiej tabeli.
- „Zablokuj teraz” ukryty przy zamkniętym sejfie (makieta ma go pod rozmyciem).
- `TimePicker` bez strzałki ▾; etykiety urządzeń bez „(PWA)”.
- Makiety CBlockDialog, CMBlockSheet, COnboardingNotify, COnbPreview nadal mówią „10 min” / „3 dni” (kod: 5 min / dzień wcześniej o 9:00, C4).
- `/konto-usuniete` i onboarding wylogowują zwykłym `signOut` bez wypisania push.
- Eksport JSON budowany w pamięci, bez limitu wywołań.
- Przypomnienie oznaczone przez `claim` przepada bez ponowienia, gdy trasa Vercel zwróci błąd.
- IP sesji to IP serwera (bez `X-Forwarded-For`), nieużywane w UI.

## Niestabilne e2e (24.11, pakiet kalendarz)

- `[web] e2e/sport.spec.ts:20` — kliknięcie podglądu biegu w tygodniu kalendarza czasem nie przechodzi na /sport (było już na feat/ustawienia-web i feat/telefon-fundament); przyczyna niezbadana, przechodzi przy powtórce.
- `[web] e2e/settings.spec.ts:205` — opis karty „Usuń konto” raz znaleziony podwójnie (ukryty fragment, prawdopodobnie strumieniowanie Suspense); przechodzi przy powtórce.

## Telefon / sport (24.11, z przeglądu gałęzi)

- Lista szablonów: kolejność fokusu odwrotna do wzrokowej.
- Szczegóły ćwiczenia: tytuł nagłówka 18 px zamiast 16 px z makiety.
- `ModuleHeader` z `phoneOnly` i `webOnly` naraz nie renderuje nic (dziś nikt tak nie woła).
- e2e: teksty „Z masą ciała”, „Nowy szablon” są w obu układach — dziś bezpieczne (`display:none`), uważać przy nowych selektorach.

## Telefon / strony (24.11, z przeglądu gałęzi)

- Filtr: „Zapisz jako domyślny” stoi w sekcji Sortowanie, a zapisuje tylko filtr; etykieta „Filtruj” → „Filtr i sortowanie” przeskakuje po hydratacji (matchMedia).
- `table-cell.tsx`: subskrypcja `matchMedia` w każdej komórce — wystarczy w komórce Wyboru.
- Wybór w komórce: cykl nie wraca do pustej wartości (czyści arkusz wiersza).
- `column-menu.tsx`: `aria-haspopup="menu"` także gdy otwiera arkusz; ikona typu 14 px zamiast 12; nierówne wcięcia.
- Menu strony (arkusz): nagłówek i „Przenieś wyżej/niżej” wewnątrz `role="menu"`; dopisek „N wierszy · M pól” nie odświeża się po zmianach w tabeli.
- `visual.spec.ts`: brak zrzutów arkuszy „Wstaw blok”, „Kolumna” i arkusza wiersza.

## Telefon / hasła (25.11, z przeglądów)

- Telefon przy stanie „nieobslugiwany” pokazuje sam baner, bez listy (web: tabela tylko do odczytu).
- CMVaultReset: dwie drobne różnice kolorów/wariantów względem makiety.
- Kopiowanie z listy po odmontowaniu polega tylko na kontroli w tabeli; czyszczenie schowka nadpisuje go bezwarunkowo (jak przed gałęzią).
- React ustawia atrybut `value` w DOM na tekst jawny w polu Sekretu arkusza (tylko gdy odszyfrowane, w arkuszu).
- Reset stanu arkusza zależy od `open` i statusu, nie od tożsamości wiersza.

## Telefon / konto (25.11, z przeglądu)

- Indeks ustawień wykonuje zapytania (profil, awatar) także na webie, gdzie jest ukryty CSS.
- Brak testu jednostkowego nagłówka `/ustawienia/[zakladka]` i zrzutu e2e zakładki Sejf; karty Sejf i Powiadomienia na telefonie oglądane tylko na zrzutach CI.
- Spec telefonu, konflikt 6: „eksportu nie ma w aplikacji” — nieaktualne (`ExportCard` istnieje).

## Szukaj / baza (25.11, z przeglądu)

- **Luka w `page_blocks_system_guard` (do migracji):** blok z polem Sekret ze strony systemowej w koszu da się przez API przepiąć na zwykłą stronę. Strażnik powinien blokować zmianę `page_id` bloków z polami `secret`.
- Kalendarz w wynikach: 5 bloków wybieranych po `start_local desc` przed liczeniem najbliższego wystąpienia — powtarzalny blok z dawną datą startu może wypaść.
- Sport szuka tylko po tytule; `router.replace("/dzis")` po `?szybko=blok` przeładowuje RSC Dziś.
- `settings.spec.ts:187/280`: w karcie konta chwilowo dwie kopie formularza (SSR + klient pod `Suspense`) — test zawężony do widocznej; przyczyna w kodzie niezbadana.

## Niestabilne e2e: ustawienia na telefonie (27.11)
- `[mobile] settings.spec.ts` (sesje `:341`, eksport `:409`): „strict mode violation”, tekst w karcie znaleziony dwa razy (`getByTestId('karta-…').getByText(…)`). Prawdopodobnie poprzednia trasa trzymana ukryta w DOM — pomaga `filter({ visible: true })`.

## Ustawienia i kosz (2026-11-27)
- „Wygląd i region” i klucz odzyskiwania sejfu: osobne etapy (decyzja Mejsona).
- Kosz: ⌘K („Kosz”) dojdzie w części B.

## Nowe ekrany B1 (2026-11-27)
- Zgłoszenia (`public.feedback`) nie są w eksporcie danych, a polityka prywatności o nich nie wspomina — do uzupełnienia przed udostępnieniem aplikacji innym.
- Brak limitu liczby zgłoszeń na konto.
- „Pierwsze kroki n / 6” wczytuje całe dane Dziś przy otwarciu menu pomocy.
- Szablon z ⌘K otwiera stronę szablonu (makieta od razu zaczyna trening).
- Okno ⌘K: bez kolorów ikon biegów i aktywności z makiety (litera tytułu na szarym tle).

## Centrum powiadomień (2026-11-28)
- `notifications` nie wchodzi do eksportu danych.
- Lista ma limit 100 wpisów z ostatnich 30 dni; licznik na dzwonku liczy tylko z nich.
- Odświeża się przy wejściu, otwarciu panelu i powrocie do karty, nie na żywo.

## Onboarding w 4 krokach (2026-11-28)
- Kolumny `study_field`, `referral_source`, `referral_other`, `roles` i `weekly_summary` nie są już zapisywane przez kreator (do usunięcia osobną migracją).

## Poprawki webu (2026-11-28)
- Kolory kontrastu dobrane w kodzie; kanwa i `docs/design/mockups` ich nie mają.
- Kopie makiet `S2Table`, `S2Sport`, `S2GymPlan` w repo nie zostały odświeżone z kanwy.
- Okno planowania: z Dziś, ⌘K, szablonów i telefonu trening nadal startuje od razu.
- Karta szablonu w oknie planowania bez szacowanego czasu („~55 min” w makiecie).
- Kwoty w grupach tabeli w „zł”, jak reszta tabeli, nie w walucie profilu.

## Telefon, część 1: Sport (28.11)

- Formularz innej aktywności i okno planowania mają pola webu, nie układ karta w kartę z `CMActivityForm` / `CMGymPlan`.
- Pusty stan to webowy `SportEmpty` (dwa teksty różnią się od `CMSportEmpty`).
- Kalendarz i karta okresu bez strzałek ‹ › (jak makieta).
- Przegląd: stuknięcie zaplanowanej siłowni w kalendarzu telefonu od razu ją zaczyna, także z przyszłego dnia (tak jak makieta).

## Telefon, część 2: codzienne ekrany (28.11)

- Cel „Ilość” tworzy się i zmienia tylko w webie (`CMHabitNew` nie ma pola).
- Godziny z Ustawień działają w widoku dnia; tydzień na telefonie nie ma osi godzin.
- `m-sleep-sheet.test` „równe godziny” bywa za wolny pod pełnym obciążeniem (limit 5 s).
- `CMFilterSheet`: sama makieta łamie wiersz warunku w pion.

## Telefon, część 3 (29.11)

- „Pomoc i opinie” na telefonie bez „Centrum pomocy” (aplikacja nie ma artykułów) i bez skrótów klawiszowych.
- Wyciszenie rekordów i odnowień w centrum powiadomień: makieta pokazuje więcej rodzajów niż aplikacja zapisuje (nawyk, blok, odnowienie).
- Przegląd cz. 3: indeks Ustawień przez `usePushDevice` zapisuje urządzenie przy każdym wejściu (także na desktopie).
- Przegląd cz. 3: po zwężeniu okna z desktopu dzwonek na Dziś nie ma kropki do powrotu do karty.
- Przegląd cz. 3: opinia obiecuje „model telefonu”, a wysyła przeglądarkę i system.
- Przegląd cz. 3: „Odczytaj” bez opisu dostępności; „Wstecz” na nowych ekranach dokłada wpis do historii.
- Przegląd cz. 3: arkusz „Nowa strona” nie zatrzymuje fokusu; `/powiadomienia` na desktopie ma układ telefonu.

- Plan Free/Pro: przy limicie szablonów `saveTemplate` zdąży założyć nowe ćwiczenia, zanim baza odrzuci szablon.

- Subskrypcje-moduł: `PinnedCard`, `pinned_cards` w schemacie i `use-table-store` zostają dla zgodności danych (UI ich nie czyta, poza „zrobione” w starych stronach Projektów).

- ~~Niestabilny e2e: `[web] today.spec.ts:89` (kafelek nawyku) padł raz w PR 24~~ — ten sam test nawyku co wyżej (`today.spec.ts:198`), najpewniej ta sama przyczyna; naprawione 11.12.

## Northwind, etap 0 (przegląd 2026-11-30)
- Kropka statusu na plakietkach, które nie są statusem: „szyfr.” (column-menu), „z masą ciała” (exercise-detail), „cel X h” (sleep-card), kategoria (m-renewal-sheet), add-field-dialog, „TO” (devices-card), „✓ zakończony” (gym-summary).
- Pasek postępu #6b9a78 na torze ma ok. 2,95:1 (wartość z makiety).
- Stare resztki: cień FAB `rgba(38,38,38,…)`, cień przycisku primary skopiowany w block-dialog i habit-dialog, komentarze o #686868 i półprzezroczystej zieleni.
- `main` z `tabIndex=-1`: klik obok podglądu odnowienia nie oddaje fokusu na wpis.

## Northwind, etap 1 (powłoka i katalog modułów, 2026-12-01)
- `create_page` pozwala na niesystemowe strony 'passwords'/'subscriptions' (bez limitu jednego); e2e limitu Free z tego korzysta.
- Onboarding: 23505 z `create_page` wraca nazwę do `pending_pages` i ponawia przy każdym renderze; równoległe dodanie tego samego modułu → „Nie udało się zapisać”; test `addModule` bez asercji `user_id`.
- Brak testu zmiany ikony i „bez tabeli brak przycisku”; na telefonie dodatkowe tabele starej strony Subskrypcji pod MSubs.
- Pasek boczny: wartości wpisów sejfu czytane tylko dla liczby (load-sidebar ~124); drugi odczyt profilu; odświeżanie liczników po akcjach niesprawdzone w e2e; `aria-label` na `span`; fokus po błędzie w „+”; chevron „Przypięte nawyki” bez zwijania; brak testu `week_start=sun`; `setModuleHidden` przyjmuje strony systemowe.
- Na renderze zakładającym strony z onboardingu karta Free może policzyć mniej modułów (`loadUsage` równolegle z `loadPages`).
- Ręczne paski bez nowych okruszków: templates-list, template-editor, exercise-detail, habit-detail, not-found (etapy 4–7); długa nazwa modułu bez spacji może rozpychać okruszki; `h1` wewnątrz `nav`.
- Telefon „Moduły”: brak filtra `pointerId` w przeciąganiu; nakładające się zapisy kolejności; uchwyt i „Dodaj” < 44 px; przełącznik bez natychmiastowej reakcji; brak auto-przewijania; okruszek „Więcej” nie jest linkiem; karta Pro także na Pro; stare nazwy testów i komentarze o `/strony`; `/wiecej` czyta `loadSidebar` drugi raz; `catch` może połknąć redirect.
- Do decyzji Mejsona: logo `RhytmLogo` zamiast ciemnego kafelka z makiety; „Pomoc i opinie” jako menu, nie link; przypinanie nawyku tylko z listy nawyków (bez szczegółów i telefonu); strzałki kolejności tylko z klawiatury (WCAG 2.5.7 bez widocznych przycisków); Hasła bez przełącznika (makieta ma); `Switch` 36×20 zamiast 51×31.

## Northwind, etap 2 (Dziś, 2026-12-01)
- Arkusz „Szybko dodaj” na telefonie (`MQuickAdd`) nie jest przebudowany wg `MNQuickAdd` (jedno pole z „Rozpoznane z tekstu”, zakładki Blok/Zadanie/Nawyk/Trening); zadania istnieją tylko w blokach.
- Kolumna „Przypomnienie” w planie dnia: „włączone”/„—”; makieta pokazuje „push 07:25” (wymaga zapisu wyprzedzenia przypomnienia w bloku).
- Kafelek „Kroki” z `NWTodayPole` pominięty (aplikacja nie ma danych o krokach).
- Akcje zbiorcze planu dnia bez optymizmu (odświeżenie po akcjach) i bez zaznaczania treningów.
- `Pierwsze kroki` na telefonie i na webie to dwa osobne stany lokalne (oba drzewa w DOM); ukrycie w jednym widać w drugim dopiero po odświeżeniu.
- Karta Subskrypcji na Dziś czyta stronę modułu osobnym zapytaniem `loadPage` (poza `Promise.all` w `loadToday`).
- Okno danych `loadToday` obejmuje dwa miesiące bloków i zadań przy każdym wejściu na Dziś (do pomiaru, gdy będzie wolno).
- Nowy własny sport z karty „Twój sport” to klucz w `tracked_sports` bez wiersza `activity_kinds` (powstaje przy pierwszym zapisie aktywności).
- Przegląd gałęzi (Minor): numer tygodnia „vs tyg. N” przy tygodniu od niedzieli (brać środek tygodnia); sen z 60 dni pomija noc przy porównaniu miesiąca 31. dnia; „bez zmian” zamiast „brak porównania” w kafelkach Nawyki i Sen bez danych z poprzedniego okresu; kafelek własnego sportu bez celu „0 / 0 sesje” i odmiana „sesje/pominięty”; porównanie końca miesiąca (31.03 vs 28.02); `aria-selected` na `<tr>` i `role=toolbar` bez strzałek; `loadTodaySubscriptions` połyka błąd bazy; `todaySummaries` i `dayPlan` liczone podwójnie (web i telefon).

## Northwind, etap 3 (Kalendarz, 2026-12-02)
- Usunięcie bloku w Dziś (tabela planu, telefon) jest natychmiastowe; „Cofnij” przez 5 s działa tylko w kalendarzu.
- Linia „Powtarza się …” z dymku bloku w makiecie jest w stopce jako plakietka (bez zdania w nagłówku).
- Wiersz „cały dzień” i nagłówki weekendu w siatce bez tła `#fafafa` (kolumny mają).
- Warstwa Google, przycisk „Zrobione”, wybór wyprzedzenia przypomnienia (5/10 min) poza zakresem.
- Przegląd (Minor): ukryte po sukcesie usunięcia zostają ukryte do przeładowania (Activity); liczniki dnia i pusty stan siatki liczą blok czekający na usunięcie; rok w nagłówku dnia na telefonie z `date` zamiast ze środka tygodnia (1.01.2027 → „tydzień 53”); blokada podwójnego usunięcia pomijana na ścieżce `onSchedule`; 4+ nakładających się bloków w wąskiej kolumnie zachodzą na sąsiada.
- Zamknięcie karty w trakcie 5 s „Cofnij”: zwykły fetch może zostać przerwany (potrzebny route handler z `keepalive`); blok może wrócić po ponownym otwarciu.
- Kolumny `profiles.calendar_from_hour` i `calendar_to_hour` są nieużywane od usunięcia ustawienia „Godziny siatki” (2026-12-02); do usunięcia osobną migracją.
- Limit 5 nawyków na Dziś pilnuje tylko okno w widoku Nawyki; serwer, okna z Dziś i szczegółów nie (etap 4).
- Kafelek „Najdłuższa seria” porównuje surowe dni i tygodnie; role=status w heatmapie i karcie snu ogłasza każde najechanie; nazwa przycisku ilościowego bez „dziś nie w planie”; „0 z 0” w opisie wykresu tygodniowego (etap 4).
- Etap 5 (Sport, web): wariant „Twój sport: X” (kolumna `tracked_sports` już jest; wymaga wczytania do profilu Sportu i wariantu nagłówka); przycisk „Pusty trening” i etykieta „Zacznij” na liście szablonów; akcje zbiorcze zaznaczenia w tabeli; „Cofnij” po „Pomiń”.
- Etap 5 (przegląd gałęzi): pominięta sesja (`skipped_at`) nadal widoczna w kalendarzu głównym i na Dziś; pominięte i minione wystąpienia szablonu znikają z tabeli Sportu zamiast stać jako „Pominięty” (`templateOccurrences` zaczyna od dziś); brak „Cofnij” po „Usuń trening” i „Usuń trening” w oknie „Zmień termin” dla biegu / innego sportu; e2e „Dodaj trening → Bieg → Zrobiony”, „Pomiń”, „Nowy widok”; zapisany `filter` z bazy bez walidacji (jeden zły jsonb wysypie /sport); stopka „1–0 z 16”; przy starcie 23:59 koniec terminu 23:59; limit 20 widoków w wyścigu; pgTAP bez testu RLS dla SELECT i kaskady.

## Northwind, etap 5 część 2 (Sport na telefonie, 2026-12-02)
- Bieg: Trasa i Buty (decyzja Mejsona, brak miejsca w bazie).
- Plan siłowni: „Powtarzaj”, przypomnienie, sprawdzanie kolizji w kalendarzu, „Ten i następne w serii” (decyzja Mejsona).
- „Twój sport” na webie (telefon zrobiony).
- Przerwa w siłowni bez „dalej 72,5×5”; szablony bez „ok. N min” (baza nie zna czasu trwania szablonu).
- Ćwiczenie na telefonie: zakres wspólny z webem (po zmianie szerokości okna web może pokazać „3 mies.” bez przycisku tego zakresu).
- Przegląd (Minor): szybkie stuknięcia „Jak się czułeś?” mogą cofnąć widok do starej wartości przy błędzie pierwszego zapisu; pasek dni w planie siłowni pozwala wybrać miniony dzień tygodnia (od razu „pominięty”); wybrany sport wskakuje na pierwszy kafel (kafle się przesuwają); etykiety miesięcy wykresu „Rok” łączą ten sam miesiąc z dwóch lat; akcje przesunięcia wiersza listy są przed wierszem w kolejności fokusu.

## Northwind, etap 6 część 1 (Moduły web, 2026-12-03)
- „Tabela” w Subskrypcjach bez wspólnej góry z Kartami (pasek, liczby, zakładki, przełącznik kalendarza) jak w `NWMain`; filtr i fraza z Kart nie przechodzą do tabeli.
- Wybór Karty/Tabela niezapamiętany (ryzyko hydracji przy `localStorage`).
- Okno „Dodaj subskrypcję”:
  - cena przyjmuje „Infinity” i „1e3”, a odrzuca „1.234,50”;
  - pola okna pochodzą z danych serwera, nie z magazynu (kategoria dodana chwilę wcześniej w Tabeli nie pojawi się w oknie);
  - brak toastu „Dodano” z „Cofnij”;
  - Enter niczego nie wysyła;
  - tabela bez Kwoty cyklicznej wymaga ceny, a potem ją pomija.
- Kafelki Subskrypcji:
  - szybki podwójny klik „Wstrzymaj” daje dwa toasty;
  - filtr kategorii działa po etykiecie, a nie po id opcji;
  - `SubscriptionCards` i `BulkBar` renderują się w ukrytej tabeli pod Kartami.
- Cel roczny Książek (`year_goal`) nie jest związany z rokiem, więc przechodzi na następny.
- `setYearGoal` nie czeka na zapis szablonu widoków (`poZapisieSzablonu`); przy równoczesnym zapisie jeden z nich może zginąć (wąski wyścig).
- Średnia ocena Książek liczy oceny 0 (makieta tylko > 0).
- Kafelki Haseł odszyfrowują wszystkie wiersze przy każdej zmianie wierszy.

## Northwind, etap 6 część 2a (Moduły na telefonie, 2026-12-03)
- Segment ma 40 px na telefonie (< 44) — kontrolka wspólna (MProjects, MSubs, MSubAdd).
- Zbędny zewnętrzny `overflow-x` przy Tablicy Projektów na telefonie.
- Tablica Projektów na telefonie bierze wiersze i ukryte pola z aktywnej zakładki webu, a Lista wszystkie wiersze; po zmianie rozmiaru `AddFieldDialog` montuje się dwa razy.
- `MRowDetail` zostaje otwarty w portalu po przejściu na układ webu (zamyka się tylko arkusz Haseł).
- Liczba „abc” w polu liczbowym czyści wartość (jak web); „Postęp” > 100 zapisuje się, pasek pokazuje 100%.
- `sumyGrup` w `page-table.tsx` bez `useMemo` (tanie).
- Subskrypcje na telefonie: wybrana kategoria jest tylko maskowana, nie czyszczona (powrót wiersza przywraca filtr); wiersze bez kategorii widać tylko we „Wszystkie”.
- Hasła na telefonie: inicjał w szczegółach zawsze czarny (lista ma kolor); efekt zamknięcia przy blokadzie zależy od `onClose`; „Cofnij” po „Użyj” ustawia „Zmienione” na dziś; otwarcie szczegółów odszyfrowuje wszystkie wiersze (dla „Używane też w”).
- e2e sejfu: blokada przy otwartym arkuszu klikana przez `dispatchEvent` (zastępuje automatyczną blokadę; wierniej: `page.clock`).

## Redesign webu (2026-12-04)
Z przeglądów zadań 1-11 (ledger `.superpowers/sdd/2026-12-04-redesign-webu/progress.md`, pełne listy w `task-N-review.md`).

**Powłoka i wspólne kontrolki (zadania 1-2)**
- Etykieta aktywnej pozycji (`ETYKIETA_AKTYWNA`) po poprawce zadania 1 nie jest już na stronach ani przypiętych nawykach; zielona jest tylko na pozycjach modułów i „Hasła” (makieta: `dzis`…`ustawienia`). Do decyzji, czy „Hasła” też ma ją mieć.
- `ETYKIETA_AKTYWNA` i `POZYCJA_AKTYWNA` to dwie stałe, a `aktywna(x) ? ETYKIETA_AKTYWNA : undefined` powtarza się w pięciu miejscach.
- Pasek KPI bez semantyki a11y.
- Kruche asercje `className` w testach kontrolek.

**Plan i teksty (zadanie 3)**
- Roczna cena 99,99 zł nigdzie nie jest widoczna (plan nie ma przełącznika rok/miesiąc); widać tylko 9,99 zł / mies.
- Pozostałe „ — ” poza makietami (np. `delete-account-card`).

**Dziś (zadanie 4)**
- Kruche selektory `.grid` i `.box-border` w testach.
- `.nw-head p` (`#52525b`, `mt-1`) zastosowane tylko na Dziś; reszta ekranów do sprawdzenia.

**Kalendarz i kategorie (zadanie 5)**
- Kategoria z zapisanym `#0070f3` otwiera się bez zaznaczonego kafelka koloru (web i telefon).
- Limit komórki miesiąca liczy odnowienia jak wpisy (dwa odnowienia inaczej niż w makiecie).
- Brak testu pickera z `#0070f3`.

**Sport (zadanie 6)**
- „Zobacz plan tygodnia” to `<a href>`, a nie `<button>` (Spacja nie działa).
- Testy pustego stanu i `preventDefault` słabe.
- Nieużywane gałęzie w `sport-cards`.

**Nawyki (zadanie 7)**
- Dosłowne kolory słupków zamiast tokenów.
- Etykieta przycisku „X — dziś nie w planie” ma myślnik.
- Brak zrzutów przy 1000 i 1280 px.

**Szczegóły nawyku (zadanie 8)**
- Po cofnięciu odhaczenia etykieta „częściowo” zostaje do odświeżenia.
- Równoległe zapisy przy podwójnym kliknięciu (zachowanie store sprzed pakietu).

**Szybkie dodawanie (zadanie 9)**
- Linia „Nie rozpoznano” jest poza regionem live (jak w makiecie).
- Etykiety nawyku i snu inne niż w makiecie (wg briefu).

**Moduły: Książki, Subskrypcje, Kosz (zadanie 10)**
- Test `queryByText("aktywne")` w Subskrypcjach prawie pusty (lepiej sprawdzać brak plakietki albo dokładnie etykietę i wartość kafelka).
- Brak testów zielonego `PRZYCISK_PASKA_ON`, plakietki liczby przy aktywnej zakładce (`view-tabs.tsx`) i ramki 1 px (`RAMKA`).
- Zakładki Subskrypcji nie mają plakietki liczby przy aktywnej, w odróżnieniu od `ViewTabs` (sprawdzić w `NWMain`).
- Nowy kontener i lista zakładek w `subscription-tiles.tsx` bez przesunięcia wcięcia (formatowanie).
- Testy zadania 10 nie szły czerwone najpierw.

**⌘K, onboarding i Ustawienia (zadanie 11)**
- Podświetlenie trafienia na aktywnym wierszu ⌘K prawie niewidoczne (jak w makiecie).
- Teksty bez odpowiednika w makiecie (motyw, daty, anulowanie Pro, siatka) na etap 7 albo później.
## Northwind, etap 7 web (2026-12-04)
Z przeglądów zadań 1-11 (ledger `.superpowers/sdd/2026-12-04-northwind-etap-7-web/progress.md`, pełne listy w `task-N-review.md`).

**Powiadomienia: serie nawyków (zadanie 3)**
- Okno 400 dni w liczeniu serii: progi powyżej 400 dni nie odpalą.

**Konto: reset i usunięcie (zadanie 6)**
- Karta maila na resecie mówi „ważny 60 min” zamiast „wygasa o HH:MM”.
- Środkowy punkt osi „Ostatni tydzień…” ma własny tekst (do potwierdzenia przez Mejsona).

**Onboarding (zadanie 8)**
- Do decyzji: przypomnienie „Przed blokiem” 5 min zamiast 10 z makiety; fioletowa „Praca” w podglądzie; krok 3 na telefonie z opisem webu; tytuł kroku 1 z makiety.

**Ustawienia (zadanie 9)**
- Długi łańcuch klas `SEKCJE` w `[zakladka]/page.tsx`.
- Nadpisanie `!bg` w stopce usunięcia konta (`delete-account-card.tsx`).

**Plan i płatności (zadanie 10)**
- Pominięte: daty odnowienia, lista faktur, „Wznów” (płatności nieaktywne).


## Dziś v3 (2026-12-08)
Z przeglądów zadań i przeglądu końcowego (`final-review.md`, ledger `.superpowers/sdd/2026-12-08-dzis-v3/progress.md`).

**Dane i akcje**
- `mostMoved` liczy datę przeniesienia w UTC i skumulowane `moves` wiersza (nie tylko z bieżącego tygodnia).
- Zmiana całej serii (dzień tygodnia) nie przenosi statusów; minione wystąpienia nowego wzoru z 7 dni trafią do „Do potwierdzenia”.
- Błąd odczytu `moves` traktowany jak 0; read-then-upsert nieatomowy.
- `rest` przy równoległych żądaniach spoza UI może utworzyć pusty duplikat bloku (UI blokuje przycisk).
- `saveDaySummary` nie sprawdza, czy wystąpienie się zaczęło (RLS pilnuje własności).
- `split_block_series` przy `p_from` ≤ pierwszy dzień skasowałby statusy (ścieżka nieosiągalna z UI).
- Limit 1000 wierszy statusów w `load-today.ts` (shortcut opisany w kodzie).
- Brak profilu → dzisiejsze zakończone bloki jako „Do potwierdzenia”.

**Ekran**
- Błąd szybkiego statusu (✓, „Zakończ”, „Pomiń”) daje ogólny toast zamiast komunikatu akcji (`useTodayStore`).
- Nieudane „Cofnij” nie daje drugiej szansy; częściowy błąd podsumowania nie odświeża danych pod oknem.
- Chip w nagłówku nie wie o „Później” z karty „Teraz”.
- Dzwonek pobiera `/api/powiadomienia` przy każdej nawigacji (montuje się z nagłówkiem).
- Brak animacji wzrostu od zera przy wejściu; Segment w podsumowaniu 28 px zamiast 26; `span` nagłówka w `listbox`, bez strzałek.
- Zaokrąglanie startów w propozycjach niespójne (15/30 min); `Busy` nie obsługuje bloków przez północ.

**Testy i kod**
- Brak testów: progu 15 pkt (para 14/15), sumowania `moves`, remisów, przełomu miesiąca, odmiany 1/5 bloków, zapisu z nie-pierwszą propozycją; e2e nie porównuje nowego `start_local` z klikniętą propozycją.
- Zduplikowane drobiazgi (`DNI`, `liczba()`, formatery czasu) i nieużywany `_nowMin` w `doneKpi`.

## Dziś na gotowych komponentach (2026-12-09)
Z przeglądów zadań i przeglądu końcowego (`final-review.md`, ledger `.superpowers/sdd/2026-12-08-dzis-gotowe-komponenty/progress.md`).

- Kod dostawców zmieniony lokalnie (`sidebar`, `number-ticker`, `progress`, `contribution-graph`, znaczniki `// rhytm:`): ponowna instalacja z rejestru cofnie poprawki (m.in. polski `<title>` Kibo, `fontSize={-8}` zerujący odstęp nad siatką heatmapy).
- Hero: `initialDimension` 600 px daje mały skok układu przed hydratacją; obwódka dzisiejszego słupka nie rośnie razem z nim.
- NumberTicker nie odświeża tekstu przy zmianie samego `format`.
- NowCard: zmiana stanu przemontowuje kartę i odtwarza wejście.
- Dni heatmapy niedostępne z klawiatury (tylko `<title>`).
- Wyłączone przyciski shadcn mają `opacity-50` (kontrolki miały .64).
- „Brak nawyków” nie używa `Empty`; powtarzane stałe stylu kart i pól wyboru w plikach Dziś.
- Stopka paska bocznego przypięta na dole (przewija się tylko środek); `ChevronDown` 16 px; odstęp Szukaj–Dziś.
- Brak testu klawiatury Select w podsumowaniu.

## Kalendarz na gotowych komponentach (2026-12-09)
Z przeglądów zadań i przeglądu końcowego (`final-review.md`, ledger `.superpowers/sdd/2026-12-09-kalendarz-gotowe-komponenty/progress.md`).

- Logika stanu i kolorów bloku powielona w `time-grid`, `month-grid`, `agenda-view`, `block-popover`.
- Duplikat nazwy kategorii blokowany tylko w nowym oknie webu (Ustawienia, telefon i serwer pozwalają); domyślny wolny kolor liczony w 3 miejscach.
- Fokus na „Cofnij” po usunięciu przez atrybuty sonnera (kruche, pilnuje tylko e2e); toast jasny zamiast ciemnego z makiety.
- Tabs jako linki: Spacja nic nie robi, `type="button"` na `<a>`.
- Agenda: wiersz bloku bez `aria-haspopup`; odnowienia w dniach spoza miesiąca w widoku miesiąca; brak kreski przy kolumnie numerów tygodni.
- `switch.tsx` bez znacznika `rhytm:` przy `bg-brand`; `data-day` w `ui/calendar` zależne od locale.
- `pagehide` w opóźnionym usuwaniu bez `keepalive` (sprzed pakietu).

## Web bez telefonu (10.12, `feat/bez-telefonu`)

- Kalendarz: widok dnia nadal wczytuje cały tydzień (`src/app/(app)/kalendarz/page.tsx`), ślad po pasku tygodnia na telefonie; zawęzić przy redesignie Kalendarza.
- Brak testu filtra ukrytego źródła odnowień (`shown:false`) w `calendar-view.test.tsx` (pokrywał go usunięty test telefonu).
- `command-menu` bez testów spóźnionej odpowiedzi, frazy < 2 znaków, uszkodzonego „Ostatnio” i toastu błędu.
- Flaga `prosbaMenu` (pasek boczny → menu „+”) zostaje `true`, gdy rozwinięcie się nie uda.
- e2e ⌘K w `search.spec.ts`: Ctrl+K w `toPass()` może przy wolnym otwarciu zamknąć okno kolejną próbą (Ctrl+K przełącza) — lepiej czekać na element po hydratacji.
- `form-dialog.tsx`: propsy `phoneHeader/phoneCancel/phoneSubmit` zostają do decyzji o arkuszu wiersza (zobacz „Do decyzji” w dzienniku 10.12).
- W `docs/design/mockups` leży jeszcze ok. 55 starych makiet telefonu o nazwach obecnych ekranów webu (`CM*`); znikną przy odświeżaniu sekcji z kanwy.

## Dziś wg Rhytm Data Design (11.12, `feat/dzis-data-design`)

- `finishBlock`/`undoFinishBlock` bez atomowości (rollback statusu jest); `undoFinishBlock` bez filtra `block_id` celu; `restoreOccurrence` nie sprawdza błędu `delete` starego klucza.
- N+1 w `insertFromTemplate` (do 50 wywołań).
- Przyciski nazw bez akcji (sen, blok bez zadań); podwójny przycisk nawyku (checkbox i nazwa).
- Błędy akcji pokazują ogólny toast zamiast komunikatu akcji (`applyOptimistic`).
- Brak „{km} w trakcie” na karcie Bieg i średniej z 4 tygodni w dymku „Czas w blokach”; karta „Bloki dziś” wlicza wczorajsze do „do potwierdzenia”.
- `dayCounts` bez osobnego testu na bloku sprzed 3 dni; wcięcie JSX przy `FreeDayBanner`.
- „Z szablonu dnia” przy różnej strefie źródłowego bloku i profilu.

## Dziś część B (11.12, `feat/dzis-czesc-b`)

- Pasek: błąd historii daje serię 0 zamiast braku płomienia; drugie zapytanie o historię sekwencyjne (można równolegle); fallback dnia w UTC przy błędzie `loadSidebar`.
- Pasek: wyścig nadpisań przy szybkim odhaczeniu dwóch nawyków; brak „tyg.” przy serii tygodniowej; mylny komentarz w `load-sidebar.test.ts:144`.
- Powiadomienia: „Oznacz wszystkie” jako zwykły button; długie klasy `TabsList` (wariant w `tabs.tsx`); brak testu powrotu do „Wszystkie”.
- Pomoc: kolory osi czasu „Co nowego” na sztywno; skróty jako jeden `Kbd` zamiast osobnych klawiszy.
- Szybkie dodawanie: pełny formularz na Dziś przez `router.push`; słaby test „jedno okno”; Ctrl ⇧ K na 404 bez sesji; brak testu błędu ładowania przy ponownym otwarciu.
- Ctrl K: Enter przy braku wyników nic nie robi + button w `role=listbox` (warte poprawy); dwa komunikaty naraz (błąd szukania + brak wyników).
- Ctrl K: kontekst wszystko-albo-nic (`allSettled`); brak limitu stron; duplikat Subskrypcji przy nieprzejętej stronie; data snu z zegara przeglądarki.
- Ponów: brak asercji „jeden wpis statusu po Ponów”; brak testu odmontowania; `zakonczBlok` po Ponów z domknięcia ze starymi danymi.
- 500: synchroniczny wyjątek z `retry` zostawia „Sprawdzam…”; `global-error` bez `dmSans.variable` (sprawdzić czcionkę nagłówka).

## Kalendarz K1 (11.12, `feat/kalendarz-k1`)

- Wspólne id toastu przeciągnięcia i edycji bloku (konwencja z `BlockDialog`).
- Zmiana tygodnia nie animuje wejścia bloków (animacja tylko po montażu siatki).
- Brak wskaźnika ładowania między „Niezrobione” a oknem przeniesienia.
- Hoverowy „+” w komórce miesiąca zasłania licznik „3/4” (jak w makiecie).
- Agenda bez odznaki tygodnia.
- Ok. 10 zapytań przy otwarciu okna bloku (`loadBlockInsight` liczy cały wniosek z 28 dni) — węższe zapytanie.
- „Ponów” w toastach Kalendarza (`useCalendarStore` bez ponowienia).

## Niestabilny e2e nawyku (11.12, `feat/e2e-nawyk-dzis`)

- `shell.spec.ts:78` padł raz na 4 powtórzenia: Ctrl+\ naciśnięte zaraz po odświeżeniu nic nie zrobiło. Prawdopodobnie skrót wysłany przed hydratacją (niesprawdzone); podobny test Ctrl+Shift+K w `today.spec.ts` ponawia skrót do skutku.

## Sport (12.12, `feat/sport-data-design`)

- Powiadomienie o 8:00 może objąć szkic wpisu z tego samego dnia.
- Wąskie okno przy kasowaniu pustego szkicu w drugiej karcie oraz w `switchDraftTemplate` i `cancelGymLog` (sprawdzenie, potem kasowanie): seria wpisana w tej chwili przepadnie; funkcja w bazie, gdy to się zdarzy.
- Podwójny klik w „niezrobiony” nadpisałby powód na serwerze (ekran blokuje przycisk).
- Ponowienie „Zapisz jako szablon” po zerwanym połączeniu może dać drugi szablon.
- Ponowne dodanie ćwiczenia w 6 s po usunięciu jego ostatniej serii, gdy dodanie nowej się nie uda.
- „Anuluj” planu bez szablonu i bez wpisanych serii nie ostrzega o usuniętych ćwiczeniach.
- „Anuluj” na skopiowanym treningu odtwarza ćwiczenia z szablonu, nie z kopii.
- Pusty szkic użyty ponownie po edycji szablonu ma jeszcze stare ćwiczenia (`openGymLog`).
- Kruchy test `today/readouts.test.tsx`; kolory na sztywno w siatkach Kalendarza; podwójny komparator kolejki w `sport-side`.
- Statystyki biegu: podpisy osi i słupków cyframi mono zamiast Inter z makiety; karta odczytu niższa o 6 px.
- `chart`, `select`, `empty` i `contribution-graph` w `src/components/ui` nie mają użytkownika poza testem (sprzed Sportu).

## Nawyki i sen (12.12, `feat/nawyki-data-design`)

- `setHabitArchived`: gdy nawyk ma wersję harmonogramu z wczoraj i z dziś, archiwizacja nadpisuje wczorajszą dzisiejszą. Poprzedni stan oddaje tylko „Cofnij”.
- `setHabitArchived`: zwykłe „Przywróć” w dniu archiwizacji zostawia dzisiejszą wersję harmonogramu z wczorajszą datą.
- Edycja nawyku to kilka zapisów bez transakcji: po częściowym błędzie i ponowieniu „Cofnij” oddaje stan w połowie zmieniony.
- Limit 5 nawyków na Dziś nie jest atomowy: dwa zapisy naraz mogą dać 6.
- Okno nawyku otwarte z Dziś nie proponuje serii bloków, która zaczyna się po wczytanym zakresie dni. W Nawykach ją widać.
- Zapytania o harmonogramy i powiązania na liście nawyków nie są stronicowane (limit 1000 wierszy). Harmonogramy idą od najstarszych, więc po przekroczeniu limitu pierwsze wypadną najnowsze wersje. Szczegóły mają już osobne zapytanie.
- Trzy drobne różnice od makiety: strzałka dymka w odczycie jest na środku, kwadraty „Ostatnie 7 dni” są ok. 2,5 px niżej, zakładki historii ucinają długie nazwy.
- `CMHabitDetail` (makieta): najechanie na słupek tygodnia psuje ekran makiety; dymek odtworzony ze stylów.
- Dziś pokazuje „Brak nawyków / Dodaj nawyk”, gdy wszystkie nawyki są „X razy w tygodniu” i mają spełniony cel. Lepszy byłby tekst „Na dziś nic nie zostało”.
- Licznik przy „Przypięte nawyki” w pasku bocznym liczy każdy nawyk, który da się dziś odhaczyć; główny licznik pomija te ze spełnionym celem tygodnia.
- Pasek boczny: odhaczenie częściowej ilości i ponowne kliknięcie (zamiast „Cofnij”) kończy na 0.

## Pieniądze (12.12, `feat/pieniadze-data-design`)

- Transakcja dodana w drugiej karcie w chwili usuwania jej konta albo kategorii zostaje przy ukrytym koncie lub kategorii.
- „Cofnij” pierwszego z dwóch usunięć kategorii (A → B, potem B → C) przywraca A pustą; transakcje zostają w C.
- Wyciąg: dwa naprawdę równoczesne zapisy tego samego podglądu mogą zdublować import (baza nie ma na to ograniczenia).
- Wyciąg: okno otwarte od wczoraj nie porówna wierszy z odnowieniem zapisanym dziś.
- Wyciąg: „01/02/2026” to zawsze 1 lutego; plik z datami amerykańskimi zamieni dzień z miesiącem.
- Wyciąg: osobne kolumny „Obciążenia” i „Uznania” oraz pliki bez wiersza nagłówka.
- Kwoty odnowień na siatce Kalendarza mają „zł” na sztywno; dymek, Dziś i Ctrl K używają waluty z profilu.
- Gdy odnowienia były kiedyś ukryte w menu starej tabeli, teksty na liście subskrypcji wspominają o przypomnieniu, dopóki użytkownik nie włączy przełącznika.
- `FormDialog` i `ConfirmDialog` (stare okna): klik w komunikat nadal je zamyka; nowe okna już nie.
- Niskie okno przeglądarki (poniżej ok. 790 px): komunikat po „+ Nowa” przez 6 s zasłania stopkę okna transakcji.
- Podwójny klik w „Usuń” przy kategorii z transakcjami zamyka okno bez usuwania.
- Subskrypcje: kwoty rzędu miliona nachodzą na siebie w tabeli przy oknie ok. 1280 px.
- Przejście między miesiącami na produkcyjnym buildzie (mignięcie nagłówka) sprawdzone tylko na serwerze dev.

## Nauka (13.12, `feat/nauka-data-design`)

- Okienko ilości nawyku w odhaczonym dniu pokazuje cel, a nie zapisane minuty (45 min widać jako 20).
- Grupa „Gatunek” w oknie książki ma `display: contents`; niektóre czytniki mogą przez to pominąć jej nazwę.
- Szukanie w bibliotece i w tabeli kursów wymaga polskich znaków („zycie” nie znajdzie „życie”). Ctrl K już ich nie wymaga.
- Stałe stylów `CHIP_OKNA`, `ETYKIETA` i `LINK` leżą w plikach okna gatunków i bocznej kolumny, a używa ich pięć innych plików.
- „Od kiedy” w formularzu bloków liczy się od godziny wczytania strony; po długim otwarciu może pokazać blok, który już się zaczął. Serwer liczy od bieżącej godziny.
- Edycja książki w chwili, gdy jej gatunek jest usunięty, zapisuje „Bez gatunku”; „Cofnij” usunięcia gatunku już jej nie przypisze.
- W logu serwera w CI powtarza się błąd `loadBlockInsight: cookies was called outside a request scope`. Był już na `main` przed tą gałęzią.
- `e2e/pages.spec.ts:86` przeszedł w CI dopiero przy ponowieniu.
- Test Pieniędzy „włączenie odnowień w kalendarzu włącza też pole ukryte dawnym menu” (`src/features/money/subs-view.test.tsx:189`) czasem pada w pełnym przebiegu: sprawdza przełącznik od razu, a ten wraca chwilę później. Wystarczy `waitFor`, jak w teście obok.

## Projekty (13.12, `feat/projekty-data-design`)

Stałe bloki (rzadkie, nic nie ginie bez ostrzeżenia, chyba że napisano inaczej):
- Seria podzielona w Kalendarzu („To i następne”) ma dwa odcinki, a aplikacja zna jeden. Skrócenie terminu obetnie tylko późniejszy, a przy zmianie dni zadania projektu z pierwszego odcinka tracą blok bez komunikatu.
- Termin skrócony, gdy któreś z dalszych wystąpień było rozliczone z góry: dni między nowym terminem a tym wystąpieniem zostają odwołane, a późniejsze przedłużenie terminu nie wydłuża serii.
- Pytanie o bloki przy zakończeniu nie widzi przypiętej serii z Kalendarza, która zaczyna się za ponad 28 dni. Seria wtedy zostaje.
- Po wstrzymaniu z zostawionym wystąpieniem i wznowieniu, gdy nową serię usunięto w Kalendarzu, okno edycji pokaże to jedno wystąpienie jako włączony stały blok.
- „Cofnij” zmiany dni albo godziny kasuje zadania dopisane w międzyczasie do nowej serii. W Nauce jest tak samo.
- Dziennik nie ma wpisu o stałych blokach, gdy seria wraca po przedłużeniu minionego terminu albo gdy zabrakło na nią miejsca.
- „Termin wolny” może być na wyrost, gdy projekt zaczyna się za ponad 60 dni.

Reszta:
- Kalendarz: gdy zapis bloku się uda, a padnie poprawka jego zadań albo wyjątków, „Spróbuj ponownie” może przesunąć serię drugi raz. Istniało przed tą gałęzią.
- Wersję zadania sprawdza akcja, nie baza: zmiana z drugiej karty w ułamku sekundy między odczytem a zapisem może zostać nadpisana.
- Po cofnięciu odznaczenia zadania `tasks.done_at` to południe UTC dnia zrobienia. Aplikacja czyta dziś tylko `done`.
- „Przywróć” projektu i zadania w Koszu nie ma „Cofnij” (książki i kursy mają).
- Push o odnowieniu (SQL) czyta też ukryte dawne strony Projektów i Książek, jeśli ktoś dodał w nich kolumnę „Data odnowienia”.
- Podpisy na osi kamieni nachodzą na siebie, gdy kilka kamieni zaczyna się tego samego dnia. Kamienie wpisane nie po kolei nie są sortowane.
- Tablica zadań: po nieudanym zapisie karta wraca, ale fokus ginie.
- Nieznane id w `/kalendarz?projekt=` zostaje w adresie.
- `stronami` (odczyt po 1000 wierszy) leży w `learn/load-learn.ts`, a używają go też Projekty.
- Niestabilne e2e, które przechodzą przy ponowieniu: `pages.spec.ts` (trzy testy) i `shell.spec.ts:78`.

## Hasła (13–14.12, `feat/hasla-data-design`)

- Sesja wygasła w trakcie zapisu hasła: akcja przenosi na logowanie, a pełne przeładowanie strony kasuje szkic okna.
- Gdy sieć padnie po zapisie na serwerze, a przed odpowiedzią, ponowne „Dodaj do sejfu” utworzy drugi wpis. Tak samo w innych oknach.
- Próby hasła głównego bez sieci nie są liczone (decyzja 15 w dzienniku), więc offline można zgadywać bez limitu.
- Gdy szkicu nie da się odczytać, a „Pytaj o hasło przy podglądzie” jest włączone, okno z hasłem głównym może pojawić się dwa razy.
- Po zapisie wpisu raport liczy się dwa razy (raz od razu, raz po odświeżeniu z serwera).
- Pasek siły na karcie tworzenia sejfu liczy polskie litery jako symbole, a lista wymagań obok traktuje je jak litery. O przyjęciu hasła decyduje lista.
- Nazwa kategorii z samym tabulatorem: baza obcina tylko spacje, resztę obcina akcja.
- Wpisy czytane są po 1000; usunięcie w drugiej karcie dokładnie między stronami może pominąć jeden wpis do odświeżenia. Dotyczy tylko sejfów powyżej 1000 wpisów.
- „Cofnij” zmiany nazwy kategorii bierze starą nazwę osobnym odczytem przed zapisem. Zmiana z drugiej karty w tym ułamku sekundy da przy cofnięciu starszą nazwę.
- Konto, które założy stronę Haseł dokładnie w trakcie migracji, może zostać bez dwóch nowych kolumn. Naprawia to `select public.hasla_nowe_kolumny();`.
- Brakujące testy: cofnięcie usunięcia kategorii z cudzymi danymi i przy 100 kategoriach (pgTAP), pusty tekst przy zapisie ze sprawdzaniem (`strict`), reset sejfu w trakcie zmiany hasła głównego.

## Podróże (14.12, `feat/podroze-data-design`)

- Zmiana celu wyjazdu przy niedostępnej mapie zostawia stare współrzędne; kolejna edycja sama tego nie naprawi, dopóki nie zmieni się nazwa albo kraj.
- Wydatek dodany na Dziś u celu, gdy jest tam już jutro, ma datę ze strefy profilu i nie wchodzi do „dziś”.
- Limit wyszukiwania miejsc (30 na minutę) jest w pamięci procesu i nie obejmuje pytań przy zapisie wyjazdu.
- Dwa wyjazdy w to samo miejsce mają na mapie znaczniki jeden na drugim.
- „Pokaż na mapie” na karcie Dziś otwiera wyjazd bez zaznaczenia punktu.
- Rzeczy z listy do spakowania nie da się usunąć pojedynczo.
- Usunięcie trwającego wyjazdu i „Cofnij”: minione pominięte dni zostają zwykłymi odwołaniami.
- Po trwałym usunięciu rezerwacji jej zostawiona zapłata traci dopisek „(odwołane)”.
- Zmiana samych ćwiczeń szablonu (długości treningu) nie przelicza pominięć w dniu wylotu do następnego zapisu.
- Gdy Photon i Nominatim nie odpowiadają, zapis kliknięty zaraz po szukaniu czeka do ok. 8 s.

## Kanwa z 15.12: zmiany w gotowych sekcjach (decyzja Mejsona: po Stronach, osobne pull requesty)

- **Zrobione 15.12 (PR 96), Ustawienia i Kosz 16.12 (PR 104), logowanie i onboarding w PR 105. Czytelność (WCAG AA) na wszystkich ekranach:** drobny tekst min. 11 px, szary `#71717a`/`#8a8a86`/`#a1a1aa` → `#6b6b73`, tekst trwającego bloku `#b54708`, ramki pustych pól wyboru `#8a8a86`, obszar kliknięcia 24–28 px. Notatka `cmn-CMTodayFlow`.
- **Zrobione 15.12 (gałąź `feat/pasek-okno-bloku`). Nowy blok:** „Powtarzanie” jako Select, „Więcej opcji” zwinięte (notatka, przypomnienie), pole Projekt tylko przy kategorii „Projekty”. Notatki `cal-cmn-CMBlockDialog`, `cal-cmn-CMBlockProject`.
- **Zrobione razem z oknem bloku. Dziś, nowe konto:** te same okna bloku, nawyku i snu co w modułach, otwierane nad pustym ekranem (`CMEmptyToday`).
- **Zrobione 15.12 (gałąź `feat/sport-kroki`). Sport:** okna „Zapisz bieg”, „Inny sport” i „Zaplanuj trening” w trzech krokach, wynik biegu w dwóch, trudność wymagana i na start pusta; „Zapisz bieg” w statystykach (`CMRunWhen/How`, `CMActivityWhen/How`, `CMGymPlanWhat/Run/When`, `CMRunResultHow`, `CMRunStats`).
- **Zrobione 16.12 (PR 104). Limity Free** zgodne z makietą Ustawień i pilnowane w bazie.
- Tekst „5 stron” w materiałach publicznych (np. strona we Framerze) do sprawdzenia przez Mejsona po zmianie limitu na 3.
- Plan tygodnia w Odżywianiu: etykieta „kcal plan /” wystaje ok. 9 px ze swojej kolumny (tak było przed zmianą czytelności).
- **Zrobione 15.12 (gałąź `feat/zadania-w-bloku`). Zadania z projektu w bloku** (kanwa z 15.12 wieczorem, `CMBlockTasks`): „Dodaj z projektu” w okienku i w oknie bloku, jedno zadanie w jednym nadchodzącym bloku, odhaczenie wspólne dla bloku, Dziś i projektu. Razem z tym na Dziś: powód niezrobionego bloku w dymku i link do projektu przy zadaniu. Osobny pull request po oknach Sportu.
- Sport: po „Zaplanuj ten bieg” i zamknięciu planowania fokus klawiatury nie wraca do przycisku, który otworzył pierwsze okno (`useReturnFocus`).

## Strony na wzór Notion, 2026-12-16 (PR 100)

- **Podstrona wycięta i wklejona na innej stronie** trafia do Kosza, a wklejony blok prowadzi do strony z Kosza. Da się ją przywrócić na dawne miejsce. Prawdziwe przeniesienie wymaga zmiany strony nadrzędnej w zapisie dokumentu.
- **Baza wycięta i wklejona na innej stronie** to kopia, a oryginał leży w Koszu 30 dni. Kopia ma nowe adresy wierszy, więc dawne linki do wierszy prowadzą do oryginału.
- **Plan Free z 3 bazami:** przeciągnięcie bazy ze strony wprost do otwartego wiersza trafia na limit, bo kopia powstaje przed usunięciem oryginału. Oryginał zostaje w Koszu.
- Pole wyboru przy zadaniu w edytorze (BlockNote) nie ma własnej nazwy dla czytników ekranu.
- Kosz: powyżej 200 podstron w wierszach usuniętych baz reszta dostaje własne wpisy.

## Ustawienia i Kosz, 2026-12-16 (PR 104)

- Motyw, język i format daty są na ekranie nieaktywne („wkrótce”). Kanału e-mail i płatności nie ma.
- Kredyty AI w planie Pro (tak mówi strona): osobny pakiet.
- Kolumna `notification_settings.weekly_summary` jest nieużywana; podsumowanie tygodnia ma własną. Do usunięcia osobną migracją.
- Przywrócenie z Kosza wyjazdu, projektu, punktu, rezerwacji i bazy danych nie ma „Cofnij”.
- Plan Free z 10 aktywnymi nawykami: zarchiwizowany nawyk usunięty z ekranu szczegółów nie wróci z Kosza, dopóki nie zwolni się miejsce, choć nie zwiększyłby liczby aktywnych.
- Blok i nawyk w nim usunięte kolejno, a przywrócone w odwrotnej kolejności (najpierw blok): wracają oba z historią, ale bez powiązania ze sobą.
- Powiadomienia z modułów co minutę przechodzą po wszystkich kontach i ich blokach. Wystarczy przy obecnej liczbie kont, przy tysiącach trzeba to podzielić.

## Logowanie i Onboarding, 2026-12-16 (PR 105)

- „Wczytaj z kalendarza” (Google, Outlook, iCloud) jest nieaktywne z „wkrótce”: osobny pakiet, wymaga weryfikacji aplikacji przez Google.
- Wyniki szukania z modułu spoza konta odpadają po wczytaniu, więc przy wielu trafieniach w usuniętym module reszty może być mniej niż zwykle.
- Ustawienia → Powiadomienia pokazują też rodzaje z modułów, których nie ma na koncie (nie przychodzą).
- „Plan na dziś” o 7:30 liczy też posiłki z Odżywiania, gdy tego modułu nie ma na koncie (`add_module_notifications`, `x.posilki`).
- Podpowiedzi na ekranie 404 pokazują wszystkie moduły; moduł spoza konta otwiera ekran z „Dodaj moduł”.
- Nawyk wybrany wieczorem, przy układaniu jutra, jest do odhaczenia już dziś.
- Po przekroczeniu godziny ekran „Kod wygasł” liczy czas od wysłania w tej karcie; Supabase nie odróżnia złego kodu od wygasłego.
- **Przed betą:** zweryfikować domenę w Resend i zmienić adres nadawcy w Supabase. Bez tego maile Auth (kod, reset hasła) dochodzą tylko na adres Mejsona.
