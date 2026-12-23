import { expect, test } from "./helpers/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { warsawToday } from "./helpers/habits";

test.describe("age and consent to health data", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("refusal closes the health parts, the consent brings the data back, withdrawal hides it", async ({ page }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password, true, false);
    const admin = adminClient();
    const seeded = await admin.from("sleep_logs").insert({ user_id: userId, date: warsawToday(), slept_at: "23:00", woke_at: "07:00" });
    expect(seeded.error).toBeNull();
    expect((await admin.from("profiles").update({ weight_kg: 72 }).eq("user_id", userId)).error).toBeNull();

    // The screen comes before everything, also with a typed address
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/zanim-zaczniesz$/);
    await page.goto("/ustawienia/konto");
    await expect(page).toHaveURL(/\/zanim-zaczniesz$/);
    await page.getByRole("button", { name: "Dalej" }).click();
    await expect(page.getByText("Potwierdź, że masz ukończone 16 lat.")).toBeVisible();
    await page.getByRole("checkbox", { name: "Mam ukończone 16 lat" }).click();
    await page.getByRole("button", { name: "Dalej" }).click();
    await expect(page).toHaveURL(/\/dzis$/);

    // Refused: Sport and sleep are closed, habits work, weight is gone from the profile
    await page.goto("/sport");
    await expect(page.getByRole("heading", { name: "Sport: potrzebna Twoja zgoda" })).toBeVisible();
    await page.goto("/ustawienia/ogolne");
    await expect(page.getByTestId("profile-card").getByLabel("Wyświetlana nazwa")).toBeVisible();
    await expect(page.getByLabel("Waga")).toHaveCount(0);
    await page.goto("/nawyki");
    await expect(page.getByRole("heading", { name: "Dodaj pierwszy nawyk" })).toBeVisible();

    // The consent from the closed screen brings everything back
    await page.goto("/odzywianie");
    await page.getByRole("button", { name: "Włącz" }).click();
    await expect(page.getByRole("heading", { name: "Odżywianie: potrzebna Twoja zgoda" })).toHaveCount(0);
    await page.goto("/ustawienia/ogolne");
    await expect(page.getByLabel("Waga")).toHaveValue("72");

    // Withdrawal in the settings
    await page.goto("/ustawienia/konto");
    const card = page.getByTestId("health-card");
    await card.getByRole("button", { name: "Cofnij zgodę…" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cofnij zgodę" }).click();
    await expect(card.getByText(/Wcześniejsze zapisy skasujemy/)).toBeVisible();
    const { data } = await admin.from("profiles").select("health_consent, weight_kg").eq("user_id", userId).single();
    expect(data).toEqual({ health_consent: false, weight_kg: null });
    const log = await admin.from("health_consents").select("granted").eq("user_id", userId).order("created_at");
    expect(log.data?.map((r) => r.granted)).toEqual([false, true, false]);
  });
});
