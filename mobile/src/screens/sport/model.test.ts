import { sportStatus } from "@/features/sport/model";

import { current, dayWord, deletionOf, eightWeeks, gapText, goalText, latest, monthNumbers, readSport, rowText, rowValue, targetOf, upcoming } from "./model";
import { NOW, sport as data } from "./sample-sport";

const sport = readSport(data, NOW);
const entry = (key: string) => {
  const item = data.items.find((one) => one.key === key)!;
  return { item, status: sportStatus(item, sport.clock) };
};
const text = (key: string) => rowText(entry(key), sport.clock.today, "24");
const value = (key: string) => rowValue(entry(key), sport.details);

it("says what every workout is about", () => {
  expect(text("s:run-2026-11-17")).toBe("trwa do 17:00");
  expect(text("s:run-2026-11-21")).toBe("sob. 21.11, 07:30, 14 km");
  expect(text("s:gym-2026-11-14")).toBe("sob. 14.11, niezrobiony");
  expect(text("s:run-2026-11-15")).toBe("nd. 15.11, 5:51 /km");
  expect(text("s:gym-2026-11-16")).toBe("wczoraj, 1 h 30 min");
  expect([value("s:run-2026-11-15"), value("s:gym-2026-11-16"), value("s:other-2026-11-13"), value("s:gym-2026-11-14")]).toEqual(["12,0 km", "842,5 kg", "1:15 h", ""]);
  expect(dayWord("2026-11-18", "2026-11-17")).toBe("jutro");
});

it("splits workouts into the current one, the plan and the last ones", () => {
  expect(current(sport)?.item.title).toBe("Bieg 10 km");
  expect(upcoming(sport).map(({ item }) => item.title)).toEqual(["Nogi", "Długi bieg"]);
  expect(latest(sport, 3).map(({ item }) => item.date)).toEqual(["2026-11-16", "2026-11-15", "2026-11-14"]);
});

it("counts the plan into the goals and offers to close the gap", () => {
  expect(sport.week.goals.map(goalText).map(({ value: v, note }) => [v, note])).toEqual([["0 z 25 km", "w planie 24 km"], ["1 z 4", "w planie 3"]]);
  expect(gapText(sport)).toEqual({ text: "Do 25 km brakuje 1 km.", label: "Wydłuż długi bieg do 15 km" });
});

it("counts the month without missed workouts", () => {
  expect(monthNumbers(sport).map(({ value: v, note }) => [v, note])).toEqual([["18,4 km", "październik: 36,3 km"], ["842,5 kg", "1 trening"], ["4 treningi", "1 niezrobiony"], ["4,5 h", "razem w listopadzie"]]);
});

it("shows only the user's own sport when running and the gym are off", () => {
  const tracked = { run: { on: false, goal: null }, gym: { on: false, goal: null }, tenis: { on: true, goal: 2 } };
  const own = readSport({ ...data, profile: { ...data.profile, tracked } }, NOW);
  expect(own.visible.map(({ title }) => title)).toEqual(["Tenis"]);
  expect(goalText(own.week.goals[0])).toMatchObject({ value: "0 z 2 sesji", note: "w planie 0 sesji" });
  expect(monthNumbers(own)[0]).toEqual({ label: "Sesje", value: "1", note: "październik: 0" });
});

it("puts the time of the last week last", () => {
  const { bars, legend } = eightWeeks(sport);
  expect(bars.map(({ from }) => from).slice(-2)).toEqual(["2026-11-09", "2026-11-16"]);
  expect(bars.at(-1)?.minutes).toBe(90);
  expect(legend.map(({ name }) => name).sort()).toEqual(["Bieg", "Siłownia", "Tenis"]);
});

it("points at a day of a template by its key, also when it has no session", () => {
  const legs = entry("t:legs:2026-11-18").item;
  expect(targetOf(legs)).toEqual({ templateId: "legs", date: "2026-11-18" });
  expect(deletionOf([legs, entry("s:run-2026-11-21").item])).toEqual({ sessionIds: ["run-2026-11-21"], occurrences: [{ templateId: "legs", date: "2026-11-18" }] });
});
