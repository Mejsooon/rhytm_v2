# Plan: przenoszenie wierszy i zaznaczanie w Stronach

Spec: `specs/2026-12-18-strony-przenoszenie-design.md`.

**PR 1, `feat/pages-move-rows`**
1. Makiety z 18.12 i `CMModules`.
2. Migracja `20270102100000_move_page_rows.sql`, test `move_page_rows.test.sql`, poprawka `strony.test.sql`, typy.
3. `row-move.ts` z testami: `planMove`, `dropTarget`, `keyTarget`, komunikat.
4. Akcja `movePageRows`, `store.moveRows` z „Cofnij”, testy.
5. `use-drag.ts`: przewijanie w pionie. Uchwyt, linia, cień i klawiatura w tabeli; menu podwiersza.
6. `use-marquee.ts` i zaznaczanie wierszy; testy zachowania.
7. e2e: przeniesienie i „Cofnij” po przeładowaniu, prostokąt.
8. Porównanie ze zrzutami 1440 i 1920 px, przegląd gałęzi, PR.

**PR 2, `feat/pages-select-blocks`** (od gałęzi PR 1)
1. Zaznaczenie bloków w `doc-editor.tsx` ze wspólnym `use-marquee.ts`.
2. Polecenia na wielu blokach w `commands.ts` z testami; menu dla kilku bloków.
3. Przenoszenie uchwytem.
4. e2e: usunięcie kilku bloków z bazą i „Cofnij”.
5. Zrzuty, przegląd, PR.
