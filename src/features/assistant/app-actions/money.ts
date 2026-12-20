// Money for the agent: entries, categories with limits, accounts and subscriptions. Only records, nothing is ever paid.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { plain } from "@/features/food/library";
import { addTransaction, deleteCategory, deleteTransactions, removeAccount, saveAccount, saveCategory, unarchiveAccount, updateTransaction, type TxInput } from "@/features/money/actions";
import { CURRENCY_SYMBOLS, formatMoney, limitOn, toCents, type Account } from "@/features/money/model";
import { addSubscription, deleteSubscription, setSubscriptionActive, undoAddSubscription, updateSubscription, type SubInput } from "@/features/money/subscription-actions";
import { loadSubscriptions, subscriptionFields, type Subscription } from "@/features/money/subscriptions";
import { plPlural } from "@/features/sport/model";
import { dayText, Refusal } from "../changes/planned-change";
import { clean } from "../context/facts";
import { action, byRef, hasRef, refOf, refSchema, type AppModule, type Env, type Part } from "./core";
import { pick } from "./pick";

const date = isoDateSchema;
const word = z.string().trim().min(1).max(200);
const amount = z.number().max(9_999_999);
const link = { href: "/pieniadze", label: "Pokaż w Pieniądzach" };
const subsLink = { href: "/pieniadze/subskrypcje", label: "Pokaż subskrypcje" };
const ACCOUNT_KIND: Record<string, string> = { own: "konto osobiste", card: "karta", cash: "gotówka", savings: "oszczędności" };
const TX_KIND: Record<string, string> = { expense: "wydatek", income: "przychód", transfer: "przelew między kontami", correction: "korekta salda" };
// The colors of schemas.ts, named as on the screen
const COLORS = [
  ["zielony", "#3f7350"], ["granatowy", "#2643a8"], ["morski", "#0e7490"], ["niebieski", "#6366f1"], ["fioletowy", "#7c3aed"], ["malinowy", "#be185d"],
  ["ceglany", "#c2410c"], ["pomarańczowy", "#b45309"], ["złoty", "#a16207"], ["oliwkowy", "#4d7c0f"], ["grafitowy", "#475569"], ["szary", "#71717a"],
] as const;
const COLOR_NAMES = COLORS.map(([name]) => name);
// Their ids go into the stored change, which has a size limit
const MAX_MOVED = 300;

// Names and descriptions from a bank statement can hold an account number, which never leaves the app
const label = (text: string) => clean(text.replace(/\d(?:[ -]?\d){9,}/g, "…"));

const read = <T>({ data, error }: { data: T | null; error: { code?: string } | null }, what: string): T => {
  if (error || data === null) throw new Error(`Assistant action: ${what} ${error?.code}`);
  return data;
};
// Without loadMoney, which also saves renewals: a plan writes nothing
async function load({ supabase, userId, clock }: Env) {
  const [profile, settings, accounts, categories, limits] = await Promise.all([
    supabase.from("profiles").select("currency").eq("user_id", userId).maybeSingle(),
    supabase.from("money_settings").select("default_account_id").eq("user_id", userId).maybeSingle(),
    supabase.from("money_accounts").select("id, name, kind, bank, start_amount, archived_at").eq("user_id", userId).is("deleted_at", null).order("position", { ascending: true }),
    supabase.from("money_categories").select("id, name, color, system_key").eq("user_id", userId).is("deleted_at", null).order("position", { ascending: true }),
    // The newest first, because only the last entry of a category counts
    supabase.from("money_limits").select("category_id, month, amount").eq("user_id", userId).lte("month", clock.today).order("month", { ascending: false }),
  ]);
  if (profile.error || settings.error) throw new Error("Assistant action: money settings");
  const currency = CURRENCY_SYMBOLS[profile.data?.currency ?? "PLN"] ?? "zł";
  const limitRows = read(limits, "limits").map((l) => ({ categoryId: l.category_id, month: l.month.slice(0, 7), amount: l.amount === null ? null : toCents(l.amount) }));
  return {
    defaultAccountId: settings.data?.default_account_id ?? null,
    accounts: read(accounts, "accounts"),
    categories: read(categories, "categories"),
    limitOf: (id: string) => limitOn(limitRows, id, clock.today.slice(0, 7)),
    money: (cents: number) => formatMoney(cents, currency, cents % 100 ? 2 : 0).replace(/\u00a0/g, " "),
  };
}
type Data = Awaited<ReturnType<typeof load>>;
const activeAccounts = (data: Data) => data.accounts.filter((a) => a.archived_at === null);
const nameIn = (list: { id: string; name: string }[], id: string | null) => {
  const found = list.find((x) => x.id === id);
  return found ? label(found.name) : null;
};
const joined = (parts: (string | false | null | undefined)[], separator = " · ") => parts.filter(Boolean).join(separator);

