# Szkielet aplikacji na telefon: plan pakietu 1

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** rhytm otwiera się na iPhonie (Expo Go) i Androidzie (APK), ma pasek z makiety i pięć pustych miejsc, a kod liczący powtarzanie bloków bierze z webu.

**Architecture:** `mobile/` ma własne zależności i plik blokady, jak `desktop/`. Metro czyta wspólne pliki z `../src`, a ich paczki bierze z `mobile/node_modules`. Trasy są cienkie, wygląd leży w `components/` i `theme.ts`.

**Tech Stack:** Expo SDK 58, Expo Router, Reanimated 4, Gesture Handler, jest-expo, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`, część „Pierwszy pakiet”.

Wykonanie: jedna sesja i jeden przegląd całej gałęzi na końcu (zasada z `CLAUDE.md` dla małych pakietów).

## Global Constraints

- Identyfikator na obu systemach: `pl.rhytm.app`, nazwa „Rhytm”, tylko telefon, tylko pionowo, tylko jasny motyw.
- Kod po angielsku, teksty i adresy tras po polsku: `/dzis`, `/kalendarz`, `/nawyki`, `/moduly`, `/asystent`.
- Aliasy: `@/*` → `../src/*` (wspólny kod webu), `~/*` → `mobile/src/*`.
- Wspólny plik nie może ciągnąć `next`, `react`, `react-dom`, `server-only`, `lucide-react` ani `node:`.
- Cele dotyku co najmniej 44 × 44. Ruch znika przy „Ogranicz ruch”.
- Web, jego testy i Vercel bez zmian. Żadnych certyfikatów i sekretów w repo.
- Wartości wyglądu z `MToday` (kanwa z 24.12): tło `#f4f4f3`, tekst `#18181b`, drugi `#5f5f67`, zieleń `#3f7350` i `#2f5239`; karta 24, arkusz 38, pasek 64 wysokości i 24 od dołu.

## Review Focus

1. Duża czcionka systemowa: podpisy paska nie nachodzą na siebie (limit powiększenia w pasku, treść rośnie bez limitu).
2. Telefon z przyciskami na dole i bez wcięcia: pasek i arkusz stoją nad obszarem systemowym.
3. Przycisk wstecz na Androidzie: zamyka arkusz, potem wraca na Dziś, dopiero potem wychodzi.
4. Szybkie przeciągnięcie albo dwa dotknięcia tła: arkusz zamyka się raz i `onClose` woła się raz.
5. Drugi pasek „Cofnij” w ciągu 6 s: liczy czas od nowa i cofa nową zmianę, nie starą.

## Zadania

### Task 1: Projekt i wspólny kod

**Files:** Create `mobile/{package.json,pnpm-workspace.yaml,app.json,eas.json,tsconfig.json,metro.config.js,jest.config.js,eslint.config.js}`, `mobile/src/shared.test.ts`, `mobile/src/utils/sample-week.ts`. Modify `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `src/app/globals.css`, `scripts/english/glossary.json`.

**Produces:** alias `@/` i `~/` działające w Metro, Jest i TypeScript; `sampleWeek(): Occurrence[]`.

- [x] Test `sampleWeek`: blok „weekdays” od 2026-11-16 z wyjątkiem w środę daje w tygodniu 16–22.11 cztery wystąpienia: pon., wt., czw., pt.
- [x] Test granicy: przejście po importach wszystkich plików `@/…` używanych w `mobile/src` nie trafia na zakazaną paczkę. Import samych typów się nie liczy.
- [x] `metro.config.js`: `watchFolders` z `../src`; import paczki z pliku w `../src` rozwiązywany tak, jakby stał w `mobile/`.
- [x] `pnpm test`, `pnpm typecheck` w `mobile/`; w repo `pnpm -s typecheck`, `lint`, `test` jak wcześniej.

### Task 2: Wygląd i części wspólne

**Files:** Create `mobile/src/theme.ts`, `mobile/src/components/{text,button,card,row,glass,sheet,toast}.tsx`, `mobile/src/utils/sheet-physics.ts` i testy `sheet-physics.test.ts`, `sheet.test.tsx`, `toast.test.tsx`.

**Produces:**
- `<Txt variant="title|heading|body|bodyStrong|secondary|caption" color? />`
- `<Button label onPress kind="primary|quiet" disabled? />`, `<Card>`, `<Row title detail? leading? trailing? onPress? />`
- `<Sheet open onClose title>`
- `ToastProvider`, `useToast(): (message: string, undo?: () => void) => void`
- `dragOffset(raw: number, height: number): number`, `shouldDismiss(offset: number, velocity: number, height: number): boolean` (`velocity` w px/s)

- [x] `dragOffset(120, 600) === 120`; w górę opór ze skryptu makiety: `-(u*h*.55)/(h+.55*u)*.25`.
- [x] `shouldDismiss`: zamyka, gdy `offset + velocity/1000*200 > height*0.4`.
- [x] Toast: znika po 6 s; „Cofnij” woła `undo` raz; nowy pasek zaczyna liczyć od nowa.
- [x] Arkusz: X, tło i wstecz wołają `onClose` raz.

### Task 3: Nawigacja

**Files:** Create `mobile/src/app/{_layout,index,asystent,podglad}.tsx`, `mobile/src/app/(tabs)/{_layout,dzis,kalendarz,nawyki,moduly}.tsx`, `mobile/src/components/{tab-bar,assistant-face,place}.tsx`, test `tab-bar.test.tsx`.

- [x] Pasek: cztery miejsca, aktywne ma `aria-selected`, buźka „Zapytaj asystenta” otwiera `/asystent` nad ekranem.
- [x] Zmiana miejsca bez animacji; `backBehavior="firstRoute"`.
- [x] `/podglad` (części wspólne i `sampleWeek`) tylko przy `__DEV__`, wejście przytrzymaniem tytułu „Dziś”.

### Task 4: CI, zrzuty i telefony

**Files:** Create `.github/workflows/mobile.yml`. Modify `docs/setup.md`, dziennik, stan projektu.

- [x] `mobile.yml` przy zmianach w `mobile/**`, `src/**` i samym pliku: instalacja, typy, lint, testy, `expo export` na oba systemy.
- [x] Zrzut 402 × 874 z wersji webowej (tylko do porównań, nie do publikacji) obok planszy `MToday`.
- [ ] Mejson: `eas login`, potem APK i Expo Go.
