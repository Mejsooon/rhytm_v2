// Liczby ekranu szczegółów ćwiczenia: sesje, miary wykresu, rekordy i cel na następny trening.
// Rozgrzewka (W) nie liczy się nigdzie (tylko widać ją w historii). Drop set (D) wchodzi do objętości i sum (powtórzenia,
// czas, dystans), ale nie do 1RM, najcięższej serii, najlepszych powtórzeń ani serii roboczych.
import type { Readout } from "./stats-model";
import {
  effectiveKg,
  epley1rm,
  firstReps,
  formatDuration,
  formatKg,
  formatRest,
  formatSet,
  formatVolume,
  isBodyweightKind,
  recordSetIds,
  type ExerciseKind,
  type GymSetRow,
  type HistorySession,
} from "./model";

export type ExerciseSession = {
  id: string;
  day: string; // YYYY-MM-DD
  title: string;
  sets: GymSetRow[]; // zrobione serie bez rozgrzewki
  working: GymSetRow[]; // bez drop setów
  rm: number | null; // najlepszy szac. 1RM
  best: GymSetRow | null; // seria z tym 1RM
  heaviest: { set: GymSetRow; kg: number } | null;
  mostReps: GymSetRow | null;
  mostRepsKg: number; // ciężar tej serii (efektywny), przy remisie powtórzeń wygrywa cięższa
  reps: number | null; // najwięcej powtórzeń w serii roboczej
  totalReps: number; // powtórzenia serii bez rozgrzewki
  volume: number; // kg × powt.
  longestS: number | null;
  totalS: number;
  longestKm: number | null;
  totalKm: number;
  record: boolean; // seria z rekordem ciężaru (jak w dzienniku); bez ciężaru: rekord powtórzeń
  note: string | null;
  shown: GymSetRow[]; // do historii: zrobione serie z rozgrzewką (R) i drop setami
};

type Sesje = (HistorySession & { title: string; note?: string | null })[];

// Ćwiczenie z masą ciała bez wagi w profilu nie ma kilogramów: liczy się po powtórzeniach jak „bw”
export const calcKind = (kind: ExerciseKind, weightKg: number | null): ExerciseKind =>
  kind === "wbw" && weightKg === null ? "bw" : kind;

const naj = (liczby: (number | null)[]) => {
  const l = liczby.filter((x): x is number => x !== null);
  return l.length ? Math.max(...l) : null;
};

// Zakończone treningi z wynikiem, rosnąco po dacie
export function exerciseSessions(
  history: Sesje,
  exerciseId: string,
  kind: ExerciseKind,
  profileWeight: number | null,
): ExerciseSession[] {
  const bw = isBodyweightKind(kind);
  const zakonczone = history.filter((h) => h.completed);
  const rekordowe = recordSetIds(zakonczone, exerciseId, bw, profileWeight);
  const wynik: ExerciseSession[] = [];
  for (const h of zakonczone) {
    const sets = h.sets
      .filter(
        (s) =>
          s.exercise_id === exerciseId &&
          s.done &&
          s.set_type !== "W" &&
          ((s.reps ?? 0) >= 1 || s.duration_s !== null || s.distance_km !== null),
      )
      .sort((a, b) => a.set_no - b.set_no);
    if (sets.length === 0) continue;
    const shown = h.sets
      .filter((s) => s.exercise_id === exerciseId && s.done && ((s.reps ?? 0) >= 1 || s.duration_s !== null || s.distance_km !== null))
      .sort((a, b) => a.set_no - b.set_no);
    const working = sets.filter((s) => s.set_type !== "D");
    let rm: number | null = null;
    let best: GymSetRow | null = null;
    let heaviest: ExerciseSession["heaviest"] = null;
    let mostReps: GymSetRow | null = null;
    let mostRepsKg = -1;
    let volume = 0;
    for (const s of sets) {
      const kg = effectiveKg(s.weight_kg, bw, profileWeight);
      if (kg !== null && s.reps !== null) volume += kg * s.reps;
      if (s.set_type === "D" || (s.reps ?? 0) < 1) continue;
      const powt = s.reps as number;
      if (mostReps === null || powt > (mostReps.reps as number) || (powt === mostReps.reps && (kg ?? -1) > mostRepsKg)) {
        mostReps = s;
        mostRepsKg = kg ?? -1;
      }
      if (kg === null) continue;
      if (heaviest === null || kg > heaviest.kg || (kg === heaviest.kg && powt > (heaviest.set.reps as number)))
        heaviest = { set: s, kg };
      const e = epley1rm(kg, powt);
      if (rm === null || e > rm) {
        rm = e;
        best = s;
      }
    }
    wynik.push({
      id: h.sessionId,
      day: h.startLocal.slice(0, 10),
      title: h.title,
      sets,
      working,
      rm,
      best,
      heaviest,
      mostReps,
      mostRepsKg,
      reps: mostReps?.reps ?? null,
      totalReps: sets.reduce((a, s) => a + (s.reps ?? 0), 0),
      volume,
      longestS: naj(working.map((s) => s.duration_s)),
      totalS: sets.reduce((a, s) => a + (s.duration_s ?? 0), 0),
      longestKm: naj(working.map((s) => s.distance_km)),
      totalKm: sets.reduce((a, s) => a + (s.distance_km ?? 0), 0),
      record: h.sets.some((s) => rekordowe.has(s.id)),
      note: h.note?.trim() || null,
      shown,
    });
  }
  wynik.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  // Bez kilogramów rekord to więcej powtórzeń niż we wszystkich wcześniejszych treningach
  if (kind === "bw") {
    let max = 0;
    wynik.forEach((s, i) => {
      s.record = i > 0 && (s.reps ?? 0) > max;
      max = Math.max(max, s.reps ?? 0);
    });
  }
  return wynik;
}

