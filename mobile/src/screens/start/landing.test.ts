import { landing, NOWHERE } from "./landing";

test("a block snaps to quarters under the finger", () => {
  expect(landing(10 * 60 + 40, 30, 60, 7 * 60)).toBe(10 * 60 + 15);
});

test("it stays between now and the end of the axis", () => {
  expect(landing(8 * 60, 30, 60, 12 * 60)).toBe(12 * 60);
  expect(landing(23 * 60, 0, 60, 7 * 60)).toBe(22 * 60);
});

test("four hours no longer fit after 19:00", () => {
  expect(landing(20 * 60, 120, 240, 19 * 60)).toBe(19 * 60);
  expect(landing(20 * 60, 120, 240, 19 * 60 + 15)).toBe(NOWHERE);
});
