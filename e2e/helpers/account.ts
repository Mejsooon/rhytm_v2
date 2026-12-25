import { randomBytes } from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";

// A unique address for every test (capital letters and a plus on purpose). Emails in Mailpit are searched in lower
// case.
export function uniqueEmail(projectName: string): string {
  return `Mejson+e2e-${projectName}-${randomBytes(4).toString("hex")}@Example.com`;
}

// Long and random: it must pass the Have I Been Pwned rule (a real query in CI)
export function randomPassword(): string {
  return `Rhytm-${randomBytes(12).toString("hex")}-7`;
}

// Waits until Turnstile (test key) puts its token in the hidden field; without it the server rejects the form
export async function waitForTurnstile(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Array.from(
            document.querySelectorAll<HTMLInputElement>(
              'input[name="cf-turnstile-response"]',
            ),
          ).some((i) => i.value.length > 0),
        ),
      { message: "Turnstile gave no token", timeout: 20_000 },
    )
    .toBe(true);
}

// In place of Cloudflare's script, which sometimes answers CI with an error instead. The test secret of Supabase accepts
// any token. The delay is there because the real widget never answers inside `render` or `reset`.
const TURNSTILE_STUB = `(() => {
  const widgets = new Map();
  const solve = (id) => setTimeout(() => {
    const widget = widgets.get(id);
    if (!widget) return;
    widget.input.value = "XXXX.DUMMY.TOKEN.XXXX";
    widget.options.callback?.(widget.input.value);
  });
  window.turnstile = {
    render(container, options) {
      const id = "stub-" + Math.random();
      const input = Object.assign(document.createElement("input"), { type: "hidden", name: "cf-turnstile-response" });
      container.append(input);
      widgets.set(id, { input, options });
      solve(id);
      return id;
    },
    reset(id) {
      widgets.get(id).input.value = "";
      solve(id);
    },
    remove(id) {
      widgets.get(id)?.input.remove();
      widgets.delete(id);
    },
    getResponse: (id) => widgets.get(id)?.input.value,
  };
  window.onloadTurnstileCallback?.();
})()`;

// Account with a confirmed email created through the admin API (faster than through the form). `onboarded` sets the
// profile as after onboarding, so /dzis works at once. Returns the user id.
export async function createConfirmedUser(
  email: string,
  password: string,
  onboarded = true,
  started = true,
): Promise<string> {
  return createUser(email, password, onboarded, false, started);
}

// Account before the end of onboarding, but with steps 1–2 saved (onboarding_step = 3), for screenshots
export async function createUserAtOnboardingEnd(
  email: string,
  password: string,
): Promise<void> {
  await createUser(email, password, false, true);
}

// Admin client (bypasses RLS) for creating accounts and seeding data
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey)
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is missing in the test environment",
    );
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function createUser(
  email: string,
  password: string,
  onboarded: boolean,
  allSteps: boolean,
  started = true,
): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { display_name: "Mejson E2E" },
  });
  if (error || !data.user)
    throw new Error(`Could not create the test account: ${error?.message}`);

  // Test accounts are on Pro with all modules, so Free limits do not get in the way of other tests (the limit test
  // switches to Free)
  const { error: planError } = await admin
    .from("profiles")
    .update({
      plan: "pro",
      modules: ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"],
      // Past the screen with the age and the consent to health data (e2e/health-consent.spec.ts covers it)
      ...(started && { age_confirmed_at: new Date().toISOString(), health_consent: true, health_consent_version: 1 }),
    })
    .eq("user_id", data.user.id);
  if (planError) throw new Error(`Could not set the plan: ${planError.message}`);

  if (allSteps) {
    const { error: updateError } = await admin
      .from("profiles")
      .update({
        display_name: "Mejson",
        timezone: "Europe/Warsaw",
        week_start: "mon",
        clock: "24",
        goals: ["train", "learn", "proj"],
        modules: ["nauka", "projekty"],
        tracked_sports: { run: { on: false, goal: null }, gym: { on: true, goal: null } },
        pending_pages: [],
        onboarding_step: 3,
      })
      .eq("user_id", data.user.id);
    if (updateError)
      throw new Error(
        `Could not set the onboarding profile: ${updateError.message}`,
      );
  }

  if (onboarded) {
    // A trigger creates the profile row after registration
    const { error: updateError } = await admin
      .from("profiles")
      .update({ onboarded_at: new Date().toISOString() })
      .eq("user_id", data.user.id);
    if (updateError)
      throw new Error(`Could not mark the onboarding as done: ${updateError.message}`);
  }
  return data.user.id;
}

// Returns right after submitting (the test itself checks where that leads). Tests that only need a session get the
// stub; tests of signing in itself pass "real".
export async function logInViaForm(
  page: Page,
  email: string,
  password: string,
  turnstile: "stub" | "real" = "stub",
): Promise<void> {
  if (turnstile === "stub")
    await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js*", (route) =>
      route.fulfill({ contentType: "text/javascript", body: TURNSTILE_STUB }),
    );
  await page.goto("/logowanie");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await waitForTurnstile(page);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
}
