# Web bez wersji telefonu

Data: 2026-12-10. Gałąź: `feat/bez-telefonu` od `main` (`cbf25a0`).

## Cel

Decyzja Mejsona (10.12): odpuszczamy telefon do czasu, aż wersja na laptopa będzie dopracowana (kolejność: redesign webu A–Z → Electron → dopiero potem telefon, osobnym projektem). Usuwamy z kodu wszystko, co istnieje tylko dla ekranów poniżej 800 px, żeby kolejne redesigny robiły każdy ekran raz.

## Decyzje Mejsona (10.12)

- Kod telefonu (`src/features/*/mobile/`, pasek zakładek, arkusze, telefoniczne gałęzie okien) i jego testy usuwamy. Zostaje w historii gita.
- Makiety telefonu usuwamy z repo (`docs/design/mockups`: `MN*`, `M*`, stare `CM*` z serii 24.11 — 163 pliki; `CMTabBar` zostaje, bo wczytują go obecne makiety webu). Strona „Mobile Design” na kanwie zostaje.
- Przebieg `mobile` w e2e usunięty.

## Decyzje Claude (z kosztem pomyłki)

1. **Poniżej 800 px** aplikacja pokazuje układ webowy (przewijany w poziomie), bez osobnych widoków. `html` dostaje `min-width: 800px`. Koszt: ktoś na telefonie zobaczy ściśnięty web — akceptowalne, aplikacja mobilna przyjdzie osobno.
2. **Klasy responsywne:** `min-[800px]:X` → `X`, `max-[799px]:X` usunięte (skrypt, wzór `scripts/coss-kolory.mjs`). Media query patrzy na szerokość okna, nie `min-width` dokumentu, więc bez tego wąskie okno dostałoby mieszankę dwóch układów. Koszt: brak.
3. **Trasy tylko telefonu** przekierowują na odpowiednik webowy zamiast 404: `/wiecej` i `/wiecej/moduly` → `/dzis` (katalog modułów jest w pasku bocznym), `/szukaj` → `/dzis` (⌘K), `/powiadomienia` → `/dzis` (dzwonek w pasku), `/ustawienia` → `/ustawienia/ogolne`, `/ustawienia/pomoc` → zakładka pomocy webu (sprawdzić jej adres). Koszt: brak.
4. **`matchMedia` i propsy `tel`/`phone`:** zostaje tylko gałąź webowa.
5. **Wspólna logika w katalogach `mobile/`** (np. coś, co importuje `today/model.ts`) przenoszona do pliku obok, nie usuwana. Koszt: brak.
6. **Powiadomienia push** (web push) zostają — działają też na laptopie.

## Zasady

- Zachowanie webu (≥ 800 px) bez zmian; testy webu przechodzą bez zmian asercji poza tymi, które sprawdzały ukrywanie telefonu.
- Testy telefonu (`*mobile*.test.tsx`, testy w `mobile/`, bloki e2e z `project.name !== "mobile"` / `=== "mobile"`, zrzuty telefonu w `e2e/visual.spec.ts`) usuwane razem z kodem.
- Kod płaski; nic nowego poza skryptem klas i przekierowaniami.

## Poza zakresem

Redesign ekranów, Electron, telefon. Gałąź `feat/sport-shadcn` (Sport część A) dociągnie `main` po scaleniu tego pakietu; jej gałęzie telefonu znikną przy rozwiązywaniu konfliktów.
