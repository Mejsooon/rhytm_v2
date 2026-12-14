import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Busy } from "./slots-model";
import type { TodayBlock } from "./status-model";
import { DaySummaryDialog } from "./day-summary-dialog";

// Wtorek 2026-11-17, 22:05 — wieczór z makiety: 4 bloki do potwierdzenia
const DZIS = "2026-11-17";
const h = (g: number, m = 0) => g * 60 + m;
const blok = (o: Partial<TodayBlock> & { blockId: string; title: string; startMin: number }): TodayBlock => ({
  key: `${o.blockId}:${DZIS}`,
  origDate: DZIS,
  day: DZIS,
  durationMin: 60,
  categoryId: null,
  tasksDone: 0,
  tasksTotal: 0,
  habitsDone: 0,
  habitsTotal: 0,
  status: "pending",
  reason: null,
  moves: 0,
  movedAt: null,
  decidedAt: null,
  ...o,
});
const WYKLAD = blok({ blockId: "w", title: "Wykład — Systemy operacyjne", startMin: h(13), durationMin: 90 });
const TRENING = blok({ blockId: "r", title: "Trening", startMin: h(16), tasksDone: 2, tasksTotal: 3 });
const NAUKA = blok({ blockId: "n", title: "Nauka do kolokwium", startMin: h(18, 30), durationMin: 90, tasksDone: 2, tasksTotal: 4 });
const CZYTANIE = blok({ blockId: "c", title: "Czytanie", startMin: h(21, 30), durationMin: 30, tasksDone: 0, tasksTotal: 1 });
// Zaplanowany blok nie trafia do listy
const JUTRO = blok({ blockId: "j", title: "Jutro", startMin: h(9), day: "2026-11-18", status: "planned" });

// Jak w move-dialog.test: śr 18.11 wolne 15:00–16:30, 17:30–19:00, 20:00–21:30; czw–pn zajęte 18:00–20:00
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

function okno(o: Partial<Parameters<typeof DaySummaryDialog>[0]> = {}) {
  const p = {
    blocks: [CZYTANIE, JUTRO, NAUKA, WYKLAD, TRENING],
    busy: BUSY,
    today: DZIS,
    nowMin: h(22, 5),
    clock: "24" as const,
    evening: true,
    onSave: vi.fn(() => Promise.resolve()),
    onClose: vi.fn(),
    ...o,
  };
  render(<DaySummaryDialog {...p} />);
  return p;
}

const status = (tytul: string) => screen.getByRole("radiogroup", { name: `Status: ${tytul}` });
const wybrane = (tytul: string) => within(status(tytul)).getByRole("radio", { checked: true }).textContent;

