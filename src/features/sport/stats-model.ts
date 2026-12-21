import { MONTHS } from "@/components/controls/calendar-math";
import type { Kpi } from "@/components/kpi-row";
import { addDays } from "@/features/calendar/view-range";
import { ACTIVITY_COLORS } from "./activities";
import { formatKm, formatVolume, plPlural, sessionVolume, sportStatus, type SportClock, type SportItem } from "./model";
import { periodRange, shiftPeriod, sportRecords, weekStartOf, itemsInRange, type SportDetails } from "./overview-model";
import { formatNumber, isOwn, type WeekGoal } from "./week-model";

// bar: widths in percent (done, planned). Monthly badge against the previous month: only growth or "=", because the
// current month is still growing; `difference` is already rounded as on the screen
export const growth = (before: number, difference: number, where: string, h: string, d: string): Pick<Readout, "tri"> =>
  before <= 0 || difference < 0 ? {} : { tri: { dir: difference === 0 ? "eq" : "up", h: difference === 0 ? `Tyle samo co ${withPreposition(where)}` : h, d } };

export type Readout = { k: string; v: string; u: string; sub: string; bar?: { done: number; planned: number }; note?: string; tri?: { dir: "up" | "dn" | "eq"; h: string; d: string } };
export type TimeSegment = { name: string; color: string; minutes: number };

// Muted shades of the sport colors for charts (the full colors stay on icons); a color outside the map is unchanged
export const MUTED: Record<string, string> = {
  "#475569": "#a3adbb", "#c2410c": "#e3a687", "#2f5fd0": "#9fb2e6", "#be185d": "#dfa0bd", "#0e7490": "#93c2cf", "#0369a1": "#93bcd8",
  "#7c3aed": "#bba6ec", "#b45309": "#ddb58c", "#4d7c0f": "#adc48f", "#a16207": "#d6bd8a", "#db2777": "#eaa5c4",
};

const LOCATIVE = ["styczniu", "lutym", "marcu", "kwietniu", "maju", "czerwcu", "lipcu", "sierpniu", "wrześniu", "październiku", "listopadzie", "grudniu"];
export const monthNameOf = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];
export const locative = (iso: string) => LOCATIVE[Number(iso.slice(5, 7)) - 1];
const withPreposition = (month: string) => `${month === "wrześniu" ? "we" : "w"} ${month}`;
// "w listopadzie", "we wrześniu"
export const inMonthOf = (iso: string) => withPreposition(locative(iso));

// The saved duration, otherwise the length of the entry
const minutesOf = (i: SportItem) => (i.durationS !== null ? Math.round(i.durationS / 60) : i.durationMin);

function sportOf(i: SportItem): { name: string; color: string } {
  if (i.kind === "run") return { name: "Bieg", color: "#c2410c" };
  if (i.kind === "gym") return { name: "Siłownia", color: "#475569" };
  return { name: i.title, color: i.color ?? ACTIVITY_COLORS[0] };
}

// The four tiles of the main screen: the goals of the week, then as many numbers of the month as fit
export function sportKpis(goals: WeekGoal[], month: Kpi[]): Kpi[] {
  const week = goals.map((g): Kpi => {
    const unit = g.key === "km" ? " km" : "";
    return {
      name: `${g.label} w tym tygodniu`,
      value: `${formatNumber(g.done)} z ${formatNumber(g.goal)}${unit}`,
      text: `razem z planem ${formatNumber(g.done + g.planned)}${unit}`,
    };
  });
  return [...week, ...month].slice(0, 4);
}

