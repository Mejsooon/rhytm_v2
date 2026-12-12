// Wolne terminy dla „Zostaw albo przenieś” (spec „Dziś v3”: propozycje terminu, wolne w kalendarzu).
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { Checks, Habit } from "@/features/habits/model";
import { dueToday } from "@/features/habits/overview-model";
import { formatClockTime } from "@/lib/time/timezones";
import type { TodayBlock } from "./status-model";

export type Busy = { day: IsoDate; startMin: number; endMin: number };
export type Proposal = { date: IsoDate; startMin: number; label: string; short: string; why: string };

const DNI = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

function dzienKrotko(date: IsoDate): string {
  return `${DNI[weekdayOf(date) - 1]} ${Number(date.slice(8))}.${Number(date.slice(5, 7))}`;
}

function godzina(min: number, clock: "24" | "12"): string {
  return formatClockTime(Math.floor(min / 60), min % 60, clock);
}

// Wolne przerwy dnia w oknie [od, do); dziś okno zaczyna się nie wcześniej niż od `odMin`
function przerwy(busy: Busy[], day: IsoDate, od: number, doMin: number): [number, number][] {
  const zajete = busy
    .filter((b) => b.day === day)
    .sort((a, b) => a.startMin - b.startMin);
  const wynik: [number, number][] = [];
  let kursor = od;
  for (const b of zajete) {
    if (b.startMin > kursor) wynik.push([kursor, Math.min(b.startMin, doMin)]);
    kursor = Math.max(kursor, b.endMin);
    if (kursor >= doMin) break;
  }
  if (kursor < doMin) wynik.push([kursor, doMin]);
  return wynik.filter(([a, b]) => b > a);
}

export function slotShort(date: IsoDate, startMin: number, today: IsoDate, clock: "24" | "12"): string {
  const dzien = date === today ? "dziś" : dzienKrotko(date);
  return `${dzien}, ${godzina(startMin, clock)}`;
}

export function dayChoices(today: IsoDate): { date: IsoDate; label: string }[] {
  return Array.from({ length: 6 }, (_, i) => {
    const date = addDays(today, i);
    const prefiks = i === 0 ? "dziś, " : i === 1 ? "jutro, " : "";
    return { date, label: `${prefiks}${dzienKrotko(date)}` };
  });
}

export function freeStarts(input: {
  day: IsoDate;
  durationMin: number;
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
}): number[] {
  // Dziś start nie wcześniej niż teraz + 15 min, zaokrąglony w górę do 15 min (siatka TimePickera)
  const od = input.day === input.today ? Math.max(360, Math.ceil((input.nowMin + 15) / 15) * 15) : 360;
  return przerwy(input.busy, input.day, od, 1380)
    .filter(([a, b]) => b - a >= input.durationMin)
    .slice(0, 3)
    .map(([a]) => a);
}

export function moveProposals(input: {
  durationMin: number;
  sameStartMin: number;
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
}): Proposal[] {
  const { durationMin, busy, today, clock } = input;
  const minDzis = input.nowMin + 15;
  const wolny = (day: IsoDate, start: number) =>
    start >= 420 &&
    start + durationMin <= 1380 &&
    (day !== today || start >= minDzis) &&
    !busy.some((b) => b.day === day && b.startMin < start + durationMin && b.endMin > start);

  const dni = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const wynik: Proposal[] = [];
  const dodaj = (date: IsoDate, startMin: number, why: string) => {
    if (wynik.some((p) => p.date === date && p.startMin === startMin)) return;
    const prefiks = date === today ? "Dziś" : date === addDays(today, 1) ? `Jutro, ${dzienKrotko(date)}` : dzienKrotko(date);
    const etykieta = prefiks.charAt(0).toUpperCase() + prefiks.slice(1);
    wynik.push({
      date,
      startMin,
      label: `${etykieta} · ${godzina(startMin, clock)}–${godzina(startMin + durationMin, clock)}`,
      short: slotShort(date, startMin, today, clock),
      why,
    });
  };

  // 1. ta sama pora
  const tenSamDzien = dni.find((d) => wolny(d, input.sameStartMin));
  if (tenSamDzien) dodaj(tenSamDzien, input.sameStartMin, "ta sama pora");

  // 2. pierwsze wolne (kandydaci co 30 min, start 07:00–22:00)
  for (const d of dni) {
    let znaleziony = false;
    for (let s = 420; s <= 1320; s += 30) {
      if (!wolny(d, s)) continue;
      const h = Math.floor(durationMin / 60);
      const m = durationMin % 60;
      const czas = h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
      dodaj(d, s, `pierwsze wolne ${czas}`);
      znaleziony = true;
      break;
    }
    if (znaleziony) break;
  }

  // 3. start najdłuższej wolnej przerwy w 7 dniach (najwcześniejsza przy remisie)
  let najdluzsza: { date: IsoDate; start: number; dlugosc: number } | null = null;
  for (const d of dni) {
    const od = d === today ? Math.ceil(minDzis / 30) * 30 : 420;
    for (const [a, b] of przerwy(busy, d, Math.max(420, od), 1380)) {
      if (b - a >= durationMin && (!najdluzsza || b - a > najdluzsza.dlugosc)) {
        najdluzsza = { date: d, start: a, dlugosc: b - a };
      }
    }
  }
  if (najdluzsza) dodaj(najdluzsza.date, najdluzsza.start, "najdłuższy wolny czas w tym tygodniu");

  return wynik;
}

