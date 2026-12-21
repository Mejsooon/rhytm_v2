import { describe, expect, it } from "vitest";

import type { SportData } from "@/features/sport/load-sport";
import type { SportItem } from "@/features/sport/model";
import { BENCH_PRESS, DIPS, run, sportData, TEMPLATE_PUSH } from "@/features/sport/sport-test-data";
import type { TrainingForm } from "../../changes/plan";
import { overlap } from "../../changes/planned-change";
import { calendar, workout } from "../../changes/test-data";
import { buildTargets, busyTime, type TargetList } from "../../changes/targets";
import { buildTraining, trainingSchema, type TrainingInput } from "./training";

// Today is Tuesday 17.11.2026, 12:00; the plan starts on Monday 23.11
type Workout = TrainingInput["weeks"][number]["workouts"][number];
const CLOCK = { today: "2026-11-17", nowMin: 720 };
const MONDAYS = ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"];
const day = (week: number, weekday: number) => new Date(Date.parse(`${MONDAYS[week]}T00:00:00Z`) + (weekday - 1) * 86_400_000).toISOString().slice(0, 10);

const setup = (items: SportItem[], o: Partial<SportData> = {}): [SportData, TargetList] => {
  const sport = sportData({ items, ...o });
  const c = calendar({ blocks: [], sport: items });
  return [sport, { ...buildTargets({ blocks: c, workouts: c, templates: sport.templates.map((t) => ({ ...t, workout_template_items: t.items })), habits: null, projects: null }, CLOCK), busy: busyTime(c, CLOCK, ["calendar", "sport"]), clock: CLOCK }];
};
const formOf = (built: ReturnType<typeof buildTraining>): TrainingForm => {
  if ("problems" in built) throw new Error(built.problems.join("\n"));
  return built.form;
};
const problemsOf = (built: ReturnType<typeof buildTraining>): string[] => {
  if (!("problems" in built)) throw new Error("expected problems");
  return built.problems;
};

const ran = (id: string, date: string, km: number, o: Partial<SportItem> = {}) => run(id, date, { startMin: 480, distanceKm: km, durationS: km * 360, ...o });
// 100 km in 28 days = 25 a week, the longest 12, 6:00 /km
const HISTORY = [ran("1", "2026-10-22", 10), ran("2", "2026-10-25", 12), ran("3", "2026-10-29", 10), ran("4", "2026-11-01", 12), ran("5", "2026-11-05", 10), ran("6", "2026-11-08", 12), ran("7", "2026-11-10", 10), ran("8", "2026-11-12", 12), ran("9", "2026-11-15", 12), ran("old", "2026-10-20", 30)];
// kms of a week: Tuesday, Thursday, a long run on Saturday
const runs = (weeks: number[][], o: Partial<TrainingInput> = {}): TrainingInput => ({
  sport: "run",
  from: MONDAYS[0],
  pain: "none",
  weeks: weeks.map((kms, w) => ({ workouts: kms.map((km, i): Workout => ({ date: day(w, [6, 2, 4][i]), start: "16:00", km, kind: i === 0 ? "long" : "easy", note: "tempo rozmowy" })) })),
  ...o,
});
const GOOD = [[12, 8, 5], [13, 8, 6], [14, 9, 6], [10, 7, 5]];

