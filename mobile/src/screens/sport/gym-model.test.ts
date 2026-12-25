import type { PhoneSport } from "@/features/phone/contract";

import { addSet, amountOf, bestSeconds, bump, copyPrevious, doneCount, editGym, type Gym, hasContent, newGym, nextType, press, recordAt, removeSet, startStopwatch, stopStopwatch, tick, tidy, tidyAll, toggleExercise, typed, withWorkouts, workoutOf } from "./gym-model";
import { sport, workout } from "./sample-sport";

const row = (id: string, over: object) => ({ id, user_id: "", session_id: "old", exercise_id: "bench", exercise_position: 1, set_no: 1, set_type: "N", done: true, weight_kg: null, reps: null, duration_s: null, distance_km: null, ...over });
const data = {
  ...sport,
  items: [workout({ date: "2026-11-16", kind: "gym", title: "Push", sessionId: "old", templateId: "push" })],
  exercises: [{ id: "bench", name: "Wyciskanie na ławce", kind: "wr", bodyweight: false, rest_s: null, note: "łokcie", hidden: false }, { id: "plank", name: "Deska", kind: "dur", bodyweight: false, rest_s: 60, note: null, hidden: false }],
  setsHistory: [{ sessionId: "old", startLocal: "2026-11-16T17:00:00", title: "Push", templateId: "push", completed: true, sets: [row("1", { weight_kg: 70, reps: 6 }), row("2", { set_no: 2, weight_kg: 72.5, reps: 4 }), row("3", { exercise_id: "plank", exercise_position: 2, duration_s: 70 })] }],
  templates: [{ id: "push", name: "Push", items: [{ exercise_id: "bench", exerciseName: "Wyciskanie na ławce", sets_count: 3, reps_text: "5–6", rest_s: 150, position: 0 }] }],
} as unknown as PhoneSport;
const clock = { today: "2026-11-17", nowMin: 980 };
const now = 1_000_000;
const start = (over: object = {}): Gym => newGym({ id: "new", now, clock, data, template: data.templates[0], ...over });
const first = { exercise: 0, set: 0 };
const ticked = (gym: Gym, at = first) => tick(gym, at, now) as Gym;
const END = { effort: 7, note: "", isTemplate: false };

it("starts a template with the sets of the last time beside", () => {
  const { exercises, title } = start();
  expect(title).toBe("Push");
  expect(exercises[0]).toMatchObject({ restS: 150, target: "5–6", note: "łokcie" });
  expect(exercises[0].sets.map(({ previous }) => previous)).toEqual([{ load: 70, result: 6 }, { load: 72.5, result: 4 }, { load: 72.5, result: 4 }]);
});

it("takes the previous result when an empty set is ticked, and starts the rest", () => {
  const gym = ticked(start());
  expect(gym.exercises[0].sets[0]).toMatchObject({ load: "70", result: "6", isDone: true });
  expect(gym.rest).toEqual({ endsAt: now + 150_000, length: 150 });
  expect(ticked(gym).exercises[0].sets[0].isDone).toBe(false);
});

it("has no rest after the last set nor in a workout written down later", () => {
  const all = [0, 1, 2].reduce((gym, set) => ticked(gym, { exercise: 0, set }), start());
  expect(all.rest).toBeNull();
  expect(ticked(start({ later: { day: "2026-11-16", startMin: 960, minutes: 60 } })).rest).toBeNull();
});

it("asks for the missing number of an exercise done for the first time", () => {
  const added = toggleExercise(start({ template: null }), { id: "new-one", name: "Face pull", group: "Barki", equipment: "", kind: "wr", own: true, hidden: false, restS: null, note: "" }, data);
  expect(tick(added, first, now)).toBe("load");
  expect(tick(press(added, { ...first, field: "load" }, "5", true), first, now)).toBe("result");
});

it("types numbers and times from the right", () => {
  const type = (keys: string, isDigitsOnly: boolean, isTime: boolean) => [...keys].reduce((text, key) => typed(text, key as "1", isDigitsOnly, isTime, false), "");
  expect(type("72,5", false, false)).toBe("72,5");
  expect(type(",5", false, false)).toBe("0,5");
  expect(type("1,2", true, false)).toBe("12");
  expect(type("145", true, true)).toBe("1:45");
  expect(type("2,", true, true)).toBe("2:00");
  expect(type("145<", true, true)).toBe("0:14");
  expect(typed("70", "8", false, false, true)).toBe("8");
});

it("keeps a set done while it is corrected, unless its result is cleared", () => {
  const done = ticked(start());
  const heavier = tidy(press(done, { ...first, field: "load" }, "8", true), first);
  expect(heavier.exercises[0].sets[0]).toMatchObject({ load: "8", isDone: true });
  expect(tidy(press(done, { ...first, field: "result" }, "<", true), first).exercises[0].sets[0].isDone).toBe(false);
});

it("steps from the previous result", () => {
  expect(bump(start(), { ...first, field: "load" }, 1).exercises[0].sets[0].load).toBe("72,5");
  expect(bump(start(), { ...first, field: "result" }, -1).exercises[0].sets[0].result).toBe("5");
});

it("marks the best set as a record", () => {
  const heavy = ticked(press(start(), { ...first, field: "load" }, "9", true));
  expect(recordAt(heavy, 0, data)).toBe(-1);
  const record = [..."80"].reduce((gym, key, i) => press(gym, { ...first, field: "load" }, key as "8", i === 0), start());
  expect(recordAt(ticked(record), 0, data)).toBe(0);
  expect(recordAt(nextType(ticked(record), first), 0, data)).toBe(-1);
});

