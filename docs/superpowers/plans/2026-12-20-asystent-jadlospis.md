# Asystent: jadłospis z zapisem i cel kalorii. Plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** jadłospis jako karta, którą jednym klikiem zapisuje się do Odżywiania, oraz sprawdzenie, czy cel kalorii pasuje do tej osoby.

**Architecture:** szkic trzyma serwer (`agent/menu-draft.ts`), model podaje potrawy i układ narzędziem `plan_meals`, porcje i kartę liczy kod. Karta to zwykły wiersz `assistant_changes` z dodatkowym polem `menu`, a zapis i cofanie idą przez istniejące `runApply` i `runUndo` nową operacją `add_meals`. Cel kalorii liczy `agent/calorie-need.ts`, a zmienia go operacja `set_food_goal` na zwykłej karcie.

**Tech Stack:** Next.js 16, React 19, AI SDK, Supabase, Vitest, Playwright, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-20-asystent-jadlospis-design.md`

## Global Constraints

- Porcje co 0,25, od 0,5 do 2. kcal dnia ±7%, białko najwyżej 10% poniżej celu.
- Pełny dzień: zakończony, co najmniej 3 różne zjedzone posiłki, bez niepotwierdzonych pozycji. Potrzeba 14 z ostatnich 28.
- 7700 kcal/kg, przedział ±250. Karta celu: różnica od 250, krok najwyżej 300, cel dnia nie niższy niż 1500, w dół tylko po potwierdzeniu pełnych wpisów i nigdy przy spadku powyżej 1% wagi na tydzień.
- Nic nie zapisuje się przed kliknięciem. Zjedzone zostaje przy cofaniu.
- Kod, testy i migracja po angielsku, teksty po polsku, tylko laptop, bez osobistych liczb Mejsona.

## Review Focus

- Karta czeka kilka dni: dzień już minął albo posiłek jest zajęty → zapis się nie zaczyna, karta mówi, który dzień odznaczyć.
- Część posiłków zjedzona przed „Cofnij wszystko” → pytanie, potem znika tylko niezjedzone.
- Wykluczenie łamie kolacja z „Zamień” → takiej zamiany nie ma na liście.
- Model kończy z niedopasowanym dniem → dzień naprawia kod albo nie ma karty.
- Plan bez konta w module Odżywianie albo bez zgody na zmiany → jasne zdanie i link do Ustawień.

## Zadania

### 1. Migracja i zgoda
**Files:** `supabase/migrations/20270107100000_assistant_meals.sql`, `supabase/tests/assistant_meals.test.sql`, `src/types/database.ts`, `sources.ts`.
**Produces:** `save_meal_plan(p_recipes jsonb, p_entries jsonb) returns void`, `undo_meal_plan(p_entries uuid[], p_recipes uuid[]) returns void`; `ChangeModule` z `"food"`.
- [ ] pgTAP: uprawnienia, zapis i powtórzony zapis tego samego, cudzy przepis i produkt odrzucone, całość albo nic, cofnięcie zostawia zjedzone, przepis używany gdzie indziej zostaje, ponowny zapis wyjmuje przepis z Kosza, zgoda „food” zapisuje się.
- [ ] Migracja, typy, opis przełącznika. Commit.

### 2. Szkic i porcje
**Files:** `agent/nutrition.ts` (id produktu i przepisu w `Food`), nowe `agent/menu-draft.ts`, `agent/menu-draft.test.ts`, `agent/tools.ts`, `agent/steps.ts`, `instructions.ts`, `model.ts`.
**Produces:** `createMenuDraft(food, previous?)` z `add(input): string` i `finish(): MenuForm | null`; typ `MenuForm` w `changes/menu.ts`.
- [ ] Testy: poprawka jednego dnia nie rusza reszty; dzień poza celem nie wychodzi z `finish()`; naprawa układem z dobrego dnia; zajęte posiłki zostają i liczą się; wykluczenia także w zamianach; nieznany produkt; nazwa zajęta przez inny przepis.
- [ ] Kod, narzędzie `plan_meals` w miejsce `check_meal_plan`. Commit.

### 3. Zapis, zamiana i cofanie
**Files:** `changes/menu.ts`, `changes/operations.ts`, `changes/things.ts`, `changes/prepare.ts`, `changes/execute.ts`, `changes/change-store.ts`, `changes/change-actions.ts`, `history.ts`, `write-answer.ts`, testy.
**Produces:** `applyMenu(id, picks: MenuPicks)`, `MenuPicks = { off: number[]; swaps: Record<number, number> }`, `ChangeView.menu?: { card: MenuCard; picks: MenuPicks | null }`.
- [ ] Testy z Review Focus, commit.

### 4. Karta
**Files:** nowe `menu-card.tsx`, `change-card.tsx`, `use-change.ts`, test zachowania, e2e, `mock-answer.ts`.
- [ ] Odznaczenie zmienia liczbę na przycisku, zamiana zmienia kolację i kcal, zapis wysyła wybór. Zrzut obok makiety. Commit.

### 5. Cel kalorii
**Files:** nowe `agent/calorie-need.ts` z testem, `agent/tools.ts` (`check_calorie_need`), `agent/rows.ts` (skąd jest cel), operacja `set_food_goal`, `instructions.ts`, `write-answer.ts`.
**Produces:** `estimateNeed({ food, weightChangeKg, days, logsEverything })`.
- [ ] Testy wzoru, progów i granic, zapis i cofnięcie celu. Commit.

### 6. Sprawdzenie
- [ ] Testy lokalne, typy, lint; próba 42 poleceń i jadłospisów (do 0,80 $); zrzuty; jeden przegląd całej gałęzi; PR.