export type Range = "3m" | "6m" | "all";

// Dzień sprzed n miesięcy (31.05 − 3 mies. = 28.02), jak odejmowanie w kalendarzu
function monthsAgo(day: string, n: number): string {
  const [r, m, d] = day.split("-").map(Number);
  const koniec = new Date(Date.UTC(r, m - 1 - n + 1, 0));
  const dzien = Math.min(d, koniec.getUTCDate());
  return `${koniec.getUTCFullYear()}-${String(koniec.getUTCMonth() + 1).padStart(2, "0")}-${String(dzien).padStart(2, "0")}`;
}

// Treningi z wybranego zakresu (po datach, od dziś wstecz); „Wszystko” bez przycinania
export function inRange(sessions: ExerciseSession[], today: string, range: Range): ExerciseSession[] {
  if (range === "all") return sessions;
  const od = monthsAgo(today, range === "3m" ? 3 : 6);
  return sessions.filter((s) => s.day > od);
}

export type Metric = {
  key: string;
  label: string;
  unit: string; // nagłówek nad dużą liczbą wykresu
  u: string; // jednostka przy dużej liczbie („kg”, „km”, „powt.”; czas bez)
  value: (s: ExerciseSession) => number | null;
  bare: (v: number) => string; // sama liczba, bez jednostki
  format: (v: number) => string; // z jednostką
};

const jedenPo = (v: number) => v.toFixed(1).replace(".", ",");
const liczbaCalk = (v: number) => (Number.isInteger(v) ? String(v) : jedenPo(v));
const setne = (v: number) => formatKg(Math.round(v * 100) / 100);
const km = (v: number) => `${setne(v)} km`;
const kgTxt = (v: number) => `${setne(v)} kg`;
const metric = (key: string, label: string, unit: string, u: string, value: Metric["value"], bare: Metric["bare"]): Metric => ({
  key,
  label,
  unit,
  u,
  value,
  bare,
  format: (v) => (u ? `${bare(v)} ${u}` : bare(v)),
});

