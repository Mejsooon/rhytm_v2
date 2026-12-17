import { describe, expect, it } from "vitest";
import {
  newPasswordSchema,
  resetRequestSchema,
  signInSchema,
  signUpSchema,
  signupCodeSchema,
} from "./schemas";

describe("form schemas", () => {
  it("signIn normalizes the e-mail", () => {
    expect(
      signInSchema.parse({ email: " Mejson@Example.com ", password: "x" })
        .email,
    ).toBe("mejson@example.com");
  });
  it("signIn rejects an invalid e-mail with a message", () => {
    const r = signInSchema.safeParse({ email: "nie-email", password: "x" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe("Podaj poprawny e-mail");
  });
  it("resetRequest normalizes the e-mail", () => {
    expect(resetRequestSchema.parse({ email: " A@B.PL " }).email).toBe(
      "a@b.pl",
    );
  });
  it("newPassword needs equal passwords", () => {
    const r = newPasswordSchema.safeParse({
      password: "rytm2026abc",
      confirm: "inne2026abc",
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe("Hasła nie są takie same");
    expect(
      newPasswordSchema.safeParse({
        password: "rytm2026abc",
        confirm: "rytm2026abc",
      }).success,
    ).toBe(true);
  });
  it("signUp needs tos", () => {
    const r = signUpSchema.safeParse({
      email: "m@x.pl",
      password: "rytm2026abc",
    });
    expect(r.success).toBe(false);
    expect(
      signUpSchema.safeParse({
          email: "m@x.pl",
        password: "rytm2026abc",
        tos: "on",
      }).success,
    ).toBe(true);
  });
  it("signUp: the terms message", () => {
    const r = signUpSchema.safeParse({
      email: "m@x.pl",
      password: "rytm2026abc",
      tos: "off",
    });
    expect(r.error?.issues.find((i) => i.path[0] === "tos")?.message).toBe(
      "Zaakceptuj regulamin",
    );
  });
  it("signUp: no e-mail name in the password", () => {
    const r = signUpSchema.safeParse({ email: "mejson@x.pl", password: "mejson2026abc", tos: "on" });
    expect(r.error?.issues[0]).toMatchObject({ path: ["password"], message: "Hasło nie może zawierać nazwy z e-maila" });
  });
  it("e-mail code: a pasted \"482 913\" is 6 digits, a shorter one fails", () => {
    expect(signupCodeSchema.parse({ email: "M@x.pl", code: " 482 913 " })).toEqual({ email: "m@x.pl", code: "482913" });
    expect(signupCodeSchema.safeParse({ email: "m@x.pl", code: "48291" }).success).toBe(false);
  });
});
