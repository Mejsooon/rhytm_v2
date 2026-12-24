// What is being added on Today: read from one sentence or filled in the form, checked, and turned into calls of the server
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { PhoneFunctions } from "@/features/phone/contract";
import { parseAmount } from "@/features/money/model";
import { activityKinds } from "@/features/sport/activities";
import type { RunKind } from "@/features/sport/model";
import { parseQuickAdd } from "@/features/today/quick-add";
import { dm, hoursText, localClock } from "@/features/travel/model";

import type { Day, LoadedDay } from "./day";
import { capital, clockText, dayText, decimal, joined, weekdayShort } from "./words";

export type Kind = "block" | "run" | "gym" | "other" | "sleep" | "habit" | "expense";

export type Draft = {
  kind: Kind;
  // Of a block, habit or expense
  title: string;
  date: IsoDate;
  startMin: number | null;
  endMin: number | null;
  // Of a sentence: did it say both hours. Missing in the form, where both can be seen.
  isRange?: boolean;
  // Kilometers or money, as typed
  amount: string;
  // Id of the category or template, name of the activity, repetition of the habit
  choice: string | null;
  runKind: RunKind;
};

export const KINDS: Record<Kind, { name: string; title: string; button: string }> = {
  block: { name: "Blok", title: "Nowy blok", button: "Dodaj blok" },
  run: { name: "Bieg", title: "Bieg", button: "Zapisz bieg" },
  gym: { name: "Trening siłowy", title: "Trening siłowy", button: "Zapisz trening" },
  other: { name: "Trening", title: "Inna aktywność", button: "Zapisz trening" },
  sleep: { name: "Sen", title: "Ostatnia noc", button: "Zapisz sen" },
  habit: { name: "Nawyk", title: "Nowy nawyk", button: "Dodaj nawyk" },
  expense: { name: "Wydatek", title: "Nowy wydatek", button: "Dodaj wydatek" },
};

export const REPEATS = [
  { value: "daily", label: "codziennie", weekdays: [] },
  { value: "work", label: "w dni robocze", weekdays: [1, 2, 3, 4, 5] },
  { value: "weekend", label: "w weekendy", weekdays: [6, 7] },
];

const HEALTH: readonly Kind[] = ["run", "gym", "other", "sleep"];
export const isClosed = (kind: Kind, data: LoadedDay) => !data.hasHealth && HEALTH.includes(kind);

const LAST_MIN = 1435;
const lengthOf = (kind: Kind) => (kind === "gym" ? 90 : 60);
export const sleepMin = (d: Draft) => (d.startMin === null || d.endMin === null ? 0 : (d.endMin - d.startMin + 1440) % 1440);
const parseTime = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export function newDraft(kind: Kind, data: LoadedDay, day: Day): Draft {
  const draft: Draft = { kind, title: "", date: day.today, startMin: null, endMin: null, amount: "", choice: null, runKind: "easy" };
  if (kind === "expense") return draft;
  if (kind === "habit") return { ...draft, choice: "daily" };
  if (kind === "sleep") {
    const { night } = day;
    const startMin = parseTime(night?.sleptAt ?? data.profile.sleepBedtime);
    return { ...draft, startMin, endMin: night ? parseTime(night.wokeAt) : (startMin + data.profile.sleepGoalMin) % 1440 };
  }
  const startMin = Math.min((Math.floor(day.nowMin / 60) + 1) * 60, 1380);
  return {
    ...draft,
    startMin,
    endMin: Math.min(LAST_MIN, startMin + lengthOf(kind)),
    choice: kind === "gym" ? (data.templates?.[0]?.id ?? null) : kind === "other" ? activityKinds(data.kinds ?? [])[0].name : null,
  };
}

export function readSentence(text: string, data: LoadedDay, day: Day): Draft {
  const read = parseQuickAdd(text, day.today, data.templates ?? [], activityKinds(data.kinds ?? []));
  const { type: kind, startMin } = read;
  return {
    kind,
    title: read.title,
    date: read.date,
    startMin,
    // A night needs both hours
    endMin: read.endMin ?? (startMin === null || kind === "sleep" ? null : Math.min(LAST_MIN, startMin + lengthOf(kind))),
    isRange: read.endMin !== null,
    amount: read.distanceKm === null ? "" : decimal(read.distanceKm),
    choice: read.template?.id ?? read.activity?.name ?? (kind === "habit" ? "daily" : null),
    runKind: read.runKind,
  };
}

