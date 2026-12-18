import { expect, it } from "vitest";

import { ownIconError } from "./own-icons";

it("ownIconError: PNG, JPG, WebP and SVG up to 1 MB", () => {
  for (const type of ["image/png", "image/jpeg", "image/webp", "image/svg+xml"]) expect(ownIconError(new File(["x"], "a", { type }))).toBeNull();
  expect(ownIconError(new File(["x"], "a.gif", { type: "image/gif" }))).toBe("Ten plik nie pasuje. Dodaj PNG, JPG, WebP albo SVG.");
  expect(ownIconError(new File(["x".repeat(1024 * 1024 + 1)], "a.png", { type: "image/png" }))).toBe("Plik ma ponad 1 MB. Wybierz mniejszy.");
});

