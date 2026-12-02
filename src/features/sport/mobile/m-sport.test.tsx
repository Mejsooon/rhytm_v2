import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SportItem } from "../model";
import { bieg, daneSportu } from "../sport-test-data";
import { MSport } from "./m-sport";

const dane = daneSportu();
const tenis: SportItem = bieg("a1000000-0000-4000-8000-000000000013", "2026-11-13", {
  kind: "other",
  title: "Tenis",
  runKind: null,
  color: "#65a30d",
});
const wszystko = [...dane.items, tenis];

const fn = {
  onAdd: vi.fn(),
  onOpen: vi.fn(),
  onStart: vi.fn(),
  onSkip: vi.fn(),
  onDelete: vi.fn(),
  onReschedule: vi.fn(),
  onSelected: vi.fn(),
  onStartEmpty: vi.fn(),
  onNewRun: vi.fn(),
  onNewActivity: vi.fn(),
};

function pokaz(items: SportItem[] = wszystko, d = dane, selectedKey: string | null = null) {
  return render(<MSport data={d} items={items} selectedKey={selectedKey} {...fn} />);
}

const region = (nazwa: string) => screen.getByRole("region", { name: nazwa });

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("MSport — lista (MNSport)", () => {
  it("nagłówek z liczbami miesiąca, kalendarz i „Dodaj trening”", async () => {
    pokaz();
    expect(screen.getByRole("heading", { level: 1, name: "Sport" })).toBeInTheDocument();
    expect(screen.getByText("Listopad: 26,4 km · 2 siłownie · 1 inny")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dodaj trening" }));
    expect(fn.onAdd).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("radio", { name: "Przegląd" })).not.toBeInTheDocument();
  });

  it("czipy z licznikami filtrują listy", async () => {
    pokaz();
    const czipy = screen.getByRole("group", { name: "Rodzaj treningu" });
    expect(within(czipy).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Wszystkie8",
      "Bieg4",
      "Siłownia3",
      "Inny sport1",
      "Zaplanowane2",
    ]);
    await userEvent.click(within(czipy).getByRole("button", { name: /Inny sport/ }));
    expect(within(region("Listopad")).getByText("Tenis")).toBeInTheDocument();
    expect(within(region("Listopad")).queryByText("Interwały")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Zaplanowane" })).not.toBeInTheDocument();
    await userEvent.click(within(czipy).getByRole("button", { name: /Zaplanowane/ }));
    expect(screen.queryByRole("region", { name: "Listopad" })).not.toBeInTheDocument();
    expect(within(region("Zaplanowane")).getAllByRole("button", { name: /^Akcje/ })).toHaveLength(2);
  });

  it("karta „Następny trening”: najbliższy plan i trzy akcje", async () => {
    pokaz();
    const karta = region("Następny trening");
    expect(within(karta).getByText("Spokojny")).toBeInTheDocument();
    expect(within(karta).getByText("dziś · 16:00 · 10,0 km")).toBeInTheDocument();
    await userEvent.click(within(karta).getByRole("button", { name: "Rozpocznij" }));
    await userEvent.click(within(karta).getByRole("button", { name: "Zmień termin" }));
    await userEvent.click(within(karta).getByRole("button", { name: "Pomiń" }));
    for (const f of [fn.onStart, fn.onReschedule, fn.onSkip]) expect(f).toHaveBeenCalledWith(expect.objectContaining({ title: "Spokojny", planned: true }));
  });

  it("„Cel tygodnia” z paskami biegu i treningów", () => {
    pokaz();
    const cel = region("Cel tygodnia");
    expect(within(cel).getByText("16–22 lis")).toBeInTheDocument();
    expect(within(cel).getByRole("progressbar", { name: "Bieg" })).toBeInTheDocument();
    expect(within(cel).getByRole("progressbar", { name: "Treningi" })).toBeInTheDocument();
  });

  it("rekordy miesiąca; „Wszystkie” zostawia treningi z rekordem", async () => {
    pokaz();
    const rekordy = region("Rekordy listopada");
    expect(within(rekordy).getByRole("link", { name: /Wyciskanie na ławce · 1RM/ })).toHaveAttribute("href", expect.stringContaining("/sport/cwiczenia/"));
    await userEvent.click(within(rekordy).getByRole("button", { name: "Wszystkie" }));
    expect(screen.queryByRole("region", { name: "Zaplanowane" })).not.toBeInTheDocument();
    expect(within(region("Listopad")).getAllByText("rekord").length).toBeGreaterThan(0);
    expect(within(region("Listopad")).queryByText("Tenis")).not.toBeInTheDocument();
  });

  it("„⋯” planu: Termin / Pomiń / Usuń; wykonany ma tylko Usuń; wiersz otwiera trening", async () => {
    pokaz();
    const plan = region("Zaplanowane");
    const push = within(plan).getByRole("button", { name: "Akcje: Push" });
    expect(push).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(push);
    expect(push).toHaveAttribute("aria-expanded", "true");
    expect(within(plan).getByRole("button", { name: "Termin" })).toBeInTheDocument();
    await userEvent.click(within(plan).getByRole("button", { name: "Pomiń" }));
    expect(fn.onSkip).toHaveBeenCalledWith(expect.objectContaining({ key: expect.stringMatching(/^t:/) }));
    expect(within(plan).queryByRole("button", { name: "Termin" })).not.toBeInTheDocument();

    const miesiac = region("Listopad");
    await userEvent.click(within(miesiac).getByRole("button", { name: "Akcje: Interwały" }));
    expect(within(miesiac).queryByRole("button", { name: "Pomiń" })).not.toBeInTheDocument();
    await userEvent.click(within(miesiac).getByRole("button", { name: "Usuń" }));
    expect(fn.onDelete).toHaveBeenCalledWith(expect.objectContaining({ title: "Interwały" }));

    await userEvent.click(within(miesiac).getByRole("button", { name: /^Tenis/ }));
    expect(fn.onOpen).toHaveBeenCalledWith(tenis);
  });

  it("wiersze: plan biegu „plan 10,0 km” i status, nagłówek miesiąca z km i liczbą", () => {
    pokaz();
    expect(within(region("Zaplanowane")).getByText("plan 10,0 km")).toBeInTheDocument();
    expect(within(region("Zaplanowane")).getAllByText("zaplanowany")).toHaveLength(2);
    expect(within(region("Listopad")).getByText("26,4 km · 6 treningów")).toBeInTheDocument();
  });

  it("nowe konto: „Pierwszy trening?” i trzy wiersze", async () => {
    pokaz([], daneSportu({ items: [], recent: [], templates: [], setsHistory: [] }));
    expect(screen.getByText("Jeszcze bez treningów")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pierwszy trening?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Bieg/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Siłownia/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Inny sport/ }));
    expect(fn.onNewRun).toHaveBeenCalled();
    expect(fn.onStartEmpty).toHaveBeenCalled();
    expect(fn.onNewActivity).toHaveBeenCalled();
  });

  it("„Twój sport”: tylko pole dance, bez celu i rekordów", () => {
    const pole = (id: string, date: string, planned = false): SportItem =>
      bieg(id, date, { kind: "other", title: "Pole dance", runKind: null, planned, durationS: planned ? null : 3600, distanceKm: null });
    const items = [...dane.items, pole("a1000000-0000-4000-8000-000000000101", "2026-11-12"), pole("a1000000-0000-4000-8000-000000000102", "2026-11-19", true)];
    const d = {
      ...dane,
      profile: { ...dane.profile, tracked: { run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 } } },
    };
    pokaz(items, d);
    expect(screen.getByRole("heading", { level: 1, name: "Pole dance" })).toBeInTheDocument();
    expect(screen.getByText("Twój sport · 1 sesja w tym tyg.")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Rodzaj treningu" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Pole dance2"]);
    expect(screen.queryByRole("region", { name: "Cel tygodnia" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Rekordy/ })).not.toBeInTheDocument();
    expect(within(region("Listopad")).getByText("1 sesja · 1 h")).toBeInTheDocument();
    expect(within(region("Listopad")).queryByText("Interwały")).not.toBeInTheDocument();
  });

  it("?wybrany= na telefonie przekazuje trening raz", () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    const { rerender } = pokaz(wszystko, dane, tenis.key);
    rerender(<MSport data={dane} items={[...wszystko]} selectedKey={tenis.key} {...fn} />);
    expect(fn.onSelected).toHaveBeenCalledTimes(1);
    expect(fn.onSelected).toHaveBeenCalledWith(tenis);
  });
});