describe("buildTraining of runs", () => {
  it("builds four weeks with km, length and texts counted by code", () => {
    const form = formOf(buildTraining(runs(GOOD), ...setup(HISTORY)));
    expect(form).toMatchObject({ sport: "run", unit: "km", from: MONDAYS[0], fixed: [0, 0, 0, 0] });
    expect(form.items).toHaveLength(12);
    expect(form.items[0]).toMatchObject({ name: "Bieg spokojny", detail: "tempo rozmowy", week: 1, load: 8, run: { km: 8, runKind: "easy" } });
    // 8 km × 6:00 = 48 min
    expect(form.items[0].slots[0]).toEqual({ date: day(0, 2), startMin: 960, durationMin: 50 });
    expect(form.items.filter((i) => i.name === "Długi bieg").map((i) => i.detail)).toEqual(["tyle, ile Twój najdłuższy bieg", "1 km dalej niż tydzień wcześniej", "1 km dalej niż tydzień wcześniej", "lżejszy tydzień, żeby odpocząć"]);
  });

  it.each([
    ["the sum of a week", [GOOD[0], [13, 10, 8], GOOD[2], GOOD[3]], /Tydzień 2.*31 km.*27,5 km/],
    ["the longest run", [[16, 5, 4], GOOD[1], GOOD[2], GOOD[3]], /Tydzień 1.*16 km.*13,2 km/],
    ["the fourth week", [...GOOD.slice(0, 3), [12, 8, 7]], /Tydzień 4.*27 km.*24,6 km/],
  ])("says how many km are allowed: %s", (_, weeks, text) => {
    const problems = problemsOf(buildTraining(runs(weeks), ...setup(HISTORY)));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(text);
  });

  it("counts the runs that are planned already, but not the missed ones", () => {
    const planned = run("plan", day(0, 1), { planned: true, distanceKm: 6, startMin: 480 });
    const [problem] = problemsOf(buildTraining(runs(GOOD), ...setup([...HISTORY, planned])));
    expect(problem).toMatch(/Tydzień 1.*31 km.*27,5 km.*6 km/);
    expect(formOf(buildTraining(runs(GOOD), ...setup([...HISTORY, { ...planned, skippedAt: "2026-11-16T10:00:00" }]))).fixed).toEqual([0, 0, 0, 0]);
    expect(formOf(buildTraining(runs([[12, 7], ...GOOD.slice(1)]), ...setup([...HISTORY, planned]))).fixed).toEqual([6, 0, 0, 0]);
  });

  it("does not grow from a planned run that is too long, and names it", () => {
    const planned = run("plan", day(0, 1), { planned: true, distanceKm: 20, startMin: 480 });
    const [first, second] = [[5], [13, 8, 6]];
    const text = (weeks: number[][]) => buildTraining(runs(weeks), ...setup([...HISTORY, planned]));
    const problems = problemsOf(text([first, [22, 5], GOOD[2], GOOD[3]]));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/Tydzień 2.*22 km.*14,5 km/);
    const built = text([first, second, GOOD[2], GOOD[3]]);
    expect(formOf(built).items.find((i) => i.week === 2 && i.name === "Długi bieg")!.detail).toBe("7 km krócej niż tydzień wcześniej");
    expect("text" in built && built.text).toMatch(/20 km.*dłuższy.*13,2 km/);
  });

  it("says plainly when the planned runs alone are too much", () => {
    const planned = [1, 3, 5].map((d) => run(`p${d}`, day(0, d), { planned: true, distanceKm: 10, startMin: 480 }));
    const [problem] = problemsOf(buildTraining(runs(GOOD), ...setup([...HISTORY, ...planned])));
    expect(problem).toMatch(/Tydzień 1.*już.*30 km.*27,5 km.*nie ma miejsca/);
  });

  it("starts low without a history", () => {
    const low = [[3, 3, 3], [4, 3, 3], [4, 4, 4], [3, 3, 3]];
    const form = formOf(buildTraining(runs(low), ...setup([])));
    // 3 km × 7:00 = 21 min
    expect(form.items[0].slots[0].durationMin).toBe(25);
    expect(form.items.find((i) => i.name === "Długi bieg")!.detail).toBe("tempo rozmowy");
    expect(problemsOf(buildTraining(runs([[4, 4, 4], ...low.slice(1)]), ...setup([])))[0]).toMatch(/12 km.*10 km/);
  });

  it("names a clash, the past, a wrong week, a missing distance and the horizon", () => {
    const input = runs(GOOD);
    input.weeks[0].workouts[0].date = "2026-11-16";
    input.weeks[1].workouts[0].km = null;
    const text = problemsOf(buildTraining(input, ...setup([...HISTORY, run("inny", day(2, 2), { planned: true, startMin: 970, title: "Bieg z Olą" })]))).join("\n");
    expect(text).toMatch(/2026-11-16 jest poza tygodniem 1/);
    expect(text).toMatch(/przeszłość/);
    expect(text).toMatch(/Tydzień 2.*kilometr/);
    expect(text).toMatch(/Bieg z Olą/);
    expect(problemsOf(buildTraining({ ...input, from: "2026-12-28" }, ...setup(HISTORY))).join("\n")).toMatch(/60 dni/);
  });

  it("leaves the reason of a run without a note empty", () => {
    const input = runs(GOOD);
    input.weeks[0].workouts[1].note = null;
    expect(formOf(buildTraining(input, ...setup(HISTORY))).items[0].detail).toBe("");
  });

  it("asks to mention pain noted in a recent run", () => {
    const [sport, list] = setup([...HISTORY.slice(1), ran("1", "2026-11-14", 10, { feeling: "pain" })]);
    const built = buildTraining(runs(GOOD), sport, list);
    expect("text" in built && built.text).toMatch(/bolało/);
  });

  it("never gives a day a second workout by swapping, whatever the picks", () => {
    // The whole day is taken, so the second time has to be on another day
    const full = [0, 1, 2, 3].flatMap((w) => [2, 4, 6].map((d) => run(`x${w}${d}`, day(w, d), { planned: true, kind: "other", startMin: 0, durationMin: 950 })));
    const late = full.map((x, i) => ({ ...x, key: `s:y${i}`, sessionId: `y${i}`, startMin: 1050, durationMin: 300 }));
    const [sport, list] = setup([...HISTORY, ...full, ...late]);
    const form = formOf(buildTraining(runs(GOOD), sport, list));
    const moved = form.items.flatMap((i) => (i.slots[1] && i.slots[1].date !== i.slots[0].date ? [i.slots[1].date] : []));
    expect(moved.length).toBeGreaterThan(0);
    expect(new Set(moved).size).toBe(moved.length);
    expect(moved.some((d) => full.some((x) => x.date === d))).toBe(false);
  });
});

