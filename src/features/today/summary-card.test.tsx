import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { IsoDate } from "@/components/controls/calendar-math";
import { SummaryCard } from "./summary-card";
import type { DayHours, RangeSummary } from "./model";

const d = (s: string) => s as IsoDate;
const bucket = { doneH: 0, plannedH: 0, skipped: false };
const dni: DayHours[] = Array.from({ length: 7 }, (_, i) => ({
  day: d(`2026-11-${16 + i}`),
  morning: bucket,
  afternoon: bucket,
  evening: bucket,
  state: i === 0 ? "done" : i === 1 ? "today" : "plan",
}));
const hours = { days: dni, averageH: 0 };
const baza: RangeSummary = {
  range: { from: d("2026-11-16"), to: d("2026-11-22") },
  prev: { from: d("2026-11-09"), to: d("2026-11-15") },
  percent: 85,
  done: 11,
  total: 13,
  skipped: 1,
  running: 1,
  deltaPoints: 6,
  kpis: [
    { key: "workouts", label: "Treningi", value: "0", unit: "/ 4", delta: "jak pn–wt", tone: "eq" },
    { key: "habits", label: "Nawyki", value: "80", unit: "% dni", delta: "−3 pkt", tone: "dn" },
  ],
};
const miesiac: RangeSummary = {
  ...baza,
  range: { from: d("2026-11-01"), to: d("2026-11-30") },
  prev: { from: d("2026-10-01"), to: d("2026-10-31") },
  percent: 81,
  done: 96,
  total: 118,
  deltaPoints: 4,
  skipped: 9,
  running: 0,
};

function karta(week = baza) {
  return render(<SummaryCard week={week} month={miesiac} hours={hours} today={d("2026-11-17")} nowMin={16 * 60 + 20} />);
}

describe("SummaryCard", () => {
  it("lewa kolumna wskaźnika jest zielona, a liczba i link mają kolor marki (NWToday)", () => {
    const { container } = karta();
    const kolumna = container.querySelector(".grid")!.firstElementChild!;
    expect(container.querySelector(".grid")).toHaveClass("grid-cols-[304px_minmax(0,1fr)]");
    expect(kolumna).toHaveClass("bg-brand-soft", "px-6", "py-5", "gap-2");
    expect(screen.getByText("85")).toHaveClass("text-brand-foreground");
    expect(screen.getByRole("link", { name: "Zobacz pominięte bloki" })).toHaveClass("text-brand-foreground");
  });

  it("wskaźnik ma opis dla czytników, procent i notatkę", () => {
    karta();
    expect(screen.getByRole("img", { name: "85% bloków wykonanych, +6 pkt vs tyg. 46" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ten tydzień" })).toBeInTheDocument();
    expect(screen.getByText("pn 16 – nd 22 lis · stan na wtorek 16:20")).toBeInTheDocument();
    expect(screen.getByText("Zrobione 11 z 13 bloków. 1 pominięty, 1 w toku.")).toBeInTheDocument();
  });

  it("kolor łuku: poniżej 50% terakota, 50–79% żółty, od 80% zieleń", () => {
    const kolor = (pct: number) => {
      const { container, unmount } = karta({ ...baza, percent: pct });
      const luk = container.querySelectorAll("svg circle")[1];
      const c = luk.getAttribute("stroke");
      unmount();
      return c;
    };
    expect(kolor(30)).toBe("#d9734e");
    expect(kolor(60)).toBe("#eab308");
    expect(kolor(85)).toBe("#3f7350");
  });

  it("przełącznik Miesiąc zmienia tytuł, zakres i procent", async () => {
    karta();
    await userEvent.click(screen.getByRole("radio", { name: "Miesiąc" }));
    expect(screen.getByRole("heading", { name: "Listopad" })).toBeInTheDocument();
    expect(screen.getByText("1 – 30 lis · stan na 17 lis")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "81% bloków wykonanych, +4 pkt vs paź" })).toBeInTheDocument();
  });

  it("kafelki pokazują wartość, jednostkę i zmianę", () => {
    karta();
    const kafelki = screen.getAllByTestId("kafelek");
    expect(kafelki.map((k) => k.textContent)).toEqual(["Treningi0/ 4jak pn–wt", "Nawyki80% dni−3 pkt"]);
    expect(within(kafelki[1]).getByText("−3 pkt")).toHaveClass("bg-warning-soft");
  });

  it("brak bloków: zamiast NaN myślnik i komunikat", () => {
    karta({ ...baza, percent: null, done: 0, total: 0, skipped: 0, running: 0, deltaPoints: null });
    expect(screen.getByRole("img", { name: "Brak bloków do podsumowania" })).toBeInTheDocument();
    expect(screen.getByText("Brak bloków do podsumowania.")).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });
});
