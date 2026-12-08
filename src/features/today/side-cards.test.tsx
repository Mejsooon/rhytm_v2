import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InsightCard, RenewalCard, TipCard } from "./side-cards";

const DZIS = "2026-11-17";
// Nagłówek karty z jednym tytułem bez odstępu siatki pod spodem (bazowy CardHeader ma gap-2)
const naglowekKarty = (nazwa: string) => screen.getByRole("heading", { name: nazwa }).closest('[data-slot="card-header"]');
const sub = (date: string, amount: number | null = 43) => ({
  monthly: 43,
  yearly: 516,
  byCategory: [],
  next: { title: "Netflix", amount, date },
});

describe("RenewalCard", () => {
  it("jutro: link, kwota i żółta plakietka", () => {
    render(<RenewalCard summary={sub("2026-11-18")} today={DZIS} />);
    const link = screen.getByRole("link", { name: /Jutro odnowienie: Netflix/ });
    expect(link).toHaveAttribute("href", "/subskrypcje");
    expect(screen.getByText("43,00 zł · Subskrypcje")).toBeInTheDocument();
    expect(screen.getByText("jutro")).toBeInTheDocument();
  });

  it("dziś, za kilka dni i data", () => {
    const { rerender } = render(<RenewalCard summary={sub(DZIS)} today={DZIS} />);
    expect(screen.getByRole("link", { name: /Dziś odnowienie: Netflix/ })).toBeInTheDocument();
    expect(screen.getByText("dziś")).toBeInTheDocument();
    rerender(<RenewalCard summary={sub("2026-11-21", null)} today={DZIS} />);
    expect(screen.getByRole("link", { name: /Najbliższe odnowienie: Netflix/ })).toBeInTheDocument();
    expect(screen.getByText("za 4 dni")).toBeInTheDocument();
    expect(screen.getByText("Subskrypcje")).toBeInTheDocument();
    rerender(<RenewalCard summary={sub("2026-12-05")} today={DZIS} />);
    expect(screen.getByText("05.12")).toBeInTheDocument();
  });

  it("empty → Brak subskrypcji; null → nic", () => {
    const { container, rerender } = render(<RenewalCard summary="empty" today={DZIS} />);
    expect(screen.getByRole("region", { name: "Odnowienia" })).toBeInTheDocument();
    expect(naglowekKarty("Odnowienia")).toHaveClass("gap-0");
    expect(screen.getByText("Brak subskrypcji")).toBeInTheDocument();
    expect(screen.getByText("Przypomnimy dzień przed odnowieniem.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dodaj subskrypcję" })).toHaveAttribute("href", "/subskrypcje");
    rerender(<RenewalCard summary={null} today={DZIS} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("InsightCard", () => {
  afterEach(() => localStorage.clear());
  const wniosek = { text: "Bloki rano (10–13) kończysz w 92%, wieczorne (18–21) w 61%.", blockId: "b7" };

  it("tekst, Zaproponuj termin i Ukryj", () => {
    const onPropose = vi.fn();
    render(<InsightCard insight={wniosek} weekStartDate="2026-11-16" onPropose={onPropose} />);
    expect(screen.getByRole("region", { name: "Wniosek tygodnia" })).toBeInTheDocument();
    expect(naglowekKarty("Wniosek tygodnia")).toHaveClass("gap-0");
    expect(screen.getByText(wniosek.text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Zaproponuj termin" }));
    expect(onPropose).toHaveBeenCalledWith("b7");
    fireEvent.click(screen.getByRole("button", { name: "Ukryj" }));
    expect(screen.queryByText(wniosek.text)).not.toBeInTheDocument();
    expect(localStorage.getItem("rhytm:wniosek-ukryty")).toBe("2026-11-16");
  });

  it("ukryty w tym tygodniu zostaje ukryty, z poprzedniego wraca", () => {
    localStorage.setItem("rhytm:wniosek-ukryty", "2026-11-16");
    const { rerender } = render(<InsightCard insight={wniosek} weekStartDate="2026-11-16" onPropose={vi.fn()} />);
    expect(screen.queryByText(wniosek.text)).not.toBeInTheDocument();
    rerender(<InsightCard insight={wniosek} weekStartDate="2026-11-23" onPropose={vi.fn()} />);
    expect(screen.getByText(wniosek.text)).toBeInTheDocument();
  });

  it("blockId null → bez przycisku; brak wniosku → nic", () => {
    const { container, rerender } = render(
      <InsightCard insight={{ ...wniosek, blockId: null }} weekStartDate="2026-11-16" onPropose={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "Zaproponuj termin" })).not.toBeInTheDocument();
    rerender(<InsightCard insight={null} weekStartDate="2026-11-16" onPropose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("TipCard", () => {
  it("Wskazówka ze skrótem", () => {
    render(<TipCard />);
    const sekcja = screen.getByRole("region", { name: "Wskazówka" });
    expect(naglowekKarty("Wskazówka")).toHaveClass("gap-0");
    expect(sekcja).toHaveTextContent(
      "Wciśnij Ctrl ⇧ K i wpisz np. „bieg 10 km jutro 7:00”. Rozpoznamy typ, dzień i godzinę.",
    );
  });
});
