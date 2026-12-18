import { describe, expect, it } from "vitest";
import { firstStepsDone } from "./first-steps-model";

const fromData = { blok: true, nawyk: false, sen: false, trening: false, push: false };

describe("firstStepsDone", () => {
  it("a manual choice wins over the data both ways; junk in the column is skipped", () => {
    expect(firstStepsDone({ blok: false, push: true, nawyk: "yes", other: true }, fromData)).toEqual({ ...fromData, blok: false, push: true });
    expect(firstStepsDone(null, fromData)).toEqual(fromData);
  });

  it("an account with the four former steps does not get the list back because of sleep", () => {
    expect(firstStepsDone({ push: true, trening: true, nawyk: true }, fromData).sen).toBe(true);
    expect(firstStepsDone({ pomin: ["blok"], push: true, trening: true, nawyk: true }, fromData).sen).toBe(false);
  });

  it("steps done in onboarding disappear from the list", () => {
    expect(firstStepsDone({ pomin: ["blok", "nawyk", "trening"] }, fromData)).toEqual({ sen: false, push: false });
  });
});