// The sentence in the full form: what it did not say takes the usual values
export function completed(draft: Draft, data: LoadedDay, day: Day): Draft {
  const seen = { ...draft, isRange: undefined };
  if (draft.kind === "habit" || (draft.startMin !== null && draft.endMin !== null)) return seen;
  const { startMin, endMin } = newDraft(draft.kind, data, day);
  return { ...seen, startMin: draft.startMin ?? startMin, endMin };
}

const kilometers = (text: string) => (/^\d+([.,]\d+)?$/.test(text.trim()) ? Number(text.trim().replace(",", ".")) : null);

// The limits of the schemas on the server, which refuses without saying why
export const NAME_LIMIT = { block: 120, habit: 80, expense: 200 };
// In cents
const AMOUNT_LIMIT = 999_999_999;
const FURTHEST = { run: 300, other: 1000 };

export type Missing = { message: string; field?: "start" | "end" };

export function missingIn(d: Draft): Missing | null {
  if (d.kind === "expense") {
    if (!d.title.trim()) return { message: "Wpisz, na co poszło." };
    const amount = parseAmount(d.amount) ?? 0;
    if (amount > AMOUNT_LIMIT) return { message: "Ta kwota jest za duża." };
    return amount > 0 ? null : { message: "Wpisz kwotę, np. 24,50." };
  }
  if ((d.kind === "block" || d.kind === "habit") && !d.title.trim()) return { message: "Wpisz nazwę." };
  if ((d.kind === "block" || d.kind === "habit") && d.title.trim().length > NAME_LIMIT[d.kind]) return { message: `Nazwa może mieć najwyżej ${NAME_LIMIT[d.kind]} znaków.` };
  if (d.kind === "habit") return null;
  if (d.kind === "run" && !((kilometers(d.amount) ?? 0) > 0)) return { message: "Wpisz dystans w kilometrach, np. 10." };
  if (d.kind === "other" && d.amount.trim() && !((kilometers(d.amount) ?? 0) > 0)) return { message: "Wpisz dystans w kilometrach, np. 20, albo zostaw puste." };
  if ((d.kind === "run" || d.kind === "other") && (kilometers(d.amount) ?? 0) > FURTHEST[d.kind]) return { message: `Dystans może mieć najwyżej ${FURTHEST[d.kind]} km.` };
  if (d.startMin === null || d.endMin === null) return { message: "Wybierz godzinę.", field: "start" };
  if (d.kind === "sleep") return d.startMin === d.endMin ? { message: "Zaśnięcie i pobudka mają tę samą godzinę.", field: "end" } : null;
  if (d.endMin <= d.startMin) return { message: "Koniec musi być później niż początek.", field: "end" };
  return d.kind === "block" && d.endMin - d.startMin < 15 ? { message: "Blok musi trwać co najmniej 15 minut.", field: "end" } : null;
}

// A sentence with one hour does not say how long it took, so it is a plan, as on the web
const isOver = (d: Draft, day: Day) => d.isRange !== false && d.date === day.today && d.endMin !== null && d.endMin <= day.nowMin;

export function noteOf(d: Draft, data: LoadedDay, day: Day): string {
  if (d.kind === "expense") return data.trip?.trip.data.trip.inMoney ? "Trafi do budżetu wyjazdu i do Pieniędzy, kategoria Podróże." : "Trafi do budżetu wyjazdu.";
  if (d.kind === "sleep") return "Zapiszemy jako ostatnią noc w Nawykach i\u00a0śnie.";
  if (d.kind === "habit") return "Pojawi się do odhaczania na ekranie Dziś.";
  if (d.kind === "block") return "Zapiszemy jako blok w\u00a0Kalendarzu. Zadania dodasz w\u00a0szczegółach bloku.";
  if (d.kind === "gym") return isOver(d, day) ? "Zapiszemy w\u00a0Sporcie. Będzie zrobiony, gdy wpiszesz tam serie." : "Zaplanujemy trening w\u00a0Sporcie i\u00a0w\u00a0Kalendarzu. Serie wpiszesz po nim.";
  if (isOver(d, day)) return "Zapiszemy jako zrobione w\u00a0Sporcie i\u00a0w\u00a0Kalendarzu.";
  return d.kind === "run" ? "Zapiszemy jako zaplanowany bieg w\u00a0Sporcie i\u00a0w\u00a0Kalendarzu. Czas i\u00a0tempo uzupełnisz po treningu." : `Zapiszemy jako trening „${d.choice}” w\u00a0Sporcie i\u00a0w\u00a0Kalendarzu.`;
}