// Miary wykresu zależnie od rodzaju ćwiczenia; bez ciężaru (masa ciała) tylko powtórzenia, bez 1RM
export function metrics(kind: ExerciseKind): Metric[] {
  if (kind === "dur")
    return [
      metric("longestS", "Najdłuższa seria", "najdłuższa seria", "", (s) => s.longestS, formatDuration),
      metric("totalS", "Łączny czas", "łączny czas ostatniego treningu", "", (s) => s.totalS || null, formatDuration),
    ];
  if (kind === "dist")
    return [
      metric("longestKm", "Najdłuższy dystans", "najdłuższy dystans", "km", (s) => s.longestKm, setne),
      metric("totalKm", "Dystans", "dystans ostatniego treningu", "km", (s) => s.totalKm || null, setne),
    ];
  if (kind === "bw")
    return [
      metric("reps", "Najwięcej powtórzeń", "najwięcej powtórzeń", "powt.", (s) => s.reps, liczbaCalk),
      metric("totalReps", "Powtórzenia", "powtórzenia ostatniego treningu", "powt.", (s) => s.totalReps || null, liczbaCalk),
    ];
  return [
    metric("rm", "Szac. 1RM", "szacowany 1RM", "kg", (s) => s.rm, jedenPo),
    metric("heaviest", "Najcięższa seria", "najcięższa seria", "kg", (s) => s.heaviest?.kg ?? null, setne),
    metric("volume", "Objętość", "objętość ostatniego treningu", "kg", (s) => s.volume || null, formatVolume),
  ];
}

export type ExerciseRecord = { label: string; value: string; day: string; fresh: boolean };

// Najlepsze wyniki z datą pierwszego osiągnięcia; „nowy” = z ostatniego treningu
export function exerciseRecords(sessions: ExerciseSession[], kind: ExerciseKind): ExerciseRecord[] {
  const ostatni = sessions.at(-1)?.id;
  // `remis`: przy równej wartości wygrywa większa liczba, a przy równej też późniejszy trening
  const rekord = (label: string, value: (s: ExerciseSession) => number | null, opis: (s: ExerciseSession, v: number) => string, remis?: (s: ExerciseSession) => number): ExerciseRecord[] => {
    let s: ExerciseSession | null = null;
    let max = 0;
    for (const x of sessions) {
      const v = value(x);
      if (v !== null && (v > max || (remis && v === max && s && remis(x) >= remis(s)))) {
        s = x;
        max = v;
      }
    }
    return s ? [{ label, value: opis(s, max), day: s.day, fresh: s.id === ostatni && sessions.length > 1 }] : [];
  };
  const bw = isBodyweightKind(kind);
  const seria = (s: GymSetRow) => `${formatKg(s.weight_kg, bw)} × ${s.reps}`;
  if (kind === "bw")
    return [
      // Bez ciężaru przy remisie decyduje już tylko późniejszy trening
      ...rekord("Najwięcej powtórzeń", (s) => s.reps, (_, v) => `${v} powt.`, () => 0),
      ...rekord("Powtórzenia w treningu", (s) => s.totalReps, (_, v) => `${v} powt.`),
    ];
  if (kind === "dur")
    return [
      ...rekord("Najdłuższa seria", (s) => s.longestS, (_, v) => formatDuration(v)),
      ...rekord("Łączny czas treningu", (s) => s.totalS, (_, v) => formatDuration(v)),
    ];
  if (kind === "dist")
    return [
      ...rekord("Najdłuższy dystans", (s) => s.longestKm, (_, v) => km(v)),
      ...rekord("Najdłuższy czas", (s) => s.longestS, (_, v) => formatDuration(v)),
      ...rekord("Dystans w treningu", (s) => s.totalKm, (_, v) => km(v)),
    ];
  return [
    ...rekord("Szacowany 1RM", (s) => s.rm, (_, v) => kgTxt(v)),
    ...rekord("Najcięższa seria", (s) => s.heaviest?.kg ?? null, (s) => seria((s.heaviest as NonNullable<ExerciseSession["heaviest"]>).set)),
    ...rekord("Najwięcej powtórzeń", (s) => s.mostReps?.reps ?? null, (s) => seria(s.mostReps as GymSetRow), (s) => s.mostRepsKg),
    ...rekord("Objętość treningu", (s) => s.volume, (_, v) => `${formatVolume(v)} kg`),
  ];
}

