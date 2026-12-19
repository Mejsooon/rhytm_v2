// Made-up but consistent data of the demo account "Alex". Everything is counted from `today`, so running the seed again
// moves the whole life to the current day. The thread that ties it together: a phone in bed shortens the night, and
// after a short night the evening blocks and workouts are the ones that drop out.
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { expandOccurrences, type BlockRow } from "@/features/calendar/occurrences";
import { FOOD_LIBRARY } from "@/features/food/library";
import { entryValue, foodIndex, type Entry, type Product, type Recipe } from "@/features/food/model";
import { renewalDates } from "@/features/pages/fields";
import { buildTemplateBlocks, TEMPLATES, type PageTemplateKey } from "@/features/pages/templates";
import { gymMet, metKcal, runKcal } from "@/features/sport/kcal";
import { EXERCISE_LIBRARY } from "@/features/sport/library";
import { estimateMinutes } from "@/features/sport/model";
import { templateItems } from "@/features/travel/packing";

export const DEMO_NAME = "Alex";
const TZ = "Europe/Warsaw";
const KG = 72;

type Row = Record<string, unknown>;
export type Seed = { table: string; rows: Row[] }[];
export type PasswordEntry = { service: string; login: string; password: string; url: string; category: "Praca" | "Studia" | "Prywatne"; changed: string; tfa: boolean };

const id = () => crypto.randomUUID();
const pad = (n: number) => String(n).padStart(2, "0");
const hm = (min: number) => `${pad(Math.floor((((min % 1440) + 1440) % 1440) / 60))}:${pad(((min % 60) + 60) % 60)}`;
const at = (h: number, m = 0) => h * 60 + m;
const local = (date: string, min: number) => `${date}T${hm(min)}:00`;

// A wall-clock moment in Warsaw as an ISO instant
function instant(date: string, min: number): string {
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(new Date(`${date}T12:00:00Z`)).find((p) => p.type === "timeZoneName")!.value.slice(3);
  return new Date(`${local(date, min)}${offset || "Z"}`).toISOString();
}