const txText = (t: TxInput, data: Data, today: IsoDate) =>
  joined([TX_KIND[t.kind], data.money(t.amount), nameIn(data.categories, t.categoryId), dayText(t.date, today), joined([nameIn(data.accounts, t.accountId), nameIn(data.accounts, t.toAccountId)], " → ")]);

const saveTransaction = action({
  signature:
    'save_transaction { id?: "#…", kind?: expense|income|transfer (domyślnie expense), amount?: kwota, np. 24.5, name?: opis, np. nazwa sklepu, date?: "RRRR-MM-DD" (domyślnie dziś), category?: nazwa albo "#…" (tylko wydatek), account?: nazwa albo "#…" (domyślnie konto domyślne), to_account?: konto docelowe przelewu, trip?: nazwa wyjazdu (wydatek w kategorii Podróże), other_income?: true|false } wpisuje wydatek, przychód albo przelew między własnymi kontami, z id zmienia istniejący wpis. Nowy wymaga amount i name, a wydatek też category. Kilka wpisów to kilka akcji. To tylko zapis, niczego nie płaci',
  schema: z.object({
    id: refSchema.nullish(),
    kind: z.enum(["expense", "income", "transfer"]).nullish(),
    amount: amount.min(0.01, "Kwota musi być większa od zera.").nullish(),
    name: z.string().trim().max(200).nullish(),
    date: date.nullish(),
    category: word.nullish(),
    account: word.nullish(),
    to_account: word.nullish(),
    trip: word.nullish(),
    other_income: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const { today } = env.clock;
    const [data, found] = await Promise.all([load(env), input.id ? byRef(env, "money_transactions", input.id, "wpis") : null]);
    if (found?.kind === "correction") throw new Refusal("Korekty salda nie można zmienić. Saldo ustawia save_account.");
    if (found?.outside) throw new Refusal("Ten wydatek należy do wyjazdu poza Pieniędzmi. Zmienia się go w Podróżach.");
    // The database would not let it back in
    if (found && found.amount < 0 && found.trip_id === null) throw new Refusal("Zwrot po usuniętym wyjeździe zmienia się w Pieniądzach.");
    const before: TxInput | null = found && {
      kind: found.kind as TxInput["kind"], amount: toCents(found.amount), date: found.date, description: found.description, categoryId: found.category_id,
      incomeOther: found.income_other, accountId: found.account_id, toAccountId: found.to_account_id, tripId: found.trip_id,
    };
    const kind = input.kind ?? before?.kind ?? "expense";
    if (!before && !input.amount) throw new Refusal("Podaj amount.");
    // A refund of a trip stays a refund
    const cents = input.amount ? Math.round(input.amount * 100) * (before && before.amount < 0 ? -1 : 1) : before!.amount;
    const description = input.name ?? before?.description ?? "";
    if (kind !== "transfer" && !description) throw new Refusal("Podaj name, krótki opis wpisu.");
    const on = (input.date ?? before?.date ?? today) as IsoDate;
    if (on > today) throw new Refusal("Wpis nie może mieć daty z przyszłości.");
    if (kind !== "expense" && (input.category || input.trip)) throw new Refusal("Kategorię i wyjazd ma tylko wydatek.");
    if (kind !== "transfer" && input.to_account) throw new Refusal("Konto docelowe ma tylko transfer.");

    const accountId = input.account ? pick(activeAccounts(data), input.account, "Konta", label).id : (before?.accountId ?? data.defaultAccountId);
    if (!accountId) throw new Refusal("Podaj account.");
    const toAccountId = kind !== "transfer" ? null : input.to_account ? pick(activeAccounts(data), input.to_account, "Konta", label).id : (before?.toAccountId ?? null);
    if (kind === "transfer" && (toAccountId === null || toAccountId === accountId)) throw new Refusal("Przelew wymaga dwóch różnych kont: account i to_account.");

    const travel = data.categories.find((c) => c.system_key === "trip");
    const categoryId = kind !== "expense" ? null : input.category ? pick(data.categories, input.category, "Kategorie", label).id : input.trip ? (travel?.id ?? null) : (before?.categoryId ?? null);
    if (kind === "expense" && categoryId === null) throw new Refusal(`Podaj category. Kategorie: ${data.categories.map((c) => `„${label(c.name)}”`).join(", ")}.`);
    if (input.trip && categoryId !== travel?.id) throw new Refusal("Wydatek wyjazdu ma kategorię Podróże.");
    let tripId = categoryId !== null && categoryId === travel?.id ? (before?.tripId ?? null) : null;
    if (input.trip) {
      const trips = read(await env.supabase.from("trips").select("id, title").eq("user_id", env.userId).eq("in_money", true).is("deleted_at", null).order("start_date", { ascending: false }), "trips");
      tripId = pick(trips.map((t) => ({ id: t.id, name: t.title })), input.trip, "Wyjazdy").id;
    }
    const tx: TxInput = { kind, amount: cents, date: on, description, categoryId, incomeOther: kind === "income" && (input.other_income ?? before?.incomeOther ?? false), accountId, toAccountId, tripId };
    return {
      input: { id: found?.id ?? null, tx },
      name: description ? label(description) : "Przelew",
      before: before ? txText(before, data, today) : "",
      after: txText(tx, data, today),
      title: before ? "Wpis zmieniony" : "Wpis dodany",
      openTitle: before ? "Zmienić wpis?" : "Dodać wpis?",
      link,
    };
  },
  scope: ({ id }, made) => [{ table: "money_transactions", column: "id", values: [id ?? made] }],
  run: ({ id, tx }) => (id === null ? addTransaction(tx) : updateTransaction(id, tx)),
});

const deleteTransaction = action({
  signature: 'delete_transaction { ids: ["#…"] } usuwa wpisy (najwyżej 50 naraz), trafiają do Kosza',
  schema: z.object({ ids: z.array(refSchema).min(1).max(50) }),
  isRemoval: true,
  async plan({ ids }, env) {
    const [data, rows] = await Promise.all([load(env), Promise.all([...new Set(ids)].map((id) => byRef(env, "money_transactions", id, "wpis")))]);
    if (rows.some((r) => r.outside)) throw new Refusal("Wydatek wyjazdu poza Pieniędzmi usuwa się w Podróżach.");
    if (rows.some((r) => r.kind === "expense" && r.amount < 0 && r.trip_id === null)) throw new Refusal("Zwrot po usuniętym wyjeździe usuwa się w Pieniądzach.");
    const nameOf = (r: (typeof rows)[number]) => (r.description ? label(r.description) : TX_KIND[r.kind]);
    const isOne = rows.length === 1;
    return {
      input: { ids: rows.map((r) => r.id) },
      name: isOne ? nameOf(rows[0]) : plPlural(rows.length, "wpis", "wpisy", "wpisów"),
      before: rows.map((r) => `${isOne ? "" : `${nameOf(r)} `}${data.money(toCents(r.amount))}, ${dayText(r.date, env.clock.today)}`).join("; "),
      title: isOne ? "Wpis usunięty" : "Wpisy usunięte",
      openTitle: isOne ? "Usunąć wpis?" : "Usunąć wpisy?",
      link,
    };
  },
  scope: ({ ids }) => [{ table: "money_transactions", column: "id", values: ids }],
  run: ({ ids }) => deleteTransactions(ids),
});

const limitText = (cents: number | null, data: Data) => (cents === null ? "bez limitu" : `limit ${data.money(cents)}`);

const saveCategoryAction = action({
  signature: `save_category { id?: "#…", name?: tekst, limit?: kwota na miesiąc od 10 albo 0 = bez limitu, color?: ${COLOR_NAMES.join("|")} } dodaje kategorię wydatków albo zmienia istniejącą. Limit obowiązuje od tego miesiąca`,
  schema: z.object({
    id: refSchema.nullish(),
    name: z.string().trim().min(1).max(40).nullish(),
    limit: amount.min(0).refine((n) => n === 0 || n >= 10, "Limit to co najmniej 10 albo 0.").nullish(),
    color: z.enum(COLOR_NAMES).nullish(),
  }),
  async plan(input, env) {
    const data = await load(env);
    const found = input.id ? data.categories.find((c) => hasRef(c.id, input.id!)) : undefined;
    if (input.id && !found) throw new Refusal(`Nie ma takiej kategorii: ${input.id}.`);
    const name = input.name ?? found?.name;
    if (!name) throw new Refusal("Nowa kategoria potrzebuje name.");
    if (found?.system_key && name !== found.name) throw new Refusal(`Nazwy kategorii „${label(found.name)}” nie można zmienić.`);
    if (data.categories.some((c) => c.id !== found?.id && plain(c.name) === plain(name))) throw new Refusal(`Kategoria „${label(name)}” już jest.`);
    if (found?.system_key === "trip" && input.limit) throw new Refusal("Podróże mają budżet wyjazdu zamiast limitu miesiąca.");
    const limitBefore = found ? data.limitOf(found.id) : null;
    const limit = input.limit == null ? limitBefore : input.limit === 0 ? null : Math.round(input.limit * 100);
    const color = COLORS.find(([x]) => x === input.color)?.[1] ?? found?.color ?? COLORS.find(([, hex]) => !data.categories.some((c) => c.color === hex))?.[1] ?? "#475569";
    return {
      input: { id: found?.id ?? null, name, color, limit },
      name: label(name),
      before: found ? joined([found.name !== name && label(found.name), limitText(limitBefore, data)]) : "",
      after: joined([limitText(limit, data), input.color && `kolor ${input.color}`]),
      title: found ? "Kategoria zmieniona" : "Kategoria dodana",
      openTitle: found ? "Zmienić kategorię?" : "Dodać kategorię?",
      link,
    };
  },
  scope: ({ id }, made) => [
    { table: "money_categories", column: "id", values: [id ?? made] },
    // A new one takes the place of "Inne", which moves by one
    ...(id === null ? [{ table: "money_categories", column: "system_key", values: ["other"] } satisfies Part] : []),
    { table: "money_limits", column: "category_id", values: [id ?? made], key: ["category_id", "month"] },
  ],
  run: ({ id, ...c }) => saveCategory({ ...c, ...(id !== null && { id }) }),
});

const deleteCategoryAction = action({
  signature: 'delete_category { id: "#…", to: nazwa albo "#…" kategorii, do której przejdą wpisy } usuwa kategorię wydatków',
  schema: z.object({ id: refSchema, to: word }),
  isRemoval: true,
  async plan({ id, to }, env) {
    const data = await load(env);
    const found = data.categories.find((c) => hasRef(c.id, id));
    if (!found) throw new Refusal(`Nie ma takiej kategorii: ${id}.`);
    if (found.system_key) throw new Refusal(`Kategorii „${label(found.name)}” nie można usunąć.`);
    const target = pick(data.categories.filter((c) => c.id !== found.id && c.system_key !== "fixed" && c.system_key !== "trip"), to, "Wpisy mogą przejść do kategorii", label);
    // Entries in the trash move too
    const moved = read(await env.supabase.from("money_transactions").select("id").eq("user_id", env.userId).eq("category_id", found.id).limit(MAX_MOVED + 1), "transactions");
    if (moved.length > MAX_MOVED) throw new Refusal("Ta kategoria ma za dużo wpisów. Usuwa się ją w Pieniądzach.");
    return {
      input: { id: found.id, to: target.id, moved: moved.map((t) => t.id) },
      name: label(found.name),
      before: moved.length > 0 ? plPlural(moved.length, "wpis", "wpisy", "wpisów") : "bez wpisów",
      after: moved.length > 0 ? `wpisy przejdą do: ${label(target.name)}` : "",
      title: "Kategoria usunięta",
      openTitle: "Usunąć kategorię?",
      link,
    };
  },
  scope: ({ id, moved }) => [
    { table: "money_categories", column: "id", values: [id] },
    { table: "money_transactions", column: "id", values: moved },
  ],
  run: ({ id, to }) => deleteCategory(id, to),
});

// Only when the default account changes: the same row holds the day up to which renewals are saved
const settingsPart = (owner: string | null): Part[] => (owner === null ? [] : [{ table: "money_settings", column: "user_id", values: [owner], key: ["user_id"] }]);

const saveAccountAction = action({
  signature:
    'save_account { id?: "#…", name?: tekst, kind?: own|card|cash|savings (osobiste, karta, gotówka, oszczędności), bank?: nazwa banku, nigdy numer, balance?: saldo na dziś, balance_date?: "RRRR-MM-DD" (dzień pierwszego salda), default?: true } dodaje konto albo zmienia istniejące. Nowe wymaga name i kind. Nowe saldo konta, które już je miało, zapisuje się jako korekta',
  schema: z.object({
    id: refSchema.nullish(),
    name: z.string().trim().min(1).max(60).nullish(),
    kind: z.enum(["own", "card", "cash", "savings"]).nullish(),
    bank: z.string().trim().max(60).nullish(),
    balance: amount.min(-9_999_999).nullish(),
    balance_date: date.nullish(),
    default: z.literal(true).nullish(),
  }),
  async plan(input, env) {
    const { today } = env.clock;
    const data = await load(env);
    const found = input.id ? data.accounts.find((a) => hasRef(a.id, input.id!)) : undefined;
    if (input.id && !found) throw new Refusal(`Nie ma takiego konta: ${input.id}.`);
    const name = input.name ?? found?.name;
    const kind = (input.kind ?? found?.kind) as Account["kind"] | undefined;
    if (!name || !kind) throw new Refusal("Nowe konto potrzebuje name i kind.");
    if (data.accounts.some((a) => a.id !== found?.id && plain(a.name) === plain(name))) throw new Refusal(`Konto „${label(name)}” już jest.`);
    if (input.default && found?.archived_at) throw new Refusal("Konto z archiwum nie może być domyślne. Najpierw restore_account.");
    if (input.balance_date && input.balance == null) throw new Refusal("balance_date podaje się razem z balance.");
    if (input.balance_date && input.balance_date > today) throw new Refusal("Saldo nie może mieć daty z przyszłości.");
    if (input.balance_date && found && found.start_amount !== null) throw new Refusal("To konto ma już pierwsze saldo. Podaj balance bez daty, jako saldo na dziś.");
    const becomesDefault = Boolean(input.default) && (!found || found.id !== data.defaultAccountId);
    const balance = input.balance == null ? null : Math.round(input.balance * 100);
    return {
      input: {
        account: { id: found?.id ?? null, name, kind, bank: input.bank ?? found?.bank ?? "", isDefault: becomesDefault, balance, startDate: (input.balance_date ?? null) as IsoDate | null },
        settingsOf: becomesDefault ? env.userId : null,
      },
      name: label(name),
      before: found ? joined([found.name !== name && label(found.name), ACCOUNT_KIND[found.kind]]) : "",
      after: joined([ACCOUNT_KIND[kind], balance !== null && `saldo ${data.money(balance)}`, becomesDefault && "domyślne"]),
      title: found ? "Konto zmienione" : "Konto dodane",
      openTitle: found ? "Zmienić konto?" : "Dodać konto?",
      link,
    };
  },
  scope: ({ account, settingsOf }, made) => [
    { table: "money_accounts", column: "id", values: [account.id ?? made] },
    ...settingsPart(settingsOf),
    ...(account.id !== null && account.balance !== null ? [{ table: "money_transactions", column: "account_id", values: [account.id], also: { kind: "correction" } } satisfies Part] : []),
  ],
  run: ({ account: { id, ...a } }) => saveAccount({ ...a, ...(id !== null && { id }) }),
});

const deleteAccount = action({
  signature: 'delete_account { id: "#…" } usuwa konto z listy: puste trafia do usuniętych, a z wpisami do archiwum (wpisy zostają)',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const data = await load(env);
    const found = activeAccounts(data).find((a) => hasRef(a.id, id));
    if (!found) throw new Refusal(`Nie ma takiego aktywnego konta: ${id}.`);
    if (activeAccounts(data).length === 1) throw new Refusal("To ostatnie konto, musi zostać.");
    return {
      input: { id: found.id, settingsOf: found.id === data.defaultAccountId ? env.userId : null },
      name: label(found.name),
      before: ACCOUNT_KIND[found.kind],
      title: "Konto usunięte z listy",
      openTitle: "Usunąć konto z listy?",
      link,
    };
  },
  scope: ({ id, settingsOf }) => [{ table: "money_accounts", column: "id", values: [id] }, ...settingsPart(settingsOf)],
  run: ({ id }) => removeAccount(id),
});

