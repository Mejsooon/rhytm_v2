# Odżywianie i zmiany w Sporcie — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Moduł Odżywianie (dziś, plan tygodnia, przepisy i produkty, zakupy, cele makro) w wyglądzie „Rhytm Data Design” oraz wspólne liczenie kcal i strona „Ćwiczenia” w Sporcie.

**Architecture:** Migracja dokłada tabele `food_*`. Biblioteka produktów jest plikiem w kodzie; produkt trafia do tabeli użytkownika przy pierwszym użyciu. Reguły (kcal, cele, dzień, zakupy) to czyste funkcje w `src/features/food/model.ts`; ekrany liczą z nich wszystko, baza trzyma pozycje i migawki. Każda zmiana talerza przechodzi przez jedną funkcję SQL `food_apply_entries`, więc „Cofnij” to ta sama funkcja z odwrotnymi danymi.

**Tech Stack:** Next.js 16, React 19, Supabase (Postgres 17), Tailwind 4, shadcn (`src/components/ui`), sonner, Vitest, Playwright, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-14-odzywianie-design.md` („r. N” = reguła N). Wygrywa z makietą i z tym planem. Makiety w `docs/design/mockups`. Notatki przy planszach: `.superpowers/canvas.json`, pole `notes`, klucze `nt-cmn-*`, `sp-cmn-*`, `us-cmn-CMSettings`, `cmn-CMDaySummary`. Zrzuty: `.superpowers/makiety/*.png`.

## Global Constraints

- Praca tylko w kopii `.claude/worktrees/odzywianie`, gałąź `feat/odzywianie-data-design`. Głównego folderu i innych kopii nie ruszać, bez `git stash`.
- Tylko laptop (≥ 800 px), **na całą szerokość okna** mimo `max-width` w makiecie. Teksty i komentarze po polsku, teksty z makiet kopiowane dokładnie, z wyjątkami ze specu. Kod płaski. W SQL aliasy z `AS`.
- Wykonawca czyta markup, style i skrypt makiety (klasa `Component` na końcu pliku), nie tylko zrzut. Dane i „dziś” w makiecie są przykładowe.
- Styl jak `src/features/projects/*` i `src/features/learn/*`: klasa `kk`, `LearnReadouts`, `NumberTicker`, `SportDialog`, `useUndoToast` z `sport-dialog.tsx`, `SEG`/`SEG_ITEM`, kontrolki z `src/components/ui`. Animacje z `globals.css` (`rh-*`), wyłączone przy `prefers-reduced-motion`. Bez nowych bibliotek; przeciąganie natywnym drag and drop.
- Data to `IsoDate`, godzina to minuty od północy, „dziś” i „teraz” ze strefy profilu.
- Szybkie podwójne kliknięcie nie może zapisać dwa razy. Opuszczony ekran jest trzymany w `<Activity>`: okna i menu zamykać w sprzątaniu `useLayoutEffect`.
- Stare testy ekranu, które sprawdzają wygląd zmienianych ekranów, usuwać. Nowe testy ekranów tylko na zachowanie.
- Nie czytać `.env*`. Nie uruchamiać aplikacji na produkcyjnej bazie. Migrację puszcza tylko Mejson.
- Przed commitem zielone testy zmienianych plików, `pnpm -s typecheck` i `pnpm -s lint`. Commit tylko własnych plików (`git commit -- <pliki>`), bo w tej samej kopii pracuje kilku wykonawców. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` i `Claude-Session: claude://claude.ai/epitaxy/local_09478a61-dd1f-47a1-9ac4-7c7f94150efb`.

## Review Focus

1. Karta otwarta wczoraj i kliknięta po północy: posiłek trafia na dzień widoczny na ekranie albo akcja odmawia, nigdy na inny dzień (Task 4).
2. Konto bez wagi, bez przepisów i bez pozycji: trzy ekrany bez `NaN`, `Infinity` i pustych wykresów (Task 3, 5–7).
3. Produkt z miarą zmienioną po zaplanowaniu: plan i zakupy się przeliczają, zjedzone zostają (Task 3).
4. Dwa szybkie kliknięcia „zjedz” i „Cofnij” w trakcie zapisu: stan końcowy jak ostatnia akcja (Task 6).
5. Ponad 1000 pozycji w zakresie: żadna liczba nie jest ucięta (Task 4).

## Pliki

| Plik (`src/features/food/`, jeśli nie podano inaczej) | Rola |
|---|---|
| `library.ts`, `library-data.ts` | biblioteka ok. 800 produktów, szukanie, dział po nazwie |
| `measures.ts` | miary i ich odmiana |
| `model.ts` | typy, makro, cele, dzień, tydzień, podpowiedzi |
| `shopping.ts` | lista zakupów i jej okresy |
| `src/features/sport/kcal.ts` | kcal treningu, wspólne |
| `schemas.ts`, `load-food.ts`, `entry-actions.ts`, `recipe-actions.ts`, `product-actions.ts`, `goal-actions.ts` | dane i zapis |
| `food-ui.tsx`, `use-food-save.ts` | kafel posiłku, pole ilości, nagłówek modułu, zapis z „Cofnij” |
| `today-view.tsx`, `plate.tsx`, `today-side.tsx`, `day-charts.tsx`, `pending-bar.tsx`, `add-meal-dialog.tsx` | Dziś |
| `plan-view.tsx`, `plan-grid.tsx`, `plan-card-menu.tsx`, `shopping-list.tsx`, `week-macro.tsx` | Plan |
| `recipes-view.tsx`, `recipes-table.tsx`, `products-table.tsx`, `recipes-side.tsx`, `recipe-sheet.tsx`, `recipe-dialog.tsx`, `product-dialog.tsx`, `to-today-dialog.tsx` | Przepisy |
| `test-data.ts` | dane z makiet |
| `src/app/(app)/odzywianie/{page,plan/page,przepisy/page}.tsx` | adresy |
| `src/features/sport/exercises-view.tsx`, `exercise-dialog.tsx`, `exercise-actions.ts`, `src/app/(app)/sport/cwiczenia/page.tsx` | Ćwiczenia |

---

### Task 1: Migracja

**Files:** Create `supabase/migrations/20261225100000_odzywianie.sql`, `supabase/tests/odzywianie.test.sql`; Modify `supabase/tests/account_deletion.test.sql`, `src/types/database.ts`, `src/app/api/eksport/route.ts` i jego test.

**Produces:**

```sql
food_goals        (user_id, valid_from date, base_kcal int 1200–5000, goal 'cut'|'keep'|'bulk', own bool, protein_g int 0–400 null, fat_g int 0–250 null, pk (user_id, valid_from))
food_products     (id, user_id, library_key text null, name, unit 'g'|'ml', kcal 0–900, protein, fat, carbs 0–100, measure text null, measure_weight 0–2000 null, aisle, created_at, updated_at, deleted_at)
food_recipes      (id, user_id, name, meal 'br'|'lu'|'sn'|'di', time_min, servings, steps text[], favorite, created_at, updated_at, deleted_at)
food_recipe_items (id, user_id, recipe_id, product_id, qty numeric, in_measure bool, position)
food_entries      (id, user_id, date, meal, position, recipe_id null, product_id null, qty numeric, measure_qty numeric null, status 'plan'|'eaten'|'skipped', eaten_at null, snap_name, snap_kcal, snap_protein, snap_fat, snap_carbs, created_at)
food_shopping     (user_id, product_id, at_home bool, bought_qty numeric, bought_at null, pk (user_id, product_id))

food_apply_entries(p_upsert jsonb, p_delete uuid[]) returns jsonb  -- {"before": [pełne wiersze sprzed zmiany], "added": [id]}
save_food_recipe(p_id uuid, p_recipe jsonb, p_items jsonb) returns uuid
delete_food_recipe(p_id uuid, p_from date) returns jsonb           -- usunięte pozycje
undo_delete_food_recipe(p_id uuid, p_entries jsonb) returns void
delete_food_product(p_id uuid) returns void                        -- błąd 'food_product_used', gdy jest w przepisie albo niezjedzonej pozycji
```

- [ ] Klucze wewnątrz `food_*` złożone z `user_id`, RLS i granty jak w `20261222100000_nauka.sql`. `eaten` wymaga migawki i `eaten_at`.
- [ ] `exercises.hidden`, `sport_sessions.kcal`; przeliczenie `runs.kcal`, `activities.kcal`, `sport_sessions.kcal` według specu; `purge_trash` z przepisami i produktami bez użycia.
- [ ] pgTAP: przypadki ze specu. Typy ręcznie w `database.ts`. Eksport: sześć tabel.

### Task 2: Biblioteka produktów

**Files:** Create `library.ts`, `library-data.ts`, `library.test.ts`, `measures.ts`, `measures.test.ts`, `scripts/food-library.mjs`.

**Produces:**

```ts
export type Aisle = "nabial" | "mieso" | "warzywa" | "zboza" | "inne";
export type Measure = "szt." | "puszka" | "kromka" | "ząbek" | "łyżka" | "łyżeczka" | "szczypta" | "szklanka" | "opakowanie" | "plaster";
export type LibraryProduct = { key: string; fdc: number; name: string; unit: "g" | "ml"; kcal: number; p: number; f: number; c: number; measure: Measure | null; weight: number | null; aisle: Aisle };
export const FOOD_LIBRARY: LibraryProduct[];
export function plain(s: string): string;                 // małe litery bez polskich znaków
export function guessAisle(name: string): Aisle;          // r. 19
export const MEASURES: Measure[];
export function measureText(n: number, m: Measure): string; // „2 kromki”, „0,5 szt.”
```

- [ ] Źródło: FoodData Central SR Legacy i Foundation Foods (CSV, domena publiczna), pobrane poza repo. Skrypt bierze listę `fdc → polska nazwa, miara, dział` i zapisuje wartości z tabel; żadna liczba nie jest wpisana z pamięci.
- [ ] Ok. 800 pozycji, jakie kupuje się w Polsce. Każda nazwa odpowiada temu, co opisuje rekord USDA (surowe/gotowane, chude/tłuste w nazwie, gdy ma znaczenie). 33 produkty z makiety muszą mieć odpowiedniki o tych samych nazwach; gdy w USDA nie ma rekordu, wartość z makiety i `fdc: 0`.
- [ ] Testy ze specu oraz `measureText(5, "kromka") === "5 kromek"`, `measureText(0.5, "ząbek") === "0,5 ząbka"`, `plain("Żółty ser") === "zolty ser"`.

### Task 3: Reguły

**Files:** Create `src/features/sport/kcal.ts`, `model.ts`, `shopping.ts`, `test-data.ts` i testy.

**Produces:**

```ts
// sport/kcal.ts — zawsze do 10, ponad spoczynek
export function runKcal(km: number | null, kg: number | null): number | null;
export function metKcal(met: number, durationS: number | null, kg: number | null): number | null;
export function gymMet(difficulty: number | null): number;             // 1–4 → 3,5; 5–7 i null → 5; 8–10 → 6
export type Burn = { kcal: number; missing: "time" | "weight" | null };
export function sessionBurn(i: SportItem, c: SportClock, kg: number | null, kinds: ActivityKind[]): Burn; // r. 1–3

// food/model.ts
export type Meal = "br" | "lu" | "sn" | "di";
export type Macro = { kcal: number; p: number; f: number; c: number };
export type Product = { id: string; libraryKey: string | null; name: string; unit: "g" | "ml"; per100: Macro; measure: Measure | null; weight: number | null; aisle: Aisle; createdAt: string | null }; // id z bazy albo "lib:<key>"
export type RecipeItem = { productId: string; qty: number; inMeasure: boolean };
export type Recipe = { id: string; name: string; meal: Meal; timeMin: number; servings: number; steps: string[]; favorite: boolean; items: RecipeItem[]; createdAt: string; cooked: number };
export type Entry = { id: string; date: IsoDate; meal: Meal; position: number; recipeId: string | null; productId: string | null; qty: number; measureQty: number | null; status: "plan" | "eaten" | "skipped"; eatenAt: string | null; snap: ({ name: string } & Macro) | null };
export type Goal = { validFrom: IsoDate; baseKcal: number; goal: "cut" | "keep" | "bulk"; own: boolean; proteinG: number | null; fatG: number | null };
export type Training = { title: string; short: string; kind: SportItem["kind"]; kcal: number; missing: Burn["missing"]; status: SportStatus; startMin: number; durationMin: number; href: string };
export type FoodData = { today: IsoDate; nowMin: number; weekStart: "mon" | "sun"; clock: "12" | "24"; weightKg: number | null; goals: Goal[]; products: Product[]; recipes: Recipe[]; entries: Entry[]; trainings: Record<IsoDate, Training[]>; shopping: ShoppingState[] };
export const MEALS: { key: Meal; label: string; acc: string; gen: string; startMin: number; color: string }[];
export function recipeMacro(r: Pick<Recipe, "items" | "servings">, products: Map<string, Product>): Macro & { grams: number }; // na porcję
export function entryValue(e: Entry, d: FoodIndex): { name: string } & Macro;                       // r. 7
export function autoMacro(goal: Goal["goal"], kg: number | null): { proteinG: number; fatG: number } | null;
export function dayTarget(goals: Goal[], date: IsoDate, trainings: Training[]): Macro & { base: number; training: number }; // r. 2, 5, 6
export function dayTotals(entries: Entry[], date: IsoDate, d: FoodIndex): DayTotals;                // zjedzone, plan, czekające, pełny
export function suggestions(d: FoodData, date: IsoDate, meal: Meal, left: number): Recipe[];        // r. 12
export function copyGaps(entries: Entry[], target: IsoDate[], today: IsoDate): NewEntry[];           // „Uzupełnij z poprzedniego”
export function canEdit(date: IsoDate, today: IsoDate, weekStart: "mon" | "sun"): boolean;           // r. 9

// food/shopping.ts
export type ShoppingState = { productId: string; atHome: boolean; boughtQty: number; boughtAt: string | null };
export type ShoppingRow = { product: Product; need: number; have: number; done: boolean; atHome: boolean; sources: string[] };
export function shoppingRows(d: FoodData, days: IsoDate[]): ShoppingRow[];                           // r. 15–18
```

- [ ] Testy z liczbami z makiety: 72 kg, utrzymanie 2400 → 130 / 70 / 310 g; bieg 10 km → 720; siłownia 60 min bez oceny → 290, trudność 8 → 360; tenis 75 min → 570; redukcja → 2040 kcal; wtorek z makiety: zjedzone 631, z planem 1571, zostało 1549.
- [ ] Testy Review Focus 2 i 3 oraz każdej reguły 1–7, 9, 12, 15–18.

### Task 4: Dane i zapis

**Files:** Create pliki danych, `food-ui.tsx`, `use-food-save.ts` i testy.

**Produces:**

```ts
export function loadFood(supabase, userId: string, opts?: { week?: number }): Promise<FoodData>;
export function loadRecipeCount(supabase, userId: string): Promise<number>;
type Saved<U> = { ok: true; undo: U } | { ok: false; message: string };
// entry-actions.ts
export type EntryOp =
  | { op: "add"; date: IsoDate; meal: Meal; recipeId?: string; productId?: string; qty: number; measureQty?: number | null }  // miniony dzień → od razu zjedzone
  | { op: "status"; id: string; status: Entry["status"] } | { op: "qty"; id: string; qty: number; measureQty?: number | null }
  | { op: "move"; id: string; date: IsoDate; meal: Meal } | { op: "duplicate"; id: string; date: IsoDate; meal: Meal } | { op: "remove"; id: string };
export function changeEntries(ops: EntryOp[]): Promise<Saved<EntriesUndo>>;
export function undoEntries(undo: EntriesUndo): Promise<ActionResult>;
export function setShopping(productId: string, change: { atHome?: boolean; boughtQty?: number }): Promise<Saved<ShoppingState>>;
// recipe-actions.ts
export function saveRecipe(id: string | null, input: RecipeInput): Promise<(Saved<null> & { id?: string })>;
export function toggleFavorite(id: string, on: boolean): Promise<ActionResult>;
export function deleteRecipe(id: string): Promise<Saved<RecipeUndo> & { removed?: number }>;
export function undoDeleteRecipe(u: RecipeUndo): Promise<ActionResult>;
export function restoreRecipe(id: string), deleteRecipeForever(id: string)
// product-actions.ts
export function saveProduct(id: string | null, input: ProductInput): Promise<{ ok: true; id: string } | { ok: false; message: string }>; // id może być "lib:<key>"
export function deleteProduct(id: string), undoDeleteProduct(id: string), restoreProduct(id: string), deleteProductForever(id: string)
// goal-actions.ts
export function saveFoodGoal(input: { baseKcal: number; goal: Goal["goal"]; own: boolean; proteinG: number; fatG: number }): Promise<ActionResult>;
export function refreshGoalAfterWeight(supabase, userId: string, kg: number | null): Promise<void>; // woła saveProfile
```

- [ ] `lib:` zamienia się na wiersz `food_products` przed zapisem; powtórzenie nie dubluje produktu.
- [ ] Migawkę liczy serwer z bazy. Granice dat r. 9 na serwerze (Review Focus 1). Odczyt stronami (Review Focus 5).
- [ ] `useFoodSave(data)`: `{ data, save(ops, tekst) }` — pozycje zmieniają się od razu, zapisy idą po kolei, toast z „Cofnij”.
- [ ] `food-ui.tsx`: `FoodHeader({ view, kicker, lead, action })`, `MealTile({ meal, size, tone })`, `AmountField({ product, value, inMeasure, onChange })`, `MacroDots`.

### Task 5: Przepisy i produkty

**Files:** pliki „Przepisy” z tabeli, `przepisy/page.tsx`, `recipes-view.test.tsx`. Makiety `CMNutritionRecipes` (`open`: `sheet`, `add`, `product`).

- [ ] Cały ekran według makiety i reguł 13, 14, 20–24; decyzje 1–3, 10. `?przepis=<id>` otwiera panel.
- [ ] Testy: walidacja przepisu i produktu; nowy produkt z okna przepisu wraca do składników; miary używanej w przepisie nie da się usunąć; ostrzeżenie ±15%; „Cofnij” po usunięciu przepisu; „ryz” znajduje „Ryż”.

### Task 6: Dziś w Odżywianiu

**Files:** pliki „Dziś” z tabeli, `odzywianie/page.tsx`, `today-view.test.tsx`. Makiety `CMNutrition` (`open`: `add`; `pending`; `training`).

- [ ] Cały ekran według makiety i reguł 3, 4, 11–13, 16, 17. `?dodaj=1` otwiera okno.
- [ ] Testy: zjedz i „Cofnij”; podwójne kliknięcie (Review Focus 4); pasek „Wczoraj”; brak wagi; konto bez przepisów; przekroczenie zapotrzebowania w oknie.

### Task 7: Plan

**Files:** pliki „Plan” z tabeli, `plan/page.tsx`, `plan-view.test.tsx`. Makiety `CMNutritionPlan` (`week`: `next`, `copied`).

- [ ] Cały ekran według makiety i reguł 8–10, 15–19. Tydzień w adresie `?tydzien=<n>`.
- [ ] Testy: kopiowanie wypełnia tylko puste; przeniesienie na następny tydzień; miniony dzień: zjedzone, pominięte, ilość; dzień sprzed 8 dni zamknięty; okres zakupów; „jeszcze …”; kopiowanie listy do schowka.

### Task 8: Wpięcie w aplikację

**Files:** Modify `nav-items.ts`, `load-sidebar.ts`, `app-sidebar.tsx`, `search/*`, `settings/trash-list.tsx`, `ustawienia/kosz/page.tsx`, `settings/goals-card.tsx`, `settings/actions.ts`, `settings/profile-card.tsx`, `ustawienia/[zakladka]/page.tsx`, `today/day-summary-dialog.tsx`, `today/load-today.ts`, `today/today-view.tsx` i testy.

- [ ] Pasek, Ctrl K, Kosz, cele w Ustawieniach, posiłki w „Podsumuj dzień”: decyzje 5, 7–9 i r. 5, 11. Belka wieczorna liczy też posiłki. Zapis i „Cofnij” podsumowania obejmują posiłki.

### Task 9: Kcal w Sporcie

**Files:** Modify `sport/actions.ts`, `activity-actions.ts`, `gym-actions.ts`, `session-actions.ts`, `model.ts`, `activities.ts`, okna biegu, aktywności, wyniku, podsumowania siłowni, dymek, tabela, historia, `today-stats.ts` i testy.

- [ ] Jeden wzór z `sport/kcal.ts`; stare `runKcal` i `activityKcal` znikają. Siłownia zapisuje `sport_sessions.kcal` przy zapisie i zmianie czasu albo trudności. Teksty z makiet („ponad spoczynek, waga 72 kg”, „plan ≈ 720”, „uzupełnij czas”).

### Task 10: Ćwiczenia i edycja treningu

**Files:** pliki „Ćwiczenia” z tabeli; Modify `gym-log.tsx`, `gym-dialogs.tsx`, `gym-exercise-card.tsx`, `template-editor.tsx`, `templates-list.tsx`, `exercise-detail.tsx`, `plan-dialog.tsx`, `sport-view.tsx`, `library.ts`, `schemas.ts` i testy.

- [ ] Wszystkie zmiany z 13.12 w makietach Sportu (porównanie: `git diff origin/main -- docs/design/mockups/CMGymLog.dc.html` i pozostałych), r. 25–27.
- [ ] Testy: walidacja okna, zablokowany sposób mierzenia po zapisanych seriach, ukrycie i przywrócenie, usunięcie tylko nieużytego własnego, „Utwórz szablon” wraca do planu z tym samym dniem i godzinami, edycja biegu i innego sportu z planu.

### Task 11: e2e, zrzuty i przegląd

**Files:** Create `e2e/food.spec.ts`, `e2e/exercises.spec.ts`; Modify `e2e/visual.spec.ts`, `docs/superpowers/*`.

- [ ] e2e ze specu. Zrzuty 1440 i 1920 px obok makiet. Przegląd całej gałęzi. Pełne testy, typy, lint, `next build`. Dziennik, „Do decyzji”, stan projektu, PR.
