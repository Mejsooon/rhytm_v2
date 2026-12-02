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

const lista = () => screen.getByRole("region", { name: "Aktywności" });
const wiersz = (nazwa: RegExp) => within(lista()).getByRole("button", { name: nazwa });

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("MSport — przegląd", () => {
  it("nagłówek: km miesiąca, szablony, „+”, zakładki i filtry; bez starych kart", async () => {
    pokaz();
    expect(screen.getByText("Listopad · 26,4 km biegu")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Szablony treningów" })).toHaveAttribute("href", "/sport/szablony");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj aktywność" }));
    expect(fn.onAdd).toHaveBeenCalledWith(null);
    expect(screen.getByRole("radio", { name: "Przegląd" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Kalendarz" })).toBeInTheDocument();
    for (const f of ["Wszystko", "Bieg", "Siłownia", "Inne"]) {
      expect(screen.getByRole("button", { name: f })).toBeInTheDocument();
    }
    for (const stare of ["Bieganie", "Kilometry", "Ostatnie"]) {
      expect(screen.queryByRole("region", { name: stare })).not.toBeInTheDocument();
    }
  });

  it("filtr „Inne” zostawia inną aktywność i chowa biegi", async () => {
    pokaz();
    await userEvent.click(screen.getByRole("button", { name: "Inne" }));
    expect(wiersz(/Tenis/)).toBeInTheDocument();
    expect(within(lista()).queryByRole("button", { name: /Interwały/ })).not.toBeInTheDocument();
  });

  it("wiersz rozwija pola i akcję; plan bez sesji ma „Pomiń” i „Zmień termin”", async () => {
    pokaz();
    const w = wiersz(/Długi bieg/);
    expect(w).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(w);
    expect(w).toHaveAttribute("aria-expanded", "true");
    expect(within(lista()).getByText("Tempo")).toBeInTheDocument();
    expect(within(lista()).queryByRole("button", { name: "Zmień termin" })).not.toBeInTheDocument();
    await userEvent.click(within(lista()).getByRole("button", { name: "Edytuj bieg" }));
    expect(fn.onOpen).toHaveBeenCalledWith(expect.objectContaining({ title: "Długi bieg" }));

    await userEvent.click(wiersz(/Push.*plan/));
    expect(within(lista()).getByRole("button", { name: "Rozpocznij trening" })).toBeInTheDocument();
    await userEvent.click(within(lista()).getByRole("button", { name: "Zmień termin" }));
    expect(fn.onReschedule).toHaveBeenCalled();
    await userEvent.click(within(lista()).getByRole("button", { name: "Pomiń" }));
    expect(fn.onDelete).toHaveBeenCalled();
  });

  it("„Ten tydzień” pokazuje najbliższy plan z „Uzupełnij”", async () => {
    pokaz();
    const tydzien = screen.getByRole("region", { name: "Ten tydzień" });
    expect(within(tydzien).getByText("16–22 lis")).toBeInTheDocument();
    await userEvent.click(within(tydzien).getByRole("button", { name: "Uzupełnij" }));
    expect(fn.onOpen).toHaveBeenCalledWith(expect.objectContaining({ planned: true, kind: "run" }));
  });

  it("karta okresu i rekordy", async () => {
    pokaz();
    expect(screen.getByText("Listopad 2026")).toBeInTheDocument();
    expect(screen.getByTestId("m-suma-okresu")).toHaveTextContent("26,4");
    expect(within(screen.getByRole("region", { name: "Rekordy" })).getByText("Wyciskanie na ławce · 1RM")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Rok" }));
    expect(screen.getByText("2026")).toBeInTheDocument();
  });

  it("nowe konto: pusty stan z trzema przyciskami", async () => {
    pokaz([], daneSportu({ items: [], recent: [], templates: [], setsHistory: [] }));
    expect(screen.getByText("Zacznij od pierwszego treningu")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Rozpocznij trening na siłowni" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    await userEvent.click(screen.getByRole("button", { name: "Inny sport" }));
    expect(fn.onStartEmpty).toHaveBeenCalled();
    expect(fn.onNewRun).toHaveBeenCalled();
    expect(fn.onNewActivity).toHaveBeenCalled();
  });

  it("?wybrany= na telefonie przekazuje aktywność raz", () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    const { rerender } = pokaz(wszystko, dane, tenis.key);
    rerender(<MSport data={dane} items={[...wszystko]} selectedKey={tenis.key} {...fn} />);
    expect(fn.onSelected).toHaveBeenCalledTimes(1);
    expect(fn.onSelected).toHaveBeenCalledWith(tenis);
  });
});

describe("MSport — kalendarz", () => {
  async function kalendarz(d = dane) {
    pokaz(wszystko, d);
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    return screen.getByRole("region", { name: "Listopad 2026" });
  }

  it("domyślnie dziś; stuknięcie dnia pokazuje jego aktywności; pusty dzień", async () => {
    const siatka = await kalendarz();
    expect(screen.getByText("Kalendarz treningów")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "wt 17 listopada" })).toBeInTheDocument();
    await userEvent.click(within(siatka).getByRole("button", { name: /^13 listopada/ }));
    const dzien = screen.getByRole("region", { name: "pt 13 listopada" });
    await userEvent.click(within(dzien).getByRole("button", { name: /Tenis/ }));
    expect(fn.onOpen).toHaveBeenCalledWith(tenis);
    await userEvent.click(within(siatka).getByRole("button", { name: "14 listopada" }));
    expect(screen.getByText("Dzień odpoczynku.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ dodaj" }));
    expect(fn.onAdd).toHaveBeenCalledWith("2026-11-14");
  });

  it("plan ma pustą kropkę, wykonany pełną; legenda z nazwami", async () => {
    const siatka = await kalendarz();
    const kropki = (d: RegExp) => within(siatka).getByRole("button", { name: d }).querySelectorAll("[data-plan]");
    expect(kropki(/^19 listopada/)[0]).toHaveAttribute("data-plan", "true");
    expect(kropki(/^13 listopada/)[0]).toHaveAttribute("data-plan", "false");
    expect(within(siatka).getByText("Tenis")).toBeInTheDocument();
  });

  it("tydzień od niedzieli: pierwsza kolumna „nd”", async () => {
    const siatka = await kalendarz({ ...dane, profile: { ...dane.profile, weekStart: "sun" } });
    expect(within(siatka).getByTestId("m-naglowek-dni").firstElementChild).toHaveTextContent("nd");
  });
});

describe("MSport — legenda", () => {
  it("inna aktywność nazwana „Bieg” nie dubluje wpisu", async () => {
    pokaz([...dane.items, { ...tenis, title: "Bieg" }]);
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    expect(within(screen.getByRole("region", { name: "Listopad 2026" })).getAllByText("Bieg")).toHaveLength(1);
  });
});
