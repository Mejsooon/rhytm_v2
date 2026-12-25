import { dragOffset, shouldDismiss } from "./sheet-physics";

test("down the sheet follows the finger, up it resists", () => {
  expect(dragOffset(120, 600)).toBe(120);
  expect(dragOffset(-100, 600)).toBeCloseTo(-12.6, 1);
  expect(dragOffset(-1000, 600)).toBeGreaterThan(-150);
});

test("a long drag or a quick throw closes, a small move does not", () => {
  expect(shouldDismiss(241, 0, 600)).toBe(true);
  expect(shouldDismiss(240, 0, 600)).toBe(false);
  expect(shouldDismiss(40, 1500, 600)).toBe(true);
  expect(shouldDismiss(200, -500, 600)).toBe(false);
});
