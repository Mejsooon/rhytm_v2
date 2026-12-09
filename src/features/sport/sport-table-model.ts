// Logika listy Sportu (NWSport): statusy treningów, widoki tabeli i liczby nagłówka.
import type { IsoDate } from "@/components/controls/calendar-math";
import { MIESIACE } from "@/components/controls/calendar-math";
import { addDays, isoWeekNumber, weekdayOf } from "@/features/calendar/view-range";
import type { TrackedSports } from "@/features/today/model";
import type { SportProfile } from "./load-sport";
import { formatDuration, formatKm, formatPace, formatVolume, plPlural, sessionVolume, weekStats, type SportItem } from "./model";
import { czas, sportRecords, stats, weekStartOf, wZakresie, type Dane, type Filtr, type Rekord } from "./overview-model";

export type SportStatus = "planned" | "in_progress" | "done" | "skipped";

// Zrobiony; pominięty (jawnie albo plan z minionym dniem); w toku (started_at); reszta to plan
export function sportStatus(item: SportItem, today: IsoDate, nowMin?: number): SportStatus {
  if (!item.planned) return "done";
  if (item.skippedAt) return "skipped";
  // Rozpoczęty, ale zapomniany (starszy niż doba) trening nie wisi w toku w nieskończoność
  if (item.startedAt && item.date >= addDays(today, -1)) return "in_progress";
  // Trwa: plan na dziś, gdy teraz (minuty doby w strefie profilu) mieści się w bloku wpisu
  if (nowMin !== undefined && item.date === today && nowMin >= item.startMin && nowMin < item.startMin + item.durationMin) return "in_progress";
  return item.date < today ? "skipped" : "planned";
}

export type SportViewFilter = {
  kind: Filtr | "planned";
  // Statusy do pokazania (puste = wszystkie)
  statuses: SportStatus[];
  // Najniższy wysiłek (trudność 1–10); 0 = bez ograniczenia
  minEffort: number;
  range: "all" | "week" | "30";
  onlyRecords: boolean;
  onlyNotes: boolean;
  query: string;
  sort: { by: "date" | "title" | "distance" | "duration" | "effort"; dir: "asc" | "desc" };
  // Widoki wbudowane; zapisane widoki użytkownika go nie mają
  scope?: "week" | "records";
};

const BEZ_FILTRA: Pick<SportViewFilter, "statuses" | "minEffort" | "range" | "onlyRecords" | "onlyNotes"> = {
  statuses: [],
  minEffort: 0,
  range: "all",
  onlyRecords: false,
  onlyNotes: false,
};

export const BUILTIN_VIEWS: { id: string; name: string; filter: SportViewFilter }[] = [
  { id: "all", name: "Wszystkie treningi", filter: { kind: "all", ...BEZ_FILTRA, query: "", sort: { by: "date", dir: "desc" } } },
  { id: "week", name: "Ten tydzień", filter: { kind: "all", ...BEZ_FILTRA, query: "", sort: { by: "date", dir: "asc" }, scope: "week" } },
  { id: "records", name: "Rekordy", filter: { kind: "all", ...BEZ_FILTRA, query: "", sort: { by: "date", dir: "desc" }, scope: "records" } },
];

// Małe litery bez ogonków (ł nie rozkłada się w NFD)
const prosty = (t: string) =>
  t.toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/[̀-ͯ]/g, "");

