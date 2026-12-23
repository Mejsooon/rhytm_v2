import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  signInWithPassword,
  signInWithOAuth,
  userAgent,
  signUpMock,
  resendMock,
  resetForEmail,
  getUser,
  updateUser,
  signOutMock,
  cookieGet,
  cookieDelete,
  cookieSet,
  verifyOtp,
  isPasswordPwned,
  maybeSingle,
  pushDelete,
  takeVerification,
} = vi.hoisted(() => ({
  takeVerification: vi.fn(async () => true),
  pushDelete: vi.fn(),
  signInWithPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  userAgent: { value: "Chrome/156.0.0.0" },
  signUpMock: vi.fn(),
  resendMock: vi.fn(),
  resetForEmail: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  signOutMock: vi.fn(),
  cookieGet: vi.fn(),
  cookieDelete: vi.fn(),
  cookieSet: vi.fn(),
  verifyOtp: vi.fn(),
  isPasswordPwned: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword,
      signInWithOAuth,
      signUp: signUpMock,
      resend: resendMock,
      resetPasswordForEmail: resetForEmail,
      getUser,
      updateUser,
      verifyOtp,
      signOut: signOutMock,
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle }) }),
      // signOut: removes the push row of this browser
      delete: () => ({
        eq: async (column: string, value: string) => pushDelete(column, value),
      }),
    }),
  }),
}));
vi.mock("@/lib/auth/even-answer", () => ({ evenAnswer: (work: Promise<unknown>) => work }));
vi.mock("@/lib/auth/hibp", () => ({ isPasswordPwned }));
vi.mock("@/lib/auth/attempt-limit", () => ({ takeVerification }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "x-forwarded-for": "1.2.3.4, 5.6.7.8",
      host: "localhost:3000",
      "user-agent": userAgent.value,
    }),
  cookies: async () => ({ get: cookieGet, getAll: () => [{ name: "sb-x-auth-token.0" }, { name: "inne" }], set: cookieSet, delete: cookieDelete }),
}));
// In Next, redirect throws; the mock does the same so that the target can be checked
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { addAttempt } from "@/lib/auth/login-attempts";
import { createResetMarker, resetMarkerMatches } from "@/lib/auth/recovery";

import {
  confirmLink,
  requestPasswordReset,
  resendConfirmation,
  resendLink,
  signIn,
  signInWithGoogle,
  signOut,
  signUp,
  updatePassword,
  verifySignupCode,
} from "./actions";

function form(data: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(data)) fd.set(k, v);
  return fd;
}

const valid = {
  email: "a@b.pl",
  password: "haslo12345",
  "cf-turnstile-response": "tok",
};

