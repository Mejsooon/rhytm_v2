# Pieniądze — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Moduł Pieniądze (miesiąc i subskrypcje) w wyglądzie „Rhytm Data Design”: transakcje, konta, budżety kategorii, odnowienia jako transakcje i import wyciągu.

**Architecture:** Migracja dokłada tabele `money_*` i funkcje SQL dla zapisów wieloetapowych. Subskrypcje zostają w `page_rows` strony systemowej, a czyta je jeden model wspólny dla wszystkich ekranów. Liczby miesiąca liczą czyste funkcje w groszach; ekrany dostają gotowe dane z jednego loadera.

**Tech Stack:** Next.js 16, React 19, Supabase (Postgres 17), Tailwind 4, shadcn (`src/components/ui`), sonner, Vitest, Playwright, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-12-pieniadze-design.md`. Wygrywa z makietą i z tym planem. Makiety: `docs/design/mockups/CMMoney.dc.html` (parametr `open`: `add`, `xfer`, `acc`, `cat`, `prev`) i `CMMoneySubs.dc.html` (`open`, `view`).

## Global Constraints

- Praca tylko w kopii `.claude/worktrees/pieniadze-data-design-105600`, gałąź `feat/pieniadze-data-design`. Głównego folderu nie ruszać, bez `git stash`.
- Tylko laptop (≥ 800 px), **na całą szerokość okna**, mimo `.page{max-width}` w makiecie. Teksty i komentarze po polsku, teksty z makiet kopiowane dokładnie. Wyjątek: „do Kalendarza dzień wcześniej” → „przypomnienie dzień wcześniej”. Kod płaski. W SQL aliasy z `AS`.
- Wykonawca czyta markup, style i skrypt makiety (klasa `Component` na końcu pliku), nie tylko zrzut.
- Styl jak `src/features/habits/*` i `src/features/sport/*`: klasa `kk`, panele 12 px, `Wynik` i `Znaczek` z `sport-readouts.tsx`, `NumberTicker`, `SportDialog`, `DateField`, `SwitchRow`, `useSave`, `useUndoToast` z `sport-dialog.tsx`, kontrolki z `src/components/ui`. Animacje z `globals.css` (`rh-*`), wyłączone przy `prefers-reduced-motion`.
- **Kwoty w TypeScript to całe grosze (`number`)**; złotówki tylko w bazie (`numeric(12,2)`) i przy wyświetlaniu. Data to `IsoDate`, miesiąc to `"RRRR-MM"`, „dziś” ze strefy profilu.
- Bez danych „—”, bez porównania nie ma znaczka. Symbol waluty z profilu.
- „Cofnij” przywraca dokładny poprzedni stan. Toast przez `useUndoToast`.
- Stare testy ekranu kasować w zadaniu, które ten ekran wymienia. Nowe testy ekranów tylko na zachowanie, bez asercji na klasy CSS.
- Wygląd: zrzuty 1440 i 1920 px obok makiety na tymczasowej stronie `src/app/dev/…` z danymi z makiety, bez zmiennych środowiskowych; strona i `.next/dev` znikają przed commitem. Nie czytać `.env*`.
- Przed commitem zielone `pnpm -s exec vitest run --maxWorkers=6 --testTimeout=20000`, `pnpm -s typecheck`, `pnpm -s lint`. Commit tylko własnych plików. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` i `Claude-Session: claude://claude.ai/epitaxy/local_0b3f644f-66a7-4ada-8616-6e35b055d448`.
- Migrację puszcza tylko Mejson.

## Review Focus

1. Ostatni dzień miesiąca: „do końca 0 dni” nie dzieli przez zero, a limit „Stałych” nie gubi dzisiejszego odnowienia (Task 3).
2. Dwa szybkie kliknięcia „Dodaj transakcję” albo Enter i klik: powstaje jeden wpis (Task 7).
3. Przerwa kilku miesięcy: wejście w marcu zapisuje odnowienia za grudzień–marzec, każde w swoim miesiącu, a płatność z 31. w lutym wypada 28. (Task 2).
4. `?miesiac=` z przyszłości, sprzed pierwszego miesiąca albo śmieciowe: bieżący miesiąc, bez błędu (Task 3).
5. Plik banku z polskimi znakami w Windows-1250, „−1 234,56” z twardą spacją i opisem nad tabelą: kwoty i nazwy są poprawne (Task 11).

## Pliki

| Plik (`src/features/money/`, jeśli nie podano inaczej) | Rola |
|---|---|
| `subscriptions.ts` | jedna definicja subskrypcji: odczyt, sumy, następne odnowienie |
| `renewals-sync.ts` | zapis brakujących odnowień |
| `model.ts` | typy, grosze, limity z historią, liczby miesiąca, odczyt |
| `load-money.ts` | dane obu ekranów |
| `actions.ts`, `subscription-actions.ts`, `import-actions.ts`, `schemas.ts` | zapis i cofanie |
| `month-view.tsx`, `readouts.tsx`, `daily-chart.tsx`, `budgets.tsx`, `transactions-table.tsx`, `month-side.tsx` | ekran miesiąca |
| `transaction-dialog.tsx`, `account-dialog.tsx`, `category-dialog.tsx` | okna |
| `subs-view.tsx`, `subs-list.tsx`, `subs-side.tsx`, `subscription-dialog.tsx` | ekran subskrypcji |
| `statement.ts`, `import-dialog.tsx` | wyciąg z banku |
| `src/app/(app)/pieniadze/page.tsx`, `pieniadze/subskrypcje/page.tsx` | adresy |

Znikają: `src/features/subscriptions/` (samo `ensureSubscriptionsPage` przechodzi do `subscriptions.ts`) i `today/subscriptions-summary.ts`.

---

### Task 1: Migracja

**Files:** Create `supabase/migrations/20261221100000_pieniadze.sql`, `supabase/tests/pieniadze.test.sql`; Modify `src/types/database.ts`, `src/app/api/eksport/route.ts` i jego test.

**Produces:** tabele i funkcje poniżej.

- [ ] Tabele. Powiązania w obrębie `money_*` idą kluczem złożonym z `user_id`, więc cudzego konta ani kategorii nie da się podpiąć:

```sql
create table public.money_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('own', 'card', 'cash', 'savings')),
  bank text not null default '' check (char_length(bank) <= 60),
  start_amount numeric(12,2), start_date date, start_set_at timestamptz,
  position int not null default 0,
  archived_at timestamptz, deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  check ((start_amount is null) = (start_date is null) and (start_amount is null) = (start_set_at is null))
);
create unique index money_accounts_name_idx on public.money_accounts (user_id, lower(btrim(name))) where deleted_at is null;

create table public.money_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null check (color in ('#3f7350','#2643a8','#0e7490','#6366f1','#7c3aed','#be185d','#c2410c','#b45309','#a16207','#4d7c0f','#475569','#71717a')),
  system_key text check (system_key in ('fixed', 'other')),
  position int not null default 0,
  deleted_at timestamptz,
  unique (id, user_id)
);
create unique index money_categories_name_idx on public.money_categories (user_id, lower(btrim(name))) where deleted_at is null;
create unique index money_categories_system_idx on public.money_categories (user_id, system_key) where system_key is not null;

create table public.money_limits (
  category_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(12,2) check (amount >= 10),
  primary key (category_id, month),
  foreign key (category_id, user_id) references public.money_categories (id, user_id) on delete cascade
);

create table public.money_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income', 'transfer', 'correction')),
  date date not null,
  description text not null default '' check (char_length(description) <= 200),
  amount numeric(12,2) not null,
  category_id uuid,
  income_other boolean not null default false,
  account_id uuid not null,
  to_account_id uuid,
  subscription_row_id uuid references public.page_rows (id) on delete set null,
  renewal_date date,
  import_id uuid, import_key text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (category_id, user_id) references public.money_categories (id, user_id),
  foreign key (account_id, user_id) references public.money_accounts (id, user_id),
  foreign key (to_account_id, user_id) references public.money_accounts (id, user_id),
  unique (subscription_row_id, renewal_date),
  check (amount > 0 or (kind = 'correction' and amount <> 0)),
  check ((kind = 'expense') = (category_id is not null)),
  check ((kind = 'transfer') = (to_account_id is not null) and to_account_id is distinct from account_id)
);
create index money_transactions_user_date_idx on public.money_transactions (user_id, date);

create table public.money_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  default_account_id uuid,
  renewals_from date not null,
  foreign key (default_account_id, user_id) references public.money_accounts (id, user_id) on delete set null (default_account_id)
);
create table public.money_subscriptions (
  row_id uuid primary key references public.page_rows (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid,
  foreign key (account_id, user_id) references public.money_accounts (id, user_id) on delete set null (account_id)
);
alter table public.profiles add column today_show_renewals boolean not null default true;
```

- [ ] RLS: cztery zasady na tabelę jak `habit_blocks` (`20261220100000_nawyki_data_design.sql`), „własny `user_id`”. `money_transactions.subscription_row_id` i `money_subscriptions.row_id` dodatkowo wymagają `exists` własnego wiersza `page_rows`. Granty `select, insert, update, delete` dla `authenticated`, `all` dla `service_role`. Indeksy na `user_id` i na kluczach obcych.
- [ ] Funkcje, wszystkie `security invoker`, `search_path = ''`, `revoke … from public, anon`, `grant execute … to authenticated`:

```sql
ensure_money(p_month date) returns void
  -- blokada doradcza na użytkownika; gdy brak money_settings: 3 konta (Konto osobiste/own, Karta/card,
  -- Oszczędności/savings, bez salda), 7 kategorii z makiety (CATS0, bez limitów), settings z Kartą i renewals_from = p_month
money_balances(p_at date) returns table (account_id uuid, balance numeric)
money_months() returns table (month date, kind text, category_id uuid, total numeric, n int)  -- bez usuniętych
money_account_use() returns table (account_id uuid, n int)  -- nieusunięte transakcje konta po obu stronach; źródło Account.hasTx
save_money_subscription(p_row uuid, p_block uuid, p_values jsonb, p_remind boolean, p_account uuid) returns uuid
  -- p_row null = nowy wiersz na końcu bloku; inaczej values || p_values; potem upsert money_subscriptions
save_money_account(p_id uuid, p_name text, p_kind text, p_bank text, p_default boolean,
                   p_balance numeric, p_start_date date, p_today date) returns jsonb
remove_money_account(p_id uuid) returns jsonb
undo_money_account(p_undo jsonb) returns void
save_money_category(p_id uuid, p_name text, p_color text, p_limit numeric, p_month date) returns jsonb
undo_money_category(p_undo jsonb) returns void
delete_money_category(p_id uuid, p_to uuid) returns uuid[]
restore_money_category(p_id uuid, p_moved uuid[], p_from uuid) returns void
```

- [ ] Saldo (jedyne miejsce z tą regułą):

```sql
select a.id, a.start_amount + coalesce(sum(case
    when t.kind = 'transfer' and t.to_account_id = a.id then t.amount
    when t.kind in ('expense', 'transfer') then -t.amount
    else t.amount end), 0)
from public.money_accounts as a
left join public.money_transactions as t
  on a.id in (t.account_id, t.to_account_id) and t.deleted_at is null and t.date <= p_at
  and (t.date > a.start_date
    or (t.date = a.start_date and t.import_id is null and t.created_at > a.start_set_at))
where a.user_id = (select auth.uid()) and a.deleted_at is null and a.start_date <= p_at
group by a.id, a.start_amount;
```

- [ ] Reguły funkcji kont. `save_money_account` i `remove_money_account` blokują wiersz `money_settings` (`for update`) i zwracają `{id, created, before, correction_id, default_before}` (`before` = cały poprzedni wiersz konta albo null):
  - konto bez salda i podane `p_balance` → `start_amount`, `start_date = p_start_date`, `start_set_at = now()`;
  - konto z saldem i `p_balance` różne od `money_balances(p_today)` → korekta z dziś na różnicę, opis „Korekta salda”;
  - `p_default` tylko włącza; wyłączenie na domyślnym nic nie robi;
  - `remove`: ostatnie aktywne → wyjątek `last_account`; jakakolwiek nieusunięta transakcja → `archived_at`, inaczej `deleted_at`; gdy domyślne → pierwsze aktywne po `position, created_at`;
  - `undo`: utworzone kasuje na stałe, istniejącemu przywraca wszystkie pola z `before`, kasuje na stałe korektę, ustawia `default_before`.
- [ ] Reguły kategorii: `save` zwraca `{id, created, before, limit_before}` (`limit_before`: null = nie było wpisu dla `p_month`, inaczej `{"amount": …}`); przy `system_key` nie zmienia nazwy; limit zapisuje tylko, gdy różni się od obowiązującego. Nowa kategoria staje przed „Inne”. `delete` odrzuca systemowe i cel `fixed`, przenosi **wszystkie** transakcje, także miękko usunięte, i zwraca ich id; `restore` oddaje te, które nadal są w `p_from`.
- [ ] `create or replace function public.purge_trash` z obecnym ciałem i na końcu:

```sql
  delete from public.money_transactions as t
  where t.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_settings as s
                    where s.user_id = t.user_id and t.renewal_date >= s.renewals_from);
  delete from public.money_accounts as a
  where a.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_transactions as t where a.id in (t.account_id, t.to_account_id));
  delete from public.money_categories as c
  where c.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_transactions as t where t.category_id = c.id);
```

- [ ] pgTAP (wzór `nawyki_data_design.test.sql`): `anon` nie czyta; B nie widzi danych A i nie podepnie jego konta, kategorii ani subskrypcji; `ensure_money` dwa razy = 3 konta i 7 kategorii; ta sama subskrypcja i data drugi raz → `23505`, a z `on conflict do nothing` bez zmian; saldo: wpis sprzed startu, z dnia startu przed i po `start_set_at`, z importu w dniu startu, przelew w obie strony, stan na starszy dzień; korekta i jej cofnięcie; ostatnie konto; archiwizacja domyślnego i cofnięcie; usunięcie kategorii z przeniesieniem i cofnięcie; `purge_trash` z usuniętym kontem domyślnym, kontem subskrypcji, trwale usuniętą subskrypcją i usuniętym odnowieniem z dnia `renewals_from` (zostaje); usunięcie użytkownika z `auth.users` czyści wszystko.
- [ ] Typy w `database.ts`, sześć tabel w eksporcie (klucze sortowania: `money_settings` `user_id`; `money_accounts`, `money_categories`, `money_transactions` `id`; `money_limits` `category_id, month`; `money_subscriptions` `row_id`). Commit `feat(pieniadze): migracja — transakcje, konta, kategorie, limity`.
- [ ] **Od razu wypchnąć i otworzyć szkic PR** („Pieniądze wg Rhytm Data Design”), żeby CI sprawdziło SQL. Kolejne zadania ruszają bez czekania, ale czerwony pgTAP naprawiamy przed Task 4.

### Task 2: Jedna definicja subskrypcji i zapis odnowień

**Files:** Create `subscriptions.ts`, `subscriptions.test.ts`, `renewals-sync.ts`, `renewals-sync.test.ts`; Modify `src/components/shell/load-sidebar.ts`, `src/features/today/{load-subscriptions-card.ts,side-cards.tsx,load-today.ts}`, `src/features/search/context-actions.ts`, `src/features/calendar/load-calendar.ts`, `src/features/pages/actions.ts` (`restoreRow`, `restoreRows`), `src/features/pages/load-pages.ts`; Delete `today/subscriptions-summary.ts` i test.

**Produces:**

```ts
export type Subscription = {
  rowId: string; name: string; initials: string; kind: { id: string | null; label: string };
  price: number | null;            // grosze; null też dla ceny 0
  cycle: "month" | "year"; anchor: IsoDate | null; next: IsoDate | null; days: number | null;
  active: boolean; soon: boolean;  // aktywna i 0–7 dni
  remind: boolean; accountId: string | null; createdOn: IsoDate;
};
export type SubscriptionsData = { pageId: string; blockId: string; hidden: boolean; fields: PageField[]; rows: PageRow[]; subs: Subscription[] };
export async function loadSubscriptions(supabase, userId: string, today: IsoDate): Promise<SubscriptionsData | null>;
// tylko strona is_system, wiersze stronami po 1000, bez getUser
export function readSubscriptions(fields, rows, today): Subscription[];
export function subsTotals(subs): { monthly: number; yearly: number; active: number; next: Subscription | null };
// monthly: roczne / 12, zaokrąglenie dopiero na sumie; next: najbliższa aktywna z datą i ceną
export function renewalsBetween(subs, from: IsoDate, to: IsoDate): { sub: Subscription; date: IsoDate }[]; // aktywne z ceną i datą, rosnąco
export const SUB_KINDS: Record<string, { dot: string; bg: string; fg: string }>; // CAT z makiety po nazwie; nieznany rodzaj szary
// renewals-sync.ts
export async function syncRenewals(supabase, userId: string, today: IsoDate): Promise<{ ok: boolean }>;
```

- [ ] `syncRenewals`: `ensure_money` (pierwszy dzień miesiąca) → subskrypcje i `money_settings` → `renewalsBetween(subs, renewals_from, today)` → jeden `upsert` z `onConflict: "subscription_row_id,renewal_date", ignoreDuplicates: true` (wydatek, kategoria `fixed`, `date = renewal_date`, opis = nazwa, konto subskrypcji, jeśli aktywne, inaczej domyślne) → dopiero po sukcesie `renewals_from = today`. Błąd zapisu nie przesuwa daty.
- [ ] Testy: `"bez ceny, z ceną 0 i bez daty: liczy się jako aktywna, nie tworzy odnowienia"`, `"31 stycznia → 28 lutego → 31 marca"`, `"przerwa od grudnia do marca daje cztery daty"`, `"wstrzymana nie daje odnowień"`, `"błąd zapisu nie przesuwa renewals_from"`, `"suma miesięczna z makiety = 51779 gr"` (dane `SUBS0`).
- [ ] Pasek boczny, karta na Dziś i Ctrl K liczą z `loadSubscriptions` i `subsTotals`; ukryty moduł dalej chowa kartę. Kartka na Dziś tylko przy `days` 0 albo 1, `remind` i `profiles.today_show_renewals`.
- [ ] `loadRenewals` pomija wiersze z `remind = false`. `restoreRow(s)` wołają `syncRenewals` przed przywróceniem wiersza strony systemowej Subskrypcji; nieudany zapis przerywa przywracanie z komunikatem.
- [ ] Commit `feat(pieniadze): jeden model subskrypcji i zapis odnowień`.

### Task 3: Liczby miesiąca i loader

**Files:** Create `model.ts`, `model.test.ts`, `load-money.ts`, `load-money.test.ts`.

**Consumes:** `Subscription`, `loadSubscriptions`, `renewalsBetween`, `subsTotals`, `syncRenewals` (Task 2).

**Produces:**

```ts
export type Account = { id: string; name: string; kind: "own" | "card" | "cash" | "savings"; bank: string; startDate: IsoDate | null; balance: number | null; balanceToday: number | null; archived: boolean; hasTx: boolean };
// balance: stan na koniec oglądanego miesiąca (w bieżącym = balanceToday)
export type Category = { id: string; name: string; color: string; system: "fixed" | "other" | null };
export type Tx = { id: string; kind: "expense" | "income" | "transfer" | "correction"; date: IsoDate; description: string; amount: number; categoryId: string | null; incomeOther: boolean; accountId: string; toAccountId: string | null; renewal: boolean; createdAt: string };
export type LimitRow = { categoryId: string; month: string; amount: number | null };
export type MonthTotal = { month: string; kind: Tx["kind"]; categoryId: string | null; total: number; n: number };
export type MoneyData = { today: IsoDate; month: string; firstMonth: string; weekStart: "mon" | "sun"; currency: string; showRenewals: boolean; todayRenewals: boolean; accounts: Account[]; defaultAccountId: string; categories: Category[]; limits: LimitRow[]; totals: MonthTotal[]; txs: Tx[]; subs: SubscriptionsData };
export function toGrosze(v: number): number;
export function formatZl(gr: number, currency: string, decimals?: 0 | 2): string; // „−1 234,56 zł”, twarda spacja
export function parseAmount(s: string): number | null;  // grosze; „1 234,5”, „-12.50”, „−3”; najwyżej 2 miejsca
export function limitOn(limits: LimitRow[], categoryId: string, month: string): number | null; // najnowszy wpis ≤ month
export type MonthStats = { past: boolean; day: number; days: number; daysLeft: number; income: number; spent: number; left: number;
  fixedPaid: number; fixedLeft: number; limitSum: number; paced: number; expected: number | null; dayLimit: number | null;
  byCategory: { category: Category; spent: number; n: number; limit: number | null; auto: boolean }[];
  perDay: { day: number; free: number; fixed: number; noLimit: number; txs: Tx[] }[]; over: { category: Category; by: number }[] };
export function monthStats(d: MoneyData): MonthStats;
export type MoneyReadout = { k: string; v: string; u: string; note?: string; noteTone?: "up" | "down"; sub?: string; bar?: number; tri?: Readout["tri"]; tip: { rows: { k: string; v: string }[]; note?: string } };
export function monthReadout(d: MoneyData, s: MonthStats): MoneyReadout[];   // 6 pozycji, dwa zestawy z makiety
export function subsReadout(d: MoneyData, s: MonthStats): MoneyReadout[];
export async function loadMoney(supabase, userId: string, monthParam?: string): Promise<MoneyData>;
```

- [ ] Reguły: limit „Stałych” = ręczny albo `fixedPaid + fixedLeft`, w zamkniętym miesiącu `fixedPaid`, a 0 znaczy brak limitu; `fixedLeft` = odnowienia od jutra do końca miesiąca; `expected = limitSum × day / days`; `dayLimit = (limitSum − limit stałych) / days`; `expected` i `dayLimit` są null, gdy żadna kategoria poza „Stałymi” nie ma limitu; słupek jest „ponad”, gdy `free − noLimit > dayLimit`. Porównanie z poprzednim miesiącem tylko, gdy ma on dane. Bez przychodów „Zostaje z przychodów” to „—”.
- [ ] Testy na danych z makiety: `"listopad: zostało 97213, wydane 112787, stałe 34397 z 41696, limit dzienny 5733, zapas tempa 83 zł, 5 z 6 w limicie"`, `"październik zamknięty: zostało 17714, rozrywka ponad o 2700"`, `"zmiana limitu w listopadzie nie rusza października"`, `"przelew i korekta nie liczą się do wydatków"`, `"ostatni dzień miesiąca: 0 dni do końca, kwota dziennie = zostało, dzisiejsze odnowienie w zapłaconych"`, `"pusty miesiąc: zera i kreski, bez NaN"`, `"parseAmount"` z przypadkami z komentarza i odrzuceniem `"1e3"`, `""`, `"1,234"`.
- [ ] `loadMoney`: `syncRenewals` → równolegle konta, `money_balances` (koniec miesiąca i dziś), kategorie bez usuniętych, limity, `money_months`, `money_account_use`, transakcje miesiąca stronami po 1000 (`date desc, created_at desc, id`), subskrypcje, profil. `firstMonth` = najwcześniejszy z `money_months`, najpóźniej bieżący. Nieudany zapis odnowień nie blokuje ekranu. Gdy `loadSubscriptions` daje null, najpierw `ensureSubscriptionsPage`.
- [ ] Testy loadera: `"?miesiac=2031-01, sprzed pierwszego miesiąca i śmieci dają bieżący"`, `"nieudany zapis odnowień nie blokuje odczytu"`. Commit `feat(pieniadze): liczby miesiąca i odczyt danych`.

### Task 4: Akcje

**Files:** Create `schemas.ts`, `actions.ts`, `subscription-actions.ts`, testy `actions.test.ts`, `subscription-actions.test.ts`.

**Produces:**

```ts
export type TxInput = { kind: "expense" | "income" | "transfer"; amount: number; date: IsoDate; description: string; categoryId: string | null; incomeOther: boolean; accountId: string; toAccountId: string | null };
export async function addTransaction(input: TxInput): Promise<ActionResult>;              // ok → id
export async function updateTransaction(id: string, input: TxInput): Promise<ActionResult & { before?: TxInput }>;
export async function deleteTransactions(ids: string[]): Promise<ActionResult>;           // deleted_at
export async function restoreTransactions(ids: string[]): Promise<ActionResult>;
export async function duplicateTransaction(id: string): Promise<ActionResult>;            // dziś, bez subskrypcji i importu; nie dla korekty
export async function saveLimit(categoryId: string, amount: number | null): Promise<ActionResult & { before?: { amount: number | null } | null }>;
export async function undoLimit(categoryId: string, before: { amount: number | null } | null): Promise<ActionResult>;
export async function saveAccount(i: { id?: string; name: string; kind: Account["kind"]; bank: string; isDefault: boolean; balance: number | null; startDate: IsoDate | null }): Promise<ActionResult & { undo?: Json }>;
export async function removeAccount(id: string): Promise<ActionResult & { undo?: Json; archived?: boolean }>;
export async function unarchiveAccount(id: string): Promise<ActionResult>;                // „Cofnij” = removeAccount
export async function undoAccount(undo: Json): Promise<ActionResult>;
export async function saveCategory(i: { id?: string; name: string; color: string; limit: number | null }): Promise<ActionResult & { undo?: Json }>;
export async function undoCategory(undo: Json): Promise<ActionResult>;
export async function deleteCategory(id: string, toId: string): Promise<ActionResult & { moved?: string[] }>;
export async function restoreCategory(id: string, moved: string[], fromId: string): Promise<ActionResult>;
// subscription-actions.ts
export type SubInput = { name: string; price: number; cycle: "month" | "year"; next: IsoDate; kindId: string | null; remind: boolean; accountId: string };
export type SubUndo = { rowId: string; at: string /* ISO, chwila zmiany */; values: Record<string, unknown>; remind: boolean; accountId: string | null };
export async function addSubscription(input: SubInput): Promise<ActionResult>;
export async function updateSubscription(rowId: string, input: SubInput): Promise<ActionResult & { undo?: SubUndo }>;
export async function setSubscriptionActive(rowId: string, active: boolean): Promise<ActionResult & { undo?: SubUndo }>;
export async function setSubscriptionRemind(rowId: string, remind: boolean): Promise<ActionResult & { undo?: SubUndo }>;
export async function undoSubscription(undo: SubUndo): Promise<ActionResult>;
export async function undoAddSubscription(rowId: string): Promise<ActionResult>;          // kasuje na stałe
export async function deleteSubscription(rowId: string): Promise<ActionResult>;           // do Kosza; „Cofnij” = restoreRow
export async function setTodayRenewals(on: boolean): Promise<ActionResult>;
```

- [ ] Reguły:
  - Daty transakcji 2000-01-01…dziś; kwota 1 gr…9 999 999,99 zł; opis wymagany poza przelewem; konto i kategoria żywe (edycja może zostawić konto zarchiwizowane). `updateTransaction` nie rusza `created_at`, `renewal_date` ani importu; nie przyjmuje korekty.
  - Limity zapisują się na bieżący miesiąc, od 10 zł.
  - **Każda akcja subskrypcji poza `undo*` zaczyna od `syncRenewals`**; nieudany przerywa z `BLAD_ZAPISU`.
  - Data nowej subskrypcji i zmieniona data: najwcześniej jutro („Data od jutra, np. 01.12.2026.”). Edycja porównuje `next` i `cycle` z zapisanymi: bez zmian nie wysyła pola daty, inaczej zapisuje `next` jako nową bazę. Zapis przez `save_money_subscription`, wartości przez `normalizeValue`.
  - `undoSubscription` przywraca wartości pól, `remind` i konto, a potem kasuje na stałe odnowienia tej subskrypcji z `created_at` późniejszym niż `at`.
  - `23505` na nazwie: „Masz już konto o tej nazwie.” albo „Taka kategoria już jest.”; `last_account`: „To ostatnie konto, musi zostać.”.
  - Po zapisie `revalidatePath` dla `/pieniadze` i `/pieniadze/subskrypcje`, a przy subskrypcjach też `/dzis`, `/kalendarz` i układu (`"/", "layout"`) dla licznika w pasku.
- [ ] Testy: `"edycja bez zmiany daty i cyklu nie wysyła daty"`, `"zmiana cyklu zapisuje datę z okna jako bazę"`, `"wstrzymanie najpierw zapisuje zaległe odnowienia"`, `"nieudany zapis odnowień przerywa edycję"`, `"cofnięcie wznowienia kasuje odnowienie zapisane po nim"`, `"data z przyszłości odrzucona"`, `"cofnięcie limitu, którego nie było, kasuje wpis"`, `"duplikat odnowienia nie ma powiązania"`. Commit `feat(pieniadze): akcje z cofaniem`.

### Task 5: Ekran miesiąca — układ, odczyt, wykres, prawa kolumna, nawigacja

**Files:** Create `month-view.tsx`, `readouts.tsx`, `daily-chart.tsx`, `month-side.tsx`, `month-view.test.tsx`, `src/app/(app)/pieniadze/page.tsx`, `src/app/(app)/pieniadze/subskrypcje/page.tsx`; Modify `nav-items.ts`, `app-sidebar.tsx`, `load-sidebar.ts`, `not-found-search.tsx`, `search/actions.ts`, `search/context-actions.ts`, `today/side-cards.tsx`, `strony/[id]/page.tsx`, `onboarding/live-preview.tsx`, `onboarding/steps/step-modules.tsx`, `settings/calendar-card.tsx` i ich testy; `src/app/(app)/subskrypcje/page.tsx` → `redirect("/pieniadze/subskrypcje")`.

**Consumes:** `MoneyData`, `monthStats`, `monthReadout`. **Produces:** `MonthView({ data }: { data: MoneyData })`, `MoneyReadouts({ items, label })`, `ViewSwitch({ active: "miesiac" | "subskrypcje" })`.

- [ ] Klucz nawigacji `subskrypcje` → `pieniadze` („Pieniądze”, `/pieniadze`, ikona `Wallet`), licznik bez zmian. W Ctrl K wpis modułu to „Pieniądze”, a pojedyncze subskrypcje prowadzą do `/pieniadze/subskrypcje`. Pod tym adresem do Task 9 stoi dotychczasowy `SubscriptionsView`, żeby każdy commit działał.
- [ ] Nagłówek, strzałki miesięcy z „Bieżący” (linki `?miesiac=`, zablokowane na krańcach z podpisami z makiety), odczyt, panel 02 (bilans, pasek, tempo, słupki z dymkiem, linia limitu), 05 (najbliższe albo opłacone), 06, 07 (konta, archiwum z „Przywróć”, „Ustaw saldo”), ostrzeżenie o limicie. „Dodaj transakcję”, „Importuj wyciąg” i otwieranie kont dochodzą w Task 7, 8 i 11; do tego czasu tych przycisków nie ma.
- [ ] Testy: `"strzałka w przód jest zablokowana w bieżącym miesiącu"`, `"zamknięty miesiąc pokazuje opłacone płatności zamiast najbliższych"`, `"bez limitów nie ma linii limitu ani tempa"`.
- [ ] Zrzuty listopad i październik, 1440 i 1920 px. Commit `feat(pieniadze): ekran miesiąca i nawigacja`.

### Task 6: Budżety kategorii i transakcje

**Files:** Create `budgets.tsx`, `transactions-table.tsx`; Modify `month-view.tsx`, `month-view.test.tsx`.

**Consumes:** `saveLimit`, `undoLimit`, `deleteTransactions`, `restoreTransactions`, `duplicateTransaction`. **Produces:** `Budgets({ …, onEditCategory?(c), onAddCategory?() })`, `TransactionsTable({ …, onEdit?(tx), highlightId })`; bez podanej funkcji przycisk się nie pokazuje.

- [ ] Panel 03: klik w nazwę filtruje (drugi klik i „Pokaż wszystkie” zdejmują), „Stałe płatności” prowadzą do subskrypcji, okienko limitu z walidacją od 10 zł, Enter i „Cofnij”; w zamkniętym miesiącu limit tylko do odczytu, a puste kategorie bez limitu ukryte.
- [ ] Panel 04: zakładki, szukanie, 8 wierszy i „Pokaż wszystkie (n)”, suma widocznych bez przelewów i korekt, odznaka „subskrypcja” (`renewal`), menu Edytuj / Duplikuj na dziś / Usuń (korekta tylko Usuń), podświetlenie nowego wiersza, pusty stan. Zmiana miesiąca czyści filtry.
- [ ] Testy: `"klik w kategorię filtruje, drugi zdejmuje"`, `"w starszym miesiącu limitu nie da się kliknąć"`, `"Usuń i Cofnij wołają delete i restore tego samego id"`, `"korekty nie da się edytować"`. Zrzuty. Commit `feat(pieniadze): budżety i tabela transakcji`.

### Task 7: Okno transakcji

**Files:** Create `transaction-dialog.tsx`, `transaction-dialog.test.tsx`; Modify `month-view.tsx`.

**Produces:** `TransactionDialog({ data, edit?: Tx, categoryId?: string, onClose, onSaved(id: string), onNewCategory?() })`.

- [ ] Cztery rodzaje z makiety („Przelew” tylko przy dwóch aktywnych kontach; przy edycji Wydatek | Przychód, a przelew bez przełącznika), `DateField` (najpóźniej dziś; dostaje `max?: IsoDate`; skróty Dziś / Wczoraj, w starszym miesiącu jego ostatni i pierwszy dzień), konta jako chipy, podgląd budżetu na żywo dla miesiąca z wybranej daty (z `totals`, bez edytowanego wpisu), podgląd obu sald przy przelewie, uwaga „Sprzed salda startowego…”. „Stała płatność” zapisuje `addSubscription` (rodzaj „Inne”, przypomnienie włączone).
- [ ] Testy: `"pusta kwota i opis pokazują błędy, nic nie zapisują"`, `"dwa szybkie kliknięcia zapisują raz"`, `"podgląd: 64,90 do Jedzenia → 437 zł z 1 000 zł, zostanie 563,20"`, `"konto docelowe nigdy nie jest tym samym, co źródłowe"`, `"Cofnij po edycji wysyła poprzednie wartości"`. Zrzuty `CMMoneyAdd`, `CMMoneyTransfer`. Commit `feat(pieniadze): okno transakcji i przelewu`.

### Task 8: Okna konta i kategorii

**Files:** Create `account-dialog.tsx`, `category-dialog.tsx`, `account-category-dialogs.test.tsx`; Modify `month-view.tsx`, `transaction-dialog.tsx`.

**Produces:** `AccountDialog({ data, account?: Account, onClose })`, `CategoryDialog({ data, category?: Category, onClose, onSaved?(id: string) })`.

- [ ] Konto wg `CMMoneyAccount`: „Saldo teraz” z podpisem różnicy albo „Saldo” i „Stan na dzień” (najpóźniej dziś), przełącznik zablokowany na koncie domyślnym, „Archiwizuj” / „Usuń konto” (brak przy ostatnim aktywnym).
- [ ] Kategoria wg `CMMoneyCategory`: 12 kolorów z wyblakłymi zajętymi, limit, nazwy stałych zablokowane, usuwanie z wyborem „Przenieś do” (kategoria bez transakcji w żadnym miesiącu znika od razu). „+ Nowa” z okna transakcji otwiera je nad nim i po zapisie wybiera nową kategorię; Esc zamyka tylko górne okno, a wpisane dane transakcji zostają.
- [ ] Testy: `"zmiana salda 412,65 → 400 pokazuje różnicę −12,65"`, `"nowe konto bez salda zapisuje null"`, `"kategoria z transakcjami pyta, dokąd je przenieść"`, `"nowa kategoria z okna transakcji zostaje wybrana, a kwota nie znika"`. Zrzuty. Commit `feat(pieniadze): konta i kategorie`.

### Task 9: Ekran subskrypcji

**Files:** Create `subs-view.tsx`, `subs-list.tsx`, `subs-side.tsx`, `subs-view.test.tsx`; Modify `src/app/(app)/pieniadze/subskrypcje/page.tsx`.

**Produces:** `SubsView({ data, initialView }: { data: MoneyData; initialView: "tabela" | "karty" })`, `SubsList({ …, menu(sub): ReactNode })`.

- [ ] Odczyt, panel 02 „Rodzaj” (klik filtruje), lista 03: zakładki z licznikami, szukanie, filtr „Rodzaj” z polami wyboru, tabela z sortowaniem i karty w grupach, stopka z sumą. Wybór Tabela | Karty w `?widok=karty`. Subskrypcja bez ceny albo daty ma „—” i sortuje się na końcu.
- [ ] Menu wiersza: Wstrzymaj / Wznów, „Nie pokazuj w kalendarzu” / „Pokazuj w kalendarzu”, Usuń z oknem i „Wstrzymaj” w środku; wszystko z „Cofnij”. „Edytuj” i „Dodaj subskrypcję” dochodzą w Task 10.
- [ ] Prawa kolumna: 30 dni, przełącznik Kalendarza (`saveCalendarSettings({ showRenewals })`), kartka na Dziś (`setTodayRenewals`), wniosek o chmurach (co najmniej dwie aktywne w „Chmura”; wstrzymuje tańszą; inaczej karty nie ma).
- [ ] Testy: `"filtr rodzaju i zakładka łączą się"`, `"sortowanie po cenie, bez ceny na końcu"`, `"jedna chmura: nie ma wniosku"`, `"suma w stopce liczy tylko aktywne z pokazanych"`, `"Wstrzymaj w oknie usuwania nie usuwa"`. Zrzuty `CMMoneySubs`, `CMMoneySubsCards`. Task 10 idzie zaraz po tym, bo między nimi nie da się dodać subskrypcji z tego ekranu. Commit `feat(pieniadze): ekran subskrypcji`.

### Task 10: Okno subskrypcji, import CSV i koniec starego modułu

**Files:** Create `subscription-dialog.tsx`, `subscription-dialog.test.tsx`; Modify `subs-view.tsx`, `pages/table/csv-import-dialog.tsx` (+ test), `pages/table/page-table.tsx`; Delete `src/features/subscriptions/*` i `pages/table/subscription-cards.*`, jeśli nikt ich już nie używa.

**Produces:** `SubscriptionDialog({ data, edit?: Subscription, onClose })`.

- [ ] Okno wg `CMMoneySubsAdd`: inicjały na żywo, skróty Jutro / Za tydzień / Za miesiąc, rodzaj, konto, przypomnienie, podsumowanie miesięcznie / rocznie / wszystkie. „Cofnij” po dodaniu i edycji.
- [ ] „Importuj z CSV”: `CsvImportDialog` zyskuje `allowNewFields?: boolean` (domyślnie `true`); Pieniądze podają `false`, a kolumny bez dopasowania są „Nie importuj”. Przed importem `syncRenewals`. Dotychczasowe użycia bez zmian.
- [ ] Testy: `"edycja pokazuje następne odnowienie i bez zmian go nie wysyła"`, `"data dziś i wcześniejsza odrzucona"`, `"import bez nowych pól nie proponuje tworzenia kolumn"`. Zrzut. `grep -rn "features/subscriptions" src` bez wyników. Commit `feat(pieniadze): okno subskrypcji, koniec starego modułu`.

### Task 11: Import wyciągu

**Files:** Create `statement.ts`, `statement.test.ts`, `import-actions.ts`, `import-actions.test.ts`, `import-dialog.tsx`, `import-dialog.test.tsx`; Modify `month-view.tsx`.

**Produces:**

```ts
export function decodeStatement(bytes: ArrayBuffer): string;               // UTF-8 ścisłe, inaczej windows-1250
export type Statement = { header: string[]; rows: string[][]; guess: { date: number; description: number; amount: number } };
export function readStatement(text: string): Statement | null;             // nagłówek = pierwszy wiersz z ≥ 3 polami i nazwą daty oraz kwoty; null = nie rozpoznano tabeli
export function parseStatementDate(s: string): IsoDate | null;             // RRRR-MM-DD, DD.MM.RRRR, DD-MM-RRRR, DD/MM/RRRR, także z godziną
export type ImportRow = { date: IsoDate; description: string; amount: number /* ze znakiem */; key: string };
export type ImportState = "new" | "duplicate" | "renewal" | "transfer";
export type KnownTx = { kind: Tx["kind"]; date: IsoDate; amount: number; description: string; accountId: string; toAccountId: string | null; renewal: boolean; importKey: string | null; categoryId: string | null; deleted: boolean };
export function matchRows(rows: ImportRow[], known: KnownTx[], accountId: string): { state: ImportState; otherAccountId?: string; categoryId: string | null }[];
// import-actions.ts
export async function loadKnown(from: IsoDate, to: IsoDate): Promise<{ ok: true; known: KnownTx[] } | { ok: false; message: string }>;
export async function importStatement(accountId: string, rows: (ImportRow & { categoryId: string | null; transferAccountId: string | null })[]): Promise<ActionResult & { importId?: string; count?: number }>;
export async function undoImport(importId: string): Promise<ActionResult>;
```

- [ ] `key` = `data|grosze|opis` z pliku, znormalizowany (małe litery, pojedyncze spacje). Powtórzenia liczone z krotnościami: każdy znany wpis zużywa jeden wiersz. Wpisy z `importKey` (także usunięte) porównujemy po kluczu i koncie, ręczne po koncie, dacie, kwocie i opisie. Odnowienie i przelew: ta sama kwota, do 3 dni; odnowienie z dowolnego konta, przelew z kontem po dowolnej stronie; jedno odnowienie zużywa jeden wiersz. `loadKnown` czyta zakres pliku ± 3 dni i ostatnie kategorie dla opisów.
- [ ] Zapis: do 2000 wierszy, jeden `insert`, wspólny `import_id`. Minus = wydatek, plus = przychód, oznaczony przelew = `transfer` w stronę zgodną ze znakiem. Serwer sprawdza daty, kwoty i konta od nowa. `undoImport` usuwa na stałe, żeby ten sam plik dało się wczytać ponownie.
- [ ] Okno w trzech krokach (układ jak `CsvImportDialog`, wygląd `SportDialog wide`): Plik → Konto i kolumny → Podgląd (pole wyboru, data, opis, kategoria albo „Przelew na/z konta…”, kwota, powód odznaczenia; pominięte osobno z powodem; saldo po imporcie). Toast „Zaimportowano n transakcji” z „Cofnij” i „Popraw saldo” (otwiera okno konta), potem przejście do miesiąca najnowszego wiersza.
- [ ] Testy: `"Windows-1250: Żabka, Łódź"`, `"−1 234,56 z twardą spacją"`, `"pięć linii opisu nad tabelą"`, `"dwie takie same kawy wchodzą obie, a przy drugim imporcie żadna"`, `"zmieniony opis po imporcie dalej jest powtórzeniem"`, `"usunięta po imporcie nie wraca"`, `"Netflix z innego konta dzień później to odnowienie"`, `"−300 przy zapisanym przelewie to przelew"`, `"kolumna salda nie jest brana za kwotę"`. Commit `feat(pieniadze): import wyciągu`.

### Task 12: e2e, porównanie z makietami, dokumenty

**Files:** Create `e2e/money.spec.ts`; Modify `e2e/helpers/{strony,kalendarz}.ts`, `e2e/{calendar,onboarding,pages,settings,shell,search,visual}.spec.ts` (tam, gdzie używają Subskrypcji), `calendar/renewal-popover.tsx` (+ test), `docs/superpowers/*`.

- [ ] Dymek odnowienia: „Odnowienia pochodzą z modułu Pieniądze — w kalendarzu tylko je widać.”, przycisk „Otwórz w Subskrypcjach” → `/pieniadze/subskrypcje`.
- [ ] e2e: `"wydatek zmienia Zostało do wydania, Cofnij je przywraca"` i `"odnowienie z dziś jest transakcją z odznaką subskrypcja i nie dubluje się po odświeżeniu"`; zapisy czekają przez `poZapisie` / `akcjaZapisu`. `pages.spec.ts:312` przechodzi na niesystemową stronę z szablonu (`zasiejStrone`), zrzut Subskrypcji w `visual.spec.ts` na nowy ekran.
- [ ] `grep -rnE "/subskrypcje|Subskrypcje" src e2e`: zostają tylko szablon strony, rodzaje powiadomień i nowe adresy.
- [ ] Wszystkie 9 makiet obok ekranów w 1440 px i oba ekrany w 1920 px; różnice poprawione albo zapisane w „Do decyzji”.
- [ ] Przegląd całej gałęzi, dziennik z „Do decyzji” i kosztem pomyłki, `stan-projektu.md`, `odlozone.md`. PR gotowy do przeglądu, CI zielone. Mejson dostaje polecenia migracji. **Nie scalać** bez „scal do main”.