export function applyView(
  items: SportItem[],
  filter: SportViewFilter,
  ctx: { today: IsoDate; weekStart: "mon" | "sun"; recordKeys?: Set<string> },
): SportItem[] {
  const zapytanie = prosty(filter.query.trim());
  const odTygodnia = weekStartOf(ctx.today, ctx.weekStart);
  const doTygodnia = addDays(odTygodnia, 6);

  const lista = items.filter((i) => {
    if (filter.kind === "planned" ? !i.planned : filter.kind !== "all" && i.kind !== filter.kind) return false;
    if (filter.statuses.length > 0 && !filter.statuses.includes(sportStatus(i, ctx.today))) return false;
    if (filter.minEffort > 0 && (i.difficulty ?? 0) < filter.minEffort) return false;
    if (filter.range === "week" && (i.date < odTygodnia || i.date > doTygodnia)) return false;
    if (filter.range === "30" && (i.planned || i.date > ctx.today || i.date < addDays(ctx.today, -29))) return false;
    if (filter.onlyRecords && !ctx.recordKeys?.has(i.key)) return false;
    if (filter.onlyNotes && !i.note?.trim()) return false;
    if (zapytanie && !prosty(i.title).includes(zapytanie)) return false;
    if (filter.scope === "week" && (i.date < odTygodnia || i.date > doTygodnia)) return false;
    if (filter.scope === "records" && !ctx.recordKeys?.has(i.key)) return false;
    return true;
  });

  const znak = filter.sort.dir === "asc" ? 1 : -1;
  // Wartość do porównania; brak wartości zawsze na końcu
  const wartosc = (i: SportItem): number | string | null => {
    switch (filter.sort.by) {
      case "title":
        return prosty(i.title);
      case "distance":
        return i.distanceKm;
      case "duration":
        return i.durationS ?? i.durationMin * 60;
      case "effort":
        return i.difficulty;
      default:
        return `${i.date}${String(i.startMin).padStart(4, "0")}`;
    }
  };
  return [...lista].sort((a, b) => {
    const x = wartosc(a);
    const y = wartosc(b);
    if (x === null && y !== null) return 1;
    if (y === null && x !== null) return -1;
    if (x !== null && y !== null && x !== y) return (x < y ? -1 : 1) * znak;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
}

// Paski „Cel tygodnia”: tylko włączone cele większe od zera
export function weekGoalProgress(
  items: SportItem[],
  profile: SportProfile,
  weekStart: IsoDate,
): { label: string; done: number; goal: number; remainingText: string }[] {
  const s = weekStats(items, weekStart);
  const koniec = weekdayOf(addDays(weekStart, 6)) === 7 ? "niedzieli" : "soboty";
  const wynik = [];
  if (profile.kmGoalOn && profile.weeklyKmGoal > 0) {
    const km = Math.round(s.km * 10) / 10;
    const brak = Math.round((profile.weeklyKmGoal - km) * 10) / 10;
    wynik.push({
      label: "Kilometry",
      done: km,
      goal: profile.weeklyKmGoal,
      remainingText: brak > 0 ? `jeszcze ${formatKm(brak)} km do końca ${koniec}` : "cel osiągnięty",
    });
  }
  if (profile.workoutsGoalOn && profile.weeklyWorkoutsGoal > 0) {
    const brak = profile.weeklyWorkoutsGoal - s.done;
    wynik.push({
      label: "Treningi",
      done: s.done,
      goal: profile.weeklyWorkoutsGoal,
      remainingText: brak > 0 ? `jeszcze ${brak} do końca ${koniec}` : "cel osiągnięty",
    });
  }
  return wynik;
}

// Najbliższy zaplanowany trening od dziś (bez pominiętych)
export function nextTraining(items: SportItem[], today: IsoDate): SportItem | null {
  const plan = items
    .filter((i) => i.planned && i.date >= today && sportStatus(i, today) === "planned")
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));
  return plan[0] ?? null;
}

// n najświeższych rekordów (data malejąco)
export function recentRecords(items: SportItem[], dane: Dane, n: number): Rekord[] {
  return sportRecords(items, dane)
    .sort((a, b) => (a.date === b.date ? 0 : a.date > b.date ? -1 : 1))
    .slice(0, n);
}

// Kafelki nagłówka: tydzień x / y, bieg w miesiącu, tempo, objętość siłowni, pominięte
export function headlineStats(items: SportItem[], dane: Dane, today: IsoDate) {
  const { profile } = dane;
  const tydzien = weekStats(items, weekStartOf(today, profile.weekStart));
  const od = `${today.slice(0, 7)}-01`;
  const doDnia = `${today.slice(0, 7)}-31`;
  const miesiac = wZakresie(items, od, doDnia);
  const s = stats(miesiac);
  const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));
  const gymVolumeKg = miesiac
    .filter((i) => !i.planned && i.kind === "gym")
    .reduce((suma, i) => {
      const serie = dane.setsHistory.find((x) => x.sessionId === i.sessionId)?.sets ?? [];
      return suma + sessionVolume(serie, zMasaCiala, profile.weightKg);
    }, 0);
  return {
    weekDone: tydzien.done,
    weekGoal: profile.workoutsGoalOn && profile.weeklyWorkoutsGoal > 0 ? profile.weeklyWorkoutsGoal : null,
    monthName: MIESIACE[Number(today.slice(5, 7)) - 1],
    monthRunKm: s.km,
    paceS: s.paceS,
    gymVolumeKg,
    skipped: miesiac.filter((i) => sportStatus(i, today) === "skipped").length,
  };
}

// Liczba aktywnych filtrów (plakietka na „Filtruj”)
export const activeFilterCount = (f: SportViewFilter) =>
  (f.statuses.length > 0 ? 1 : 0) + (f.minEffort > 0 ? 1 : 0) + (f.range !== "all" ? 1 : 0) + (f.onlyRecords ? 1 : 0) + (f.onlyNotes ? 1 : 0);

