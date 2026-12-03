# Northwind etap 6, część 2b: menu tabeli, filtr, import, kosz, nowa kolumna i sejf na telefonie — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dokończyć moduły na telefonie według makiet MNTableMenu, MNFilterSheet, MNAddField, MNImportCSV, MNImportCSVMap, MNTrash, MNVault, MNVaultSetup i MNVaultReset.

**Architecture:** Menu tabeli zmienia aktywny widok tabeli (ten sam co na webie) i zapisuje go. `PhoneTableApi` dostaje widok i akcje widoku, a listy telefonu (Książki, Projekty, Strony WWW, Hasła, lista Subskrypcji) biorą wiersze po filtrze i sortowaniu widoku. Sejf, kosz i import korzystają z istniejących akcji. Zmienia się tylko układ telefonu, bez migracji.

**Tech Stack:** Next.js 16, React 19, Supabase, Tailwind 4, `@/components/controls`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 6) i makiety `MN*` w `docs/design/mockups` (wiążące; czytać też skrypt makiety).

## Decyzje Mejsona (2026-12-03)

- Sejf bez Face ID i bez klucza odzyskiwania z 24 słów. Na telefonie: hasło główne, siła hasła, reset przez wpisanie „USUŃ”. Klucz i Face ID to osobny pakiet (2c).
- Sortuj, Grupuj, Filtr i Kolumny zmieniają aktywny widok i go zapisują (jak web). Listy telefonu sortują się i filtrują według widoku. Grupuj działa tam, gdzie ekran ma grupy. Kolumny ukrywają pola w arkuszu wiersza.

## Global Constraints

- Teksty UI i komentarze po polsku. Kod płaski, bez funkcji pomocniczych skaczących po plikach. W SQL aliasy z `AS` (tu nie ma SQL).
- Cele dotyku co najmniej 44 px (chipy: `after:` inset; rząd z przewijaniem: `-my-1 py-1`).
- `fields` ze store to nowa tablica przy każdym renderze: nigdy nie wstawiać jej do zależności efektu.
- Telefon to szerokość poniżej 800 px (`max-[799px]:`), web bez zmian wyglądu.
- Po zablokowaniu sejfu w stanie nie zostaje jawny tekst.
- Pliki mają CRLF.

## Review Focus

1. Filtr z telefonu zapisany w widoku, potem otwarty na webie: web pokazuje te same warunki (ten sam `FilterCond`).
2. Widok bez wierszy po filtrze: ekran pokazuje pusty stan z „Wyczyść filtr”, a nie pustą stronę.
3. Pole ukryte w Kolumnach to pole tytułu albo pole, po którym ekran grupuje: tytuł nie da się ukryć, a grupy działają dalej.
4. Import CSV z plikiem > 5 MB, pustym albo bez nagłówków: komunikat, nic się nie zapisuje.
5. Reset sejfu: „Wyczyść sejf” jest nieaktywny, dopóki pole nie ma dokładnie „USUŃ”.

---

### Task 1: Widok w `PhoneTableApi` i listy telefonu według widoku

**Files:**
- Modify: `src/features/pages/table/page-table.tsx` (`PhoneTableApi`, budowa `api`)
- Modify: `src/features/pages/table/mobile/m-books.tsx`, `m-projects.tsx`, `m-websites.tsx`, `m-subs.tsx` (lista), `src/features/passwords/mobile/m-passwords.tsx`, `m-row-detail.tsx`
- Test: testy tych plików

**Interfaces:**
- Produces: `PhoneTableApi` dostaje:
  - `view: { name: string; filters: FilterCond[]; sort: SortKey[]; groupBy: string | null; hiddenFieldIds: string[] }`;
  - `patchView(patch: Partial<{ filters: FilterCond[]; sort: SortKey[]; hidden_field_ids: string[] }>) => Promise<boolean>`;
  - `setGroupBy(fieldId: string | null) => Promise<boolean>`;
  - `addField(...)`, w kształcie jak w store (Task 4).

  Akcje wołają istniejące akcje store (`patchView`, `setGroupBy`, `addField`). `api.rows` to wiersze po filtrze i sortowaniu AKTYWNEGO widoku (sprawdź, czy dzisiejsze `wierszeTelefonu` liczą aktywny widok, czy „Wszystkie”, i popraw na aktywny).

