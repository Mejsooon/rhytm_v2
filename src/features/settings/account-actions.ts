"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { matchesWord } from "@/components/controls/match-word";
import { takeEmailChange } from "@/lib/auth/attempt-limit";
import { evenAnswer } from "@/lib/auth/even-answer";
import { isPasswordPwned } from "@/lib/auth/hibp";
import { newPasswordSchema } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";
import { dropSessionCookies } from "@/lib/supabase/session-cookie";

export type AccountResult = { ok: true } | { ok: false; message: string };

// The address is always trimmed and saved in lower case
const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

// E-mail change: Supabase sends a link to the current and the new address (double_confirm_changes), and the change
// takes effect after both clicks
export async function requestEmailChange(
  email: string,
): Promise<AccountResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = emailSchema.safeParse(email);
  if (!parsed.success)
    return { ok: false, message: "To nie wygląda na adres e-mail." };
  if (parsed.data === (user.email ?? "").toLowerCase())
    return { ok: false, message: "To już jest Twój adres." };

  // Each change sends two messages from the pool shared by all accounts
  if (!(await takeEmailChange(user.id)))
    return { ok: false, message: "Za dużo zmian adresu w ciągu doby. Spróbuj jutro." };

  const { error } = await evenAnswer(supabase.auth.updateUser({ email: parsed.data }));
  // A taken address looks like a sent link, so that it does not reveal who has an account
  if (error && error.code !== "email_exists") {
    const code = error.code ?? "";
    if (error.status === 429 || code.includes("rate_limit"))
      return { ok: false, message: "Za dużo prób. Spróbuj za chwilę." };
    return {
      ok: false,
      message: "Nie udało się wysłać linku. Spróbuj ponownie.",
    };
  }

  revalidatePath("/ustawienia/ogolne");
  return { ok: true };
}

// Changes the account password. Passwords are never logged.
export async function changePassword(input: {
  current: string;
  next: string;
  repeat: string;
}): Promise<AccountResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // 1. An account without a password (Google only) has nothing to check. A password set by a link adds no "email"
  // identity, so the database is asked; an old database without the function falls back to identities as before
  const { data: hasPassword, error: hasPasswordError } =
    await supabase.rpc("my_has_password");
  const withPassword = hasPasswordError
    ? (user.identities ?? []).some((t) => t.provider === "email")
    : hasPassword === true;
  if (!withPassword)
    return {
      ok: false,
      message: "To konto loguje się przez Google. Ustaw hasło linkiem z maila.",
    };

  // 2. Format: the current one typed, the new one at least 10 characters with letters and digits, repeated, different
  // from the current
  const current = typeof input?.current === "string" ? input.current : "";
  if (!current) return { ok: false, message: "Wpisz obecne hasło." };
  const parsed = newPasswordSchema.safeParse({
    password: input?.next,
    confirm: input?.repeat,
  });
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Sprawdź nowe hasło.",
    };
  if (parsed.data.password === current)
    return {
      ok: false,
      message: "Nowe hasło musi różnić się od obecnego.",
    };

  // 3. A leaked password (HIBP, k-anonymity)
  if (await isPasswordPwned(parsed.data.password))
    return {
      ok: false,
      message: "To hasło wystąpiło w wyciekach danych. Wybierz inne.",
    };

  // 4. The database checks the current password (limit of 5 attempts / 15 min); an old database lacks the function
  // (PGRST202)
  const { data: matches, error: verifyError } = await supabase.rpc(
    "verify_my_password",
    { p_password: current },
  );
  if (verifyError) {
    if (verifyError.code === "PGRST202")
      return {
        ok: false,
        message: "Zmiana hasła będzie dostępna za chwilę. Spróbuj później.",
      };
    if ((verifyError.message ?? "").includes("za_duzo_prob"))
      return {
        ok: false,
        message: "Za dużo nieudanych prób. Spróbuj za 15 minut.",
      };
    return {
      ok: false,
      message: "Nie udało się zmienić hasła. Spróbuj ponownie.",
    };
  }
  if (matches !== true)
    return { ok: false, message: "Obecne hasło jest nieprawidłowe." };

  // 5. The new password + the change date (the caption "zmienione DD.MM.RRRR" in the general settings)
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
    // Supabase checks it again when "Require current password" is on
    current_password: current,
    data: { password_changed_at: new Date().toISOString() },
  });
  if (error)
    return {
      ok: false,
      message: "Nie udało się zmienić hasła. Spróbuj ponownie.",
    };

  // 6. Other devices lose their session, this one stays; a sign-out error must not look like full success
  const { error: signOutError } = await supabase.auth.signOut({
    scope: "others",
  });
  revalidatePath("/ustawienia/konto");
  revalidatePath("/ustawienia/ogolne");
  if (signOutError)
    return {
      ok: false,
      message:
        "Hasło zmienione, ale nie udało się wylogować innych urządzeń. Użyj „Wyloguj wszystkie inne”.",
    };
  return { ok: true };
}

