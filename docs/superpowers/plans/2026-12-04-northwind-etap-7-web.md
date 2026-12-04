# Northwind, etap 7 „Konto i reszta” (web) — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ekrany konta, onboarding, Ustawienia, plan, centrum powiadomień, pomoc, ⌘K, 404/500 i pasek offline na webie (≥ 800 px) wyglądają i działają jak makiety `NW*`; dochodzą cztery nowe rodzaje powiadomień (migracja).

**Architecture:** zmiany w istniejących komponentach (`AuthShell`, kreator onboardingu, karty Ustawień, `PlanView`, `CommandMenu`, `not-found`, `ServerError`, `AppShell`) klasami Tailwind web (`min-[800px]:`, bloki `max-[799px]:hidden`). Nowe pliki tylko tam, gdzie nie ma gdzie dołożyć: panel podglądu ekranów konta (`auth-aside.tsx`), krok „Kalendarz” onboardingu, karta wyszukiwania 404, pasek offline. Nowe powiadomienia: migracja rozszerza funkcję crona i dodaje RPC zdarzeń; kod działa też na starej bazie, a migrację Mejson uruchamia po wdrożeniu kodu.

**Tech Stack:** Next.js 16 (cacheComponents), React 19, Supabase (Postgres, pgTAP), Tailwind 4, `@/components/controls`, `lucide-react`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-northwind-etap-7-web.md` (tabela luk, onboarding, migracja, decyzje Mejsona, „Do decyzji”); makiety `docs/design/mockups/NW*.dc.html` (aliasy w specu).

**Decyzje Mejsona (2026-12-04):** w specu, sekcja „Decyzje Mejsona”: krok „Kalendarz” z kartą „wkrótce”, telefon z tymi samymi 5 krokami, widok Pro z „Anuluj subskrypcję” i oknem (potwierdzenie niczego nie anuluje, uczciwy toast), pełny zakres nowych powiadomień (rekordy też z biegów i aktywności, „Trening w planie” też z szablonów).

## Global Constraints

- Makiety są wiążące; czytaj też skrypt makiety (`<script type="text/x-dc">`). Teksty z makiet i specu kopiuj dokładnie.
- Telefon bez zmian: nie dotykaj `m-*.tsx` ani `mobile/`; we wspólnych komponentach tylko `min-[800px]:` albo blok `max-[799px]:hidden`. Wyjątki: model i treść kroków onboardingu (zadania 7–8) oraz ikony nowych rodzajów w `IKONY` (zadanie 2).
- Kod płaski, bez funkcji pomocniczych skaczących po plikach; komentarze i teksty UI po polsku; odmiana liczebników przez istniejące wzorce (`rowsForm` w `src/features/pages/rows-label.ts`).
- SQL: aliasy zawsze z jawnym `AS`; każda migracja z testem pgTAP w `supabase/tests/`.
- Kontrolki z `@/components/controls`, ikony z `lucide-react`; bez nowych zależności.
- Tokeny: `brand` `#3f7350`, `brand-soft` `#f1f6f2`, `brand-foreground` `#2f5239`, `brand-border` `#a7c4ae`, `subtle` `#f4f4f5`; inne kolory jako `[#…]` z makiety.
- Ciemny motyw i język: nie ma ich w Ustawieniach. Offline: tylko pasek. Płatności: „wkrótce”.
- Lokalnie po każdym zadaniu: `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — zielone. e2e i pgTAP tylko w CI; po zmianie tekstu `grep -rn "<stary tekst>" e2e/` i popraw selektory w tym samym zadaniu.
- Migracja: uruchamia Mejson (`pnpm exec supabase db push --remote`) **po** scaleniu i wdrożeniu kodu na Vercel (spec, „Kolejność wdrożenia”).
- Pliki z końcami linii CRLF zostają CRLF.
- Commit po każdym zadaniu na `feat/northwind-etap-7-web`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Stara baza (bez migracji): Ustawienia → Powiadomienia renderują 3 rodzaje bez błędu, odhaczenie nawyku, zakończenie treningu, zapis biegu i aktywności zapisują się mimo braku `add_event_notification`; testy w zadaniach 2, 3 i 4.
2. Konto w połowie starego kreatora (`onboarding_step` 3 lub 4) wchodzi do nowego bez utraty bloków i bez przeskoku kroków; test w zadaniu 7.
3. Szerokość 800–1100 px: ekrany konta bez panelu (jedna kolumna), 404/500 i sekcje Ustawień nie przewijają się w poziomie; testy klas w zadaniach 5, 9, 11.
4. Strefa czasowa i północ w nowych CTE crona: trening o 08:00 w strefie profilu, trening z szablonu tylko w dniu z `weekdays` (bez pominiętych i już utworzonych sesji), odnowienie w dniu terminu, brak duplikatu przy drugim wywołaniu w tym samym oknie; test w zadaniu 1.
5. Powtórne odhaczenie tego samego dnia albo cofnięcie i ponowne odhaczenie nie tworzy drugiego powiadomienia o serii (`unique (kind, ref, for_date)`); test w zadaniu 3.

---

### Task 1: Migracja „nowe rodzaje powiadomień” z testem pgTAP

**Files:**
- Create: `supabase/migrations/20261215100000_powiadomienia_nowe_rodzaje.sql`
- Create: `supabase/tests/powiadomienia_nowe_rodzaje.test.sql`
- Modify: `src/types/database.ts` (`notification_settings` Row/Insert/Update: 4 kolumny; `Functions.add_event_notification`)

**Interfaces:**
- Produces (baza): kolumny `notification_settings.sport_enabled` (default `true`), `records_enabled` (`true`), `streaks_enabled` (`true`), `renewed_enabled` (`false`), wszystkie `boolean not null`.
- Produces (baza): `notifications.kind` i `push_log.kind` dopuszczają `'habit','block','renewal','sport','renewed','record','streak'` (drop i add `notifications_kind_check`, `push_log_kind_check`).
- Produces (baza): `public.add_event_notification(p_kind text, p_ref text, p_title text, p_body text, p_url text) returns boolean` — `security definer`, `set search_path = ''`; `raise` gdy `auth.uid()` jest null albo `p_kind not in ('record','streak')`; `false` (bez wpisu), gdy rodzaj wyłączony (`coalesce(ns.records_enabled, true)` / `coalesce(ns.streaks_enabled, true)`), gdy `p_url` nie zaczyna się od `/`, albo gdy długości przekraczają: ref 100, title 200, body 300, url 300; `for_date` = `(now() at time zone <strefa profilu, zła → 'UTC'>)::date`; `insert … on conflict (kind, ref, for_date) do nothing`; `true`, gdy wiersz wstawiony. `revoke execute … from public, anon`; `grant execute … to authenticated`.
- Produces (baza): `create or replace function public.claim_due_notifications(p_now timestamptz, p_push boolean default true)` — ta sama sygnatura i granty; ciało z `20261208100000_powiadomienia.sql` plus:
  - `uzytkownicy`: `coalesce(ns.sport_enabled, true) as sport_enabled`, `coalesce(ns.renewed_enabled, false) as renewed_enabled`;
  - CTE `treningi` (kind `'sport'`, `for_date` = dzień lokalny, url `'/sport'`, tylko użytkownicy z `sport_enabled`, `u.local_ts` w [dzień + 08:00, dzień + 08:15)) jako `union all` dwóch źródeł — tak samo jak `templateItems` i `sessionItems` w `src/features/sport/model.ts`:
    - zapisane sesje `sport_sessions as s` z `s.start_local::date = u.local_ts::date`, `s.skipped_at is null` i planem zależnym od typu: `run` → brak wiersza `runs` albo `runs.duration_s is null` (`left join public.runs as r on r.session_id = s.id`), `gym`/`other` → `not s.completed`; ref = `s.id::text`, tytuł `'Dziś w planie: ' || left(s.title, 120)`, treść `'Sport · start ' || to_char(s.start_local, 'HH24:MI')`, tag `'sport-' || s.id`;
    - szablony `workout_templates as t` z `extract(isodow from u.local_ts)::smallint = any (t.weekdays)`, bez `template_skips as ts` na `(t.id, dzień)` i bez `sport_sessions` z `template_id = t.id and template_date = dzień`; ref = `'t:' || t.id`, tytuł `'Dziś w planie: ' || left(t.name, 120)`, treść `'Sport · start ' || to_char(t.start_time, 'HH24:MI')`, tag `'sport-t-' || t.id || '-' || dzień`;
  - odnowienia: `odnowienia_wiersze` liczone dla par `(kind, days)` = `('renewal', renewal_days_before)` przy `renewals_enabled` i `('renewed', 0)` przy `renewed_enabled` (`cross join lateral (values …) as r (kind, days)`); w `odnowienia` `r.kind as kind`, tytuł dla `renewed`: `'Odnowiono: ' || tytul.tekst`, treść `'Subskrypcje · ' || kwota` (bez kwoty: `'Subskrypcje'`); `renewal` bez zmian;
  - CTE `zdarzenia`: `notifications as nt` z `nt.kind in ('record','streak')`, `nt.created_at >= p_now - interval '15 minutes'`, bez wiersza w `push_log` o tym samym `(kind, ref, for_date)`; tag `nt.kind || '-' || nt.ref`, push wg `u.push`;
  - `nalezne` = dotychczasowe trzy + `treningi` + `zdarzenia`; w `lista` treść dla `'sport'` bez zmian.
- Produces (TS): w `Database["public"]["Functions"]` wpis `add_event_notification: { Args: { p_kind: string; p_ref: string; p_title: string; p_body: string; p_url: string }; Returns: boolean }`.

- [ ] **Step 1: Test pgTAP** `supabase/tests/powiadomienia_nowe_rodzaje.test.sql` (wzór: `powiadomienia.test.sql`; użytkownicy `…0008a1`, `…0008b1`, strefa `Europe/Warsaw`, B z włączonym urządzeniem), `plan(18)`:
  - `col_default_is` dla 4 kolumn (`true`, `true`, `true`, `false`);
  - `lives_ok` insertu do `notifications` z kind `'sport'` jako `postgres`; `throws_ok` z kind `'x'` → `23514`;
  - sesja A „Bieg 8 km” `start_local '2026-12-03 16:00'`, niezakończona; `claim_due_notifications('2026-12-03 07:05:00+00')` (08:05 w Warszawie) → w `notifications` A dokładnie `('sport', 'Dziś w planie: Bieg 8 km', 'Sport · start 16:00', '/sport')`; drugie wywołanie `07:06` → nadal 1 wpis;
  - sesja zakończona (`completed = true`) tego dnia → brak wpisu; bieg z `runs.duration_s` ustawionym → brak wpisu; bieg z `runs.duration_s is null` → wpis; `sport_enabled = false` u B → brak wpisu B;
  - szablon A „Push” z `weekdays '{4}'`, `start_time '17:00'` (czwartek 2026-12-03) → wpis `('sport', 't:<id>', 'Dziś w planie: Push', 'Sport · start 17:00')`; ten sam szablon z wierszem `template_skips` na ten dzień albo z sesją `template_date = '2026-12-03'` → brak wpisu z ref `'t:<id>'`; w piątek → brak;
  - jako `authenticated` (A): `add_event_notification('streak', 'h1:7', 'Woda: 7 dni z rzędu', 'Nawyki · seria', '/nawyki/h1')` → `true`; drugi raz → `false`; `('habit', …)` → `throws_ok`; `records_enabled = false` u A → `('record', …)` zwraca `false`;
  - jako `anon`: `throws_ok` wywołania (`42501`);
  - B: `add_event_notification('record', …)` jako B, potem `claim_due_notifications(now())` jako `postgres` → wiersz z `kind = 'record'` w wyniku (push B), a `push_log` ma `('record', ref)`.
  - Odnowienie `renewed`: wiersz Subskrypcji z datą odnowienia = dzień wywołania (wzór danych: `push_dispatch.test.sql`, odnowienia), `renewed_enabled = true`, wywołanie o 09:05 lokalnie → wpis `kind = 'renewed'` z tytułem `'Odnowiono: <nazwa>'`.
- [ ] **Step 2: Migracja** zgodnie z Interfaces; komentarz na górze: cel, „Migracja nie usuwa danych.”, „Uruchomić po wdrożeniu kodu etapu 7 (stara trasa crona odrzuca nowe rodzaje).”. Wszystkie aliasy z `AS`.
- [ ] **Step 3: Typy** w `src/types/database.ts` (ręcznie, jak w poprzednich migracjach).
- [ ] **Step 4:** `pnpm -s typecheck`, `pnpm -s test`, `pnpm -s lint` — PASS (pgTAP sprawdzi CI).
- [ ] **Step 5: Commit** `feat(baza): nowe rodzaje powiadomień — trening, odnowione, rekord, seria`

### Task 2: Powiadomienia w aplikacji — trasa crona, centrum, Ustawienia

**Files:**
- Modify: `src/app/api/cron/powiadomienia/route.ts`, `route.test.ts`
- Modify: `src/features/notifications/inbox.tsx`, `inbox.test.tsx`, `src/app/api/powiadomienia/route.ts`
- Modify: `src/features/notifications/notifications-card.tsx`, `notifications-card.test.tsx`, `src/features/notifications/actions.ts`, `actions.test.ts`
- Modify: `src/app/(app)/ustawienia/[zakladka]/page.tsx` (zakładka Powiadomienia: odczyt nowych kolumn)

**Interfaces:**
- Consumes: kolumny i rodzaje z zadania 1.
- Produces: `InboxItem["kind"] = "habit" | "block" | "renewal" | "sport" | "renewed" | "record" | "streak"`; `IKONY` ma wpis dla każdego: `sport` → `Dumbbell` (`bg-black/[.04]`), `renewed` → `RefreshCw` (`bg-[#fff7ed] text-[#c2410c]`), `record` → `Trophy` (`bg-[#f0fdf4] text-[#15803d]`), `streak` → `Flame` (`bg-black/[.04]`); `renewal` → `bg-[#fff7ed] text-[#c2410c]`. Nieznany rodzaj z API mapujemy na `habit`-podobną ikonę `Bell` (obrona przed przyszłymi rodzajami).
- Produces: `NotificationSettings` + `extra: { sport: boolean; records: boolean; streaks: boolean; renewed: boolean } | null` (`null` = baza bez kolumn → wierszy nie ma).
- Produces: `saveNotificationSettings` przyjmuje też `sport_enabled`, `records_enabled`, `streaks_enabled`, `renewed_enabled` (`z.boolean()`, w tym samym `partial().strict()`).

- [ ] **Step 1: Testy**
  - `route.test.ts`: paczka z `kind: "sport"`, `"renewed"`, `"record"`, `"streak"` → 200 (wysyłka jak dla `habit`); `kind: "x"` → 400.
  - `inbox.test.tsx`: wpis `kind: "record"` renderuje się z klasą `bg-[#f0fdf4]`; pusty stan bez wpisów ma tekst „Tu zobaczysz przypomnienia o blokach, nawykach, odnowieniach subskrypcji i nowe rekordy.”.
  - `notifications-card.test.tsx`: przy `extra` są wiersze „Trening w planie” (opis „Rano o 8:00 w dniu zaplanowanego treningu”), „Nowe rekordy” („Po zapisaniu treningu, w którym padł rekord”), „Serie nawyków” („Przy 7, 10, 14, 21 i 30 dniach, potem co 30”), „Odnowione subskrypcje” („W dniu odnowienia”), w kolejności z makiety (nawyki, blok, odnowienia, trening, rekordy, serie, odnowione) i z klasą `max-[799px]:hidden`; przełączenie „Nowe rekordy” wywołuje zapis `{ records_enabled: false }`; przy `extra: null` tych wierszy nie ma.
  - `actions.test.ts`: `saveNotificationSettings({ sport_enabled: false })` przechodzi walidację; `{ sport_enabled: "tak" }` → błąd.
- [ ] **Step 2:** uruchom testy tych plików — FAIL.
- [ ] **Step 3: Trasa** — `z.enum([...7 rodzajów])`.
- [ ] **Step 4: Centrum** — `IKONY` i typ jak w Interfaces; `/api/powiadomienia` przepuszcza `kind` bez zmian; tekst pustego stanu z makiety.
- [ ] **Step 5: Ustawienia** — w `page.tsx` drugi, osobny odczyt `sport_enabled, records_enabled, streaks_enabled, renewed_enabled`; błąd odczytu (stara baza) → `extra: null`, brak wiersza → wartości domyślne z zadania 1. Wiersze w `RODZAJE` z flagą „nowy”, wyłączone przy wyłączonym push jak dotychczasowe.
- [ ] **Step 6:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 7: Commit** `feat(powiadomienia): nowe rodzaje w centrum, trasie crona i Ustawieniach`

### Task 3: Zdarzenia — seria nawyku i rekord siłowni

**Files:**
- Modify: `src/features/habits/actions.ts` (`setHabitCheck`), `src/features/habits/actions.test.ts`
- Modify: `src/features/sport/actions.ts` (`finishWorkout`), `src/features/sport/actions.test.ts`

**Interfaces:**
- Consumes: `add_event_notification` (zadanie 1), `currentStreak`, `longestStreak` (`src/features/habits/model.ts`), `recordSetIds`, `HistorySession` (`src/features/sport/model.ts`).
- Produces: brak nowych eksportów. Wywołanie `supabase.rpc("add_event_notification", {...})` po udanym zapisie; błąd RPC → `console.error`, wynik akcji bez zmian.

- [ ] **Step 1: Testy**
  - `setHabitCheck(id, dzis, true)` gdy seria po odhaczeniu = 7 (nawyk dzienny, odhaczone 6 poprzednich dni) → RPC z `{ p_kind: "streak", p_ref: "<id>:7", p_title: "Woda 2 l: 7 dni z rzędu", p_body: "Nawyki · najdłuższa seria to N dni", p_url: "/nawyki/<id>" }` (N z `longestStreak`, z odmianą „dzień/dni”).
  - Progi: 7, 10, 14, 21, 30, 60, 90 → RPC; 8, 31, 45 → brak RPC. Seria tygodniowa (X/tydz., `unit === "weeks"`) → brak RPC (makieta mówi o dniach; spec, „Do decyzji”). `done: false` → brak RPC.
  - RPC zwraca błąd (stara baza) → akcja zwraca `{ ok: true }`.
  - `finishWorkout` z serią cięższą niż wcześniejsze maksimum ćwiczenia → RPC `{ p_kind: "record", p_ref: "<sesja>:<ćwiczenie>", p_title: "Nowy rekord: <nazwa ćwiczenia małą literą>", p_body: "Sport · <kg> kg × <powtórzenia>", p_url: "/sport" }`; pierwsza sesja ćwiczenia → brak RPC; błąd RPC → `{ ok: true }`.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3: Seria** — po zapisie odhaczenia dociągnij odhaczenia nawyku (`habit_checks` od `today − 400 dni`), policz `currentStreak(habit, checks, dzis, weekStart)`; próg: `value ∈ {7, 10, 14, 21, 30}` albo `value > 30 && value % 30 === 0`, tylko `unit === "days"`. `weekStart` z profilu (jest już odczyt strefy w `todayFor`; dołóż `week_start` w tym samym zapytaniu, jeśli trzeba).
- [ ] **Step 4: Rekord** — po zakończeniu treningu dociągnij zakończone sesje użytkownika z seriami ćwiczeń tej sesji (`gym_sets` + `sport_sessions`, mapowanie do `HistorySession` jak w miejscu, które już liczy plakietki rekordów — `grep -rn "recordSetIds(" src`), dla każdego ćwiczenia: jeśli któryś id z `recordSetIds(...)` należy do tej sesji → jedno RPC na ćwiczenie.
- [ ] **Step 5:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 6: Commit** `feat(powiadomienia): seria nawyku i rekord siłowni jako zdarzenia`

### Task 4: Zdarzenia — rekordy biegów i aktywności z dystansem

**Files:**
- Modify: `src/features/sport/actions.ts` (`saveRun`), `src/features/sport/actions.test.ts`
- Modify: `src/features/sport/activity-actions.ts` (`saveActivity`), `src/features/sport/activity-actions.test.ts`

**Interfaces:**
- Consumes: `add_event_notification` (zadanie 1), `runRecords(items, formatTime)`, `Rekord` (`src/features/sport/overview-model.ts`), `sessionItems(sessions, runs, activities, customKinds)` (`src/features/sport/model.ts`), formatowanie czasu jak w widoku rekordów (`grep -rn "runRecords(" src`).
- Produces: brak nowych eksportów; RPC po udanym zapisie, błąd RPC → `console.error`, wynik akcji bez zmian.

- [ ] **Step 1: Testy**
  - `saveRun` zakończonego biegu 10,0 km w czasie krótszym niż dotychczasowy najlepszy 10 km → RPC `{ p_kind: "record", p_ref: "<sesja>:km10", p_title: "Nowy rekord: 10 km", p_body: "Sport · <czas>", p_url: "/sport" }`; najdłuższy bieg → `p_ref: "<sesja>:long"`, tytuł „Nowy rekord: najdłuższy bieg”, treść „Sport · <km> km”; dwa rekordy naraz → dwa RPC.
  - Pierwszy bieg danego rekordu (brak wcześniejszego wyniku tego klucza) → brak RPC; bieg zaplanowany (bez czasu) → brak RPC; wynik gorszy albo równy → brak RPC; błąd RPC → `{ ok: true }` z dotychczasowymi polami wyniku.
  - `saveActivity` „Rower” z dystansem dłuższym niż wcześniejsze maksimum „Rower” → RPC `p_ref: "<sesja>:o:Rower"`, tytuł „Nowy rekord: rower · najdłuższa trasa”; aktywność bez dystansu → brak RPC.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3:** wdroż: po zapisie dociągnij zakończone sesje użytkownika `run` i `other` z `runs` / `activities` (i `activity_kinds` dla kolorów, jak `load-sport.ts`), zbuduj `sessionItems`, policz `runRecords` dla listy bez zapisanej sesji i z nią; rekord = klucz `Rekord.key`, którego `itemKey === "s:<id zapisanej sesji>"` w drugim wyniku, a który istniał w pierwszym. Jedno RPC na klucz.
- [ ] **Step 4:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 5: Commit** `feat(powiadomienia): rekordy biegów i aktywności jako zdarzenia`

### Task 5: Ramka ekranów konta z panelem podglądu, logowanie i rejestracja

**Files:**
- Create: `src/components/auth/auth-aside.tsx`, `src/components/auth/auth-aside.test.tsx`
- Modify: `src/components/auth/auth-shell.tsx`, `auth-shell.test.tsx`
- Modify: `src/app/(auth)/logowanie/page.tsx`, `src/app/(auth)/rejestracja/page.tsx`
- Modify: `src/features/auth/login-form.tsx`, `login-form.test.tsx`

**Interfaces:**
- Produces: `AuthAside({ pill, title, text, label, children }: { pill: string; title: string; text: string; label: string; children?: ReactNode })` — `<aside aria-label={label}>` z klasami `m-3 flex flex-col overflow-hidden rounded-[20px] bg-brand-soft pt-12 pl-12 relative max-[1100px]:hidden`, warstwa kropek (`bg-[radial-gradient(rgba(63,115,80,.18)_1px,transparent_1px)] bg-[length:20px_20px]` z maską `linear-gradient(180deg,#000,transparent 70%)`, `aria-hidden`), blok tekstu `max-w-[440px]`: plakietka (`StatusBadge` limonkowa jak `pill lime`), `<h2>` 32/38 600 `tracking-[-0.03em]`, `<p>` 15 px `#52525b`; `children` = ilustracja (`aria-hidden`).
- Produces: `AuthWeekPreview()` (ten sam plik) — okno „Kalendarz · 16 – 22 lis 2026” 900 px z siatką 7 dni × 08:00–19:00 i blokami z makiety `NWLogin` (kolory kategorii z makiety) oraz chipy `chips?: { t: string; s: string; left|right; top }[]` przez prop `chips`.
- Produces: `AuthShell` dostaje `aside?: ReactNode`. Z `aside` na webie: korzeń `min-[800px]:grid min-[800px]:grid-cols-2 max-[1100px]:min-[800px]:grid-cols-1 min-[800px]:bg-white`; lewa kolumna: nagłówek `px-8 py-5`, karta bez ramki i cienia (`min-[800px]:border-0 min-[800px]:shadow-none min-[800px]:bg-transparent min-[800px]:px-0`), szerokość `min-[800px]:max-w-[380px]`; prawa: `aside`. Bez `aside` — układ jak dziś. Klasy telefonu bez zmian.

- [ ] **Step 1: Testy**
  - `auth-aside.test.tsx`: `getByRole("complementary", { name: "Podgląd aplikacji rhytm" })` ma tytuł h2 i klasę `max-[1100px]:hidden`; ilustracja ma `aria-hidden="true"`.
  - `auth-shell.test.tsx`: z `aside` korzeń ma `min-[800px]:grid-cols-2`, karta ma `min-[800px]:border-0`; bez `aside` — stare klasy (`min-[800px]:bg-panel`).
  - `login-form.test.tsx`: submit z pustym e-mailem → `role="alert"` z „Wpisz adres e-mail, na który założyłeś konto.” i `aria-invalid` na polu e-mail, akcja nie wywołana; „mejson@” → „To nie wygląda na adres e-mail. Sprawdź, czy ma @ i domenę.”; błąd serwera → ramka `role="alert"` z klasą `bg-[#fef2f2]` i ikoną.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3:** `auth-aside.tsx` i `AuthShell` wg Interfaces; formularz logowania z `noValidate`, sprawdzenie e-maila regexem z makiety (`/^[^@\s]+@[^@\s]+\.[^@\s]+$/`) przed `formAction` (wiadomości z makiety), ramka błędu: `flex gap-2.5 rounded-[10px] border border-[#fecaca] bg-[#fef2f2] px-3 py-2.5` + `CircleAlert`; pole e-mail przy błędzie `aria-invalid`. Treść błędu serwera bez zmian („Nieprawidłowy e-mail lub hasło.” itd.), bez licznika prób.
- [ ] **Step 4:** strony: logowanie `aside` = „Kalendarz bloków” / „Cały tydzień na jednym ekranie.” / „Bloki czasu, treningi, nawyki i sen razem w kalendarzu.” + `AuthWeekPreview` z chipami „Bieg 10 km zakończony · 52:14 · tempo 5:13 /km” (lewo 36, góra 470) i „Woda 2 l · seria 12 dni” (prawo 40, góra 300); rejestracja = „Plan Free · bez karty” / „Zacznij od dobrego tygodnia.” / „Konfiguracja zajmuje 2 minuty. 5 stron i wszystkie moduły za darmo.” + to samo okno (chipy z `NWRegister`).
- [ ] **Step 5:** `grep -rn "Zaloguj się do rhytm\|Wróć do swojego planu" e2e/` — selektory zgodne; `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 6: Commit** `feat(konto): panel podglądu na logowaniu i rejestracji, błędy pól z makiety`

### Task 6: Reset hasła i konto do usunięcia z panelem

**Files:**
- Modify: `src/features/auth/reset-steps.tsx`, `reset-steps.test.tsx`, `src/app/(auth)/nowe-haslo/page.tsx`
- Modify: `src/app/(auth)/konto-usuniete/page.tsx`, `page.test.tsx`, `src/features/settings/restore-account.tsx`, `restore-account.test.tsx`
- Modify: `src/components/auth/auth-aside.tsx` (ilustracje: skrzynka, mail, urządzenia, oś usunięcia)
- Modify: `src/components/auth/auth-shell.tsx`, `auth-shell.test.tsx` (`headerSlot`)

**Interfaces:**
- Consumes: `AuthAside`, `AuthShell({ aside })` z zadania 5.
- Produces: w `auth-aside.tsx` ilustracje `AuthInboxPreview()`, `AuthMailPreview()`, `AuthDevicesPreview()`, `AuthDeletionTimeline({ requested: string; reminder: string; deletion: string })` (daty `DD.MM`, pierwsza z dopiskiem „ · dziś”, gdy to dziś).

- [ ] **Step 1: Testy**
  - `reset-steps.test.tsx`: krok 1 ma panel z h2 „Zdarza się każdemu.”, po wysłaniu (krok 2) „Mail już leci.”; `/nowe-haslo` (krok 3) „Wybierz nowe hasło.”.
  - `restore-account.test.tsx`: tytuł „Konto zaplanowane do usunięcia”, plakietka „Zaplanowane usunięcie”, lista „Strony, kalendarz, sport, nawyki” i „Sejf z hasłami” z „zachowane do DD.MM” / „zachowany do DD.MM”, przyciski „Przywróć konto” i „Eksport danych” (link `/api/eksport`), w nagłówku „Wyloguj się”; brak tekstu „Subskrypcja Pro”.
  - `page.test.tsx` (`konto-usuniete`): panel z „Masz 30 dni na zmianę decyzji.” i trzema datami osi; bez „Przypomnienie na e-mail”.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3:** wdroż teksty z `NWForgot` i `NWAccountDeletion` (spec, tabela luk); data usunięcia = `requestedAt + 30 dni` w strefie profilu (jak dziś liczy `RestoreAccount`). Oś: „Zgłoszono usunięcie” i „Usunięcie na stałe: konto, strony, sejf”. Akcja „Wyloguj się” w nagłówku: `AuthShell` dostaje `headerSlot?: ReactNode` (web, w miejscu `headerAction`), a strona wkłada tam formularz `signOut` z przyciskiem `variant="secondary"`; „Wyloguj” z treści `RestoreAccount` znika tylko na webie (`min-[800px]:hidden`). Stan „Konto przywrócone” z makiety pomijamy: przywrócenie przekierowuje do `/dzis` jak dziś.
- [ ] **Step 4:** `grep -rn "Konto czeka na usunięcie\|Pobierz dane (.json)\|Wyloguj\"" e2e/` — popraw selektory; `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 5: Commit** `feat(konto): reset hasła i konto do usunięcia według makiet`

### Task 7: Onboarding — model i zapis 5 kroków

**Files:**
- Modify: `src/features/onboarding/model.ts`, `model.test.ts`
- Modify: `src/features/onboarding/actions.ts`, `actions.test.ts`, `load-draft.ts`, `load-draft.test.ts`
- Modify: `src/app/(onboarding)/onboarding/[krok]/page.tsx`, `src/app/(onboarding)/onboarding/page.tsx`

**Interfaces:**
- Produces: `STEP_NAMES = ["Profil", "Moduły", "Kalendarz", "Pierwszy dzień", "Przypomnienia"] as const`; `type Step = 1 | 2 | 3 | 4 | 5`.
- Produces: `MODULE_OPTIONS = [["pass","Hasła","#18181b","H"],["books","Książki","#a16207","K"],["proj","Projekty","#15803d","P"],["web","Strony WWW","#0369a1","W"]] as const`; `SPORT_OPTIONS = [["run","Bieganie"],["gym","Siłownia"],["oth","Inne sporty"]]`; `OTHER_SPORTS = ["Pole dance","Tenis","Rower","Joga","Pływanie","Wspinaczka"]`; `WEEK_USES = [["studia","Studia"],["praca","Praca"],["firma","Klienci i zlecenia"],["dom","Dom i sprawy"]]`; `UseKey` = klucze z tych list (bez `habits`, `sleep`, `subs`).
- Produces: `OnboardingDraft` + `otherSports: { name: string; goal: number }[]`; bez `sleepGoalMin`.
- Produces: `pagesForUses(uses): PageKey[]` — zawsze `"Subscriptions"`, plus `"Books"` (`books`), `"Projects"` (`proj` albo `firma`), `"Websites"` (`web`); `PageKey` dostaje `"Websites"`.
- Produces: `stepPayload(step, draft)`: 1 jak dziś; 2 `{ uses, weekly_km_goal, weekly_workouts_goal, other_sports: [{ name, goal }] }`; 3 `{}`; 4 = dawny 3 (bloki); 5 = dawny 4 (przypomnienia). `canContinue`: 1 imię; 2 cele (`kmOk`, `workoutsOk`, cel innego sportu liczba całkowita 1–14); 3 `true`; 4 bloki; 5 `true`.
- Produces: `saveOnboardingStep(krok: Step, payload)` — `krokSchema` 1–5; krok 2 zapisuje `uses`, cele, `pending_pages`, a dla `other_sports` wstawia `activity_kinds` (nazwa; kolor z palety aktywności, jak `activity-actions.ts`; konflikt nazwy bez błędu) i scala `profiles.tracked_sports[lower(name)] = { on: true, goal }`; krok 3 tylko podnosi `onboarding_step`; 4 bloki; 5 przypomnienia i `complete_onboarding`.

- [ ] **Step 1: Testy**
  - `model.test.ts`: `pagesForUses([])` → `["Subscriptions"]`; `pagesForUses(["web","books"])` zawiera `"Websites"` i `"Books"`; `canContinue(3, draft)` → `true`; `canContinue(2, { ...draft, uses: ["oth"], otherSports: [{ name: "Tenis", goal: 0 }] })` → `false`; `stepPayload(4, draft)` to bloki, `stepPayload(5, draft)` to przypomnienia.
  - `actions.test.ts`: krok 6 → błąd; krok 3 z `{}` podnosi `onboarding_step` do 4; krok 2 z `other_sports: [{ name: "Tenis", goal: 2 }]` wstawia `activity_kinds` i `tracked_sports.tenis = { on: true, goal: 2 }`; krok 5 woła `complete_onboarding`.
  - `load-draft.test.ts`: profil z `onboarding_step = 4` (stary kreator: był na „Przypomnieniach”) → strona prowadzi do kroku 4 (Pierwszy dzień), bloki dnia oznaczone `saved`.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3:** wdroż; strona `[krok]` przyjmuje `^[1-5]$`, „najdalej od kroku 4” dla starego kreatora zamień na „najdalej od kroku 5”, a w `onboarding/page.tsx` `Math.min(…, 4)` na `Math.min(…, 5)`.
- [ ] **Step 4:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS (widoki naprawia zadanie 8; jeśli typecheck pada w `steps/*`, zadania 7 i 8 commitujesz razem).
- [ ] **Step 5: Commit** `feat(onboarding): model i zapis 5 kroków`

### Task 8: Onboarding — widoki kroków, nagłówek i podgląd

**Files:**
- Modify: `src/features/onboarding/wizard.tsx`, `wizard.test.tsx`, `step-views.tsx`, `live-preview.tsx`, `live-preview.test.tsx`
- Modify: `src/features/onboarding/steps/step-uses.tsx` → zawartość kroku „Moduły” (nazwa pliku bez zmian albo `step-modules.tsx`; usuń stary)
- Create: `src/features/onboarding/steps/step-calendar.tsx`, `step-calendar.test.tsx`
- Modify: `e2e/onboarding.spec.ts`

**Interfaces:**
- Consumes: model z zadania 7.
- Produces: `STEP_VIEWS` z 5 wpisami w kolejności `STEP_NAMES`.

- [ ] **Step 1: Testy**
  - `wizard.test.tsx`: nagłówek „Krok 2 z 5 · Moduły”; na kroku 3 przyciski „Pomiń” i „Dalej bez kalendarza”; na kroku 4 „Pomiń”; na kroku 5 „Zacznij korzystać”.
  - `step-calendar.test.tsx`: tytuł „Masz już kalendarz?”, karta „Google Calendar” z plakietką „wkrótce” i przyciskiem „Połącz” `disabled`; tekst „Bez połączenia też wszystko działa. Kalendarz podłączysz później w Ustawieniach › Kalendarz.”.
  - test kroku Moduły: „Zawsze w aplikacji” z pięcioma nazwami; kafelki Hasła, Książki, Projekty, Strony WWW jako przyciski `aria-pressed`; licznik „wybrane 2” po dwóch kliknięciach, „żaden nie wybrany” na starcie; „Inne sporty” pokazuje listę sześciu i pole „Dodaj”; dodanie „tenis” daje „Tenis” (wielka litera) z polem celu „sesje”; brak Filmów, Budżetu, Przepisów, Podróży, Kursów.
  - `live-preview.test.tsx`: podpis kroku 2 „Pasek boczny buduje się z Twoich wyborów”; bez modułów „Brak dodatkowych modułów”.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3:** wdroż widoki wg `NWOnboardingFlow` (teksty w specu, sekcja „Onboarding w 5 krokach”); zaznaczone kafelki z obrysem `brand` (jak po redesignie); układ telefonu kroków bez zmian (te same klasy `max-[799px]:`).
- [ ] **Step 4: e2e** `onboarding.spec.ts`: przepisz przebieg na 5 kroków (krok 2: „Studia”, „Bieganie”, kafelek „Książki”; krok 3: „Dalej bez kalendarza”; numery adresów +1 od kroku 3; Subskrypcje zawsze w `pending_pages`); nazwa testu „5 kroków: …”.
- [ ] **Step 5:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 6: Commit** `feat(onboarding): 5 kroków — moduły, kalendarz, podgląd`

### Task 9: Ustawienia — układ z makiet, Ogólne, Konto, Kalendarz

**Files:**
- Modify: `src/features/settings/settings-tabs.tsx`, `settings-tabs.test.tsx`
- Modify: `src/app/(app)/ustawienia/[zakladka]/page.tsx` (nagłówek, opis, „Zmiany zapisują się automatycznie”, owijka sekcji, karta „Wygląd i region”, link do Konta)
- Modify: `src/components/controls/card.tsx` (`data-slot="card"` na `Card`, `data-slot="card-header"` na `CardHeader`), `card.test.tsx` jeśli istnieje
- Create: `src/features/settings/appearance-card.tsx`, `appearance-card.test.tsx`
- Modify: `src/features/settings/actions.ts`, `actions.test.ts` (`saveClock`)
- Modify: `src/features/settings/delete-account-card.tsx`, `delete-account-card.test.tsx`
- Modify: `src/features/settings/categories-card.tsx`, `categories-card.test.tsx` (liczba bloków), odczyt liczby w `page.tsx`

**Interfaces:**
- Produces: `SETTINGS_TABS[i].description` — Ogólne „Profil, cele oraz wygląd i region aplikacji.”; Plan „Twój plan, wykorzystanie limitów i faktury.” (Pro: `descriptionPro` „Twój plan, metoda płatności i faktury.”); Sejf „Blokada, hasło główne i odzyskiwanie dostępu do modułu Hasła.”; reszta bez zmian. `phoneHint` bez zmian.
- Produces: `SettingsTabs` na webie poziomo: `nav` `flex flex-wrap gap-[22px] border-b border-black/[.08]`, link `relative h-10 px-0.5 text-sm font-medium text-[#52525b] hover:text-foreground`, aktywny `text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-[2px] after:bg-foreground`; bez etykiet grup; plakietka planu jak dziś.
- Produces: owijka treści zakładki (web) z klasami na dzieci `[data-slot=card]`: `min-[800px]:grid min-[800px]:grid-cols-[260px_minmax(0,1fr)] min-[800px]:gap-x-10 min-[800px]:border-0 min-[800px]:border-t min-[800px]:border-black/[.07] min-[800px]:rounded-none min-[800px]:bg-transparent min-[800px]:shadow-none min-[800px]:py-7 first:border-t-0`; `[data-slot=card-header]` w kolumnie 1 (`row-span-6`, bez paddingu, tytuł 15 px); pozostałe dzieci w kolumnie 2 w białej ramce `rounded-xl border border-black/[.08]`. Max-[1100px]: jedna kolumna.
- Produces: `saveClock(clock: "24" | "12"): Promise<{ ok: true } | { ok: false; message: string }>` — aktualizuje `profiles.clock`, `revalidatePath("/", "layout")`.
- Produces: `AppearanceCard({ clock }: { clock: "24" | "12" })` — sekcja „Wygląd i region” / „Zmiany zapisują się od razu na tym koncie.”, wiersz „Format godziny”, `Segment` „24 h” / „12 h”, podpis „np. 14:30 – 15:45” / „np. 2:30 PM – 3:45 PM”, komunikat „Zapisano” albo błąd.
- Produces: `CategoriesCard` dostaje `blockCounts: Record<string, number>`; podpis wiersza „N blok|bloki|bloków” (odmiana jak `plN` z makiety), opis karty „{N} kategorii · kolor bloku zależy od kategorii” z odmianą „kategoria/kategorie/kategorii”.

- [ ] **Step 1: Testy**
  - `settings-tabs.test.tsx`: aktywny link ma klasę `after:bg-foreground`; brak tekstu „Konto” i „Moduły” jako etykiet; opis Ogólne jak w Interfaces.
  - `appearance-card.test.tsx`: przełączenie na „12 h” woła `saveClock("12")`, podpis zmienia się na „np. 2:30 PM – 3:45 PM”, potem „Zapisano”.
  - `actions.test.ts`: `saveClock("13")` → błąd walidacji.
  - `delete-account-card.test.tsx`: trzy etapy („Od razu”, „Przez 30 dni”, „Po 30 dniach”) z tytułami „Konto wyłączone”, „Możesz wrócić”, „Usunięcie na stałe” i zdanie „Eksport danych pobierzesz wyżej, w sekcji „Eksport danych”.”.
  - `categories-card.test.tsx`: `blockCounts { a: 1, b: 3, c: 7 }` → „1 blok”, „3 bloki”, „7 bloków”; brak wpisu → „0 bloków”.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3:** wdroż wg Interfaces; w zakładce Ogólne kolejność: Profil, Cele, Twój sport, Wygląd i region, Kosz, link „E-mail, hasło, sesje i usunięcie konta są w Konto i bezpieczeństwo →” (`/ustawienia/konto`). Nagłówek: `h1` „Ustawienia”, `p` z opisem zakładki, po prawej `hint` „Zmiany zapisują się automatycznie” (web). Liczba bloków: jedno zapytanie `blocks` (`category_id`) użytkownika, zliczenie w JS.
- [ ] **Step 4:** `grep -rn "Profil i cele aplikacji\|Sekcje ustawień\|\"Konto\"" e2e/` — popraw; `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 5: Commit** `feat(ustawienia): układ z makiet, wygląd i region, oś usunięcia konta, liczba bloków`

### Task 10: Plan i płatności

**Files:**
- Modify: `src/features/plan/plan-view.tsx`, `plan-view.test.tsx`

**Interfaces:**
- Produces: `PlanView({ plan, usage })` bez zmiany API.

- [ ] **Step 1: Testy**
  - Free: grupa „Okres rozliczenia” z przyciskami „Miesięcznie” (`aria-pressed="true"`) i „Rocznie” (z plakietką „2 mies. gratis”); po kliknięciu „Rocznie” cena „99,99 zł” „/ rok” i przycisk „Przejdź na Pro rocznie”; klik w przycisk → „Płatności będą dostępne wkrótce.”.
  - Free: karta „Metoda płatności” z „Karta albo BLIK, dodasz ją przy przejściu na Pro.” i „Brak zapisanej metody płatności.”; karta „Faktury” z „Do pobrania jako PDF. Dane do faktury podasz przy płatności.” i „Brak faktur”.
  - Pro: „Obecny plan: rhytm Pro” z plakietką „aktywny”, wiersze „N · bez limitu”, karty „Metoda płatności” („Płatności w rhytm nie są jeszcze aktywne. Pro działa bez opłat.” + „Brak zapisanej metody płatności.”) i „Faktury” („PDF z danymi podanymi przy płatności.” + „Brak faktur”); karta „Anuluj subskrypcję” z przyciskiem „Anuluj subskrypcję” i opisem „Płatności nie są jeszcze aktywne, więc nie ma czego anulować. Gdy ruszą, tu zrezygnujesz z Pro.”.
  - Pro: klik „Anuluj subskrypcję” otwiera `ConfirmDialog` „Anulować Rhytm Pro?” z treścią „Płatności nie są jeszcze aktywne, więc niczego nie anulujemy. Pro zostaje na koncie bez opłat.” i przyciskami „Zostaję przy Pro” / „Anuluj subskrypcję”; potwierdzenie zamyka okno i pokazuje toast „Płatności nie są jeszcze aktywne. Nic nie zostało anulowane.”; żadna akcja serwera nie jest wołana, plan zostaje „pro”; „Zostaję przy Pro” zamyka okno bez toastu.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3:** wdroż (`Segment`, `ConfirmDialog` z `@/components/controls`, `toast` z `sonner`); karty jako sekcje w układzie z zadania 9 (`CardHeader` + treść). Bez dat odnowienia i końca okresu z makiety (nie istnieją).
- [ ] **Step 4:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 5: Commit** `feat(plan): okres rozliczenia, metoda płatności, faktury i okno anulowania Pro`

### Task 11: ⌘K, pomoc, 404, 500 i pasek offline

**Files:**
- Modify: `src/features/search/command-menu.tsx`, `command-menu.test.tsx`
- Modify: `src/features/help/help-menu.tsx`, `help-menu.test.tsx`
- Modify: `src/app/not-found.tsx`, `not-found.test.tsx`; Create: `src/components/errors/not-found-search.tsx`, `not-found-search.test.tsx`
- Modify: `src/components/errors/server-error.tsx`; Create: `src/components/errors/server-error.test.tsx`
- Create: `src/components/shell/offline-bar.tsx`, `offline-bar.test.tsx`; Modify: `src/components/shell/app-shell.tsx`

**Interfaces:**
- Produces (⌘K): stała `ZAKRESY = [["all","Wszystko"],["pages","Strony"],["sport","Sport"],["hab","Nawyki"],["act","Akcje"]]` z regułami jak `SC` w makiecie (`pages` = grupy „Moduły”, „Wiersze stron”; `sport` = „Sport”; `hab` = „Nawyki i sen”; `act` = „Akcje”); wiersz `role="group" aria-label="Zakres wyszukiwania"` pod polem (`max-[799px]:hidden`), przycisk z `aria-pressed` i licznikiem; przy pustej frazie i zakresie ≠ „Wszystko” lista = `PRZEJDZ` + `AKCJE` przefiltrowane zakresem. Nagłówek grupy z liczbą pozycji. Ikony grup (web): `Sport` bieg `bg-[#fef6e0] text-[#92400e]`, `Moduły` `bg-[#ecfdf3] text-[#15803d]`, `Wiersze stron` jak moduł, `Nawyki i sen` `bg-brand-soft text-brand-foreground`. Stopka: dopisek po prawej „hasła nie są przeszukiwane”.
- Produces (pomoc): `SKROTY` z „Ctrl K”, „Ctrl ⇧ K”, „Ctrl \\”, „F2”, „?”; opis okna „Na macOS zamiast Ctrl użyj ⌘.”.
- Produces: `NotFoundSearch()` (klient) — karta „Czego szukasz?” z `Kbd` „Ctrl K”, pole `type="search"` „Szukaj strony lub modułu”, lista linków (inicjały w kafelku z kolorem z makiety): Dziś `/dzis`, Kalendarz `/kalendarz`, Sport `/sport`, Nawyki i sen `/nawyki`, Subskrypcje `/subskrypcje`, Hasła `/hasla`, Kosz `/ustawienia/kosz`, Ustawienia `/ustawienia/ogolne`; bez frazy pierwsze 6; brak wyników „Nic nie pasuje do „{fraza}”.”.
- Produces: układ `.er` (404 i 500): `grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-10 items-center px-14 py-12 max-w-[1180px] mx-auto max-[1100px]:grid-cols-1 max-[799px]:…` (telefon: dzisiejsze klasy); „404”/„500” 96 px z tłem `linear-gradient(transparent_72%,#fde68a_72%,#fde68a_92%,transparent_92%)`; h1 26/34; lead 15 px `#52525b`.
- Produces (500): kod w polu `rounded-lg bg-subtle h-[30px]` z przyciskiem „Kopiuj” → „Skopiowano” (`navigator.clipboard.writeText`); „Odśwież” → w trakcie „Sprawdzam…” (`aria-disabled`), komunikat `role="status"`; przyciski „Zgłoś błąd”, „Wróć do Dziś”. Bez „Status usług”.
- Produces: `OfflineBar()` — `useSyncExternalStore` na `online`/`offline` (`getServerSnapshot` → `true`); offline: `role="status"` „Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.”; po powrocie „Znów online.” przez 4 s; `max-[799px]:hidden`; w `AppShell` na górze `<main>`.

- [ ] **Step 1: Testy**
  - `command-menu.test.tsx`: po wpisaniu „spo” i wyniku z grupą „Sport” klik „Sport” w zakresie zostawia tylko grupę „Sport”; licznik przy „Wszystko” = liczba pozycji; nagłówek grupy pokazuje liczbę; stopka zawiera „hasła nie są przeszukiwane”.
  - `help-menu.test.tsx`: okno skrótów ma „Ctrl K” i „Na macOS zamiast Ctrl użyj ⌘.”.
  - `not-found-search.test.tsx`: bez frazy 6 linków; „kos” → tylko „Kosz” z `href="/ustawienia/kosz"`; „xyz” → „Nic nie pasuje do „xyz”.”.
  - `not-found.test.tsx`: przyciski „Wróć do Dziś” i „Otwórz kosz”; sekcja „Czego szukasz?”.
  - `server-error.test.tsx`: „Kopiuj” zapisuje `digest` do schowka i zmienia tekst na „Skopiowano”; klik „Odśwież” woła `retry`.
  - `offline-bar.test.tsx`: zdarzenie `offline` pokazuje komunikat; `online` → „Znów online.”, po 4 s (fake timers) znika.
- [ ] **Step 2:** testy — FAIL.
- [ ] **Step 3:** wdroż wg Interfaces.
- [ ] **Step 4:** `grep -rn "Na Windows i Linux\|⌘K\"" e2e/ src/` — popraw; `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 5: Commit** `feat(web): ⌘K z zakresem, pomoc, 404 i 500 z makiet, pasek offline`

### Task 12: e2e, zrzuty i dokumentacja

**Files:**
- Modify: `e2e/auth.spec.ts`, `e2e/settings.spec.ts`, `e2e/search.spec.ts`, `e2e/visual.spec.ts` (selektory po zmianach tekstów i struktur)
- Modify: `docs/superpowers/dziennik/2026-12-04.md` (albo dzisiejszy plik), `docs/superpowers/stan-projektu.md`, `docs/superpowers/odlozone.md`

- [ ] **Step 1:** dla każdego tekstu zmienionego w zadaniach 2–11 `grep -rn` w `e2e/`; popraw selektory (web i mobile — telefon ma te same teksty co przed etapem, poza krokami onboardingu).
- [ ] **Step 2:** nowy e2e (tylko web) w `e2e/settings.spec.ts`: „Ustawienia → Ogólne: format 12 h zapisuje się i zostaje po odświeżeniu”; w `e2e/search.spec.ts`: „⌘K: zakres Sport zawęża wyniki”.
- [ ] **Step 3:** `PW_CHANNEL=chrome pnpm -s mockups:shots NWLogin NWForgot NWAccountDeletion NWOnboardingFlow NWSettings NWSettingsPlan NWSettingsNotifications NWCommandK NWNotFound NWServerError` — zrzuty do ręcznego porównania.
- [ ] **Step 4:** dziennik (Co zrobione, Decyzje, Otwarte wątki, Błędy), `stan-projektu.md` (etap 7 web w toku/zrobiony, migracja `20261215100000_powiadomienia_nowe_rodzaje.sql` czeka na Mejsona **po** wdrożeniu), `odlozone.md` (sekcja „Northwind, etap 7 web (2026-12-04)” z uwagami z przeglądów). W dzienniku polecenie dla Mejsona: po scaleniu i wdrożeniu `pnpm exec supabase db push --remote`.
- [ ] **Step 5:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` — PASS.
- [ ] **Step 6: Commit** `test(e2e): etap 7 web — selektory i nowe testy; docs: dziennik i stan`
