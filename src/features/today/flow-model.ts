// „02 · Przebieg dnia” (Dziś wg „Rhytm Data Design”): wiersze tabeli, tryb ekranu, podsumowanie
// liczb, pasek 06–24, cele „Co z resztą?” i szablon dnia. Reguły: spec makiety §3–4, spec Decyzje 2, 6–8, 10.
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { minutesNow } from "@/features/calendar/load-calendar";
import type { Occurrence } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import type { HabitBlockItem } from "@/features/habits/block-items";
import type { Checks, Habit } from "@/features/habits/model";
import { dueToday } from "@/features/habits/overview-model";
import { sleepMinutes, type SleepLog } from "@/features/habits/sleep";
import type { TodayTripData } from "@/features/travel/load-travel";
import { clockInstant, flightLegs, legInstants, planInstant } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import { POWODY, type TodayBlock } from "./status-model";

export type FlowMode = "new" | "free" | "evening" | "ended" | "day";

export type FlowState =
  | "done"
  | "partial"
  | "missed"
  | "pending"
  | "ask"
  | "running"
  | "planned"
  | "habit"
  | "habitDone"
  | "sleep"
  | "sleepPlan"
  | "trip"
  | "tripPast";

// Bloki wyjazdu: własna pozycja filtra i kolor, bo nie mają kategorii użytkownika
export const TRIP_CATEGORY = { id: "podroze", name: "Podróże", pastel: "#7fb4c2" };

export type FlowRow = {
  key: string;
  kind: "block" | "habit" | "sleep" | "trip";
  state: FlowState;
  // Minuty od północy dnia dziś (sen z ostatniej nocy zaczyna się na minusie); nawyk: endMin = startMin
  startMin: number;
  endMin: number;
  time: string; // „10:00–12:30”, „08:00”, „wczoraj”, „23:40–07:20”, „od 23:30”
  title: string;
  sub: string; // nazwa kategorii, „nawyk” albo opis snu
  categoryId: string | null;
  dur: string; // „2,5 h”, „7:40 h”, „” dla nawyku
  next: string; // kolumna „co dalej”
  isNext: boolean; // pierwszy blok w planie, gdy nic nie trwa („następny · za 2:10”)
  future: boolean; // wiersz po trwającym bloku (szarzejszy)
  yesterday: boolean;
  block: TodayBlock | null;
  habitId: string | null;
  goal?: { qty: number; unit: string }; // cel nawyku ilościowego
};

const pad = (n: number) => String(n).padStart(2, "0");
// 130 → „2:10”
const hm = (min: number) => `${Math.floor(min / 60)}:${pad(min % 60)}`;
// 150 → „2,5 h” (ćwiartki godziny)
const godziny = (min: number) => `${String(Math.round(min / 15) / 4).replace(".", ",")} h`;
const zegar = (min: number, clock: "24" | "12") => {
  const m = ((min % 1440) + 1440) % 1440;
  return formatClockTime(Math.floor(m / 60), m % 60, clock);
};
const minutyZ = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// Liczby dnia: karta „Bloki dziś”, „Czas w blokach”, lgSum i „Podsumuj dzień N”.
// Zrobione = zrobione + częściowo; pending liczy też niepotwierdzone z wczoraj.
export function dayCounts(blocks: TodayBlock[], today: IsoDate) {
  const dzis = blocks.filter((b) => b.day === today);
  const zrobione = dzis.filter((b) => b.status === "done" || b.status === "partial");
  const wczoraj = blocks.filter((b) => b.day === addDays(today, -1) && b.status === "pending").length;
  const pendingToday = dzis.filter((b) => b.status === "pending").length;
  return {
    total: dzis.length,
    done: zrobione.length,
    running: dzis.filter((b) => b.status === "running").length,
    planned: dzis.filter((b) => b.status === "planned").length,
    pending: pendingToday + wczoraj,
    doneMin: zrobione.reduce((s, b) => s + b.durationMin, 0),
    planMin: dzis.reduce((s, b) => s + b.durationMin, 0),
  };
}

