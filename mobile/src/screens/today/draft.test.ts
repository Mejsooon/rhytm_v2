import { readDay, withChanges } from "./day";
import { completed, type Draft, missingIn, newDraft, previewOf, readSentence, saveCall, undoCall, withStart } from "./draft";
import { at, LOADED_AT, sampleDay, TUESDAY } from "./sample-day";

const NOW = at("16:34");
const data = withChanges(sampleDay({ templates: [{ id: "push", name: "Push" }], kinds: [] }), [], LOADED_AT);
const day = readDay(data, NOW)!;
const read = (text: string) => readSentence(text, data, day);
const call = (draft: Draft) => saveCall(draft, data, day, "e1", NOW);

test("a sentence without the end gets the usual length, and the preview shows only what was said", () => {
  const draft = read("bieg 10 km jutro 7:00");
  expect(draft).toMatchObject({ kind: "run", date: "2026-11-18", startMin: 420, endMin: 480, amount: "10" });
  expect(previewOf(draft, data, day)).toEqual([["Typ", "Bieg"], ["Dzień", "jutro, śr 18.11"], ["Dystans", "10 km"], ["Godzina", "07:00"]]);
  expect(call(draft)).toEqual(["saveRun", expect.objectContaining({ kind: "easy", date: "2026-11-18", start: "07:00", distanceKm: 10, durationS: null, plannedMin: 60 })]);
});

test("a night needs both hours", () => {
  expect(missingIn(read("sen 23:40"))?.field).toBe("start");
  expect(call(read("sen 23:40–7:10"))).toEqual(["saveSleepLog", expect.objectContaining({ date: TUESDAY, sleptAt: "23:40", wokeAt: "07:10" })]);
});

test("a sentence without an hour asks for it, and the form starts from the next full hour", () => {
  const draft = read("blok nauka matma");
  expect(missingIn(draft)).toEqual({ message: "Wybierz godzinę.", field: "start" });
  expect(completed(draft, data, day)).toMatchObject({ title: draft.title, startMin: 1020, endMin: 1080 });
});

test("a workout that is over is saved as done, a gym session never is", () => {
  const over = { date: TUESDAY, startMin: 840, endMin: 900 };
  const run = { ...newDraft("run", data, day), ...over, amount: "8,5" };
  expect(call(run)).toEqual(["saveRun", expect.objectContaining({ distanceKm: 8.5, durationS: 3600, plannedMin: null })]);
  expect(undoCall(run, data, day, { id: "s1" }, "e1")).toEqual(["deleteItems", { sessionIds: ["s1"], occurrences: [] }]);
  const gym = { ...newDraft("gym", data, day), ...over };
  expect(call(gym)).toEqual(["planGymSession", expect.objectContaining({ templateId: "push", start: "14:00", end: "15:00" })]);
  expect(undoCall(gym, data, day, { id: "s1", before: null }, "e1")).toEqual(["undoSession", "s1", null]);
});

test("the undo of a night brings back the one from before", () => {
  const draft = { ...newDraft("sleep", data, day), startMin: 60 };
  expect(undoCall(draft, data, day, {}, "e1")).toEqual(["saveSleepLog", expect.objectContaining({ sleptAt: "23:40", wokeAt: "07:20" })]);
});

test("moving the start keeps the length, and the end stays before midnight", () => {
  const draft = { ...newDraft("block", data, day), startMin: 600, endMin: 690 };
  expect(withStart(draft, 660)).toMatchObject({ startMin: 660, endMin: 750 });
  expect(withStart(draft, 1400).endMin).toBe(1435);
});

test("names, distances and hours are checked before saving", () => {
  const block = newDraft("block", data, day);
  expect(missingIn(block)?.message).toBe("Wpisz nazwę.");
  expect(missingIn({ ...block, title: "Nauka", endMin: block.startMin })?.field).toBe("end");
  expect(missingIn({ ...newDraft("run", data, day), amount: "dużo" })?.message).toMatch(/dystans/);
  expect(missingIn({ ...newDraft("expense", data, day), title: "Obiad", amount: "24,505" })?.message).toMatch(/kwotę/);
});

test("a past hour in a sentence is a plan, not a made-up result", () => {
  expect(call(read("bieg 21 km 9:00"))).toEqual(["saveRun", expect.objectContaining({ durationS: null, plannedMin: 60 })]);
  expect(call(read("bieg 21 km 9:00–11:00"))).toEqual(["saveRun", expect.objectContaining({ durationS: 7200, plannedMin: null })]);
});

test("what the server would refuse is said before saving", () => {
  expect(missingIn(read("blok telefon 23:45"))?.message).toMatch(/15 minut/);
  expect(missingIn({ ...newDraft("habit", data, day), title: "a".repeat(81) })?.message).toMatch(/80 znaków/);
  expect(missingIn({ ...newDraft("run", data, day), amount: "301" })?.message).toMatch(/300 km/);
  expect(missingIn({ ...newDraft("expense", data, day), title: "Dom", amount: "9999999,99" })).toBeNull();
  expect(missingIn({ ...newDraft("expense", data, day), title: "Dom", amount: "10000000" })?.message).toMatch(/za duża/);
});

test("late in the evening the form starts from an hour that is still ahead", () => {
  const late = readDay(data, at("22:10"))!;
  expect(newDraft("block", data, late)).toMatchObject({ startMin: 1380, endMin: 1435 });
});
