import { describe, expect, it } from "vitest";
import { CATEGORY_COLORS, CATEGORY_COLOR_VALUES } from "./colors";

describe("kolory kategorii", () => {
  it("pierwszy kolor palety to niebieski #1d4ed8", () => {
    expect(CATEGORY_COLORS[0]).toEqual({ name: "Niebieski", hex: "#1d4ed8" });
  });

  it("walidacja przyjmuje nowy niebieski i dawny #0070f3 zapisany w kategoriach", () => {
    expect(CATEGORY_COLOR_VALUES).toContain("#1d4ed8");
    expect(CATEGORY_COLOR_VALUES).toContain("#0070f3");
  });
});
