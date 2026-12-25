import type { PhoneSport } from "@/features/phone/contract";

import { bestSets, chartOf, exerciseStats, findExercise, findExercises, isUsed } from "./exercise-model";
import { readSport } from "./model";
import { runNumbers } from "./run-numbers";
import { NOW, sport } from "./sample-sport";
import { copyOf, findTemplates, isFull, isSameTemplate, missingIn, moveInTemplate, newTemplate, planOf, templateDraft, templateInput, toggleInTemplate, whenOf } from "./template-model";

const set = (exercise_id: string, values: object) => ({ id: "s", exercise_id, exercise_position: 0, set_no: 1, set_type: "N", done: true, weight_kg: null, reps: null, duration_s: null, distance_km: null, ...values });
const workout = (sessionId: string, day: string, sets: object[]) => ({ sessionId, startLocal: `${day}T17:00:00`, title: "Push", templateId: null, completed: true, note: null, sets });
const row = (id: string, name: string, kind: string) => ({ id, name, kind, bodyweight: kind === "bw" || kind === "wbw", hidden: false, rest_s: null, note: null, muscle_group: null, equipment: null });
const data = {
  ...sport,
  exercises: [row("bench", "Wyciskanie na ławce", "wr"), row("plank", "Moja deska", "dur"), row("dips", "Moje dipy", "bw")],
  setsHistory: [
    workout("a", "2026-09-01", [set("bench", { weight_kg: 60, reps: 5 }), set("plank", { duration_s: 60 }), set("dips", { reps: 8 })]),
    workout("b", "2026-11-10", [set("bench", { weight_kg: 100, reps: 1, set_type: "W" }), set("bench", { weight_kg: 70, reps: 5 }), set("plank", { duration_s: 75 }), set("dips", { reps: 10 })]),
  ],
} as unknown as PhoneSport;
const legs = data.templates[0];

it("counts the limit only on the Free plan", () => {
  const three = [legs, legs, legs];
  expect(isFull({ plan: "free", templates: three })).toBe(true);
  expect(isFull({ plan: "free", templates: [legs] })).toBe(false);
  expect(isFull({ plan: "pro", templates: three })).toBe(false);
  expect(isFull({ plan: null, templates: three })).toBe(false);
});

it("edits a draft and says what it still needs", () => {
  const bench = findExercise(data, "bench")!;
  const draft = templateDraft(legs, data);
  expect(isSameTemplate(draft, templateDraft(legs, data))).toBe(true);
  const both = toggleInTemplate(draft, bench);
  expect(isSameTemplate(draft, both)).toBe(false);
  expect(isSameTemplate(draft, toggleInTemplate(both, bench))).toBe(true);
  expect(moveInTemplate(both, both.exercises[1].key, 0).exercises.map(({ name }) => name)).toEqual(["Wyciskanie na ławce", "Przysiad ze sztangą"]);
  expect(missingIn(newTemplate())).toBe("Wpisz nazwę szablonu.");
  expect(missingIn({ ...newTemplate(), name: "Góra" })).toBe("Dodaj przynajmniej jedno ćwiczenie.");
  expect(missingIn(draft)).toBeNull();
});

it("copies a template without its id and days, within the longest name", () => {
  const copy = templateInput(copyOf({ ...templateDraft(legs, data), name: "x".repeat(60) }), data);
  expect(copy).toMatchObject({ weekdays: [], startTime: "18:30" });
  expect(copy).not.toHaveProperty("id");
  expect(copy.name).toHaveLength(60);
});

it("sends an exercise renamed since under its new name", () => {
  const draft = toggleInTemplate(newTemplate(), { ...findExercise(data, "bench")!, name: "Stara nazwa" });
  expect(templateInput(draft, data).items[0].exerciseName).toBe("Wyciskanie na ławce");
});

it("finds templates by name or exercise, without Polish letters", () => {
  expect(findTemplates([legs], "sztanga", "all")).toEqual([legs]);
  expect(findTemplates([legs], "", "none")).toEqual([]);
});

it("plans a template on its nearest free day", () => {
  const read = readSport(data, NOW);
  expect(whenOf(legs, read)).toEqual({ text: "jutro", isAhead: true });
  // This Wednesday is already in the plan
  expect(planOf(legs, read)).toMatchObject({ day: "2026-11-25", startMin: 1110, templateId: "legs", step: 2 });
});

it("offers a new exercise only when there is none with this name", () => {
  const all = [findExercise(data, "bench")!, { ...findExercise(data, "plank")!, hidden: true }];
  expect(findExercises(all, "LAWCE", "all")).toMatchObject({ found: [{ id: "bench" }], canAdd: true });
  expect(findExercises(all, "wyciskanie na lawce", "all").canAdd).toBe(false);
  expect(findExercises(all, "moja deska", "all")).toMatchObject({ found: [], canAdd: false, none: "To ćwiczenie jest ukryte albo w innej partii." });
  expect(findExercises(all, "", "hidden").found).toMatchObject([{ id: "plank" }]);
});

it("takes the best set without warm-ups", () => {
  expect([...bestSets(data)]).toEqual([["bench", "70 kg × 5"], ["plank", "1:15"], ["dips", "10 powt."]]);
  expect(isUsed(data, "bench")).toBe(true);
  expect(isUsed(data, "nowhere")).toBe(false);
});

it("counts progress in the chosen range and measure", () => {
  const read = (id: string, withBody = false) => exerciseStats(findExercise(data, id)!, data, withBody);
  const kg = chartOf(read("bench"), "kg", "3m", "2026-11-17");
  expect(kg).toMatchObject({ points: [{ value: 60 }, { value: 70 }], change: "+10 kg od 01.09" });
  expect(chartOf(read("bench"), "kg", "3m", "2027-06-01").points).toHaveLength(1);
  expect(chartOf(read("plank"), null, "all", "2026-11-17").change).toBe("+15 s od 01.09");
  expect(read("dips").measures.map(({ key }) => key)).toEqual(["reps"]);
  expect(read("dips", true).measures.map(({ key }) => key)).toEqual(["rm", "kg", "volume"]);
  expect(read("bench").history.map(({ isRecord }) => isRecord)).toEqual([true, false]);
});

it("counts this month's runs beside the previous one", () => {
  const [km, , longest, fastest] = runNumbers(readSport(data, NOW), null);
  expect(km).toEqual({ label: "W listopadzie", value: "18,4 km", note: "październik: 36,3 km" });
  expect(longest).toMatchObject({ value: "12,0 km", note: "nd. 15.11" });
  expect(fastest).toMatchObject({ value: "5:18 /km", note: "wt. 10.11" });
});
