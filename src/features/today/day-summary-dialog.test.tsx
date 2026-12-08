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
  it("tytuł, opis wieczoru, szerokość 680 px i wiersze w kolejności startu", () => {
    okno();
    const dlg = screen.getByRole("dialog", { name: "Podsumuj dzień" });
    expect(dlg.className).toContain("w-[min(680px,calc(100vw-32px))]");
    expect(within(dlg).getByText("Wtorek, 17 listopada · 4 bloki czekają na decyzję")).toBeInTheDocument();
    expect(screen.getAllByRole("radiogroup", { name: /^Status:/ }).map((g) => g.getAttribute("aria-label"))).toEqual([
      "Status: Wykład — Systemy operacyjne",
      "Status: Trening",
      "Status: Nauka do kolokwium",
      "Status: Czytanie",
    ]);
    expect(screen.getByText("dziś 18:30–20:00 · 2/4 zadań")).toBeInTheDocument();
    expect(screen.getByText("dziś 13:00–14:30")).toBeInTheDocument();
  });

  it("opis w dzień", () => {
    okno({ evening: false });
    expect(screen.getByText("4 bloki z dziś i wczoraj czekają na decyzję")).toBeInTheDocument();
  });

  it("1 blok czeka; 5 bloków czeka; wczoraj w meta", () => {
    const { unmount } = render(
      <DaySummaryDialog blocks={[NAUKA]} busy={[]} today={DZIS} nowMin={h(22, 5)} clock="24" evening onSave={vi.fn()} onClose={vi.fn()} />,
    );
    expect(screen.getByText("Wtorek, 17 listopada · 1 blok czeka na decyzję")).toBeInTheDocument();
    unmount();
    const wczoraj = blok({ blockId: "x", title: "X", startMin: h(8), day: "2026-11-16", key: "x:2026-11-16", origDate: "2026-11-16" });
    okno({ blocks: [WYKLAD, TRENING, NAUKA, CZYTANIE, wczoraj], evening: false });
    expect(screen.getByText("5 bloków z dziś i wczoraj czeka na decyzję")).toBeInTheDocument();
    expect(screen.getByText("wczoraj 08:00–09:00")).toBeInTheDocument();
  });

  it("start z sugestii i linia sugestii", () => {
    okno();
    expect(wybrane("Wykład — Systemy operacyjne")).toBe("Zrobione");
    expect(wybrane("Trening")).toBe("Zrobione");
    expect(wybrane("Nauka do kolokwium")).toBe("Przenieś");
    expect(wybrane("Czytanie")).toBe("Niezrobione");
    expect(screen.getByText("Sugestia: przenieś resztę — 2 z 4 zadań zostały")).toBeInTheDocument();
    expect(screen.getByText("Sugestia: niezrobiony — 0 z 1 zadania")).toBeInTheDocument();
    expect(screen.getByText("Sugestia: zrobiony — blok bez zadań")).toBeInTheDocument();
  });

  it("Niezrobione → chipy powodu; Przenieś → „Na” z pierwszą propozycją i listą wolnych terminów", () => {
    okno();
    // Na starcie chipy ma tylko „Czytanie”
    const powody = screen.getAllByRole("radiogroup", { name: "Powód" });
    expect(powody).toHaveLength(1);
    expect(within(powody[0]).getAllByRole("radio").map((b) => b.textContent)).toEqual([
      "Brak czasu",
      "Zmęczenie",
      "Coś wypadło",
      "Zapomniałem",
    ]);
    expect(screen.getByText("Na", { selector: "span:not([aria-hidden])" })).toBeInTheDocument();
    const na = screen.getByRole("combobox", { name: "Przenieś „Nauka do kolokwium” na: Jutro, śr 18.11 · 15:00–16:30" });
    expect(na).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(na);
    const lista = screen.getByRole("listbox", { name: "Wolne terminy" });
    expect(within(lista).getByText("Wolne terminy w kalendarzu")).toBeInTheDocument();
    const opcje = within(lista).getAllByRole("option");
    // Radix Select: aria-selected idzie za fokusem, wybór niesie data-state
    expect(opcje[0]).toHaveAttribute("data-state", "checked");
    expect(opcje[0]).toHaveAccessibleName("Jutro, śr 18.11 · 15:00–16:30 pierwsze wolne 1 h 30 min");
    // Ptaszek wybranej opcji zielony (#2f5239 z makiety), nie szary z shadcn
    expect(opcje[0].className).toContain("[&_svg]:text-[#2f5239]!");
    const druga = opcje[1].querySelector("b")!.textContent;
    fireEvent.click(opcje[1]);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: `Przenieś „Nauka do kolokwium” na: ${druga}` })).toBeInTheDocument();
    // Niezrobione w „Nauce” pokazuje drugi zestaw chipów i chowa „Na”
    fireEvent.click(within(status("Nauka do kolokwium")).getByRole("radio", { name: "Niezrobione" }));
    expect(screen.getAllByRole("radiogroup", { name: "Powód" })).toHaveLength(2);
    expect(screen.queryByText("Na", { selector: "span:not([aria-hidden])" })).not.toBeInTheDocument();
  });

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
    const zmeczenie = within(screen.getByRole("radiogroup", { name: "Powód" })).getByRole("radio", { name: "Zmęczenie" });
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
    ]);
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

  it("pusto: „Nic nie czeka na potwierdzenie.”", () => {
    okno({ blocks: [JUTRO] });
    expect(screen.getByText("Nic nie czeka na potwierdzenie.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz (0)" })).toBeDisabled();
  });
});