export function monthReadouts(items: SportItem[], details: SportDetails, c: SportClock): Kpi[] {
  const range = periodRange("month", c.today, details.profile.weekStart);
  const previousRange = periodRange("month", shiftPeriod("month", c.today, -1), details.profile.weekStart);
  const withBodyweight = new Set(details.exercises.filter((e) => e.bodyweight).map((e) => e.id));

  const countUp = (range: { from: string; to: string }) => {
    const entries = itemsInRange(items, range.from, range.to);
    const done = entries.filter((i) => sportStatus(i, c) === "done");
    let kg = 0;
    let setCount = 0;
    const gym = done.filter((i) => i.kind === "gym");
    for (const i of gym) {
      const sets = details.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets ?? [];
      kg += sessionVolume(sets, withBodyweight, details.profile.weightKg);
      setCount += sets.filter((s) => s.done).length;
    }
    return {
      km: Math.round(done.filter((i) => i.kind === "run").reduce((a, i) => a + (i.distanceKm ?? 0), 0) * 10) / 10,
      kg, sets: setCount, gym: gym.length, done: done.length,
      missed: entries.filter((i) => sportStatus(i, c) === "missed").length,
    };
  };
  const current = countUp(range);
  const before = countUp(previousRange);

  // How many current records were set in the month; previously by the state at the end of the previous month
  const records = sportRecords(items, details);
  const recordsBefore = sportRecords(
    items.filter((i) => i.date <= previousRange.to),
    { ...details, setsHistory: details.setsHistory.filter((s) => s.startLocal.slice(0, 10) <= previousRange.to) },
  );
  const inMonth = records.filter((r) => r.date >= range.from && r.date <= range.to).length;
  const inPrevious = recordsBefore.filter((r) => r.date >= previousRange.from && r.date <= previousRange.to).length;

  const where = inMonthOf(c.today);
  const whereBefore = inMonthOf(previousRange.from);
  const monthBefore = locative(previousRange.from);
  const nameBefore = monthNameOf(previousRange.from);
  const percent = (a: number, b: number) => Math.round(((a - b) / b) * 100);

  // In the order of importance: with two goals of the week only the first two fit
  return [
    {
      name: `Bieg ${where}`, value: `${formatKm(current.km)} km`, text: `${whereBefore} ${formatKm(before.km)} km`,
      ...growth(before.km, current.km - before.km, monthBefore, `+${formatKm(current.km - before.km)} km więcej niż ${whereBefore}`, `${nameBefore.charAt(0).toUpperCase()}${nameBefore.slice(1)}: ${formatKm(before.km)} km, ${monthNameOf(c.today)}: ${formatKm(current.km)} km.`),
    },
    {
      name: `Rekordy ${where}`, value: String(inMonth), text: `${whereBefore} ${inPrevious}`,
      ...growth(inPrevious, inMonth - inPrevious, monthBefore, `Więcej rekordów niż ${whereBefore}`, `Nowe rekordy w miesiącu: ${inMonth}, miesiąc wcześniej: ${inPrevious}.`),
    },
    {
      name: `Treningi ${where}`, value: String(current.done), text: `niezrobione: ${current.missed}`,
      ...growth(
        before.done,
        current.done - before.done,
        monthBefore,
        `+${plPlural(current.done - before.done, "trening", "treningi", "treningów")} więcej niż ${whereBefore}`,
        "Liczą się treningi oznaczone jako zrobione.",
      ),
    },
    {
      name: `Siłownia ${where}`, value: `${formatVolume(current.kg)} kg`,
      text: `${plPlural(current.gym, "trening", "treningi", "treningów")}, ${plPlural(current.sets, "seria", "serie", "serii")}`,
      ...growth(before.kg, percent(current.kg, before.kg), monthBefore, `+${percent(current.kg, before.kg)}% więcej niż ${whereBefore}`, "Suma ciężaru × powtórzeń ze wszystkich serii w miesiącu."),
    },
  ];
}

// Percentages add up to 100; 8 last weeks (the last = current)
export function timeBySport(items: SportItem[], weekStart: "mon" | "sun", c: SportClock) {
  const done = items.filter((i) => sportStatus(i, c) === "done");
  const groupBySport = (list: SportItem[]): TimeSegment[] => {
    const bySport = new Map<string, TimeSegment>();
    for (const i of list) {
      const s = sportOf(i);
      const existing = bySport.get(s.name.toLowerCase());
      if (existing) existing.minutes += minutesOf(i);
      else bySport.set(s.name.toLowerCase(), { ...s, minutes: minutesOf(i) });
    }
    return [...bySport.values()].filter((s) => s.minutes > 0);
  };

  // Largest remainder method, so that the sum is exactly 100
  const monthSegments = groupBySport(itemsInRange(done, `${c.today.slice(0, 7)}-01`, `${c.today.slice(0, 7)}-31`)).sort((a, b) => b.minutes - a.minutes);
  const total = monthSegments.reduce((a, s) => a + s.minutes, 0);
  const shares = monthSegments.map((s) => (s.minutes / total) * 100);
  const pct = shares.map(Math.floor);
  const remainder = 100 - pct.reduce((a, b) => a + b, 0);
  shares
    .map((u, i) => ({ i, r: u - Math.floor(u) }))
    .sort((a, b) => b.r - a.r)
    .slice(0, total > 0 ? remainder : 0)
    .forEach(({ i }) => (pct[i] += 1));

  // Order of the segments as in the sum of 8 weeks (the largest sport first)
  const from = addDays(weekStartOf(c.today, weekStart), -49);
  const inEightWeeks = groupBySport(itemsInRange(done, from, addDays(from, 55)));
  const order = inEightWeeks.sort((a, b) => b.minutes - a.minutes).map((s) => s.name);
  const weeks = Array.from({ length: 8 }, (_, w) => {
    const start = addDays(from, 7 * w);
    const segments = groupBySport(itemsInRange(done, start, addDays(start, 6))).sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
    const current = w === 7;
    return {
      label: current ? "ten tydz." : `${Number(start.slice(8, 10))}.${start.slice(5, 7)}`,
      segments,
      minutes: segments.reduce((a, s) => a + s.minutes, 0),
      current,
    };
  });

  // Average and maximum of 7 past weeks (with zeros); null without any time
  const pastWeeks = weeks.slice(0, 7);
  const sum = pastWeeks.reduce((a, w) => a + w.minutes, 0);
  const best = pastWeeks.reduce((a, w) => (w.minutes > a.minutes ? w : a), pastWeeks[0]);
  return {
    month: monthSegments.map((s, i) => ({ ...s, pct: pct[i] })),
    weeks,
    avgMin: sum > 0 ? Math.round(sum / pastWeeks.length) : null,
    max: sum > 0 ? { minutes: best.minutes, label: best.label } : null,
  };
}

