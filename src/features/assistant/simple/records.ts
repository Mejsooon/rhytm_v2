// New entries of Money, Learning and Travel, named by the agent in words: the category, the course and the trip are
// found by their names, and what is not found comes back with the names that are there.
import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { plain } from "@/features/food/library";
import type { LearnData } from "@/features/learn/model";
import { formatMoney, type MoneyData } from "@/features/money/model";
import { daysBetween } from "@/features/projects/model";
import type { TravelData } from "@/features/travel/model";
import { dayText, quoted, Refusal, type CardRow, type Link } from "../changes/planned-change";
import type { RecordOp } from "../changes/records";
import { clean, time } from "../context/facts";
import type { Change } from "./change";

// Only what the changes need is read
export type RecordData = { money: MoneyData | null; learn: LearnData | null; travel: TravelData | null; today: IsoDate };
export const RECORD_MODULES = { add_expense: "money", add_income: "money", add_book: "learn", update_book: "learn", add_term: "learn", add_trip_point: "travel" } as const;
export const RECORD_KINDS = Object.keys(RECORD_MODULES) as (keyof typeof RECORD_MODULES)[];
export type PlannedRecord = { op: RecordOp; title: string; openTitle: string; row: CardRow; link: Link; key: string | null };

const key = (text: string) => plain(text).replace(/[^a-z0-9]+/g, " ").trim();
// The same name, else the only one that contains it
function byName<T>(list: T[], name: string | null | undefined, nameOf: (x: T) => string, what: string): T {
  const wanted = key(name ?? "");
  const found = wanted ? (list.filter((x) => key(nameOf(x)) === wanted)[0] ?? list.filter((x) => key(nameOf(x)).includes(wanted))) : [];
  const one = Array.isArray(found) ? (found.length === 1 ? found[0] : null) : found;
  if (one) return one;
  throw new Refusal(`${name ? `Nie wiadomo, o co chodzi: ${quoted(name)}` : "Brakuje pola in"}. ${what}: ${list.map((x) => quoted(clean(nameOf(x)))).join(", ") || "nie ma żadnych"}.`);
}

const titleOf = ({ title }: Change, max: number) => {
  const text = (title ?? "").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();
  if (!text || text.length > max) throw new Refusal(`Podaj title, najwyżej ${max} znaków.`);
  return text;
};
const dateOf = ({ date }: Change): IsoDate | null => {
  if (!date) return null;
  if (!isoDateSchema.safeParse(date).success) throw new Refusal("Data musi mieć postać RRRR-MM-DD.");
  return date as IsoDate;
};
const startOf = ({ start }: Change): number | null => {
  if (!start) return null;
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(start.trim());
  if (!m) throw new Refusal("Godzina musi mieć postać GG:MM.");
  return Number(m[1]) * 60 + Number(m[2]);
};
const when = (date: IsoDate, startMin: number | null, today: IsoDate) => `${dayText(date, today)}${startMin === null ? "" : ` ${time(startMin)}`}`;
const STATUS = { now: "czytana", want: "do przeczytania", drop: "odłożona" } as const;

