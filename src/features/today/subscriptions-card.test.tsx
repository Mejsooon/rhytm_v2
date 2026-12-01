import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { IsoDate } from "@/components/controls/calendar-math";
import { SubscriptionsCard } from "./subscriptions-card";
import type { TodaySubscriptions } from "./subscriptions-summary";

const dzis = "2026-11-17" as IsoDate;
const baza: TodaySubscriptions = {
  monthly: 517.79,
  yearly: 6213.48,
  byCategory: [
    { name: "Praca", amount: 199 },
    { name: "Zdrowie", amount: 129 },
    { name: "Rozrywka", amount: 96.98 },
    { name: "Inne", amount: 50 },
    { name: "Sport", amount: 42.81 },
  ],
  next: { title: "Netflix", amount: 43, date: "2026-11-18" },
};

describe("SubscriptionsCard", () => {
  it("suma miesięczna, przybliżony rok i trzy największe kategorie", () => {
    render(<SubscriptionsCard summary={baza} today={dzis} />);
    expect(screen.getByText("517,79 zł")).toBeInTheDocument();
    expect(screen.getByText(/≈ 6.213 zł rocznie/)).toBeInTheDocument();
    expect(screen.getByText("Praca")).toBeInTheDocument();
    expect(screen.getByText("Rozrywka")).toBeInTheDocument();
    expect(screen.queryByText("Sport")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Szczegóły" })).toHaveAttribute("href", "/subskrypcje");
  });

  it("pasek udziałów ma opis z pozostałymi", () => {
    render(<SubscriptionsCard summary={baza} today={dzis} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "Praca 199,00 zł, Zdrowie 129,00 zł, Rozrywka 96,98 zł, pozostałe 92,81 zł",
    );
  });

  it("baner: jutro, dziś i za kilka dni; po 7 dniach brak", () => {
    const { rerender } = render(<SubscriptionsCard summary={baza} today={dzis} />);
    expect(screen.getByText("Jutro odnowienie: Netflix · 43,00 zł")).toBeInTheDocument();
    rerender(<SubscriptionsCard summary={{ ...baza, next: { ...baza.next!, date: "2026-11-17" } }} today={dzis} />);
    expect(screen.getByText("Dziś odnowienie: Netflix · 43,00 zł")).toBeInTheDocument();
    rerender(<SubscriptionsCard summary={{ ...baza, next: { ...baza.next!, date: "2026-11-20" } }} today={dzis} />);
    expect(screen.getByText("Za 3 dni odnowienie: Netflix · 43,00 zł")).toBeInTheDocument();
    rerender(<SubscriptionsCard summary={{ ...baza, next: { ...baza.next!, date: "2026-12-10" } }} today={dzis} />);
    expect(screen.queryByText(/odnowienie:/)).not.toBeInTheDocument();
  });

  it("pusty stan: 0,00 zł i „Dodaj subskrypcję” prowadzi do modułu", () => {
    render(<SubscriptionsCard summary="empty" today={dzis} />);
    expect(screen.getByText("0,00 zł")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dodaj subskrypcję" })).toHaveAttribute("href", "/subskrypcje");
  });
});