// Average difficulty (to 0.1) and the last rating of completed sessions; null without ratings
function rateDifficulty(done: SportItem[]): { average: number | null; last: number | null } {
  const ratings = done
    .filter((i) => i.difficulty !== null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMin - b.startMin))
    .map((i) => i.difficulty!);
  return { average: ratings.length > 0 ? Math.round((ratings.reduce((a, d) => a + d, 0) / ratings.length) * 10) / 10 : null, last: ratings.at(-1) ?? null };
}

export function ownReadouts(items: SportItem[], name: string, c: SportClock): Kpi[] {
  const month = c.today.slice(0, 7);
  const previousMonth = shiftPeriod("month", c.today, -1).slice(0, 7);
  const ownItems = items.filter((i) => isOwn(i, name));
  const countUp = (m: string) => {
    const entries = ownItems.filter((i) => i.date.slice(0, 7) === m);
    const done = entries.filter((i) => sportStatus(i, c) === "done");
    const h = Math.round((done.reduce((a, i) => a + minutesOf(i), 0) / 60) * 10) / 10;
    return { n: done.length, h, ratingSummary: rateDifficulty(done), missed: entries.filter((i) => sportStatus(i, c) === "missed").length };
  };
  const t = countUp(month);
  const p = countUp(previousMonth);
  const where = inMonthOf(c.today);
  const whereBefore = inMonthOf(previousMonth);
  const monthBefore = locative(previousMonth);
  const { average, last } = t.ratingSummary;
  const hours = (h: number) => String(h).replace(".", ",");
  return [
    {
      name: `Sesje ${where}`, value: String(t.n), text: `${whereBefore} ${p.n}`,
      ...growth(p.n, t.n - p.n, monthBefore, `+${plPlural(t.n - p.n, "sesja", "sesje", "sesji")} więcej niż ${whereBefore}`, "Liczą się sesje oznaczone jako zrobione."),
    },
    {
      name: `Czas ${where}`, value: `${hours(t.h)} h`, text: `${whereBefore} ${hours(p.h)} h`,
      ...growth(p.h, t.h - p.h, monthBefore, `+${hours(Math.round((t.h - p.h) * 10) / 10)} h więcej niż ${whereBefore}`, "Suma czasu zrobionych sesji w miesiącu."),
    },
    { name: "Średnia trudność", value: average === null ? "—" : `${hours(average)} z 10`, text: last === null ? "brak ocen" : `ostatnio ${last} z 10` },
    { name: `Niezrobione ${where}`, value: String(t.missed), text: t.missed ? "pominięte albo bez wyniku" : "wszystko według planu" },
  ];
}

export function ownSummary(items: SportItem[], name: string, c: SportClock) {
  const done = items
    .filter((i) => isOwn(i, name) && sportStatus(i, c) === "done")
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMin - b.startMin));
  const last = done.at(-1) ?? null;
  const inMonth = done.filter((i) => i.date.slice(0, 7) === c.today.slice(0, 7));
  const { average, last: lastRating } = rateDifficulty(inMonth);
  return {
    last: last && { title: last.title, note: last.note?.trim() || null, date: last.date },
    count: inMonth.length,
    avgMin: inMonth.length > 0 ? Math.round(inMonth.reduce((a, i) => a + minutesOf(i), 0) / inMonth.length) : null,
    avgDifficulty: average,
    lastDifficulty: lastRating,
    // "listopadzie" for "3 sesje w listopadzie", "listopad" for the subtitle
    month: monthNameOf(c.today),
    monthIn: locative(c.today),
  };
}