it("times a plank and ticks it", () => {
  const plank = toggleExercise(start({ template: null }), { id: "plank", name: "Deska", group: "Brzuch", equipment: "", kind: "dur", own: false, hidden: false, restS: 60, note: "" }, data);
  expect(bestSeconds(plank, 0, data)).toBe(70);
  const running = startStopwatch(plank, first, now);
  const saved = stopStopwatch(running, now + 75_000, true);
  expect(saved.stopwatch).toBeNull();
  expect(saved.exercises[0].sets[0]).toMatchObject({ result: "1:15", isDone: true });
  expect(recordAt(saved, 0, data)).toBe(0);
  expect(doneCount(stopStopwatch(running, now + 75_000, false))).toBe(0);
});

it("adds a set like the last one and drops an exercise without sets", () => {
  const more = addSet(ticked(start(), { exercise: 0, set: 2 }), 0);
  expect(more.exercises[0].sets[3]).toMatchObject({ load: "", isDone: false, previous: { load: 72.5, result: 4 } });
  const none = [2, 1, 0].reduce((gym, set) => removeSet(gym, { exercise: 0, set }), start());
  expect(none.exercises).toEqual([]);
});

it("does not take out an exercise with a finished set", () => {
  const bench = { id: "bench", name: "Wyciskanie na ławce", group: "", equipment: "", kind: "wr" as const, own: false, hidden: false, restS: null, note: "" };
  expect(toggleExercise(ticked(start()), bench, data).exercises).toHaveLength(1);
  expect(toggleExercise(start(), bench, data).exercises).toHaveLength(0);
});

it("compares the volume with the last time", () => {
  expect(amountOf(ticked(start()), data)).toEqual({ value: "420 kg", label: "ostatnio 710" });
});

it("sends only the finished sets, with the plan it was started from", () => {
  const item = workout({ date: "2026-11-17", kind: "gym", title: "Push", planned: true, sessionId: null, templateId: "push", key: "t:push:2026-11-17" });
  const gym = ticked(start({ template: null, item }));
  const sent = workoutOf(gym, now + 30 * 60_000, END);
  expect(sent).toMatchObject({ plan: { templateId: "push", date: "2026-11-17" }, templateId: "push", newTemplate: null, log: { date: "2026-11-17", start: "16:20", durationMin: 30 } });
  expect(sent.exercises).toEqual([{ id: "bench", name: "Wyciskanie na ławce", restS: 150, sets: [{ type: "N", kg: 70, reps: 6, seconds: null, km: null }] }]);
});

it("reads a finished workout back as it was", () => {
  const gym = editGym(data.items[0], data, now);
  expect(hasContent(gym)).toBe(false);
  expect(workoutOf(gym, now, END).exercises.map(({ sets }) => sets.length)).toEqual([2, 1]);
  expect(hasContent(copyPrevious(nextType(gym, first), first))).toBe(true);
});

it("shows a waiting workout in place of its plan", () => {
  const plan = workout({ date: "2026-11-17", kind: "gym", title: "Push", planned: true, sessionId: null, templateId: "push", key: "t:push:2026-11-17" });
  const sent = workoutOf(ticked(start({ template: null, item: plan })), now + 60_000, END);
  const merged = withWorkouts({ ...data, items: [...data.items, plan] }, [sent]);
  expect(merged.items.map(({ key, planned }) => [key, planned])).toEqual([["s:old", false], ["s:new", false]]);
  expect(merged.setsHistory.at(-1)).toMatchObject({ sessionId: "new", completed: true, sets: [{ exercise_id: "bench", weight_kg: 70, reps: 6 }] });
  expect(withWorkouts(merged, [sent]).items).toHaveLength(2);
});

it("keeps the stopwatch with its set when others are removed, and stops it with its own", () => {
  const plank = { id: "plank", name: "Deska", group: "Brzuch", equipment: "", kind: "dur", own: true, hidden: false, restS: 60, note: "" } as const;
  const bench = { ...plank, id: "bench", name: "Wyciskanie na ławce", kind: "wr" } as const;
  const timed = startStopwatch(toggleExercise(start(), plank, data), { exercise: 1, set: 1 }, now);
  expect(toggleExercise(timed, bench, data).stopwatch).toMatchObject({ exercise: 0, set: 1 });
  expect(removeSet(timed, { exercise: 1, set: 0 }).stopwatch).toMatchObject({ exercise: 1, set: 0 });
  expect(removeSet(timed, { exercise: 1, set: 1 }).stopwatch).toBeNull();
  expect(toggleExercise(timed, plank, data).stopwatch).toBeNull();
});

it("takes no distance the server would refuse", () => {
  const rowing = toggleExercise(start({ template: null }), { id: "row", name: "Wioślarz", group: "Inne", equipment: "", kind: "dist", own: true, hidden: false, restS: null, note: "" }, data);
  const typedIn = [..."500"].reduce((gym, key, i) => press(gym, { ...first, field: "load" }, key as "5", i === 0), rowing);
  expect(typedIn.exercises[0].sets[0].load).toBe("50");
});

it("unticks a set left without a result by a closed app", () => {
  const cleared = press(ticked(start()), { ...first, field: "result" }, "<", true);
  expect(doneCount(cleared)).toBe(1);
  expect(doneCount(tidyAll(cleared))).toBe(0);
});

it("asks before losing typed numbers, but not an untouched workout", () => {
  expect(hasContent(start())).toBe(false);
  expect(hasContent(press(start(), { ...first, field: "load" }, "8", true))).toBe(true);
});
