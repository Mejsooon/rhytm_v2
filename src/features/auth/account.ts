import "server-only";

import type { AuthError, SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";

import { takeVerification } from "@/lib/auth/attempt-limit";
import { evenAnswer } from "@/lib/auth/even-answer";
import { isPasswordPwned } from "@/lib/auth/hibp";
import type { Database } from "@/types/database";

// The rules of the account forms, shared by the web's actions and the phone app (features/phone/account-functions.ts).
// Each function returns null or the reason of a refusal; the caller has already checked the format of the data. Supabase
// checks Turnstile (Auth → Attack Protection), so calling its API directly does not get around it.

type Client = SupabaseClient<Database>;
type Captcha = string | undefined;

// The app address for return links. It comes from NEXT_PUBLIC_SITE_URL, because an attacker can forge the Host header.
// The headers are only a fallback in dev and CI when the variable is missing; in production a missing one is a
// configuration error.
export async function siteOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(
    /\/+$/,
    "",
  );
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Brak NEXT_PUBLIC_SITE_URL — ustaw adres aplikacji w zmiennych środowiskowych",
    );
  }
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "localhost:3000";
  const proto =
    requestHeaders.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const isRateLimit = (error: AuthError) => error.code === "over_request_rate_limit" || error.status === 429;

// "password": a wrong attempt. An unconfirmed e-mail counts too, because Supabase says that only after the right
// password, and a different answer would give it away. "failed": a server failure, which is not an attempt.
export function signInRefusal(error: AuthError | null): "captcha" | "many" | "password" | "failed" {
  if (error?.code === "captcha_failed") return "captcha";
  if (error && isRateLimit(error)) return "many";
  return error?.code === "invalid_credentials" || error?.code === "email_not_confirmed" ? "password" : "failed";
}

// Success and "the user already exists" look THE SAME, so that it does not reveal whether the e-mail has an account
export async function registerAccount(supabase: Client, input: { email: string; password: string }, captchaToken: Captcha): Promise<"captcha" | "leaked" | "failed" | null> {
  // The server always checks the leaks, whatever the live rules say
  if (await isPasswordPwned(input.password)) return "leaked";

  // The e-mail has a code and a link that returns to /auth/confirm
  const origin = await siteOrigin();
  const { error } = await evenAnswer(
    supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: { emailRedirectTo: `${origin}/auth/confirm`, captchaToken },
    }),
  );
  if (error?.code === "captcha_failed") return "captcha";
  const alreadyExists =
    error?.code === "user_already_exists" ||
    // A taken address never reaches this limit, so an error here would give away the free ones
    error?.code === "over_email_send_rate_limit" ||
    /already registered/i.test(error?.message ?? "");
  return error && !alreadyExists ? "failed" : null;
}

// Supabase keeps the password of the first registration of an address, so the account gets the one from the person who
// has just confirmed the mailbox. Other sessions end with the change. Returns false when the password was not saved;
// then no session is left either.
export async function setConfirmedPassword(supabase: Client, password: string): Promise<boolean> {
  const { error } = await supabase.auth.updateUser({ password });
  if (!error || error.code === "same_password") return true;
  await supabase.auth.signOut({ scope: "global" });
  return false;
}

// The code from the confirmation e-mail starts a session. Supabase answers the same for a wrong code, an expired one and
// an address without an account, so there is one reason.
export async function confirmSignupCode(supabase: Client, input: { email: string; code: string; password: string }): Promise<"many" | "code" | "password" | null> {
  if (!(await takeVerification())) return "many";
  const { data, error } = await supabase.auth.verifyOtp({ email: input.email, token: input.code, type: "signup" });
  if (error && isRateLimit(error)) return "many";
  if (error || !data.user) return "code";
  return (await setConfirmedPassword(supabase, input.password)) ? null : "password";
}

// Sends the confirmation again or the password reset. Any Supabase error but the captcha one (no account, a limit) is
// ignored on purpose, so that the answer does not reveal the account state.
export async function sendAccountMail(supabase: Client, type: "signup" | "recovery", email: string, captchaToken: Captcha): Promise<"captcha" | null> {
  const address = `${await siteOrigin()}/auth/confirm`;
  const { error } = await evenAnswer<{ error: AuthError | null }>(
    type === "signup"
      ? supabase.auth.resend({ type, email, options: { emailRedirectTo: address, captchaToken } })
      : supabase.auth.resetPasswordForEmail(email, { redirectTo: address, captchaToken }),
  );
  return error?.code === "captcha_failed" ? "captcha" : null;
}
