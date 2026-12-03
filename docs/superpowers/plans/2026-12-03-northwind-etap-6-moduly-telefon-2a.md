# Northwind etap 6, część 2a — Moduły na telefonie (listy, arkusze) — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ekrany telefonu (< 800 px) modułów Książki, Projekty, Strony WWW, Subskrypcje i Hasła według makiet `MN*`, z arkuszem wiersza `MNRowEdit` (zapis od razu) i polem „Postęp” w Książkach.

**Architecture:** każdy moduł dostaje własny komponent telefonu podpięty przez istniejący prop `renderPhone` w `PageTable` (wzór: `MSubs`, `MPasswords`). `PhoneTableApi` rośnie o akcje magazynu potrzebne do zapisu od razu (`updateCell`, `addRowInline`, `deleteRow`, `duplicateRow`). Pole „Postęp” to zwykłe pole `number` z `number_format: "percent"`: nowe moduły dostają je z szablonu, istniejące z migracji.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, `@/components/controls`, Vitest, Playwright, Supabase (pgTAP).

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 6) i makiety w `docs/design/mockups`: `MNBooks`, `MNProjects`, `MNWebsites`, `MNSubs`, `MNSubAdd`, `MNPasswords`, `MNPasswordDetail`, `MNRowEdit`. Makiety są wiążące w sprawach wyglądu.

## Decyzje Mejsona (2026-12-03)

- Część 2 dzielimy: 2a (ten plan) i 2b (menu tabeli `MNTableMenu`, filtr `MNFilterSheet`, import `MNImportCSV*`, kosz `MNTrash`, nowa kolumna `MNAddField`, sejf `MNVault*`).
- Książki dostają pole „Postęp” (%), z migracją dla istniejących modułów.
- Projekty na telefonie: przełącznik Lista / Tablica; Tablica to ta sama tablica co na webie, przewijana w poziomie.
- Szczegóły hasła: generator, „Zmienione” z daty ostatniej zmiany wiersza (`updated_at`), „Używane też w” z porównania odszyfrowanych haseł przy otwartym sejfie.

## Global Constraints

- Teksty UI i komentarze po polsku; kod płaski, bez helperów skaczących po plikach; w SQL aliasy zawsze z `AS`.
- Układ telefonu tylko poniżej 800 px (`min-[800px]:hidden` wokół `renderPhone`, jak dziś); web bez zmian.
- Cele dotyku min. 44 px; kontrolki z `@/components/controls`; arkusze to `FormDialog` (na telefonie arkusz od dołu).
- Tekst jawny sekretów żyje tylko w stanie komponentu szczegółów / arkusza; blokada sejfu go czyści; nic nie trafia do store w postaci jawnej.
- Pasek dolny (`TabBar`) i przycisk „Wstecz” do `/wiecej` jak w obecnych `MSubs` / `MPasswords`.
- „…” w nagłówku na razie otwiera obecne menu strony (`PageMenu` w arkuszu); `MNTableMenu` to część 2b.
- Kod musi działać na starej bazie (bez migracji): brak pola „Postęp” = brak paska.

## Review Focus

1. Zapis od razu w `MRowDetail`: szybkie kolejne zmiany tego samego pola i zamknięcie arkusza w trakcie zapisu nie gubią ostatniej wartości.
2. Moduł w trybie tylko do odczytu (sejf zablokowany) i wiersze bez tytułu / bez daty / bez kategorii nie wysypują list.
3. Własne tabele z polami o innych nazwach: listy biorą pola z szablonu po nazwie i typie; brak pola = brak elementu, bez błędu.
4. Generator haseł: `crypto.getRandomValues`, nigdy `Math.random`; „Użyj” szyfruje przed zapisem.
5. Migracja: idempotentna (drugie uruchomienie nic nie dodaje), nie dotyka modułów, które mają już pole „Postęp”.

---

### Task 1: Pole „Postęp” w Książkach (szablon i migracja)

**Files:**
- Modify: `src/features/pages/templates.ts` (szablon `books`: pole `{ key: "progress", name: "Postęp", type: "number", config: { number_format: "percent" } }` po „Status”)
- Create: `supabase/migrations/20261214100000_ksiazki_postep.sql`
- Create: `supabase/tests/ksiazki_postep.test.sql`
- Test: `src/features/pages/templates.test.ts` (albo istniejący test szablonów)

