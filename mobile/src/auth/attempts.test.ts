import { addAttempt, clearAttempts, lockedFor } from "./attempts";

beforeEach(clearAttempts);

test("the fifth failed attempt locks for five minutes, then the count starts over", () => {
  expect([1, 2, 3, 4, 5].map((n) => addAttempt(n * 1000))).toEqual([4, 3, 2, 1, 0]);
  expect(lockedFor(5000)).toBe(300);
  expect(lockedFor(304_500)).toBe(1);
  expect(lockedFor(305_000)).toBe(0);
  expect(addAttempt(306_000)).toBe(4);
});

test("old attempts are forgotten after a quarter of an hour", () => {
  addAttempt(0);
  addAttempt(1000);
  expect(addAttempt(15 * 60_000 + 1000)).toBe(4);
});
