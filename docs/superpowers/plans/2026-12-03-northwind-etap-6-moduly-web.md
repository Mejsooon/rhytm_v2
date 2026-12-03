# Northwind etap 6, część 1 (web) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** moduły Książki, Projekty, Strony WWW, Hasła i Subskrypcje na webie według makiet `NWTable` (kind books/projects/websites/passwords) i `NWMain`.

**Architecture:** tabela (`PageTable`), widoki, filtr, import CSV, sejf i kosz już są i układem odpowiadają `NWTable`, `NWImportCSV`, `NWTrash`, `NWVault*`. Ten pakiet dokłada brakujące części:
- pasek czterech kafelków nad tabelą (`KPIS` ze skryptu `NWTable`), liczony po stronie klienta ze wszystkich żywych wierszy;
- cel roczny Książek w `content.settings` tabeli (`year_goal`), bez migracji SQL (decyzja Mejsona 3.12);
- widok „Karty” Subskrypcji z `NWMain`, domyślny; „Tabela” to obecna pełna `PageTable` (decyzja Mejsona 3.12).

Telefon (MN*) to część 2, osobny pakiet po scaleniu.

**Tech Stack:** Next.js 16, React 19, Supabase, Tailwind 4, `@/components/controls`, Vitest, Playwright (e2e tylko w CI).

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 6). Makiety: `docs/design/mockups/NWTable.dc.html` (skrypt: `KPIS`, `K`), `NWMain.dc.html`, `NWBooks`, `NWProjects`, `NWWebsites`, `NWPasswords`.

## Global Constraints

- Teksty UI i komentarze po polsku; kod płaski; kontrolki z `@/components/controls`.
- Liczby z przecinkiem dziesiętnym („4,1”), kwoty `formatMoney` + „ zł”.
- Pole szablonu w prawdziwej tabeli szukamy po nazwie i typie, opcję po etykiecie (wzór `templateSummaries` w `templates.ts`), bo użytkownik może zmienić tabelę.
- Kafelki liczą wszystkie żywe wiersze (`deletedAt === null`), filtry i szukanie ich nie zmieniają (jak `subscriptionCards`).
- Bez migracji SQL. Wszystko działa na obecnej bazie.

## Review Focus

- Użytkownik usunął albo przemianował pole Status/Ocena/Termin → kafelki nie mogą się wywrócić; pokazują „—” albo 0.
- `year_goal` spoza zakresu albo brak w starych ustawieniach → domyślne 12; zapis waliduje 1–1000.
- Hasła przy zablokowanym sejfie → bez kafelków kondycji (niczego nie odszyfrowujemy); po zablokowaniu wartości znikają z pamięci komponentu.
- Wstrzymaj/Wznów w Kartach przy tabeli bez pola „Aktywna” (kolumna usunięta) → przycisku nie ma, karta zawsze „Aktywna”.
- Rok w „Przeczytane w 2026” to bieżący rok z `today`, nie stała.

---

### Task 1: `year_goal` w ustawieniach tabeli

**Files:**
- Modify: `src/features/pages/schemas.ts` (`tableSettingsPatchSchema`), `src/features/pages/table-model.ts` (`TableSettings`), `src/features/pages/table/use-table-store.ts` (odczyt `zSerwera`, nowa `setYearGoal`)
- Test: `src/features/pages/schemas.test.ts`, `src/features/pages/table/use-table-store.test.ts`

**Interfaces:**
- Produces: `TableSettings.year_goal: number | null` (null = domyślne 12); `store.setYearGoal(n: number): Promise<boolean>` (przez `patchSettings`).

- [ ] Test schematu: `year_goal: 24` przechodzi; `0`, `1001`, `2.5` odrzucone.
- [ ] Test store: brak klucza → `settings.year_goal === null`; `setYearGoal(20)` wysyła patch `{ year_goal: 20 }`.
- [ ] RED → implementacja (`z.number().int().min(1).max(1000).optional()`) → GREEN → commit.

### Task 2: model kafelków modułu

**Files:**
- Create: `src/features/pages/module-kpis.ts`, test `src/features/pages/module-kpis.test.ts`

**Interfaces:**
- Produces: `type ModuleKpi = { label: string; value: string; unit?: string; delta: string; tone: "up" | "dn" | "eq" | "lime" }`;
  `moduleKpis(key: TemplateKey | "passwords" | null, fields: PageField[], rows: PageRow[], today: string, opts?: { yearGoal?: number | null; plain?: (string | null)[] }): ModuleKpi[]` — pusta lista dla innych kluczy i dla haseł bez `plain`.

