import { describe, expect, it } from "vitest";
import { checkPasswordRules, passwordStrength, withoutEmailName } from "./password-rules";

describe("checkPasswordRules", () => {
  it("detects a too short password with letters and digits", () => {
    expect(checkPasswordRules("abc123")).toEqual({
      minLength: false,
      lettersAndDigits: true,
    });
  });
  it("detects missing digits", () => {
    expect(checkPasswordRules("abcdefghijk")).toEqual({
      minLength: true,
      lettersAndDigits: false,
    });
  });
});

describe("passwordStrength", () => {
  it("an empty string = 0", () => {
    expect(passwordStrength("", "")).toBe(0);
  });
  it("all rules + length ≥ 14 = 4", () => {
    expect(passwordStrength("rytmtygodnia2026x", "ala@x.pl")).toBe(4);
  });
  it("the e-mail name in the password loses a point", () => {
    expect(passwordStrength("mejson2026ab", "Mejson@x.pl")).toBe(2);
  });
});

it("withoutEmailName: an empty password fails the rule, a very short name is not checked", () => {
  expect(withoutEmailName("", "mejson@x.pl")).toBe(false);
  expect(withoutEmailName("rytm2026dobre", "a@x.pl")).toBe(true);
  expect(withoutEmailName("xMEJSONx2026", "mejson@x.pl")).toBe(false);
});