const templateName = (d: Draft, data: LoadedDay) => data.templates?.find((t) => t.id === d.choice)?.name;

// What was understood from the sentence, as pairs of a label and a value
export function previewOf(d: Draft, data: LoadedDay, day: Day): [string, string][] {
  const { clock } = data.profile;
  const { startMin, endMin } = d;
  const start = startMin === null ? (d.kind === "habit" ? "—" : "wybierz") : clockText(startMin, clock);
  const isRange = d.isRange && startMin !== null && endMin !== null;
  const length = d.kind === "sleep" ? sleepMin(d) : (endMin ?? 0) - (startMin ?? 0);
  const near = dayText(d.date, day.today);
  const own: Partial<Record<Kind, [string, string]>> = {
    run: ["Dystans", d.amount ? `${d.amount} km` : "wybierz"],
    gym: ["Szablon", templateName(d, data) ?? "bez szablonu"],
    other: ["Sport", d.choice ?? ""],
    block: ["Kategoria", "bez kategorii"],
  };
  return [
    ["Typ", KINDS[d.kind].name],
    ["Dzień", d.kind === "sleep" ? "ostatnia noc" : d.kind === "habit" ? "codziennie" : near.includes(" ") ? near : `${near}, ${weekdayShort(d.date)} ${dm(d.date)}`],
    ...(own[d.kind] ? [own[d.kind]!] : []),
    isRange ? [d.kind === "sleep" ? "Od–do" : "Godziny", `${clockText(startMin, clock)}–${clockText(endMin, clock)}`] : ["Godzina", start],
    ...(isRange && length > 0 ? [["Czas", hoursText(length)] as [string, string]] : []),
  ];
}

export type Call = { [Name in keyof PhoneFunctions]: [name: Name, ...args: Parameters<PhoneFunctions[Name]>] }[keyof PhoneFunctions];

type Night = Day["night"];
type SleepInput = Parameters<PhoneFunctions["saveSleepLog"]>[0];
// The server checks both again
const feelingOf = (night: Night) => (night?.feeling ?? null) as SleepInput["feeling"];
const tagsOf = (night: Night) => (night?.tags ?? []) as SleepInput["tags"];

// Only for a draft without anything missing. `id`: of the expense, so that sending it again does not add it twice.
export function saveCall(d: Draft, data: LoadedDay, day: Day, id: string, now: Date): Call {
  const title = d.title.trim();
  const startMin = d.startMin ?? 0;
  const endMin = d.endMin ?? 0;
  const start = hhmm(startMin);
  const isDone = isOver(d, day);
  const length = endMin - startMin;
  switch (d.kind) {
    case "block":
      return ["createBlock", { title, categoryId: d.choice, date: d.date, startMin, durationMin: length, recurrence: null, note: "", remind: true }];
    case "run":
      return ["saveRun", { kind: d.runKind, date: d.date, start, distanceKm: kilometers(d.amount), durationS: isDone ? length * 60 : null, difficulty: null, note: "", showInCalendar: true, plannedMin: isDone ? null : length, feeling: null }];
    case "gym":
      return ["planGymSession", { ...(d.choice && { templateId: d.choice }), date: d.date, start, end: hhmm(endMin), showInCalendar: true }];
    case "other": {
      const kinds = activityKinds(data.kinds ?? []);
      const { name, color, hasDistance } = kinds.find((kind) => kind.name === d.choice) ?? kinds[0];
      return ["saveActivity", { kind: name, color, hasDistance, done: isDone, date: d.date, start, durationS: length * 60, distanceKm: hasDistance ? kilometers(d.amount) : null, difficulty: null, note: "", showInCalendar: true }];
    }
    case "sleep": {
      const { night } = day;
      return ["saveSleepLog", { date: day.today, sleptAt: start, wokeAt: hhmm(endMin), feeling: feelingOf(night), tags: tagsOf(night), note: night?.note ?? null }];
    }
    case "habit": {
      const weekdays = REPEATS.find((repeat) => repeat.value === d.choice)?.weekdays ?? [];
      return ["createHabit", { name: title, schedule: { type: weekdays.length ? "weekdays" : "daily", weekdays, timesPerWeek: null }, remindAt: d.startMin === null ? null : start, showOnToday: true }, { fitToday: true }];
    }
    case "expense": {
      // At the destination it may still be yesterday, and tomorrow of the profile cannot be saved
      const isBehind = day.today < localClock(data.profile.timezone, now).today;
      return ["addTripExpense", data.trip!.trip.data.trip.id, { id, description: title, amount: parseAmount(d.amount)!, ...(isBehind && { date: day.today }) }];
    }
  }
}