describe("buildTraining of gym", () => {
  const thursdays = MONDAYS.map((_, w) => day(w, 4));
  const occurrences = thursdays.map((d) => workout(`t:${TEMPLATE_PUSH}:${d}`, d, 900, { title: "Push", durationMin: 23 }));
  const gym = (dates: string[], o: Partial<Workout> = {}): TrainingInput => ({ sport: "gym", from: MONDAYS[0], pain: "none", weeks: dates.map((date) => ({ workouts: [{ date, start: "15:00", template: "G1", ...o }] })) });
  const anyDay = sportData().templates.map((t) => ({ ...t, weekdays: [] }));

  it("fills the days of the template with weights and counts the kg", () => {
    const form = formOf(buildTraining(gym(thursdays), ...setup(occurrences)));
    // An exercise without a history has no weight
    expect(form.weights).toEqual({ [TEMPLATE_PUSH]: { [BENCH_PRESS]: [72.5, 75, 77.5, 65] } });
    expect(form.weights![TEMPLATE_PUSH][DIPS]).toBeUndefined();
    expect(form).toMatchObject({ unit: "kg", fixed: [0, 0, 0, 0] });
    // 72.5 kg × 4 sets × 5 reps
    expect(form.items[0]).toMatchObject({ name: "Push", detail: "Wyciskanie na ławce 72,5 kg", week: 1, load: 1450, gym: { templateId: TEMPLATE_PUSH } });
    expect(form.items.every((i) => i.slots.every((s) => s.date === i.slots[0].date))).toBe(true);
  });

  it("counts the workouts of the template that the plan leaves alone", () => {
    const other = { ...sportData().templates[0], id: "legs", name: "Nogi", weekdays: [1] };
    const legs = workout(`t:legs:${day(0, 1)}`, day(0, 1), 900, { title: "Nogi", durationMin: 23 });
    const form = formOf(buildTraining(gym(thursdays), ...setup([...occurrences, legs], { templates: [...sportData().templates, other] })));
    expect(form.fixed).toEqual([1450, 0, 0, 0]);
  });

  it("does not put a template with days on another day", () => {
    const problems = problemsOf(buildTraining(gym([day(0, 5), ...thursdays.slice(1)]), ...setup(occurrences)));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/Push.*cz/);
  });

  it("refuses a day on which the template is already logged or moved", () => {
    const session = run("s1", day(0, 5), { kind: "gym", title: "Push", templateId: TEMPLATE_PUSH, templateDate: day(0, 4), planned: true, startMin: 900 });
    expect(problemsOf(buildTraining(gym(thursdays), ...setup([...occurrences.slice(1), session]))).join("\n")).toMatch(/Push.*już/);
  });

  const twoOnThursday = [sportData().templates[0], { ...sportData().templates[0], id: "legs", name: "Nogi", start_time: "17:00:00" }];
  const bothOccurrences = [...occurrences, ...thursdays.map((d) => workout(`t:legs:${d}`, d, 1020, { title: "Nogi", durationMin: 23 }))];
  const both = (push: string, legs: string): TrainingInput => ({ ...gym(thursdays), weeks: thursdays.map((date) => ({ workouts: [{ date, start: push, template: "G1" }, { date, start: legs, template: "G2" }] })) });

  it("keeps clear of the template day of an unticked workout, whatever the picks", () => {
    // The second one from 16:00 could swap to 15:00, where Push stays when it is unticked
    const form = formOf(buildTraining(both("10:00", "16:00"), ...setup(bothOccurrences, { templates: twoOnThursday })));
    const week = form.items.filter((i) => i.week === 1);
    const own = week.map((i) => bothOccurrences.find((o) => "gym" in i && o.templateId === i.gym.templateId && o.date === thursdays[0])!);
    expect(week.every((i) => i.slots.length === 2)).toBe(true);
    for (const a of [...week[0].slots, own[0]]) for (const b of [...week[1].slots, own[1]]) expect(overlap(a, b)).toBe(false);
  });

  it("does not put a workout on the template day of another one", () => {
    const problems = problemsOf(buildTraining(both("17:00", "19:00"), ...setup(bothOccurrences, { templates: twoOnThursday })));
    expect(problems).toHaveLength(4);
    expect(problems[0]).toMatch(/Push.*Nogi/);
  });

  // The first days of a week, a workout on each
  const perWeek = (n: number): TrainingInput => ({ ...gym(thursdays), weeks: MONDAYS.map((_, w) => ({ workouts: Array.from({ length: n }, (_x, i) => ({ date: day(w, i + 1), start: "15:00", template: "G1" })) })) });
  it("allows three workouts a week without a history or template days", () => {
    const data = setup([], { templates: anyDay, setsHistory: [] });
    expect(formOf(buildTraining(perWeek(3), ...data)).items).toHaveLength(12);
    const problems = problemsOf(buildTraining(perWeek(4), ...data));
    expect(problems).toHaveLength(4);
    expect(problems[0]).toMatch(/Tydzień 1.*4.*najwyżej 3/);
  });

  it("allows one workout a week more than so far", () => {
    // 13 in 28 days = 4 a week, rounded up
    const past = Array.from({ length: 13 }, (_, i) => run(`g${i}`, `2026-11-${String(i + 1).padStart(2, "0")}`, { kind: "gym", title: "Push" }));
    const data = setup(past, { templates: anyDay });
    expect(formOf(buildTraining(perWeek(5), ...data)).items).toHaveLength(20);
    const planned = run("extra", day(0, 7), { kind: "gym", planned: true, title: "Push" });
    expect(problemsOf(buildTraining(perWeek(5), ...setup([...past, planned], { templates: anyDay })))).toEqual([expect.stringMatching(/Tydzień 1.*6.*najwyżej 5.*1 już/)]);
  });

  it("counts every day of every template, also when two share a day", () => {
    const templates = twoOnThursday.map((t) => ({ ...t, weekdays: [1, 4] }));
    const weeks = MONDAYS.map((_, w) => ({ workouts: [1, 4].flatMap((d) => [{ date: day(w, d), start: "15:00", template: "G1" }, { date: day(w, d), start: "17:00", template: "G2" }]) }));
    expect(formOf(buildTraining({ ...gym(thursdays), weeks }, ...setup([], { templates }))).items).toHaveLength(16);
  });

  it("does not crash without templates or with a wrong number", () => {
    expect(problemsOf(buildTraining(gym(thursdays), ...setup([], { templates: [], setsHistory: [] })))).toHaveLength(1);
    expect(problemsOf(buildTraining(gym(thursdays, { template: "G9" }), ...setup(occurrences))).join("\n")).toMatch(/G9/);
  });

  it("counts sets when nothing has a weight", () => {
    const form = formOf(buildTraining(gym(thursdays), ...setup(occurrences, { setsHistory: [] })));
    expect(form).toMatchObject({ unit: "sets" });
    expect(form.items[0]).toMatchObject({ load: 7, detail: "Wyciskanie na ławce, Pompki na poręczach" });
  });
});

describe("pain", () => {
  it.each([
    ["some", /lekarza.*fizjoterapeuty/],
    ["unknown", /zapytaj/i],
  ] as const)("%s gives no plan, whatever else is wrong", (pain, text) => {
    const problems = problemsOf(buildTraining(runs([[90], [90], [90], [90]], { pain }), ...setup([])));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(text);
  });
});

describe("trainingSchema", () => {
  it("takes exactly four weeks of 1–5 workouts", () => {
    expect(trainingSchema.safeParse(runs(GOOD)).success).toBe(true);
    expect(trainingSchema.safeParse(runs(GOOD.slice(1))).success).toBe(false);
    expect(trainingSchema.safeParse(runs([[], ...GOOD.slice(1)])).success).toBe(false);
  });
});
