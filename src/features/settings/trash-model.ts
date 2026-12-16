// Kosz (CMTrash): jedna lista z grup loadTrash, moduły, termin zniknięcia i sześć liczb odczytu. Czyste funkcje.
import type { TrashData } from "@/features/pages/actions";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";

const DZIEN_MS = 24 * 60 * 60 * 1000;
export const DNI_W_KOSZU = 30;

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

export type TrashKind =
  | "page" | "database" | "row" | "password" | "subscription" | "book" | "course" | "project" | "task"
  | "trip" | "point" | "booking" | "recipe" | "product" | "habit" | "block" | "transaction";

export type TrashItem = {
  id: string;
  kind: TrashKind;
  module: TrashModule;
  title: string;
  detail: string;
  // wpisy, które znikną razem z pozycją
  inside: number;
  deletedAt: string;
};

const nazwaStrony = (t: string) => t.trim() || "Nowa strona";
const wpisy = (n: number) => plPlural(n, "wpis", "wpisy", "wpisów");

export function trashItems(d: TrashData, o: { symbol: string; clock: "24" | "12" }): TrashItem[] {
  const kwota = (n: number) =>
    `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${o.symbol}`;
  const godziny = (start: string, min: number) => {
    const od = Number(start.slice(11, 13)) * 60 + Number(start.slice(14, 16));
    const g = (m: number) => formatClockTime(Math.floor(m / 60), m % 60, o.clock);
    return `${g(od)}–${g(Math.min(1440, od + min))}`;
  };
  const lista: TrashItem[] = [
    ...d.pages.map((s) => ({
      id: s.id, kind: "page" as const, module: "strony" as const, title: nazwaStrony(s.title), inside: s.subpages, deletedAt: s.deletedAt,
      detail: ["Strona", s.subpages > 0 && plPlural(s.subpages, "podstrona", "podstrony", "podstron")].filter(Boolean).join(" · "),
    })),
    ...d.databases.map((b) => ({
      id: b.id, kind: "database" as const, module: "strony" as const, title: b.title.trim() || "Baza danych", inside: b.rows, deletedAt: b.deletedAt,
      detail: `Baza danych · Strona · ${nazwaStrony(b.pageTitle)} · ${plPlural(b.rows, "wiersz", "wiersze", "wierszy")}`,
    })),
    ...d.rows.map((w) => {
      const modul = w.module === "passwords" ? ("password" as const) : w.module === "subscriptions" ? ("subscription" as const) : ("row" as const);
      return {
        id: w.id, kind: modul, title: w.title, inside: w.children, deletedAt: w.deletedAt,
        module: modul === "password" ? ("hasla" as const) : modul === "subscription" ? ("pieniadze" as const) : ("strony" as const),
        detail:
          modul === "password"
            ? "Wpis w sejfie"
            : modul === "subscription"
              ? "Subskrypcja"
              : ["Wiersz", "Strona", nazwaStrony(w.pageTitle), w.children > 0 && plPlural(w.children, "podwiersz", "podwiersze", "podwierszy")].filter(Boolean).join(" · "),
      };
    }),
    ...d.learn.map((n) => ({ ...n, module: "nauka" as const, inside: 0 })),
    ...d.projects.map((p) => ({ ...p, module: "projekty" as const, inside: p.inside ?? 0 })),
    ...d.travel.map((p) => ({ ...p, module: "podroze" as const, inside: p.inside ?? 0 })),
    ...d.food.map((p) => ({ ...p, module: "odzywianie" as const, inside: 0 })),
    ...d.habits.map((h) => ({ ...h, kind: "habit" as const, module: "nawyki" as const, detail: `Nawyk · ${wpisy(h.inside)}` })),
    ...d.blocks.map((b) => ({
      id: b.id, kind: "block" as const, module: "kalendarz" as const, inside: b.inside, deletedAt: b.deletedAt,
      title: [b.title, b.start && `${b.series ? "cykliczny" : `${b.start.slice(8, 10)}.${b.start.slice(5, 7)}`}, ${godziny(b.start, b.durationMin)}`].filter(Boolean).join(" · "),
      detail: ["Blok w Kalendarzu", b.category, b.inside > 0 && plPlural(b.inside, "zadanie", "zadania", "zadań")].filter(Boolean).join(" · "),
    })),
    ...d.transactions.map((t) => ({
      id: t.id, kind: "transaction" as const, module: "pieniadze" as const, title: t.title, inside: 0, deletedAt: t.deletedAt,
      detail: `Transakcja · ${kwota(t.amount)} · ${t.category}`,
    })),
  ];
  // Najszybciej znikające na górze, czyli od najdawniej usuniętych
  return lista.sort((a, b) => a.deletedAt.localeCompare(b.deletedAt) || a.title.localeCompare(b.title, "pl"));
}

// Pełne dni do zniknięcia; 0 = przy najbliższym nocnym czyszczeniu
export const daysLeft = (deletedAt: string, now: number) => Math.max(0, DNI_W_KOSZU - Math.floor((now - Date.parse(deletedAt)) / DZIEN_MS));
export const leftLabel = (n: number) => (n === 0 ? "dziś w nocy" : n === 1 ? "jutro" : `za ${n} dni`);

export type TrashFilter = { module: TrashModule | "all"; query: string };
export function filterTrash(items: TrashItem[], f: TrashFilter): TrashItem[] {
  const q = f.query.trim().toLocaleLowerCase("pl");
  return items.filter((i) => (f.module === "all" || i.module === f.module) && (!q || `${i.title}\n${i.detail}`.toLocaleLowerCase("pl").includes(q)));
}

// Moduły obecne w Koszu, w kolejności z makiety
export const trashTabs = (items: TrashItem[]) =>
  (Object.keys(TRASH_MODULES) as TrashModule[]).map((m) => ({ module: m, count: items.filter((i) => i.module === m).length })).filter((m) => m.count > 0);
