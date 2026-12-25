import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { expect, test } from "./helpers/test";

test.describe("account state on the server", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("an app action runs only for an account that may use the app", async ({ page, context }, info) => {
    const admin = adminClient();
    const pagesOf = async (userId: string) => {
      const { count, error } = await admin.from("pages").select("id", { count: "exact", head: true }).eq("user_id", userId);
      expect(error).toBeNull();
      return count;
    };
    const logIn = async (name: string, started: boolean) => {
      const email = uniqueEmail(`${info.project.name}-${name}`);
      const password = randomPassword();
      const userId = await createConfirmedUser(email, password, true, started);
      await context.clearCookies();
      await logInViaForm(page, email, password);
      await expect(page).toHaveURL(started ? /\/dzis$/ : /\/zanim-zaczniesz$/);
      return userId;
    };

    const active = await logIn("active", true);
    // The listener is there only after hydration
    const sent = page.waitForRequest((request) => request.method() === "POST" && request.headers()["next-action"] !== undefined);
    await expect(async () => {
      if ((await pagesOf(active)) === 0) await page.evaluate(() => window.dispatchEvent(new Event("rhytm:new-page")));
      await expect.poll(() => pagesOf(active), { timeout: 2000 }).toBeGreaterThan(0);
    }).toPass();
    const request = await sent;
    const headers = { "next-action": request.headers()["next-action"], "content-type": request.headers()["content-type"], accept: "text/x-component" };
    const repeat = () => context.request.post("/icons/x", { headers, data: request.postData() ?? "[]", maxRedirects: 0 });

    // The same request works for this account, so the ones below are stopped by the state of the account
    const before = (await pagesOf(active)) ?? 0;
    await repeat();
    expect(await pagesOf(active)).toBe(before + 1);

    expect((await admin.from("profiles").update({ deletion_requested_at: new Date().toISOString() }).eq("user_id", active)).error).toBeNull();
    expect((await repeat()).headers()["x-action-redirect"]).toContain("/konto-usuniete");
    expect(await pagesOf(active)).toBe(before + 1);

    const notStarted = await logIn("start", false);
    expect((await repeat()).headers()["x-action-redirect"]).toContain("/zanim-zaczniesz");
    expect(await pagesOf(notStarted)).toBe(0);
  });
});