// Google-only account: a link to set a password (on the existing /nowe-haslo screen)
export async function sendSetPasswordLink(
  turnstileToken: string | null,
): Promise<
  { ok: true; email: string } | { ok: false; message: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  const email = user.email ?? "";
  if (!email)
    return {
      ok: false,
      message: "Nie udało się wysłać linku. Spróbuj ponownie.",
    };

  // The app address: NEXT_PUBLIC_SITE_URL; request headers are trusted only outside production (as in auth/actions.ts)
  let origin = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (!origin && process.env.NODE_ENV === "production")
    return {
      ok: false,
      message: "Nie udało się wysłać linku. Spróbuj ponownie.",
    };
  if (!origin) {
    const requestHeaders = await headers();
    const host =
      requestHeaders.get("x-forwarded-host") ??
      requestHeaders.get("host") ??
      "localhost:3000";
    const protocol =
      requestHeaders.get("x-forwarded-proto") ??
      (host.startsWith("localhost") ? "http" : "https");
    origin = `${protocol}://${host}`;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm`,
    captchaToken: turnstileToken ?? undefined,
  });
  if (error) {
    if (error.code === "captcha_failed")
      return { ok: false, message: "Potwierdź, że nie jesteś botem" };
    if (error.status === 429 || (error.code ?? "").includes("rate_limit"))
      return { ok: false, message: "Za dużo prób. Spróbuj za chwilę." };
    return {
      ok: false,
      message: "Nie udało się wysłać linku. Spróbuj ponownie.",
    };
  }
  return { ok: true, email };
}

// "Wyloguj wszystkie inne": ends every session except the current one
export async function signOutOtherSessions(): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  revalidatePath("/ustawienia/konto");
  return { ok: !error };
}

// Signs out one other session: a database function removes its own auth.sessions row (that session's access token still
// works until it expires, at most 1 h; decision C8)
export async function revokeSession(id: string): Promise<AccountResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Ta sesja już wygasła." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("revoke_my_session", {
    p_session_id: parsed.data,
  });
  // Any error (also `brak_sesji`: a JWT without session_id) gives a general message, nothing was removed
  if (error)
    return {
      ok: false,
      message: "Nie udało się wylogować sesji. Spróbuj ponownie.",
    };
  if (data !== true) return { ok: false, message: "Ta sesja już wygasła." };
  revalidatePath("/ustawienia/konto");
  return { ok: true };
}

// Deleting the account: the account is marked for deletion, and pg_cron (purge_deleted_accounts) removes it for good
// after 30 days. Until then signing in and restoring it on /konto-usuniete is enough.
export async function requestAccountDeletion(
  word: string,
): Promise<{ ok: false; message: string }> {
  // The word is checked again on the server (case and spaces at the ends do not matter)
  if (typeof word !== "string" || !matchesWord(word, "USUŃ"))
    return { ok: false, message: "Wpisz USUŃ, żeby potwierdzić." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // The trigger sets the date anyway (now()). Zero changed rows or an old database without the column = an error
  const { data: profile, error } = await supabase
    .from("profiles")
    .update({ deletion_requested_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .select("avatar_path")
    .maybeSingle();
  if (error || !profile)
    return {
      ok: false,
      message: "Nie udało się usunąć konta. Spróbuj ponownie.",
    };

  // The next steps do not check errors: the account is already marked. Push devices stop getting notifications (the
  // table may not exist yet, hence the untyped client)
  const db = supabase as unknown as SupabaseClient;
  await db.from("push_subscriptions").delete().eq("user_id", user.id);

  // The profile photo is removed at once: SQL in pg_cron cannot remove a file from Storage (decision C16). The path is
  // cleared only after the file is removed, otherwise the file would be left with no trace in the profile
  if (profile.avatar_path) {
    const { error: fileError } = await supabase.storage
      .from("avatars")
      .remove([profile.avatar_path]);
    if (!fileError)
      await supabase
        .from("profiles")
        .update({ avatar_path: null })
        .eq("user_id", user.id);
  }

  // Signs out on all devices
  const { error: signOutError } = await supabase.auth.signOut({ scope: "global" });
  if (signOutError) dropSessionCookies(await cookies());
  redirect("/logowanie?konto=usuniete");
}

// Restores the account (/konto-usuniete): removes the mark and returns to the app
export async function restoreAccount(): Promise<{ ok: true } | { ok: false; message: string }> {
  const supabase = await createClient({ anyState: true });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data, error } = await supabase
    .from("profiles")
    .update({ deletion_requested_at: null })
    .eq("user_id", user.id)
    .select("user_id")
    .maybeSingle();
  if (error || !data)
    return {
      ok: false,
      message: "Nie udało się przywrócić konta. Spróbuj ponownie.",
    };

  // No revalidation: it would refresh this screen, which without a deletion request moves straight to /dzis before
  // "Konto przywrócone" is visible. The app opens with a full reload, so nothing old stays.
  return { ok: true };
}
