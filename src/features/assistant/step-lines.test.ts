import { describe, expect, it } from "vitest";

import { countLine, FIRST_STEP, JOIN_STEP, pagesLine, planLine, readLine, searchLine, thinking, WRITE_STEP, writingLine } from "./agent/steps";
import { SOURCES, type SourceKey } from "./sources";
import { addStep, currentText, endSteps, secondsLabel, stepsLabel, type LiveStep } from "./step-lines";

const CALENDAR = readLine({ module: "calendar" });
const SLEEP = readLine({ module: "sleep" });
const run = (...events: [id: string, text: string, at: number][]) => events.reduce<LiveStep[]>((steps, [id, text, at]) => addStep(steps, { id, text }, at), []);
const current = (steps: LiveStep[]) => steps.filter((s) => s.isCurrent).map((s) => s.id);

describe("the lines while the answer is made", () => {
  it("a new line ends the one before; reads that start together go on together", () => {
    expect(current(run(["s1", FIRST_STEP, 0], ["s2", CALENDAR, 5]))).toEqual(["s2"]);
    const reads = run(["s1", FIRST_STEP, 0], ["s2", CALENDAR, 900], ["s3", SLEEP, 901]);
    expect(current(reads)).toEqual(["s2", "s3"]);
    expect(currentText(reads)).toBe(`${CALENDAR}, ${SLEEP}`);
    // A short read is over when the model begins to think, however soon that is
    expect(current(addStep(reads, { id: "s4", text: JOIN_STEP }, 950))).toEqual(["s4"]);
    expect(current(addStep(reads, { id: "s4", text: countLine(2) }, 2000))).toEqual(["s4"]);
    expect(currentText(endSteps(reads))).toBe("");
  });

  it("a long line changes its words, and goes back to the first ones when it is done", () => {
    const long = run(["s1", JOIN_STEP, 0], ["s1", WRITE_STEP, 5000]);
    expect(long).toHaveLength(1);
    expect(currentText(long)).toBe(WRITE_STEP);
    expect(endSteps(long)[0]).toMatchObject({ text: JOIN_STEP, isCurrent: false });
  });
});

describe("the folded row", () => {
  const thought = { text: JOIN_STEP, seconds: 1.5 };
  const reads = [{ text: CALENDAR, seconds: 1 }, { text: SLEEP, seconds: 2 }];

  it("counts what was checked, each thing once, with Polish plurals; reads at the same time do not add up", () => {
    const label = (n: number) => stepsLabel((Object.keys(SOURCES) as SourceKey[]).slice(0, n).map((module) => ({ text: readLine({ module }) })));
    expect([1, 2, 4, 5].map(label)).toEqual(["Sprawdzono 1 rzecz", "Sprawdzono 2 rzeczy", "Sprawdzono 4 rzeczy", "Sprawdzono 5 rzeczy"]);
    expect(stepsLabel([{ text: FIRST_STEP, seconds: 1 }, ...reads, thought, reads[0], thought])).toBe("Sprawdzono 2 rzeczy · 7 s");
  });

  it("a search and reading its pages follow each other, so their times add up", () => {
    expect(stepsLabel([{ text: searchLine("ile snu"), seconds: 2 }, { text: pagesLine(5), seconds: 4 }, thought])).toBe("Sprawdzono 2 rzeczy · 8 s");
  });

  it("never says that something was checked when nothing was", () => {
    const own = [FIRST_STEP, JOIN_STEP, WRITE_STEP, writingLine("change_plan", "")!, writingLine("check_meal_plan", "")!, writingLine("check_meal_plan", '{"date":"2026-12-21"}')!];
    const thoughts: string[][] = [];
    thinking({ think: (texts) => void thoughts.push(texts) }, { contexts: (Object.keys(SOURCES) as SourceKey[]).map((source) => ({ source, count: "3", facts: [] })) })();
    expect(thoughts[0]).toHaveLength(Object.keys(SOURCES).length + 2);
    expect(stepsLabel(thoughts[0].map((text) => ({ text, seconds: 0 })))).toBe("Przygotowanie odpowiedzi · 1 s");
    expect(stepsLabel(own.map((text) => ({ text, seconds: 0 })))).toBe("Przygotowanie odpowiedzi · 1 s");
    expect(stepsLabel([{ text: countLine(0) }, { text: planLine(7) }])).toBe("Sprawdzono 2 rzeczy");
  });

  it("writes the time of a line in a short way", () => {
    expect([0, 0.04, 0.4, 2, 12.3].map(secondsLabel)).toEqual(["", "", "0,4 s", "2 s", "12 s"]);
  });
});
