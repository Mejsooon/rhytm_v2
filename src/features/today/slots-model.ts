// Wolne terminy dla „Zostaw albo przenieś” (spec „Dziś v3”: propozycje terminu, wolne w kalendarzu).
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";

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
