import { describe, expect, it } from "vitest";
import { MEASURES, measureText } from "./measures";

describe("measure forms", () => {
  it.each([
    [1, "kromka", "1 kromka"],
    [2, "kromka", "2 kromki"],
    [5, "kromka", "5 kromek"],
    [12, "łyżka", "12 łyżek"],
    [22, "łyżka", "22 łyżki"],
    [0.5, "ząbek", "0,5 ząbka"],
    [1.5, "plaster", "1,5 plastra"],
    [0.5, "szt.", "0,5 szt."],
    [4.999, "puszka", "5 puszek"],
  ] as const)("%s %s", (n, m, text) => {
    expect(measureText(n, m)).toBe(text);
  });

  it("ten measures from the mockup", () => {
    expect(MEASURES).toHaveLength(10);
  });
});