export function buildDemo({ today, nowMin, userId }: { today: string; nowMin: number; userId: string }): {
  seed: Seed;
  profile: Row;
  subscriptions: { id: string; name: string; amount: number; cycle: "month" | "year"; anchor: string; kind: string; active: boolean }[];
  passwords: PasswordEntry[];
} {
  // The same draw every time, so a second run gives the same life
  let state = 20261219;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const chance = (p: number) => random() < p;
  const between = (a: number, b: number) => Math.round(a + random() * (b - a));
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];

  const monday = addDays(today, 1 - weekdayOf(today));
  // week 0 = the current one, weekday 1 = Monday
  const day = (week: number, weekday: number) => addDays(monday, week * 7 + weekday - 1);
  const WEEKS = 12;
  const first = day(-WEEKS, 1);
  const past = (date: string, endMin: number) => date < today || (date === today && endMin <= nowMin);
  const range = (from: string, to: string) => {
    const days: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    return days;
  };
  const isHoliday = (d: string) => ["01-01", "01-06", "05-01", "05-03", "11-01", "11-11", "12-24", "12-25", "12-26"].includes(d.slice(5));
  const isChristmas = (d: string) => ["12-24", "12-25", "12-26"].includes(d.slice(5));

  const isAdvent = (d: string) => d.slice(5) >= "12-01" && d.slice(5) < "12-24";

  const seed: Seed = [];
  const add = (table: string, rows: Row[]) => {
    if (rows.length) seed.push({ table, rows: rows.map((r) => ({ user_id: userId, ...r })) });
  };

  // ---------- categories ----------
  const CATEGORIES = { Praca: "#1d4ed8", Sport: "#c2410c", Nauka: "#0e7490", Projekty: "#7c3aed", Dom: "#a16207", Zdrowie: "#15803d", "Czas wolny": "#b91c1c" };
  const category = Object.fromEntries(Object.keys(CATEGORIES).map((name) => [name, id()])) as Record<keyof typeof CATEGORIES, string>;
  add("categories", Object.entries(CATEGORIES).map(([name, color], position) => ({ id: category[name as keyof typeof CATEGORIES], name, color, position })));

  // ---------- habits and sleep ----------
  const habits = [
    { key: "water", name: "Woda", icon: "water", color: "lupek", goal_qty: 8, goal_unit: "szkl.", show_on_today: true, pinned: true },
    { key: "read", name: "Czytanie", icon: "book", color: "szalwia", goal_qty: 20, goal_unit: "min", counts_reading: true, show_on_today: true, pinned: true },
    { key: "phone", name: "Bez telefonu po 22:00", icon: "phone", color: "grafit", remind_at: "21:55", show_on_today: true, pinned: true },
    { key: "stretch", name: "Rozciąganie", icon: "act", color: "oliwka", show_on_today: true },
    { key: "vitamin", name: "Witamina D", icon: "pill", color: "piasek", show_on_today: true },
    { key: "walk", name: "Spacer 30 minut", icon: "leaf", color: "oliwka", show_on_today: false },
    { key: "sweets", name: "Bez słodyczy", icon: "cookie", color: "piasek", show_on_today: false },
    { key: "journal", name: "Dziennik wdzięczności", icon: "pen", color: "lupek", show_on_today: false },
  ].map((h) => ({ ...h, id: id() }));
  const habit = Object.fromEntries(habits.map((h) => [h.key, h.id]));
  add("habits", habits.map((h, i) => ({ ...Object.fromEntries(Object.entries(h).filter(([name]) => name !== "key")), created_at: instant(first, at(8, i)) })));
  const weekdays = { schedule_type: "weekdays", weekdays: [1, 2, 3, 4, 5] };
  add("habit_schedules", [
    ...["water", "read", "phone", "vitamin"].map((k) => ({ habit_id: habit[k], valid_from: first, schedule_type: "daily" })),
    { habit_id: habit.stretch, valid_from: first, ...weekdays },
    { habit_id: habit.sweets, valid_from: first, ...weekdays },
    { habit_id: habit.walk, valid_from: first, schedule_type: "times_per_week", times_per_week: 3 },
    { habit_id: habit.journal, valid_from: first, schedule_type: "daily" },
    // Given up, so the archive is not empty
    { habit_id: habit.journal, valid_from: day(-5, 1), schedule_type: "paused" },
  ]);

  // Evening by evening: the phone decides when the night starts
  const phoneFree = new Set(range(first, addDays(today, -1)).filter((d) => chance([5, 6].includes(weekdayOf(d)) ? 0.4 : 0.72)));
  const slept = new Map<string, number>();
  const sleepRows = range(addDays(first, 1), today).map((date) => {
    const evening = addDays(date, -1);
    const free = phoneFree.has(evening);
    const late = [5, 6].includes(weekdayOf(evening));
    const bed = at(22, 45) + (free ? between(-12, 18) : between(55, 100)) + (late ? 50 : 0);
    const wake = late ? at(8, 5) + between(-15, 35) : at(6, 45) + between(-8, 6);
    const minutes = wake + 1440 - bed;
    slept.set(date, minutes);
    const tags = [!free && "Ekran w łóżku", !free && chance(0.25) && "Kawa po 16", late && chance(0.35) && "Późny posiłek", [1, 3, 5].includes(weekdayOf(evening)) && chance(0.3) && "Trening", chance(0.08) && "Stres"].filter(Boolean);
    const feeling = minutes >= 470 ? pick([4, 4, 5, 5]) : minutes >= 430 ? pick([3, 4, 4]) : pick([2, 2, 3]);
    return { date, slept_at: hm(bed), woke_at: hm(wake), feeling, tags, wakeups: minutes >= 450 ? between(0, 1) : between(1, 3) };
  });
  add("sleep_logs", sleepRows.filter((s) => s.date < today || nowMin >= at(9)));
  const tired = (date: string) => (slept.get(date) ?? 480) < 430;

  // ---------- calendar ----------
  type Block = { id: string; title: string; cat: keyof typeof CATEGORIES; from: string; start: number; duration: number; days: number[] | null; until?: string; note?: string };
  const portfolioDue = day(4, 5);
  const bedroomDue = day(5, 6);
  const series = {
    routine: { id: id(), title: "Poranna rutyna", cat: "Zdrowie", from: first, start: at(7), duration: 30, days: [1, 2, 3, 4, 5] },
    focus: { id: id(), title: "Praca w skupieniu", cat: "Praca", from: first, start: at(9), duration: 180, days: [1, 2, 3, 4, 5], note: "Bez maili i komunikatora. Najważniejsze zadanie dnia." },
    meetings: { id: id(), title: "Spotkania i maile", cat: "Praca", from: first, start: at(13), duration: 150, days: [1, 2, 3, 4, 5] },
    summary: { id: id(), title: "Podsumowanie tygodnia w pracy", cat: "Praca", from: day(-WEEKS, 5), start: at(15, 30), duration: 30, days: [5] },
    spanish: { id: id(), title: "Hiszpański online", cat: "Nauka", from: day(-WEEKS, 3), start: at(8), duration: 45, days: [3] },
    portfolio: { id: id(), title: "Portfolio fotograficzne", cat: "Projekty", from: day(-6, 1), start: at(19), duration: 90, days: [1, 3], until: portfolioDue },
    course: { id: id(), title: "CS50x: wstęp do informatyki", cat: "Nauka", from: day(-8, 2), start: at(19, 15), duration: 60, days: [2, 4] },
    reading: { id: id(), title: "Czytanie", cat: "Nauka", from: first, start: at(21, 30), duration: 30, days: [1, 2, 3, 4, 7] },
    friends: { id: id(), title: "Wieczór ze znajomymi", cat: "Czas wolny", from: day(-WEEKS, 5), start: at(19, 30), duration: 150, days: [5] },
    chores: { id: id(), title: "Zakupy i sprzątanie", cat: "Dom", from: day(-WEEKS, 6), start: at(9, 30), duration: 90, days: [6] },
    bedroom: { id: id(), title: "Remont sypialni", cat: "Projekty", from: day(-5, 6), start: at(13, 30), duration: 120, days: [6], until: bedroomDue },
    parents: { id: id(), title: "Obiad u rodziców", cat: "Czas wolny", from: day(-WEEKS, 7), start: at(14), duration: 120, days: [7] },
    plan: { id: id(), title: "Plan tygodnia i wydatki", cat: "Dom", from: day(-WEEKS, 7), start: at(18), duration: 45, days: [7] },
  } satisfies Record<string, Block>;

  const oneOffs: Block[] = (
    [
      [-11, 2, at(16), 45, "Przegląd u dentysty", "Zdrowie"],
      [-10, 6, at(18), 180, "Urodziny Kasi", "Czas wolny"],
      [-9, 4, at(12, 15), 45, "Lunch z zespołem", "Praca"],
      [-8, 6, at(16), 120, "Spacer fotograficzny na Pradze", "Czas wolny"],
      [-7, 2, at(16), 60, "Odbiór paczki i fryzjer", "Dom"],
      [-6, 6, at(18, 30), 150, "Planszówki u Tomka", "Czas wolny"],
      [-5, 3, at(15, 45), 45, "Konsultacja z dietetykiem", "Zdrowie"],
      [-4, 6, at(17), 150, "Wystawa World Press Photo", "Czas wolny"],
      [-3, 4, at(15, 45), 60, "Wizyta u fizjoterapeuty", "Zdrowie"],
      [-2, 6, at(18), 180, "Kolacja z rodziną", "Czas wolny"],
      [-2, 2, at(15, 45), 60, "Rozmowa roczna z szefową", "Praca"],
      [-1, 1, at(12, 15), 30, "Telefon do hydraulika", "Dom"],
      [-1, 4, at(15, 45), 60, "Próba prezentacji", "Praca"],
      [-1, 6, at(18), 150, "Kino: seans z Kasią", "Czas wolny"],
      [0, 1, at(12, 15), 30, "Zamówić prezenty", "Dom"],
      [0, 2, at(15, 45), 60, "Próba prezentacji", "Praca"],
      [0, 4, at(12, 15), 45, "Lunch z zespołem", "Praca"],
      [0, 5, at(12, 15), 30, "Odbiór paczek", "Dom"],
      [0, 6, at(17), 90, "Pakowanie prezentów", "Dom"],
      [0, 6, at(19), 150, "Planszówki u Tomka", "Czas wolny"],
      [0, 7, at(16, 15), 60, "Telefon do dziadków", "Czas wolny"],
      [1, 2, at(15, 45), 60, "Przegląd roweru w serwisie", "Dom"],
      [1, 3, at(12, 15), 45, "Lunch z Olą", "Czas wolny"],
      [2, 2, at(15, 45), 45, "Badania kontrolne", "Zdrowie"],
      [2, 6, at(18), 150, "Koncert w Stodole", "Czas wolny"],
      [3, 1, at(12, 15), 45, "Start kwartału z zespołem", "Praca"],
      [3, 4, at(15, 45), 60, "Wizyta u fizjoterapeuty", "Zdrowie"],
      [4, 6, at(18), 180, "Urodziny Tomka", "Czas wolny"],
      [5, 2, at(15, 45), 45, "Przegląd u dentysty", "Zdrowie"],
      [6, 6, at(16), 120, "Spacer fotograficzny nad Wisłą", "Czas wolny"],
    ] as [number, number, number, number, string, keyof typeof CATEGORIES][]
  )
    .map(([week, weekday, start, duration, title, cat]) => ({ id: id(), title, cat, from: day(week, weekday), start, duration, days: null }))
    .filter((b) => !isHoliday(b.from) && b.from.slice(5) !== "12-31")
    // Presents only before Christmas
    .filter((b) => !b.title.includes("prezent") || isAdvent(b.from));
  // Holidays have their own dates, whatever week they fall in
  for (const d of range(first, day(8, 7))) {
    const own = ({ "12-24": ["Wigilia u rodziny", at(16), 300], "12-25": ["Świąteczny obiad", at(13), 180], "12-31": ["Sylwester u Tomka", at(20), 235] } as Record<string, [string, number, number]>)[d.slice(5)];
    if (own) oneOffs.push({ id: id(), title: own[0], cat: "Czas wolny", from: d, start: own[1], duration: own[2], days: null });
  }
  const blocks: Block[] = [...Object.values(series), ...oneOffs];
  const blockRows = blocks.map((b) => ({
    id: b.id,
    title: b.title,
    category_id: category[b.cat],
    note: b.note ?? "",
    start_local: local(b.from, b.start),
    duration_min: b.duration,
    timezone: TZ,
    recurrence: b.days && { freq: "custom", byWeekday: b.days, ...(b.until && { until: b.until }) },
    remind: true,
  }));
  add("blocks", blockRows);

  // Days off: work disappears on holidays, almost everything at Christmas
  const workIds = [series.focus.id, series.meetings.id, series.summary.id, series.spanish.id];
  const keptAtChristmas = [series.reading.id];
  const exceptions = range(first, day(8, 7)).flatMap((d) =>
    isHoliday(d) || d.slice(5) === "12-31"
      ? Object.values(series)
          .filter((b) => b.days.includes(weekdayOf(d)) && d >= b.from && (!("until" in b) || d <= b.until))
          .filter((b) => (d.slice(5) === "12-31" ? ([series.course.id, series.reading.id, series.friends.id] as string[]).includes(b.id) : isChristmas(d) ? !keptAtChristmas.includes(b.id) : workIds.includes(b.id)))
          .map((b) => ({ block_id: b.id, occurrence_date: d, kind: "cancelled" }))
      : [],
  );
  add("block_exceptions", exceptions);

  const occurrences = expandOccurrences(blockRows as unknown as BlockRow[], exceptions as never, first, day(8, 7));
  const ended = occurrences.filter((o) => past(o.date, o.startMin + o.durationMin));
  // The last block of today waits for a decision, so there is something to confirm on camera
  const waiting = ended.filter((o) => o.date === today).at(-1)?.key;
  const statuses = new Map<string, "done" | "partial" | "missed">();
  const pleasant = new Set([series.friends.id, series.parents.id, ...oneOffs.map((b) => b.id)]);
  add(
    "block_statuses",
    ended
      .filter((o) => o.key !== waiting)
      .map((o) => {
        const base = pleasant.has(o.blockId) ? 0.03 : o.startMin < at(12) ? 0.04 : o.startMin < at(18) ? 0.09 : 0.17;
        const missed = chance(base + (tired(o.date) && o.startMin >= at(18) && !pleasant.has(o.blockId) ? 0.38 : 0));
        const status = missed ? "missed" : chance(pleasant.has(o.blockId) ? 0 : 0.08) ? "partial" : "done";
        statuses.set(o.key, status);
        return {
          block_id: o.blockId,
          occurrence_date: o.date,
          status,
          reason: missed ? (tired(o.date) ? pick(["tired", "tired", "no_time"]) : pick(["no_time", "unexpected", "forgot"])) : null,
          decided_at: instant(o.date, Math.min(o.startMin + o.durationMin + 2, 1439)),
        };
      }),
  );
  const isDone = (blockId: string, date: string) => ["done", "partial"].includes(statuses.get(`${blockId}:${date}`) ?? "");

  // ---------- habit checks, from what happened in the blocks ----------
  add("habit_blocks", [
    { habit_id: habit.stretch, block_id: series.routine.id, valid_from: first },
    { habit_id: habit.vitamin, block_id: series.routine.id, valid_from: first },
    { habit_id: habit.read, block_id: series.reading.id, valid_from: first },
  ]);
  const checks: Row[] = [];
  const readingMinutes = new Map<string, number>();
  for (const d of range(first, today)) {
    const weekday = weekdayOf(d);
    const check = (key: string, on: boolean, after: number, minutes?: number) => on && past(d, after) && checks.push({ habit_id: habit[key], date: d, ...(minutes && { minutes }) });
    const hadRoutine = series.routine.days.includes(weekday);
    check("stretch", hadRoutine && isDone(series.routine.id, d), at(7, 30));
    check("vitamin", hadRoutine ? isDone(series.routine.id, d) : chance(0.7), at(9));
    const readMin = series.reading.days.includes(weekday) ? (isDone(series.reading.id, d) ? between(20, 35) : 0) : chance(0.35) ? between(20, 40) : 0;
    if (readMin && past(d, at(22))) readingMinutes.set(d, readMin);
    check("read", readMin > 0, at(22), readMin);
    check("phone", phoneFree.has(d), at(22));
    check("water", chance(0.78), at(21));
    check("sweets", weekday <= 5 && chance(0.74), at(21));
    check("walk", [2, 6, 7].includes(weekday) && chance(0.8), at(17));
    check("journal", d < day(-5, 1) && chance(0.45), at(22));
  }
  add("habit_checks", checks);
  if (nowMin >= at(9) && nowMin < at(21)) add("habit_progress", [{ habit_id: habit.water, date: today, qty: Math.max(1, Math.min(7, Math.floor((nowMin - at(7)) / 110))) }]);
  add("habit_notes", [
    { habit_id: habit.phone, date: day(-3, 4), text: "Ładowarka w kuchni zamiast przy łóżku. Działa." },
    { habit_id: habit.phone, date: day(-7, 2), text: "Najtrudniej w piątki." },
    { habit_id: habit.read, date: day(-2, 3), text: "Kilka stron przed snem zamiast seriali." },
  ]);

  // ---------- sport ----------
  // [name, sets, reps in the plan, rest, kg at the start, kg now, reps done]
  const plans = [
    { name: "Push", weekday: 1, items: [["Wyciskanie na ławce", 4, "6–8", 120, 60, 72.5, 7], ["Wyciskanie żołnierskie", 3, "8–10", 90, 35, 42.5, 9], ["Wyciskanie hantli skos", 3, "8–10", 90, 20, 24, 9], ["Wznosy bokiem", 3, "12–15", 60, 7, 9, 13], ["Prostowanie ramion na wyciągu", 3, "10–12", 60, 22.5, 27.5, 11]] },
    { name: "Pull", weekday: 3, items: [["Martwy ciąg", 3, "5", 150, 90, 110, 5], ["Podciąganie", 4, "6–10", 120, null, null, 6], ["Wiosłowanie sztangą", 3, "8–10", 90, 50, 60, 9], ["Face pull", 3, "12–15", 60, 17.5, 22.5, 14], ["Uginanie ramion z hantlami", 3, "10–12", 60, 10, 14, 11]] },
    { name: "Nogi", weekday: 5, items: [["Przysiad ze sztangą", 4, "6–8", 120, 75, 92.5, 7], ["Martwy ciąg rumuński", 3, "8–10", 90, 60, 75, 9], ["Wykroki", 3, "10", 90, 12, 18, 10], ["Łydki na suwnicy", 3, "12–15", 60, 60, 80, 14], ["Deska", 3, "45 s", 60, null, null, 45]] },
  ] as { name: string; weekday: number; items: [string, number, string, number, number | null, number | null, number][] }[];
  const exercise = new Map(plans.flatMap((p) => p.items.map(([name]) => [name, id()] as const)));
  add(
    "exercises",
    [...exercise].map(([name, exerciseId]) => {
      const lib = EXERCISE_LIBRARY.find((e) => e.name === name);
      if (!lib) throw new Error(`Brak ćwiczenia w bibliotece: ${name}`);
      return { id: exerciseId, name, muscle_group: lib.group, equipment: lib.equipment, kind: lib.kind, bodyweight: lib.bodyweight };
    }),
  );
  const templates = plans.map((p) => ({ ...p, id: id(), minutes: estimateMinutes(p.items.map((i) => ({ sets_count: i[1], rest_s: i[3] }))) }));
  const sessions: Row[] = [];
  const sets: Row[] = [];
  const runs: Row[] = [];
  const activities: Row[] = [];
  const skips: Row[] = [];
  const lastUsed = new Map<string, string>();
  const reason = (date: string) => (tired(date) ? "tired" : pick(["no_time", "unexpected"]));

  for (let week = -WEEKS; week <= 0; week++) {
    const progress = (week + WEEKS) / WEEKS;
    for (const t of templates) {
      const date = day(week, t.weekday);
      if (isChristmas(date) || date.slice(5) === "11-11" || date.slice(5) === "01-01") {
        skips.push({ template_id: t.id, date });
        continue;
      }
      if (!past(date, at(17) + t.minutes)) continue;
      const sessionId = id();
      const common = { id: sessionId, type: "gym", title: t.name, start_local: local(date, at(17)), end_local: local(date, at(17) + t.minutes), template_id: t.id, template_date: date };
      if (chance(0.05 + (tired(date) ? 0.22 : 0))) {
        sessions.push({ ...common, skipped_at: instant(date, at(20)), skip_reason: reason(date) });
        continue;
      }
      const difficulty = between(6, 8);
      sessions.push({ ...common, completed: true, started_at: instant(date, at(17)), difficulty, kcal: metKcal(gymMet(difficulty), t.minutes * 60, KG) });
      lastUsed.set(t.id, instant(date, at(17) + t.minutes));
      t.items.forEach(([name, count, , , from, to, reps], position) => {
        const kg = from === null || to === null ? null : Math.round((from + (to - from) * Math.min(1, progress + 0.02)) / (to < 30 ? 0.5 : 2.5)) * (to < 30 ? 0.5 : 2.5);
        const exerciseId = exercise.get(name)!;
        const base = { session_id: sessionId, exercise_id: exerciseId, exercise_position: position, done: true };
        const warmUp = position === 0 ? 1 : 0;
        if (warmUp) sets.push({ ...base, set_no: 1, set_type: "W", weight_kg: Math.round((kg! * 0.6) / 2.5) * 2.5, reps: 8 });
        for (let n = 1; n <= count; n++) {
          if (name === "Deska") sets.push({ ...base, set_no: n, duration_s: Math.round((45 + 30 * progress) / 5) * 5 });
          else sets.push({ ...base, set_no: n + warmUp, weight_kg: kg, reps: (name === "Podciąganie" ? reps + Math.round(3 * progress) : reps) - (n === count ? between(0, 1) : 0) });
        }
      });
    }
  }
  // Template days of future holidays are free as well
  for (let week = 1; week <= 8; week++) for (const t of templates) if (isChristmas(day(week, t.weekday)) || day(week, t.weekday).slice(5) === "01-01") skips.push({ template_id: t.id, date: day(week, t.weekday) });

  const addRun = (date: string, start: number, kind: string, title: string, km: number, pace: number, note = "") => {
    const seconds = Math.round(km * pace);
    const end = start + Math.ceil(seconds / 60);
    const sessionId = id();
    const common = { id: sessionId, type: "run", title, start_local: local(date, start), end_local: local(date, end), note };
    if (!past(date, end)) {
      sessions.push(common);
      runs.push({ session_id: sessionId, kind, distance_km: km });
    } else if (kind !== "race" && km !== 11 && km !== 15 && date < monday && chance(0.06 + (tired(date) && kind !== "long" ? 0.2 : 0))) {
      sessions.push({ ...common, skipped_at: instant(date, 20 * 60), skip_reason: tired(date) ? "tired" : "weather" });
      runs.push({ session_id: sessionId, kind, distance_km: km });
    } else {
      const hard = { easy: 4, long: 6, tempo: 7, intervals: 8, race: 9 }[kind]!;
      sessions.push({ ...common, completed: true });
      runs.push({ session_id: sessionId, kind, distance_km: km, duration_s: seconds, difficulty: hard, weight_kg_snapshot: KG, kcal: runKcal(km, KG), feeling: tired(date) ? "hard" : pick(["good", "good", "great"]) });
    }
  };
  // Every fourth week is lighter
  const longKm = (week: number) => Math.round(7 + (11 * (week + WEEKS)) / (WEEKS + 3) - (week % 4 === 0 ? 3 : 0));
  for (let week = -WEEKS; week <= 3; week++) {
    const p = Math.min(1, (week + WEEKS) / (WEEKS + 3));
    const jitter = () => between(-6, 6);
    const [tue, thu, sat, sun] = [2, 4, 6, 7].map((w) => day(week, w));
    if (!isHoliday(tue)) addRun(tue, at(17, 30), "easy", "Spokojny bieg", [5, 6, 6.5, 7][Math.floor(p * 3.99)], 356 - 18 * p + jitter());
    if (!isHoliday(thu) && thu.slice(5) !== "12-31") addRun(thu, at(17, 30), week % 2 ? "tempo" : "intervals", week % 2 ? "Bieg tempowy" : "Interwały 6 × 800 m", week % 2 ? 6 : 7, 322 - 18 * p + jitter());
    if (!isChristmas(sun)) addRun(sun, at(9, 30), "long", "Długie wybieganie", longKm(week), 372 - 14 * p + jitter());
    if (!isChristmas(sat) && past(sat, at(12, 30)) && chance(0.85)) {
      const sessionId = id();
      sessions.push({ id: sessionId, type: "other", title: "Joga", start_local: local(sat, at(11, 30)), end_local: local(sat, at(12, 30)), completed: true });
      activities.push({ session_id: sessionId, kind: "Joga", duration_s: 3600, difficulty: 3, kcal: metKcal(2.5, 3600, KG) });
    } else if (!isChristmas(sat) && !past(sat, at(12, 30))) {
      const sessionId = id();
      sessions.push({ id: sessionId, type: "other", title: "Joga", start_local: local(sat, at(11, 30)), end_local: local(sat, at(12, 30)) });
      activities.push({ session_id: sessionId, kind: "Joga" });
    }
  }
  const race = range(first, today).find((d) => d.slice(5) === "11-11");
  if (race && race < today) addRun(race, at(11, 11), "race", "Bieg Niepodległości", 10, 309, "Nowa życiówka na 10 km.");
  add("activity_kinds", [{ name: "Joga", color: "#7c3aed", has_distance: false }]);
  add("workout_templates", templates.map((t) => ({ id: t.id, name: t.name, weekdays: [t.weekday], start_time: "17:00", plan_since: first, last_used_at: lastUsed.get(t.id) ?? null, created_at: instant(first, at(8)) })));
  add("workout_template_items", templates.flatMap((t) => t.items.map(([name, count, reps, rest], position) => ({ template_id: t.id, exercise_id: exercise.get(name)!, position, sets_count: count, reps_text: reps, rest_s: rest }))));
  add("template_skips", skips);
  add("sport_sessions", sessions);
  add("runs", runs);
  add("activities", activities);
  add("gym_sets", sets);

  // ---------- projects ----------
  const areas = { Własne: id(), Praca: id(), Dom: id(), Studia: id() };
  add("project_settings", [{ category_id: category.Projekty }]);
  add("project_areas", Object.entries(areas).map(([name, areaId], position) => ({ id: areaId, name, position })));
  type Task = [title: string, milestone: number, done: number | null, due: number | null, priority?: "hi" | "lo", doing?: boolean];
  // Task days are counted from today: done = how many days ago, due = in how many days
  const ago = (date: string) => Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  const projects: { id: string; title: string; area: string; status: string; start: string | null; due: string | null; finished?: string; hours: number; description: string; repo?: string; milestones: [string, string, string][]; tasks: Task[]; block?: Block; log: [number, string][] }[] = [
    {
      id: id(), title: series.portfolio.title, area: areas.Własne, status: "wip", start: day(-6, 1), due: portfolioDue, hours: 3, block: series.portfolio,
      description: "Prosta strona z 30 najlepszymi zdjęciami i kontaktem. Ma być gotowa przed wyjazdem do Lizbony.",
      milestones: [["Wybór zdjęć", day(-6, 1), day(-4, 7)], ["Projekt strony", day(-3, 1), day(0, 7)], ["Publikacja", day(1, 1), portfolioDue]],
      tasks: [
        ["Przejrzeć archiwum z ostatnich 3 lat", 0, 38, null], ["Wybrać 60 zdjęć", 0, 33, null], ["Zawęzić wybór do 30", 0, 26, null], ["Ujednolicić kolory zdjęć", 0, 20, null],
        ["Zebrać 5 stron, które mi się podobają", 1, 17, null], ["Rozrysować układ strony głównej", 1, 12, null], ["Wybrać krój pisma", 1, 9, null], ["Zaprojektować galerię", 1, 5, null], ["Zaprojektować stronę „O mnie”", 1, 3, null],
        ["Poprosić Kasię o opinię", 1, null, 2, "hi", true], ["Napisać krótkie bio", 2, null, 6], ["Opisać zdjęcia", 2, null, 11], ["Kupić domenę", 2, null, 9, "hi"], ["Wgrać zdjęcia", 2, null, 18], ["Sprawdzić stronę na telefonie", 2, null, 24, "lo"],
      ],
      log: [[38, "start projektu"], [20, "wybrane 30 zdjęć, kamień zamknięty"], [5, "galeria gotowa"]],
    },
    {
      id: id(), title: series.bedroom.title, area: areas.Dom, status: "wip", start: day(-5, 6), due: bedroomDue, hours: 2, block: series.bedroom,
      description: "Nowy kolor ścian, zabudowana szafa i lepsze światło do czytania.",
      milestones: [["Przygotowanie", day(-5, 6), day(-2, 7)], ["Malowanie", day(-1, 1), day(2, 7)], ["Meble i światło", day(3, 1), bedroomDue]],
      tasks: [
        ["Zmierzyć pokój", 0, 35, null], ["Wybrać kolor farby", 0, 27, null], ["Kupić farbę i wałki", 0, 13, null], ["Wynieść stare biurko", 0, 12, null], ["Zagruntować ściany", 1, 6, null],
        ["Pomalować ściany", 1, null, 1, "hi", true], ["Pomalować sufit", 1, null, 14], ["Złożyć szafę", 2, null, 24], ["Zamontować lampki do czytania", 2, null, 30],
      ],
      log: [[35, "start projektu"], [13, "farba kupiona: ciepła biel"]],
    },
    {
      id: id(), title: "Prezentacja na konferencję", area: areas.Praca, status: "wip", start: day(-3, 1), due: day(3, 4), hours: 4,
      description: "20 minut o tym, jak skróciliśmy obsługę zgłoszeń o połowę.",
      milestones: [["Treść", day(-3, 1), day(0, 5)], ["Slajdy i próby", day(1, 1), day(3, 4)]],
      tasks: [
        ["Zebrać liczby z ostatniego roku", 0, 15, null], ["Spisać plan wystąpienia", 0, 8, null], ["Uzgodnić przykład z klientem", 0, 4, null],
        ["Napisać notatki do slajdów", 0, null, 3, "hi", true], ["Zrobić slajdy", 1, null, 10, "hi"], ["Próba przed zespołem", 1, null, 17], ["Skrócić do 20 minut", 1, null, 20], ["Wysłać plik organizatorom", 1, null, 23, "hi"],
      ],
      log: [[18, "start projektu"], [8, "plan wystąpienia gotowy"]],
    },
    {
      id: id(), title: "Pierwszy półmaraton", area: areas.Własne, status: "wip", start: first, due: day(14, 7), hours: 1,
      description: "Cel: poniżej 2 godzin. Trzy biegi w tygodniu, długie wybieganie w niedzielę.",
      milestones: [["Baza", first, day(0, 7)], ["Wytrzymałość", day(1, 1), day(9, 7)], ["Start", day(10, 1), day(14, 7)]],
      tasks: [
        ["Ułożyć plan na 26 tygodni", 0, 80, null], ["Kupić buty do biegania", 0, 60, null], ["Przebiec 10 km bez przerwy", 0, ago(day(-7, 7)), null], ["Zrobić badania", 0, 11, null], ["Przebiec 15 km", 0, ago(day(-1, 7)), null],
        ["Zapisać się na bieg", 1, null, 16, "hi"], ["Przebiec 18 km", 1, null, 36], ["Sprawdzić żele na długim biegu", 1, null, 50, "lo"], ["Odebrać pakiet startowy", 2, null, 103],
      ],
      log: [[80, "start projektu"], [ago(day(-7, 7)), "pierwsze 10 km bez przerwy"]],
    },
    { id: id(), title: "Książka ze zdjęciami dla rodziców", area: areas.Własne, status: "plan", start: day(6, 1), due: day(16, 7), hours: 2, description: "Album na rocznicę ślubu.", milestones: [], tasks: [["Zeskanować stare zdjęcia", -1, null, null], ["Wybrać drukarnię", -1, null, null], ["Ułożyć kolejność", -1, null, null]], log: [] },
    { id: id(), title: "Ogródek na balkonie", area: areas.Dom, status: "hold", start: day(-20, 1), due: null, hours: 1, description: "Wracam do tego na wiosnę.", milestones: [], tasks: [["Kupić skrzynki", -1, 100, null], ["Posadzić zioła", -1, null, null], ["Zrobić półkę na doniczki", -1, null, null]], log: [[60, "wstrzymany do wiosny"]] },
    { id: id(), title: "Certyfikat z hiszpańskiego A2", area: areas.Studia, status: "done", start: day(-30, 1), due: day(-9, 5), finished: day(-9, 4), hours: 3, description: "Egzamin zdany na 82%.", milestones: [], tasks: [["Powtórzyć czasy przeszłe", -1, 90, null], ["Zrobić 5 arkuszy próbnych", -1, 72, null], ["Egzamin", -1, 60, null]], log: [[60, "projekt zakończony"]] },
  ];
  const projectRows: Row[] = [];
  const milestoneRows: Row[] = [];
  const taskRows: Row[] = [];
  const logRows: Row[] = [];
  const listRows: Row[] = [];
  for (const [color, p] of projects.entries()) {
    const started = p.start ? instant(p.start, at(8)) : instant(today, 0);
    const startsLater = p.start !== null && p.start > today;
    projectRows.push({
      id: p.id, title: p.title, area_id: p.area, status: p.status, start_on: p.start, due_on: p.due, finished_on: p.finished ?? null,
      resumed_on: p.status === "wip" ? p.start : null, repo: p.repo ?? "", description: p.description, plan_hours: p.hours,
      plan_history: [{ from: p.start && !startsLater ? addDays(p.start, 1 - weekdayOf(p.start)) : monday, h: p.hours }],
      block_plan: p.block ? { days: p.block.days, startMin: p.block.start } : null, color: color % 6, created_at: startsLater ? instant(day(-1, 1), at(8, color)) : started,
    });
    const milestoneIds = p.milestones.map(() => id());
    p.milestones.forEach(([name, from, to], position) => milestoneRows.push({ id: milestoneIds[position], project_id: p.id, name, start_on: from, end_on: to, position }));
    const open: string[] = [];
    const closed: { id: string; title: string; on: string }[] = [];
    p.tasks.forEach(([title, milestone, done, due, priority, doing], i) => {
      const taskId = id();
      const on = done === null ? null : addDays(today, -done);
      taskRows.push({
        id: taskId, project_id: p.id, milestone_id: milestoneIds[milestone] ?? null, title, status: on ? "done" : doing ? "doing" : "todo", priority: priority ?? "mid",
        due_on: due === null ? on : addDays(today, due), done_on: on, created_at: new Date(Date.parse(startsLater ? instant(day(-1, 1), at(9)) : started) + i * 60000).toISOString(),
      });
      if (on) closed.push({ id: taskId, title, on });
      else open.push(taskId);
    });
    for (const [ago, text] of p.log) logRows.push({ project_id: p.id, day: addDays(today, -ago), text, created_at: instant(addDays(today, -ago), at(12)) });
    if (!p.block) continue;
    // Open tasks go on the list of the next blocks, closed ones on the block they were done in
    const own = occurrences.filter((o) => o.blockId === p.block!.id);
    own.filter((o) => !past(o.date, o.startMin)).slice(0, 4).forEach((o, i) => open.slice(i, i + 1).forEach((taskId) => listRows.push({ block_id: o.blockId, occurrence_date: o.date, project_task_id: taskId, title: "zadanie", position: 0 })));
    for (const t of closed) {
      const o = own.filter((x) => x.date <= t.on && isDone(x.blockId, x.date)).at(-1);
      if (o) listRows.push({ block_id: o.blockId, occurrence_date: o.date, project_task_id: t.id, title: t.title, done: true, done_at: instant(o.date, o.startMin + 60), position: listRows.length });
    }
  }
  add("projects", projectRows);
  add("project_milestones", milestoneRows);
  add("project_tasks", taskRows);
  add("project_log", logRows);
  add("project_blocks", projects.flatMap((p) => (p.block ? [{ block_id: p.block.id, project_id: p.id, origin: "series" }] : [])));

  const WORK = ["Przygotować raport miesięczny", "Odpisać na uwagi klienta", "Przejrzeć budżet zespołu", "Ustalić priorytety na sprint", "Poprawić opis procesu", "Sprawdzić wyniki ankiety", "Przygotować pytania na rozmowę", "Zamknąć zaległe zgłoszenia", "Opisać pomysł na usprawnienie", "Zaktualizować harmonogram", "Zebrać liczby do prezentacji", "Przejrzeć umowę z dostawcą"];
  let workIndex = 0;
  for (const o of occurrences.filter((x) => x.blockId === series.focus.id && x.date >= day(-4, 1) && x.date <= day(1, 5))) {
    const count = o.date > today ? 2 : between(2, 3);
    for (let position = 0; position < count; position++) {
      const started = past(o.date, o.startMin + 60 * (position + 1));
      const done = started && (statuses.get(o.key) === "done" || (statuses.get(o.key) === "partial" && position === 0));
      listRows.push({ block_id: o.blockId, occurrence_date: o.date, title: WORK[workIndex++ % WORK.length], done, done_at: done ? instant(o.date, o.startMin + 50 * (position + 1)) : null, position });
    }
  }
  for (const o of occurrences.filter((x) => x.blockId === series.chores.id && x.date >= day(-2, 6) && x.date <= day(1, 6)))
    ["Zakupy z listy", "Odkurzyć i umyć podłogi", "Zrobić pranie"].forEach((title, position) => {
      const done = isDone(o.blockId, o.date);
      listRows.push({ block_id: o.blockId, occurrence_date: o.date, title, done, done_at: done ? instant(o.date, o.startMin + 30 * (position + 1)) : null, position });
    });
  add("tasks", listRows);

  // ---------- learning ----------
  const GENRES = { Rozwój: "#6b9a78", Fantastyka: "#c9b3e6", Powieść: "#d58bb0", Nauka: "#4b86a6", Finanse: "#e2b53c", Kryminał: "#b4534b", Biografia: "#8ea3e0", Historia: "#a8a29e" };
  const genre = Object.fromEntries(Object.keys(GENRES).map((name) => [name, id()])) as Record<keyof typeof GENRES, string>;
  add("learn_settings", [{ book_goal: 18, category_id: category.Nauka }]);
  add("learn_genres", Object.entries(GENRES).map(([name, color], position) => ({ id: genre[name as keyof typeof GENRES], name, color, position })));
  // finished: how many days ago
  const books: [string, string, keyof typeof GENRES, number, "now" | "want" | "read" | "drop", number, number, string][] = [
    ["Pułapki myślenia", "Daniel Kahneman", "Nauka", 648, "now", 312, 0, ""],
    ["Diuna", "Frank Herbert", "Fantastyka", 784, "now", 421, 0, ""],
    ["Atomowe nawyki", "James Clear", "Rozwój", 320, "read", 12, 5, "Zmieniaj otoczenie, nie siłę woli. Stąd ładowarka w kuchni."],
    ["Projekt Hail Mary", "Andy Weir", "Fantastyka", 512, "read", 31, 5, "Najlepsza książka tego roku."],
    ["Psychologia pieniędzy", "Morgan Housel", "Finanse", 304, "read", 52, 4, "Oszczędzanie to różnica między ego a dochodem."],
    ["Dlaczego śpimy", "Matthew Walker", "Nauka", 448, "read", 74, 4, "Stała pora snu ważniejsza niż odsypianie."],
    ["Morderstwo w Orient Expressie", "Agatha Christie", "Kryminał", 256, "read", 96, 4, ""],
    ["Praca głęboka", "Cal Newport", "Rozwój", 304, "read", 121, 4, "Trzy godziny rano bez maili."],
    ["Sapiens. Od zwierząt do bogów", "Yuval Noah Harari", "Historia", 544, "read", 150, 5, ""],
    ["Solaris", "Stanisław Lem", "Fantastyka", 340, "read", 178, 5, ""],
    ["Urodzeni biegacze", "Christopher McDougall", "Biografia", 380, "read", 203, 4, "Po niej zaczęło się bieganie."],
    ["Rok 1984", "George Orwell", "Powieść", 352, "read", 231, 5, ""],
    ["Marsjanin", "Andy Weir", "Fantastyka", 384, "read", 258, 4, ""],
    ["Cyfrowy minimalizm", "Cal Newport", "Rozwój", 296, "read", 284, 3, ""],
    ["Ostatnie życzenie", "Andrzej Sapkowski", "Fantastyka", 332, "read", 310, 5, ""],
    ["Hobbit, czyli tam i z powrotem", "J.R.R. Tolkien", "Fantastyka", 304, "read", 337, 4, ""],
    ["Steve Jobs", "Walter Isaacson", "Biografia", 736, "want", 0, 0, ""],
    ["Lalka", "Bolesław Prus", "Powieść", 720, "want", 0, 0, ""],
    ["Miecz przeznaczenia", "Andrzej Sapkowski", "Fantastyka", 384, "want", 0, 0, ""],
    ["Zbrodnia i kara", "Fiodor Dostojewski", "Powieść", 544, "want", 0, 0, ""],
    ["Ulisses", "James Joyce", "Powieść", 816, "drop", 64, 2, "Może kiedyś."],
  ];
  add("learn_books", books.map(([title, author, g, pages, status, value, rating, note], i) => ({
    id: id(), title, author, genre_id: genre[g], pages, status, page: status === "read" ? pages : value, rating, note, finished_on: status === "read" ? addDays(today, -value) : null, created_at: instant(addDays(today, status === "read" ? -value - 25 : -30), at(10, i)),
  })));
  const studied = occurrences.filter((o) => o.blockId === series.course.id && weekdayOf(o.date) === 4 && isDone(o.blockId, o.date)).slice(-7);
  const CS50 = ["Scratch", "C", "Arrays", "Algorithms", "Memory", "Data Structures", "Python", "SQL", "HTML, CSS, JavaScript", "Flask", "Cybersecurity"];
  const cs50 = id();
  const wellBeing = id();
  const learnHow = id();
  add("learn_courses", [
    { id: cs50, title: series.course.title, platform: "Inna", lessons: CS50, done: studied.length, lesson_min: 120, due: day(9, 7), status: "active", block_plan: { days: series.course.days, startMin: series.course.start, durationMin: series.course.duration }, created_at: instant(day(-8, 1), at(9)) },
    { id: wellBeing, title: "The Science of Well-Being", platform: "Coursera", lessons: Array(10).fill(""), done: 4, lesson_min: 45, due: day(8, 7), status: "active", created_at: instant(day(-6, 1), at(9)) },
    { id: id(), title: "Financial Markets", platform: "Coursera", lessons: Array(7).fill(""), done: 0, lesson_min: 60, status: "plan", created_at: instant(day(-2, 1), at(9)) },
    { id: learnHow, title: "Learning How to Learn", platform: "Coursera", lessons: ["What is Learning?", "Chunking", "Procrastination and Memory", "Renaissance Learning and Unlocking Your Potential"], done: 4, lesson_min: 60, status: "fin", finished_on: day(-9, 7), created_at: instant(first, at(9)) },
  ]);
  add("learn_course_blocks", [{ block_id: series.course.id, course_id: cs50 }]);
  add("learn_lesson_log", [
    ...studied.map((o, i) => ({ course_id: cs50, lesson_no: i + 1, date: o.date, minutes: 60 })),
    ...[-5, -4, -2, -1].map((week, i) => ({ course_id: wellBeing, lesson_no: i + 1, date: day(week, 7), minutes: 45 })),
    ...[-12, -11, -10, -9].map((week, i) => ({ course_id: learnHow, lesson_no: i + 1, date: day(week, 7), minutes: 60 })),
  ]);
  add("learn_terms", [{ course_id: cs50, name: "Oddanie projektu końcowego", date: day(9, 7), start_min: at(20) }, { course_id: wellBeing, name: "Test z pierwszej połowy", date: day(2, 7), start_min: at(19) }]);

  // ---------- food ----------
  const products = new Map<string, Product>();
  const product = (name: string) => {
    const known = products.get(name);
    if (known) return known;
    const l = FOOD_LIBRARY.find((x) => x.name === name);
    if (!l) throw new Error(`Brak produktu w bibliotece: ${name}`);
    const p: Product = { id: id(), libraryKey: l.key, name, unit: l.unit, per100: { kcal: l.kcal, p: l.p, f: l.f, c: l.c }, measure: l.measure, weight: l.weight, aisle: l.aisle, createdAt: null };
    products.set(name, p);
    return p;
  };
  const recipe = (name: string, meal: Recipe["meal"], timeMin: number, servings: number, favorite: boolean, items: Record<string, number>, steps: string[]): Recipe => ({
    id: id(), name, meal, timeMin, servings, favorite, steps, items: Object.entries(items).map(([n, qty]) => ({ productId: product(n).id, qty, inMeasure: false })), createdAt: instant(first, at(10)), cooked: 0,
  });
  const recipes = {
    oats: recipe("Owsianka z bananem i masłem orzechowym", "br", 10, 1, true, { "Płatki owsiane": 70, "Mleko 2%": 250, Banan: 120, "Masło orzechowe": 20 }, ["Zagotuj mleko z płatkami.", "Gotuj 5 minut na małym ogniu.", "Dodaj banana i masło orzechowe."]),
    eggs: recipe("Jajecznica z pomidorem", "br", 10, 1, false, { Jajko: 180, "Chleb żytni": 70, Pomidor: 123, Masło: 5 }, ["Rozpuść masło na patelni.", "Wbij jajka i mieszaj 3 minuty.", "Podaj z pomidorem i chlebem."]),
    skyr: recipe("Skyr z granolą i borówkami", "br", 5, 1, true, { "Skyr naturalny": 250, Granola: 60, Borówki: 100, Miód: 10 }, ["Przełóż skyr do miski.", "Dodaj granolę, borówki i miód."]),
    curd: recipe("Kanapki z twarogiem i rzodkiewką", "br", 10, 1, false, { "Chleb żytni": 105, "Twaróg półtłusty": 120, Rzodkiewka: 60, Ogórek: 80 }, ["Rozgnieć twaróg.", "Posmaruj chleb, dodaj warzywa."]),
    curry: recipe("Kurczak curry z ryżem", "lu", 30, 2, true, { "Pierś z kurczaka": 350, "Ryż basmati": 160, "Mleko kokosowe z puszki": 200, "Papryka czerwona": 119, Cebula: 110, Curry: 6, Oliwa: 10 }, ["Ugotuj ryż.", "Podsmaż cebulę i kurczaka z curry.", "Dodaj paprykę i mleko kokosowe, duś 10 minut."]),
    bolognese: recipe("Makaron z sosem bolońskim", "lu", 40, 3, true, { "Mięso mielone wołowe 10% tłuszczu, surowe": 400, "Makaron pełnoziarnisty": 300, "Passata pomidorowa": 500, Cebula: 110, Marchew: 122, Czosnek: 9, Parmezan: 30, Oliwa: 10 }, ["Podsmaż cebulę, marchew i czosnek.", "Dodaj mięso, potem passatę.", "Duś 25 minut i podaj z makaronem."]),
    salmon: recipe("Łosoś z ziemniakami i brokułem", "lu", 35, 2, false, { Łosoś: 300, Ziemniaki: 600, Brokuł: 300, Oliwa: 15, Cytryna: 58 }, ["Upiecz ziemniaki w 200 °C przez 30 minut.", "Po 15 minutach dodaj łososia.", "Ugotuj brokuł na parze."]),
    chili: recipe("Chili z indykiem i fasolą", "lu", 45, 4, false, { "Mięso mielone z indyka, surowe": 500, "Fasola czerwona z puszki": 400, "Kukurydza z puszki": 200, "Pomidory krojone": 400, "Ryż biały długoziarnisty": 300, Cebula: 110 }, ["Podsmaż cebulę i mięso.", "Dodaj pomidory, fasolę i kukurydzę.", "Duś 30 minut i podaj z ryżem."]),
    dal: recipe("Curry z soczewicy ze szpinakiem", "di", 30, 2, true, { "Soczewica sucha": 160, "Mleko kokosowe z puszki": 150, "Passata pomidorowa": 300, Szpinak: 100, Curry: 6 }, ["Ugotuj soczewicę z passatą i curry.", "Dodaj mleko kokosowe i szpinak."]),
    salad: recipe("Sałatka z kurczakiem i awokado", "di", 20, 1, false, { "Pierś z kurczaka": 150, "Mix sałat": 80, Awokado: 60, "Pomidorki koktajlowe": 120, Feta: 30, Oliwa: 10, "Chleb żytni": 70 }, ["Usmaż kurczaka.", "Wymieszaj warzywa z oliwą i fetą."]),
    wrap: recipe("Tortilla z tuńczykiem", "di", 10, 1, false, { "Tortilla pełnoziarnista": 120, "Tuńczyk w sosie własnym": 120, "Kukurydza z puszki": 50, "Jogurt grecki": 40, "Mix sałat": 40, Pomidor: 80 }, ["Wymieszaj tuńczyka z jogurtem i kukurydzą.", "Zawiń w tortillę z warzywami."]),
    omelette: recipe("Omlet ze szpinakiem i fetą", "di", 15, 1, false, { Jajko: 180, Szpinak: 80, Feta: 40, "Chleb żytni": 70, Masło: 5 }, ["Podduś szpinak na maśle.", "Wlej jajka, dodaj fetę.", "Smaż pod przykryciem 5 minut."]),
    shake: recipe("Koktajl bananowy po treningu", "sn", 5, 1, true, { "Odżywka białkowa": 30, Banan: 120, "Mleko 2%": 300 }, ["Zmiksuj wszystko."]),
    apple: recipe("Jabłko z masłem orzechowym", "sn", 2, 1, false, { Jabłko: 182, "Masło orzechowe": 25 }, ["Pokrój jabłko i maczaj w maśle."]),
    hummus: recipe("Hummus z marchewką", "sn", 5, 1, false, { Hummus: 90, Marchew: 150 }, ["Pokrój marchew w słupki."]),
    yogurt: recipe("Jogurt grecki z malinami i orzechami", "sn", 3, 1, false, { "Jogurt grecki": 180, Maliny: 100, "Orzechy włoskie": 15 }, ["Wymieszaj w misce."]),
  };
  const index = foodIndex({ products: [...products.values()], recipes: Object.values(recipes), gone: { products: [], recipes: [] } });
  const r = recipes;
  const breakfasts = [r.oats, r.skyr, r.eggs, r.oats, r.curd, r.eggs, r.skyr];
  const lunches = [r.curry, r.curry, r.bolognese, r.bolognese, r.salmon, r.chili, r.chili];
  const dinners = [r.salad, r.dal, r.wrap, r.dal, r.omelette, r.wrap, r.salad];
  const entries = range(addDays(today, -35), day(1, 7)).flatMap((date) => {
    const weekday = weekdayOf(date);
    const snack = [1, 3, 5].includes(weekday) ? r.shake : [r.apple, r.yogurt, r.hummus][weekday % 3];
    const meals: [Entry["meal"], Recipe, number, number][] = [
      ["br", breakfasts[weekday - 1], 1, at(8)],
      ["lu", lunches[weekday - 1], [2, 4, 7].includes(weekday) ? 1.25 : 1, at(12, 45)],
      ["sn", snack, 1, at(16, 30)],
      ["di", dinners[weekday - 1], 1, at(20)],
    ];
    return meals.map(([meal, rec, qty, time]) => {
      const eaten = past(date, time + 20);
      const skipped = eaten && date < today && meal === "sn" && chance(0.15);
      const entry: Entry = { id: id(), date, meal, position: 0, recipeId: rec.id, productId: null, qty, measureQty: null, status: eaten ? (skipped ? "skipped" : "eaten") : "plan", eatenAt: null, snap: null, createdAt: "" };
      const value = entryValue({ ...entry, status: "plan" }, index);
      const snap = entry.status === "eaten" ? { eaten_at: instant(date, time + 20), snap_name: value.name, snap_kcal: value.kcal, snap_protein: value.p, snap_fat: value.f, snap_carbs: value.c } : {};
      return { id: entry.id, date, meal, position: 0, recipe_id: rec.id, qty, status: entry.status, ...snap };
    });
  });
  add("food_goals", [{ valid_from: first, base_kcal: 2300, goal: "keep", own: false }]);
  add("food_products", [...products.values()].map((p) => ({ id: p.id, library_key: p.libraryKey, name: p.name, unit: p.unit, kcal: p.per100.kcal, protein: p.per100.p, fat: p.per100.f, carbs: p.per100.c, measure: p.measure, measure_weight: p.weight, aisle: p.aisle })));
  add("food_recipes", Object.values(recipes).map((x) => ({ id: x.id, name: x.name, meal: x.meal, time_min: x.timeMin, servings: x.servings, steps: x.steps, favorite: x.favorite, created_at: x.createdAt })));
  add("food_recipe_items", Object.values(recipes).flatMap((x) => x.items.map((i, position) => ({ recipe_id: x.id, product_id: i.productId, qty: i.qty, position }))));
  add("food_entries", entries);
  add("food_shopping", ["Oliwa", "Curry", "Miód", "Masło orzechowe", "Płatki owsiane"].map((name) => ({ product_id: product(name).id, at_home: true })));

  // ---------- money ----------
  const firstOfMonth = (back: number) => {
    const [y, m] = today.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10);
  };
  const moneyFrom = firstOfMonth(4);
  const account = { main: id(), card: id(), savings: id() };
  add("money_accounts", [
    { id: account.main, name: "Konto osobiste", kind: "own", bank: "", start_amount: 5200, position: 0 },
    { id: account.card, name: "Karta", kind: "card", bank: "", start_amount: 1650, position: 1 },
    { id: account.savings, name: "Oszczędności", kind: "savings", bank: "", start_amount: 14500, position: 2 },
  ].map((a) => ({ ...a, start_date: moneyFrom, start_set_at: instant(moneyFrom, 0), created_at: instant(moneyFrom, 0) })));
  const MONEY = { "Jedzenie i zakupy": ["#3f7350", null, 1350], "Stałe płatności": ["#a16207", "fixed", null], Transport: ["#2643a8", null, 260], Rozrywka: ["#b45309", null, 480], "Sport i zdrowie": ["#c2410c", null, 300], Nauka: ["#6366f1", null, 200], "Dom i remont": ["#be185d", null, 600], Podróże: ["#0e7490", "trip", null], Inne: ["#71717a", "other", 250] } as const;
  const money = Object.fromEntries(Object.keys(MONEY).map((name) => [name, id()])) as Record<keyof typeof MONEY, string>;
  add("money_categories", Object.entries(MONEY).map(([name, [color, system_key]], position) => ({ id: money[name as keyof typeof MONEY], name, color, system_key, position })));
  add("money_settings", [{ default_account_id: account.card, renewals_from: today }]);
  add("money_limits", Object.entries(MONEY).flatMap(([name, [, , amount]]) => (amount ? [{ category_id: money[name as keyof typeof MONEY], month: moneyFrom, amount }] : [])));

  const tomorrowDay = Math.min(28, Number(addDays(today, 1).slice(8)));
  const anchor = (dayOfMonth: number, monthsBack = 8) => `${firstOfMonth(monthsBack).slice(0, 8)}${pad(dayOfMonth)}`;
  const subscriptions: ReturnType<typeof buildDemo>["subscriptions"] = [
    ["Spotify Premium", 23.99, "month", anchor(3), "Rozrywka", true],
    ["HBO Max", 29.99, "month", anchor(tomorrowDay), "Rozrywka", true],
    ["Netflix", 49, "month", anchor(14), "Rozrywka", true],
    ["iCloud+ 200 GB", 14.99, "month", anchor(9), "Chmura", true],
    ["Adobe Lightroom", 59, "month", anchor(22), "Praca", true],
    ["MultiSport", 149, "month", anchor(5), "Sport", true],
    ["Strava", 229.99, "year", anchor(17, 9), "Sport", true],
    ["Telefon", 45, "month", anchor(12), "Inne", true],
    ["Internet domowy", 65, "month", anchor(15), "Inne", true],
    ["Duolingo Super", 239.99, "year", anchor(8, 10), "Nauka", true],
    ["Legimi", 49.99, "month", anchor(11), "Nauka", false],
  ].map(([name, amount, cycle, date, kind, active]) => ({ id: id(), name, amount, cycle, anchor: date, kind, active }) as ReturnType<typeof buildDemo>["subscriptions"][number]);

  const transactions: Row[] = [];
  const spend = (date: string, description: string, amount: number, cat: keyof typeof MONEY, from = account.card, extra: Row = {}) => {
    if (date < moneyFrom || date > today) return;
    transactions.push({ kind: "expense", date, description, amount: Math.round(amount * 100) / 100, category_id: money[cat], account_id: from, created_at: instant(date, date === today ? Math.min(nowMin, at(9)) : at(18)), ...extra });
  };
  const cents = (a: number, b: number) => Math.round((a + random() * (b - a)) * 100) / 100;
  for (const s of subscriptions.filter((x) => x.active)) for (const date of renewalDates(s.anchor, s.cycle, moneyFrom, today)) spend(date, s.name, s.amount, "Stałe płatności", account.card, { subscription_row_id: s.id, renewal_date: date });
  for (const d of range(moneyFrom, today)) {
    const dayOfMonth = Number(d.slice(8));
    const weekday = weekdayOf(d);
    const move = (kind: string, description: string, amount: number, extra: Row) => transactions.push({ kind, date: d, description, amount, account_id: account.main, created_at: instant(d, d === today ? Math.min(nowMin, at(8)) : at(8)), ...extra });
    if (dayOfMonth === 10) move("income", "Wynagrodzenie", 7850, {});
    if (dayOfMonth === 11) {
      move("transfer", "Na wydatki", 3400, { to_account_id: account.card });
      move("transfer", "Oszczędności", 1000, { to_account_id: account.savings });
    }
    if (dayOfMonth === 20 && Number(d.slice(5, 7)) % 2 === 0) move("income", "Sesja zdjęciowa dla znajomych", 450, { income_other: true });
    if (dayOfMonth === 5) spend(d, "Czynsz i media", 2380, "Stałe płatności", account.main);
    if (dayOfMonth === 2) spend(d, "Bilet miesięczny", 110, "Transport");
    if (weekday === 6) spend(d, pick(["Lidl", "Biedronka", "Auchan"]), cents(125, 195), "Jedzenie i zakupy");
    if (weekday === 3) spend(d, pick(["Biedronka", "Carrefour Express", "Lidl"]), cents(38, 84), "Jedzenie i zakupy");
    if ([1, 4].includes(weekday) && chance(0.7)) spend(d, pick(["Żabka", "Piekarnia", "Rossmann"]), cents(9, 34), "Jedzenie i zakupy");
    if (weekday === 5 && !isChristmas(d)) spend(d, pick(["Pizza ze znajomymi", "Kręgle", "Kolacja na mieście", "Pub"]), cents(42, 88), "Rozrywka");
    if (weekday === 5 && chance(0.45)) spend(d, pick(["Bolt", "Uber"]), cents(18, 36), "Transport");
    if (weekday === 2 && chance(0.18)) spend(d, pick(["Apteka", "Decathlon"]), cents(24, 95), "Sport i zdrowie");
  }
  // Money matches the calendar, books and projects
  spend(day(-11, 2), "Dentysta", 250, "Sport i zdrowie");
  spend(day(-10, 6), "Prezent dla Kasi", 120, "Inne");
  spend(day(-7, 2), "Fryzjer", 80, "Inne");
  spend(day(-5, 3), "Dietetyk", 180, "Sport i zdrowie");
  spend(day(-4, 6), "Wystawa World Press Photo, bilet", 35, "Rozrywka");
  spend(day(-3, 4), "Fizjoterapeuta", 180, "Sport i zdrowie");
  spend(day(-1, 6), "Kino, bilety", 64, "Rozrywka");
  spend(addDays(today, -60), "Buty do biegania", 489, "Sport i zdrowie");
  spend(addDays(today, -13), "Farba i wałki, Leroy Merlin", 318.4, "Dom i remont");
  spend(addDays(today, -27), "Próbki farb, Castorama", 42.97, "Dom i remont");
  if (isAdvent(day(-1, 2))) spend(day(-1, 2), "Prezenty świąteczne", 286.5, "Inne");
  spend(addDays(today, -37), "Atomowe nawyki, Empik", 44.99, "Nauka");
  spend(addDays(today, -58), "Projekt Hail Mary, Empik", 49.99, "Nauka");
  spend(addDays(today, -30), "Diuna, Empik", 59.99, "Nauka");
  for (let week = -WEEKS; week <= 0; week++) if (week % 4 === 0) spend(day(week, 3), "Hiszpański, pakiet 4 lekcji", 100, "Nauka");

  // ---------- travel ----------
  const lisbon = id();
  const tatra = id();
  const krakow = id();
  const gdansk = id();
  const trip = (tripId: string, start: string, nights: number, values: Row) => ({ id: tripId, start_date: start, end_date: addDays(start, nights), tz: TZ, people: 1, packing_seen: true, ...values });
  const lisbonStart = day(8, 4);
  const tatraStart = day(12, 5);
  const krakowStart = day(-13, 5);
  const gdanskStart = day(-21, 5);
  add("trips", [
    trip(lisbon, lisbonStart, 4, { title: "Lizbona", country: "Portugalia", route: "WAW → LIS", lat: 38.7223, lon: -9.1393, tz: "Europe/Lisbon", budget: 4200, stay: "Apartament w Alfamie", stay_address: "Rua dos Remédios, Lisboa", stay_lat: 38.7121, stay_lon: -9.1262, template: "city", color: "#c2410c", keep: ["Czytanie"] }),
    trip(tatra, tatraStart, 2, { title: "Zakopane", country: "Polska", lat: 49.2992, lon: 19.9496, budget: 1300, people: 2, stay: "Pensjonat przy Krupówkach", stay_address: "Krupówki, Zakopane", stay_lat: 49.2946, stay_lon: 19.9524, template: "mountain", color: "#3f7350", keep: ["Czytanie"] }),
    trip(krakow, krakowStart, 2, { title: "Kraków", country: "Polska", lat: 50.0614, lon: 19.9366, budget: 1200, stay: "Hostel na Kazimierzu", stay_address: "Plac Nowy, Kraków", stay_lat: 50.052, stay_lon: 19.9449, template: "city", color: "#2f5fd0" }),
    trip(gdansk, gdanskStart, 3, { title: "Gdańsk", country: "Polska", lat: 54.352, lon: 18.6466, budget: 1600, in_money: false, stay: "Pokój we Wrzeszczu", template: "beach", color: "#be185d" }),
  ]);
  const flight = id();
  const lisbonStay = id();
  const krakowTrain = id();
  const krakowStay = id();
  const gdanskTrain = id();
  const gdanskStay = id();
  add("trip_bookings", [
    { id: flight, trip_id: lisbon, kind: "flight", title: "Lot WAW ⇄ LIS", details: "bagaż podręczny", code: "DEMO12", price: 1140, per: "person", date: lisbonStart, start_min: at(10, 25), end_min: at(13, 40), date2: addDays(lisbonStart, 4), start2: at(14, 35), end2: at(19, 45) },
    { id: lisbonStay, trip_id: lisbon, kind: "stay", title: "Apartament w Alfamie", details: "4 noce, śniadanie we własnym zakresie", code: "DEMO34", price: 1480, date: lisbonStart, start_min: at(15), date2: addDays(lisbonStart, 4), due_date: addDays(today, 20) },
    { id: id(), trip_id: lisbon, kind: "ticket", title: "Oceanarium, bilet", price: 110, per: "person", date: addDays(lisbonStart, 3), start_min: at(11), due_date: addDays(lisbonStart, -7) },
    { id: id(), trip_id: tatra, kind: "stay", title: "Pensjonat przy Krupówkach", price: 640, date: tatraStart, start_min: at(17), date2: addDays(tatraStart, 2), due_date: addDays(tatraStart, -14) },
    { id: krakowTrain, trip_id: krakow, kind: "other", title: "Pociąg Warszawa ⇄ Kraków", price: 198, date: krakowStart, start_min: at(16, 50), end_min: at(19, 20) },
    { id: krakowStay, trip_id: krakow, kind: "stay", title: "Hostel na Kazimierzu", price: 380, date: krakowStart, start_min: at(20), date2: addDays(krakowStart, 2) },
    { id: gdanskTrain, trip_id: gdansk, kind: "other", title: "Pociąg Warszawa ⇄ Gdańsk", price: 220, date: gdanskStart, start_min: at(15, 30), end_min: at(18, 30) },
    { id: gdanskStay, trip_id: gdansk, kind: "stay", title: "Pokój we Wrzeszczu", price: 690, date: gdanskStart, start_min: at(19), date2: addDays(gdanskStart, 3) },
  ]);
  // [day, from, to, title, cost, lat, lon, kind]
  type Point = [number, number, number, string, number, number, number, string];
  const points: [string, Point[]][] = [
    [lisbon, [
      [1, at(16, 30), at(17, 30), "Praça do Comércio", 0, 38.7077, -9.1365, "see"], [1, at(18), at(19), "Miradouro da Senhora do Monte", 0, 38.719, -9.1327, "see"], [1, at(19, 45), at(21), "Time Out Market", 90, 38.707, -9.146, "food"],
      [2, at(9, 30), at(10, 15), "Pastéis de Belém", 25, 38.6975, -9.2032, "food"], [2, at(10, 30), at(12, 30), "Mosteiro dos Jerónimos", 80, 38.6979, -9.2068, "see"], [2, at(13), at(14), "Torre de Belém", 0, 38.6916, -9.216, "see"], [2, at(16), at(18), "LX Factory", 60, 38.7036, -9.1785, "see"],
      [3, at(9), at(13), "Sintra: Palácio da Pena", 90, 38.7876, -9.3906, "see"], [3, at(15), at(17), "Cabo da Roca", 0, 38.7804, -9.4989, "see"],
      [4, at(11), at(13, 30), "Oceanário de Lisboa", 0, 38.7636, -9.0937, "see"], [4, at(16), at(18), "Castelo de São Jorge", 65, 38.7139, -9.1335, "see"], [4, at(20), at(22), "Kolacja z fado w Alfamie", 160, 38.7118, -9.1295, "food"],
      [5, at(9, 30), at(10, 30), "Elevador de Santa Justa", 0, 38.7121, -9.1394, "see"],
    ]],
    [tatra, [[2, at(8), at(15), "Morskie Oko", 60, 49.2014, 20.0713, "see"], [2, at(18), at(20), "Kolacja na Krupówkach", 140, 49.2946, 19.9524, "food"], [3, at(9, 30), at(13), "Dolina Kościeliska", 20, 49.2754, 19.869, "see"]]],
    [krakow, [[2, at(10), at(12, 30), "Wawel", 45, 50.0541, 19.9352, "see"], [2, at(13, 30), at(15), "Rynek Główny", 60, 50.0617, 19.9373, "food"], [2, at(16), at(18), "Fabryka Schindlera", 40, 50.0475, 19.9617, "see"], [3, at(10), at(12), "Kopiec Kościuszki", 24, 50.0549, 19.8934, "see"]]],
    [gdansk, [[2, at(10), at(13), "Europejskie Centrum Solidarności", 35, 54.3612, 18.6497, "see"], [2, at(15), at(18), "Długi Targ i Żuraw", 50, 54.3486, 18.6533, "see"], [3, at(11), at(16), "Plaża w Brzeźnie", 30, 54.4106, 18.6267, "see"]]],
  ];
  add("trip_points", points.flatMap(([trip_id, list]) => list.map(([d, start_min, end_min, title, cost, lat, lon, kind], i) => ({ trip_id, day: d, start_min, end_min, title, cost, lat, lon, kind, place: title, in_calendar: false, created_at: instant(day(-14 - (trip_id === gdansk ? 10 : 0), 1), i) }))));
  add("trip_items", ([[lisbon, "city", 3], [tatra, "mountain", 0], [krakow, "city", 99], [gdansk, "beach", 99]] as const).flatMap(([trip_id, template, packed]) => templateItems(template).map((i, position) => ({ trip_id, grp: i.grp, title: i.title, from_template: true, position, done: position < packed }))));
  const tripSpend = (date: string, description: string, amount: number, trip_id: string, booking_id: string | null = null) => spend(date, description, amount, "Podróże", account.savings, { trip_id, booking_id });
  tripSpend(day(-3, 2), "Lot WAW ⇄ LIS", 1140, lisbon, flight);
  tripSpend(addDays(krakowStart, -10), "Pociąg Warszawa ⇄ Kraków", 198, krakow, krakowTrain);
  tripSpend(addDays(krakowStart, -10), "Hostel na Kazimierzu", 380, krakow, krakowStay);
  tripSpend(addDays(krakowStart, 1), "Bilety wstępu i obiad", 168, krakow);
  tripSpend(addDays(krakowStart, 2), "Kawa, pamiątki i przekąski", 86.5, krakow);
  for (const [amount, description, booking_id] of [[220, "Pociąg Warszawa ⇄ Gdańsk", gdanskTrain], [690, "Pokój we Wrzeszczu", gdanskStay], [385, "Jedzenie i bilety", null]] as const)
    transactions.push({ kind: "expense", date: gdanskStart, description, amount, category_id: money.Podróże, account_id: account.savings, trip_id: gdansk, booking_id, outside: true, created_at: instant(gdanskStart, at(18)) });
  add("money_transactions", transactions);

  // ---------- pages ----------
  const pages: Row[] = [];
  const databases: Row[] = [];
  const fields: Row[] = [];
  const rows: Row[] = [];
  const text = (type: string, value = "", props: Row = {}) => ({ id: id(), type, props, ...(value && { content: [{ type: "text", text: value, styles: {} }] }) });
  const addPage = (title: string, icon: string, body: Row[], favorite = false) => {
    const pageId = id();
    pages.push({ id: pageId, title, icon, body, favorite, position: pages.length + 10 });
    return pageId;
  };
  // A cell of a select or status column holds the label here and the option id in the database
  const addTable = (pageTitle: string, key: PageTemplateKey, intro: string, names: string[], values: unknown[][], favorite = false) => {
    const [table] = buildTemplateBlocks(key, id);
    const pageId = addPage(pageTitle, TEMPLATES[key].icon, [text("paragraph", intro), { id: id(), type: "database", props: { ref: table.id, from: "" } }], favorite);
    databases.push({ id: table.id, page_id: pageId, type: "table", position: 0, content: { ...table.content, title: TEMPLATES[key].name } });
    table.fields.forEach((f, position) => fields.push({ id: f.id, block_id: table.id, name: f.name, type: f.type, config: f.config, position, is_title: f.is_title }));
    values.forEach((cells, position) => {
      const cellsById: Row = {};
      cells.forEach((value, i) => {
        const f = table.fields.find((x) => x.name === names[i]);
        if (!f) throw new Error(`Brak kolumny ${names[i]} w szablonie ${key}`);
        if (value === null) return;
        const option = f.config.options?.find((o) => o.label === value);
        if (f.config.options && !option) throw new Error(`Brak opcji ${value} w kolumnie ${names[i]}`);
        cellsById[f.id] = option ? option.id : value;
      });
      rows.push({ id: id(), block_id: table.id, values: cellsById, position });
    });
  };
  addTable("Filmy i seriale", "films", "Co oglądam, co polecili znajomi i co czeka na wolny wieczór.", ["Tytuł", "Typ", "Status", "Sezon", "Odcinek", "Platforma", "Ocena", "Dodano"], [
    ["Severance", "Serial", "Oglądam", 2, 4, "Apple TV+", null, day(-4, 2)], ["The Bear", "Serial", "Oglądam", 3, 2, "Disney+", null, day(-6, 5)],
    ["Diuna: Część druga", "Film", "Obejrzane", null, null, "HBO Max", 5, day(-9, 6)], ["Oppenheimer", "Film", "Obejrzane", null, null, "Kino", 5, day(-11, 6)], ["1670", "Serial", "Obejrzane", 1, 8, "Netflix", 5, day(-8, 3)],
    ["Wielka woda", "Serial", "Obejrzane", 1, 6, "Netflix", 4, day(-10, 4)], ["Dark", "Serial", "Do obejrzenia", 1, 1, "Netflix", null, day(-3, 1)], ["Nowy początek", "Film", "Do obejrzenia", null, null, null, null, day(-2, 7)], ["Perfect Days", "Film", "Do obejrzenia", null, null, null, null, day(-1, 3)],
  ], true);
  addTable("Lista zakupów na prezenty", "shop", "Pomysły na prezenty dla bliskich.", ["Rzecz", "Sklep", "Kwota", "Kupione"], [["Kawa ziarnista dla taty", "Online", 69, true], ["Szalik dla mamy", "Online", 119, true], ["Gra planszowa dla Tomka", "Online", 98.5, true], ["Album o fotografii dla Kasi", "Online", 89, false], ["Papier i wstążki", "Biedronka", 24.99, false]]);
  addTable("Przydatne strony", "sites", "Miejsca w sieci, do których wracam.", ["Nazwa", "Adres", "Kategoria", "Ocena", "Koszt / mies.", "Notatka"], [["Unsplash", "https://unsplash.com", "Design", 5, 0, "Zdjęcia do inspiracji"], ["Coolors", "https://coolors.co", "Design", 4, 0, "Palety kolorów do portfolio"], ["Have I Been Pwned", "https://haveibeenpwned.com", "Bezpieczeństwo", 5, 0, "Sprawdzam wycieki haseł"], ["Coursera", "https://www.coursera.org", "Nauka", 4, 0, "Kursy w trybie audytu"], ["Khan Academy", "https://www.khanacademy.org", "Nauka", 5, 0, "Powtórka z matematyki"], ["Wolfram Alpha", "https://www.wolframalpha.com", "Narzędzia", 4, 0, "Szybkie obliczenia"]]);
  addTable("Pomysły", "ideas", "Wszystko, co wpada do głowy i nie ma jeszcze swojego miejsca.", ["Pomysł", "Status", "Potencjał", "Notatka"], [["Kalendarz ze zdjęciami miasta", "Sprawdzam", 4, "12 miesięcy, 12 dzielnic"], ["Wspólne gotowanie raz w miesiącu", "Nowy", 5, "Każdy przynosi jeden składnik"], ["Kurs ceramiki", "Nowy", 3, "Sprawdzić ceny"], ["Własny podcast", "Odpada", 2, "Za dużo montażu"]]);
  addPage("Cele na najbliższe miesiące", "lucide:target", [
    text("paragraph", "Trzy rzeczy, które naprawdę chcę zrobić. Reszta może poczekać."),
    text("heading", "Zdrowie", { level: 2 }), text("checkListItem", "Przebiec 10 km poniżej 52 minut", { checked: true }), text("checkListItem", "Ukończyć półmaraton poniżej 2 godzin", { checked: false }), text("checkListItem", "Spać średnio 7,5 godziny", { checked: false }),
    text("heading", "Rozwój", { level: 2 }), text("checkListItem", "Przeczytać 18 książek", { checked: false }), text("checkListItem", "Skończyć CS50x", { checked: false }),
    text("heading", "Twórczość", { level: 2 }), text("checkListItem", "Opublikować portfolio", { checked: false }),
    text("quote", "Lepiej skończyć trzy rzeczy niż zacząć dziesięć."),
  ], true);
  addPage("Notatki: Atomowe nawyki", "lucide:notebook-pen", [
    text("paragraph", "James Clear. Najważniejsze myśli po lekturze, własnymi słowami."),
    text("bulletListItem", "Nawyk potrzebuje wyraźnej wskazówki: miejsca i pory."), text("bulletListItem", "Otoczenie wygrywa z silną wolą."), text("bulletListItem", "Opuszczony jeden dzień to wypadek, dwa to początek nowego nawyku."),
    text("callout", "U mnie zadziałało: ładowarka w kuchni i książka na poduszce.", { icon: "emoji:💡" }),
  ]);
  add("pages", pages);
  add("page_blocks", databases);
  add("page_fields", fields);
  add("page_rows", rows);

  return {
    seed,
    subscriptions,
    profile: {
      display_name: DEMO_NAME, timezone: TZ, week_start: "mon", clock: "24", weight_kg: KG, height_cm: 178, sleep_goal_min: 450, sleep_bedtime: "22:45", weekly_km_goal: 25, weekly_workouts_goal: 3, currency: "PLN",
      goals: ["train", "sleep", "learn", "proj", "money", "food", "travel", "pass"], modules: ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"], learn_goal_hours: 5,
      tracked_sports: { run: { on: true, goal: null }, gym: { on: true, goal: null }, joga: { on: true, goal: 1 } },
      block_status_since: first, onboarding_step: 4, pending_pages: [], first_steps_hidden: true, calendar_from_hour: 6, calendar_to_hour: 23,
    },
    // Generated passwords that open nothing; a few weak and old ones, so that the vault check has something to show
    passwords: [
      ["Google", "alex.demo@example.com", "", "accounts.google.com", "Prywatne", -60, true], ["GitHub", "alex-demo", "", "github.com", "Studia", -90, true], ["Coursera", "alex.demo@example.com", "", "coursera.org", "Studia", -120, false],
      ["Slack", "alex@firma.example", "", "slack.com", "Praca", -45, true], ["Notion", "alex@firma.example", "", "notion.so", "Praca", -200, true], ["Allegro", "alex.demo@example.com", "lato2023", "allegro.pl", "Prywatne", -700, false],
      ["Netflix", "alex.demo@example.com", "Demo-Wspolne-77!", "netflix.com", "Prywatne", -150, false], ["Spotify", "alex.demo@example.com", "Demo-Wspolne-77!", "spotify.com", "Prywatne", -150, false], ["Strava", "alex.demo@example.com", "", "strava.com", "Prywatne", -80, true], ["Booking.com", "alex.demo@example.com", "", "booking.com", "Prywatne", -30, true],
    ].map(([service, login, password, url, cat, changed, tfa]) => ({ service, login, password: password || `Demo-${crypto.randomUUID().slice(0, 13)}!`, url: `https://${url}`, category: cat, changed: addDays(today, changed as number), tfa }) as PasswordEntry),
  };
}
