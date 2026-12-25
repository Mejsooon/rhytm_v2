# Płatności, pakiet 1: baza, webhook i cennik — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abonament założony w Stripe ustawia plan konta w rhytm, a jego koniec przywraca Free.

**Architecture:** Stripe jest źródłem prawdy. Webhook sprawdza podpis, pobiera aktualny abonament i przekazuje go funkcji w bazie, która w jednej transakcji zapisuje kopię i `profiles.plan`. Użytkownik jeszcze niczego nie widzi.

**Tech Stack:** Next.js 16 (route handler), Supabase (SQL, pgTAP), `stripe` 23.4.0, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-25-platnosci-design.md`

**Start:** po odpowiedzi Stripe, że przyjmie działalność nierejestrowaną. Gałąź `feat/billing-base` od `origin/main`.

## Global Constraints

- Kod, komentarze i testy po angielsku, teksty dla użytkownika po polsku; w SQL aliasy z `AS`.
- Ceny: Pro 29 zł / mies. i 290 zł / rok, Ultra 59 zł / mies. i 590 zł / rok. W Stripe w groszach, waluta `pln`.
- Plan dają tylko stany `active` i `past_due`. Każdy inny daje `free`.
- Sekrety tylko na serwerze, nigdy w repo, logach ani czacie. Wszystko powstaje w środowisku testowym Stripe.
- Migracja niczego nie usuwa i działa ze starym kodem. Na produkcji wykonuje ją Mejson, przed scaleniem kodu.
- Przed kodem: przeczytać `node_modules/next/dist/docs/` o route handlerach i sprawdzić, jaką wersję API przypina zainstalowane `stripe`.

## Review Focus

- **Nieudana pierwsza płatność** (`incomplete`) na koncie z ręcznie nadanym Pro: plan zostaje. Test w zadaniu 2.
- **Spóźnione zdarzenie starego abonamentu** po zakupie nowego: plan się nie zmienia. Test w zadaniu 1.
- **Dwa zdarzenia naraz**, starszy odczyt zapisuje się później: wygrywa nowszy odczyt. Test w zadaniu 1.
- **Konto usunięte z bazy** przed zdarzeniem: odpowiedź 200 i wpis w logu, bez ponawiania w kółko. Testy w zadaniach 1 i 2.
- **Stripe pyta trasę bez ciasteczek:** proxy nie może odesłać go na logowanie. Test w zadaniu 2.

---

### Task 1: Tabela i funkcja w bazie

**Files:**
- Create: `supabase/migrations/20270124100000_billing.sql`
- Modify: `src/types/database.ts`, `src/app/api/eksport/route.ts` (wiersz `["billing_subscriptions", ["user_id"], "*"]`)
- Test: `supabase/tests/billing.test.sql`

**Interfaces — Produces:**

Tabela `public.billing_subscriptions`:

| Kolumna | Typ |
|---|---|
| `user_id` | `uuid` klucz główny, `references auth.users on delete cascade` |
| `customer_id` | `text not null` |
| `subscription_id` | `text not null unique` |
| `plan` | `text not null`, `pro` albo `ultra` |
| `period` | `text not null`, `month` albo `year` |
| `status` | `text not null` |
| `started_at`, `period_end` | `timestamptz not null` |
| `cancel_at` | `timestamptz`, kiedy abonament wygaśnie; `null` = odnawia się |
| `read_at` | `timestamptz not null`, kiedy serwer zaczął pytać Stripe |

```sql
public.apply_subscription(p_user uuid, p_customer text, p_subscription text, p_plan text, p_period text,
  p_status text, p_started_at timestamptz, p_period_end timestamptz, p_cancel_at timestamptz, p_read_at timestamptz)
