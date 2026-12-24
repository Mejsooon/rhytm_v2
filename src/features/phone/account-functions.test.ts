import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, createClient, isPasswordPwned, takeVerification, cookies } = vi.hoisted(() => ({
  auth: { signInWithPassword: vi.fn(), signUp: vi.fn(), verifyOtp: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(), getSession: vi.fn(), resend: vi.fn(), resetPasswordForEmail: vi.fn() },
  createClient: vi.fn(),
  isPasswordPwned: vi.fn(),
  takeVerification: vi.fn(),
  cookies: vi.fn(),
}));
vi.mock("@supabase/supabase-js", async (original) => ({ ...(await original<object>()), createClient }));
vi.mock("@/lib/auth/even-answer", () => ({ evenAnswer: (work: Promise<unknown>) => work }));
vi.mock("@/lib/auth/hibp", () => ({ isPasswordPwned }));
vi.mock("@/lib/auth/attempt-limit", () => ({ takeVerification }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "localhost:3000" }), cookies }));

import { PHONE_ACCOUNT_FUNCTIONS } from "./account-functions";
import { handleAccount } from "./handle";

async function send(name: string, input: unknown) {
  const request = new Request("http://localhost/api/telefon/konto", {
    method: "POST",
    headers: { "user-agent": "RhytmPhone/0.1.0 (iPhone)", cookie: "sb-token=someone-else" },
    body: JSON.stringify({ name, args: [input] }),
  });
  const response = await handleAccount(request, PHONE_ACCOUNT_FUNCTIONS);
  expect(response.headers.get("set-cookie")).toBeNull();
  return [response.status, await response.json()];
}

const TOKENS = { result: { ok: true, accessToken: "access", refreshToken: "refresh" } };
const login = { email: " A@B.pl ", password: "haslo12345", captcha: "tok" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
  createClient.mockReturnValue({ auth });
  takeVerification.mockResolvedValue(true);
  isPasswordPwned.mockResolvedValue(false);
  for (const call of Object.values(auth)) call.mockResolvedValue({ data: {}, error: null });
  auth.getSession.mockResolvedValue({ data: { session: { access_token: "access", refresh_token: "refresh" } } });
});

describe("/api/telefon/konto", () => {
  it("signing in hands the session over, under the name of the phone and without cookies", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: {} }, error: null });
    expect(await send("signIn", login)).toEqual([200, TOKENS]);
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "a@b.pl", password: "haslo12345", options: { captchaToken: "tok" } });
    expect(createClient.mock.calls[0][2]).toMatchObject({ auth: { persistSession: false }, global: { headers: { "User-Agent": "RhytmPhone/0.1.0 (iPhone)" } } });
    expect(cookies).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "invalid_credentials", status: 400 }, "password"],
    [{ code: "email_not_confirmed", status: 400 }, "password"],
    [{ code: "captcha_failed", status: 400 }, "captcha"],
    [{ status: 429 }, "many"],
    [{ status: 500 }, "failed"],
  ])("signing in refused with %j is %s", async (error, reason) => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: null }, error });
    expect(await send("signIn", login)).toEqual([200, { result: { ok: false, reason } }]);
  });

  it("registration answers the same for a taken address", async () => {
    const input = { ...login, password: "dlugiehaslo1", terms: true };
    expect(await send("signUp", input)).toEqual([200, { result: { ok: true } }]);
    auth.signUp.mockResolvedValue({ data: {}, error: { code: "user_already_exists" } });
    expect(await send("signUp", input)).toEqual([200, { result: { ok: true } }]);
    isPasswordPwned.mockResolvedValue(true);
    expect(await send("signUp", input)).toEqual([200, { result: { ok: false, reason: "leaked" } }]);
  });

  it.each([{ password: "krotkie1" }, { password: "samelitery" }, { password: "kowalski2026", email: "kowalski@b.pl" }, { terms: false }, { captcha: "" }, { email: "b.pl" }, { admin: true }])(
    "registration with %j does not reach Supabase",
    async (more) => {
      expect(await send("signUp", { ...login, password: "dlugiehaslo1", terms: true, ...more })).toEqual([400, { code: "arguments" }]);
      expect(auth.signUp).not.toHaveBeenCalled();
    },
  );

  it("the code opens a session with the password from the phone", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    expect(await send("confirmCode", { email: "a@b.pl", code: "482 913", password: "dlugiehaslo1" })).toEqual([200, TOKENS]);
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: "a@b.pl", token: "482913", type: "signup" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "dlugiehaslo1" });
  });

  it("a password that was not saved leaves no session", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    auth.updateUser.mockResolvedValue({ data: {}, error: { code: "unexpected_failure" } });
    expect(await send("confirmCode", { email: "a@b.pl", code: "482913", password: "dlugiehaslo1" })).toEqual([200, { result: { ok: false, reason: "password" } }]);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("too many codes stop before Supabase", async () => {
    takeVerification.mockResolvedValue(false);
    expect(await send("confirmCode", { email: "a@b.pl", code: "482913", password: "dlugiehaslo1" })).toEqual([200, { result: { ok: false, reason: "many" } }]);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("a new code and a reset do not say that the account is missing", async () => {
    auth.resend.mockResolvedValue({ data: null, error: { code: "user_not_found" } });
    auth.resetPasswordForEmail.mockResolvedValue({ data: null, error: { status: 429 } });
    for (const name of ["sendCode", "sendReset"]) expect(await send(name, { email: "a@b.pl", captcha: "tok" })).toEqual([200, { result: { ok: true } }]);
  });

  it("does not run anything else", async () => {
    for (const name of ["accountState", "constructor"]) expect(await send(name, {})).toEqual([404, { code: "missing" }]);
  });
});
