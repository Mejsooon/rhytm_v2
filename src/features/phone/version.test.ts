import { expect, it } from "vitest";

import { isTooOld } from "./version";

it.each([
  ["1.2.3", "1.2.3", false],
  ["1.10.0", "1.9.9", false],
  ["2.0.0", "1.9.9", false],
  ["1.2.2", "1.2.3", true],
  ["0.9.9", "1.0.0", true],
  [null, "0.1.0", true],
  ["", "0.1.0", true],
  ["1.2", "0.1.0", true],
  ["9e9.0.0", "0.1.0", true],
])("version %s with the minimum %s is too old: %s", (version, min, tooOld) => {
  expect(isTooOld(version, min)).toBe(tooOld);
});