- [ ] Testy:
  - MBooks, MProjects, MWebsites, MPasswords i lista MSubs pokazują wiersze z `api.rows` (filtr widoku ukrywa wiersz, sort widoku zmienia kolejność);
  - liczniki i sumy (Subskrypcje „Miesięcznie”, liczba w podpisie) liczą dalej z `allRows`;
  - MBooks i MProjects grupują po `view.groupBy`, jeśli to pole Wyboru albo Statusu, a w innym wypadku po dotychczasowym polu Status;
  - MRowDetail nie pokazuje pól z `hiddenFieldIds`, z wyjątkiem tytułu;
  - pusty wynik przy aktywnym filtrze pokazuje „Brak wyników” i przycisk „Wyczyść filtr”, który woła `patchView({ filters: [] })`.

  Uruchom: mają paść.
- [ ] Zaimplementuj; `pnpm -s test` zielone.
- [ ] Commit `feat(telefon): listy modułów według aktywnego widoku`.

### Task 2: MNTableMenu z Sortuj, Grupuj i Kolumny

**Files:**
- Create: `src/features/pages/table/mobile/m-table-menu.tsx` (+ test)
- Modify: `src/features/pages/module-view.tsx` (`menuTelefonu`), ekrany telefonu (przycisk „Więcej” otwiera MTableMenu)

**Interfaces:**
- Produces: `MTableMenu({ open, title, api, onClose, onFilter, onAddField, onImport, trashCount, onHide, pageMenu })`.

Arkusz z nagłówkiem (tytuł modułu, X 34 px) i grupami jak w makiecie:
- **Sortuj** pokazuje wartość „Pole ↓/↑” i otwiera podarkusz: lista pól (bez sekretów), stuknięcie ustawia sort, drugie stuknięcie odwraca kierunek, „Bez sortowania”.
- **Grupuj** pokazuje wartość z nazwą pola albo „Brak” i otwiera podarkusz z polami Wyboru i Statusu oraz „Brak”.
- **Filtr** pokazuje „N aktywny/aktywne/aktywnych” (`rowsForm`) albo „Brak” i woła `onFilter`.
- **Kolumny** pokazuje „N z M” i otwiera podarkusz z przełącznikami pól. Tytuł jest wyłączony i zawsze widoczny.
- **Nowa kolumna** (`onAddField`) i **Import z CSV** (`onImport`) ukryte przy `readOnly`.
- **Kosz** pokazuje liczbę usuniętych wierszy tego modułu i prowadzi do `/ustawienia/kosz`.
- **Ukryj moduł** (czerwona ikona, podpis „Wróci w Więcej → Moduły”) używa istniejącego ukrywania modułu (przełącznik w Więcej → Moduły; znajdź akcję). Po ukryciu przenosi do `/` z toastem.

Ruling: na końcu jest wiersz „Nazwa, ikona i usunięcie strony”, który otwiera dotychczasowe `PageMenu`. Makieta go nie ma, ale bez niego telefon straci te akcje.

- [ ] Testy:
  - wartości w wierszach: sort, grupa, liczba filtrów i „5 z 6”;
  - Sortuj woła `patchView({ sort })`, a drugie stuknięcie odwraca kierunek;
  - Grupuj woła `setGroupBy`;
  - przełącznik w Kolumnach woła `patchView({ hidden_field_ids })`, a przełącznik tytułu jest wyłączony;
  - `readOnly` ukrywa „Nowa kolumna” i „Import z CSV”;
  - „Ukryj moduł” woła akcję ukrycia.

  Uruchom: mają paść.
- [ ] Zaimplementuj, podepnij we wszystkich ekranach telefonu. Testy zielone.
- [ ] Commit `feat(telefon): menu tabeli MNTableMenu`.

### Task 3: MNFilterSheet

**Files:**
- Create: `src/features/pages/table/mobile/m-filter-sheet.tsx` (+ test)

**Interfaces:**
- Produces: `MFilterSheet({ open, api, noun, onClose })`. `noun` to dopełniacz liczby mnogiej do „Pokaż N …” (np. „książek”); ekrany podają go same, jak `RZECZOWNIK`.

Sekcje budowane z pól widoku (bez tytułu i sekretów):
- pole Wyboru albo Statusu: chipy wielokrotnego wyboru (`in`);
- Ocena: segment „Dowolna / ★ 3+ / ★ 4+ / ★ 5” (`gte`);
- Data: segment „Kiedykolwiek / W {rok} / Ostatnie 30 dni” (`this_year`, ostatnie 30 dni wstecz). Sprawdź, czy `within_days` liczy wstecz. Jeśli nie, dodaj w `table-model.ts` op `last_days` z testem i obsługą w `filter-popover.tsx` (etykieta „w ostatnich N dniach”), żeby web pokazał ten sam warunek.

