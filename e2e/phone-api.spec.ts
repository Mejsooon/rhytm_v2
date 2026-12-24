import { createClient } from "@supabase/supabase-js";

import { adminClient, createConfirmedUser, randomPassword, uniqueEmail } from "./helpers/account";
import { latestCodeFor } from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

// The phone app without the app: a real token against the real server and database
test.describe("API of the phone app", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("a token opens the listed functions and routes, stage by stage", async ({ request }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password, true, false);
    const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    // The test key of Turnstile accepts any answer
    const { data, error } = await auth.auth.signInWithPassword({ email: email.toLowerCase(), password, options: { captchaToken: "XXXX.DUMMY.TOKEN.XXXX" } });
    expect(error).toBeNull();
    const headers = { authorization: `Bearer ${data.session!.access_token}`, "x-rhytm-version": "99.0.0" };
    const call = async (name: string, args: unknown[] = [], more: Record<string, string> = {}) => {
      const response = await request.post("/api/telefon", { headers: { ...headers, ...more }, data: { name, args } });
      return [response.status(), await response.json()];
    };

    expect(await call("accountState")).toEqual([200, { result: { stage: "start", deletionRequestedAt: null, isOnboarded: true } }]);
    expect((await request.get("/api/powiadomienia", { headers })).status()).toBe(403);
    expect(await call("confirmStart", [{ isOldEnough: true, healthConsent: false }])).toEqual([200, { redirect: "/dzis" }]);
    expect(await call("accountState")).toEqual([200, { result: { stage: "active", deletionRequestedAt: null, isOnboarded: true } }]);
    const profile = await adminClient().from("profiles").select("age_confirmed_at, health_consent").eq("user_id", userId).single();
    expect(profile.data).toMatchObject({ age_confirmed_at: expect.any(String), health_consent: false });

    const inbox = await request.get("/api/powiadomienia", { headers });
    expect([inbox.status(), await inbox.json()]).toEqual([200, expect.objectContaining({ items: [] })]);

    expect(await call("accountState", [], { "x-rhytm-version": "0.0.1" })).toEqual([426, { code: "version" }]);
    expect(await call("accountState", [], { authorization: "Bearer not-a-token" })).toEqual([401, { code: "session" }]);
    expect((await request.get("/dzis", { headers, maxRedirects: 0 })).status()).toBe(404);
    // Past the usual matcher, where the page for a missing address would run Server Actions
    const bypass = await request.post("/icons/x", { headers, data: {} });
    expect([bypass.status(), await bypass.json()]).toEqual([404, { code: "missing" }]);
    expect((await request.post("/api/telefon", { data: { name: "accountState", args: [] } })).status()).toBe(401);
  });

  test("an account is created and signed in from the phone, with the page of Turnstile", async ({ request, page }, info) => {
    const email = uniqueEmail(info.project.name).toLowerCase();
    const password = randomPassword();
    const account = async (name: string, input: object) => {
      const response = await request.post("/api/telefon/konto", { headers: { "x-rhytm-version": "99.0.0", "user-agent": "RhytmPhone/0.1.0 (iPhone)" }, data: { name, args: [input] } });
      expect(response.headers()["set-cookie"]).toBeUndefined();
      return [response.status(), await response.json()];
    };

    // The page talks to the web view of the app
    await page.addInitScript(() => {
      const messages: string[] = [];
      Object.assign(window, { messages, ReactNativeWebView: { postMessage: (message: string) => messages.push(message) } });
    });
    await page.goto("/telefon/sprawdzenie");
    const token = () => page.evaluate(() => (window as unknown as { messages: string[] }).messages.map((m) => JSON.parse(m)).find((m) => m.type === "token")?.token ?? null);
    await expect.poll(token, { timeout: 20_000 }).toEqual(expect.any(String));
    const captcha = await token();

    expect(await account("signUp", { email, password, terms: true, captcha })).toEqual([200, { result: { ok: true } }]);
    expect(await account("signIn", { email, password, captcha })).toEqual([200, { result: { ok: false, reason: "password" } }]);
    const code = await latestCodeFor(email);
    expect(await account("confirmCode", { email, code: code === "000000" ? "000001" : "000000", password })).toEqual([200, { result: { ok: false, reason: "code" } }]);
    const tokens = { ok: true, accessToken: expect.any(String), refreshToken: expect.any(String) };
    expect(await account("confirmCode", { email, code, password })).toEqual([200, { result: tokens }]);
    const [status, body] = await account("signIn", { email, password, captcha });
    expect([status, body]).toEqual([200, { result: tokens }]);

    const state = await request.post("/api/telefon", {
      headers: { authorization: `Bearer ${body.result.accessToken}`, "x-rhytm-version": "99.0.0" },
      data: { name: "accountState", args: [] },
    });
    expect(await state.json()).toEqual({ result: { stage: "start", deletionRequestedAt: null, isOnboarded: false } });
  });
});
