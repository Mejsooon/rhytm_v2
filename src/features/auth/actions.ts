"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { takeVerification } from "@/lib/auth/attempt-limit";
import { isPasswordPwned } from "@/lib/auth/hibp";
import { findLinkType, isSignupLink } from "@/lib/auth/link-types";
import { addAttempt, ATTEMPTS_COOKIE, ATTEMPTS_TTL_S, lockSeconds, MAX_ATTEMPTS, readAttempts } from "@/lib/auth/login-attempts";
import { pathAfterLogin } from "@/lib/auth/next-path";
import { createResetMarker, RECOVERY_COOKIE, RECOVERY_TTL_S, resetMarkerMatches } from "@/lib/auth/recovery";
import {
  accountPasswordSchema,
  newPasswordSchema,
  resetRequestSchema,
  signInSchema,
  signUpSchema,
  signupCodeSchema,
} from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";
import { dropSessionCookies, SHORT_SESSION_COOKIE } from "@/lib/supabase/session-cookie";
import { isDesktopApp } from "@/lib/user-agent";
import { confirmSignupCode, registerAccount, sendAccountMail, setConfirmedPassword, signInRefusal, siteOrigin } from "./account";

export type AuthFormState = {
  status: "idle" | "error" | "success";
  message?: string;
  // The e-mail the link went to (the success state of registration)
  email?: string;
  fieldErrors?: Partial<Record<string, string>>;
  // Signing in: where to go after success, attempts left before the lock and seconds until the lock ends
  next?: string;
  left?: number;
  lockedFor?: number;
};

// One message for every sign-in error, so that it does not reveal whether the account exists
const SIGN_IN_ERROR = "Nieprawidłowy e-mail albo hasło";

// The Turnstile widget adds the token as the hidden field cf-turnstile-response
const BOT_ERROR: AuthFormState = { status: "error", message: "Potwierdź, że nie jesteś botem" };
const TOO_MANY: AuthFormState = { status: "error", message: "Za dużo prób, spróbuj za chwilę." };
const PWNED = "To hasło wystąpiło w wyciekach danych. Wybierz inne.";
const PASSWORD_NOT_SAVED: AuthFormState = {
  status: "error",
  message: "E-mail jest potwierdzony, ale nie udało się zapisać hasła. Na ekranie logowania ustaw nowe przez reset hasła.",
};

function tokenFromForm(formData: FormData): string | undefined {
  const token = formData.get("cf-turnstile-response");
  return typeof token === "string" ? token : undefined;
}