W nagłówku jest plakietka „N aktywny”. Arkusz trzyma szkic w swoim stanie. „Pokaż N {noun}” liczy wynik na żywo i zapisuje filtr (`patchView({ filters })`). „Wyczyść” zapisuje pusty filtr. Warunki, których arkusz nie umie pokazać (np. tekstowe z webu), zostają w filtrze nietknięte.

- [ ] Testy:
  - chipy i segmenty budują właściwe `FilterCond`;
  - licznik „Pokaż 7 książek” zmienia się na żywo;
  - zapis woła `patchView` raz;
  - obce warunki zostają;
  - „Wyczyść” daje `[]`;
  - plakietka „1 aktywny”.

  Uruchom: mają paść.
- [ ] Zaimplementuj; testy zielone.
- [ ] Commit `feat(telefon): arkusz filtra MNFilterSheet`.

### Task 4: MNAddField

**Files:**
- Create: `src/features/pages/table/mobile/m-add-field.tsx` (+ test)

**Interfaces:**
- Produces: `MAddField({ open, api, onClose })`.

Arkusz „Nowa kolumna”: pole „Nazwa kolumny”, siatka typów Tekst / Liczba / Wybór / Data / Ocena / Link (ikony jak na webie w `add-field-dialog.tsx`). Wybór pokazuje „Opcje”: chipy dodanych opcji i „+ Dodaj” z polem tekstowym, usunięcie opcji przez X na chipie. „Dodaj kolumnę” zakłada pole tą samą akcją co web. Walidacja jak na webie: pusta nazwa i zajęta nazwa dają błąd pod polem.

- [ ] Testy:
  - walidacja nazwy;
  - każdy typ wysyła właściwy `type`;
  - Wybór wysyła opcje w kolejności;
  - błąd zapisu zostawia arkusz otwarty;
  - przycisk zablokowany w trakcie zapisu.

  Uruchom: mają paść.
- [ ] Zaimplementuj; testy zielone.
- [ ] Commit `feat(telefon): arkusz nowej kolumny MNAddField`.

### Task 5: Import z CSV na telefonie (MNImportCSV, MNImportCSVMap)

**Files:**
- Create: `src/features/pages/table/mobile/m-import-csv.tsx` (+ test)
- Read: `src/features/pages/table/csv-import-dialog.tsx`. Z niego bierzemy parsowanie, limity i automatyczne dopasowanie. Nie kopiuj logiki: jeśli jest wewnątrz komponentu, przenieś ją do `table-model.ts` albo istniejącego pliku z logiką CSV, z testem, i użyj w obu miejscach.

**Interfaces:**
- Produces: `MImportCsv({ open, api, title, onClose })`, pełny ekran z „Wstecz” i paskiem kroków.

**Krok 1 z 2, „Wybierz plik”:**
- podpis „Do modułu {tytuł}. Pierwszy wiersz to nagłówki kolumn.”;
- strefa „Wybierz z Plików” („CSV lub TSV · do 5 MB”);
- karta pliku: nazwa, „N wierszy · M kolumn · K KB”, X usuwa plik;
- „Dalej”.

**Krok 2 z 2, „Dopasuj kolumny”:**
- podpis „Dopasowaliśmy A z B automatycznie.”;
- wiersz na kolumnę pliku: nazwa, „np. {pierwsza wartość}” i chip z polem albo „Pomiń”; stuknięcie otwiera wybór pola;
- żółta karta „N wiersze bez tytułu zostaną pominięte.”, gdy N > 0;
- stopka „Importuj N {rzeczownik}”.

Zapis tą samą akcją co web (`importCsvRows`), potem toast jak na webie.

- [ ] Testy:
  - plik > 5 MB albo pusty daje komunikat;
  - automatyczne dopasowanie i licznik „Dopasowaliśmy”;
  - zmiana chipu na „Pomiń”;
  - liczba pominiętych bez tytułu;
  - „Importuj 181 …” woła akcję z wierszami;
  - „Wstecz” w kroku 2 wraca do kroku 1 z plikiem.

  Uruchom: mają paść.
- [ ] Zaimplementuj; testy zielone (z testami webowego importu).
- [ ] Commit `feat(telefon): import CSV MNImportCSV`.

### Task 6: Kosz na telefonie (MNTrash)

**Files:**
- Modify: `src/features/settings/trash-list.tsx` (+ test), `src/app/(app)/ustawienia/kosz/page.tsx` w razie potrzeby