// Najlepsza seria na liście ćwiczeń: „72,5 kg × 5”, „10 powt.”, „1:10”, „2 km · 8:05”; bez wyniku null
export function bestSet(sessions: ExerciseSession[], kind: ExerciseKind): string | null {
  const czas = (s: number) => (s < 3600 ? formatRest(s) : formatDuration(s));
  if (kind === "dur") {
    const s = naj(sessions.map((x) => x.longestS));
    return s === null ? null : czas(s);
  }
  if (kind === "dist") {
    const serie = sessions.flatMap((x) => x.working).filter((s) => s.distance_km !== null);
    const s = serie.sort((a, b) => b.distance_km! - a.distance_km! || (a.duration_s ?? Infinity) - (b.duration_s ?? Infinity))[0];
    return s ? `${km(s.distance_km!)}${s.duration_s === null ? "" : ` · ${czas(s.duration_s)}`}` : null;
  }
  const najciezsze = sessions.flatMap((x) => x.heaviest ?? []).sort((a, b) => b.kg - a.kg || b.set.reps! - a.set.reps!)[0];
  if (kind !== "bw" && najciezsze?.set.weight_kg) return `${kind === "wbw" ? "+" : ""}${kgTxt(najciezsze.set.weight_kg)} × ${najciezsze.set.reps}`;
  const powt = naj(sessions.map((x) => x.reps));
  return powt === null ? null : `${powt} powt.`;
}

// Cel na ostatnią serię: +1 powtórzenie, a po dojściu do góry zakresu +2,5 kg i dół zakresu.
// Bez zakresu albo bez ciężaru (sama masa ciała) zawsze +1. Czas i dystans: bez celu.
export function nextGoal(
  last: ExerciseSession | undefined,
  repsText: string | null,
  kind: ExerciseKind,
): { goal: string; last: string; change: string } | null {
  if (kind === "dur" || kind === "dist" || !last) return null;
  const s = last.working.filter((x) => (x.reps ?? 0) >= 1).at(-1);
  if (!s) return null;
  const powt = s.reps as number;
  const bw = isBodyweightKind(kind);
  const opis = (kg: number | null, r: number) =>
    kind === "bw" ? `${r} powt.` : kg === null ? (bw ? `mc × ${r}` : `${r} powt.`) : `${formatKg(kg, bw)} × ${r}`;
  const dol = firstReps(repsText ?? "");
  const gora = Number((repsText ?? "").match(/\d+/g)?.at(-1) ?? NaN);
  const zCiezarem = kind !== "bw" && s.weight_kg !== null && s.weight_kg > 0;
  const wiecejKg = zCiezarem && dol !== null && powt >= gora;
  return {
    goal: wiecejKg ? opis((s.weight_kg as number) + 2.5, dol) : opis(s.weight_kg, powt + 1),
    last: opis(s.weight_kg, powt),
    change: wiecejKg ? "+2,5 kg" : "+1 powtórzenie",
  };
}


const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
// „sierpnia” (dopełniacz, jak w „od sierpnia”)
const miesiacOd = (d: string) =>
  new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" })
    .formatToParts(new Date(`${d}T00:00:00Z`))
    .find((p) => p.type === "month")?.value ?? "";

