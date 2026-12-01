# Northwind, etap 1 (powłoka i katalog modułów) — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pasek boczny, górny pasek i telefon jak w makietach Northwind; zostają tylko gotowe moduły, a edytor, puste strony i kreator „Nowa strona” znikają z aplikacji i z bazy.

**Architecture:** Moduł to nadal wiersz `pages` z `template_key`; dochodzi `pages.hidden` i `habits.pinned`. Katalog modułów to stała w kodzie nad istniejącymi szablonami (`templates.ts`). Widok `/strony/[id]` rysuje tytuł, opis i tabele; reszta edytora jest usuwana.

**Tech Stack:** Next.js 16 (cacheComponents), React 19, Supabase (SQL + pgTAP), Tailwind 4, Vitest, Playwright. Bez nowych zależności.

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 1). Makiety: `NWSidebar`, `NWSidebarCollapsed`, `NWPageMenu`, `NWBooks` (okruszki), `MNTabBar`, `MNMore`, `MNModules`. Czytaj też skrypt makiety, nie tylko zrzut.

## Global Constraints

- Gałąź `feat/northwind-powloka` od `main`.
- Rodzaje modułów w tym etapie: `books`, `projects`, `websites` (katalog) oraz systemowe `subscriptions` i `passwords`. Filmy, Budżet, Przepisy, Podróże, Kursy nie pojawiają się w katalogu.
- Jeden żywy moduł każdego rodzaju na koncie. Nie ma „Duplikuj” (Mejson, 2026-12-01).
- Przełącznik na telefonie ukrywa moduł bez limitu czasu; „Usuń” w menu wysyła do kosza na 30 dni (Mejson, 2026-12-01).
- Limity planu Free bez zmian (ukryty moduł liczy się jak widoczny).
- Dane usuwa tylko migracja z zadania 1; uruchamia ją Mejson po osobnym potwierdzeniu. Kod nie działa na starej bazie: scalenie dopiero po potwierdzeniu i odczycie listy migracji z produkcji.
- Komentarze i teksty UI po polsku; kod płaski; aliasy SQL z `AS`.
- Ekrany w środku (Dziś, Sport, tabele…) zostają, jak są. To etapy 2–7.

## Review Focus

1. Konto z modułem w koszu dodaje ten sam moduł z katalogu → powstaje nowy; przywrócenie starego z kosza daje czytelny komunikat, nie błąd zapisu. (Zadania 1, 2)
2. Konto Free z kompletem 5 stron dodaje moduł → okno limitu; odkrycie ukrytego modułu limitu nie zużywa. (Zadanie 2)
3. Migracja na bazie z pustymi stronami, blokami tekstowymi i stronami w koszu przechodzi i nie rusza wierszy modułów, Haseł ani Subskrypcji. (Zadanie 1)
4. Stary adres (`/strony`, `/strony/nowa`, ID usuniętej strony, ukryty moduł wpisany ręcznie) nie kończy się błędem. (Zadania 3, 6)
5. Nowe konto bez nawyków, bloków i modułów: pasek bez zer, pustych sekcji i błędów. (Zadanie 4)

---

### Task 1: Migracja i pgTAP

**Files:** Create `supabase/migrations/20261211100000_katalog_modulow.sql`, `supabase/tests/katalog_modulow.test.sql`; Modify istniejące testy w `supabase/tests/` tworzące puste strony lub bloki inne niż `table` (`pages`, `page_rows_guard`, `push_dispatch`, `table_grants`, `account_deletion`, `passwords_module`, `subscriptions` — tylko tam, gdzie tego używają); `src/types/database.ts`.

**Produces:** kolumny `pages.hidden boolean not null default false`, `habits.pinned boolean not null default false`; błąd o nazwie indeksu `pages_one_module_per_kind` przy drugim żywym module rodzaju; `create_page` odrzuca `template_key` spoza `books, projects, websites, subscriptions, passwords` komunikatem zawierającym `modul_spoza_katalogu`; `duplicate_page` nie istnieje; `page_blocks.type` tylko `'table'`.