export function planRecord(c: Change, data: RecordData): PlannedRecord {
  const { today } = data;
  switch (c.kind as keyof typeof RECORD_MODULES) {
    case "add_expense":
    case "add_income": {
      const money = data.money!;
      const isExpense = c.kind === "add_expense";
      const name = titleOf(c, 200);
      const amount = Math.round((c.amount ?? 0) * 100);
      if (!(amount > 0)) throw new Refusal("Podaj amount, kwotę większą od zera.");
      const date = dateOf(c) ?? today;
      if (date > today) throw new Refusal("Wpis nie może mieć daty z przyszłości.");
      const accounts = money.accounts.filter((a) => !a.archived);
      const account = c.account ? byName(accounts, c.account, (a) => a.name, "Konta") : accounts.find((a) => a.id === money.defaultAccountId);
      if (!account) throw new Refusal("Nie ma aktywnego konta w Pieniądzach.");
      // Expenses of a trip are added in Travel
      const category = isExpense ? byName(money.categories.filter((x) => x.system !== "trip"), c.in, (x) => x.name, "Kategorie") : null;
      return {
        op: { kind: "add_transaction", name, type: isExpense ? "expense" : "income", amount, date, categoryId: category?.id ?? null, accountId: account.id },
        title: isExpense ? "Wydatek dodany" : "Przychód dodany",
        openTitle: isExpense ? "Dodać wydatek?" : "Dodać przychód?",
        row: [clean(name), "", [formatMoney(amount, money.currency, 2), category && clean(category.name), dayText(date, today), clean(account.name)].filter(Boolean).join(" · ")],
        link: { href: "/pieniadze", label: "Pokaż w Pieniądzach" },
        key: null,
      };
    }
    case "add_book": {
      const name = titleOf(c, 200);
      if (data.learn!.books.some((b) => key(b.title) === key(name))) throw new Refusal(`Książka ${quoted(name)} już jest.`);
      const status = c.status === "now" ? "now" : "want";
      return {
        op: { kind: "add_book", name, author: (c.author ?? "").trim(), status, pages: c.pages ?? null },
        title: "Książka dodana", openTitle: "Dodać książkę?", row: [clean(name), "", [c.author && clean(c.author), STATUS[status]].filter(Boolean).join(" · ")],
        link: { href: "/nauka", label: "Pokaż w Nauce" }, key: null,
      };
    }
    case "update_book": {
      const book = byName(data.learn!.books.filter((b) => b.status !== "read"), c.in ?? c.title, (b) => b.title, "Książki");
      const before = { status: book.status as "now" | "want" | "drop", page: book.page };
      const after = { status: c.status ?? (c.page ? "now" : before.status), page: c.status === "want" ? 0 : (c.page ?? before.page) };
      if (after.status === before.status && after.page === before.page) throw new Refusal("Tak już jest.");
      if (after.page > 0 && after.page !== before.page && book.pages === null) throw new Refusal(`Książka ${quoted(clean(book.title))} nie ma liczby stron. Dodaje się ją w Nauce.`);
      if (book.pages !== null && after.page > book.pages) throw new Refusal(`Ta książka ma ${book.pages} stron.`);
      const text = (p: typeof after) => `${STATUS[p.status]}, strona ${p.page}`;
      return { op: { kind: "update_book", name: clean(book.title), bookId: book.id, before, after }, title: "Książka zmieniona", openTitle: "Zmienić książkę?", row: [clean(book.title), text(before), text(after)], link: { href: "/nauka", label: "Pokaż w Nauce" }, key: `book:${book.id}` };
    }
    case "add_term": {
      const course = byName(data.learn!.courses, c.in, (x) => x.title, "Kursy");
      const [name, date, startMin] = [titleOf(c, 80), dateOf(c), startOf(c)];
      if (!date || date < today) throw new Refusal("Podaj date, od dziś.");
      return { op: { kind: "add_term", name, courseId: course.id, date, startMin }, title: "Termin dodany", openTitle: "Dodać termin?", row: [clean(name), "", `${clean(course.title)} · ${when(date, startMin, today)}`], link: { href: "/nauka", label: "Pokaż w Nauce" }, key: null };
    }
    case "add_trip_point": {
      const { trip } = byName(data.travel!.trips.filter((t) => t.state !== "past"), c.in, (t) => t.trip.title, "Wyjazdy");
      const [name, date, startMin] = [titleOf(c, 120), dateOf(c), startOf(c)];
      if (!date || date < trip.start || date > trip.end) throw new Refusal(`Podaj date w dniach wyjazdu: ${trip.start}–${trip.end}.`);
      const endMin = startMin !== null && c.minutes ? startMin + c.minutes : null;
      if (endMin !== null && endMin > 1440) throw new Refusal("Punkt musi się skończyć tego samego dnia.");
      return {
        op: { kind: "add_trip_point", name, tripId: trip.id, pointId: crypto.randomUUID(), day: daysBetween(trip.start, date) + 1, startMin, endMin },
        title: "Punkt planu dodany", openTitle: "Dodać punkt planu?", row: [clean(name), "", `${clean(trip.title)} · ${when(date, startMin, today)}`], link: { href: `/podroze/${trip.id}`, label: "Pokaż w Podróżach" }, key: null,
      };
    }
  }
}
