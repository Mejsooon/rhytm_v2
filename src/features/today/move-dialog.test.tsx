import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Busy } from "./slots-model";
import type { TodayBlock } from "./status-model";
import { MoveDialog } from "./move-dialog";

// Wtorek 2026-11-17, 21:30 — blok z wieczoru do potwierdzenia
const DZIS = "2026-11-17";
const NAUKA: TodayBlock = {
  key: "b1:2026-11-17",
  blockId: "b1",
  origDate: DZIS,
  day: DZIS,
  startMin: 18 * 60 + 30,
  durationMin: 90,
  title: "Nauka do kolokwium",
  categoryId: "c1",
  tasksDone: 2,
  tasksTotal: 4,
  status: "pending",
  reason: null,
  moves: 0,
  movedAt: null,
  decidedAt: null,
};

// Śr 18.11: wolne 15:00–16:30, 17:30–19:00, 20:00–21:30; czw–pn zajęte 18:00–20:00 (ta sama pora nigdzie)
const h = (g: number, m = 0) => g * 60 + m;
const BUSY: Busy[] = [
  { day: "2026-11-18", startMin: h(7), endMin: h(15) },
  { day: "2026-11-18", startMin: h(16, 30), endMin: h(17, 30) },
  { day: "2026-11-18", startMin: h(19), endMin: h(20) },
  { day: "2026-11-18", startMin: h(21, 30), endMin: h(23) },
  ...["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23"].map((day) => ({
    day,
    startMin: h(18),
    endMin: h(20),
  })),
];

function okno(o: Partial<Parameters<typeof MoveDialog>[0]> = {}) {
  const p = {
    block: NAUKA,
    busy: BUSY,
    today: DZIS,
    nowMin: h(21, 30),
    clock: "24" as const,
    categoryName: "Studia",
    onLeave: vi.fn(() => Promise.resolve()),
    onMove: vi.fn(() => Promise.resolve()),
    onClose: vi.fn(),
    ...o,
  };
  render(<MoveDialog {...p} />);
  return p;
}