const restoreAccount = action({
  signature: 'restore_account { id: "#…" } przywraca konto z archiwum',
  schema: z.object({ id: refSchema }),
  async plan({ id }, env) {
    const found = (await load(env)).accounts.find((a) => a.archived_at !== null && hasRef(a.id, id));
    if (!found) throw new Refusal(`Nie ma takiego konta w archiwum: ${id}.`);
    return { input: { id: found.id }, name: label(found.name), before: "w archiwum", after: "aktywne", title: "Konto przywrócone", openTitle: "Przywrócić konto?", link };
  },
  scope: ({ id }) => [{ table: "money_accounts", column: "id", values: [id] }],
  run: ({ id }) => unarchiveAccount(id),
});

async function loadSubs({ supabase, userId, clock }: Env) {
  // The time zone concerns only createdOn, which is not used here
  const data = await loadSubscriptions(supabase, userId, clock.today, "UTC");
  const options = data ? (subscriptionFields(data.fields).categoryField?.config.options ?? []) : [];
  return { subs: data?.subs ?? [], kinds: options.map((o) => ({ id: o.id, name: o.label })) };
}
function subWith(subs: Subscription[], ref: string): Subscription {
  const found = subs.find((s) => hasRef(s.rowId, ref));
  if (!found) throw new Refusal(`Nie ma takiej subskrypcji: ${ref}. Numery są w wyniku read.`);
  return found;
}
const CYCLE = { month: "co miesiąc", year: "co rok" };
const subText = (s: Pick<Subscription, "price" | "cycle" | "next" | "active">, data: Data) =>
  joined([s.price === null ? "bez ceny" : `${data.money(s.price)} ${CYCLE[s.cycle]}`, s.next && `odnowienie ${s.next}`, !s.active && "wstrzymana"], ", ");