**Interfaces:**
- Produces: pole „Postęp” (`number`, `number_format: "percent"`) w tabeli Książek; wartości 0–100.

- [ ] Test szablonu: `TEMPLATES.books.fields` zawiera `progress` z typem `number` i `number_format: "percent"`; uruchom, ma paść.
- [ ] Dopisz pole do szablonu; test zielony; popraw testy, które liczą pola Książek.
- [ ] Migracja: dla każdego bloku `table` strony z `template_key = 'books'` (nieusuniętej), który nie ma pola o nazwie „Postęp”, wstaw pole `number` z `{"number_format":"percent"}` na pozycji `max(position)+1`, z `user_id` właściciela bloku. Bez `DELETE`, bez zmian w wierszach. Idempotentna.
- [ ] pgTAP: blok Książek bez pola dostaje jedno; drugie wykonanie bloku `do` z migracji nie dodaje drugiego; blok z istniejącym „Postęp” nie dostaje duplikatu; moduł Projekty nietknięty.
- [ ] Commit `feat(książki): pole Postęp w szablonie i migracja dla istniejących modułów`.

### Task 2: API telefonu i arkusz wiersza `MRowDetail` (MNRowEdit)

**Files:**
- Modify: `src/features/pages/table/page-table.tsx` (`PhoneTableApi` i obiekt `api` przy `renderPhone`)
- Create: `src/features/pages/table/mobile/m-row-detail.tsx`, `m-row-detail.test.tsx`

**Interfaces:**
- Produces w `PhoneTableApi`:
  - `updateCell: (row: PageRow, field: PageField, value: unknown) => Promise<boolean>` (to samo co `store.updateCell`);
  - `addRow: (values?: Record<string, unknown>) => Promise<PageRow | null>` (przez `store.addRowInline`, zwraca założony wiersz);
  - `deleteRow: (row: PageRow) => Promise<boolean>` (miękkie usunięcie jak na webie, toast „Usunięto „X”” z „Cofnij”);
  - `duplicateRow: (row: PageRow) => Promise<boolean>` (`store.duplicateRows([id])`);
  - `today: IsoDate`.
- Produces: `MRowDetail({ open, noun, row, fields, readOnly, today, onClose, api })` — arkusz `MNRowEdit`: nagłówek z nazwą rzeczownika modułu (np. „Strona WWW”, „Książka”, „Projekt”) i „Zamknij” (X), duży tytuł wiersza, podpis „Dotknij pola, żeby je zmienić. Zmiany zapisują się od razu.”, karta pól (etykieta po lewej, wartość po prawej; stuknięcie: tekst/liczba/URL → pole edycji, Enter/Escape/blur kończy i zapisuje; Wybór/Status → lista opcji, wybór zapisuje i zamyka; Data → DatePicker; Ocena → gwiazdki; Checkbox → Switch), na dole „Usuń” (czerwony) i „Duplikuj”. Sekrety i Kwota cykliczna/Data odnowienia: pole pokazane, edycja przez istniejący `MRowSheet` (przycisk „Edytuj” w wierszu pola).
- Rzeczownik: `books` „Książka”, `projects` „Projekt”, `websites` „Strona WWW”, inne: tytuł modułu.

- [ ] Testy `MRowDetail`: zmiana tekstu i Enter woła `updateCell` raz z nową wartością; wybór opcji Statusu woła `updateCell` z id opcji i zamyka listę; „Usuń” woła `deleteRow` i zamyka arkusz; „Duplikuj” woła `duplicateRow`; `readOnly` nie pokazuje edycji ani przycisków; dwie szybkie zmiany pola zapisują ostatnią wartość. Uruchom, mają paść.
- [ ] Zaimplementuj; rozszerz `api` w `page-table.tsx`; testy zielone, stare testy `MSubs` / `MPasswords` zielone.
- [ ] Commit `feat(telefon): arkusz wiersza MNRowEdit z zapisem od razu`.

### Task 3: Książki na telefonie (MNBooks)