describe("MSport — kalendarz treningów (MNSportCalendar)", () => {
  async function kalendarz(d = dane, items = wszystko) {
    pokaz(items, d);
    await userEvent.click(screen.getByRole("button", { name: "Kalendarz treningów" }));
    return region("listopad 2026");
  }

  it("dziś zaznaczone; stuknięcie dnia pokazuje jego treningi; „+ Dodaj”; powrót", async () => {
    const siatka = await kalendarz();
    expect(screen.getByRole("heading", { level: 1, name: "Kalendarz treningów" })).toBeInTheDocument();
    expect(within(siatka).getByRole("link", { name: "Następny miesiąc" })).toHaveAttribute("href", "/sport?miesiac=2026-12");
    expect(region("Wtorek, 17 lis")).toBeInTheDocument();
    await userEvent.click(within(siatka).getByRole("button", { name: /^13 listopada/ }));
    await userEvent.click(within(region("Piątek, 13 lis")).getByRole("button", { name: /Tenis/ }));
    expect(fn.onOpen).toHaveBeenCalledWith(tenis);
    await userEvent.click(within(siatka).getByRole("button", { name: "14 listopada" }));
    expect(screen.getByText("Dzień odpoczynku.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ Dodaj" }));
    expect(fn.onAdd).toHaveBeenCalledWith("2026-11-14");
    await userEvent.click(screen.getByRole("button", { name: "Wróć do listy" }));
    expect(screen.getByRole("heading", { level: 1, name: "Sport" })).toBeInTheDocument();
  });

  it("powrót z innego miesiąca wraca też do bieżącego miesiąca (/sport)", async () => {
    pokaz(wszystko, { ...dane, month: "2026-12" });
    await userEvent.click(screen.getByRole("button", { name: "Kalendarz treningów" }));
    expect(screen.getByRole("link", { name: "Wróć do listy" })).toHaveAttribute("href", "/sport");
  });

  it("plan ma żółtą kropkę, pominięty czerwoną; legenda ze statusami", async () => {
    const pominiety = bieg("a1000000-0000-4000-8000-000000000016", "2026-11-16", { title: "Spokojny", planned: true });
    const siatka = await kalendarz(dane, [...wszystko, pominiety]);
    const kropka = (d: RegExp) => within(siatka).getByRole("button", { name: d }).querySelector("[data-plan]") as HTMLElement;
    expect(kropka(/^19 listopada/).style.background).toBe("rgb(252, 211, 77)");
    expect(kropka(/^16 listopada/).style.background).toBe("rgb(220, 38, 38)");
    for (const l of ["Bieg", "Siłownia", "Inny sport", "Pominięty", "Zaplanowany"]) expect(within(siatka).getByText(l)).toBeInTheDocument();
  });

  it("tydzień od niedzieli: pierwsza kolumna „nd”", async () => {
    const siatka = await kalendarz({ ...dane, profile: { ...dane.profile, weekStart: "sun" } });
    expect(within(siatka).getByTestId("m-naglowek-dni").firstElementChild).toHaveTextContent("nd");
  });
});
