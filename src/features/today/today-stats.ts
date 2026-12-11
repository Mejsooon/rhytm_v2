// Statystyki dnia i tygodnia na Dziś z potwierdzonych statusów bloków (spec „Dziś v3”).
// Niepotwierdzone bloki to „do potwierdzenia”: ani zrobione, ani niezrobione.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { TodayBlock } from "./status-model";

// Kolor kategorii → pastel (pasek Przebiegu dnia, kropki, tabela tygodnia); reszta → #c4c4cc
export const PASTEL: Record<string, string> = {
  "#1d4ed8": "#8fb0f0",
  "#15803d": "#86cfa0",
  "#c2410c": "#f3a06f",
  "#a16207": "#f0cf72",
  "#7c3aed": "#b9a3f0",
  "#b91c1c": "#f09a9a",
  "#0e7490": "#7cc8d4",
};
const KOLOR_INNE = "#d4d4d8";

export function weekCounts(blocks: TodayBlock[], from: IsoDate, to: IsoDate) {
  const w = { done: 0, pending: 0, missed: 0, planned: 0, total: 0 };
  for (const b of blocks) {
    if (b.day < from || b.day > to) continue;
    w.total += 1;
    if (b.status === "running" || b.status === "planned") w.planned += 1;
    // Częściowo liczy się jako zrobione (makieta: „zrobione = done + part”)
    else if (b.status === "partial") w.done += 1;
    else w[b.status] += 1;
  }
  return w;
}

// Procent zrobionych wśród zakończonych (done + missed + pending) w zakresie dni
function endedShare(blocks: TodayBlock[], from: IsoDate, to: IsoDate) {
  const c = weekCounts(blocks, from, to);
  const ended = c.done + c.missed + c.pending;
  return { done: c.done, ended, percent: ended > 0 ? Math.round((100 * c.done) / ended) : null };
}

// Karta „Plan tygodnia %” (spec, Decyzja 9): % zrobionych (z częściowymi) wśród bloków, których termin
// minął w tym tygodniu, i różnica do średniej z 4 poprzednich tygodni (łącznie, nie średnia procentów).
// shortcut: 4 tygodnie wstecz mogą wyjść poza okno danych Dziś (początek poprzedniego miesiąca) — wtedy liczy z tego, co jest
export function weekPlanKpi(blocks: TodayBlock[], weekStartDate: IsoDate, today: IsoDate) {
  const biezacy = endedShare(blocks, weekStartDate, today);
  const srednia = endedShare(blocks, addDays(weekStartDate, -28), addDays(weekStartDate, -1));
  return {
    percent: biezacy.percent,
    done: biezacy.done,
    ended: biezacy.ended,
    avgPercent: srednia.percent,
    deltaPoints: biezacy.percent !== null && srednia.percent !== null ? biezacy.percent - srednia.percent : null,
  };
}

// Skróty dni jak w nagłówku tabeli „03 · Tydzień” w makiecie
const DNI_TABELI = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];

export type WeekCell = { done: number; plan: number };
export type WeekTable = {
  days: { day: IsoDate; label: string; state: "past" | "today" | "plan" }[];
  rows: { key: string; name: string; color: string; cells: WeekCell[]; sum: WeekCell }[];
  total: { cells: WeekCell[]; sum: WeekCell };
};

// „03 · Tydzień”: godziny w blokach kategoria × dzień. plan = wszystkie wystąpienia dnia,
// done = zrobione i częściowo. Wiersze kategorii z planem w tygodniu (malejąco), bez kategorii → „Inne”.
export function weekTable(
  blocks: TodayBlock[],
  categories: CategoryRow[],
  from: IsoDate,
  today: IsoDate,
): WeekTable {
  const dni = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const znane = new Map(categories.map((c) => [c.id, c]));
  const puste = () => dni.map(() => ({ done: 0, plan: 0 }));
  const wiersze = new Map<string, WeekCell[]>();
  for (const b of blocks) {
    const i = dni.indexOf(b.day);
    if (i < 0) continue;
    const key = b.categoryId && znane.has(b.categoryId) ? b.categoryId : "inne";
    const komorki = wiersze.get(key) ?? puste();
    komorki[i].plan += b.durationMin / 60;
    if (b.status === "done" || b.status === "partial") komorki[i].done += b.durationMin / 60;
    wiersze.set(key, komorki);
  }
  const suma = (k: WeekCell[]) => k.reduce((s, c) => ({ done: s.done + c.done, plan: s.plan + c.plan }), { done: 0, plan: 0 });
  const rows = [...wiersze.entries()]
    .map(([key, cells]) => {
      const c = znane.get(key);
      return { key, name: c?.name ?? "Inne", color: c?.color ?? KOLOR_INNE, cells, sum: suma(cells) };
    })
    .sort((a, b) => (a.key === "inne" ? 1 : b.key === "inne" ? -1 : b.sum.plan - a.sum.plan));
  const totalCells = dni.map((_, i) => suma(rows.map((r) => r.cells[i])));
  return {
    days: dni.map((day) => ({
      day,
      label: `${DNI_TABELI[weekdayOf(day) - 1]} ${Number(day.slice(8))}`,
      state: day < today ? "past" : day === today ? "today" : "plan",
    })),
    rows,
    total: { cells: totalCells, sum: suma(totalCells) },
  };
}
