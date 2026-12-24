import { activityKinds , ACTIVITY_COLORS } from "@/features/sport/activities";

import { activityDraft, activityInput, activityInputOf, beforeOf, chosenSport, endOf, planDraft, readActivity, readPlan, readRun, runDraft, runInput, runInputOf, stepKm, stepPace } from "./form-model";
import { readSport } from "./model";
import { NOW, sport as data } from "./sample-sport";

const sport = readSport(data, NOW);
const itemOf = (key: string) => data.items.find((one) => one.key === key)!;
const plan = itemOf("s:run-2026-11-17");
const early = itemOf("s:run-2026-11-21");
const kinds = activityKinds([]);

it("compares a new run with the average and counts the week", () => {
  const draft = { ...runDraft(sport, null), km: "8", time: "45:52" };
  expect(draft).toMatchObject({ day: "2026-11-17", startMin: 920 });
  expect(readRun(draft, sport)).toMatchObject({ canSave: true, pace: 344, paceNote: "1 s wolniej niż średnio", weekNote: "Po zapisie w tym tygodniu: 8 z 25 km.", kcal: 580 });
  expect(readRun({ ...draft, day: "2026-11-15" }, sport).weekNote).toBeNull();
});

it("does not save a run with a wrong distance or time, and offers to plan one without a time", () => {
  const empty = runDraft(sport, null);
  expect(readRun(empty, sport)).toMatchObject({ canSave: false, canPlan: false, isKmBad: false, isTimeBad: false });
  expect(readRun({ ...empty, km: "0" }, sport)).toMatchObject({ isKmBad: true, canPlan: false });
  expect(readRun({ ...empty, km: "8" }, sport)).toMatchObject({ canSave: false, canPlan: true });
  expect(readRun({ ...empty, km: "8", time: "99:99:99:1" }, sport)).toMatchObject({ isTimeBad: true, canPlan: false });
});

it("starts the result from the plan, but never in the future", () => {
  const draft = runDraft(sport, plan);
  expect(draft).toMatchObject({ km: "10", time: "1:00:00", day: "2026-11-17", startMin: 960 });
  expect(readRun(draft, sport).paceNote).toBe("jak w planie");
  expect(runDraft(sport, early).day).toBe("2026-11-17");
  expect(runInput(draft, readRun(draft, sport))).toMatchObject({ id: "run-2026-11-17", durationS: 3600, distanceKm: 10 });
});

it("remembers what to go back to", () => {
  expect(runInputOf(plan)).toMatchObject({ id: "run-2026-11-17", durationS: null, plannedMin: 60 });
  expect(beforeOf({ ...plan, startLocal: null, skippedAt: "2026-11-17T18:00:00Z", skipReason: "tired" })).toMatchObject({ startLocal: "2026-11-17T16:00:00", skippedAt: "2026-11-17T18:00:00Z", skipReason: "tired" });
  expect(activityInputOf(itemOf("s:other-2026-11-13"), data)).toMatchObject({ kind: "Tenis", done: true, durationS: 4500, difficulty: 6 });
});

it("keeps the seconds of an untouched time of another sport", () => {
  const item = { ...itemOf("s:other-2026-11-13"), durationS: 4490 };
  const draft = activityDraft(sport, item);
  expect(draft.minutes).toBe(75);
  const tennis = chosenSport(draft, kinds)!;
  expect(activityInput(draft, tennis, null).durationS).toBe(4490);
  expect(activityInput({ ...draft, minutes: 60 }, tennis, null).durationS).toBe(3600);
});

it("treats one's own sport with a known name as that sport", () => {
  const own = { name: "", ownName: " tenis ", ownColor: ACTIVITY_COLORS[3], ownHasDistance: true };
  expect(chosenSport(own, kinds)).toMatchObject({ name: "Tenis", hasDistance: false });
  expect(chosenSport({ ...own, ownName: "Kajaki" }, kinds)).toEqual({ name: "Kajaki", color: ACTIVITY_COLORS[3], hasDistance: true, met: 5 });
  expect(readActivity({ ...activityDraft(sport, null), ...own, ownName: "" }, kinds, 72).canSave).toBe(false);
});

it("counts the length of a plan", () => {
  const draft = planDraft(sport);
  expect(draft).toMatchObject({ step: 1, kind: "gym", templateId: "legs", day: "2026-11-18", startMin: null });
  expect(readPlan({ ...draft, kind: "run" }, data)).toMatchObject({ minutes: 50, runNote: "Wyjdzie około 50 min.", subtitle: "Spokojny, 8 km, 50 min", canGoOn: true });
  expect(readPlan({ ...draft, kind: "run", km: "" }, data).canGoOn).toBe(false);
  expect(readPlan({ ...draft, kind: "run", pace: "1:00" }, data)).toMatchObject({ canGoOn: false, isPaceBad: true });
  expect(readPlan({ ...draft, templateId: null }, data)).toMatchObject({ name: "Siłownia", minutes: 60 });
});

it("changes a plan from its own time, and repeats a workout from the best free one", () => {
  expect(planDraft(sport, { item: early })).toMatchObject({ step: 1, km: "14", day: "2026-11-21", startMin: 450, isOwnTime: true });
  expect(readPlan(planDraft(sport, { item: early }), data).minutes).toBe(early.durationMin);
  expect(planDraft(sport, { copyOf: itemOf("s:gym-2026-11-16") })).toMatchObject({ step: 2, minutes: 90, startMin: null, day: "2026-11-18" });
});

it("does not change what was not touched in a planned run", () => {
  const short = { ...early, distanceKm: 7, durationMin: 46 };
  const draft = planDraft(sport, { item: short });
  expect(readPlan(draft, data).minutes).toBe(46);
  expect(readPlan({ ...draft, km: "8" }, data).minutes).toBe(55);
  const noKm = planDraft(sport, { item: { ...early, distanceKm: null, durationMin: 40 } });
  expect(noKm.km).toBe("");
  expect(readPlan(noKm, data)).toMatchObject({ km: null, canGoOn: true, minutes: 40 });
  expect(readPlan({ ...noKm, km: "x" }, data).canGoOn).toBe(false);
  const open = planDraft(sport, { item: { ...early, distanceKm: 2, endLocal: null, durationMin: 60 } });
  expect(open.pace).toBe("5:45");
  expect(readPlan(open, data).canGoOn).toBe(true);
});

it("ends a late workout on the next day", () => {
  expect(endOf("2026-11-30", 1410, 60)).toEqual({ end: "00:30", endDate: "2026-12-01" });
  expect([stepKm("8", 1), stepKm("1", -1), stepKm("", 1), stepPace("5:45", -5), stepPace("2:00", -5)]).toEqual(["9", "1", "1", "5:40", "2:00"]);
});
