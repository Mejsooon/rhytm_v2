import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { GoalCard, NextCard, RecordsCard, SportStatsRow, StatusPill } from "./sport-cards";
import type { SportItem } from "./model";

const plan: SportItem = {
  key: "t:a:2026-12-04",
  kind: "gym",
  sessionId: null,
  templateId: "a",
  date: "2026-12-04",
  startMin: 1020,
  durationMin: 90,
  title: "Push",
  planned: true,
  showInCalendar: true,
  distanceKm: null,
  durationS: null,
  kcal: null,
  difficulty: null,
  runKind: null,
  note: null,
  startLocal: null,
  endLocal: null,
  skipReason: null,
  feeling: null,
};

describe("SportStatsRow", () => {
  it("pokazuje etykiety z wartościami", () => {
    render(<SportStatsRow stats={[{ label: "Ten tydzień", value: "0 / 4" }, { label: "Niezrobione", value: "1" }]} />);
    const lista = screen.getByRole("list", { name: "Podsumowanie" });
    expect(lista).toHaveTextContent("Ten tydzień 0 / 4");
    expect(lista).toHaveTextContent("Niezrobione 1");
    // Telefon i stary wygląd: bez kafelków
    expect(lista.className).toContain("flex flex-wrap gap-x-6");
  });
  it("tiles: kafelki w siatce auto-fit na #fafafa, etykieta nad wartością", () => {
    render(<SportStatsRow tiles stats={[{ label: "Ten tydzień", value: "0 / 4" }, { label: "Niezrobione", value: "1" }]} />);
    const lista = screen.getByRole("list", { name: "Podsumowanie" });
    expect(lista.className).toContain("grid-cols-[repeat(auto-fit,minmax(120px,1fr))]");
    expect(lista.className).toContain("bg-[#fafafa]");
    expect(lista).toHaveTextContent("Ten tydzień0 / 4");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("GoalCard", () => {
  it("paski z podpisem do końca niedzieli", () => {
    render(
      <GoalCard
        rangeLabel="30.11–6.12"
        goals={[
          { label: "Kilometry", done: 6.1, goal: 25, remainingText: "jeszcze 18,9 km do końca niedzieli" },
          { label: "Treningi", done: 0, goal: 4, remainingText: "jeszcze 4 do końca niedzieli" },
        ]}
      />,
    );
    expect(screen.getByText("6,1 / 25 km")).toBeInTheDocument();
    expect(screen.getByText("jeszcze 18,9 km do końca niedzieli")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Bieg" })).toHaveAttribute("aria-valuenow", "6.1");
    expect(screen.getByText("0 / 4")).toBeInTheDocument();
  });
  it("bez celu pokazuje podpowiedź", () => {
    render(<GoalCard rangeLabel="x" goals={[]} />);
    expect(screen.getByText(/Nie ustawiono celu tygodnia/)).toBeInTheDocument();
  });
  it("bare: bez ramki karty, biały pasek 8 px", () => {
    render(<GoalCard bare rangeLabel="x" goals={[{ label: "Treningi", done: 1, goal: 4, remainingText: "jeszcze 3" }]} />);
    expect(screen.getByRole("heading", { name: "Cel tygodnia" }).closest("section")?.className).not.toContain("border");
    expect(screen.getByRole("progressbar").className).toContain("bg-white");
    expect(screen.getByRole("progressbar").className).toContain("h-2");
  });
});

describe("NextCard", () => {
  it("Rozpocznij, Zmień termin i Pomiń wołają akcje", async () => {
    const onStart = vi.fn();
    const onReschedule = vi.fn();
    const onSkip = vi.fn();
    render(<NextCard item={plan} today="2026-12-02" meta="Siłownia · 13 serii" onStart={onStart} onReschedule={onReschedule} onSkip={onSkip} />);
    expect(screen.getByText("Push")).toBeInTheDocument();
    expect(screen.getByText("Siłownia · 13 serii")).toBeInTheDocument();
    expect(screen.getByText("pt 4.12")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Rozpocznij" }));
    await userEvent.click(screen.getByRole("button", { name: "Zmień termin" }));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    expect(onStart).toHaveBeenCalledWith(plan);
    expect(onReschedule).toHaveBeenCalledWith(plan);
    expect(onSkip).toHaveBeenCalledWith(plan);
  });
  it("bez planu pokazuje komunikat bez przycisków", () => {
    render(<NextCard item={null} today="2026-12-02" meta="" onStart={vi.fn()} onReschedule={vi.fn()} onSkip={vi.fn()} />);
    expect(screen.getByText(/Brak zaplanowanych treningów/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rozpocznij" })).toBeNull();
  });
});

describe("RecordsCard", () => {
  it("rekord z plakietką rodzaju otwiera się kliknięciem", async () => {
    const onOpen = vi.fn();
    const rekord = { key: "long", label: "Najdłuższy bieg", value: "14,0 km", date: "2026-11-15", kind: "run" as const, itemKey: "s:1" };
    render(<RecordsCard records={[rekord]} monthName="listopad" onOpen={onOpen} />);
    expect(screen.getByText("bieg")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Najdłuższy bieg/ }));
    expect(onOpen).toHaveBeenCalledWith(rekord);
  });
  it("bez rekordów pokazuje podpowiedź", () => {
    render(<RecordsCard records={[]} monthName="grudzień" onOpen={vi.fn()} />);
    expect(screen.getByText("Jeszcze bez rekordów w tym miesiącu.")).toBeInTheDocument();
  });
});

describe("StatusPill", () => {
  it("mówi status treningu słowami", () => {
    const teraz = { today: "2026-12-02", nowMin: 0 };
    const { rerender } = render(<StatusPill item={plan} clock={teraz} />);
    expect(screen.getByText("Zaplanowany")).toBeInTheDocument();
    const dzis = { ...plan, date: "2026-12-02" };
    rerender(<StatusPill item={dzis} clock={{ ...teraz, nowMin: dzis.startMin }} />);
    expect(screen.getByText("W toku")).toBeInTheDocument();
    rerender(<StatusPill item={dzis} clock={{ ...teraz, nowMin: dzis.startMin + dzis.durationMin }} />);
    expect(screen.getByText("Do potwierdzenia")).toBeInTheDocument();
    rerender(<StatusPill item={{ ...plan, date: "2026-11-30" }} clock={teraz} />);
    expect(screen.getByText("Niezrobiony")).toBeInTheDocument();
  });
});