// Komórki wiersza tabeli: dystans lub objętość / kcal, tempo lub serie, czas, wysiłek, notatka
export function tableCells(i: SportItem, dane: Dane, today: IsoDate) {
  const status = sportStatus(i, today);
  const serie = dane.setsHistory.find((x) => x.sessionId === i.sessionId)?.sets ?? [];
  const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));
  const wykonany = status === "done";
  let dist = "—";
  let pace = "—";
  if (i.distanceKm !== null) dist = `${formatKm(i.distanceKm)} km`;
  else if (i.kind === "gym" && wykonany && serie.length > 0) dist = `${formatVolume(sessionVolume(serie, zMasaCiala, dane.profile.weightKg))} kg`;
  else if (i.kind === "other" && wykonany && i.kcal !== null) dist = `≈ ${i.kcal} kcal`;
  if (i.kind === "run" && i.distanceKm && i.durationS) pace = `${formatPace(i.durationS / i.distanceKm)} /km`;
  else if (i.kind === "gym" && serie.length > 0) pace = plPlural(serie.length, "seria", "serie", "serii");
  return {
    status,
    dist,
    pace,
    time: i.durationS !== null ? formatDuration(i.durationS) : "—",
    effort: i.difficulty,
    note: i.note?.trim() || "—",
  };
}

// Wariant „Twój sport” na telefonie: dokładnie jeden włączony sport i nie jest to bieg ani siłownia
export function ownSport(tracked: TrackedSports | undefined): string | null {
  if (!tracked) return null;
  const wlaczone = Object.entries(tracked).filter(([, w]) => w.on).map(([k]) => k);
  return wlaczone.length === 1 && wlaczone[0] !== "run" && wlaczone[0] !== "gym" ? wlaczone[0] : null;
}

// Podtytuł telefonu (MNSport): „Listopad: 42,4 km · 4 siłownie · 2 inne”
export function phoneSubline(items: SportItem[], today: IsoDate): string {
  const s = stats(wZakresie(items, `${today.slice(0, 7)}-01`, `${today.slice(0, 7)}-31`));
  const miesiac = MIESIACE[Number(today.slice(5, 7)) - 1];
  return [
    `${miesiac.charAt(0).toUpperCase()}${miesiac.slice(1)}: ${formatKm(s.km)} km`,
    ...(s.gym ? [plPlural(s.gym, "siłownia", "siłownie", "siłowni")] : []),
    ...(s.other ? [plPlural(s.other, "inny", "inne", "innych")] : []),
  ].join(" · ");
}

// Wykonane treningi bieżącego miesiąca: km biegu, liczba i łączny czas
export function monthTotals(items: SportItem[], today: IsoDate): { km: number; done: number; durationS: number } {
  const s = stats(wZakresie(items, `${today.slice(0, 7)}-01`, `${today.slice(0, 7)}-31`));
  return { km: s.km, done: s.runs + s.gym + s.other, durationS: s.totalS };
}

// „Listopad: 42,4 km biegu · 4 treningi na siłowni · 2 inne sporty · 3 rekordy”
export function sportSubline(items: SportItem[], today: IsoDate, recordCount: number): string {
  const od = `${today.slice(0, 7)}-01`;
  const s = stats(wZakresie(items, od, `${today.slice(0, 7)}-31`));
  const miesiac = MIESIACE[Number(today.slice(5, 7)) - 1];
  return [
    `${miesiac.charAt(0).toUpperCase()}${miesiac.slice(1)}: ${formatKm(s.km)} km biegu`,
    plPlural(s.gym, "trening na siłowni", "treningi na siłowni", "treningów na siłowni"),
    ...(s.other ? [plPlural(s.other, "inny sport", "inne sporty", "innych sportów")] : []),
    ...(recordCount ? [plPlural(recordCount, "rekord", "rekordy", "rekordów")] : []),
  ].join(" · ");
}

// ───────────────────────── Modele ekranu webowego Sport (makieta CMSport) ─────────────────────────

const dwa = (n: number) => String(n).padStart(2, "0");
const godz = (min: number) => `${dwa(Math.floor(min / 60))}:${dwa(min % 60)}`;
const liczba = (n: number) => n.toLocaleString("pl-PL", { maximumFractionDigits: 1 });
const DNI_KROPKA = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
// „czw. 19.11”
export const dzienKropka = (d: IsoDate) => `${DNI_KROPKA[weekdayOf(d)]} ${d.slice(8, 10)}.${d.slice(5, 7)}`;
const wielka = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

// Wpisy jednego sportu z „Twój sport” (null = wszystkie wpisy bez zmian)
export const ownSportItems = (items: SportItem[], own: string | null): SportItem[] =>
  own === null ? items : items.filter((i) => i.kind === "other" && i.title.trim().toLowerCase() === own);

// Liczba serii wpisu siłowego: zapisane serie sesji, a bez nich pozycje szablonu
export function gymSetCount(i: SportItem, dane: Dane): number {
  const zapisane = dane.setsHistory.find((x) => x.sessionId === i.sessionId)?.sets.length ?? 0;
  if (zapisane > 0) return zapisane;
  return dane.templates.find((t) => t.id === i.templateId)?.items.reduce((a, p) => a + p.sets_count, 0) ?? 0;
}