const subParts = (id: string | undefined): Part[] => [
  { table: "page_rows", column: "id", values: [id] },
  { table: "money_subscriptions", column: "row_id", values: [id], key: ["row_id"] },
];

const saveSubscription = action({
  signature:
    'save_subscription { id?: "#…", name?: tekst, price?: kwota, cycle?: month|year (domyślnie month), next?: "RRRR-MM-DD" (najbliższe odnowienie, od jutra), kind?: rodzaj, np. "Rozrywka", account?: nazwa albo "#…", remind?: true|false, active?: true|false (false = wstrzymana) } dodaje subskrypcję albo zmienia istniejącą. Nowa wymaga name, price i next. Odnowienia zapisują się w Pieniądzach same, bez osobnej akcji',
  schema: z.object({
    id: refSchema.nullish(),
    name: word.nullish(),
    price: amount.min(0.01, "Cena musi być większa od zera.").nullish(),
    cycle: z.enum(["month", "year"]).nullish(),
    next: date.nullish(),
    kind: word.nullish(),
    account: word.nullish(),
    remind: z.boolean().nullish(),
    active: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const [data, { subs, kinds }] = await Promise.all([load(env), loadSubs(env)]);
    const found = input.id ? subWith(subs, input.id) : null;
    const name = input.name ?? found?.name;
    const price = input.price ? Math.round(input.price * 100) : (found?.price ?? null);
    const next = (input.next ?? found?.next ?? null) as IsoDate | null;
    const cycle = input.cycle ?? found?.cycle ?? "month";
    const isActive = input.active ?? found?.active ?? true;
    if (input.next && input.next !== found?.next && input.next <= env.clock.today) throw new Refusal("next to data od jutra.");
    const isEdited = [input.name, input.price, input.cycle, input.next, input.kind, input.account, input.remind].some((x) => x != null);
    let sub: SubInput | null = null;
    if (!found || isEdited) {
      if (!name || price === null || next === null) throw new Refusal("Subskrypcja potrzebuje name, price i next.");
      sub = {
        name, price, cycle, next,
        kindId: input.kind ? pick(kinds, input.kind, "Rodzaje").id : (found?.kind.id ?? null),
        remind: input.remind ?? found?.remind ?? true,
        accountId: input.account ? pick(activeAccounts(data), input.account, "Konta", label).id : (found?.accountId ?? null),
      };
    }
    const active = isActive === (found?.active ?? true) ? null : isActive;
    if (!sub && active === null) throw new Refusal("Tak już jest.");
    return {
      input: { id: found?.rowId ?? null, sub, active },
      name: label(name!),
      before: found ? joined([found.name !== name && label(found.name), subText(found, data)]) : "",
      after: joined([
        subText({ price, cycle, next, active: isActive }, data),
        input.kind && kinds.find((k) => k.id === sub?.kindId)?.name,
        input.account && nameIn(data.accounts, sub?.accountId ?? null),
        input.remind != null && (input.remind ? "z przypomnieniem" : "bez przypomnienia"),
      ]),
      title: found ? "Subskrypcja zmieniona" : "Subskrypcja dodana",
      openTitle: found ? "Zmienić subskrypcję?" : "Dodać subskrypcję?",
      link: subsLink,
    };
  },
  scope: ({ id }, made) => [
    ...subParts(id ?? made),
    // Renewals of a new one go with it. Those of an old one stay: run() first saves the overdue ones, and an undo would
    // lose them for good.
    ...(id === null ? [{ table: "money_transactions", column: "subscription_row_id", values: [made] } satisfies Part] : []),
  ],
  async run({ id, sub, active }) {
    let rowId = id;
    if (sub) {
      const saved = rowId === null ? await addSubscription(sub) : await updateSubscription(rowId, sub);
      if (!saved.ok) return saved;
      if (rowId === null && "id" in saved) rowId = saved.id ?? null;
    }
    if (rowId === null) return { ok: false };
    if (active !== null) {
      const set = await setSubscriptionActive(rowId, active);
      if (!set.ok) {
        // Of an old one the rows go back by themselves
        if (id === null) await undoAddSubscription(rowId);
        return set;
      }
    }
    return { ok: true, id: rowId };
  },
});

const deleteSubscriptionAction = action({
  signature: 'delete_subscription { id: "#…" } usuwa subskrypcję z aplikacji (trafia do Kosza, dawne wpisy zostają). Nie wypowiada jej u dostawcy',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const [data, { subs }] = await Promise.all([load(env), loadSubs(env)]);
    const found = subWith(subs, id);
    return { input: { id: found.rowId }, name: label(found.name), before: subText(found, data), title: "Subskrypcja usunięta", openTitle: "Usunąć subskrypcję?", link: subsLink };
  },
  scope: ({ id }) => subParts(id),
  run: ({ id }) => deleteSubscription(id),
});