returns text -- 'applied' | 'stale' | 'other' | 'no_account'
```

Zasady funkcji (`security definer`, `set search_path = ''`, `execute` tylko dla `service_role`):
1. Blokuje wiersz `profiles` konta (`for update`). Brak wiersza: `no_account`.
2. Ten sam abonament i `p_read_at` starsze niż `read_at`: `stale`.
3. Inny abonament, a zapisany jest żywy (`active`, `past_due`) albo ma późniejsze `started_at`: `other`.
4. W pozostałych przypadkach zapisuje wiersz, ustawia `profiles.plan` i zwraca `applied`.

- [ ] **Step 1: Test `billing.test.sql`**, w stylu `account_state.test.sql`. Asercje:
  - `authenticated` nie wykona `apply_subscription` i nie zapisze do tabeli (`42501`); widzi swój wiersz, cudzego nie; `anon` nie czyta nic;
  - `active` + `ultra` → `applied`, `profiles.plan = 'ultra'`; `past_due` zostawia `ultra`;
  - `canceled`, `unpaid` i `paused` → `free`, także na koncie z pięcioma modułami, a moduły zostają;
  - starsze `p_read_at` → `stale`, plan bez zmian;
  - `canceled` starego abonamentu przy żywym nowym → `other`, plan bez zmian; nowy abonament po wygasłym → `applied`;
  - konto oznaczone do usunięcia dostaje zmianę planu;
  - nieznane `p_user` → `no_account`;
  - konto z ręcznym `pro` bez wiersza ma nadal `pro`.
- [ ] **Step 2: Migracja** z tabelą, RLS (`select` własnego wiersza), grantami i funkcją.
- [ ] **Step 3: Typy i eksport.** Typy dopisać ręcznie, bo lokalnie nie ma bazy. `pnpm -s typecheck` przechodzi.
- [ ] **Step 4: Commit** `feat(billing): abonament w bazie`. pgTAP sprawdza CI.

### Task 2: Webhook

**Files:**
- Create: `src/features/billing/stripe.ts`, `src/features/billing/sync.ts`, `src/app/api/stripe/webhook/route.ts`
- Modify: `package.json`, `src/proxy.ts` (oba wzorce `matcher`), `.env.example`, `scripts/english/glossary.json` (`src/features/billing` w `done`)
- Test: `src/features/billing/sync.test.ts`, `src/app/api/stripe/webhook/route.test.ts`, `src/proxy.test.ts`

**Interfaces**
- Consumes: `apply_subscription` z zadania 1.
- Produces:
  - `stripeClient(): Stripe`, `server-only`, rzuca błąd bez `STRIPE_SECRET_KEY`;
  - `syncSubscription(subscriptionId: string): Promise<"applied" | "stale" | "other" | "no_account" | "ignored">`.

`syncSubscription` zapamiętuje czas, pobiera abonament i czyta z niego: konto z `metadata.user_id`, plan z `price.metadata.plan`, okres z `price.recurring.interval`, `period_end` z `current_period_end` pozycji, `cancel_at` z `cancel_at` albo z `period_end`, gdy jest `cancel_at_period_end`. Plan bierze się z metadanych, a nie z `lookup_key`, bo ten przechodzi na nową cenę po podwyżce. `ignored`: stany `incomplete` i `incomplete_expired` albo brak poprawnego konta, planu lub okresu.

Trasa obsługuje `customer.subscription.created`, `.updated` i `.deleted`. Nieudana płatność i odnowienie też zmieniają abonament, więc osobne zdarzenia rachunków nie są potrzebne.

- [ ] **Step 1: Test `sync.test.ts`** z podstawionym klientem Stripe i `rpc`:
  - pełny abonament → `rpc("apply_subscription", …)` z dokładnie tymi wartościami, daty w ISO;
  - `cancel_at_period_end: true` → `p_cancel_at` równe końcowi okresu;
  - `incomplete`, `incomplete_expired`, brak `user_id`, `user_id` niebędące UUID, nieznany plan → `ignored`, `rpc` niewywołane;
  - błąd bazy → wyjątek.
- [ ] **Step 2: Test `route.test.ts`**, podpis z `generateTestHeaderString`:
  - zły podpis i brak podpisu → 400, `syncSubscription` niewywołane;
  - brak `STRIPE_WEBHOOK_SECRET` → 503;
  - każde z trzech zdarzeń → 200 i wywołanie z identyfikatorem abonamentu; inne zdarzenie → 200 bez wywołania;
  - `no_account` i `other` → 200 i jeden wpis w `console.error` z identyfikatorem abonamentu, bez danych osoby;
  - wyjątek → 500, żeby Stripe spróbował ponownie.
- [ ] **Step 3: Test w `proxy.test.ts`:** `/api/stripe/webhook` nie przechodzi przez proxy, także z nagłówkiem `authorization`; `/api/stripe/inne` przechodzi.
- [ ] **Step 4: Uruchomić testy.** `pnpm -s vitest run --project logika src/features/billing src/app/api/stripe src/proxy.test.ts` → FAIL.
- [ ] **Step 5: Zależność i kod.** `pnpm add stripe@23.4.0 --save-exact`. Treść żądania czytać przez `request.text()`, bo podpis dotyczy surowych bajtów.
- [ ] **Step 6: `.env.example`:** `STRIPE_SECRET_KEY` (klucz ograniczony, tylko odczyt abonamentów) i `STRIPE_WEBHOOK_SECRET`, oba puste, z opisem.
- [ ] **Step 7: Testy** z kroku 4 → PASS.
- [ ] **Step 8: Commit** `feat(billing): webhook Stripe ustawia plan`.

### Task 3: Cennik w Stripe

**Files:**
- Create: `scripts/billing/prices.mjs`
- Test: `scripts/billing/prices.test.mjs`

**Interfaces — Produces:**
- `PRICES: { key: "pro_month" | "pro_year" | "ultra_month" | "ultra_year", plan, period, amount }[]`;
- `ensurePrices(stripe): Promise<string[]>`, lista utworzonych kluczy;
- w Stripe: produkty `rhytm_pro` („Rhytm Pro”) i `rhytm_ultra` („Rhytm Ultra”), ceny z `lookup_key` równym `key` i `metadata.plan`.

- [ ] **Step 1: Test:**
  - `PRICES` zgadza się z `PRICE` z `src/features/plan/limits.ts` (`"29 zł"` ↔ `2900`);
  - puste konto → dwa produkty i cztery ceny; drugie uruchomienie → nic nowego;
  - istniejąca cena z inną kwotą → wyjątek z jej kluczem, bez zmian w Stripe.
- [ ] **Step 2: Uruchomić** `pnpm -s vitest run --project logika scripts/billing` → FAIL.
- [ ] **Step 3: Skrypt.** Uruchamiany przez `node --env-file=.env.local scripts/billing/prices.mjs`, z kluczem `STRIPE_SETUP_KEY` (zapis produktów i cen), którego nie ma na Vercelu. Wypisuje tylko utworzone klucze.
- [ ] **Step 4: Testy** → PASS.
- [ ] **Step 5: Commit** `feat(billing): cennik w Stripe ze skryptu`.

### Task 4: Sprawdzenie całości

- [ ] **Step 1:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` bez błędów.
- [ ] **Step 2: Próba w środowisku testowym.** `docs/setup.md`, nowy rozdział „Stripe”: konto testowe, dwa ograniczone klucze, sekret webhooka, `stripe listen --forward-to localhost:3000/api/stripe/webhook`. Klucze Mejson wpisuje sam do `.env.local`.
- [ ] **Step 3:** abonament na koncie testowym z `metadata.user_id` → plan zmienia się na Pro; anulowany → Free. Bez kluczy krok zostaje w „Otwarte wątki”.
- [ ] **Step 4:** przegląd całej gałęzi przez jednego świeżego recenzenta (podpis, uprawnienia, wyścigi).
- [ ] **Step 5:** dziennik, `stan-projektu.md`, pull request. Kolejność dla Mejsona: zielone CI → migracja → scalenie.