describe("DaySummaryDialog", () => {
  it("„Resztę oznacz jako zrobione” bez zapisu; „Później” zamyka", () => {
    const p = okno();
    // Stopka na shadcn Button
    for (const n of ["Resztę oznacz jako zrobione", "Później", "Zapisz (4)"]) {
      expect(screen.getByRole("button", { name: n })).toHaveAttribute("data-slot", "button");
    }
    fireEvent.click(screen.getByRole("button", { name: "Resztę oznacz jako zrobione" }));
    for (const t of ["Wykład — Systemy operacyjne", "Trening", "Nauka do kolokwium", "Czytanie"]) {
      expect(wybrane(t)).toBe("Zrobione");
    }
    expect(p.onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Później" }));
    expect(p.onClose).toHaveBeenCalled();
  });

  it("Zapisz (4) → onSave z 4 pozycjami", async () => {
    const p = okno();
    const zmeczenie = within(screen.getByRole("radiogroup", { name: "Powód: Czytanie" })).getByRole("radio", { name: "Zmęczenie" });
    // Drugi klik odznacza powód, trzeci znowu go wybiera
    fireEvent.click(zmeczenie);
    fireEvent.click(zmeczenie);
    expect(zmeczenie).toHaveAttribute("aria-checked", "false");
    fireEvent.click(zmeczenie);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz (4)" }));
    });
    expect(p.onSave).toHaveBeenCalledWith([
      { blockId: "w", date: DZIS, status: "done" },
      { blockId: "r", date: DZIS, status: "done" },
      { blockId: "n", date: DZIS, status: "move", to: { date: "2026-11-18", startMin: h(15) } },
      { blockId: "c", date: DZIS, status: "missed", reason: "tired" },
    ], []);
  });

  it("posiłki bez domyślnego wyboru; nietknięty nie trafia do zapisu, „Resztę oznacz…” zaznacza resztę", async () => {
    const meals = [
      { id: "m1", meal: "Przekąska", name: "Skyr", kcal: 310 },
      { id: "m2", meal: "Kolacja", name: "Sałatka", kcal: 378 },
    ];
    const p = okno({ blocks: [JUTRO], meals });
    expect(screen.getByText(/posiłki do potwierdzenia: 2$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz (0)" })).toBeDisabled();
    const wybierz = (posilek: string, co: string) => fireEvent.click(within(screen.getByRole("radiogroup", { name: `Posiłek: ${posilek}` })).getByRole("radio", { name: co }));
    wybierz("Skyr", "Pominięte");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz (1)" }));
    });
    expect(p.onSave).toHaveBeenLastCalledWith([], [{ id: "m1", status: "skipped" }]);
    wybierz("Sałatka", "Zjedzone");
    wybierz("Sałatka", "Zjedzone");
    expect(screen.getByRole("button", { name: "Zapisz (1)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resztę oznacz jako zrobione" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz (2)" }));
    });
    expect(p.onSave).toHaveBeenLastCalledWith([], [{ id: "m1", status: "skipped" }, { id: "m2", status: "eaten" }]);
  });

  it("zapis zablokowany w trakcie; dwa kliki w jednej klatce → jeden zapis", () => {
    const onSave = vi.fn(() => new Promise<void>(() => {}));
    okno({ onSave });
    const zapisz = screen.getByRole("button", { name: "Zapisz (4)" });
    act(() => {
      zapisz.click();
      zapisz.click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(zapisz).toBeDisabled();
  });

  it("odrzucony zapis odblokowuje przycisk", async () => {
    let odrzuc: (e: Error) => void = () => {};
    const onSave = vi.fn(() => new Promise<void>((_, r) => (odrzuc = r)));
    okno({ onSave });
    const zapisz = screen.getByRole("button", { name: "Zapisz (4)" });
    fireEvent.click(zapisz);
    expect(zapisz).toBeDisabled();
    await act(async () => odrzuc(new Error("sieć")));
    expect(zapisz).toBeEnabled();
  });

  it("„Zmień termin” → druga propozycja → zapis przeniesienia na nią", async () => {
    const p = okno();
    fireEvent.click(screen.getByRole("button", { name: "Zmień termin" }));
    const terminy = within(screen.getByRole("group", { name: "Wolne terminy: Nauka do kolokwium" })).getAllByRole("button");
    fireEvent.click(terminy[1]);
    expect(screen.queryByRole("group", { name: "Wolne terminy: Nauka do kolokwium" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz (4)" }));
    });
    const nauka = ((p.onSave as unknown as { mock: { calls: unknown[][] } }).mock.calls[0] as unknown as [{ blockId: string; to?: unknown }[]])[0].find((i) => i.blockId === "n");
    expect(nauka).toMatchObject({ status: "move" });
    expect(nauka?.to).not.toEqual({ date: "2026-11-18", startMin: h(15) });
  });

  it("pusto: „Nic nie czeka na potwierdzenie.”", () => {
    okno({ blocks: [JUTRO] });
    expect(screen.getByText("Nic nie czeka na potwierdzenie.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz (0)" })).toBeDisabled();
  });
});