// Karta „Teraz”: blok „od–do”, „do HH:MM” i ile minut za / przed Tobą
export function runningInfo(i: SportItem, nowMin: number) {
  const koniec = i.startMin + i.durationMin;
  const minelo = Math.min(Math.max(nowMin - i.startMin, 0), i.durationMin);
  const zostalo = i.durationMin - minelo;
  return {
    until: `do ${godz(koniec)}`,
    range: `${godz(i.startMin)}–${godz(koniec)}`,
    elapsedMin: minelo,
    remainingMin: zostalo,
    percent: i.durationMin > 0 ? Math.round((minelo / i.durationMin) * 100) : 0,
    elapsedLabel: `${minelo} min za Tobą`,
    remainingLabel: `${zostalo} min zostało`,
  };
}

export type AxisTraining = { key: string; title: string; subtitle: string; kind: SportItem["kind"]; color?: string; status: SportStatus };
export type AxisDay = {
  date: IsoDate;
  weekday: string; // „pon.”
  dayNum: number;
  isToday: boolean;
  doneValue: number; // km zrobione (albo sesje w „Twój sport”)
  plannedValue: number;
  label: string | null; // „10 km” / „1 sesja”; null = brak słupka
  heightPx: number; // wysokość słupka (maks. 92 px)
  dots: { key: string; title: string; kind: SportItem["kind"]; color?: string; planned: boolean }[];
  trainings: AxisTraining[];
};

// Oś tygodnia: dla każdego dnia km zrobione / w planie, treningi bez km jako kropki, przyciski treningów.
// own = true („Twój sport”): wartość to liczba sesji, bez kropek. Wpisy podaj już zawężone (ownSportItems).
export function weekAxis(items: SportItem[], dane: Dane, today: IsoDate, nowMin: number, own: boolean): AxisDay[] {
  const od = weekStartOf(today, dane.profile.weekStart);
  const dni = Array.from({ length: 7 }, (_, k) => addDays(od, k)).map((data) => {
    const wpisy = items
      .filter((i) => i.date === data)
      .sort((a, b) => a.startMin - b.startMin)
      .map((i) => ({ i, status: sportStatus(i, today, nowMin) }));
    const wartosc = (i: SportItem) => (own ? 1 : i.kind === "run" ? (i.distanceKm ?? 0) : 0);
    const zrobione = wpisy.filter((w) => w.status === "done").reduce((a, w) => a + wartosc(w.i), 0);
    const plan = wpisy.filter((w) => w.status === "planned" || w.status === "in_progress").reduce((a, w) => a + wartosc(w.i), 0);
    const dots = own
      ? []
      : wpisy
          .filter((w) => w.status !== "skipped" && wartosc(w.i) === 0)
          .map((w) => ({ key: w.i.key, title: w.i.title, kind: w.i.kind, color: w.i.color, planned: w.status !== "done" }));
    const podpis = (i: SportItem) => {
      if (i.kind === "gym") {
        const serie = gymSetCount(i, dane);
        return serie > 0 ? plPlural(serie, "seria", "serie", "serii") : "";
      }
      if (i.distanceKm !== null) return `${liczba(i.distanceKm)} km`;
      return i.kind === "other" ? i.title : "";
    };
    return {
      date: data,
      weekday: DNI_KROPKA[weekdayOf(data)],
      dayNum: Number(data.slice(8, 10)),
      isToday: data === today,
      doneValue: zrobione,
      plannedValue: plan,
      label: zrobione + plan > 0 ? (own ? plPlural(zrobione + plan, "sesja", "sesje", "sesji") : `${liczba(zrobione + plan)} km`) : null,
      heightPx: 0,
      dots,
      trainings: wpisy.map((w) => ({ key: w.i.key, title: w.i.title, subtitle: podpis(w.i), kind: w.i.kind, color: w.i.color, status: w.status })),
    };
  });
  // Wysokość: suma dnia / maks. · 1,1 · 92 px (maks. co najmniej 10 km albo 1 sesja)
  const maks = Math.max(...dni.map((d) => d.doneValue + d.plannedValue), own ? 1 : 10) * 1.1;
  return dni.map((d) => ({ ...d, heightPx: ((d.doneValue + d.plannedValue) / maks) * 92 }));
}

