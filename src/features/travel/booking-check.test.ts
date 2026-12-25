import { expect, it } from "vitest";

import { stayEnd } from "./booking-check";

it("moves the last day of a stay after a changed first day, and drops one that no longer fits", () => {
  const trip = { end: "2027-02-16" };
  expect(stayEnd("2027-02-12", "2027-02-14", trip)).toBe("2027-02-14");
  expect(stayEnd("2027-02-14", "2027-02-14", trip)).toBe("2027-02-15");
  // The trip got shorter
  expect(stayEnd("2027-02-12", "2027-02-20", trip)).toBe("2027-02-13");
  expect(stayEnd("2027-02-16", "2027-02-16", trip)).toBeNull();
  expect(stayEnd(null, "2027-02-14", trip)).toBeNull();
});
