// Trash: one list from the loadTrash groups, modules, the time an item disappears and the filters. Pure functions.
import type { TrashData } from "@/features/pages/actions";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";

const DAY_MS = 24 * 60 * 60 * 1000;
export const DAYS_IN_TRASH = 30;

export const TRASH_MODULES = {
  nawyki: { name: "Nawyki", color: "#2f5239", background: "#e9f3ec" },
  kalendarz: { name: "Kalendarz", color: "#3f3f46", background: "#f4f4f5" },
  pieniadze: { name: "Pieniądze", color: "#7a5a06", background: "#fdf6dc" },
  hasla: { name: "Hasła", color: "#3f6212", background: "#f1f7e4" },
  projekty: { name: "Projekty", color: "#0e7490", background: "#e6f4f7" },
  nauka: { name: "Nauka", color: "#1d4ed8", background: "#eef2fd" },
  odzywianie: { name: "Odżywianie", color: "#9a3412", background: "#fff1e8" },
  podroze: { name: "Podróże", color: "#be185d", background: "#fdf2f8" },
  strony: { name: "Strony", color: "#5b3b8c", background: "#f4effb" },
} as const;
export type TrashModule = keyof typeof TRASH_MODULES;

export const TRASH_KINDS = [
  "page", "database", "row", "password", "subscription", "book", "course", "project", "task",
  "trip", "point", "booking", "recipe", "product", "habit", "block", "transaction",
] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];

// The end of "Zniknie ze wszystkich urządzeń…" before something is deleted for good
export const TRASH_EFFECTS: Record<TrashKind, string> = {
  page: "razem z podstronami, bazami danych i ich wierszami",
  database: "razem ze wszystkimi wierszami i ich treścią",
  row: "razem z podwierszami i treścią",
  password: "razem z hasłem i notatką",
  subscription: "a zapisane płatności zostaną",
  book: "",
  course: "razem z lekcjami i terminami, a czas nauki zostanie",
  project: "razem z kamieniami, zadaniami i dziennikiem, a jego bloki zostaną w Kalendarzu",
  task: "",
  trip: "razem z planem dni, rezerwacjami i listą do spakowania. Zapłaty, które zostały w Pieniądzach, zostaną",
  point: "",
  booking: "razem z kodem",
  recipe: "a zjedzone posiłki zostaną",
  product: "a zjedzone posiłki zostaną",
  habit: "razem z odhaczeniami i notatkami",
  block: "razem z zadaniami",
  transaction: "",
};

export type TrashItem = {
  id: string;
  kind: TrashKind;
  module: TrashModule;
  title: string;
  detail: string;
  // entries that disappear together with the item
  inside: number;
  deletedAt: string;
};

const pageName = (t: string) => t.trim() || "Nowa strona";
const entries = (n: number) => plPlural(n, "wpis", "wpisy", "wpisów");

export function trashItems(d: TrashData, o: { symbol: string; clock: "24" | "12" }): TrashItem[] {
  const amount = (n: number) =>
    `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${o.symbol}`;
  const timeRange = (start: string, min: number) => {
    const from = Number(start.slice(11, 13)) * 60 + Number(start.slice(14, 16));
    const clock = (m: number) => formatClockTime(Math.floor(m / 60), m % 60, o.clock);
    return `${clock(from)}–${clock(Math.min(1440, from + min))}`;
  };
  const items: TrashItem[] = [
    ...d.pages.map((s) => ({
      id: s.id, kind: "page" as const, module: "strony" as const, title: pageName(s.title), inside: s.subpages, deletedAt: s.deletedAt,
      detail: ["Strona", s.subpages > 0 && plPlural(s.subpages, "podstrona", "podstrony", "podstron")].filter(Boolean).join(" · "),
    })),
    ...d.databases.map((b) => ({
      id: b.id, kind: "database" as const, module: "strony" as const, title: b.title.trim() || "Baza danych", inside: b.rows, deletedAt: b.deletedAt,
      detail: `Baza danych · Strona · ${pageName(b.pageTitle)} · ${plPlural(b.rows, "wiersz", "wiersze", "wierszy")}`,
    })),
    ...d.rows.map((row) => {
      const kind = row.module === "passwords" ? ("password" as const) : row.module === "subscriptions" ? ("subscription" as const) : ("row" as const);
      return {
        id: row.id, kind, title: row.title, inside: row.children, deletedAt: row.deletedAt,
        module: kind === "password" ? ("hasla" as const) : kind === "subscription" ? ("pieniadze" as const) : ("strony" as const),
        detail:
          kind === "password"
            ? "Wpis w sejfie"
            : kind === "subscription"
              ? "Subskrypcja"
              : ["Wiersz", "Strona", pageName(row.pageTitle), row.children > 0 && plPlural(row.children, "podwiersz", "podwiersze", "podwierszy")].filter(Boolean).join(" · "),
      };
    }),
    ...d.learn.map((n) => ({ ...n, module: "nauka" as const, inside: 0 })),
    ...d.projects.map((p) => ({ ...p, module: "projekty" as const, inside: p.inside ?? 0 })),
    ...d.travel.map((p) => ({ ...p, module: "podroze" as const, inside: p.inside ?? 0 })),
    ...d.food.map((p) => ({ ...p, module: "odzywianie" as const, inside: 0 })),
    ...d.habits.map((h) => ({ ...h, kind: "habit" as const, module: "nawyki" as const, detail: `Nawyk · ${entries(h.inside)}` })),
    ...d.blocks.map((b) => ({
      id: b.id, kind: "block" as const, module: "kalendarz" as const, inside: b.inside, deletedAt: b.deletedAt,
      title: [b.title, b.start && `${b.series ? "cykliczny" : `${b.start.slice(8, 10)}.${b.start.slice(5, 7)}`}, ${timeRange(b.start, b.durationMin)}`].filter(Boolean).join(" · "),
      detail: ["Blok w Kalendarzu", b.category, b.inside > 0 && plPlural(b.inside, "zadanie", "zadania", "zadań")].filter(Boolean).join(" · "),
    })),
    ...d.transactions.map((t) => ({
      id: t.id, kind: "transaction" as const, module: "pieniadze" as const, title: t.title, inside: 0, deletedAt: t.deletedAt,
      detail: `Transakcja · ${amount(t.amount)} · ${t.category}`,
    })),
  ];
  // The soonest to disappear on top, that is, the longest deleted first
  return items.sort((a, b) => a.deletedAt.localeCompare(b.deletedAt) || a.title.localeCompare(b.title, "pl"));
}

// Full days until an item disappears; 0 = at the next nightly cleanup
export const daysLeft = (deletedAt: string, now: number) => Math.max(0, DAYS_IN_TRASH - Math.floor((now - Date.parse(deletedAt)) / DAY_MS));
export const leftLabel = (n: number) => (n === 0 ? "dziś w nocy" : n === 1 ? "jutro" : `za ${n} dni`);

export type TrashFilter = { module: TrashModule | "all"; logEntry: string };
export function filterTrash(items: TrashItem[], f: TrashFilter): TrashItem[] {
  const q = f.logEntry.trim().toLocaleLowerCase("pl");
  return items.filter((i) => (f.module === "all" || i.module === f.module) && (!q || `${i.title}\n${i.detail}`.toLocaleLowerCase("pl").includes(q)));
}

// Modules present in the trash, in the mockup's order
export const trashTabs = (items: TrashItem[]) =>
  (Object.keys(TRASH_MODULES) as TrashModule[]).map((m) => ({ module: m, count: items.filter((i) => i.module === m).length })).filter((m) => m.count > 0);
