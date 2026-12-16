import { describe, expect, it } from "vitest";
import { firstStepsDone } from "./first-steps-model";

const zDanych = { blok: true, nawyk: false, sen: false, trening: false, push: false };

describe("firstStepsDone", () => {
  it("ręczny wybór wygrywa z danymi w obie strony; śmieci w kolumnie są pomijane", () => {
    expect(firstStepsDone({ blok: false, push: true, nawyk: "tak", inne: true }, zDanych)).toEqual({ ...zDanych, blok: false, push: true });
    expect(firstStepsDone(null, zDanych)).toEqual(zDanych);
  });

  it("konto z czterema dawnymi krokami nie dostaje listy z powrotem przez „sen”", () => {
    expect(firstStepsDone({ push: true, trening: true, nawyk: true }, zDanych).sen).toBe(true);
    expect(firstStepsDone({ pomin: ["blok"], push: true, trening: true, nawyk: true }, zDanych).sen).toBe(false);
  });

  it("kroki zrobione w onboardingu znikają z listy", () => {
    expect(firstStepsDone({ pomin: ["blok", "nawyk", "trening"] }, zDanych)).toEqual({ sen: false, push: false });
  });
});