Na telefonie układ jak w makiecie:
- nawigacja „Wstecz” (do `/wiecej`, sprawdź trasę MNMore), tytuł „Kosz” i link „Opróżnij” (istniejące opróżnianie, z potwierdzeniem jak dziś);
- podpis „Elementy z kosza usuwamy na stałe po 30 dniach.”;
- jedna grupa wierszy: inicjał, „Książka: Clean Architecture” (rzeczownik modułu + tytuł; strona: „Strona: …”), podpis „{moduł} · usunięto wczoraj/12.11 · zostało N dni” i przycisk „Przywróć” (44 px).

Web bez zmian. Liczbę usuniętych wierszy modułu dla „Kosz N” w MTableMenu podaje `api` (np. `trashCount` z wierszy z `deletedAt`, jeśli store je ma; inaczej z loadera; sprawdź).

- [ ] Testy:
  - układ telefonu: podpisy, „zostało N dni” i odmiana;
  - „Przywróć” woła akcję;
  - „Opróżnij” pyta o potwierdzenie.

  Uruchom: mają paść.
- [ ] Zaimplementuj; testy zielone.
- [ ] Commit `feat(telefon): kosz MNTrash`.

### Task 7: Sejf na telefonie (MNVault, MNVaultSetup, MNVaultReset) bez Face ID i klucza

**Files:**
- Modify: `src/features/vault/vault-unlock-card.tsx`, `vault-setup.tsx`, `vault-reset-dialog.tsx` (+ testy). Tylko układ telefonu (`max-[799px]:`), web bez zmian.

**MNVault:**
- „Wstecz”, kłódka, „Sejf jest zablokowany”;
- „N haseł · zaszyfrowane na tym urządzeniu. Nawet my ich nie widzimy.” (odmiana, N z modułu, jeśli dostępne; bez N sam drugi człon);
- pole „Hasło główne” i główny przycisk „Odblokuj” (zamiast Face ID);
- link „Nie pamiętasz hasła głównego?” otwiera reset;
- „Sejf zablokuje się sam po N min bezczynności.” (N z ustawień sejfu).

**MNVaultSetup:**
- „Nowy sejf”, kroki według istniejącego przepływu; pasek kroków liczy prawdziwe kroki;
- „Ustaw hasło główne” z opisem z makiety;
- pasek siły (4 kreski) z podpisem z `strength.ts`, pole „Powtórz”;
- bez karty klucza odzyskiwania i bez przełącznika Face ID;
- „Dalej”.

**MNVaultReset:**
- pełny ekran „Reset sejfu” z „Wstecz”;
- bez sekcji klucza; od razu karta „Nie mam klucza” z tekstem o usunięciu N haseł;
- pole „Wpisz USUŃ, żeby potwierdzić”;
- czerwony „Wyczyść sejf”, aktywny tylko przy dokładnie „USUŃ”; użyj `WordConfirm` / `matchesWord`, jeśli pasuje.

Ruling: tekst „Nie mam klucza” zamieniamy na „Nie pamiętasz hasła głównego?”, bo klucza nie ma (do „Do decyzji”).

- [ ] Testy:
  - teksty i liczby;
  - „Odblokuj” woła odblokowanie;
  - błędne hasło pokazuje dotychczasowy błąd;
  - pasek siły;
  - „Wyczyść sejf” nieaktywny bez „USUŃ”, aktywny z „USUŃ” i woła reset;
  - web: dotychczasowe testy przechodzą bez zmian.

  Uruchom: mają paść.
- [ ] Zaimplementuj; testy zielone.
- [ ] Commit `feat(sejf): ekrany sejfu na telefonie wg MNVault`.

### Task 8: e2e, zrzuty i dokumentacja

**Files:**
- Modify: `e2e/pages.spec.ts`, `e2e/sejf.spec.ts`, `e2e/visual.spec.ts`
- Modify: `docs/superpowers/dziennik/…`, `stan-projektu.md`, `odlozone.md`

- [ ] Nowe testy e2e na telefonie:
  - Książki: „Więcej” → Filtr → Status „Czytam” → „Pokaż N książek”. Lista ma tylko Czytam. Na webie (desktop) ten sam widok ma ten filtr.
  - Nowa kolumna typu Wybór z dwiema opcjami pojawia się w arkuszu wiersza.
  - Sejf: reset na telefonie wymaga „USUŃ”.
- [ ] Zrzuty na telefonie: `strony-menu-tabeli`, `strony-filtr-arkusz` (wraca), `strony-nowa-kolumna`, `import-csv-krok-1`, `import-csv-krok-2`, `kosz`, `sejf-zablokowany`, `sejf-reset`.
- [ ] `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone.
- [ ] Dziennik, stan projektu i odłożone. Commity `test(e2e): menu tabeli i sejf na telefonie` i `docs: …`.