// „2 zrobione · 1 trwa · 3 przed Tobą · 1 do potwierdzenia”; bez bloków dziś: „dzień bez bloków”
export function lgSum(c: ReturnType<typeof dayCounts>, onTrip = false): string {
  if (c.total === 0) return onTrip ? "dziś tylko wyjazd" : "dzień bez bloków";
  const trwa = c.running === 0 ? "" : c.running === 1 ? "1 trwa · " : `${c.running} trwają · `;
  return `${c.done} zrobione · ${trwa}${c.planned} przed Tobą${c.pending ? ` · ${c.pending} do potwierdzenia` : ""}`;
}

// Tryb ekranu z danych i zegara (spec, Decyzja 10). `isNew` = brak bloków, nawyków i snu w ogóle.
// endedKey: blok, który skończył się < 2 h temu i czeka na decyzję (wiersz „ask”).
// Ustawienia potwierdzania (Ustawienia → Kalendarz): bez pytania nie ma trybu „ended”,
// tryb wieczorny od eveningSummaryMin albo wcale. Posiłki do potwierdzenia włączają go także bez bloków do decyzji.
export function flowMode(input: {
  blocks: TodayBlock[];
  today: IsoDate;
  nowMin: number;
  isNew: boolean;
  confirmAsk?: boolean;
  eveningSummary?: boolean;
  eveningSummaryMin?: number;
  meals?: number;
  // Trwa wyjazd: dzień bez bloków nie jest „wolnym dniem” ani pustym kontem
  onTrip?: boolean;
}): { mode: FlowMode; endedKey: string | null; summarized: boolean } {
  const { blocks, today, nowMin, confirmAsk = true, eveningSummary = true, eveningSummaryMin = 1260, meals = 0, onTrip = false } = input;
  const c = dayCounts(blocks, today);
  const skonczony = blocks
    .filter((b) => b.day === today && b.status === "pending")
    .filter((b) => b.startMin + b.durationMin <= nowMin && nowMin < b.startMin + b.durationMin + 120)
    .sort((a, b) => b.startMin + b.durationMin - (a.startMin + a.durationMin))[0];
  // Wszystkie dzisiejsze bloki rozstrzygnięte, nic z wczoraj nie czeka
  const podsumowany = c.total > 0 && c.running + c.planned + c.pending === 0;
  if (input.isNew && c.total === 0 && !onTrip) return { mode: "new", endedKey: null, summarized: false };
  const wieczor = eveningSummary && nowMin >= eveningSummaryMin;
  if (c.total === 0 && !(wieczor && meals > 0)) return { mode: onTrip ? "day" : "free", endedKey: null, summarized: false };
  if (wieczor && (c.pending + meals > 0 || podsumowany)) {
    return { mode: "evening", endedKey: null, summarized: c.pending + meals === 0 };
  }
  // „Koniec bloku” tylko, gdy nic nie trwa (makieta: tryb ended to chwila między blokami)
  if (confirmAsk && skonczony && c.running === 0) return { mode: "ended", endedKey: skonczony.key, summarized: false };
  return { mode: "day", endedKey: null, summarized: false };
}