**Files:**
- Create: `src/features/pages/table/mobile/m-books.tsx`, `m-books.test.tsx`
- Modify: `src/features/pages/module-view.tsx` (`renderPhone` dla bloku modułu `books`)

**Interfaces:**
- Consumes: `PhoneTableApi` z Task 2, `MRowDetail`, pole „Postęp” z Task 1 (opcjonalne).
- Produces: `MBooks({ title, api, today, yearGoal, menu })`.

Układ wg `MNBooks`: nagłówek („Wstecz”, „…” = `menu`, „+” czarny), tytuł, podpis „11 książek · 7 przeczytanych w 2026” (odmiana), szukajka „Szukaj w książkach”, chipy „Wszystkie”, „Czytam N”, „Do przeczytania N” (statusy reading / want), dwie karty: „Przeczytane w RRRR” (liczba, „ostatnia: <tytuł>” z najnowszej daty „Przeczytana”) i „Średnia ocena” („4,1 / 5”, „9 ocen”, tylko oceny > 0); grupy według Statusu w kolejności Czytam, Przeczytane, Chcę przeczytać (plakietka statusu + liczba); wiersz: okładka (kwadrat z pierwszą literą, kolor stały z hasha tytułu), tytuł, „Autor” albo „Autor · d.mm” (data przeczytania), dla Czytam pasek postępu i „62%” (gdy jest pole i wartość), dla Przeczytane gwiazdki. Stuknięcie wiersza → `MRowDetail`. „+” → `api.addRow()` i `MRowDetail` nowego wiersza.

- [ ] Testy: podpis i odmiana (1 książka / 2 książki / 5 książek), chipy filtrują, karty liczą tylko bieżący rok i oceny > 0, wiersz Czytam z postępem pokazuje „62%”, bez pola Postęp brak paska, stuknięcie otwiera arkusz, „+” woła `addRow`. Uruchom, mają paść.
- [ ] Zaimplementuj i podepnij; testy zielone.
- [ ] Commit `feat(książki): ekran telefonu MNBooks`.

### Task 4: Projekty na telefonie (MNProjects)

**Files:**
- Create: `src/features/pages/table/mobile/m-projects.tsx`, `m-projects.test.tsx`
- Modify: `src/features/pages/module-view.tsx`

**Interfaces:**
- Consumes: `PhoneTableApi`, `MRowDetail`, tablica webu (`BoardView` z `src/features/pages/table/board-view.tsx` — sprawdź nazwę i propsy).
- Produces: `MProjects({ title, api, today, menu, board })` (`board` to węzeł tablicy renderowany przez `PageTable`).

Układ wg `MNProjects`: podpis „6 projektów · 3 w toku”, szukajka „Szukaj w projektach”, `Segment` Lista / Tablica; lista w jednej karcie: nazwa (ucięta), po prawej „do 20.11 · za 3 dni” (pomarańczowe, gdy termin ≤ 3 dni i projekt nie jest zrobiony; rok tylko gdy inny niż bieżący: „do 15.02.2027”), bez terminu: repo (bez `https://github.com/`) albo „bez terminu”; pod nazwą plakietki Statusu i Obszaru. Kolejność: W toku, Do zrobienia, Wstrzymane, Zrobione, w grupie po terminie rosnąco (bez terminu na końcu). Tablica: tablica webu w kontenerze `overflow-x-auto`.

- [ ] Testy: podpis, format terminu (dziś / jutro / za N dni / rok), kolor pilnego, repo zamiast terminu, kolejność, przełącznik Tablica pokazuje tablicę. Uruchom, mają paść.
- [ ] Zaimplementuj i podepnij (przekaż tablicę z `PageTable`; jeśli wymaga to nowego propsa w `PhoneTableApi`, dodaj `board: React.ReactNode`).
- [ ] Commit `feat(projekty): ekran telefonu MNProjects z Listą i Tablicą`.

### Task 5: Strony WWW na telefonie (MNWebsites)

**Files:**
- Create: `src/features/pages/table/mobile/m-websites.tsx`, `m-websites.test.tsx`
- Modify: `src/features/pages/module-view.tsx`

