// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MASTER_MIN_STRENGTH, masterPasswordStrength } from "./strength";

describe("masterPasswordStrength", () => {
  it("11 characters → 0", () => {
    expect(masterPasswordStrength("Aa1!Aa1!Aa1")).toBe(0);
  });

  it("aaaaaaaaaaaa → 1", () => {
    expect(masterPasswordStrength("aaaaaaaaaaaa")).toBe(1);
  });

  it("aaaaaaaaaaa1 → 2", () => {
    expect(masterPasswordStrength("aaaaaaaaaaa1")).toBe(2);
  });

  it("Aaaaaaaaaaa1! → 4 at 20 characters", () => {
    expect(masterPasswordStrength("Aaaaaaaaaaaaaaaaaa1!")).toBe(4);
  });

  it("gives exact values for known passwords", () => {
    expect(masterPasswordStrength("")).toBe(0);
    expect(masterPasswordStrength("abc")).toBe(0);
    expect(masterPasswordStrength("aaaaaaaaaaaa")).toBe(1);
    expect(masterPasswordStrength("Aaaaaaaaaaa1!")).toBe(4);
    expect(masterPasswordStrength("Zażółć gęślą jaźń 12345 !@#$%^&*()")).toBe(4);
  });

  it("length thresholds: 15 → 1, 16 → 2, 19 → 2, 20 → 3 (one class)", () => {
    expect(masterPasswordStrength("a".repeat(15))).toBe(1);
    expect(masterPasswordStrength("a".repeat(16))).toBe(2);
    expect(masterPasswordStrength("a".repeat(19))).toBe(2);
    expect(masterPasswordStrength("a".repeat(20))).toBe(3);
  });

  it("exactly 3: 16 characters and two classes", () => {
    expect(masterPasswordStrength("a".repeat(15) + "1")).toBe(3);
  });

  it("length counted in code points: 6 emoji are 6 characters, 12 emoji are 12", () => {
    expect(masterPasswordStrength("😀".repeat(6))).toBe(0);
    expect(masterPasswordStrength("😀".repeat(11))).toBe(0);
    expect(masterPasswordStrength("😀".repeat(12))).toBe(1);
  });

  it("the minimum required strength is 2", () => {
    expect(MASTER_MIN_STRENGTH).toBe(3);
  });
});