Treść kafelków (skrypt `NWTable`, `KPIS`; „R” = żywe wiersze, rok = `today.slice(0,4)`):
- **books:** „Przeczytane w {rok}” `y` / `"/ {cel}"`, delta „cel roczny {round(y/cel·100)}%”, tone `up` gdy y ≥ cel, inaczej `lime`; „Czytam teraz” (status Czytam) „w trakcie” `eq`; „Średnia ocena” x,x / „/ 5”, delta „N ocena/oceny/ocen” `eq` („—” bez ocen); „Do przeczytania” (Chcę przeczytać) „na liście” `eq`.
- **projects:** „W toku” n, unit „z {R}”, „aktywne” `lime`; „Zrobione” n, „{pct}% wszystkich” `up`; „Po terminie” (nie Zrobione, termin < dziś) n, „do nadrobienia” `dn` albo „wszystko na czas” `up`; „Najbliższy termin” wartość relatywna („za 5 dni”, „jutro”, „dziś”), delta nazwa projektu albo „brak terminów” `eq`.
- **websites:** „Na żywo” n, „z {R}”, „{pct}%” `up`; „W budowie” „w trakcie” `lime`; „Wyceny” „czeka na decyzję” `eq`; „Klienci” liczba unikalnych niepustych Klientów różnych od „ja” (bez wielkości liter), „unikalni” `eq`.
- **passwords** (`plain` = odszyfrowane Hasło każdego wiersza): „Hasła” R, „{N} zaszyfrowanych pól” (niepuste sekrety w wierszach) `eq`; „Kondycja sejfu” `{h}%` z `h = round((R − słabe − powtórzone)/R·100)` (100 przy R=0), „dobra” ≥80 `up` / „do poprawy” ≥60 `dn` / „słaba” `dn`; „Słabe hasła” (długość < 12 albo brak znaku spoza [A-Za-z0-9] albo brak cyfry) „do zmiany” `dn` / „brak” `up`; „Powtórzone” (wiersze z hasłem występującym > 1 raz) „to samo hasło w kilku miejscach” `dn` / „każde inne” `up`.

- [ ] Testy po jednym na moduł z danymi z makiety (np. books: 6 przeczytanych w roku, cel 12 → „cel roczny 50%”, `lime`; średnia 4,1 / 7 ocen), plus: usunięte pole Status → „0” bez wyjątku; `yearGoal` null → 12; hasła bez `plain` → `[]`.
- [ ] RED → implementacja → GREEN → commit.

### Task 3: pasek kafelków nad tabelą i okienko celu

**Files:**
- Create: `src/components/controls/kpi-strip.tsx` (wspólny wygląd z `habits-kpis.tsx`, tone `lime` = żółty `bg-[#fef9c3] text-[#713f12]` z kropką jak w makiecie), test `kpi-strip.test.tsx`
- Modify: `src/features/habits/habits-kpis.tsx` (używa `KpiStrip`), `src/components/controls/index.ts`, `src/features/pages/table/page-table.tsx` (pasek nad zakładkami widoków, tylko web, dla books/projects/websites; hasła w Task 5), test `page-table.test.tsx`

**Interfaces:**
- Produces: `KpiStrip({ items, onItem? }: { items: ModuleKpi[]; onItem?: Partial<Record<number, () => void>> })` — kafelek z `onItem[i]` jest przyciskiem.

- [ ] Test: Książki pokazują 4 kafelki z „Przeczytane w {rok}”; klik w pierwszy otwiera okno „Cel roczny” z polem „Cel na rok” (liczba), „Zapisz” woła `setYearGoal`; pusty albo 0 → błąd pola „Wpisz liczbę od 1 do 1000.”. Tylko odczyt → kafelek nie jest przyciskiem.
- [ ] Test: Projekty i Strony mają pasek; pusta tabela (bez szablonu) go nie ma; Nawyki dalej przechodzą (`habits-kpis` testy).
- [ ] RED → implementacja → GREEN → commit.

### Task 4: Subskrypcje — widok „Karty” (NWMain)