// Unchecked "Nie wylogowuj mnie" leaves the short session marker (session-cookie.ts)
async function rememberSession(formData: FormData) {
  const cookieStore = await cookies();
  if (formData.get("remember") === "on") cookieStore.delete(SHORT_SESSION_COOKIE);
  else cookieStore.set(SHORT_SESSION_COOKIE, "1", { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
}

export async function signIn(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  // 1. Format validation (zod)
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { status: "error", message: SIGN_IN_ERROR, fieldErrors: { password: SIGN_IN_ERROR } };
  }

  // 2. The lock after 5 wrong attempts in this browser
  const cookieStore = await cookies();
  const attempts = readAttempts(cookieStore.get(ATTEMPTS_COOKIE)?.value);
  if (attempts.lockedUntil > 0) return { status: "error", lockedFor: lockSeconds(attempts) };

  // 3. "Nie wylogowuj mnie": the marker must come before signing in, because that is when the session cookies are
  // written
  const production = process.env.NODE_ENV === "production";
  await rememberSession(formData);

  // 4. Signing in with the password
  const supabase = await createClient({ anyState: true });
  const { data, error } = await supabase.auth.signInWithPassword({
    ...parsed.data,
    options: { captchaToken: tokenFromForm(formData) },
  });
  if (error || !data.user) {
    const refusal = signInRefusal(error);
    if (refusal === "captcha") return BOT_ERROR;
    // The Supabase rate limit says nothing about the password, so the message can be direct
    if (refusal === "many") return TOO_MANY;
    const updated = refusal === "password" ? addAttempt(attempts) : null;
    if (updated?.value) {
      cookieStore.set(ATTEMPTS_COOKIE, updated.value, { httpOnly: true, path: "/", sameSite: "lax", secure: production, maxAge: ATTEMPTS_TTL_S });
      if (updated.lockedUntil > 0) return { status: "error", lockedFor: lockSeconds(updated) };
    }
    // fieldErrors: the form marks the password red
    return {
      status: "error",
      message: SIGN_IN_ERROR,
      fieldErrors: { password: SIGN_IN_ERROR },
      ...(updated?.value ? { left: MAX_ATTEMPTS - updated.count } : {}),
    };
  }
  cookieStore.delete(ATTEMPTS_COOKIE);

  // 5. The profile decides: the restore screen (account marked for deletion), the app or onboarding
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("onboarded_at, deletion_requested_at, age_confirmed_at")
    .eq("user_id", data.user.id)
    .maybeSingle();
  // An old database without the deletion_requested_at column (42703): onboarding only
  let pathProfile: Parameters<typeof pathAfterLogin>[0] = profile;
  if (profileError?.code === "42703") {
    const { data: legacy } = await supabase
      .from("profiles")
      .select("onboarded_at")
      .eq("user_id", data.user.id)
      .maybeSingle();
    pathProfile = legacy;
  }

  // No redirect: the form first shows the figure's jump, then moves on by itself
  return { status: "success", next: pathAfterLogin(pathProfile) };
}

// Signing in with Google: redirects to the provider, which returns to /auth/callback. The desktop app opens the
// provider in the browser, so there the return page hands the code back to the app.
export async function signInWithGoogle(formData: FormData): Promise<never> {
  const origin = await siteOrigin();

  const returnPath = isDesktopApp((await headers()).get("user-agent")) ? "/auth/desktop" : "/auth/callback";

  await rememberSession(formData);
  const supabase = await createClient({ anyState: true });
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}${returnPath}` },
  });
  if (error || !data.url) {
    redirect("/logowanie?blad=oauth");
  }
  redirect(data.url);
}

// Registration. Success and "the user already exists" give THE SAME state.
export async function signUp(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  // 1. Validation (zod); field errors go back to the form
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    tos: formData.get("tos"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      fieldErrors[field] ??= issue.message;
    }
    return { status: "error", fieldErrors };
  }

  // 2. Leaks, then the account in Supabase (which checks Turnstile)
  const refusal = await registerAccount(await createClient({ anyState: true }), parsed.data, tokenFromForm(formData));
  if (refusal === "captcha") return BOT_ERROR;
  if (refusal === "leaked") return { status: "error", message: PWNED };
  if (refusal) return { status: "error", message: "Nie udało się założyć konta. Spróbuj ponownie." };
  return { status: "success", email: parsed.data.email };
}

// The code from the confirmation e-mail: starts a session and leads to "E-mail potwierdzony"
export async function verifySignupCode(email: string, code: string, password: string): Promise<AuthFormState> {
  const parsed = signupCodeSchema.safeParse({ email, code });
  if (!parsed.success) return { status: "error", message: "Wpisz wszystkie 6 cyfr." };
  const parsedPassword = accountPasswordSchema.safeParse(password);
  if (!parsedPassword.success) return { status: "error", message: "Wróć i wpisz hasło jeszcze raz." };
  const refusal = await confirmSignupCode(await createClient({ anyState: true }), { ...parsed.data, password: parsedPassword.data });
  if (refusal === "many") return TOO_MANY;
  if (refusal === "code") return { status: "error", message: "Ten kod się nie zgadza. Sprawdź najnowszą wiadomość." };
  if (refusal) return PASSWORD_NOT_SAVED;
  redirect("/potwierdzono");
}

// The button on /potwierdz: only here the token from an e-mail link is used
export async function confirmLink(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const tokenHash = formData.get("token_hash");
  const type = findLinkType(formData.get("type"));
  const expired = `/link-wygasl?type=${type === "recovery" ? "recovery" : "signup"}`;
  if (typeof tokenHash !== "string" || !tokenHash || !type) redirect(expired);

  // A bad password must not use up the link
  let password: string | null = null;
  if (isSignupLink(type)) {
    const parsed = accountPasswordSchema.safeParse(formData.get("password"));
    if (!parsed.success) return { status: "error", fieldErrors: { password: parsed.error.issues[0]?.message ?? "Podaj hasło" } };
    if (await isPasswordPwned(parsed.data)) return { status: "error", message: PWNED };
    password = parsed.data;
  }

  if (!(await takeVerification())) return TOO_MANY;
  const supabase = await createClient({ anyState: true });
  const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error?.code === "over_request_rate_limit" || error?.status === 429) return TOO_MANY;
  if (error) redirect(expired);

  if (password !== null) {
    if (!(await setConfirmedPassword(supabase, password))) return PASSWORD_NOT_SAVED;
    redirect("/potwierdzono");
  }
  if (type === "email_change") redirect("/ustawienia/konto?email=potwierdzono");

  // Recovery: a signed marker (HMAC, tied to the user id, valid for 15 minutes). Only with it /nowe-haslo lets the user
  // change the password without the old one; an ordinary signed-in session is not enough.
  if (!data.user) redirect(expired);
  (await cookies()).set(RECOVERY_COOKIE, createResetMarker(data.user.id), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: RECOVERY_TTL_S,
    path: "/",
  });
  redirect("/nowe-haslo");
}

// The shared e-mail check before sending a link again. Returns an error to show or the normalized e-mail.
function checkEmail(email: string): { error: AuthFormState } | { email: string } {
  const parsed = resetRequestSchema.safeParse({ email });
  if (!parsed.success) {
    return {
      error: {
        status: "error",
        fieldErrors: { email: "Podaj poprawny e-mail" },
      },
    };
  }
  return { email: parsed.data.email };
}

// Sends the confirmation link again
export async function resendConfirmation(
  email: string,
  turnstileToken: string | null,
): Promise<AuthFormState> {
  return resendLink("signup", email, turnstileToken);
}

// A password reset request. Apart from a captcha error it is always the same success, whether or not the account exists.
export async function requestPasswordReset(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = resetRequestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: {
        email: parsed.error.issues[0]?.message ?? "Podaj poprawny e-mail",
      },
    };
  }
  if (await sendAccountMail(await createClient({ anyState: true }), "recovery", parsed.data.email, tokenFromForm(formData))) return BOT_ERROR;
  return { status: "success", email: parsed.data.email };
}

// The new password after the link from the e-mail. Needs a session AND the signed rhytm_recovery cookie (set only by
// confirmLink after a successful recovery; HMAC, the same user, at most 15 minutes): being signed in alone does not
// allow changing the password without the old one. After the change other devices are signed out and this one goes to
// the app.
export async function updatePassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  // The session and the marker are checked before any request to HIBP
  const cookieStore = await cookies();
  const supabase = await createClient({ anyState: true });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (
    !user ||
    !resetMarkerMatches(cookieStore.get(RECOVERY_COOKIE)?.value, user.id)
  ) {
    return { status: "error", message: "Link wygasł. Poproś o nowy." };
  }

  const parsed = newPasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      fieldErrors[field] ??= issue.message;
    }
    return { status: "error", fieldErrors };
  }

  if (await isPasswordPwned(parsed.data.password)) {
    return { status: "error", message: PWNED };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    return {
      status: "error",
      message: "Nie udało się zmienić hasła. Spróbuj ponownie.",
    };
  }
  const { error: signOutError } = await supabase.auth.signOut({ scope: "others" });
  if (signOutError) {
    // The marker stays: deleting it would render the "Link wygasł" screen in place of this message
    return {
      status: "error",
      message: "Hasło zmienione, ale nie udało się wylogować innych urządzeń. Zrób to w Ustawieniach, w zakładce Konto.",
    };
  }
  // The marker works once
  cookieStore.delete(RECOVERY_COOKIE);

  redirect("/dzis");
}

// Sends a link again (account confirmation or password reset). Apart from e-mail and captcha errors it is always
// "success".
export async function resendLink(
  type: "signup" | "recovery",
  email: string,
  turnstileToken: string | null,
): Promise<AuthFormState> {
  const checked = checkEmail(email);
  if ("error" in checked) return checked.error;
  if (await sendAccountMail(await createClient({ anyState: true }), type, checked.email, turnstileToken ?? undefined)) return BOT_ERROR;
  return { status: "success", email: checked.email };
}

// Signing out: ends the Supabase session and returns to the sign-in screen. SignOutForm adds the push endpoint of this
// browser (the push_endpoint field). Its row is removed before the session is gone, so that a shared device does not
// get notifications of the signed-out account. An error does not block signing out.
export async function signOut(formData?: FormData): Promise<never> {
  const supabase = await createClient({ anyState: true });
  const endpoint = formData instanceof FormData ? formData.get("push_endpoint") : null;
  if (typeof endpoint === "string" && endpoint.length > 0 && endpoint.length <= 1000) {
    try {
      await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
    } catch {
      // an old database or a network error: sign out anyway
    }
  }
  const { error } = await supabase.auth.signOut();
  const cookieStore = await cookies();
  // Supabase keeps the session in this browser when its server does not answer
  if (error) dropSessionCookies(cookieStore);
  cookieStore.delete(SHORT_SESSION_COOKIE);
  redirect("/logowanie");
}
