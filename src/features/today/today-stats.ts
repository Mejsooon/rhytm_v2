// Statystyki dnia i tygodnia na Dziś z potwierdzonych statusów bloków (spec „Dziś v3”).
// Niepotwierdzone bloki to „do potwierdzenia”: ani zrobione, ani niezrobione.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { TodayBlock } from "./status-model";

const DNI = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

// Kolor kategorii → pastel na ciemne tło (hero); reszta → #c4c4cc
export const PASTEL: Record<string, string> = {
  "#1d4ed8": "#8fb0f0",
  "#15803d": "#86cfa0",
  "#c2410c": "#f3a06f",
  "#a16207": "#f0cf72",
  "#7c3aed": "#b9a3f0",
  "#b91c1c": "#f09a9a",
  "#0e7490": "#7cc8d4",
};
const PASTEL_INNE = "#c4c4cc";
const KOLOR_INNE = "#d4d4d8";

// Kolor kategorii → chip (tło / tekst); reszta → #f4f4f5 / #3f3f46
export const CHIP_KATEGORII: Record<string, { bg: string; fg: string }> = {
  "#1d4ed8": { bg: "#eef2fd", fg: "#2643a8" },
  "#15803d": { bg: "#ecf8f0", fg: "#14532d" },
  "#7c3aed": { bg: "#f3effd", fg: "#5b21b6" },
  "#c2410c": { bg: "#fff1e8", fg: "#9a3412" },
  "#b91c1c": { bg: "#fdecec", fg: "#b42318" },
  "#0e7490": { bg: "#e6f6f8", fg: "#155e75" },
  "#a16207": { bg: "#fdf6dc", fg: "#7a5a06" },
};

export function dayHero(blocks: TodayBlock[], today: IsoDate) {
  const dzis = blocks.filter((b) => b.day === today);
  const total = dzis.length;
  const done = dzis.filter((b) => b.status === "done").length;
  const running = dzis.filter((b) => b.status === "running").length;
  const planned = dzis.filter((b) => b.status === "planned").length;
  const pending = dzis.filter((b) => b.status === "pending").length;

  const dobryRytm = done > 0 && 3 * done >= 2 * total;
  const title = `${dobryRytm ? "Dobry rytm: " : ""}${done} z ${total} ${total === 1 ? "bloku" : "bloków"} za Tobą`;

  // Maks. 12 segmentów; powyżej proporcjonalnie
  const n = Math.min(total, 12);
  const ok = total > 0 ? Math.round((done * n) / total) : 0;
  const lv = running > 0 ? Math.min(Math.max(1, Math.round((running * n) / total)), n - ok) : 0;
  const segments: ("ok" | "lv" | "")[] = Array.from({ length: n }, (_, i) =>
    i < ok ? "ok" : i < ok + lv ? "lv" : "",
  );

  let label = `${done} zrobione`;
  if (running > 0) label += running === 1 ? " · 1 trwa" : ` · ${running} trwają`;
  if (planned > 0) label += ` · ${planned} przed Tobą`;
  if (pending > 0) label += ` · ${pending} do potwierdzenia`;

  return { done, total, running, planned, pending, title, segments, label };
}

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

// Dni bez wystąpień są neutralne; dzień z wystąpieniami bez „zrobione” przerywa, poza dzisiaj
export function blockStreak(blocks: TodayBlock[], today: IsoDate): number {
  const zrobione = new Map<IsoDate, boolean>();
  for (const b of blocks) {
    if (b.day > today) continue;
    zrobione.set(b.day, (zrobione.get(b.day) ?? false) || b.status === "done" || b.status === "partial");
  }
  if (zrobione.size === 0) return 0;
  const najstarszy = [...zrobione.keys()].sort()[0];
  let seria = 0;
  for (let d = today; d >= najstarszy; d = addDays(d, -1)) {
    const maDone = zrobione.get(d);
    if (maDone === undefined) continue;
    if (maDone) seria += 1;
    else if (d !== today) break;
  }
  return seria;
}

const doneHours = (blocks: TodayBlock[], from: IsoDate, to: IsoDate) =>
  blocks
    .filter((b) => (b.status === "done" || b.status === "partial") && b.day >= from && b.day <= to)
    .reduce((s, b) => s + b.durationMin, 0) / 60;