Układ wg `MNWebsites`: podpis „5 stron · 2 na żywo”, szukajka „Szukaj stron”, lista w karcie: ikona globu w szarym kwadracie, nazwa, „adres · klient · hosting” (adres bez `https://` i końcowego `/`, puste pomijane), po prawej plakietka Statusu. Kolejność jak w tabeli (pozycja). Stuknięcie → `MRowDetail` z rzeczownikiem „Strona WWW”.

- [ ] Testy: podpis i odmiana (1 strona / 2 strony / 5 stron), linia opisu bez pustych części, szukanie po nazwie i adresie, stuknięcie otwiera arkusz. Uruchom, mają paść.
- [ ] Zaimplementuj i podepnij; testy zielone.
- [ ] Commit `feat(strony): ekran telefonu MNWebsites`.

### Task 6: Subskrypcje na telefonie (MNSubs, MNSubAdd)

**Files:**
- Modify: `src/features/pages/table/mobile/m-subs.tsx` (przebudowa), `m-subs.test.tsx`
- Create: `src/features/subscriptions/m-sub-add.tsx`, `m-sub-add.test.tsx`
- Modify: `src/features/subscriptions/subscriptions-view.tsx`, `src/features/pages/module-view.tsx` (nowe propsy `MSubs`)

**Interfaces:**
- Consumes: `subscriptionTiles`, `subsStats` z `src/features/subscriptions/tiles-model.ts` (część 1), `PhoneTableApi`, `MRowDetail`.
- Produces: `MSubAdd({ fields, today, onClose, onSave })` — ten sam zapis co `AddSubscriptionDialog` (wartości po polach), w układzie `MNSubAdd`.

`MNSubs`: tytuł i „+” w jednym wierszu, podpis „12 aktywnych”, karta sumy: etykieta „Miesięcznie”/„Rocznie”, `Segment` Miesiąc / Rok, kwota, pasek proporcji kategorii (kolory stałe po kolejności), legenda „Kategoria 181 zł” (zaokrąglone do złotych); „Najbliższe odnowienia”: poziomo przewijane karty (inicjał, nazwa, „jutro · 43,00 zł” / „za 7 dni · …” / „1 gru · …” dla > 7 dni), tylko aktywne z datą, do 6; chipy kategorii z liczbą („Wszystkie 13”); lista w karcie: inicjał, nazwa, „Kategoria · odnowienie dd.mm”, po prawej kwota i „/ mies.” albo „/ rok”; wstrzymane wyszarzone z „wstrzymana” zamiast odnowienia. Stuknięcie → `MRowDetail` (Kwota cykliczna i Data odnowienia edytowane przez `MRowSheet`). „+” → `MSubAdd`.
`MNSubAdd`: tytuł „Nowa subskrypcja” z X, Nazwa, Cena z sufiksem „zł”, Cykl `Segment` „Co miesiąc” / „Co rok”, karta z wierszami „Następne odnowienie” (DatePicker), „Kategoria” (lista opcji), „Przypomnienie” — „dzień wcześniej” bez edycji (tak dziś działa kalendarz), przycisk „Dodaj subskrypcję”. Walidacja jak w części 1 („Podaj nazwę subskrypcji.”, „Podaj cenę większą od zera, np. 29,99.”), cena: regex `^\d{1,7}([.,]\d{1,2})?$` po usunięciu spacji (poprawka z odłożonych uwag).

- [ ] Testy `MSubs`: suma miesięczna i roczna (przełącznik), legenda kategorii, kolejka odnowień (kolejność, maks. 6, bez wstrzymanych), chipy filtrują listę, wiersz wstrzymany. Testy `MSubAdd`: walidacja nazwy i ceny (w tym „1e3”, „Infinity”, „1 234,50” → błąd albo 1234,5 zgodnie z regexem), zapis wartości z Aktywna = tak. Uruchom, mają paść.
- [ ] Przebuduj i podepnij; testy zielone; popraw stare testy `CMSubs`.
- [ ] Commit `feat(subskrypcje): ekran telefonu MNSubs i arkusz MNSubAdd`.

### Task 7: Hasła na telefonie (MNPasswords, MNPasswordDetail)

