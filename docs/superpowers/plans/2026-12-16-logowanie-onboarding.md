# Plan: Logowanie i Onboarding

Spec: `specs/2026-12-16-logowanie-onboarding-design.md`. Zadania B i C+D dotykają osobnych plików, A idzie pierwsze, bo C z niego korzysta.

## A. Moduły na koncie
1. Migracja `20261231100000_moduly_konta.sql` i test `supabase/tests/moduly_konta.test.sql`; typy w `src/types/database.ts`.
2. `src/features/modules/model.ts` (lista pięciu modułów, `moduleOfHref`, `withoutModules`) z testem, `actions.ts` (`addModule`, `removeModule`), `load-modules.ts`.
3. `LIMIT_INFO.modules`, `loadUsage`, ekran planu.
4. Pasek: filtr, „+”, „⋯” z usuwaniem; szyna; `ModuleGate` w powłoce.
5. Filtry: szukanie, Ctrl K, Dziś, Kalendarz.

## B. Konto (osobne pliki: `src/app/(auth)`, `src/components/auth`, `src/features/auth`, `src/lib/auth`, `src/lib/supabase`, `supabase/templates`)
1. `week-scene.tsx`: płótno z `_petla` makiety, cel sceny jako dane. `auth-frame.tsx` i `(auth)/layout.tsx`: układ, teksty panelu, kontekst sceny.
2. `lib/auth/login-attempts.ts`: podpisane ciasteczko, test. `signIn` z licznikiem i „nie wylogowuj”.
3. `verifySignupCode` i ekran kodu; szablon maila.
4. Formularze: logowanie, rejestracja, reset, nowe hasło, potwierdzenie, link wygasł, konto do usunięcia.
5. Usunąć `auth-aside`, `auth-shell` i stare testy ekranów; testy zachowania; e2e `auth.spec.ts`.

## C. Onboarding
1. `model.ts`: cele, sporty, podpowiedzi, oś dnia (`near`, `hit`, `parseOwn`), nawyk; testy.
2. Schematy, akcje, `load-draft`, strony `/onboarding/1–3`.
3. Kreator: kroki, przeciąganie, podgląd.
4. e2e `onboarding.spec.ts`, pomocnicy, `visual.spec.ts`.

## D. Dziś
1. `first-steps-model`, `first-steps`, `load-today`, `today-view`, `day-flow`: nowe konto po onboardingu i pytanie o przypomnienia.

## Na koniec
Zrzuty obok makiet 1440 i 1920, `test`, `typecheck`, `lint`, `build`, przegląd gałęzi, dziennik, `stan-projektu.md`, `odlozone.md`, README makiet, PR, CI.