describe("MoveDialog", () => {
  it("tytuł, opis, domyślnie przeniesienie niezrobionych zadań na pierwszą propozycję", () => {
    const p = okno();
    const dlg = screen.getByRole("dialog", { name: "Nauka do kolokwium — niezrobione?" });
    expect(within(dlg).getByText("Dziś 18:30–20:00 · Studia · 2/4 zadań")).toBeInTheDocument();
    expect(dlg.className).toContain("w-[min(540px,calc(100vw-32px))]");
    expect(screen.getByRole("radio", { name: /Przenieś na inny termin/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Co przenieść?")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Tylko niezrobione zadania (2)" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Jutro, śr 18.11 · 15:00–16:30 pierwsze wolne 1 h 30 min" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: "Przenieś na śr 18.11, 15:00" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-18", startMin: h(15) }, "rest");
  });

  it("„Cały blok” przenosi całość", () => {
    const p = okno();
    fireEvent.click(screen.getByRole("radio", { name: "Cały blok" }));
    fireEvent.click(screen.getByRole("button", { name: "Przenieś na śr 18.11, 15:00" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-18", startMin: h(15) }, "all");
  });

  it("blok bez zadań: bez „Co przenieść?”, zapis całego bloku; opis bez zadań i z wczoraj", () => {
    const p = okno({ block: { ...NAUKA, day: "2026-11-16", tasksDone: 0, tasksTotal: 0 }, categoryName: null });
    expect(screen.getByText("Wczoraj 18:30–20:00")).toBeInTheDocument();
    expect(screen.queryByText("Co przenieść?")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Przenieś na śr 18.11, 15:00" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-18", startMin: h(15) }, "all");
  });

  it("zostaw z powodem; drugi klik powodu odznacza", () => {
    const p = okno();
    fireEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    expect(screen.getByText("Zostanie w historii i w statystykach jako niezrobiony.")).toBeInTheDocument();
    expect(screen.getByText("Powód (opcjonalnie)")).toBeInTheDocument();
    expect(screen.queryByText("Co przenieść?")).not.toBeInTheDocument();
    // Powody to ToggleGroup shadcn (radio w radiogroup), drugi klik odznacza
    const zmeczenie = within(screen.getByRole("radiogroup", { name: "Powód" })).getByRole("radio", { name: "Zmęczenie" });
    fireEvent.click(zmeczenie);
    expect(zmeczenie).toHaveAttribute("aria-checked", "true");
    const zapisz = screen.getByRole("button", { name: "Zostaw jako niezrobiony" });
    expect(zapisz).toHaveAttribute("data-slot", "button");
    expect(screen.getByRole("button", { name: "Anuluj" })).toHaveAttribute("data-slot", "button");
    fireEvent.click(zapisz);
    expect(p.onLeave).toHaveBeenLastCalledWith("tired");
    fireEvent.click(zmeczenie);
    expect(zmeczenie).toHaveAttribute("aria-checked", "false");
  });

  it("zostaw bez powodu → null", async () => {
    const p = okno();
    fireEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Zmęczenie" }));
    fireEvent.click(screen.getByRole("radio", { name: "Zmęczenie" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zostaw jako niezrobiony" }));
    });
    expect(p.onLeave).toHaveBeenCalledWith(null);
  });

  it("własny termin: dni, godzina startu, podpis i wolne w kalendarzu", () => {
    const p = okno();
    fireEvent.click(screen.getByRole("radio", { name: /Własny termin/ }));
    expect(screen.getByText("Wybierz dzień i godzinę startu.")).toBeInTheDocument();
    const dni = within(screen.getByRole("radiogroup", { name: "Dzień" })).getAllByRole("radio");
    expect(dni.map((d) => d.textContent)).toEqual([
      "dziś, wt 17.11",
      "jutro, śr 18.11",
      "czw 19.11",
      "pt 20.11",
      "sob 21.11",
      "nd 22.11",
    ]);
    expect(screen.getByRole("radio", { name: "jutro, śr 18.11" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Godzina startu" })).toHaveTextContent("15:00");
    expect(screen.getByText("do 16:30 · 1 h 30 min, tyle co blok")).toBeInTheDocument();
    // „Wolne w kalendarzu” siedzą w stopce dymku „Start”: 06–23, minuty co 15
    expect(screen.queryByRole("radiogroup", { name: "Wolne w kalendarzu" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Godzina startu" }));
    expect(screen.queryByRole("button", { name: "05" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ":05" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: ":45" })).toBeInTheDocument();
    const wolne = within(screen.getByRole("radiogroup", { name: "Wolne w kalendarzu" })).getAllByRole("radio");
    expect(wolne.map((w) => w.textContent)).toEqual(["15:00", "17:30", "20:00"]);
    expect(screen.getByRole("radio", { name: "15:00" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "20:00" }));
    expect(screen.queryByRole("radiogroup", { name: "Wolne w kalendarzu" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Godzina startu" })).toHaveTextContent("20:00");
    expect(screen.getByText("do 21:30 · 1 h 30 min, tyle co blok")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Przenieś na śr 18.11, 20:00" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-18", startMin: h(20) }, "rest");
  });

  it("initialOwn zaznacza własny termin z tym dniem i godziną", () => {
    okno({ initialOwn: { date: "2026-11-20", startMin: h(9) } });
    expect(screen.getByRole("radio", { name: /Własny termin/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "pt 20.11" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Godzina startu" })).toHaveTextContent("09:00");
    expect(screen.getByRole("button", { name: "Przenieś na pt 20.11, 09:00" })).toBeInTheDocument();
  });

  it("zapis zablokowany w trakcie onMove; dwa kliki w jednej klatce → jeden zapis", () => {
    const onMove = vi.fn(() => new Promise<void>(() => {}));
    okno({ onMove });
    const zapisz = screen.getByRole("button", { name: "Przenieś na śr 18.11, 15:00" });
    act(() => {
      zapisz.click();
      zapisz.click();
    });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(zapisz).toBeDisabled();
  });

  it("odrzucony zapis odblokowuje przycisk", async () => {
    let odrzuc: (e: Error) => void = () => {};
    const onLeave = vi.fn(() => new Promise<void>((_, r) => (odrzuc = r)));
    okno({ onLeave });
    fireEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    const zapisz = screen.getByRole("button", { name: "Zostaw jako niezrobiony" });
    fireEvent.click(zapisz);
    expect(zapisz).toBeDisabled();
    await act(async () => odrzuc(new Error("sieć")));
    expect(zapisz).toBeEnabled();
  });

  it("Anuluj zamyka", () => {
    const p = okno();
    fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(p.onClose).toHaveBeenCalled();
  });
});