describe("signIn", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passes the token to Supabase; captcha_failed gives \"Potwierdź, że nie jesteś botem\"", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: null }, error: { code: "captcha_failed", message: "captcha" } });
    const result = await signIn({ status: "idle" }, form(valid));
    expect(result).toEqual({
      status: "error",
      message: "Potwierdź, że nie jesteś botem",
    });
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "a@b.pl",
      password: "haslo12345",
      options: { captchaToken: "tok" },
    });
  });

  it("the Supabase rate limit has its own message and no red fields", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: null }, error: { status: 429 } });
    expect(await signIn({ status: "idle" }, form(valid))).toEqual({
      status: "error",
      message: "Za dużo prób, spróbuj za chwilę.",
    });
  });

  it("an authorization error gives \"Nieprawidłowy e-mail albo hasło\"", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: "Invalid login" },
    });
    const result = await signIn({ status: "idle" }, form(valid));
    expect(result).toEqual({
      status: "error",
      message: "Nieprawidłowy e-mail albo hasło",
      fieldErrors: { password: "Nieprawidłowy e-mail albo hasło" },
    });
  });

  it("a malformed e-mail gives the same general message", async () => {
    const result = await signIn(
      { status: "idle" },
      form({ ...valid, email: "nie-email" }),
    );
    expect(result).toEqual({
      status: "error",
      message: "Nieprawidłowy e-mail albo hasło",
      fieldErrors: { password: "Nieprawidłowy e-mail albo hasło" },
    });
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("success with onboarding finished leads to /dzis", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: { id: "u1" } },
      error: null,
    });
    maybeSingle.mockResolvedValue({
      data: { onboarded_at: "2026-11-16T10:00:00Z" },
    });
    expect(await signIn({ status: "idle" }, form(valid))).toEqual({ status: "success", next: "/dzis" });
  });

  it("an account marked for deletion leads to /konto-usuniete", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: { id: "u1" } },
      error: null,
    });
    maybeSingle.mockResolvedValue({
      data: {
        onboarded_at: "2026-11-16T10:00:00Z",
        deletion_requested_at: "2026-11-24T10:00:00Z",
      },
      error: null,
    });
    expect(await signIn({ status: "idle" }, form(valid))).toEqual({ status: "success", next: "/konto-usuniete" });
  });

  it("an old database without the column (42703) is asked again and leads to /dzis", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: { id: "u1" } },
      error: null,
    });
    maybeSingle
      .mockResolvedValueOnce({ data: null, error: { code: "42703" } })
      .mockResolvedValueOnce({
        data: { onboarded_at: "2026-11-16T10:00:00Z" },
        error: null,
      });
    expect(await signIn({ status: "idle" }, form(valid))).toEqual({ status: "success", next: "/dzis" });
  });

  it("success without onboarding leads to /onboarding", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: { id: "u1" } },
      error: null,
    });
    maybeSingle.mockResolvedValue({ data: null });
    expect(await signIn({ status: "idle" }, form(valid))).toEqual({ status: "success", next: "/onboarding" });
  });

  describe("attempt counter", () => {
    const wrongPassword = { data: { user: null }, error: { code: "invalid_credentials", message: "x" } };
    const attemptsCookie = (count: number) => {
      const { value } = addAttempt({ count: count - 1, lockedUntil: 0 });
      cookieGet.mockImplementation((n: string) => (n === "rhytm_proby" ? { name: n, value } : undefined));
    };
    beforeEach(() => {
      vi.stubEnv("RECOVERY_COOKIE_SECRET", "sekret-testowy");
      cookieGet.mockReset();
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      cookieGet.mockReset();
    });

    it("a wrong password counts as an attempt and says how many are left; another error does not count", async () => {
      signInWithPassword.mockResolvedValue(wrongPassword);
      expect((await signIn({ status: "idle" }, form(valid))).left).toBe(4);
      expect(cookieSet).toHaveBeenCalledWith("rhytm_proby", expect.any(String), expect.objectContaining({ httpOnly: true }));
      cookieSet.mockClear();
      signInWithPassword.mockResolvedValue({ data: { user: null }, error: { code: "unexpected_failure" } });
      expect((await signIn({ status: "idle" }, form(valid))).left).toBeUndefined();
      expect(cookieSet).not.toHaveBeenCalledWith("rhytm_proby", expect.anything(), expect.anything());
    });

    it("the fifth wrong attempt locks, and Supabase is not asked during the lock", async () => {
      attemptsCookie(4);
      signInWithPassword.mockResolvedValue(wrongPassword);
      expect(await signIn({ status: "idle" }, form(valid))).toEqual({ status: "error", lockedFor: 300 });
      signInWithPassword.mockClear();
      attemptsCookie(5);
      expect((await signIn({ status: "idle" }, form(valid))).lockedFor).toBeGreaterThan(0);
      expect(signInWithPassword).not.toHaveBeenCalled();
    });

    it("success clears the counter", async () => {
      attemptsCookie(3);
      signInWithPassword.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
      maybeSingle.mockResolvedValue({ data: null });
      await signIn({ status: "idle" }, form(valid));
      expect(cookieDelete).toHaveBeenCalledWith("rhytm_proby");
    });
  });

  it("\"Nie wylogowuj mnie\": unchecked sets the short session marker before signing in, checked clears it", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    maybeSingle.mockResolvedValue({ data: null });
    await signIn({ status: "idle" }, form(valid));
    expect(cookieSet).toHaveBeenCalledWith("rhytm_krotka_sesja", "1", expect.not.objectContaining({ maxAge: expect.anything() }));
    expect(cookieSet.mock.invocationCallOrder[0]).toBeLessThan(signInWithPassword.mock.invocationCallOrder[0]);
    cookieSet.mockClear();
    await signIn({ status: "idle" }, form({ ...valid, remember: "on" }));
    expect(cookieSet).not.toHaveBeenCalled();
    expect(cookieDelete).toHaveBeenCalledWith("rhytm_krotka_sesja");
  });
});

