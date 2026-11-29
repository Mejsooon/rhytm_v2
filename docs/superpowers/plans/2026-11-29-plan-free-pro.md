# Plan Free/Pro — plan wdrożenia

> Wykonanie: w tej sesji (`superpowers:executing-plans`), jeden przegląd gałęzi na końcu (CLAUDE.md, małe pakiety).

**Goal:** plany Free i Pro z limitami pilnowanymi w bazie, ekran planu, okno limitu, karta w pasku bocznym.
**Architecture:** `profiles.plan` + wyzwalacze rzucające `limit_free:<rodzaj>`; akcje serwerowe zamieniają to na
`{ ok: false, message, limit }`; klient pokazuje jedno wspólne okno przez zdarzenie okna przeglądarki.
**Spec:** `docs/superpowers/specs/2026-11-29-plan-free-pro-design.md`

## Global Constraints
- Limity Free: strony 5 (bez systemowej i kosza), nawyki 10 (bez zarchiwizowanych), szablony treningów 3.
- Teksty UI po polsku, wygląd według makiet `S2SettingsPlan(Pro)`, `S2LimitDialog`, `S2Sidebar`, `CMSettingsPlan(Pro)`, `CMLimitSheet`.
- „Cena wkrótce”, „Płatności będą dostępne wkrótce.”, brakujące funkcje z „wkrótce”.
- Spec mówi o „duplikacie” szablonu treningu — takiej akcji w aplikacji nie ma, więc nie ma czego blokować.

## Review Focus
- Usunięcie zarchiwizowanego nawyku przy 10 aktywnych (kaskada kasuje wersję `paused`) musi przejść.
- Konto ponad limitem: edycja i zmiana harmonogramu aktywnego nawyku, zmiana nazwy strony i szablonu działają.
- „Cofnij” archiwizacji / usunięcia strony po zapełnieniu miejsca pokazuje okno limitu, nie cichy błąd.
- Strona Hasła zakłada się przy pełnych 5 stronach.
- Użytkownik nie nada sobie Pro przez API.

## Zadanie 1: migracja i pgTAP
**Files:** `supabase/migrations/20261209100000_plan_free_pro.sql`, `supabase/tests/plan_free_pro.test.sql`,
`src/types/database.ts` (`profiles.plan: string`).
**Produces:** `profiles.plan` (`'free'|'pro'`); błąd `P0001` z `message` `limit_free:pages|habits|templates`.
- [ ] Migracja: kolumna z `default 'pro'`, potem `set default 'free'`; strażnik kolumny `plan` (anon/authenticated);
  `check_plan_limit(uuid, text)` z `pg_advisory_xact_lock`; wyzwalacze: `pages` (insert, update `deleted_at`),
  `habits` (insert), `habit_schedules` (insert/update/delete — tylko przejście nieaktywny → aktywny; brak wiersza
  nawyku = kaskada, przepuść), `workout_templates` (insert).
- [ ] pgTAP: domyślnie `free`; zmiana planu odrzucona (42501); 6. strona, przywrócenie z kosza ponad limit,
  11. nawyk, przywrócenie z archiwum (upsert i delete wersji), 4. szablon → `limit_free:*`; strona systemowa przy
  5 stronach, usunięcie zarchiwizowanego przy 10, edycja ponad limitem, `pro` bez limitów → przechodzą.
- [ ] Commit. (pgTAP działa tylko w CI.)

## Zadanie 2: błąd limitu i okno
**Files:** `src/features/plan/limits.ts` + `limits.test.ts`, `src/features/plan/limit-dialog.tsx` + test,
`src/lib/action-result.ts`, `src/components/shell/app-shell.tsx`; akcje `pages/actions.ts`
(`createBlankPage`, `createPageFromTemplate`, `duplicatePage`, `restorePage`), `habits/actions.ts`
(`createHabit`, `updateHabit`, `setHabitArchived`), `sport/actions.ts` (`saveTemplate`, `saveSessionAsTemplate`).
**Produces:**
- `type LimitKind = "pages" | "habits" | "templates"`; `LIMITS = { pages: 5, habits: 10, templates: 3 }`
- `limitResult(error): { ok: false; message: string; limit: LimitKind } | null`
- `showLimit(wynik: { ok: boolean; limit?: LimitKind }): boolean` — wysyła zdarzenie `rhytm:limit`
- `<LimitDialog />` w powłoce.
- [ ] Test: `limitResult({message:"limit_free:habits"})` → `limit:"habits"`, `message:"Masz już 10 z 10 nawyków"`;
  inny błąd → `null`; okno po zdarzeniu pokazuje tytuł, tabelę, „Nie teraz”, „Przejdź na Pro” → `/ustawienia/plan`.
- [ ] Miejsca wywołań dodają `showLimit`: habit-dialog, m-habit-sheet, habits-archive, habit-detail, m-habit-detail,
  habits-view (cofnij), quick-add-dialog, m-quick-add, new-page-view, page-menu, delete-page-dialog, trash-list,
  template-editor, gym-log, gym-summary.
- [ ] `pnpm -s test typecheck lint`, commit.

## Zadanie 3: ekran planu, pasek boczny, telefon
**Files:** `src/features/plan/plan-view.tsx` + test, `settings-tabs.tsx` (slug `plan`, grupa „Konto”),
`ustawienia/[zakladka]/page.tsx`, `app-shell.tsx`, `app-sidebar.tsx`, `m-settings-index.tsx`.
**Produces:** `PlanView({ plan, usage: Record<LimitKind, number> })`; `AppSidebar` prop `plan?: "free" | "pro"`.
- [ ] Test: Free pokazuje „3 / 5”, „Cena wkrótce”, po kliknięciu „Płatności będą dostępne wkrótce.”;
  Pro pokazuje „rhytm Pro” i „bez limitu”, bez przycisku zakupu.
- [ ] Pasek: „Plan Free · x / 5 stron” + „Przejdź na Pro” / „rhytm Pro aktywny”; brak kolumny → nic.
- [ ] Plakietka planu przy zakładce w nawigacji ustawień i w indeksie telefonu.
- [ ] Testy, commit.

## Zadanie 4: e2e, przegląd, PR
**Files:** `e2e/helpers/konto.ts` (konta testowe dostają `plan: 'pro'`), `e2e/settings.spec.ts` (test limitu).
- [ ] e2e: konto `free` z 5 stronami → „Nowa strona” pokazuje okno limitu → „Przejdź na Pro” otwiera `/ustawienia/plan`.
- [ ] Przegląd gałęzi, `stan-projektu.md`, dziennik, push, PR, zielone CI.
- [ ] Mejson: `pnpm exec supabase db push --remote`; po potwierdzeniu `git merge --no-ff` do `main`.