// Odczyt nad wykresem: liczby z ostatniego treningu (znaczek zmiany względem poprzedniego, gdy jest) i postęp od
// pierwszego. `kind` decyduje o liczbach (bez ciężaru tylko powtórzenia), `setKind` o zapisie serii.
export function exerciseReadouts(sessions: ExerciseSession[], kind: ExerciseKind, setKind: ExerciseKind): Readout[] {
  const last = sessions.at(-1);
  if (!last) return [];
  const prev = sessions.length > 1 ? sessions[sessions.length - 2] : undefined;
  const first = sessions[0];

  // Znaczek: różnica (abs) albo procent (pct) względem poprzedniego; bez poprzedniej liczby go nie ma
  const znaczek = (cur: number | null, was: number | null | undefined, tekst: (v: number) => string, jak: "abs" | "pct"): Readout["tri"] => {
    if (!prev || cur === null || was === null || was === undefined || (jak === "pct" && was <= 0)) return undefined;
    const ile = jak === "pct" ? `${Math.round((Math.abs(cur - was) / was) * 100)}%` : tekst(Math.abs(cur - was));
    // Kierunek z różnicy zaokrąglonej do zapisu na ekranie: bez „+0,0” i „+0%”
    const zero = tekst(cur) === tekst(was) || ile === (jak === "pct" ? "0%" : tekst(0));
    const dir = zero ? "eq" : cur > was ? "up" : "dn";
    return {
      dir,
      h: dir === "eq" ? `Tyle samo co ${dm(prev.day)}` : `${dir === "up" ? "+" : ""}${ile} ${dir === "up" ? "więcej" : "mniej"} niż ${dm(prev.day)}`,
      d: `${dm(prev.day)}: ${tekst(was)}, ${dm(last.day)}: ${tekst(cur)}.`,
    };
  };
  const bezPoprzedniego = prev ? undefined : "pierwszy trening";
  const poprzednio = (v: number | null | undefined, tekst: (x: number) => string) => (prev && v != null ? `${dm(prev.day)}: ${tekst(v)}` : (bezPoprzedniego ?? ""));
  const postep = (od: number | null | undefined, doo: number | null | undefined, bare: (v: number) => string, u: string, opis: string): Readout[] => {
    if (sessions.length < 2 || od == null || doo == null) return [];
    const roznica = Math.round((doo - od) * 100) / 100;
    const zero = bare(Math.abs(roznica)) === bare(0);
    return [
      {
        k: `Postęp od ${miesiacOd(first.day)}`,
        v: zero ? bare(0) : `${roznica > 0 ? "+" : "−"}${bare(Math.abs(roznica))}`,
        u,
        sub: `${opis}: ${bare(od)} → ${bare(doo)}${u ? ` ${u}` : ""}`,
      },
    ];
  };
  const dataSub = `${dm(last.day)}${last.record ? " · rekord" : ""}`;

  if (kind === "bw")
    return [
      { k: "Najwięcej powtórzeń", v: last.reps === null ? "—" : String(last.reps), u: last.reps === null ? "" : "powt.", sub: dataSub, tri: znaczek(last.reps, prev?.reps, (v) => `${v} powt.`, "abs") },
      { k: "Powtórzenia ostatnio", v: String(last.totalReps), u: "powt.", sub: poprzednio(prev?.totalReps, (v) => `${v} powt.`), tri: znaczek(last.totalReps, prev?.totalReps, (v) => `${v} powt.`, "abs") },
      ...postep(first.reps, last.reps, String, "powt.", "najwięcej powtórzeń"),
    ];
  if (kind === "dur")
    return [
      { k: "Najdłuższa seria", v: last.longestS === null ? "—" : formatDuration(last.longestS), u: "", sub: dataSub, tri: znaczek(last.longestS, prev?.longestS, formatDuration, "abs") },
      { k: "Łączny czas ostatnio", v: formatDuration(last.totalS), u: "", sub: poprzednio(prev?.totalS, formatDuration), tri: znaczek(last.totalS, prev?.totalS, formatDuration, "abs") },
      ...postep(first.longestS, last.longestS, formatDuration, "", "najdłuższa seria"),
    ];
  if (kind === "dist")
    return [
      { k: "Najdłuższy dystans", v: last.longestKm === null ? "—" : setne(last.longestKm), u: last.longestKm === null ? "" : "km", sub: dataSub, tri: znaczek(last.longestKm, prev?.longestKm, km, "abs") },
      { k: "Dystans ostatnio", v: setne(last.totalKm), u: "km", sub: poprzednio(prev?.totalKm, km), tri: znaczek(last.totalKm, prev?.totalKm, km, "abs") },
      ...postep(first.longestKm, last.longestKm, setne, "km", "najdłuższy dystans"),
    ];
  return [
    {
      k: "Szac. 1RM",
      v: last.rm === null ? "—" : jedenPo(last.rm),
      u: last.rm === null ? "" : "kg",
      sub: last.best ? `z serii ${formatSet(last.best, setKind)}` : "",
      tri: znaczek(last.rm, prev?.rm, (v) => `${jedenPo(v)} kg`, "abs"),
    },
    {
      k: "Najlepsza seria",
      v: last.heaviest ? (formatSet(last.heaviest.set, setKind) ?? "—") : "—",
      u: "",
      sub: dataSub,
    },
    { k: "Objętość ostatnio", v: formatVolume(last.volume), u: "kg", sub: poprzednio(prev?.volume, (v) => `${formatVolume(v)} kg`), tri: znaczek(last.volume, prev?.volume, (v) => `${formatVolume(v)} kg`, "pct") },
    ...postep(first.heaviest?.kg, last.heaviest?.kg, setne, "kg", "najcięższa seria"),
  ];
}
