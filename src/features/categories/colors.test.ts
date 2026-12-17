import { describe, expect, it } from "vitest";
import { CATEGORY_COLORS, CATEGORY_COLOR_VALUES } from "./colors";

describe("category colors", () => {
  it("the first color of the palette is blue #1d4ed8", () => {
    expect(CATEGORY_COLORS[0]).toEqual({ name: "Niebieski", hex: "#1d4ed8" });
  });

  it("validation accepts the new blue and the former #0070f3 saved in categories", () => {
    expect(CATEGORY_COLOR_VALUES).toContain("#1d4ed8");
    expect(CATEGORY_COLOR_VALUES).toContain("#0070f3");
  });
});