const DAYS_BACK = 14;
const MAX_RECENT = 25;
const MAX_FOUND = 100;

export const money: AppModule = {
  actions: {
    save_transaction: saveTransaction,
    delete_transaction: deleteTransaction,
    save_category: saveCategoryAction,
    delete_category: deleteCategoryAction,
    save_account: saveAccountAction,
    delete_account: deleteAccount,
    restore_account: restoreAccount,
    save_subscription: saveSubscription,
    delete_subscription: deleteSubscriptionAction,
  },
  async list(env, { from, to, name }) {
    const { supabase, userId, clock } = env;
    const isFiltered = Boolean(from || to || name);
    const [data, { subs }, rows, balances] = await Promise.all([
      load(env),
      loadSubs(env),
      supabase
        .from("money_transactions")
        .select("id, kind, date, description, amount, category_id, account_id, to_account_id, renewal_date")
        .eq("user_id", userId)
        .eq("outside", false)
        .is("deleted_at", null)
        .gte("date", from ?? (name || to ? "2000-01-01" : addDays(clock.today, -DAYS_BACK)))
        .lte("date", to ?? clock.today)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(isFiltered ? 1000 : MAX_RECENT),
      supabase.rpc("money_balances", { p_at: clock.today }),
    ]);
    if (balances.error) throw new Error(`Assistant action: balances ${balances.error.code}`);
    const wanted = plain(name ?? "");
    const matching = (lines: string[]) => lines.filter((line) => plain(line).includes(wanted));
    const entries = matching(
      read(rows, "transactions").map((t) => {
        const accounts = joined([nameIn(data.accounts, t.account_id), nameIn(data.accounts, t.to_account_id)], " → ");
        return `${refOf(t.id)} ${t.date} ${TX_KIND[t.kind]}${t.description ? ` „${label(t.description)}”` : ""} ${joined([data.money(toCents(t.amount)), nameIn(data.categories, t.category_id), accounts, t.renewal_date && "odnowienie subskrypcji"], ", ")}`;
      }),
    );
    const shown = entries.length > MAX_FOUND ? [...entries.slice(0, MAX_FOUND), `Starszych pasujących wpisów nie ma tu dla długości: ${entries.length - MAX_FOUND}.`] : entries;
    if (isFiltered && !name) return shown;
    return [
      ...shown,
      ...matching([
        ...data.accounts.map((a) => {
          const balance = (balances.data ?? []).find((b) => b.account_id === a.id)?.balance;
          const facts = joined([ACCOUNT_KIND[a.kind], a.id === data.defaultAccountId && "domyślne", a.archived_at && "w archiwum"], ", ");
          return `${refOf(a.id)} konto „${label(a.name)}” (${facts}), ${balance === undefined ? "bez salda" : `saldo ${data.money(toCents(balance))}`}`;
        }),
        ...data.categories.map((c) => {
          const limit = data.limitOf(c.id);
          const text = c.system_key === "trip" ? "budżet jest w wyjeździe" : c.system_key === "fixed" && limit === null ? "limit liczy się sam z odnowień" : limitText(limit, data);
          return `${refOf(c.id)} kategoria wydatków „${label(c.name)}”, ${text}`;
        }),
        ...subs.map((s) => `${refOf(s.rowId)} subskrypcja „${label(s.name)}”: ${joined([subText(s, data), label(s.kind.label), nameIn(data.accounts, s.accountId), !s.remind && "bez przypomnienia"], ", ")}`),
      ]),
    ];
  },
};
