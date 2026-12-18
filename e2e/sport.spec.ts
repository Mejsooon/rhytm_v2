import { expect, test } from "./helpers/test";

import { adminClient } from "./helpers/konto";
import { czekajNaSiatke, kliknijSlot, WTOREK } from "./helpers/kalendarz";
import { dzisWarszawa, przesunDate, zalozKontoNawykow } from "./helpers/nawyki";
import { dzienTygodnia, etykietaDnia, zasiejSzablon } from "./helpers/sport";

// Sport pracuje na „dziś” w strefie profilu (Europe/Warsaw): wystąpienia szablonów liczą się od dziś,
// a nowy bieg z przycisku ma dzisiejszą datę. Dane zasiewamy więc względem prawdziwego dziś.
// Treningi „na dziś” zaczynają się o 00:00: o każdej porze trwają albo czekają na potwierdzenie, więc mają te same przyciski.
// Konta testowe nie mają kategorii, więc podgląd w kalendarzu głównym jest widoczny (brak kategorii „Sport”).

test.describe("sport (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("planowanie siłowni: okno z menu zapisuje trening na jutro, bez otwierania dziennika", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Zaplanuj trening/ }).click();
    // Kroki: co → który → kiedy (jutro jest domyślnie)
    const okno = page.getByRole("dialog");
    await okno.getByRole("radio", { name: /^Siłownia/ }).click();
    await okno.getByRole("radio", { name: /^Bez szablonu/ }).click();
    await okno.getByRole("textbox", { name: "Od", exact: true }).fill("17:30");
    await okno.getByRole("textbox", { name: "Do", exact: true }).fill("19:00");
    await okno.getByRole("button", { name: /^Zaplanuj na/ }).click();
    await expect(okno).toBeHidden();
    await expect(page).toHaveURL(/\/sport/);

    const { data } = await adminClient()
      .from("sport_sessions")
      .select("start_local, end_local, completed")
      .eq("user_id", userId)
      .eq("type", "gym");
    expect(data).toHaveLength(1);
    expect(data![0].start_local.slice(0, 10)).toBe(przesunDate(dzisWarszawa(), 1));
    expect(Date.parse(data![0].end_local!) - Date.parse(data![0].start_local)).toBe(90 * 60_000);
    expect(data![0].completed).toBe(false);
  });

  test("plan siłowni z menu → niezrobiony z powodem → przeniesienie na jutro → Cofnij", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const dzis = dzisWarszawa();
    const sesja = async () =>
      (
        await adminClient()
          .from("sport_sessions")
          .select("start_local, end_local, skipped_at, skip_reason, completed, draft")
          .eq("user_id", userId)
          .single()
      ).data!;
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Zaplanuj trening/ }).click();
    const plan = page.getByRole("dialog");
    await plan.getByRole("radio", { name: /^Siłownia/ }).click();
    await plan.getByRole("radio", { name: /^Bez szablonu/ }).click();
    await plan.getByRole("radiogroup", { name: "Dzień" }).getByRole("radio").first().click();
    await plan.getByRole("textbox", { name: "Od", exact: true }).fill("00:00");
    await plan.getByRole("textbox", { name: "Do", exact: true }).fill("01:30");
    await plan.getByRole("button", { name: /^Zaplanuj na/ }).click();
    await expect(plan).toBeHidden();

    // Karta „Teraz” → okno z powodem
    const kafelek = web.getByRole("list", { name: "Treningi w tym tygodniu" }).getByRole("button", { name: /^Trening siłowy/ });
    await expect(kafelek).toHaveCount(1);
    await web.getByRole("region", { name: "Teraz", exact: true }).getByRole("button", { name: "Oznacz jako niezrobiony" }).click();
    const pytanie = page.getByRole("dialog", { name: /niezrobiony\?$/ });
    await pytanie.getByRole("radio", { name: /^Zostaw jako niezrobiony/ }).click();
    await pytanie.getByRole("radio", { name: "Brak czasu" }).click();
    await pytanie.getByRole("button", { name: "Zostaw jako niezrobiony" }).click();
    await expect(pytanie).toBeHidden();
    await expect(kafelek).toHaveAccessibleName(/niezrobiony$/);
    const niezrobiony = await sesja();
    expect(niezrobiony).toMatchObject({ start_local: `${dzis}T00:00:00`, skip_reason: "no_time", completed: false, draft: false });
    expect(niezrobiony.skipped_at).not.toBeNull();

    // Kafelek → „Przenieś na inny dzień” (domyślnie najbliższy wolny, czyli jutro)
    await kafelek.click();
    await page.getByRole("dialog", { name: "Trening siłowy", exact: true }).getByRole("button", { name: "Przenieś na inny dzień" }).click();
    const przenies = page.getByRole("dialog", { name: /^Przenieś „Trening siłowy”/ });
    await przenies.getByRole("button", { name: /^Przenieś na / }).click();
    await expect(przenies).toBeHidden();
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: "„Trening siłowy” przeniesiony na" });
    await expect(toast).toBeVisible();
    expect(await sesja()).toMatchObject({
      start_local: `${przesunDate(dzis, 1)}T00:00:00`,
      end_local: `${przesunDate(dzis, 1)}T01:30:00`,
      skipped_at: null,
      skip_reason: null,
    });

    // „Cofnij” oddaje dzień i powód sprzed przeniesienia
    await toast.getByRole("button", { name: "Cofnij" }).click();
    await expect.poll(sesja).toEqual(niezrobiony);
    await expect(kafelek).toHaveAccessibleName(/niezrobiony$/);
  });

  test("zaplanowany bieg → „Zapisz wynik” z samopoczuciem → zrobiony bieg w bazie", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const dzis = dzisWarszawa();
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Zaplanuj trening/ }).click();
    const plan = page.getByRole("dialog");
    await plan.getByRole("radio", { name: /^Bieg/ }).click();
    await plan.getByRole("textbox", { name: "Dystans" }).fill("10");
    await plan.getByRole("textbox", { name: "Tempo" }).fill("6:00");
    await expect(plan.getByTestId("estimated-time")).toHaveText("1 h");
    await plan.getByRole("button", { name: "Dalej" }).click();
    await plan.getByRole("radiogroup", { name: "Dzień" }).getByRole("radio").first().click();
    await plan.getByRole("textbox", { name: "Od", exact: true }).fill("00:00");
    await plan.getByRole("button", { name: /^Zaplanuj na/ }).click();
    await expect(plan).toBeHidden();

    await web.getByRole("region", { name: "Teraz", exact: true }).getByRole("button", { name: "Zapisz wynik" }).click();
    const wynik = page.getByRole("dialog");
    // Wartości z planu są wpisane na start
    await expect(wynik.getByLabel("Dystans w kilometrach")).toHaveValue("10");
    await wynik.getByLabel("Czas biegu").fill("58:00");
    await expect(wynik.getByRole("table", { name: "Plan i wynik" })).toContainText("5:48 /km");
    await wynik.getByRole("button", { name: "Dalej" }).click();
    await wynik.getByRole("radio", { name: "6", exact: true }).click();
    await wynik.getByRole("radio", { name: "Dobrze" }).click();
    await wynik.getByRole("button", { name: "Zapisz wynik" }).click();
    await expect(wynik).toBeHidden();
    await expect(web.getByRole("region", { name: "Dziś zrobione" })).toContainText("5:48 /km");

    const { data } = await adminClient()
      .from("sport_sessions")
      .select("start_local, end_local, completed, runs(distance_km, duration_s, difficulty, feeling)")
      .eq("user_id", userId);
    expect(data).toEqual([
      {
        start_local: `${dzis}T00:00:00`,
        end_local: `${dzis}T00:58:00`,
        completed: true,
        runs: { distance_km: 10, duration_s: 3480, difficulty: 6, feeling: "good" },
      },
    ]);
  });

  test("„Zapisz bieg” 10 km w 58:00 → tempo 5:48 → bieg w kalendarzu Sportu i głównym, karta biegu na Dziś", async ({
    page,
  }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    const dzis = dzisWarszawa();
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Bieg/ }).click();
    const okno = page.getByRole("dialog");
    await okno.getByRole("textbox", { name: "Dystans" }).fill("10");
    await okno.getByRole("textbox", { name: "Czas" }).fill("58:00");
    await expect(okno.getByTestId("tempo")).toHaveText("5:48 /km");
    await okno.getByRole("button", { name: "Dalej" }).click();
    await okno.getByRole("button", { name: "Dalej" }).click();
    await okno.getByRole("radio", { name: "5", exact: true }).click();
    await okno.getByRole("button", { name: "Zapisz bieg" }).click();
    await expect(okno).toBeHidden();

    // Kalendarz Sportu: wykonany bieg w dzisiejszej komórce
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(
      web.getByTestId("kalendarz-sportu").getByRole("button", { name: `Spokojny, ${etykietaDnia(dzis)}, zrobiony` }),
    ).toBeVisible();

    // Kalendarz główny: dymek treningu prowadzi do dymku biegu na /sport
    await page.goto(`/kalendarz?widok=tydzien&data=${dzis}`);
    await czekajNaSiatke(page);
    const podglad = page.getByRole("link", { name: /Spokojny/ });
    await expect(podglad).toBeVisible();
    await expect(podglad).toHaveAttribute(
      "href",
      new RegExp(`^/sport\\?miesiac=${dzis.slice(0, 7)}&wybrany=s:`),
    );
    await podglad.click();
    await page.getByRole("dialog", { name: "Trening Spokojny" }).getByRole("link", { name: "Przejdź do treningu" }).click();
    await expect(page).toHaveURL(/\/sport\?miesiac=/);
    await expect(page.getByRole("dialog", { name: "Spokojny", exact: true })).toBeVisible();

    // Dziś: karta „Bieg · tydz.” liczy dzisiejszy bieg
    await page.goto("/dzis");
    await expect(
      page.getByTestId("web-dzis").getByRole("region", { name: "Odczyt dnia" }),
    ).toContainText("+10 km dziś");
  });

  test("szablon „Push” → plan w kalendarzu → wpis z seriami → Zapisz trening → podsumowanie → drugi wpis z „Poprzednio” i Anuluj", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const dzis = dzisWarszawa();
    // Drugi wpis musi być innym wystąpieniem (jedna sesja na szablon i dzień), więc szablon ma też jutro
    const jutro = przesunDate(dzis, 1);
    await zasiejSzablon(userId, {
      name: "Push",
      weekdays: [dzienTygodnia(dzis), dzienTygodnia(jutro)],
      startTime: "18:00",
      cwiczenia: [
        { name: "Wyciskanie", sets: 2, reps: "8–10" },
        { name: "Pompki", sets: 1, reps: "12" },
      ],
    });

    // Plan z szablonu w kalendarzu głównym (przerywana ramka)
    await page.goto(`/kalendarz?widok=tydzien&data=${dzis}`);
    await expect(
      page.getByRole("link", { name: /Push/ }).first(),
    ).toHaveAttribute("data-planned", "true");

    await page.goto("/sport");
    const web = page.getByTestId("web-sport");
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await web.getByTestId("kalendarz-sportu").getByRole("button", { name: `Push, ${etykietaDnia(dzis)}` }).click();
    // Po 18:00 dzisiejszy trening trwa albo czeka na potwierdzenie i przycisk nazywa się inaczej
    await page.getByRole("dialog", { name: "Push" }).getByRole("button", { name: /Zacznij trening|Zapisz wynik/ }).click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    const sesjaId = page.url().split("/").pop() ?? "";

    const trening = page.getByTestId("gym");
    // Serie z szablonu są puste (bez historii podpowiedź powtórzeń z „8–10”)
    const kg1 = trening.getByLabel("Wyciskanie, seria 1, ciężar");
    const kg2 = trening.getByLabel("Wyciskanie, seria 2, ciężar");
    const powt1 = trening.getByLabel("Wyciskanie, seria 1, powtórzenia");
    const powt2 = trening.getByLabel("Wyciskanie, seria 2, powtórzenia");
    await expect(kg1).toHaveValue("");
    await expect(powt1).toHaveValue("");
    await expect(powt1).toHaveAttribute("placeholder", "8");

    await kg1.fill("60");
    await kg1.press("Enter");
    await powt1.fill("8");
    await powt1.press("Enter");
    await kg2.fill("62,5");
    await kg2.press("Enter");
    await powt2.fill("8");
    await powt2.press("Enter");
    const odczyt = trening.getByRole("region", { name: "Odczyt treningu" });
    await expect(odczyt.getByRole("group", { name: "Serie wpisane" })).toContainText("2/3");
    await expect(odczyt.getByRole("group", { name: "Objętość" })).toContainText("980");

    // Serie zapisują się w tle już podczas wpisywania, a wpis jest szkicem do „Zapisz trening”
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("gym_sets")
          .select("weight_kg, done")
          .eq("session_id", sesjaId)
          .eq("done", true);
        return (data ?? []).map((s) => Number(s.weight_kg)).sort();
      })
      .toEqual([60, 62.5]);

    await trening.getByRole("button", { name: "Zapisz trening" }).click();
    const okno = page.getByRole("dialog", { name: "Zapisać trening?" });
    await expect(okno).toContainText("Puste serie (1) nie zostaną zapisane.");
    await okno.getByRole("radio", { name: "7", exact: true }).click();
    await okno.getByRole("button", { name: "Zapisz trening" }).click();

    // Ten sam adres pokazuje podsumowanie, a w bazie trening zamyka dzisiejszy dzień planu
    const podsumowanie = page.getByTestId("gym-summary");
    await expect(podsumowanie.getByRole("row", { name: /Wyciskanie/ })).toContainText("62,5 × 8");
    await expect(page).toHaveURL(new RegExp(`/sport/trening/${sesjaId}$`));
    const { data: zapisany } = await adminClient()
      .from("sport_sessions")
      .select("start_local, completed, draft, template_date, gym_sets(id)")
      .eq("id", sesjaId)
      .single();
    expect(zapisany).toMatchObject({ start_local: `${dzis}T18:00:00`, completed: true, draft: false, template_date: dzis });
    expect(zapisany!.gym_sets).toHaveLength(2);

    // Drugi wpis: jutrzejsze wystąpienie z kalendarza Sportu (jutro może być w następnym miesiącu)
    await page.goto(`/sport?miesiac=${jutro.slice(0, 7)}`);
    await page.getByTestId("web-sport").getByRole("radio", { name: "Kalendarz" }).click();
    await page.getByTestId("kalendarz-sportu").getByRole("button", { name: `Push, ${etykietaDnia(jutro)}` }).click();
    await page.getByRole("dialog", { name: "Push" }).getByRole("button", { name: "Zacznij trening" }).click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    expect(page.url().split("/").pop()).not.toBe(sesjaId);
    // Next trzyma poprzednią trasę treningu ukrytą w DOM — bierzemy tylko widoczny ekran
    const drugi = page.getByTestId("gym").filter({ visible: true });
    // Puste serie, a „Poprzednio” z pierwszego treningu; klik kopiuje wynik
    await expect(drugi.getByLabel("Wyciskanie, seria 1, ciężar")).toHaveValue("");
    await expect(drugi.getByRole("button", { name: /Wpisz poprzedni wynik 62,5 × 8/ })).toBeVisible();
    await drugi.getByRole("button", { name: /Wpisz poprzedni wynik 60 × 8/ }).click();
    await expect(drugi.getByLabel("Wyciskanie, seria 1, ciężar")).toHaveValue("60");

    // „Anuluj” odrzuca szkic, a pierwszy trening zostaje
    await drugi.getByRole("button", { name: "Anuluj" }).click();
    await page.getByRole("alertdialog", { name: "Odrzucić trening?" }).getByRole("button", { name: "Odrzuć trening" }).click();
    await expect(page).toHaveURL(/\/sport\?miesiac=\d{4}-\d{2}$/);
    const { data: sesje } = await adminClient().from("sport_sessions").select("id").eq("user_id", userId);
    expect(sesje).toEqual([{ id: sesjaId }]);
  });

  test("„Dodaj trening” z szablonu trafia w plan przeniesiony na dziś, bez drugiego treningu", async ({ page }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const admin = adminClient();
    const dzis = dzisWarszawa();
    const wczoraj = przesunDate(dzis, -1);
    // Szablon bez dni: jedynym treningiem jest plan z wczoraj przeniesiony na dziś
    const { id: szablonId, cwiczenia } = await zasiejSzablon(userId, {
      name: "Push",
      weekdays: [],
      cwiczenia: [{ name: "Wyciskanie", sets: 2, reps: "8" }],
    });
    const { data: plan, error } = await admin
      .from("sport_sessions")
      .insert({
        user_id: userId,
        type: "gym",
        title: "Push",
        start_local: `${dzis}T00:00:00`,
        end_local: `${dzis}T01:30:00`,
        template_id: szablonId,
        template_date: wczoraj,
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    const { error: bladSerii } = await admin.from("gym_sets").insert(
      [1, 2].map((nr) => ({ user_id: userId, session_id: plan!.id, exercise_id: cwiczenia["Wyciskanie"], exercise_position: 1, set_no: nr })),
    );
    expect(bladSerii).toBeNull();

    await page.goto("/sport");
    await page.getByTestId("web-sport").getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: "Push", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/sport/trening/${plan!.id}$`));

    const trening = page.getByTestId("gym");
    await trening.getByLabel("Wyciskanie, seria 1, ciężar").fill("60");
    await trening.getByLabel("Wyciskanie, seria 1, powtórzenia").fill("8");
    await trening.getByRole("button", { name: "Zapisz trening" }).click();
    const zapis = page.getByRole("dialog", { name: "Zapisać trening?" });
    await zapis.getByRole("radio", { name: "7", exact: true }).click();
    await zapis.getByRole("button", { name: "Zapisz trening" }).click();
    await expect(page.getByTestId("gym-summary")).toBeVisible();

    const { data: sesje } = await admin
      .from("sport_sessions")
      .select("id, completed, draft, template_date")
      .eq("template_id", szablonId);
    expect(sesje).toEqual([{ id: plan!.id, completed: true, draft: false, template_date: wczoraj }]);
  });

  test("„Usuń trening” z planu → wystąpienie szablonu znika, także po odświeżeniu", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const jutro = przesunDate(dzisWarszawa(), 1);
    const { id: szablonId } = await zasiejSzablon(userId, {
      name: "Push",
      weekdays: [dzienTygodnia(jutro)],
      cwiczenia: [{ name: "Wyciskanie", sets: 3, reps: "8" }],
    });

    await page.goto(`/sport?miesiac=${jutro.slice(0, 7)}`);
    const web = page.getByTestId("web-sport");
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    const plan = web.getByTestId("kalendarz-sportu").getByRole("button", { name: `Push, ${etykietaDnia(jutro)}` });
    await plan.click();
    await page.getByRole("dialog", { name: "Push" }).getByRole("button", { name: "Edytuj" }).click();
    await page.getByRole("button", { name: "Usuń trening" }).click();
    await expect(plan).toBeHidden();

    // Usunięcie czeka 6 s na „Cofnij”, potem jest zapisane i po odświeżeniu wystąpienie nie wraca
    await expect
      .poll(
        async () => {
          const { data } = await adminClient()
            .from("template_skips")
            .select("date")
            .eq("template_id", szablonId);
          return (data ?? []).map((s) => s.date);
        },
        { timeout: 15_000 },
      )
      .toEqual([jutro]);
    await page.reload();
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(web.getByTestId("kalendarz-sportu")).toBeVisible();
    await expect(plan).toBeHidden();
  });

  test("„Nowy wpis” w kalendarzu → przyszły Bieg i Siłownia otwierają planowanie, a w minionym dniu wpis", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const tydzien = `/kalendarz?widok=tydzien&data=${WTOREK}`;
    await page.goto(tydzien);

    // Slot 10:00 we wtorek
    await kliknijSlot(page, WTOREK, 600);
    await page
      .getByRole("dialog", { name: "Nowy wpis" })
      .getByRole("link", { name: /Bieg/ })
      .click();
    await expect(page).toHaveURL(/\/sport\?miesiac=/);
    // Przyszły termin: od razu „Jaki bieg?” w planowaniu, z godziną ze slotu
    const okno = page.getByRole("dialog");
    await okno.getByRole("button", { name: "Dalej" }).click();
    await expect(okno.getByRole("textbox", { name: "Od", exact: true })).toHaveValue("10:00");
    await okno.getByRole("button", { name: "Anuluj" }).click();

    // Tydzień naprzód i wstecz od dziś: pierwszy slot jest zawsze w przyszłości, drugi zawsze miniony
    const silowniaZeSlotu = async (dzien: string) => {
      await page.goto(`/kalendarz?widok=tydzien&data=${dzien}`);
      await kliknijSlot(page, dzien, 600);
      await page
        .getByRole("dialog", { name: "Nowy wpis" })
        .getByRole("link", { name: /Siłownia/ })
        .click();
    };
    await silowniaZeSlotu(przesunDate(dzisWarszawa(), 7));
    const plan = page.getByRole("dialog");
    await plan.getByRole("radio", { name: /^Bez szablonu/ }).click();
    await expect(plan.getByRole("textbox", { name: "Od", exact: true })).toHaveValue("10:00");
    await expect(page).toHaveURL(/\/sport\?miesiac=/);
    const { count } = await adminClient()
      .from("sport_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    expect(count).toBe(0);

    await silowniaZeSlotu(przesunDate(dzisWarszawa(), -7));
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    await expect(
      page
        .getByTestId("gym")
        .getByRole("heading", { name: "Trening siłowy", level: 1 }),
    ).toBeVisible();
  });
});