// Karta „Cel tygodnia”: pasek celu, treningi, plakietka nagłówka, tytuł i opis
export function weekGoal(
  items: SportItem[],
  dane: Dane,
  today: IsoDate,
  nowMin: number,
  // „Twój sport”: nazwa sportu i cel sesji (null = brak celu)
  own: { name: string; goal: number | null } | null,
) {
  const { profile } = dane;
  const od = weekStartOf(today, profile.weekStart);
  const koniec = addDays(od, 6);
  const wTygodniu = items.filter((i) => i.date >= od && i.date <= koniec).map((i) => ({ i, status: sportStatus(i, today, nowMin) }));
  const zrobione = wTygodniu.filter((w) => w.status === "done");
  const wPlanie = wTygodniu.filter((w) => w.status === "planned" || w.status === "in_progress");
  const trwa = wTygodniu.find((w) => w.status === "in_progress")?.i ?? null;
  const zaokr = (n: number) => Math.round(n * 10) / 10;
  const tytulBiegow = (w: { i: SportItem }[]) => w.filter((x) => x.i.kind === "run").reduce((a, x) => a + (x.i.distanceKm ?? 0), 0);

  let cel: number | null;
  let zrobioneWartosc: number;
  let planWartosc: number;
  if (own) {
    cel = own.goal !== null && own.goal > 0 ? own.goal : null;
    zrobioneWartosc = zrobione.length;
    planWartosc = wPlanie.length;
  } else {
    cel = profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null;
    zrobioneWartosc = zaokr(tytulBiegow(zrobione));
    planWartosc = zaokr(tytulBiegow(wPlanie));
  }

  let bar = null;
  if (cel !== null) {
    const brak = Math.max(0, zaokr(cel - zrobioneWartosc - planWartosc));
    const zrobionePct = Math.min(100, (zrobioneWartosc / cel) * 100);
    const planPct = Math.max(0, Math.min(100 - zrobionePct, (planWartosc / cel) * 100));
    bar = {
      label: own ? wielka(own.name) : "Bieg",
      done: zrobioneWartosc,
      planned: planWartosc,
      goal: cel,
      missing: brak,
      donePct: zrobionePct,
      planPct,
      missingPct: Math.min(100 - zrobionePct - planPct, (brak / cel) * 100),
      counterText: own ? `${wielka(own.name)} ${zrobioneWartosc} / ${plPlural(cel, "sesja", "sesje", "sesji")}` : `${liczba(zrobioneWartosc)} / ${liczba(cel)} km`,
      withPlanText: own ? `z planem ${zrobioneWartosc + planWartosc} z ${cel}` : `z planem ${liczba(zrobioneWartosc + planWartosc)} km`,
      missingBadge: brak > 0 ? (own ? `brakuje ${brak} sesji` : `brakuje ${liczba(brak)} km`) : null,
      aria: own
        ? `${wielka(own.name)}: ${zrobioneWartosc} z ${cel}, w planie ${planWartosc}`
        : `Bieg: ${liczba(zrobioneWartosc)} z ${liczba(cel)} km, w planie ${liczba(planWartosc)} km`,
    };
  }

  const treningi =
    !own && profile.workoutsGoalOn && profile.weeklyWorkoutsGoal > 0
      ? { done: zrobione.length, goal: profile.weeklyWorkoutsGoal, planned: wPlanie.length, text: `Treningi: ${zrobione.length} / ${profile.weeklyWorkoutsGoal} · ${wPlanie.length} w planie` }
      : null;

  const dniDoKonca = Math.round((Date.parse(koniec) - Date.parse(today)) / 86400000);
  const osiagniety = bar !== null && zrobioneWartosc >= bar.goal;
  const jednostka = own ? "sesji" : "km";
  const headBadge =
    bar === null ? null : osiagniety ? "Cel tygodnia osiągnięty" : bar.missing === 0 ? "Plan tygodnia pokrywa cel" : `Brakuje ${own ? bar.missing : liczba(bar.missing)} ${jednostka} do celu`;

  let title: string;
  let description: string;
  if (own) {
    const zostalo = (cel ?? 0) - zrobioneWartosc;
    title = cel === null ? `${wielka(own.name)} w tym tygodniu` : zostalo <= 0 ? "Cel tygodnia osiągnięty" : zostalo === 1 ? "Jedna sesja do celu tygodnia" : `${plPlural(zostalo, "sesja", "sesje", "sesji")} do celu tygodnia`;
    const najblizsza = nextTraining(items, today);
    description = najblizsza ? `Najbliższa sesja: ${najblizsza.title}, ${dzienKropka(najblizsza.date)} o ${godz(najblizsza.startMin)}.` : "Brak zaplanowanych sesji w tym tygodniu.";
  } else if (trwa) {
    title = trwa.kind === "run" ? (trwa.distanceKm !== null ? `Teraz biegniesz ${liczba(trwa.distanceKm)} km` : "Teraz biegniesz") : `Teraz: ${trwa.title}`;
    const dni = dniDoKonca === 0 ? "Dziś ostatni dzień tygodnia." : dniDoKonca === 1 ? "Do końca tygodnia został 1 dzień." : `Do końca tygodnia zostało ${dniDoKonca} dni.`;
    const pokrywa = bar === null || bar.missing === 0 ? "Plan pokrywa cel" : "Plan nie pokrywa celu";
    description = `${dni} ${pokrywa}: jeszcze ${liczba(tytulBiegow(wPlanie))} km biegu i ${plPlural(wPlanie.length, "trening", "treningi", "treningów")}.`;
  } else {
    title = osiagniety ? "Cel tygodnia osiągnięty" : zrobione.some((w) => w.i.kind === "run") ? "Bieg zapisany, cel coraz bliżej" : "Cel tygodnia przed Tobą";
    description =
      bar === null
        ? "Ustaw cel kilometrów w Ustawieniach → Twój sport."
        : osiagniety
          ? "Cel osiągnięty — reszta tygodnia to bonus."
          : `Zostało ${liczba(zaokr(bar.goal - zrobioneWartosc))} km do celu${bar.missing === 0 ? " — plan tygodnia go pokrywa" : ""}.`;
  }

  return {
    range: `${Number(od.slice(8, 10))}–${Number(koniec.slice(8, 10))} ${MIESIACE[Number(koniec.slice(5, 7)) - 1].slice(0, 3)}`,
    bar,
    workouts: treningi,
    headBadge,
    title,
    description,
    running: trwa,
  };
}