export function focusToday(blocks: TodayBlock[], today: IsoDate, weekStartDate: IsoDate) {
  const hours = doneHours(blocks, today, today);
  // Dni od początku tygodnia do wczoraj
  const dni = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${weekStartDate}T00:00:00Z`)) / 86_400_000,
  );
  if (dni <= 0) return { hours, avgH: null, deltaMin: null };
  const avgH = doneHours(blocks, weekStartDate, addDays(today, -1)) / dni;
  return { hours, avgH, deltaMin: Math.round((hours - avgH) * 60) };
}

// Procent zrobionych wśród zakończonych (done + missed + pending) w zakresie dni
function endedShare(blocks: TodayBlock[], from: IsoDate, to: IsoDate) {
  const c = weekCounts(blocks, from, to);
  const ended = c.done + c.missed + c.pending;
  return { done: c.done, ended, percent: ended > 0 ? Math.round((100 * c.done) / ended) : null };
}

// nowMin zostaje w sygnaturze: statusy (running/planned) są już policzone na „teraz”
export function doneKpi(
  blocks: TodayBlock[],
  weekStartDate: IsoDate,
  today: IsoDate,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _nowMin: number,
) {
  const biezacy = endedShare(blocks, weekStartDate, today);
  // Ten sam odcinek poprzedniego tygodnia
  const poprzedni = endedShare(blocks, addDays(weekStartDate, -7), addDays(today, -7));
  const deltaPoints =
    biezacy.percent !== null && poprzedni.percent !== null ? biezacy.percent - poprzedni.percent : null;
  return { percent: biezacy.percent, done: biezacy.done, ended: biezacy.ended, deltaPoints };
}

export type WeekBars = {
  days: {
    day: IsoDate;
    label: string;
    total: number;
    state: "past" | "today" | "plan";
    segs: { key: string; hours: number }[];
  }[];
  legend: { key: string; name: string; color: string }[];
  max: number;
};

export function weekBars(
  blocks: TodayBlock[],
  categories: CategoryRow[],
  from: IsoDate,
  today: IsoDate,
  range: "week" | "prev",
): WeekBars {
  const dni = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const znane = new Map(categories.map((c) => [c.id, c]));

  // Które bloki liczą się w którym dniu: przeszły = done, dziś = bez missed, plan = wszystko
  const stan = (d: IsoDate): "past" | "today" | "plan" =>
    range === "prev" || d < today ? "past" : d === today ? "today" : "plan";
  const licz = (b: TodayBlock, s: "past" | "today" | "plan") =>
    s === "past" ? b.status === "done" || b.status === "partial" : s === "today" ? b.status !== "missed" : true;

  const wTygodniu = new Map<string, number>();
  for (const d of dni) {
    const s = stan(d);
    for (const b of blocks) {
      if (b.day !== d || !licz(b, s) || !b.categoryId || !znane.has(b.categoryId)) continue;
      wTygodniu.set(b.categoryId, (wTygodniu.get(b.categoryId) ?? 0) + b.durationMin / 60);
    }
  }
  const top = [...wTygodniu.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => id);
  const keyOf = (b: TodayBlock) => (b.categoryId && top.includes(b.categoryId) ? b.categoryId : "inne");

  const dniWykresu = dni.map((day) => {
    const s = stan(day);
    const godziny = new Map<string, number>();
    for (const b of blocks) {
      if (b.day === day && licz(b, s)) godziny.set(keyOf(b), (godziny.get(keyOf(b)) ?? 0) + b.durationMin / 60);
    }
    const segs = [...top, "inne"]
      .filter((key) => godziny.has(key))
      .map((key) => ({ key, hours: godziny.get(key) ?? 0 }));
    const total = segs.reduce((sum, g) => sum + g.hours, 0);
    return { day, label: `${DNI[weekdayOf(day) - 1]} ${Number(day.slice(8))}`, total, state: s, segs };
  });

  const legend = top.map((id) => {
    const c = znane.get(id)!;
    return { key: id, name: c.name, color: PASTEL[c.color.toLowerCase()] ?? PASTEL_INNE };
  });
  if (dniWykresu.some((d) => d.segs.some((g) => g.key === "inne"))) {
    legend.push({ key: "inne", name: "Inne", color: KOLOR_INNE });
  }

  return {
    days: dniWykresu,
    legend,
    max: Math.max(4, Math.ceil(Math.max(0, ...dniWykresu.map((d) => d.total)))),
  };
}

// Kategoria z największą sumą godzin wystąpień (bez missed i bez kategorii)
export function topCategory(
  blocks: TodayBlock[],
  categories: CategoryRow[],
  from: IsoDate,
  to: IsoDate,
): { name: string; hours: number } | null {
  const godziny = new Map<string, number>();
  for (const b of blocks) {
    if (b.day < from || b.day > to || b.status === "missed" || !b.categoryId) continue;
    godziny.set(b.categoryId, (godziny.get(b.categoryId) ?? 0) + b.durationMin / 60);
  }
  let wynik: { name: string; hours: number } | null = null;
  for (const c of categories) {
    const h = godziny.get(c.id);
    if (h !== undefined && (!wynik || h > wynik.hours)) wynik = { name: c.name, hours: h };
  }
  return wynik;
}

// Pierwszy zaplanowany blok dziś, inaczej pierwszy jutro
export function nextUp(blocks: TodayBlock[], today: IsoDate): TodayBlock | null {
  const poStarcie = (a: TodayBlock, b: TodayBlock) => a.startMin - b.startMin;
  const dzis = blocks.filter((b) => b.day === today && b.status === "planned").sort(poStarcie);
  if (dzis[0]) return dzis[0];
  const jutro = addDays(today, 1);
  return blocks.filter((b) => b.day === jutro).sort(poStarcie)[0] ?? null;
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