- [ ] **Step 1: Test pgTAP** `katalog_modulow.test.sql` (wzór układu: `subskrypcje_modul.test.sql`) z asercjami: obie kolumny z domyślnym `false`; `create_page` z `'empty'` i z `null` rzuca; z `'books'` działa; drugi `books` rzuca `23505`; po wysłaniu pierwszego do kosza nowy `books` działa, a przywrócenie starego rzuca `23505`; wstawienie bloku `text` rzuca `23514`; `hasnt_function('public','duplicate_page')`; użytkownik A nie zmieni `hidden`/`pinned` u B.
- [ ] **Step 2: Migracja**, w tej kolejności:
  1. warunek wstępny (jak w `20261125100000_passwords_module.sql`): dwa żywe, niesystemowe moduły tego samego rodzaju → `raise exception` z liczbą;
  2. `delete from public.pages` gdzie `not is_system and (template_key is null or template_key = 'empty')` (także w koszu; kaskada);
  3. `delete from public.page_blocks where type <> 'table'`;
  4. check `page_blocks.type = 'table'`; check `pages.template_key` na 5 rodzajów, `not null`;
  5. kolumny; `create unique index pages_one_module_per_kind on public.pages (user_id, template_key) where deleted_at is null and template_key in ('books','projects','websites')`;
  6. `create or replace` `create_page` (strażnik na początku, reszta ciała z `20261123100000_page_icons_lucide.sql` bez zmian); `drop function public.duplicate_page(uuid)`.
  Przed krokiem 2 sprawdź `grep` w migracjach, czy strażnicy stron nie blokują usunięcia (jeśli tak, `rhytm.system_write`).
- [ ] **Step 3:** Popraw stare testy pgTAP i typy (`hidden`, `pinned`, bez `duplicate_page`). Lokalnie nie ma Dockera: testy zweryfikuje CI.
- [ ] **Step 4:** `pnpm -s typecheck` (błędy po `duplicate_page` znikną w zadaniu 2). Commit `feat(northwind): migracja katalogu modułów`.

### Task 2: Katalog, odczyt i akcje

**Files:** Create `src/features/pages/catalog.ts`; Modify `load-pages.ts`, `actions.ts`, `use-pages-store.ts`, `page-menu.tsx`, `templates.ts`, `messages.ts`; Test obok każdego.

**Produces:**
```ts
// catalog.ts — kolejność i teksty z KATALOG w NWSidebar (web) i MNModules (telefon)
export const CATALOG: { key: "books" | "projects" | "websites"; desc: string; phoneDesc: string }[];
// load-pages.ts
type PageSummary = { …obecne, hidden: boolean };   // loadPages zwraca też ukryte
// actions.ts
addModule(key): Promise<{ ok: true; id: string } | Blad>   // ukryty → odkryj; brak → create_page z szablonu na końcu listy
setModuleHidden(id: string, hidden: boolean): Promise<{ ok: true } | Blad>
```
Nazwa i ikona modułu pochodzą z `TEMPLATES[key]`.

- [ ] **Step 1: Testy** (`actions.test.ts`, `fakeTable`): `addModule` — ukryty tylko `update hidden=false` bez RPC; brak → `create_page` z tym kluczem; `limit_free:pages` → `limit: "pages"`; klucz spoza katalogu → `ok: false`. `restorePage` z błędem `23505` → komunikat `MODUL_JUZ_JEST = "Masz już ten moduł. Usuń obecny, żeby przywrócić ten z kosza."`. `PageMenu` nie ma „Duplikuj”; tekst potwierdzenia bez zmian.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja; usuń `createBlankPage`, `createPageFromTemplate`, `duplicatePage`, `duplicate` ze store'a i menu, akcje bloków (`addBlock`, `updateBlockContent`, `deleteBlock`, `restoreBlock`) po zadaniu 3; szablon `empty` z `templates.ts`. `claim_pending_pages`: nazwy bez szablonu są po prostu pomijane (jak dziś).
- [ ] **Step 4:** testy PASS. Commit `feat(northwind): katalog modułów`.