// Wiersze „Przebiegu dnia” posortowane jak w makiecie: wczoraj, sen nocny, bloki i nawyki po godzinie, planowany sen.
export function flowRows(input: {
  blocks: TodayBlock[];
  categories: CategoryRow[];
  habits: Habit[];
  checks: Checks;
  weekStart: "mon" | "sun";
  // Nawyki w blokach (habitItemsByOccurrence)
  habitItems?: Map<string, HabitBlockItem[]>;
  sleepLogs: SleepLog[];
  sleepGoalMin: number;
  sleepBedtime: string; // 'HH:MM'
  today: IsoDate;
  nowMin: number;
  timezone: string;
  clock: "24" | "12";
  mode: FlowMode;
  endedKey: string | null;
  trip?: TodayTripData | null;
}): FlowRow[] {
  const { today, nowMin, clock } = input;
  const kategorie = new Map(input.categories.map((c) => [c.id, c.name]));
  const wiersze: FlowRow[] = [];
  const pusty = { isNext: false, future: false, yesterday: false, block: null, habitId: null, categoryId: null };

  // 1. Niepotwierdzone z wczoraj (Decyzja 8): znikają po decyzji
  for (const b of input.blocks) {
    if (b.day !== addDays(today, -1) || b.status !== "pending") continue;
    wiersze.push({
      ...pusty,
      key: b.key,
      kind: "block",
      state: "pending",
      startMin: -1,
      endMin: -1,
      time: "wczoraj",
      title: b.title,
      sub: (b.categoryId && kategorie.get(b.categoryId)) || "",
      categoryId: b.categoryId,
      dur: godziny(b.durationMin),
      next: "potwierdź",
      yesterday: true,
      block: b,
    });
  }

  // 2. Ostatnia noc (Decyzja 7)
  const noc = input.sleepLogs.find((l) => l.date === today);
  const cel = input.sleepGoalMin;
  if (noc) {
    const dlugosc = sleepMinutes(noc.sleptAt, noc.wokeAt) ?? 0;
    const pobudka = minutyZ(noc.wokeAt);
    wiersze.push({
      ...pusty,
      key: `sen:${today}`,
      kind: "sleep",
      state: "sleep",
      startMin: pobudka - dlugosc,
      endMin: pobudka,
      time: `${zegar(minutyZ(noc.sleptAt), clock)}–${zegar(pobudka, clock)}`,
      title: "Sen",
      sub: dlugosc < cel ? `${cel - dlugosc} min poniżej celu ${hm(cel)}` : `cel ${hm(cel)} osiągnięty`,
      dur: `${hm(dlugosc)} h`,
      next: "",
    });
  }

  // 3. Bloki dziś
  for (const b of input.blocks) {
    if (b.day !== today) continue;
    const koniec = b.startMin + b.durationMin;
    const state: FlowState =
      b.status === "pending" && input.mode === "ended" && b.key === input.endedKey ? "ask" : b.status;
    let next = "";
    if (state === "done") {
      next = "zrobione";
      // Zakończone w trakcie bloku: „12 min przed czasem” / „o czasie”
      if (b.decidedAt && todayIso(input.timezone, new Date(b.decidedAt)) === b.day) {
        const kiedy = minutesNow(input.timezone, new Date(b.decidedAt));
        if (kiedy >= b.startMin && kiedy <= koniec) {
          next += koniec - kiedy > 1 ? ` · ${koniec - kiedy} min przed czasem` : " · o czasie";
        }
      }
    } else if (state === "partial") next = "częściowo";
    else if (state === "missed") next = `niezrobione${b.reason ? ` · ${POWODY[b.reason].toLowerCase()}` : ""}`;
    else if (state === "pending") next = "potwierdź";
    else if (state === "ask") next = `skończył się o ${zegar(koniec, clock)}`;
    else if (state === "planned") next = b.startMin > nowMin ? `za ${hm(b.startMin - nowMin)}` : "";
    wiersze.push({
      ...pusty,
      key: b.key,
      kind: "block",
      state,
      startMin: b.startMin,
      endMin: koniec,
      time: `${zegar(b.startMin, clock)}–${zegar(koniec, clock)}`,
      title: b.title,
      sub: (b.categoryId && kategorie.get(b.categoryId)) || "",
      categoryId: b.categoryId,
      dur: godziny(b.durationMin),
      next,
      block: b,
    });
  }

  // 4. Nawyki z godziną (decyzja Mejsona: bez godziny tylko w „04 · Nawyki”)
  // Nawyk widoczny w dzisiejszym bloku nie ma osobnego wiersza
  const wBlokach = new Set(
    input.blocks.filter((b) => b.day === today).flatMap((b) => (input.habitItems?.get(b.key) ?? []).map((n) => n.habit.id)),
  );
  for (const h of input.habits) {
    if (!h.remindAt || wBlokach.has(h.id) || !dueToday(h, input.checks, today, input.weekStart)) continue;
    const start = minutyZ(h.remindAt);
    const zrobiony = input.checks.get(h.id)?.has(today) ?? false;
    wiersze.push({
      ...pusty,
      key: `nawyk:${h.id}`,
      kind: "habit",
      state: zrobiony ? "habitDone" : "habit",
      startMin: start,
      endMin: start,
      time: zegar(start, clock),
      title: h.name,
      sub: "nawyk",
      dur: "",
      next: zrobiony ? "zrobiony" : start > nowMin ? `za ${hm(start - nowMin)}` : "po czasie",
      habitId: h.id,
      ...(h.goalQty && h.goalUnit ? { goal: { qty: h.goalQty, unit: h.goalUnit } } : {}),
    });
  }

  // 5. Planowany sen (Decyzja 7); pora po północy idzie na koniec dnia
  let pora = minutyZ(input.sleepBedtime);
  if (pora < 720) pora += 1440;
  wiersze.push({
    ...pusty,
    key: `sen-plan:${today}`,
    kind: "sleep",
    state: "sleepPlan",
    startMin: pora,
    endMin: pora + cel,
    time: `od ${zegar(pora, clock)}`,
    title: "Sen",
    sub: `cel ${hm(cel)} · pobudka ${zegar(pora + cel, clock)}`,
    dur: `${hm(cel)} h`,
    next: pora > nowMin ? `za ${hm(pora - nowMin)}` : "",
  });

  // 6. Bloki wyjazdu z Kalendarza (Podróże, r. 33): bez potwierdzania i poza liczbami dnia
  const { trip } = input;
  const loty = trip ? flightLegs(trip.trip.data, trip.context.timezone) : [];
  // Zegar i wpis bywają w różnych strefach (przed lądowaniem, po wylocie do domu), więc porównujemy chwile
  const teraz = trip ? clockInstant({ today, nowMin, timezone: input.timezone }) : 0;
  for (const e of trip?.events ?? []) {
    if (!trip || e.startMin === null || e.endMin === null) continue;
    const lot = loty.find((l) => l.bookingId === e.bookingId && l.leg === e.leg);
    const start = planInstant(trip.trip.data, e.date, e.startMin, trip.context.timezone);
    const chwile = lot ? legInstants(lot) : { start, end: start + e.endMin - e.startMin };
    const [za, koniec] = [chwile.start - teraz, chwile.end - teraz];
    wiersze.push({
      ...pusty,
      key: e.key,
      kind: "trip",
      state: koniec <= 0 ? "tripPast" : "trip",
      startMin: e.startMin,
      endMin: e.endMin,
      time: e.time,
      title: e.title,
      sub: TRIP_CATEGORY.name,
      categoryId: TRIP_CATEGORY.id,
      dur: lot?.durationMin && e.part !== "second" ? `${hm(lot.durationMin)} h` : godziny(e.endMin - e.startMin),
      next: za > 0 ? `za ${hm(za)}` : koniec <= 0 ? "za Tobą" : "teraz",
    });
  }

  // Kolejność jak w makiecie: wczoraj (-1), sen nocny (0), reszta po starcie; nawyk po bloku o tej samej godzinie
  const klucz = (r: FlowRow) =>
    r.yesterday ? -2 : r.state === "sleep" ? -1 : r.kind === "habit" ? r.startMin + 0.01 : r.startMin;
  wiersze.sort((a, b) => klucz(a) - klucz(b));

  // „następny” tylko, gdy nic nie trwa (skrypt makiety); wiersze po trwającym są szarzejsze
  const trwa = wiersze.some((r) => r.state === "running");
  const pierwszy = trwa ? undefined : wiersze.find((r) => r.state === "planned" || (r.state === "trip" && r.next !== "teraz"));
  if (pierwszy) {
    pierwszy.isNext = true;
    pierwszy.next = `następny · ${pierwszy.next}`;
  }
  let poTrwajacym = false;
  for (const r of wiersze) {
    if (r.state === "running") poTrwajacym = true;
    else if (poTrwajacym) r.future = true;
  }
  return wiersze;
}

