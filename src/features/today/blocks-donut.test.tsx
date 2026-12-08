import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { OccStatus, TodayBlock } from "./status-model";
import { BlocksDonut } from "./blocks-donut";

// Wtorek 2026-12-08; tydzień pn 12-07 … nd 12-13
const DZIS = "2026-12-08";
const PN = "2026-12-07";
let n = 0;
function blok(day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock {
  n += 1;
  return {
    key: `b${n}:${day}`,
    blockId: `b${n}`,
    origDate: day,
    day,
    startMin: 600,
    durationMin: 60,
    title: `Blok ${n}`,
    categoryId: null,
    tasksDone: 0,
    tasksTotal: 0,
    status,
    reason: null,
    moves: 0,
    movedAt: null,
    decidedAt: null,
    ...o,
  };
}

// 9 zrobionych (4 o 10:00, 5 o 18:00), 2 do potwierdzenia, 1 niezrobiony o 18:00, 11 zaplanowanych (1 trwa)
const TYDZIEN: TodayBlock[] = [
  ...Array.from({ length: 4 }, () => blok(PN, "done", { startMin: 600 })),
  ...Array.from({ length: 5 }, () => blok(DZIS, "done", { startMin: 1080 })),
  blok(PN, "pending", { startMin: 1320 }),
  blok(DZIS, "pending", { startMin: 1320, title: "Nauka", moves: 2, movedAt: "2026-12-08T09:00:00Z" }),
  blok(PN, "missed", { startMin: 1080 }),
  blok(DZIS, "running", { startMin: 1320 }),
  ...Array.from({ length: 10 }, () => blok("2026-12-10", "planned")),
  // Spoza tygodnia: nie liczy się
  blok("2026-12-14", "planned"),
];

describe("BlocksDonut", () => {
  it("legenda 9 / 2 / 1 / 11, środek 23 bloki, kafelki", () => {
    render(<BlocksDonut blocks={TYDZIEN} weekStartDate={PN} today={DZIS} />);
    const karta = screen.getByRole("region", { name: "Bloki w tym tygodniu" });
    const wartosc = (etykieta: string) => within(karta).getByText(etykieta).nextElementSibling?.textContent;
    expect(wartosc("Zrobione")).toBe("9");
    expect(wartosc("Do potwierdzenia")).toBe("2");
    expect(wartosc("Niezrobione")).toBe("1");
    expect(wartosc("Zaplanowane")).toBe("11");
    expect(within(karta).getByTestId("donut-srodek")).toHaveTextContent("23bloki");
    expect(wartosc("Najczęściej przesuwane")).toBe("Nauka");
    expect(wartosc("Najlepsza pora")).toBe("10–13");
  });

  it("brak danych do kafelków → „—”", () => {
    render(<BlocksDonut blocks={[blok(DZIS, "planned")]} weekStartDate={PN} today={DZIS} />);
    expect(screen.getByText("Najczęściej przesuwane").nextElementSibling).toHaveTextContent("—");
    expect(screen.getByText("Najlepsza pora").nextElementSibling).toHaveTextContent("—");
    expect(screen.getByTestId("donut-srodek")).toHaveTextContent("1blok");
  });

  it("pusty tydzień: „0 bloków”, przerywany pierścień i zachęta", () => {
    const { container } = render(<BlocksDonut blocks={[]} weekStartDate={PN} today={DZIS} />);
    expect(screen.getByTestId("donut-srodek")).toHaveTextContent("0bloków");
    expect(screen.getByText("Zrobione, przeniesione i pominięte bloki zobaczysz tutaj.")).toBeInTheDocument();
    expect(screen.queryByText("Zrobione")).not.toBeInTheDocument();
    expect(container.querySelector("circle")).toHaveAttribute("stroke-dasharray", "6 6");
  });
});