// `saved`: the answer of the server. null: nothing to take back safely.
export function undoCall(d: Draft, data: LoadedDay, day: Day, saved: { id?: string; before?: unknown }, expenseId: string): Call | null {
  const { id } = saved;
  if (d.kind === "sleep") {
    const { night } = day;
    return night ? ["saveSleepLog", { date: night.date, sleptAt: night.sleptAt, wokeAt: night.wokeAt, feeling: feelingOf(night), tags: tagsOf(night), note: night.note }] : ["deleteSleepLog", day.today];
  }
  if (d.kind === "expense") return ["deleteTripExpense", data.trip!.trip.data.trip.id, expenseId];
  if (!id) return null;
  if (d.kind === "block") return ["changeOccurrence", { blockId: id, date: d.date, scope: "this", delete: true, discard: true }];
  if (d.kind === "habit") return ["discardHabit", id];
  // A plan disappears as if it never was, a done workout is deleted
  if (d.kind !== "gym" && isOver(d, day)) return ["deleteItems", { sessionIds: [id], occurrences: [] }];
  return ["undoSession", id, (saved.before ?? null) as Parameters<PhoneFunctions["undoSession"]>[1]];
}

export function savedText(d: Draft, data: LoadedDay, day: Day, isHidden: boolean): string {
  const title = capital(d.title.trim());
  if (d.kind === "sleep") return `Zapisano sen: ${Math.floor(sleepMin(d) / 60)}:${String(sleepMin(d) % 60).padStart(2, "0")} h`;
  if (d.kind === "habit") return `Nowy nawyk: ${title}${isHidden ? ". Na Dziś jest już 5, ten znajdziesz w\u00a0Nawykach." : ""}`;
  if (d.kind === "expense") return `Dodano wydatek: ${title}${data.trip?.trip.data.trip.inMoney ? ", jest w\u00a0Pieniądzach" : ""}`;
  const name = { block: title, run: `Bieg ${d.amount.trim()} km`, gym: joined("Trening siłowy", templateName(d, data)), other: d.choice ?? "" }[d.kind];
  return `Dodano: ${name}, ${dayText(d.date, day.today)}`;
}

// Moving the start takes the end along
export function withStart(d: Draft, startMin: number): Draft {
  if (d.kind === "sleep" || d.endMin === null || d.startMin === null) return { ...d, startMin };
  return { ...d, startMin, endMin: Math.min(LAST_MIN, startMin + Math.max(15, d.endMin - d.startMin)) };
}

// A week ahead, and the day of the sentence when it is further
export const formDays = (chosen: IsoDate, today: IsoDate) => [...new Set([...Array.from({ length: 7 }, (_, i) => addDays(today, i)), chosen])].sort();
export const lengthText = (d: Draft) => {
  const min = d.kind === "sleep" ? sleepMin(d) : (d.endMin ?? 0) - (d.startMin ?? 0);
  return min > 0 ? hoursText(min) : "";
};
