import { describe, expect, it } from "vitest";

import { countText, fromPlan, planCard, planDates, planTitle, readPlanPicks, type PlanForm, type TrainingForm, type WeekForm } from "./plan";

const slot = (date: string, startMin: number, durationMin = 60) => ({ date, startMin, durationMin }) as never;
const week = (days: string[]): WeekForm => ({ kind: "week", days: days as never, fixed: days.map(() => 0), items: [] });

const WEEK: WeekForm = {
  ...week(["2026-11-23", "2026-11-24", "2026-11-25"]),
  items: [
    { name: "Makieta", detail: "termin w piątek", slots: [slot("2026-11-23", 600), slot("2026-11-23", 720)], projectId: "proj-secret" },
    { name: "Nauka", detail: "", slots: [slot("2026-11-24", 600)] },
    { name: "Spacer", detail: "", slots: [slot("2026-11-25", 600), slot("2026-11-25", 900)] },
  ],
};
const TRAINING: TrainingForm = {
  kind: "training",
  sport: "gym",
  unit: "kg",
  from: "2026-11-23",
  fixed: [0, 0, 0, 0],
  weights: { "tpl-secret": { squat: [60, 62.5, 65, 55], bench: [40, 40, 42.5, 35] } },
  items: [
    { name: "Nogi", detail: "", slots: [slot("2026-11-23", 1080)], week: 1, load: 100, gym: { templateId: "tpl-secret" } },
    { name: "Nogi", detail: "", slots: [slot("2026-12-01", 1080), slot("2026-12-02", 1080)], week: 2, load: 110, gym: { templateId: "tpl-secret" } },
  ],
};
const RUNS: TrainingForm = {
  kind: "training",
  sport: "run",
  unit: "km",
  from: "2026-11-23",
  fixed: [0, 0, 0, 0],
  items: [{ name: "Bieg", detail: "spokojnie", slots: [slot("2026-11-24", 420, 40)], week: 1, load: 6, run: { km: 6, runKind: "easy" } }],
};

describe("planTitle", () => {
  it("names a week in one month, across months and across the year", () => {
    expect(planTitle(week(["2026-11-23", "2026-11-24", "2026-11-29"]))).toBe("Tydzień 23–29.11");
    expect(planTitle(week(["2026-11-30", "2026-12-06"]))).toBe("Tydzień 30.11–6.12");
    expect(planTitle(week(["2026-12-28", "2027-01-03"]))).toBe("Tydzień 28.12–3.01");
    expect(planTitle(week(["2026-11-23"]))).toBe("Tydzień 23.11");
  });
  it("names four weeks of training from the first day", () => {
    expect(planTitle(RUNS)).toBe("Bieganie 23.11–20.12");
    expect(planTitle(TRAINING)).toBe("Siłownia 23.11–20.12");
    expect(planDates(TRAINING)).toHaveLength(28);
    expect(planDates(TRAINING).at(-1)).toBe("2026-12-20");
  });
});

describe("countText", () => {
  it("counts with the right plural", () => {
    expect(countText(WEEK, 3)).toBe("3 bloki");
    expect(countText(RUNS, 12)).toBe("12 biegów");
    expect(countText(TRAINING, 8)).toBe("8 treningów");
  });
});

describe("readPlanPicks", () => {
  it("accepts picks that exist, with two-digit indexes", () => {
    expect(readPlanPicks(WEEK, { off: [1], swaps: { 0: 1 } })).toEqual({ off: [1], swaps: { 0: 1 } });
    const long = { ...WEEK, items: Array.from({ length: 12 }, () => WEEK.items[0]) };
    expect(readPlanPicks(long, { off: [], swaps: { 11: 1 } })).not.toBeNull();
  });
  it("rejects an index that does not exist, a swap without a second slot and everything unticked", () => {
    expect(readPlanPicks(WEEK, { off: [99], swaps: {} })).toBeNull();
    expect(readPlanPicks(WEEK, { off: [], swaps: { 99: 1 } })).toBeNull();
    expect(readPlanPicks(WEEK, { off: [], swaps: { 1: 1 } })).toBeNull();
    expect(readPlanPicks(WEEK, { off: [0, 1, 2], swaps: {} })).toBeNull();
    expect(readPlanPicks(WEEK, { off: [], swaps: { "00": 1 } })).toBeNull();
    expect(readPlanPicks(WEEK, "nope")).toBeNull();
  });
});

describe("fromPlan", () => {
  it("leaves out unticked items, takes the second slot of swapped ones and keeps the project", () => {
    const { ops, card } = fromPlan(WEEK, { off: [1], swaps: { 0: 1 } });
    expect(ops).toEqual([
      { kind: "add_block", name: "Makieta", after: slot("2026-11-23", 720), projectId: "proj-secret" },
      { kind: "add_block", name: "Spacer", after: slot("2026-11-25", 600) },
    ]);
    expect(card).toMatchObject({ title: "Plan dodany", openTitle: "Tydzień 23–25.11", rows: [["Tydzień 23–25.11", "", "2 bloki"]], modules: ["calendar"] });
    expect(card.link.href).toBe("/kalendarz?widok=tydzien&data=2026-11-23");
  });
  it("links to the earliest day that is kept", () => {
    const form: WeekForm = { ...WEEK, items: [{ ...WEEK.items[0], slots: [slot("2026-11-24", 600), slot("2026-11-25", 600)] }, WEEK.items[1]] };
    expect(fromPlan(form, { off: [], swaps: { 0: 1 } }).card.link.href).toBe("/kalendarz?widok=tydzien&data=2026-11-24");
  });
  it("keeps the run kind and the note of a run", () => {
    const { ops, card } = fromPlan(RUNS, { off: [], swaps: {} });
    expect(ops).toEqual([{ kind: "plan_run", name: "Bieg", after: slot("2026-11-24", 420, 40), km: 6, runKind: "easy", note: "spokojnie" }]);
    expect(card.modules).toEqual(["sport"]);
    expect(card.link.href).toBe("/sport?miesiac=2026-11");
  });
  it("gives a workout the weights of its own week", () => {
    const { ops } = fromPlan(TRAINING, { off: [], swaps: { 1: 1 } });
    expect(ops).toEqual([
      { kind: "plan_gym", name: "Nogi", templateId: "tpl-secret", after: slot("2026-11-23", 1080), weights: { squat: 60, bench: 40 } },
      { kind: "plan_gym", name: "Nogi", templateId: "tpl-secret", after: slot("2026-12-02", 1080), weights: { squat: 62.5, bench: 40 } },
    ]);
  });
});

it("a workout without a known weight still says that it comes from a plan, so it may take the template's own day", () => {
  expect(fromPlan({ ...TRAINING, weights: { "tpl-secret": {} } }, { off: [1], swaps: {} }).ops).toMatchObject([{ kind: "plan_gym", weights: {} }]);
});

describe("planCard", () => {
  it("has no id for the browser", () => {
    for (const form of [WEEK, TRAINING, RUNS] as PlanForm[]) {
      const json = JSON.stringify(planCard(form));
      expect(json).not.toContain("secret");
      expect(json).not.toContain("projectId");
      expect(json).not.toContain("templateId");
      expect(json).not.toContain("weights");
    }
    expect(planCard(TRAINING).items[0]).toMatchObject({ name: "Nogi", week: 1, load: 100 });
  });
});
