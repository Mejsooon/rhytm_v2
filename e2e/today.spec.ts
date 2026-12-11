import { expect, test, type Page } from "@playwright/test";

import { poZapisie, zasiejBlok, zasiejZadanie } from "./helpers/kalendarz";
import { adminClient } from "./helpers/konto";
import {
  dzisWarszawa,
  przesunDate,
  zalozKontoNawykow,
  zasiejNawyk,
  zasiejSen,
} from "./helpers/nawyki";
import { zasiejBieg } from "./helpers/sport";

// Dziś pracuje na prawdziwym „dziś” w strefie profilu (Europe/Warsaw), więc dane zasiewamy względem niego.

// Konto z danymi: blok „Matematyka” wczoraj 10:00–11:30 z dwoma zadaniami (czeka na potwierdzenie: granica historii
// statusów tydzień temu), nawyk „Czytanie” (codziennie), bieg dziś o 07:00 i wpis snu z ostatniej nocy.
// Po zasianiu strona Dziś jest wczytana na nowo.
async function zalozPelneDzis(page: Page, projekt: string) {
  const userId = await zalozKontoNawykow(page, projekt);
  const dzis = dzisWarszawa();
  const wczoraj = przesunDate(dzis, -1);
  const blokId = await zasiejBlok(userId, {
    title: "Matematyka",
    date: wczoraj,
    startMin: 600,
    durationMin: 90,
  });
  await zasiejZadanie(userId, blokId, wczoraj, "Zadania z analizy");
  await zasiejZadanie(userId, blokId, wczoraj, "Powtórka wzorów");
  const { error } = await adminClient()
    .from("profiles")
    .update({ block_status_since: przesunDate(dzis, -7) })
    .eq("user_id", userId);
  if (error) throw new Error(`Nie udało się ustawić granicy statusów: ${error.message}`);
  await zasiejNawyk(userId, { name: "Czytanie" });
  await zasiejBieg(userId, { dniTemu: 0, km: 8, sekundy: 2880 });
  await zasiejSen(userId, 0, "23:00", "07:00");
  await page.goto("/dzis");
  return { userId, blokId, wczoraj };
}

// Status wystąpienia w bazie (null, gdy nie ma wiersza)
async function statusBloku(blokId: string, data: string) {
  const { data: wiersz } = await adminClient()
    .from("block_statuses")
    .select("status, reason")
    .eq("block_id", blokId)
    .eq("occurrence_date", data)
    .maybeSingle();
  return wiersz;
}

// Minuty od północy w Warszawie (strefa profilu kont testowych)
function minutyWarszawa() {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date())
    .split(":")
    .map(Number);
  return h * 60 + m;
}

