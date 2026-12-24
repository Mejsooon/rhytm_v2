import { TUESDAY } from "../today/sample-day";
import { dialPoint, goalText, grabAt, readNights, turned } from "./night-model";
import { sampleSleep } from "./sample-habits";

const NIGHT = { from: 1420, to: 440 }; // 23:40–07:20
const read = (sleep = sampleSleep(), change = {}) => readNights(sleep, { today: TUESDAY, days: 14, view: "length", picked: null, clock: "24", ...change });

it("takes a knob, the night between them, or nothing", () => {
  const at = (min: number, radius = 108) => grabAt(...dialPoint(min, radius), NIGHT);
  expect([at(1420), at(440), at(180)]).toEqual(["from", "to", "night"]);
  expect([at(900), at(180, 50), at(180, 140)]).toEqual([null, null, null]);
});

it("turns one time or the whole night in steps of five minutes", () => {
  expect(turned(NIGHT, "from", 33)).toEqual({ from: 15, to: 440 });
  expect(turned(NIGHT, "to", -1440 + 20)).toEqual({ from: 1420, to: 460 });
  expect(turned(NIGHT, "night", 60)).toEqual({ from: 40, to: 500 });
  // Too short and too long
  expect(turned(NIGHT, "to", -440)).toBeNull();
  expect(turned(NIGHT, "to", 520)).toBeNull();
});

it("keeps an odd time until the finger moves", () => {
  const odd = { from: 1422, to: 440 };
  expect(turned(odd, "from", 1)).toEqual(odd);
  expect(turned(odd, "from", 5)).toEqual({ from: 1425, to: 440 });
  expect(turned(odd, "night", 5)).toEqual({ from: 1425, to: 443 });
});

it("reads the nights: the average, the picked one and a missing one", () => {
  expect(read().head).toEqual({ label: "Średnio", value: "7:40 h", note: "23 min mniej niż przez poprzednie 14 nocy" });
  expect(read().rows.map(({ value }) => value)).toEqual(["3 z 14", "6 z 14", "23:40"]);
  expect(read(undefined, { picked: "2026-11-04" }).head).toEqual({ label: "Noc na 04.11", value: "7:38 h", note: "23:42–07:20" });
  expect(read(undefined, { view: "time", picked: TUESDAY }).head).toEqual({ label: "Noc na dziś", value: "23:40–07:20", note: "7:40 h" });
  expect(read(sampleSleep(5), { picked: "2026-11-04" }).head.value).toBe("brak wpisu");
});

it("does not compare with a period of hardly any nights", () => {
  expect(read(sampleSleep(16)).head.note).toBe("cel 8 h");
  expect(read(sampleSleep(17)).head.note).toMatch(/niż przez poprzednie/);
});

it("keeps every bar inside the chart, also for a very long night", () => {
  const sleep = sampleSleep(4);
  sleep.logs[1] = { ...sleep.logs[1], sleptAt: "19:00", wokeAt: "10:30" };
  for (const view of ["length", "time"]) for (const { top, height } of read(sleep, { view }).bars) expect([top >= 0, top + height <= 100.001]).toEqual([true, true]);
});

it("says how much is missing to the goal", () => {
  expect([goalText(460, 480), goalText(480, 480), goalText(400, 450)]).toEqual(["20 min poniżej celu 8 h", "Cel 8 h osiągnięty", "50 min poniżej celu 7:30 h"]);
});