// Nadchodzące: planowane od dziś rosnąco (bez trwających i pominiętych); to = ostatni dzień zakresu (opcjonalnie)
export function upcoming(items: SportItem[], dane: Dane, today: IsoDate, nowMin: number, to?: IsoDate) {
  return items
    .filter((i) => i.planned && i.date >= today && (!to || i.date <= to) && sportStatus(i, today, nowMin) === "planned")
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin))
    .map((i, k) => {
      let meta: string;
      if (i.kind === "run") meta = i.distanceKm !== null ? `Bieg · plan ${liczba(i.distanceKm)} km` : "Bieg";
      else if (i.kind === "gym") {
        const szablon = dane.templates.find((t) => t.id === i.templateId)?.name;
        const serie = gymSetCount(i, dane);
        meta = ["Siłownia", ...(szablon ? [`szablon ${szablon}`] : []), ...(serie > 0 ? [plPlural(serie, "seria", "serie", "serii")] : [])].join(" · ");
      } else meta = `${i.title} · ${i.distanceKm !== null ? `${liczba(i.distanceKm)} km` : `${godz(i.startMin)}–${godz(i.startMin + i.durationMin)}`}`;
      return { item: i, key: i.key, first: k === 0, dayNum: Number(i.date.slice(8, 10)), weekday: DNI_KROPKA[weekdayOf(i.date)], dateLabel: dzienKropka(i.date), title: i.title, meta };
    });
}

// Suma tygodnia w siatce miesiąca Kalendarza: km (albo sesje), pasek względem celu i podpis.
// month ('YYYY-MM') ogranicza liczenie do dni tego miesiąca, jak w makiecie.
export function calendarWeekSummary(
  items: SportItem[],
  weekStartDate: IsoDate,
  today: IsoDate,
  nowMin: number,
  opts: { month?: string; goal: number | null; own: boolean },
) {
  const koniec = addDays(weekStartDate, 6);
  const wpisy = items
    .filter((i) => i.date >= weekStartDate && i.date <= koniec && (!opts.month || i.date.startsWith(opts.month)))
    .map((i) => ({ i, status: sportStatus(i, today, nowMin) }));
  const zrobione = wpisy.filter((w) => w.status === "done");
  const plan = wpisy.filter((w) => w.status === "planned" || w.status === "in_progress");
  const km = zrobione.filter((w) => w.i.kind === "run").reduce((a, w) => a + (w.i.distanceKm ?? 0), 0);
  const planKm = plan.filter((w) => w.i.kind === "run").reduce((a, w) => a + (w.i.distanceKm ?? 0), 0);
  const przyszly = weekStartDate > today;
  const n = zrobione.length;
  const pn = plan.length;
  const wartosc = opts.own ? n : km;
  const wartoscPlan = opts.own ? pn : planKm;
  let caption = "bez treningów";
  if (przyszly && !n && !pn) caption = "nic w planie";
  else if (n && pn) caption = `${n} zrob. · ${pn} w planie`;
  else if (n) caption = plPlural(n, "trening", "treningi", "treningów");
  else if (pn) caption = `${pn} w planie`;
  const donePct = opts.goal ? Math.min(100, (wartosc / opts.goal) * 100) : 0;
  return {
    label: `tydz. ${isoWeekNumber(addDays(weekStartDate, 3))}`,
    state: przyszly ? ("future" as const) : koniec >= today ? ("current" as const) : ("past" as const),
    value: przyszly && !wartosc && !pn ? "—" : opts.own ? `${n} ses.` : `${formatKm(km)} km`,
    caption,
    // Pasek tylko dla bieżących i minionych tygodni z celem
    bar: przyszly || !opts.goal ? null : { donePct, planPct: Math.max(0, Math.min(100 - donePct, (wartoscPlan / opts.goal) * 100)) },
  };
}