// „na środę” (biernik), indeks 0 = pn
const DNI_BIERNIK = ["poniedziałek", "wtorek", "środę", "czwartek", "piątek", "sobotę", "niedzielę"];

export type DaySuggestion = {
  key: string;
  kind: "plan" | "overdue" | "habit";
  title: string;
  categoryId: string | null;
  meta: string; // „z planu na środę · 1 h”, „zaległe z wczoraj · 2 h”, „nawyk na dziś · 30 min”
  startMin: number; // proponowany start dziś
  durationMin: number;
  // Blok: moveOccurrence({ blockId, date, to: { date: dziś, startMin }, scope: "all" }); date = oryginalna
  block: { blockId: string; date: IsoDate } | null;
  // Nawyk: createBlock jednorazowy w jego godzinie
  habitId: string | null;
};

// „Podpowiedzi na dziś” w dniu wolnym (spec, Decyzja 5), najwyżej po jednej z reguły:
// najbliższy blok z planu na 7 dni, zaległy z wczoraj (niezrobiony albo niepotwierdzony), nawyk z godziną nieodhaczony.
// Blok trafia na swoją godzinę, jeśli dziś jest wolna, inaczej na pierwszy wolny start.
export function todaySuggestions(input: {
  blocks: TodayBlock[];
  habits: Habit[];
  checks: Checks;
  weekStart: "mon" | "sun";
  today: IsoDate;
  nowMin: number;
}): DaySuggestion[] {
  const { blocks, today, nowMin } = input;
  const busy: Busy[] = blocks
    .filter((b) => b.day === today)
    .map((b) => ({ day: today, startMin: b.startMin, endMin: b.startMin + b.durationMin }));
  const najwczesniej = Math.max(360, Math.ceil((nowMin + 15) / 15) * 15);
  const startDzis = (b: TodayBlock): number | null => {
    const wlasny =
      b.startMin >= najwczesniej &&
      b.startMin + b.durationMin <= 1380 &&
      !busy.some((z) => z.startMin < b.startMin + b.durationMin && z.endMin > b.startMin);
    if (wlasny) return b.startMin;
    return freeStarts({ day: today, durationMin: b.durationMin, busy, today, nowMin })[0] ?? null;
  };
  const czas = (min: number) => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
  };
  const poStarcie = (a: TodayBlock, b: TodayBlock) => (a.day === b.day ? a.startMin - b.startMin : a.day < b.day ? -1 : 1);
  const wynik: DaySuggestion[] = [];
  const zBloku = (b: TodayBlock | undefined, kind: "plan" | "overdue", meta: string) => {
    if (!b) return;
    const start = startDzis(b);
    if (start === null) return;
    wynik.push({
      key: b.key,
      kind,
      title: b.title,
      categoryId: b.categoryId,
      meta: `${meta} · ${czas(b.durationMin)}`,
      startMin: start,
      durationMin: b.durationMin,
      block: { blockId: b.blockId, date: b.origDate },
      habitId: null,
    });
  };

  const plan = blocks
    .filter((b) => b.status === "planned" && b.day > today && b.day <= addDays(today, 7))
    .sort(poStarcie)
    .find((b) => startDzis(b) !== null);
  zBloku(plan, "plan", plan ? `z planu na ${DNI_BIERNIK[weekdayOf(plan.day) - 1]}` : "");

  const zalegly = blocks
    .filter((b) => b.day === addDays(today, -1) && (b.status === "missed" || b.status === "pending"))
    .sort(poStarcie)
    .find((b) => startDzis(b) !== null);
  zBloku(zalegly, "overdue", "zaległe z wczoraj");

  const nawyk = input.habits
    .filter((h) => h.remindAt && dueToday(h, input.checks, today, input.weekStart) && !input.checks.get(h.id)?.has(today))
    .map((h) => ({ h, start: Number(h.remindAt!.slice(0, 2)) * 60 + Number(h.remindAt!.slice(3, 5)) }))
    .filter((x) => x.start >= nowMin && x.start + 30 <= 1440)
    .sort((a, b) => a.start - b.start)[0];
  if (nawyk) {
    wynik.push({
      key: `nawyk:${nawyk.h.id}`,
      kind: "habit",
      title: nawyk.h.name,
      categoryId: null,
      meta: "nawyk na dziś · 30 min",
      startMin: nawyk.start,
      durationMin: 30,
      block: null,
      habitId: nawyk.h.id,
    });
  }
  return wynik;
}
