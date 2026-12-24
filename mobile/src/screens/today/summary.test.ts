import { readDay, withChanges } from "./day";
import { at, LOADED_AT, occurrence, sampleDay, TUESDAY } from "./sample-day";
import { type Choices, itemsToSave, mealsToSave, resultRows, summarySteps, withSuggestions } from "./summary";

jest.mock("expo-crypto", () => ({ randomUUID: () => "e1" }));

const YESTERDAY = "2026-11-16";
const MEAL = { id: "m1", meal: "Kolacja", name: "Sałatka", kcal: 378 };
const sample = sampleDay();
function evening(change: Parameters<typeof sampleDay>[0] = {}) {
  const data = withChanges(sampleDay({ meals: 1, mealList: [MEAL], ...change }), [], LOADED_AT);
  const day = readDay(data, at("22:10"))!;
  return { data, day, steps: summarySteps(data, day) };
}

test("yesterday comes first, then the day by the hour, then the meals", () => {
  const { steps } = evening({ occurrences: [...sample.occurrences, occurrence("math", YESTERDAY, 480, 120, "Matematyka", "studies")] });
  expect(steps.map(({ key }) => key)).toEqual([`math:${YESTERDAY}`, `lecture:${TUESDAY}`, `run:${TUESDAY}`, `exam:${TUESDAY}`, `reading:${TUESDAY}`, "m1"]);
});

test("two moved blocks never get the same hour", () => {
  const { day, steps } = evening({ tasks: sample.tasks.map((task) => ({ ...task, done: task.id === "t1" || task.id === "t4" })) });
  const choices = withSuggestions(steps, {}, day, "24");
  const slots = steps.flatMap((step) => {
    const choice = choices[step.key];
    return "block" in step && choice.answer === "move" ? [{ ...choice.to, end: choice.to.startMin + step.block.durationMin }] : [];
  });
  expect(slots).toHaveLength(2);
  const [a, b] = slots;
  expect(a.date !== b.date || a.end <= b.startMin || b.end <= a.startMin).toBe(true);
});

test("the made decisions stay, the rest follows the suggestions, and undecided meals are not saved", () => {
  const { day, steps } = evening();
  const made: Choices = { [`lecture:${TUESDAY}`]: { answer: "missed", reason: "tired" } };
  const choices = withSuggestions(steps, made, day, "24");
  const items = itemsToSave(steps, choices);
  expect(items).toHaveLength(4);
  expect(items[0]).toEqual({ blockId: "lecture", date: TUESDAY, status: "missed", reason: "tired" });
  expect(mealsToSave(steps, choices)).toEqual([]);
  expect(mealsToSave(steps, { ...choices, m1: { answer: "eaten" } })).toEqual([{ op: "status", id: "m1", status: "eaten" }]);
  expect(resultRows(steps, choices, 2)).toContainEqual(["Posiłki do decyzji jutro", 1]);
});