**Files:**
- Create: `src/features/subscriptions/subscription-tiles.tsx` (+ test), model w `src/features/subscriptions/tiles-model.ts` (+ test)
- Modify: `src/features/subscriptions/subscriptions-view.tsx`, `src/features/pages/table/page-table.tsx` (prop `renderWeb?: (api) => ReactNode` jak `renderPhone`, z `api.setActive(row, on)` i `api.exportCsv()`), `src/features/pages/table/subscription-cards.tsx` (karty zostają tylko dla telefonu i widoku Tabela)

**Zachowanie (skrypt `NWMain`):**
- Nagłówek: „Importuj z CSV” (otwiera istniejący `CsvImportDialog`) i „Dodaj subskrypcję”; opis „Stałe płatności i odnowienia. Odnowienia pokazujemy w kalendarzu dzień wcześniej.”
- Pasek: Segment „Karty / Tabela” (domyślnie Karty, wybór w `localStorage` `rhytm:subs-widok`), „Filtruj” (kategorie z licznikami, „Wyczyść”, „Gotowe”), „Eksportuj CSV”, szukajka „Szukaj subskrypcji”.
- Linia liczb: „Miesięcznie”, „Rocznie”, „Najbliższe odnowienie” (nazwa · jutro/dziś/za N dni), „Aktywne”; po prawej Switch „Odnowienia w kalendarzu” = `show_in_calendar` pola odnowienia.
- Zakładki: Wszystkie / Aktywne / Odnowienia w 7 dni / Wstrzymane z licznikami. „Wszystkie” grupuje: „Odnowienia w 7 dni”, „Aktywne”, „Wstrzymane” (puste grupy znikają).
- Kafelek: inicjały, nazwa, kategoria, status („Odnowienie jutro / dziś / za N dni” `warn`, „Aktywna” `ok`, „Wstrzymana” `idle`), cena „43,00 zł / mies.”, linia „Następne odnowienie dd.mm” (+ „ · ≈ X zł / mies.” przy rocznych) albo „Wstrzymana — nie liczy się do sum”; stopka „Pokazuj w kalendarzu” / „Od dd.mm bez płatności” i przycisk „Wstrzymaj” / „Wznów” (zmienia pole Aktywna, toast z „Cofnij”).
- Pusto po szukaniu: „Brak subskrypcji dla „q”.”
- „Dodaj subskrypcję”: okno z polami Nazwa, Cena (zł), Cykl (Miesięcznie/Rocznie), Następne odnowienie (DatePicker), Kategoria (czipy); błędy „Podaj nazwę subskrypcji.” i „Podaj cenę większą od zera, np. 29,99.”; zapis tworzy wiersz z Aktywna = tak.

- [ ] Testy modelu: grupy i zakładki dla danych z makiety (Netflix jutro, Disney+ wstrzymany), „za 7 dni” wpada do „7 dni”, roczne liczone /12, bez pola Aktywna wszystkie aktywne.
- [ ] Testy komponentu: Wstrzymaj woła `setActive(false)` i pokazuje toast; filtr kategorii i szukajka zawężają; Segment „Tabela” pokazuje `PageTable`; okno dodawania waliduje i zapisuje.
- [ ] RED → implementacja → GREEN → commit (można dwa commity: model+kafelki, potem nagłówek i okno).

### Task 5: Hasła — kafelki kondycji

**Files:**
- Modify: `src/features/passwords/passwords-view.tsx` (albo `page-table.tsx` dla `templateKey === "passwords"`), nazwa przycisku „Dodaj hasło” zgodnie z makietą; test `passwords-view.test.tsx`

- [ ] Odblokowany sejf: odszyfrowanie pola Hasło wszystkich żywych wierszy (`vault.decrypt`) w efekcie zależnym od wierszy i `generation`; wynik tylko w stanie komponentu, czyszczony przy blokadzie. Zablokowany albo w trakcie: bez paska.
- [ ] Test: odblokowany z 2 wierszami o tym samym haśle → „Powtórzone 2”; po `lock` paska nie ma.
- [ ] RED → implementacja → GREEN → commit.

### Task 6: e2e, zrzuty i dokumenty

**Files:** `e2e/pages.spec.ts`, `e2e/sejf.spec.ts`, `e2e/visual.spec.ts`, dziennik, `stan-projektu.md`, `odlozone.md`

- [ ] e2e: Subskrypcje startują w Kartach (zmiana istniejących testów tabeli Subskrypcji: najpierw klik „Tabela”); Książki: kafelek celu → zmiana na 20 → „/ 20”.
- [ ] `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone → commit → przegląd całej gałęzi → PR.
