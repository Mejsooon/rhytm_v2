// The agreement between the server and the phone app (mobile/), imported by both. Installed apps are not updated all at
// once: functions and optional fields may be added, a breaking change gets a new name.
import type { ActionResult } from "@/lib/action-result";
import type { ChangeResult, PhoneChange } from "./changes";

export const PHONE_PATH = "/api/telefon";
// Before there is a session: no token and no cookies
export const PHONE_ACCOUNT_PATH = "/api/telefon/konto";
// The page with Turnstile for the app's web view
export const CAPTCHA_PATH = "/telefon/sprawdzenie";
export const PHONE_AGENT = "RhytmPhone/";
export const VERSION_HEADER = "x-rhytm-version";

// How far the account is. Everything but the listed functions is closed until "active".
export type AccountStage = "start" | "onboarding" | "deleting" | "active";

export type RefusalCode = "session" | "start" | "onboarding" | "deleting" | "missing" | "arguments" | "version" | "unavailable" | "server";

export type PhoneFunctions = {
  accountState: () => { stage: AccountStage; deletionRequestedAt: string | null; isOnboarded: boolean };
  confirmStart: (input: { isOldEnough: boolean; healthConsent: boolean }) => ActionResult;
  restoreAccount: () => ActionResult;
  // The only way the phone checks things off, also with the internet
  saveChange: (change: PhoneChange) => ChangeResult;
};

export type PhoneSession = { ok: true; accessToken: string; refreshToken: string };
type Refused<Reason extends string> = { ok: false; reason: Reason };

// "many": a limit, "captcha": Turnstile, "failed": try again. None of them says whether an account exists.
export type PhoneAccountFunctions = {
  signIn: (input: { email: string; password: string; captcha: string }) => PhoneSession | Refused<"password" | "many" | "captcha" | "failed">;
  signUp: (input: { email: string; password: string; terms: true; captcha: string }) => { ok: true } | Refused<"leaked" | "captcha" | "failed">;
  // "password": the e-mail is confirmed, but the password was not saved and has to be reset
  confirmCode: (input: { email: string; code: string; password: string }) => PhoneSession | Refused<"code" | "many" | "password">;
  sendCode: (input: { email: string; captcha: string }) => { ok: true } | Refused<"captcha">;
  sendReset: (input: { email: string; captcha: string }) => { ok: true } | Refused<"captcha">;
};

// What the page with Turnstile tells the app
export type CaptchaMessage = { type: "token"; token: string } | { type: "question" } | { type: "error" };
