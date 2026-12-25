import { expect, it } from "vitest";

import { pastMoment } from "./past-moment";

const now = Date.parse("2026-12-24T12:00:00.000Z");

it("keeps the moment of the decision within the last 7 days", () => {
  expect(pastMoment(undefined, now)).toBe("2026-12-24T12:00:00.000Z");
  expect(pastMoment("2026-12-22T07:30:00.000Z", now)).toBe("2026-12-22T07:30:00.000Z");
  expect(pastMoment("2026-12-24T12:05:00.000Z", now)).toBe("2026-12-24T12:00:00.000Z");
  expect(pastMoment("2026-11-01T00:00:00.000Z", now)).toBe("2026-12-17T12:00:00.000Z");
});