// Podtytuł nagłówka weba: nowe konto, „Twój sport” albo zwykły (sportSubline)
export function webSubline(items: SportItem[], today: IsoDate, recordCount: number, own: string | null): string {
  if (items.length === 0) return "Jeszcze bez treningów";
  if (own === null) return sportSubline(items, today, recordCount);
  const sesje = ownSportItems(items, own).filter((i) => !i.planned && i.date.startsWith(today.slice(0, 7))).length;
  return `Twój sport: ${wielka(own)} · ${MIESIACE[Number(today.slice(5, 7)) - 1]} · ${plPlural(sesje, "sesja", "sesje", "sesji")}`;
}

const MIESIAC_W = ["styczniu", "lutym", "marcu", "kwietniu", "maju", "czerwcu", "lipcu", "sierpniu", "wrześniu", "październiku", "listopadzie", "grudniu"];

export type KpiDelta = { text: string; dir: "up" | "down" | "flat" } | null;
export type KpiCard = {
  key: string;
  label: string;
  value: number; // do Number Tickera
  valueText: string; // „42,4”, „19 260”, „6/10”
  unit: string | null;
  delta: KpiDelta;
  caption: string;
  badge?: string; // żółte „nowe” przy Rekordach
};

const kierunek = (r: number): "up" | "down" | "flat" => (r > 0 ? "up" : r < 0 ? "down" : "flat");

// Cztery karty liczb miesiąca z różnicą do poprzedniego.
// shortcut: poprzedni miesiąc liczony z wpisów wczytanych na ekran (siatka miesiąca + 12 tygodni);
// dla starszego miesiąca niż 12 tygodni różnica znika (delta = null), do rozszerzenia wczytywaniem.
// „najlepszy miesiąc od …” liczy tylko aktualnie obowiązujące rekordy (nie ich historię).
export function kpiMonth(items: SportItem[], dane: Dane, today: IsoDate, own: string | null): KpiCard[] {
  const miesiac = today.slice(0, 7);
  const [r, m] = miesiac.split("-").map(Number);
  const poprzedni = m === 1 ? `${r - 1}-12` : `${r}-${dwa(m - 1)}`;
  const wMiesiacu = (mm: string) => items.filter((i) => i.date.startsWith(mm));
  const teraz = wMiesiacu(miesiac);
  const przedtem = wMiesiacu(poprzedni);
  const nazwaPoprzedniego = MIESIACE[Number(poprzedni.slice(5, 7)) - 1];
  const zrobione = (l: SportItem[]) => l.filter((i) => !i.planned);

  if (own !== null) {
    const sesje = zrobione(teraz);
    const poprz = zrobione(przedtem);
    const czasS = (l: SportItem[]) => l.reduce((a, i) => a + (i.durationS ?? i.durationMin * 60), 0);
    const trudnosci = (l: SportItem[]) => l.flatMap((i) => (i.difficulty !== null ? [i.difficulty] : []));
    const srednia = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
    const sr = srednia(trudnosci(sesje));
    const srPoprz = srednia(trudnosci(poprz));
    const roznica = (a: number, b: number, jednostka: string): KpiDelta => (poprz.length === 0 ? null : { text: `${Math.abs(a - b)}${jednostka}`, dir: kierunek(a - b) });
    const pominiete = teraz.filter((i) => sportStatus(i, today) === "skipped").length;
    return [
      { key: "sessions", label: "Sesje", value: sesje.length, valueText: String(sesje.length), unit: null, delta: roznica(sesje.length, poprz.length, ""), caption: `${nazwaPoprzedniego}: ${poprz.length}` },
      {
        key: "time",
        label: "Czas",
        value: Math.round(czasS(sesje) / 60),
        valueText: czas(czasS(sesje)),
        unit: null,
        delta: poprz.length === 0 ? null : { text: `${Math.abs(Math.round((czasS(sesje) - czasS(poprz)) / 60))} min`, dir: kierunek(czasS(sesje) - czasS(poprz)) },
        caption: `${nazwaPoprzedniego}: ${czas(czasS(poprz))}`,
      },
      {
        key: "effort",
        label: "Śr. trudność",
        value: sr ?? 0,
        valueText: sr !== null ? `${liczba(sr)}/10` : "—",
        unit: null,
        delta: sr !== null && srPoprz !== null ? { text: liczba(Math.abs(sr - srPoprz)), dir: kierunek(sr - srPoprz) } : null,
        caption: srPoprz !== null ? `${nazwaPoprzedniego}: ${liczba(srPoprz)}/10` : "brak porównania",
      },
      { key: "skipped", label: "Pominięte", value: pominiete, valueText: String(pominiete), unit: null, delta: null, caption: "plany bez wpisu" },
    ];
  }

  // Bieg
  const s = stats(teraz);
  const sPoprz = stats(przedtem);
  // Siłownia: objętość i serie z historii serii
  const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));
  const objetosc = (l: SportItem[]) => {
    let kg = 0;
    let serie = 0;
    for (const i of l.filter((x) => !x.planned && x.kind === "gym")) {
      const sety = dane.setsHistory.find((x) => x.sessionId === i.sessionId)?.sets ?? [];
      kg += sessionVolume(sety, zMasaCiala, dane.profile.weightKg);
      serie += sety.length;
    }
    return { kg: Math.round(kg), serie };
  };
  const vol = objetosc(teraz);
  const volPoprz = objetosc(przedtem);
  const wykonane = zrobione(teraz).length;
  const wykonanePoprz = zrobione(przedtem).length;
  const pominiete = teraz.filter((i) => sportStatus(i, today) === "skipped").length;
  // Rekordy miesiąca i „najlepszy miesiąc od …”
  const rekordy = sportRecords(items, dane);
  const ileWMiesiacu = (mm: string) => rekordy.filter((x) => x.date.startsWith(mm)).length;
  const rekordyTeraz = ileWMiesiacu(miesiac);
  let naj = "";
  if (rekordyTeraz > 0) {
    const wczesniejsze = [...new Set(rekordy.map((x) => x.date.slice(0, 7)))].filter((mm) => mm < miesiac).sort().reverse();
    const lepszy = wczesniejsze.find((mm) => ileWMiesiacu(mm) >= rekordyTeraz);
    naj = lepszy ? `najlepszy miesiąc od ${MIESIACE[Number(lepszy.slice(5, 7)) - 1]}` : "najlepszy miesiąc w historii";
  } else naj = "bez nowych rekordów";

  return [
    {
      key: "run",
      label: `Bieg w ${MIESIAC_W[m - 1]}`,
      value: Math.round(s.km * 10) / 10,
      valueText: formatKm(s.km),
      unit: "km",
      delta: przedtem.length === 0 ? null : { text: `${formatKm(Math.abs(s.km - sPoprz.km))} km`, dir: kierunek(Math.round((s.km - sPoprz.km) * 10)) },
      caption: `${nazwaPoprzedniego}: ${formatKm(sPoprz.km)} km`,
    },
    {
      key: "gym",
      label: "Objętość siłowni",
      value: vol.kg,
      valueText: formatVolume(vol.kg),
      unit: "kg",
      delta: volPoprz.kg === 0 ? null : { text: `${Math.abs(Math.round(((vol.kg - volPoprz.kg) / volPoprz.kg) * 100))}%`, dir: kierunek(vol.kg - volPoprz.kg) },
      caption: `${plPlural(s.gym, "trening", "treningi", "treningów")} · ${plPlural(vol.serie, "seria", "serie", "serii")}`,
    },
    {
      key: "done",
      label: "Treningi zrobione",
      value: wykonane,
      valueText: String(wykonane),
      unit: null,
      delta: przedtem.length === 0 ? null : { text: String(Math.abs(wykonane - wykonanePoprz)), dir: kierunek(wykonane - wykonanePoprz) },
      caption: `pominięte: ${pominiete}`,
    },
    { key: "records", label: "Rekordy", value: rekordyTeraz, valueText: String(rekordyTeraz), unit: null, delta: null, caption: naj, badge: rekordyTeraz > 0 ? "nowe" : "—" },
  ];
}