test.describe("Dziś (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("✓ przy bloku z wczoraj w „Przebiegu dnia” → wiersz znika, toast, „zrobione” w bazie, także po odświeżeniu", async ({
    page,
  }, info) => {
    const { blokId, wczoraj } = await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");

    // Licznik dokładnie 1 (nie np. 10)
    await expect(web.getByRole("button", { name: /^Podsumuj dzień\s*1$/ })).toBeVisible();
    const zrobione = web.getByRole("button", { name: "Zrobione: Matematyka", exact: true });
    const zapis = poZapisie(page);
    await zrobione.click();
    await expect(zrobione).toBeHidden();
    await expect(page.getByText("Matematyka (wczoraj) · zrobione", { exact: true })).toBeVisible();
    await zapis;
    await expect.poll(() => statusBloku(blokId, wczoraj)).toEqual({ status: "done", reason: null });

    await page.reload();
    await expect(web.getByRole("region", { name: "Odczyt dnia" })).toBeVisible();
    await expect(zrobione).toBeHidden();
  });

  test("✗ → „Zostaw jako niezrobiony” z powodem → „niezrobione” w bazie", async ({ page }, info) => {
    const { blokId, wczoraj } = await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");

    await web.getByRole("button", { name: "Niezrobione: Matematyka", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Matematyka — niezrobione?" });
    await okno.getByRole("radio", { name: /^Zostaw jako niezrobiony/ }).click();
    await okno.getByRole("radio", { name: "Brak czasu" }).click();
    await okno.getByRole("button", { name: "Zostaw jako niezrobiony" }).click();
    await expect(okno).toBeHidden();
    await expect.poll(() => statusBloku(blokId, wczoraj)).toEqual({ status: "missed", reason: "no_time" });
  });

  test("✗ → „Przenieś na …” (pierwsza propozycja) → wiersz znika, w bazie moves = 1 i nowy termin", async ({
    page,
  }, info) => {
    const { blokId, wczoraj } = await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");

    const odrzuc = web.getByRole("button", { name: "Niezrobione: Matematyka", exact: true });
    await odrzuc.click();
    const okno = page.getByRole("dialog", { name: "Matematyka — niezrobione?" });
    await okno.getByRole("radiogroup", { name: "Propozycje terminu" }).getByRole("radio").first().click();
    await okno.getByRole("button", { name: /^Przenieś na / }).click();
    await expect(okno).toBeHidden();
    await expect(odrzuc).toBeHidden();

    // Blok jednorazowy: wiersz statusu przechodzi na datę nowego terminu, więc szukamy go po samym bloku
    await expect
      .poll(async () => {
        const { data } = await adminClient().from("block_statuses").select("moves").eq("block_id", blokId);
        return data ?? [];
      })
      .toEqual([{ moves: 1 }]);
    const { data: blok } = await adminClient().from("blocks").select("start_local").eq("id", blokId).single();
    expect(blok?.start_local).not.toBe(`${wczoraj}T10:00:00`);
    expect(blok!.start_local.slice(0, 10) >= dzisWarszawa()).toBe(true);
  });

  test("dwa bloki wczoraj → „Podsumuj dzień” → „Resztę oznacz jako zrobione” → „Zapisz (2)” → 2 zrobione w bazie", async ({
    page,
  }, info) => {
    const { userId, blokId, wczoraj } = await zalozPelneDzis(page, info.project.name);
    const fizyka = await zasiejBlok(userId, { title: "Fizyka", date: wczoraj, startMin: 480, durationMin: 60 });
    await page.reload();
    const web = page.getByTestId("web-dzis");

    await web.getByRole("button", { name: /^Podsumuj dzień\s*2$/ }).click();
    const okno = page.getByRole("dialog", { name: "Podsumuj dzień" });
    await okno.getByRole("button", { name: "Resztę oznacz jako zrobione" }).click();
    await okno.getByRole("button", { name: "Zapisz (2)" }).click();
    await expect(okno).toBeHidden();
    await expect(page.getByText("Zapisano podsumowanie: 2 zrobione", { exact: true })).toBeVisible();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("block_statuses")
          .select("status")
          .in("block_id", [blokId, fizyka])
          .eq("occurrence_date", wczoraj);
        return data ?? [];
      })
      .toEqual([{ status: "done" }, { status: "done" }]);
  });

  test("blok trwający teraz → rozwinięty wiersz z 2 zadaniami, odhaczone przekreślone, także po odświeżeniu", async ({
    page,
  }, info) => {
    const { userId } = await zalozPelneDzis(page, info.project.name);
    const dzis = dzisWarszawa();
    // Start 15 min temu, ale nie przed północą; koniec najpóźniej o północy (ostatnie 3 minuty doby
    // przeczekuje zalozKontoNawykow, więc blok trwa jeszcze co najmniej kilka minut)
    const startMin = Math.max(0, minutyWarszawa() - 15);
    const blokId = await zasiejBlok(userId, {
      title: "Fizyka",
      date: dzis,
      startMin,
      durationMin: Math.min(60, 1440 - startMin),
    });
    await zasiejZadanie(userId, blokId, dzis, "Zadania z fizyki");
    await zasiejZadanie(userId, blokId, dzis, "Notatki z wykładu");
    await page.reload();

    // Trwający blok jest w „Przebiegu dnia” rozwinięty na start
    const lista = page.getByTestId("web-dzis").getByRole("list", { name: "Plan dnia w kolejności godzin" });
    await expect(lista.getByRole("button", { name: /^Fizyka/ })).toHaveAttribute("aria-expanded", "true");
    await expect(lista.getByRole("button", { name: /^(Odhacz|Odznacz): (Zadania z fizyki|Notatki z wykładu)$/ })).toHaveCount(2);

    const zapis = poZapisie(page);
    await lista.getByRole("button", { name: "Odhacz: Zadania z fizyki", exact: true }).click();
    const odhaczone = lista.getByRole("button", { name: "Odznacz: Zadania z fizyki", exact: true });
    const tytul = lista.locator("li li", { hasText: "Zadania z fizyki" });
    await expect(odhaczone).toHaveAttribute("aria-pressed", "true");
    await expect(tytul).toHaveCSS("text-decoration-line", "line-through");
    await zapis;

    await page.reload();
    await expect(odhaczone).toHaveAttribute("aria-pressed", "true");
    await expect(tytul).toHaveCSS("text-decoration-line", "line-through");
    await expect(lista.getByRole("button", { name: "Odhacz: Notatki z wykładu", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("pole nawyku „Czytanie” w „04 · Nawyki” → odhaczony, licznik „1/1”, także po odświeżeniu", async ({
    page,
  }, info) => {
    const { userId } = await zalozPelneDzis(page, info.project.name);
    // DIAG: każda akcja serwera z wynikiem i stan bazy w kolejnych momentach
    const slad: string[] = [];
    const t0 = Date.now();
    const zapisz = (t: string) => slad.push(`${Date.now() - t0} ${t}`);
    const baza = async (kiedy: string) => {
      const { data } = await adminClient().from("habit_checks").select("date").eq("user_id", userId);
      zapisz(`baza ${kiedy}: ${JSON.stringify(data)}`);
    };
    page.on("request", (r) => {
      if (r.method() === "POST") zapisz(`POST ${r.url()} ${r.headers()["next-action"]?.slice(0, 10)} ${r.postData()?.slice(0, 120)}`);
    });
    page.on("response", async (o) => {
      if (o.request().method() !== "POST") return;
      const h = o.headers();
      zapisz(`odp ${o.status()} ${h["x-action-redirect"] ?? ""} ${h["x-action-revalidated"] ?? ""}`);
      const tekst = await o.text().catch((e) => `brak tresci ${e}`);
      zapisz(`tresc ${tekst.match(/\{"ok":[^}]*\}/)?.[0] ?? tekst.slice(0, 200)}`);
    });
    page.on("requestfailed", (r) => zapisz(`padlo ${r.method()} ${r.url().slice(0, 90)} ${r.failure()?.errorText}`));
    page.on("console", (m) => m.type() === "error" && zapisz(`konsola ${m.text().slice(0, 200)}`));
    page.on("pageerror", (e) => zapisz(`blad ${e.message.slice(0, 200)}`));
    const web = page.getByTestId("web-dzis");
    // Sekcja „04 · Nawyki”: nazwa regionu z etykiety, w niej licznik „dziś n/m”
    const nawyki = web.getByRole("region", { name: /· Nawyki · / });
    const czytanie = nawyki.getByRole("button", { name: /^(Odhacz|Odznacz): Czytanie$/ });
    await expect(czytanie).toHaveAttribute("aria-pressed", "false");
    await expect(nawyki).toHaveAccessibleName(/dziś 0\/1/);

    const zapis = poZapisie(page);
    await czytanie.click();
    await expect(czytanie).toHaveAttribute("aria-pressed", "true");
    await expect(nawyki).toHaveAccessibleName(/dziś 1\/1/);
    zapisz("klik widoczny");
    await zapis;
    await baza("po zapisie");
    zapisz(`przed reload aria=${await czytanie.getAttribute("aria-pressed")} toast=${await page.locator("[data-sonner-toast]").allInnerTexts()}`);

    await page.reload();
    await baza("po reload");
    const ok = await expect(czytanie).toHaveAttribute("aria-pressed", "true").then(() => true, () => false);
    await baza("koniec");
    console.log(`DIAG ${ok ? "OK" : "PADL"} ${userId}\n  ${(ok ? slad.slice(-12) : slad).join("\n  ")}`);
    expect(ok).toBe(true);
    await expect(nawyki).toHaveAccessibleName(/dziś 1\/1/);
  });

  test("„Dodaj blok” → okno → zapis → blok w „Przebiegu dnia” i w bazie", async ({
    page,
  }, info) => {
    const { userId } = await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");

    // Pierwszy to przycisk paska górnego; dziś bez bloków jest też „Dodaj blok” w belce „Wolny dzień”
    await web.getByRole("button", { name: "Dodaj blok", exact: true }).first().click();
    const okno = page.getByRole("dialog", { name: "Nowy blok" });
    await okno.getByLabel("Tytuł").fill("Algebra");
    await okno.getByRole("button", { name: "Dodaj blok" }).click();
    await expect(okno).toBeHidden();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("blocks")
          .select("duration_min")
          .eq("user_id", userId)
          .eq("title", "Algebra");
        return data ?? [];
      })
      .toEqual([{ duration_min: 60 }]);
    // Każdy dzisiejszy blok (w planie albo trwający) ma wiersz w „Przebiegu dnia”
    await expect(
      web.getByRole("list", { name: "Plan dnia w kolejności godzin" }).getByText("Algebra", { exact: true }),
    ).toBeVisible();
  });
});

test.describe("Dziś: menu i pierwsze kroki (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("ręczne odhaczenie kroku zostaje po odświeżeniu, ukryta lista znika", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await page.goto("/dzis");
    const web = page.getByTestId("web-dzis");
    // Zapis sprawdzamy w bazie: strona wysyła też inne POST-y, więc czekanie na odpowiedź
    // potrafiło złapać nie ten i odświeżenie ucinało zapis
    const profil = async () => {
      const { data } = await adminClient()
        .from("profiles")
        .select("first_steps, first_steps_hidden")
        .eq("user_id", userId)
        .single();
      return data;
    };
    const kroki = web.getByRole("region", { name: "Pierwsze kroki" });

    await kroki.getByRole("checkbox", { name: "Oznacz jako zrobione: Włącz powiadomienia" }).click();
    await expect.poll(async () => (await profil())?.first_steps).toEqual({ push: true });
    await page.reload();
    await expect(
      kroki.getByRole("checkbox", { name: "Odznacz: Włącz powiadomienia", exact: true }),
    ).toBeVisible();

    await kroki.getByRole("button", { name: "Ukryj", exact: true }).click();
    await expect(web.getByRole("status")).toContainText("jest ukryta");
    await expect.poll(async () => (await profil())?.first_steps_hidden).toBe(true);
    await page.reload();
    await expect(web.getByRole("region", { name: "Odczyt dnia" })).toBeVisible();
    await expect(kroki).toBeHidden();
  });

  test("Ctrl+Shift+K → „bieg 10 km jutro 18:00” → Enter → bieg w bazie", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await page.goto("/dzis");
    await expect(
      page.getByTestId("web-dzis").getByRole("region", { name: "Odczyt dnia" }),
    ).toBeVisible();
    const okno = page.getByRole("dialog", { name: "Szybkie dodawanie" });
    // Skrót działa dopiero po hydratacji, a nagłówek widać już z HTML serwera
    await expect(async () => {
      await page.keyboard.press("Control+Shift+K");
      await expect(okno).toBeVisible({ timeout: 1000 });
    }).toPass();
    await okno.getByLabel("Co chcesz dodać?").fill("bieg 10 km jutro 18:00");
    await expect(okno.getByTestId("rozumiem")).toContainText("10 km");
    await okno.getByLabel("Co chcesz dodać?").press("Enter");
    await expect(okno).toBeHidden();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("sport_sessions")
          .select("type, start_local")
          .eq("user_id", userId);
        return data ?? [];
      })
      .toEqual([
        { type: "run", start_local: `${przesunDate(dzisWarszawa(), 1)}T18:00:00` },
      ]);
  });
});
