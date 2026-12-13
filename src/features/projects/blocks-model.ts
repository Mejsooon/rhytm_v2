// Stały blok projektu: długość z planu godzin, podpowiedź dni i godziny, opis z kolizjami, wolne terminy — czyste funkcje.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { firstPlanDay, planHits, type BusySlot } from "@/features/learn/course-model";
import { formatClockTime } from "@/lib/time/timezones";
import { DNI as DNI_SKROT, dm, type SeriesPlan } from "./model";

// WK z makiet; indeks: 1 = pn … 7 = nd
const DNI = ["", "pn", "wt", "śr", "czw", "pt", "sob", "niedz"];
const wielka = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, "24");
export const czas = (min: number) => [min >= 60 && `${Math.floor(min / 60)} h`, min % 60 > 0 && `${min % 60} min`].filter(Boolean).join(" ");
const dniTekst = (days: number[]) => {
  const dni = [...days].sort((a, b) => a - b).map((d) => DNI[d]);
  return [dni.slice(0, -1).join(", "), dni.at(-1)].filter(Boolean).join(" i ");
};

// Dopisek komunikatu przy `notice`: termin minął albo jest za blisko
export const BEZ_MIEJSCA = " · do terminu nie ma już miejsca, bloków nie dodano";
// „wt i czw, 19:00”
export const seriesLabel = (plan: SeriesPlan) => `${dniTekst(plan.days)}, ${godzina(plan.startMin)}`;

// „dziś 19:00–21:00”, „czw. 19.11 · 18:00–20:00”: dziennik i toasty
export const blockLabel = (b: { date: IsoDate; startMin: number; endMin: number }, today: IsoDate) =>
  `${b.date === today ? "dziś " : `${DNI_SKROT[weekdayOf(b.date)]} ${dm(b.date)} · `}${godzina(b.startMin)}–${godzina(b.endMin)}`;

// Plan podzielony na dni, do 15 min
export const seriesLength = (planHours: number, days: number) => Math.max(15, Math.round((planHours * 60) / Math.max(1, days) / 15) * 15);

export const seriesValid = (plan: SeriesPlan, planHours: number) => ({
  days: plan.days.length > 0,
  time: plan.startMin >= 0 && plan.startMin + seriesLength(planHours, plan.days.length) <= 1440,
});

// Pierwszy dzień serii, nie wcześniej niż `from`; dziś tylko, gdy godzina jest jeszcze przed nami
export const firstSeriesDay = (plan: SeriesPlan, from: IsoDate | null, today: IsoDate, nowMin: number) =>
  from !== null && from > today ? firstPlanDay({ ...plan, durationMin: 0 }, from, -1) : firstPlanDay({ ...plan, durationMin: 0 }, today, nowMin);

// Tyle dni, żeby blok miał najwyżej 2 h, i pierwsza godzina wolna we wszystkich: najpierw dni robocze, potem cały tydzień
export function suggestSeries(planHours: number, busy: BusySlot[], today: IsoDate): SeriesPlan {
  const n = Math.min(7, Math.ceil(planHours / 2));
  const durationMin = seriesLength(planHours, n);
  // n dni rozłożonych równo po liście
  const rozloz = (dni: number[]) => Array.from({ length: n }, (_, i) => dni[n === 1 ? 0 : Math.round((i * (dni.length - 1)) / (n - 1))]);
  const tydzien = [1, 2, 3, 4, 5, 6, 7];
  const wieczorem = [19, 20, 18, 17, 16, 8];
  let najlepsza = { wolnych: -1, startMin: 480 };
  for (const [dni, godziny] of [
    [tydzien.slice(0, 5), wieczorem],
    [tydzien, wieczorem],
    [tydzien, [21]],
  ]) {
    for (const startMin of godziny.map((h) => h * 60)) {
      // Przy dużym planie blok z wieczora wyszedłby za północ
      if (startMin + durationMin > 1440) continue;
      const zajete = planHits({ days: dni, startMin, durationMin }, busy, today).map((h) => h.day);
      const wolne = dni.filter((d) => !zajete.includes(d));
      if (wolne.length >= n) return { days: rozloz(wolne), startMin };
      if (wolne.length > najlepsza.wolnych) najlepsza = { wolnych: wolne.length, startMin };
    }
  }
  return { days: rozloz(tydzien), startMin: najlepsza.startMin };
}

// active: projekt „W toku”, seria rusza od razu; inaczej po starcie projektu. busy: null = nie znamy Kalendarza.
// durationMin: długość bloku z Kalendarza, gdy nie jest taka jak w planie
export function seriesText(
  plan: SeriesPlan,
  planHours: number,
  o: { active: boolean; from: IsoDate | null; due: IsoDate | null; today: IsoDate; nowMin: number; busy: BusySlot[] | null; durationMin?: number },
): { sum: string; when: string; warn: string } {
  const n = plan.days.length;
  const durationMin = o.durationMin ?? seriesLength(planHours, n);
  if (n === 0 || plan.startMin + durationMin > 1440) return { sum: "", when: "", warn: "" };
  const razem = n * durationMin;
  const roznica = razem < planHours * 60 ? ` z ${planHours} h planu` : razem > planHours * 60 ? ` (plan ${planHours} h)` : "";
  const pierwszy = firstSeriesDay(plan, o.from, o.today, o.nowMin);
  const kolizje = planHits({ ...plan, durationMin }, o.busy ?? [], pierwszy);
  return {
    sum: `${wielka(dniTekst(plan.days))}, ${godzina(plan.startMin)}–${godzina(plan.startMin + durationMin)} · ${n} × ${czas(durationMin)} = ${czas(razem)}${roznica}`,
    when: `Co tydzień od ${o.active ? dm(pierwszy) : "startu projektu"}${o.due ? ` do ${dm(o.due)}` : ""}${!o.busy || kolizje.length > 0 ? "" : " · termin wolny"}`,
    warn:
      kolizje.length > 0
        ? `${kolizje.map((h) => `${wielka(DNI[h.day])} ${godzina(plan.startMin)} zajmuje „${h.title}”.`).join(" ")} Możesz zapisać mimo to.`
        : "",
  };
}

// Wolne 2 h, po jednym terminie dziennie od jutra do terminu, najwyżej 14
export function freeSlots(busy: BusySlot[], today: IsoDate, due: IsoDate, n: number): { date: IsoDate; startMin: number }[] {
  const wynik: { date: IsoDate; startMin: number }[] = [];
  for (let date = addDays(today, 1); date <= due && wynik.length < Math.min(n, 14); date = addDays(date, 1)) {
    const wczoraj = addDays(date, -1);
    const obok = busy.filter((b) => b.day === date || b.day === wczoraj);
    const wolna = [17, 16, 18, 10, 12, 14, 8, 20, 19].find(
      (h) => planHits({ days: [weekdayOf(date)], startMin: h * 60, durationMin: 120 }, obok, date).length === 0,
    );
    if (wolna !== undefined) wynik.push({ date, startMin: wolna * 60 });
  }
  return wynik;
}