const registration = {
  email: "Ala@Przyklad.pl",
  password: "rytm2026dobre",
  tos: "on",
  "cf-turnstile-response": "tok",
};

describe("signUp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isPasswordPwned.mockResolvedValue(false);
    signUpMock.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  });

  it("without consent to the terms: an error on the tos field, Supabase is not called", async () => {
    const withoutConsent: Record<string, string> = { ...registration };
    delete withoutConsent.tos;
    const result = await signUp({ status: "idle" }, form(withoutConsent));
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.tos).toBe("Zaakceptuj regulamin");
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it("captcha_failed gives \"Potwierdź, że nie jesteś botem\"", async () => {
    signUpMock.mockResolvedValue({ data: { user: null }, error: { code: "captcha_failed", message: "captcha" } });
    const result = await signUp({ status: "idle" }, form(registration));
    expect(result).toEqual({
      status: "error",
      message: "Potwierdź, że nie jesteś botem",
    });
  });

  it("a leaked password gives an error, Supabase is not called", async () => {
    isPasswordPwned.mockResolvedValue(true);
    const result = await signUp({ status: "idle" }, form(registration));
    expect(result.status).toBe("error");
    expect(result.message).toContain("wyciek");
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it("success calls signUp with the return address and gives the success state with the e-mail", async () => {
    const result = await signUp({ status: "idle" }, form(registration));
    expect(signUpMock).toHaveBeenCalledWith({
      email: "ala@przyklad.pl",
      password: "rytm2026dobre",
      options: {
        emailRedirectTo: "http://localhost:3000/auth/confirm",
        captchaToken: "tok",
      },
    });
    expect(result).toEqual({ status: "success", email: "ala@przyklad.pl" });
  });

  it("an existing user (an error) gives the same success state", async () => {
    signUpMock.mockResolvedValue({
      data: { user: null },
      error: {
        code: "user_already_exists",
        message: "User already registered",
      },
    });
    const result = await signUp({ status: "idle" }, form(registration));
    expect(result).toEqual({ status: "success", email: "ala@przyklad.pl" });
  });

  it("the limit of e-mails to one address gives the same success state", async () => {
    signUpMock.mockResolvedValue({ data: { user: null }, error: { code: "over_email_send_rate_limit", status: 429, message: "x" } });
    expect(await signUp({ status: "idle" }, form(registration))).toEqual({ status: "success", email: "ala@przyklad.pl" });
  });

  it("another Supabase error gives a general message", async () => {
    signUpMock.mockResolvedValue({
      data: { user: null },
      error: { code: "unexpected_failure", message: "boom" },
    });
    const result = await signUp({ status: "idle" }, form(registration));
    expect(result).toEqual({
      status: "error",
      message: "Nie udało się założyć konta. Spróbuj ponownie.",
    });
  });
});

describe("verifySignupCode", () => {
  const PASSWORD = "rytm2026dobre";
  beforeEach(() => {
    vi.clearAllMocks();
    verifyOtp.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    updateUser.mockResolvedValue({ error: null });
  });

  it("a good code confirms the account and gives it the password of this person", async () => {
    await expect(verifySignupCode("Ala@Przyklad.pl", "482 913", PASSWORD)).rejects.toThrow("REDIRECT:/potwierdzono");
    expect(verifyOtp).toHaveBeenCalledWith({ email: "ala@przyklad.pl", token: "482913", type: "signup" });
    expect(updateUser).toHaveBeenCalledWith({ password: PASSWORD });
  });

  it("the account already has this password", async () => {
    updateUser.mockResolvedValue({ error: { code: "same_password" } });
    await expect(verifySignupCode("ala@przyklad.pl", "482913", PASSWORD)).rejects.toThrow("REDIRECT:/potwierdzono");
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it("the password could not be saved: no session stays and the person hears about the reset", async () => {
    updateUser.mockResolvedValue({ error: { code: "unexpected_failure" } });
    const result = await verifySignupCode("ala@przyklad.pl", "482913", PASSWORD);
    expect(result.message).toContain("reset hasła");
    expect(signOutMock).toHaveBeenCalledWith({ scope: "global" });
  });

  it("a wrong or expired code gives one message; an incomplete one does not ask Supabase", async () => {
    verifyOtp.mockResolvedValue({ data: { user: null }, error: { code: "otp_expired" } });
    expect(await verifySignupCode("ala@przyklad.pl", "000000", PASSWORD)).toEqual({
      status: "error",
      message: "Ten kod się nie zgadza. Sprawdź najnowszą wiadomość.",
    });
    expect(updateUser).not.toHaveBeenCalled();
    verifyOtp.mockClear();
    expect((await verifySignupCode("ala@przyklad.pl", "123", PASSWORD)).status).toBe("error");
    expect((await verifySignupCode("ala@przyklad.pl", "482913", "krotkie")).status).toBe("error");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("over the limit of attempts Supabase is not asked", async () => {
    takeVerification.mockResolvedValueOnce(false);
    expect((await verifySignupCode("ala@przyklad.pl", "482913", PASSWORD)).message).toBe("Za dużo prób, spróbuj za chwilę.");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

describe("confirmLink", () => {
  const confirm = (data: Record<string, string>) => confirmLink({ status: "idle" }, form(data));
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "sekret-testowy");
    verifyOtp.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    updateUser.mockResolvedValue({ error: null });
    isPasswordPwned.mockResolvedValue(false);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("signup: uses the token and saves the password", async () => {
    await expect(confirm({ token_hash: "abc", type: "signup", password: "rytm2026dobre" })).rejects.toThrow("REDIRECT:/potwierdzono");
    expect(verifyOtp).toHaveBeenCalledWith({ type: "signup", token_hash: "abc" });
    expect(updateUser).toHaveBeenCalledWith({ password: "rytm2026dobre" });
  });

  it("signup with a missing, weak or leaked password does not use up the link", async () => {
    expect((await confirm({ token_hash: "abc", type: "signup" })).fieldErrors?.password).toBeTruthy();
    expect((await confirm({ token_hash: "abc", type: "email", password: "krotkie" })).fieldErrors?.password).toBeTruthy();
    isPasswordPwned.mockResolvedValue(true);
    expect((await confirm({ token_hash: "abc", type: "signup", password: "rytm2026dobre" })).message).toContain("wyciekach");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("recovery: signed httpOnly cookie for the user from verifyOtp", async () => {
    await expect(confirm({ token_hash: "abc", type: "recovery" })).rejects.toThrow("REDIRECT:/nowe-haslo");
    const [name, value, options] = cookieSet.mock.calls[0];
    expect(name).toBe("rhytm_recovery");
    expect(resetMarkerMatches(value, "u1")).toBe(true);
    expect(resetMarkerMatches(value, "u2")).toBe(false);
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 900 });
  });

  it("recovery without a user in the result: no cookie", async () => {
    verifyOtp.mockResolvedValue({ data: { user: null }, error: null });
    await expect(confirm({ token_hash: "abc", type: "recovery" })).rejects.toThrow("REDIRECT:/link-wygasl?type=recovery");
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("email_change: the first of two confirmations has no user", async () => {
    verifyOtp.mockResolvedValue({ data: { user: null }, error: null });
    await expect(confirm({ token_hash: "abc", type: "email_change" })).rejects.toThrow("REDIRECT:/ustawienia/konto?email=potwierdzono");
    expect(cookieSet).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("a used link, an unknown type and a missing token lead to \"Link wygasł\"", async () => {
    verifyOtp.mockResolvedValue({ data: { user: null }, error: { code: "otp_expired" } });
    await expect(confirm({ token_hash: "abc", type: "recovery" })).rejects.toThrow("REDIRECT:/link-wygasl?type=recovery");
    verifyOtp.mockClear();
    await expect(confirm({ token_hash: "abc", type: "https://zlosliwy.pl" })).rejects.toThrow("REDIRECT:/link-wygasl?type=signup");
    await expect(confirm({ type: "recovery" })).rejects.toThrow("REDIRECT:/link-wygasl?type=recovery");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("over the limit the link stays unused", async () => {
    takeVerification.mockResolvedValueOnce(false);
    expect((await confirm({ token_hash: "abc", type: "recovery" })).message).toBe("Za dużo prób, spróbuj za chwilę.");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

describe("resendConfirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("a bad e-mail gives a field error and sends nothing", async () => {
    const result = await resendConfirmation("nie-email", "tok");
    expect(result.fieldErrors?.email).toBe("Podaj poprawny e-mail");
    expect(resendMock).not.toHaveBeenCalled();
  });

  it("captcha_failed gives \"Potwierdź, że nie jesteś botem\"", async () => {
    resendMock.mockResolvedValue({ data: { user: null }, error: { code: "captcha_failed", message: "captcha" } });
    expect(await resendConfirmation("ala@przyklad.pl", null)).toEqual({
      status: "error",
      message: "Potwierdź, że nie jesteś botem",
    });
  });

  it("sends the link again and returns success", async () => {
    resendMock.mockResolvedValue({ error: null });
    const result = await resendConfirmation("ala@przyklad.pl", "tok");
    expect(resendMock).toHaveBeenCalledWith({
      type: "signup",
      email: "ala@przyklad.pl",
      options: {
        emailRedirectTo: "http://localhost:3000/auth/confirm",
        captchaToken: "tok",
      },
    });
    expect(result.status).toBe("success");
  });

  it("a Supabase error does not reveal the account state: success as well", async () => {
    resendMock.mockResolvedValue({ error: { message: "x" } });
    expect((await resendConfirmation("ala@przyklad.pl", "tok")).status).toBe(
      "success",
    );
  });
});

describe("signInWithGoogle", () => {
  it.each([
    ["Chrome/156.0.0.0", "/auth/callback"],
    ["Chrome/156.0.0.0 RhytmDesktop/0.2.0", "/auth/desktop"],
  ])("%s returns to %s", async (agent, returnPath) => {
    userAgent.value = agent;
    signInWithOAuth.mockResolvedValue({ data: { url: "https://x.supabase.co/auth/v1/authorize" }, error: null });
    await expect(signInWithGoogle(form({ remember: "on" }))).rejects.toThrow("REDIRECT:https://x.supabase.co/auth/v1/authorize");
    expect(signInWithOAuth).toHaveBeenLastCalledWith({ provider: "google", options: { redirectTo: `http://localhost:3000${returnPath}` } });
  });
});

describe("return address (NEXT_PUBLIC_SITE_URL)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resendMock.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("uses NEXT_PUBLIC_SITE_URL (without the trailing slash) and ignores the headers", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rhytm.app/");
    await resendConfirmation("a@b.pl", "tok");
    expect(resendMock.mock.calls[0][0].options.emailRedirectTo).toBe(
      "https://rhytm.app/auth/confirm",
    );
  });

  it("without the variable outside production falls back to the headers", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    await resendConfirmation("a@b.pl", "tok");
    expect(resendMock.mock.calls[0][0].options.emailRedirectTo).toBe(
      "http://localhost:3000/auth/confirm",
    );
  });

  it("in production without the variable throws a clear error and sends nothing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    await expect(resendConfirmation("a@b.pl", "tok")).rejects.toThrow(
      "NEXT_PUBLIC_SITE_URL",
    );
    expect(resendMock).not.toHaveBeenCalled();
  });
});

describe("requestPasswordReset", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetForEmail.mockResolvedValue({ error: null });
  });

  it("sends the link and returns success with the e-mail", async () => {
    const result = await requestPasswordReset(
      { status: "idle" },
      form({ email: " Ala@Przyklad.pl ", "cf-turnstile-response": "tok" }),
    );
    expect(resetForEmail).toHaveBeenCalledWith("ala@przyklad.pl", {
      redirectTo: "http://localhost:3000/auth/confirm",
      captchaToken: "tok",
    });
    expect(result).toEqual({ status: "success", email: "ala@przyklad.pl" });
  });

  it("a Supabase error (such as no account) gives the same success", async () => {
    resetForEmail.mockResolvedValue({ error: { message: "User not found" } });
    const result = await requestPasswordReset(
      { status: "idle" },
      form({ email: "ala@przyklad.pl", "cf-turnstile-response": "tok" }),
    );
    expect(result).toEqual({ status: "success", email: "ala@przyklad.pl" });
  });

  it("captcha_failed gives the bot message", async () => {
    resetForEmail.mockResolvedValue({ data: { user: null }, error: { code: "captcha_failed", message: "captcha" } });
    const result = await requestPasswordReset(
      { status: "idle" },
      form({ email: "ala@przyklad.pl" }),
    );
    expect(result).toEqual({
      status: "error",
      message: "Potwierdź, że nie jesteś botem",
    });
  });

  it("a malformed e-mail gives a field error", async () => {
    const result = await requestPasswordReset(
      { status: "idle" },
      form({ email: "nie-email", "cf-turnstile-response": "tok" }),
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.email).toBeTruthy();
    expect(resetForEmail).not.toHaveBeenCalled();
  });
});

describe("updatePassword", () => {
  const data = { password: "rytm2026dobre", confirm: "rytm2026dobre" };
  const EXPIRED = { status: "error", message: "Link wygasł. Poproś o nowy." };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "sekret-testowy");
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    // A signed marker from /auth/confirm for u1
    cookieGet.mockReturnValue({
      name: "rhytm_recovery",
      value: createResetMarker("u1"),
    });
    isPasswordPwned.mockResolvedValue(false);
    updateUser.mockResolvedValue({ error: null });
    signOutMock.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("success: updateUser, signOut(others), the single-use marker cleared, redirect to /dzis", async () => {
    await expect(
      updatePassword({ status: "idle" }, form(data)),
    ).rejects.toThrow("REDIRECT:/dzis");
    expect(updateUser).toHaveBeenCalledWith({ password: "rytm2026dobre" });
    expect(signOutMock).toHaveBeenCalledWith({ scope: "others" });
    expect(cookieDelete).toHaveBeenCalledWith("rhytm_recovery");
  });

  it("says so when the other devices stayed signed in", async () => {
    signOutMock.mockResolvedValue({ error: { status: 500, message: "x" } });
    const result = await updatePassword({ status: "idle" }, form(data));
    expect(result.message).toMatch(/^Hasło zmienione, ale/);
    // Without the marker the page would show "Link wygasł" instead of the message
    expect(cookieDelete).not.toHaveBeenCalled();
  });

  it("without the cookie: \"Link wygasł\", no HIBP and no change", async () => {
    cookieGet.mockReturnValue(undefined);
    expect(await updatePassword({ status: "idle" }, form(data))).toEqual(
      EXPIRED,
    );
    expect(isPasswordPwned).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("a forged cookie \"1\" (the old format): \"Link wygasł\", no HIBP", async () => {
    cookieGet.mockReturnValue({ name: "rhytm_recovery", value: "1" });
    expect(await updatePassword({ status: "idle" }, form(data))).toEqual(
      EXPIRED,
    );
    expect(isPasswordPwned).not.toHaveBeenCalled();
  });

  it("another user's marker: \"Link wygasł\"", async () => {
    cookieGet.mockReturnValue({
      name: "rhytm_recovery",
      value: createResetMarker("u2"),
    });
    expect(await updatePassword({ status: "idle" }, form(data))).toEqual(
      EXPIRED,
    );
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("an expired marker (16 minutes old): \"Link wygasł\"", async () => {
    cookieGet.mockReturnValue({
      name: "rhytm_recovery",
      value: createResetMarker("u1", Date.now() - 16 * 60_000),
    });
    expect(await updatePassword({ status: "idle" }, form(data))).toEqual(
      EXPIRED,
    );
    expect(isPasswordPwned).not.toHaveBeenCalled();
  });

  it("no session: \"Link wygasł\", no HIBP and no change", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await updatePassword({ status: "idle" }, form(data))).toEqual(
      EXPIRED,
    );
    expect(isPasswordPwned).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("passwords that differ give an error on the confirm field", async () => {
    const result = await updatePassword(
      { status: "idle" },
      form({ password: "rytm2026dobre", confirm: "inne" }),
    );
    expect(result.fieldErrors?.confirm).toBe("Hasła nie są takie same");
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("a leaked password gives a message and changes nothing", async () => {
    isPasswordPwned.mockResolvedValue(true);
    const result = await updatePassword({ status: "idle" }, form(data));
    expect(result).toEqual({
      status: "error",
      message: "To hasło wystąpiło w wyciekach danych. Wybierz inne.",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("an updateUser error gives a general message, keeps other sessions signed in and keeps the marker", async () => {
    updateUser.mockResolvedValue({ error: { message: "boom" } });
    const result = await updatePassword({ status: "idle" }, form(data));
    expect(result).toEqual({
      status: "error",
      message: "Nie udało się zmienić hasła. Spróbuj ponownie.",
    });
    expect(signOutMock).not.toHaveBeenCalled();
    expect(cookieDelete).not.toHaveBeenCalled();
  });
});

describe("resendLink", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resendMock.mockResolvedValue({ error: null });
    resetForEmail.mockResolvedValue({ error: null });
  });

  it("signup sends the confirmation again", async () => {
    const result = await resendLink("signup", "Ala@Przyklad.pl", "tok");
    expect(resendMock).toHaveBeenCalledWith({
      type: "signup",
      email: "ala@przyklad.pl",
      options: {
        emailRedirectTo: "http://localhost:3000/auth/confirm",
        captchaToken: "tok",
      },
    });
    expect(result.status).toBe("success");
  });

  it("recovery calls resetPasswordForEmail, always success", async () => {
    resetForEmail.mockResolvedValue({ error: { message: "x" } });
    const result = await resendLink("recovery", "ala@przyklad.pl", "tok");
    expect(resetForEmail).toHaveBeenCalledWith("ala@przyklad.pl", {
      redirectTo: "http://localhost:3000/auth/confirm",
      captchaToken: "tok",
    });
    expect(result.status).toBe("success");
  });

  it("recovery: a bad e-mail gives a field error, captcha_failed gives a message", async () => {
    expect(
      (await resendLink("recovery", "zle", "tok")).fieldErrors?.email,
    ).toBe("Podaj poprawny e-mail");
    expect(resetForEmail).not.toHaveBeenCalled();
    resetForEmail.mockResolvedValue({ data: { user: null }, error: { code: "captcha_failed", message: "captcha" } });
    expect(await resendLink("recovery", "ala@przyklad.pl", null)).toEqual({
      status: "error",
      message: "Potwierdź, że nie jesteś botem",
    });
  });
});

describe("signOut", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signOutMock.mockResolvedValue({ error: null });
    pushDelete.mockResolvedValue({ error: null });
  });

  it("with a push endpoint removes the device row before signing out", async () => {
    const fd = new FormData();
    fd.set("push_endpoint", "https://fcm.googleapis.com/fcm/send/abc");
    await expect(signOut(fd)).rejects.toThrow("REDIRECT:/logowanie");
    expect(pushDelete).toHaveBeenCalledWith(
      "endpoint",
      "https://fcm.googleapis.com/fcm/send/abc",
    );
    expect(pushDelete.mock.invocationCallOrder[0]).toBeLessThan(
      signOutMock.mock.invocationCallOrder[0],
    );
  });

  it("without an endpoint only signs out", async () => {
    await expect(signOut(new FormData())).rejects.toThrow("REDIRECT:/logowanie");
    expect(pushDelete).not.toHaveBeenCalled();
    expect(signOutMock).toHaveBeenCalled();
  });

  it("when Supabase does not answer, the session cookies go anyway", async () => {
    signOutMock.mockResolvedValue({ error: { status: 500, message: "x" } });
    await expect(signOut()).rejects.toThrow("REDIRECT:/logowanie");
    expect(cookieDelete).toHaveBeenCalledWith("sb-x-auth-token.0");
    expect(cookieDelete).not.toHaveBeenCalledWith("inne");
  });

  it("a failed removal does not block signing out", async () => {
    pushDelete.mockRejectedValue(new Error("sieć"));
    const fd = new FormData();
    fd.set("push_endpoint", "https://fcm.googleapis.com/fcm/send/abc");
    await expect(signOut(fd)).rejects.toThrow("REDIRECT:/logowanie");
    expect(signOutMock).toHaveBeenCalled();
  });
});
