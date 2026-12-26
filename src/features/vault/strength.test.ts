// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MASTER_MIN_STRENGTH, masterPasswordStrength } from "./strength";

describe("masterPasswordStrength", () => {
  it("11 characters → 0", () => {
    expect(masterPasswordStrength("Aa1!Aa1!Aa1")).toBe(0);
  });

  // Unpredictable letters without a pattern, cut to the needed length
  const LETTERS = "kwbnzrhfgtmoxeplvjsu";

  it("length thresholds: 15 → 1, 16 → 2, 19 → 2, 20 → 3 (one class)", () => {
    expect(masterPasswordStrength(LETTERS.slice(0, 15))).toBe(1);
    expect(masterPasswordStrength(LETTERS.slice(0, 16))).toBe(2);
    expect(masterPasswordStrength(LETTERS.slice(0, 19))).toBe(2);
    expect(masterPasswordStrength(LETTERS)).toBe(3);
  });

  it("exactly 3: 16 characters and two classes", () => {
    expect(masterPasswordStrength(`${LETTERS.slice(0, 15)}8`)).toBe(3);
  });

  it.each([
    "Password1234!",
    "P@ssw0rd2026!",
    "Haslo12345678!",
    "Hasło!Hasło!Hasło!1",
    "Qwertyuiop123!",
    "1qaz2wsx!QAZ@WSX",
    "Aaaaaaaaaaaaaaaaaa1!",
    "Abcdefgh12345678!",
    "Mikołaj2026!!",
    "Humaday123456!",
    "Rhytm12345678!",
    "xK9!xK9!xK9!xK9!",
  ])("a common word or pattern is weak however long: %s", (password) => {
    expect(masterPasswordStrength(password)).toBe(1);
  });

  it.each(["Zażółć gęślą jaźń 12345 !@#$%^&*()", "kot-rower-Lampa-chmura-7", "vT7#mQ2!zLp9", "Dobre-haslo-glowne-1"])(
    "a password that is hard to guess passes: %s",
    (password) => {
      expect(masterPasswordStrength(password)).toBeGreaterThanOrEqual(MASTER_MIN_STRENGTH);
    },
  );

  it("length counted in code points: 6 emoji are 6 characters, 12 emoji are 12", () => {
    expect(masterPasswordStrength("😀".repeat(6))).toBe(0);
    expect(masterPasswordStrength("😀".repeat(11))).toBe(0);
    expect(masterPasswordStrength([..."😀🐢🌧🚲🎸🍕🧊🪁🎲🔭🧭🪐"].join(""))).toBe(1);
  });

  it("the minimum required strength is 3", () => {
    expect(MASTER_MIN_STRENGTH).toBe(3);
  });
});
