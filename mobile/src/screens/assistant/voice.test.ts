import { toSpeech } from "./voice";

jest.mock("expo-audio", () => ({}));
jest.mock("~/auth/session", () => ({}));

test("sound of another rate is brought to the rate of the server", () => {
  const sound = toSpeech([new Float32Array(24_000).fill(0.5), new Float32Array(24_000).fill(0.5)], 48_000);
  expect(sound).toHaveLength(16_000);
  expect(sound[15_999]).toBeCloseTo(0.5);
  expect(toSpeech([new Float32Array(22_050)], 44_100)).toHaveLength(8000);
  // A tone above what the lower rate can carry fades instead of coming back as noise
  expect(Math.abs(toSpeech([Float32Array.from({ length: 48 }, (_, i) => (i % 3 === 0 ? 1 : -0.5))], 48_000)[5])).toBeLessThan(0.01);
});