// Kafelki karty „Twój sport”: ostatnia sesja (z notatką), średnia sesja, średnia trudność
export function ownTiles(items: SportItem[], today: IsoDate) {
  const miesiac = today.slice(0, 7);
  const zrobione = items.filter((i) => !i.planned && i.date <= today).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));
  const wMiesiacu = zrobione.filter((i) => i.date.startsWith(miesiac));
  const ostatnia = zrobione.at(-1) ?? null;
  const trudnosci = wMiesiacu.flatMap((i) => (i.difficulty !== null ? [i.difficulty] : []));
  const sredniaS = wMiesiacu.length ? wMiesiacu.reduce((a, i) => a + (i.durationS ?? i.durationMin * 60), 0) / wMiesiacu.length : null;
  return {
    last: { label: "Ostatnia sesja", value: ostatnia ? ostatnia.note?.trim() || ostatnia.title : "—", caption: ostatnia ? dzienKropka(ostatnia.date) : "brak sesji" },
    avgSession: { label: "Śr. sesja", value: sredniaS !== null ? czas(sredniaS) : "—", caption: `${plPlural(wMiesiacu.length, "sesja", "sesje", "sesji")} w ${MIESIAC_W[Number(miesiac.slice(5, 7)) - 1]}` },
    avgEffort: {
      label: "Śr. trudność",
      value: trudnosci.length ? `${liczba(trudnosci.reduce((a, b) => a + b, 0) / trudnosci.length)}/10` : "—",
      caption: ostatnia?.difficulty != null ? `ostatnio ${ostatnia.difficulty}/10` : "brak ocen",
    },
  };
}