**Files:**
- Modify: `src/features/passwords/mobile/m-passwords.tsx`, `m-passwords.test.tsx`
- Create: `src/features/passwords/mobile/m-password-detail.tsx`, `m-password-detail.test.tsx`
- Modify: `src/features/pages/table-model.ts` i loader wierszy, jeśli `PageRow` nie ma `updatedAt` (dodaj `updatedAt: string | null` z `page_rows.updated_at`)

**Interfaces:**
- Consumes: `useVault()` (`status`, `remainingMs`, `decrypt`, `encrypt`, `lock`), `PhoneTableApi`.
- Produces: `MPasswordDetail({ row, fields, allRows, onClose, onEdit, api })`.

`MNPasswords`: nagłówek („Wstecz”, kłódka „Zablokuj sejf”, „+” „Dodaj hasło”), tytuł „Hasła”, podpis „Sejf odblokowany · zablokuje się za m:ss” (z `remainingMs`, odświeżane co sekundę; zablokowany: obecny stan), szukajka „Szukaj w sejfie”, chipy kategorii z liczbami, żółty baner „N hasła są słabe · A, B” z „Popraw” (tylko przy otwartym sejfie i N > 0; reguła słabego hasła jak w `module-kpis.ts`; „Popraw” otwiera szczegóły pierwszego słabego), lista: inicjał w kolorze, serwis, „login · kategoria”, przycisk kopiowania hasła (po skopiowaniu ikona ✓ na 2 s; czyszczenie schowka jak dziś). Stuknięcie wiersza → `MPasswordDetail`.
`MNPasswordDetail`: arkusz „Hasło” z „Edytuj” (otwiera obecny `MRowSheet`) i X; inicjał, serwis, „adres · kategoria”; karta: Login, Hasło (maska, oczko „Pokaż hasło”/„Ukryj hasło”, kopiowanie), Notatka (odszyfrowana dopiero po „Pokaż”); karta „Generator”: hasło 18 znaków z cyframi i symbolami z `crypto.getRandomValues`, plakietka siły, „Nowe” i „Użyj” (szyfruje i zapisuje pole Hasło przez `api.updateCell`, toast „Zapisano nowe hasło”); karta: „Zmienione” („3 mies. temu” z `updatedAt`), „Używane też w” (serwisy z tym samym hasłem, „nigdzie ✓” gdy brak; liczone po odszyfrowaniu przy otwartym sejfie). Blokada sejfu zamyka arkusz i czyści stan.

- [ ] Testy: podpis z odliczaniem, baner słabych (liczba, nazwy, ukryty przy zablokowanym), kopiowanie pokazuje ✓, szczegóły: maska i „Pokaż hasło” odszyfrowuje raz, „Użyj” szyfruje i woła `updateCell` z szyfrogramem, generator ma 18 znaków z cyfrą i symbolem, „Używane też w” znajduje duplikat, blokada zamyka arkusz. Uruchom, mają paść.
- [ ] Zaimplementuj; testy zielone.
- [ ] Commit `feat(hasła): ekran telefonu MNPasswords i szczegóły MNPasswordDetail`.

### Task 8: e2e, zrzuty i dokumentacja

**Files:**
- Modify: `e2e/pages.spec.ts`, `e2e/visual.spec.ts`, `e2e/sejf.spec.ts` (miejsca na telefonie, które klikały wąską tabelę albo stare `CMSubs` / `CMPasswords`)
- Modify: `docs/superpowers/dziennik/2026-12-03.md`, `stan-projektu.md`, `odlozone.md`

- [ ] Przejrzyj testy e2e z `info.project.name === "mobile"` dla Książek, Projektów, Stron, Subskrypcji i Haseł; przepisz na nowe ekrany. Nowy test: Książki na telefonie — „+”, tytuł w arkuszu, Status „Czytam”, Postęp 40 → wiersz w grupie Czytam z „40%”.
- [ ] Zrzuty: `strony-books`, `strony-projekty`, `strony-websites`, `strony-subscriptions`, `hasla` na telefonie.
- [ ] `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone.
- [ ] Dziennik, stan projektu, odłożone. Commit `test(e2e): ekrany telefonu modułów` i `docs: …`.
