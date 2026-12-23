import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getUser,
  updateUser,
  signOut,
  resetPasswordForEmail,
  rpc,
  hasPassword,
  verification,
  revalidatePath,
  isPasswordPwned,
} = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  rpc: vi.fn(),
  hasPassword: vi.fn(),
  verification: vi.fn(),
  revalidatePath: vi.fn(),
  isPasswordPwned: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser, updateUser, signOut, resetPasswordForEmail },
    rpc,
  }),
}));
const { takeEmailChange } = vi.hoisted(() => ({ takeEmailChange: vi.fn(async () => true) }));
vi.mock("@/lib/auth/attempt-limit", () => ({ takeEmailChange }));
vi.mock("@/lib/auth/even-answer", () => ({ evenAnswer: (work: Promise<unknown>) => work }));
vi.mock("@/lib/auth/hibp", () => ({ isPasswordPwned }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3000" }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import {
  changePassword,
  requestEmailChange,
  revokeSession,
  sendSetPasswordLink,
  signOutOtherSessions,
} from "./account-actions";

describe("requestEmailChange", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({
      data: { user: { id: "u1", email: "ala@example.com" } },
    });
    updateUser.mockResolvedValue({ error: null });
  });

  it("without a session: redirect to /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(requestEmailChange("nowy@example.com")).rejects.toThrow(
      "REDIRECT:/logowanie",
    );
  });

  it("a bad format gives a message, no updateUser", async () => {
    expect(await requestEmailChange("to-nie-adres")).toEqual({
      ok: false,
      message: "To nie wygląda na adres e-mail.",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("the same address (also in upper case) gives \"To już jest Twój adres.\"", async () => {
    expect(await requestEmailChange("  ALA@example.com ")).toEqual({
      ok: false,
      message: "To już jest Twój adres.",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("a taken address gives the same answer as a sent link", async () => {
    updateUser.mockResolvedValue({
      error: { code: "email_exists", status: 422, message: "x" },
    });
    expect(await requestEmailChange("zajety@example.com")).toEqual({ ok: true });
  });

  it("over the daily limit of changes nothing is sent", async () => {
    takeEmailChange.mockResolvedValueOnce(false);
    expect(await requestEmailChange("nowy@example.com")).toEqual({
      ok: false,
      message: "Za dużo zmian adresu w ciągu doby. Spróbuj jutro.",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("sending limit", async () => {
    updateUser.mockResolvedValue({
      error: { code: "over_email_send_rate_limit", status: 429, message: "x" },
    });
    expect(await requestEmailChange("nowy@example.com")).toEqual({
      ok: false,
      message: "Za dużo prób. Spróbuj za chwilę.",
    });
  });

  it("another error", async () => {
    updateUser.mockResolvedValue({
      error: { code: "unexpected_failure", status: 500, message: "x" },
    });
    expect(await requestEmailChange("nowy@example.com")).toEqual({
      ok: false,
      message: "Nie udało się wysłać linku. Spróbuj ponownie.",
    });
  });

  it("success: updateUser with the trimmed lower case address and revalidatePath", async () => {
    expect(await requestEmailChange("  Nowy@Example.com ")).toEqual({
      ok: true,
    });
    expect(updateUser).toHaveBeenCalledWith({ email: "nowy@example.com" });
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/ogolne");
  });
});

const USER_WITH_PASSWORD = {
  id: "u1",
  email: "ala@example.com",
  identities: [{ provider: "email" }],
};
const GOOD = {
  current: "Stare-Haslo-123",
  next: "Nowe-Haslo-456",
  repeat: "Nowe-Haslo-456",
};

describe("changePassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: USER_WITH_PASSWORD } });
    isPasswordPwned.mockResolvedValue(false);
    hasPassword.mockResolvedValue({ data: true, error: null });
    verification.mockResolvedValue({ data: true, error: null });
    // my_has_password and verify_my_password from separate mocks
    rpc.mockImplementation((name: string) =>
      name === "my_has_password" ? hasPassword() : verification(),
    );
    updateUser.mockResolvedValue({ error: null });
    signOut.mockResolvedValue({ error: null });
  });

  it("an account without a password (my_has_password → false) gives a message, no verification", async () => {
    hasPassword.mockResolvedValue({ data: false, error: null });
    expect(await changePassword(GOOD)).toEqual({
      ok: false,
      message: "To konto loguje się przez Google. Ustaw hasło linkiem z maila.",
    });
    expect(verification).not.toHaveBeenCalled();
  });

  it("a Google account with a password set by a link (no email identity) can change the password", async () => {
    getUser.mockResolvedValue({
      data: {
        user: { ...USER_WITH_PASSWORD, identities: [{ provider: "google" }] },
      },
    });
    expect(await changePassword(GOOD)).toEqual({ ok: true });
  });

  it("an old database without my_has_password uses identities (Google only = message)", async () => {
    hasPassword.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "x" },
    });
    getUser.mockResolvedValue({
      data: {
        user: { ...USER_WITH_PASSWORD, identities: [{ provider: "google" }] },
      },
    });
    expect(await changePassword(GOOD)).toEqual({
      ok: false,
      message: "To konto loguje się przez Google. Ustaw hasło linkiem z maila.",
    });
  });

  it("a new password that is too short gives the schema message", async () => {
    const result = await changePassword({
      ...GOOD,
      next: "krotkie1",
      repeat: "krotkie1",
    });
    expect(result).toEqual({
      ok: false,
      message: "Hasło musi mieć co najmniej 10 znaków",
    });
    expect(verification).not.toHaveBeenCalled();
  });

  it("new = current gives a message", async () => {
    expect(
      await changePassword({
        current: "Nowe-Haslo-456",
        next: "Nowe-Haslo-456",
        repeat: "Nowe-Haslo-456",
      }),
    ).toEqual({
      ok: false,
      message: "Nowe hasło musi różnić się od obecnego.",
    });
    expect(verification).not.toHaveBeenCalled();
  });

  it("a leaked password gives a message, no rpc", async () => {
    isPasswordPwned.mockResolvedValue(true);
    expect(await changePassword(GOOD)).toEqual({
      ok: false,
      message: "To hasło wystąpiło w wyciekach danych. Wybierz inne.",
    });
    expect(verification).not.toHaveBeenCalled();
  });

  it("a wrong current password (rpc → false)", async () => {
    verification.mockResolvedValue({ data: false, error: null });
    expect(await changePassword(GOOD)).toEqual({
      ok: false,
      message: "Obecne hasło jest nieprawidłowe.",
    });
    expect(rpc).toHaveBeenCalledWith("verify_my_password", {
      p_password: "Stare-Haslo-123",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("too many attempts", async () => {
    verification.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "za_duzo_prob" },
    });
    expect(await changePassword(GOOD)).toEqual({
      ok: false,
      message: "Za dużo nieudanych prób. Spróbuj za 15 minut.",
    });
  });

  it("an old database without the function (PGRST202)", async () => {
    verification.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    expect(await changePassword(GOOD)).toEqual({
      ok: false,
      message: "Zmiana hasła będzie dostępna za chwilę. Spróbuj później.",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("a failed sign-out of others gives no success message", async () => {
    signOut.mockResolvedValue({ error: { status: 500, message: "x" } });
    expect(await changePassword(GOOD)).toEqual({
      ok: false,
      message:
        "Hasło zmienione, ale nie udało się wylogować innych urządzeń. Użyj „Wyloguj wszystkie inne”.",
    });
  });

  it("an updateUser error gives a message, others stay signed in", async () => {
    updateUser.mockResolvedValue({ error: { status: 500, message: "x" } });
    expect(await changePassword(GOOD)).toEqual({
      ok: false,
      message: "Nie udało się zmienić hasła. Spróbuj ponownie.",
    });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("success: updateUser with the change date, others signed out and revalidatePath", async () => {
    expect(await changePassword(GOOD)).toEqual({ ok: true });
    expect(updateUser).toHaveBeenCalledWith({
      password: "Nowe-Haslo-456",
      current_password: "Stare-Haslo-123",
      data: { password_changed_at: expect.any(String) },
    });
    const data = updateUser.mock.calls[0][0].data.password_changed_at;
    expect(Number.isNaN(Date.parse(data))).toBe(false);
    expect(signOut).toHaveBeenCalledWith({ scope: "others" });
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/konto");
  });
});

describe("sendSetPasswordLink", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({
      data: {
        user: {
          id: "u1",
          email: "ala@example.com",
          identities: [{ provider: "google" }],
        },
      },
    });
    resetPasswordForEmail.mockResolvedValue({ error: null });
  });

  it("sends the reset link to the account address, returning to /auth/confirm", async () => {
    expect(await sendSetPasswordLink("tok")).toEqual({
      ok: true,
      email: "ala@example.com",
    });
    expect(resetPasswordForEmail).toHaveBeenCalledWith("ala@example.com", {
      redirectTo: expect.stringMatching(/\/auth\/confirm$/),
      captchaToken: "tok",
    });
  });

  it("an error gives a message", async () => {
    resetPasswordForEmail.mockResolvedValue({
      error: { status: 500, message: "x" },
    });
    expect(await sendSetPasswordLink("tok")).toEqual({
      ok: false,
      message: "Nie udało się wysłać linku. Spróbuj ponownie.",
    });
  });
});

describe("signOutOtherSessions and revokeSession", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  beforeEach(() => {
    vi.clearAllMocks();
    signOut.mockResolvedValue({ error: null });
  });

  it("\"Wyloguj wszystkie inne\" calls signOut others", async () => {
    expect(await signOutOtherSessions()).toEqual({ ok: true });
    expect(signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("revokeSession calls rpc revoke_my_session", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await revokeSession(ID)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("revoke_my_session", { p_session_id: ID });
  });

  it("revokeSession with false gives \"Ta sesja już wygasła.\"", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await revokeSession(ID)).toEqual({
      ok: false,
      message: "Ta sesja już wygasła.",
    });
  });

  it("revokeSession: a JWT without session_id (`brak_sesji`) gives a general message", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "brak_sesji" },
    });
    expect(await revokeSession(ID)).toEqual({
      ok: false,
      message: "Nie udało się wylogować sesji. Spróbuj ponownie.",
    });
  });

  it("signOutOtherSessions with an error gives ok: false", async () => {
    signOut.mockResolvedValue({ error: { status: 500, message: "x" } });
    expect(await signOutOtherSessions()).toEqual({ ok: false });
  });

  it("revokeSession with a bad id makes no rpc", async () => {
    expect(await revokeSession("nie-uuid")).toEqual({
      ok: false,
      message: "Ta sesja już wygasła.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});