### Task 3: Widok modułu bez edytora

**Files:** Create `src/features/pages/module-view.tsx` (+ test); Delete `src/features/pages/editor/` (poza `type-change-dialog`, jeśli używa go tabela — przenieś do `table/`), `new-page-view.tsx`, `mobile/m-new-page.tsx`, `blocks.ts`, ich testy, `src/app/(app)/strony/nowa/`; Modify `strony/[id]/page.tsx`, `table/page-table.tsx`, `search/command-menu.tsx`, `search/search-view.tsx`, `today/first-steps.tsx` i `first-steps-model.ts`, `help/` (skrót „/”), `next.config.ts` (przekierowania).

**Consumes:** `PageSummary.hidden`. **Produces:** `ModuleView({ data }: { data: LoadedPage })`.

- [ ] **Step 1: Testy:** widok ma tytuł, opis szablonu, tabelę i przycisk „Nowa książka”; nie ma pola „/”, „Usuń blok”, „Szablony”, „Dodaj stronę”; menu tabeli nie ma „Usuń tabelę”; na telefonie Subskrypcje dalej `MSubs`. Pierwsze kroki: tytuł „Dodaj moduł”, cel `/wiecej/moduly` na telefonie, menu „+” w pasku na webie (`/dzis?moduly=1` nie powstaje: na webie przycisk otwiera `/wiecej/moduly`, który działa na obu szerokościach).
- [ ] **Step 2:** FAIL → **Step 3:** `ModuleView` z części `EditorView` dotyczącej strony z szablonu (tytuł edytowalny, ikona, opis, tabele; telefon: nagłówek ze „Wstecz” do `/wiecej` i menu modułu). Przekierowania stałe: `/strony` i `/strony/nowa` → `/wiecej`. Usunięta strona → `notFound()` jak dziś. Ukryty moduł otwarty po adresie działa normalnie.
- [ ] **Step 4:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` → zielone. Commit `feat(northwind): widok modułu zamiast edytora`.

### Task 4: Pasek boczny

**Files:** Modify `components/shell/app-sidebar.tsx`, `nav-items.ts`, `app-shell.tsx`, `features/plan/load-plan.ts`, menu nawyku (`features/habits/…` — tam gdzie „Edytuj / Archiwizuj”), `habits/actions.ts`, `load-habits.ts`; Create `components/shell/load-sidebar.ts`, `components/shell/add-module-menu.tsx` (+ testy).

**Produces:**
```ts
// load-sidebar.ts — jedno miejsce na liczby paska
loadSidebar(supabase, userId): Promise<{
  counts: { kalendarz?: number; sport?: number; nawyki?: string; subskrypcje?: number; hasla?: number };
  pinned: { id: string; name: string; percent: number }[];   // % dni z harmonogramu w tym miesiącu
}>
setHabitPinned(id: string, pinned: boolean)   // habits/actions.ts
```
Znaczenie liczników (decyzja Claude'a): Kalendarz = bloki dziś; Sport = nieukończone treningi do końca tygodnia; Nawyki = „zrobione/należne” dziś; Subskrypcje = aktywne; Hasła = liczba wpisów. Zero i błąd odczytu = brak licznika.

- [ ] **Step 1: Testy:** `loadSidebar` (strefa profilu, ukryte zera, % bez dzielenia przez zero); pasek: kolejność jak w `NWSidebar` (logo, dzwonek, zwijanie; „Szukaj · Ctrl K”; Dziś…Subskrypcje z licznikami; „Ulubione” tylko gdy niepuste; „Moduły” z „+”, Hasła pierwsze; „Przypięte nawyki” tylko gdy są; karta planu; Pomoc i opinie, Ustawienia, Kosz; konto); ukryte moduły niewidoczne; „+” pokazuje tylko brakujące i ukryte, a bez nich „Masz już wszystkie dostępne moduły.”; brak „Nowa strona” i „Strony”. Karta Free pokazuje limit najbliższy wyczerpania (`loadUsage`), np. „Szablony treningów 3 / 3”.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja. Przeciąganie, F2, ulubione i szyna 56 px zostają; menu modułu: Zmień nazwę, Zmień ikonę, ulubione, Przenieś w górę/dół, Usuń. Aktywna pozycja = biała karta (`.sb-col` z `northwind.css`). „Przypnij / Odepnij” w menu nawyku.
- [ ] **Step 4:** testy PASS. Commit `feat(northwind): pasek boczny i przypięte nawyki`.

### Task 5: Górny pasek

**Files:** Modify `components/shell/module-header.tsx` (+ test) i wywołania z `webParent`.

- [ ] **Step 1: Test:** web zawsze: ikona domu, „rhytm” (link do `/dzis`), opcjonalny `webParent`, tytuł jako `h1` 14 px/500; wysokość 52 px; moduły katalogu i Hasła mają `webParent="Moduły"`; telefon bez zmian.
- [ ] **Step 2–4:** FAIL → implementacja (`.nw-top`, `.nw-crumb` z `northwind-2.css`) → PASS. Commit `feat(northwind): okruszki w górnym pasku`.

### Task 6: Telefon — „Więcej” i moduły

**Files:** Modify `nav-items.ts`, `tab-bar.tsx`; Create `src/app/(app)/wiecej/page.tsx`, `wiecej/moduly/page.tsx`, `features/modules/mobile/m-more.tsx`, `m-modules.tsx` (+ testy); Delete `strony/page.tsx`, `pages/mobile/m-pages.tsx`; Modify linki „Strony” na telefonie.

**Consumes:** `CATALOG`, `addModule`, `setModuleHidden`, `reorderPages`, `loadSidebar`.

- [ ] **Step 1: Testy:** pasek: Dziś, Kalendarz, Sport, Nawyki, Więcej (aktywne też na `/hasla`, `/subskrypcje`, `/strony/*`, `/ustawienia*`; aktywna ikona na limonkowym tle). „Więcej”: karta konta z planem, „Moduły” + „Dodaj”, Hasła i włączone moduły, sekcja aplikacji z linkami jak w `MNMore` (Subskrypcje, Kosz, Ustawienia, Pomoc, Plan). „Moduły”: włączone z przełącznikiem i uchwytem kolejności, wyłączone i brakujące pod „Do dodania”; przełącznik woła `setModuleHidden(id, true)`; „Dodaj” woła `addModule`; strzałki na uchwycie wołają `reorderPages` (alternatywa dla przeciągania, WCAG 2.5.7). Hasła są stałe: bez przełącznika.
- [ ] **Step 2–4:** FAIL → implementacja (przeciąganie na zdarzeniach wskaźnika, bez biblioteki) → PASS. Na szerokości ≥ 800 px obie strony pokazują tę samą treść w wąskiej kolumnie. Commit `feat(northwind): zakładka Więcej i moduły na telefonie`.

### Task 7: e2e, dokumenty, PR

**Files:** `e2e/helpers/{strony,kalendarz}.ts`, `e2e/{pages,shell,settings,today,visual,search,onboarding}.spec.ts` (tam, gdzie dotyczy), dziennik, `stan-projektu.md`.

- [ ] **Step 1:** e2e: usuń scenariusze edytora i kreatora; helpery tworzą moduł przez „+” albo `create_page`; dodaj: dodanie modułu z „+”, ukrycie i przywrócenie na telefonie, `/strony/nowa` → `/wiecej`.
- [ ] **Step 2:** `pnpm -s test`, `typecheck`, `lint` → zielone; obejrzyj lokalnie `/logowanie` (reszta wymaga konta: opisz w PR).
- [ ] **Step 3:** Dziennik, stan, commit, push, `gh pr create` z sekcją „Migracja przed scaleniem” i poleceniem `pnpm exec supabase db push --remote`.
- [ ] **Step 4:** Przed prośbą o migrację policz na produkcji (sam odczyt) strony i bloki, które migracja usunie, i podaj Mejsonowi liczby. Po jego uruchomieniu sprawdź `list_migrations`; dopiero wtedy scalenie po „scal do main”.
