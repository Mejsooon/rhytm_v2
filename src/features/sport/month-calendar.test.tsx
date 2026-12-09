import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MonthCalendar } from "./month-calendar";
import { daneSportu } from "./sport-test-data";

function wyrenderuj(zmiany: Partial<Parameters<typeof MonthCalendar>[0]> = {}) {
  const dane = daneSportu();
  const wlasciwosci = {
    data: dane,
    items: dane.items,
    nowMin: 600,
    recordKeys: new Set<string>(),
    selectedKey: null,
    onSelect: vi.fn(),
    onEdit: vi.fn(),
    onResult: vi.fn(),
    onStartGym: vi.fn(),
    onReschedule: vi.fn(),
    onSkip: vi.fn(),
    onRestore: vi.fn(),
    onDelete: vi.fn(),
    ...zmiany,
  };
  render(<MonthCalendar {...wlasciwosci} />);
  return wlasciwosci;
}

describe("MonthCalendar", () => {
  it("nagłówek dni wg początku tygodnia, kolumna „Tydzień” i legenda", () => {
    wyrenderuj();
    for (const d of ["pon.", "niedz.", "Tydzień", "zrobiony", "zaplanowany", "pominięty", "Kolumna „Tydzień” sumuje kilometry biegu."]) {
      expect(screen.getByText(d)).toBeInTheDocument();
    }
  });

  it("„Tydzień”: numer, km zrobionych biegów, podpis; bieżący z planem, przyszły „nic w planie”", () => {
    wyrenderuj();
    const miniony = screen.getByTestId("tydzien-2026-11-09");
    expect(miniony).toHaveTextContent("tydz. 46");
    expect(miniony).toHaveTextContent("18,4 km");
    expect(miniony).toHaveTextContent("3 treningi");
    const biezacy = screen.getByTestId("tydzien-2026-11-16");
    expect(biezacy).toHaveTextContent("0,0 km");
    expect(biezacy).toHaveTextContent("2 w planie");
    expect(biezacy.className).toContain("#f6faf7");
    const przyszly = screen.getByTestId("tydzien-2026-11-30");
    expect(przyszly).toHaveTextContent("—");
    expect(przyszly).toHaveTextContent("nic w planie");
  });

  it("chipy: zrobiony w kolorze sportu, plan przerywany, pominięty przekreślony, trwający z pierścieniem", () => {
    const dane = daneSportu();
    dane.items[0] = { ...dane.items[0], planned: true, skippedAt: "2026-11-06T10:00:00Z" };
    wyrenderuj({ data: dane, items: dane.items, nowMin: 16 * 60 + 20 });
    expect(screen.getByRole("button", { name: "Długi bieg, nd 15.11" }).style.background).toBe("rgb(255, 241, 232)");
    expect(screen.getByRole("button", { name: "Push, czw 19.11" })).toHaveClass("border-dashed", "bg-white");
    expect(screen.getByRole("button", { name: "Pull, pt 06.11" })).toHaveClass("line-through");
    expect(screen.getByRole("button", { name: "Spokojny, wt 17.11" }).className).toContain("shadow-[0_0_0_1.5px_#3f7350]");
  });

  it("dni spoza miesiąca bez wpisów; dziś w czarnym kółku", () => {
    wyrenderuj();
    expect(within(screen.getByTestId("dzien-2026-10-26")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("dzien-2026-11-17")).getByText("17")).toHaveClass("bg-[#18181b]");
  });

  it("klik w trening wybiera jego klucz, ponowny zamyka", async () => {
    const w = wyrenderuj({ selectedKey: "s:a1000000-0000-4000-8000-000000000015" });
    const chip = screen.getByRole("button", { name: "Długi bieg, nd 15.11" });
    expect(chip).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(chip);
    expect(w.onSelect).toHaveBeenCalledWith(null);
  });

  it("dymek: pon.–pt. w prawo i w dół, sob.–niedz. w lewo, od 4. tygodnia w górę", () => {
    wyrenderuj({ selectedKey: "s:a1000000-0000-4000-8000-000000000006" });
    const piatek = screen.getByRole("dialog", { name: "Pull" });
    expect(piatek.style.left).toBe("calc(100% - 6px)");
    expect(piatek.style.top).toBe("6px");
  });

  it("dymek w niedzielę 5. tygodnia otwiera się w lewo i w górę", () => {
    wyrenderuj({ selectedKey: "s:a1000000-0000-4000-8000-000000000029" });
    const dymek = screen.getByRole("dialog", { name: "Spokojny" });
    expect(dymek.style.right).toBe("calc(100% - 6px)");
    expect(dymek.style.bottom).toBe("6px");
  });

  it("Esc i klik poza kalendarzem zamykają dymek", async () => {
    const w = wyrenderuj({ selectedKey: "s:a1000000-0000-4000-8000-000000000015" });
    await userEvent.keyboard("{Escape}");
    expect(w.onSelect).toHaveBeenCalledWith(null);
    vi.mocked(w.onSelect).mockClear();
    await userEvent.click(document.body);
    expect(w.onSelect).toHaveBeenCalledWith(null);
  });
});
