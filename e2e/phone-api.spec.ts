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

  test("things checked off without the internet are saved with their moment, and never over a newer decision", async ({ request }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);
    const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const { data } = await auth.auth.signInWithPassword({ email: email.toLowerCase(), password, options: { captchaToken: "XXXX.DUMMY.TOKEN.XXXX" } });
    const admin = adminClient();
    const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const at = `${day}T20:00:00.000Z`;
    const block = (await admin.from("blocks").insert({ user_id: userId, title: "Bieg", start_local: `${day}T08:00:00`, duration_min: 60, timezone: "Europe/Warsaw" }).select("id").single()).data!.id;
    const task = (await admin.from("tasks").insert({ user_id: userId, title: "Buty", block_id: block, occurrence_date: day, due_date: day }).select("id").single()).data!.id;
    const save = async (change: object) => {
      const response = await request.post("/api/telefon", {
        headers: { authorization: `Bearer ${data.session!.access_token}`, "x-rhytm-version": "99.0.0" },
        data: { name: "saveChange", args: [{ at, ...change }] },
      });
      return [response.status(), await response.json()];
    };
    const open = { status: null, reason: null };
    const done = { status: "done", reason: null };
    const partial = { status: "partial", reason: null };
    const status = async () => (await admin.from("block_statuses").select("status, decided_at").eq("block_id", block).single()).data!;

    expect(await save({ kind: "task", id: task, seen: [{ done: false }], target: { done: true } })).toEqual([200, { result: { outcome: "saved" } }]);
    const { data: savedTask } = await admin.from("tasks").select("done, done_at").eq("id", task).single();
    expect([savedTask!.done, Date.parse(savedTask!.done_at!)]).toEqual([true, Date.parse(at)]);

    const checkOff = { kind: "block", blockId: block, date: day, seen: [open], target: done };
    expect(await save(checkOff)).toEqual([200, { result: { outcome: "saved" } }]);
    expect(Date.parse((await status()).decided_at!)).toBe(Date.parse(at));
    // Decided on the computer in the meantime
    await admin.from("block_statuses").update({ status: "partial" }).eq("block_id", block);
    expect(await save(checkOff)).toEqual([200, { result: { outcome: "conflict", current: partial } }]);
    expect((await status()).status).toBe("partial");
    expect(await save({ ...checkOff, seen: [partial] })).toEqual([200, { result: { outcome: "saved" } }]);
    expect((await status()).status).toBe("done");

    await admin.from("tasks").delete().eq("id", task);
    expect(await save({ kind: "task", id: task, seen: [{ done: true }], target: { done: false } })).toEqual([200, { result: { outcome: "gone" } }]);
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

  test("the page with the map opens without an account and waits for the places", async ({ page }) => {
    await page.addInitScript(() => {
      const messages: string[] = [];
      Object.assign(window, { messages, ReactNativeWebView: { postMessage: (message: string) => messages.push(message) } });
    });
    await page.goto("/telefon/mapa");
    await expect.poll(() => page.evaluate(() => (window as unknown as { messages: string[] }).messages)).toContain('{"type":"ready"}');
    await page.evaluate(() => {
      const at = { lat: 38.711, lon: -9.13 };
      const mark = { id: "fado", at, color: "#c2410c", kind: "place", text: "1", label: "Museu do Fado" };
      window.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ type: "map", look: "route", label: "Mapa trasy", fit: [at], padding: { x: 40, top: 40, bottom: 40 }, lines: [], marks: [mark], use: "route" }) }));
    });
    await page.getByRole("button", { name: "Museu do Fado" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { messages: string[] }).messages)).toContain('{"type":"mark","id":"fado"}');
  });
});