// Pasek 06–24: pozycje w % szerokości (06:00 = 0, 24:00 = 100), poza zakresem przycięte.
export function flowBar(rows: FlowRow[], nowMin: number) {
  const pos = (a: number, b: number) => {
    const A = Math.min(Math.max(a, 360), 1440);
    const B = Math.min(Math.max(b, 360), 1440);
    return { left: ((A - 360) / 1080) * 100, width: ((B - A) / 1080) * 100 };
  };
  const segments = rows
    .filter((r) => !r.yesterday && r.kind !== "habit")
    .map((r) => ({ key: r.key, kind: r.kind, state: r.state, categoryId: r.categoryId, ...pos(r.startMin, r.endMin) }))
    .filter((s) => s.width > 0);
  const habits = rows
    .filter((r) => r.kind === "habit")
    .map((r) => ({ key: r.key, habitId: r.habitId!, title: r.title, time: r.time, done: r.state === "habitDone", left: pos(r.startMin, r.startMin).left }));
  return { segments, habits, now: pos(nowMin, nowMin).left };
}

export type FinishTarget = { blockId: string; date: IsoDate; day: IsoDate; startMin: number; title: string };

// „Co z resztą?” (spec, Decyzja 2): jutro to samo wystąpienie bloku, inaczej pierwszy jutrzejszy blok
// tej kategorii; „następny” = najbliższe przyszłe wystąpienie bloku tej kategorii. null → opcja wyłączona.
// shortcut: szuka tylko w oknie danych Dziś (do końca bieżącego miesiąca/tygodnia), dalsze bloki nie są brane pod uwagę
export function finishTargets(input: {
  occurrences: Occurrence[];
  current: { key: string; blockId: string; categoryId: string | null };
  today: IsoDate;
  nowMin: number;
}): { tomorrow: FinishTarget | null; next: FinishTarget | null } {
  const { occurrences, current, today, nowMin } = input;
  const jutro = addDays(today, 1);
  const cel = (o: Occurrence | undefined): FinishTarget | null =>
    o ? { blockId: o.blockId, date: o.key.slice(-10), day: o.date, startMin: o.startMin, title: o.title } : null;
  const poStarcie = (a: Occurrence, b: Occurrence) => (a.date === b.date ? a.startMin - b.startMin : a.date < b.date ? -1 : 1);
  const tejKategorii = occurrences
    .filter((o) => o.key !== current.key && current.categoryId !== null && o.categoryId === current.categoryId)
    .sort(poStarcie);
  const tenSam = occurrences.find((o) => o.blockId === current.blockId && o.date === jutro && o.key !== current.key);
  return {
    tomorrow: cel(tenSam ?? tejKategorii.find((o) => o.date === jutro)),
    next: cel(tejKategorii.find((o) => o.date > today || (o.date === today && o.startMin > nowMin))),
  };
}

// „Z szablonu dnia” (spec, Decyzja 6): wystąpienia z tego samego dnia tygodnia sprzed 7 dni
export function templateBlocks(occurrences: Occurrence[], today: IsoDate) {
  const dzien = addDays(today, -7);
  return occurrences
    .filter((o) => o.date === dzien)
    .sort((a, b) => a.startMin - b.startMin)
    .map((o) => ({
      blockId: o.blockId,
      date: o.key.slice(-10),
      startMin: o.startMin,
      durationMin: o.durationMin,
      title: o.title,
      categoryId: o.categoryId,
    }));
}
