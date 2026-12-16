import { describe, expect, it } from "vitest";
import { checkPasswordRules, passwordStrength, withoutEmailName } from "./password-rules";

describe("checkPasswordRules", () => {
  it("wykrywa za krótkie hasło z literami i cyframi", () => {
    expect(checkPasswordRules("abc123")).toEqual({
      minLength: false,
      lettersAndDigits: true,
    });
  });
  it("wykrywa brak cyfr", () => {
    expect(checkPasswordRules("abcdefghijk")).toEqual({
      minLength: true,
      lettersAndDigits: false,
    });
  });
});

describe("passwordStrength", () => {
  it("pusty string = 0", () => {
    expect(passwordStrength("", "")).toBe(0);
  });
  it("wszystkie reguły + długość ≥ 14 = 4", () => {
    expect(passwordStrength("rytmtygodnia2026x", "ala@x.pl")).toBe(4);
  });
  it("nazwa z e-maila w haśle traci punkt", () => {
    expect(passwordStrength("mejson2026ab", "Mejson@x.pl")).toBe(2);
  });
});

it("withoutEmailName: puste hasło nie spełnia reguły, bardzo krótkiej nazwy nie sprawdza", () => {
  expect(withoutEmailName("", "mejson@x.pl")).toBe(false);
  expect(withoutEmailName("rytm2026dobre", "a@x.pl")).toBe(true);
  expect(withoutEmailName("xMEJSONx2026", "mejson@x.pl")).toBe(false);
});
