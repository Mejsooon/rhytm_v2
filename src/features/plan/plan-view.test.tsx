import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { PlanView } from "./plan-view";

const usage = { pages: 3, habits: 4, templates: 3 };

describe("PlanView", () => {
  beforeEach(() => toast.mockClear());

  it("Free: wykorzystanie, okres rozliczenia i komunikat po kliknięciu", () => {
    render(<PlanView plan="free" usage={usage} />);
    expect(screen.getByText("3 / 5")).toBeTruthy();
    const grupa = screen.getByRole("group", { name: "Okres rozliczenia" });
    const mies = within(grupa).getByRole("button", { name: "Miesięcznie" });
    expect(mies.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("9,99 zł")).toBeTruthy();
    expect(screen.getByText("/ mies.")).toBeTruthy();

    fireEvent.click(within(grupa).getByRole("button", { name: /Rocznie/ }));
    expect(within(grupa).getByText("2 mies. gratis")).toBeTruthy();
    expect(screen.getByText("99,99 zł")).toBeTruthy();
    expect(screen.getByText("/ rok")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Przejdź na Pro" })).toBeNull();

    expect(screen.queryByText("Płatności będą dostępne wkrótce.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Przejdź na Pro rocznie" }));
    expect(screen.getByRole("status").textContent).toBe("Płatności będą dostępne wkrótce.");
  });

  it("Free: karty Metoda płatności i Faktury", () => {
    render(<PlanView plan="free" usage={usage} />);
    expect(screen.getByRole("heading", { name: "Metoda płatności" })).toBeTruthy();
    expect(screen.getByText("Karta albo BLIK, dodasz ją przy przejściu na Pro.")).toBeTruthy();
    expect(screen.getByText("Brak zapisanej metody płatności.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Faktury" })).toBeTruthy();
    expect(screen.getByText("Do pobrania jako PDF. Dane do faktury podasz przy płatności.")).toBeTruthy();
    expect(screen.getByText("Brak faktur")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Anuluj subskrypcję" })).toBeNull();
  });

  it("Pro: bez limitu, karty płatności i bez przycisku zakupu", () => {
    render(<PlanView plan="pro" usage={usage} />);
    expect(screen.getByText("Obecny plan: rhytm Pro")).toBeTruthy();
    expect(screen.getByText("aktywny")).toBeTruthy();
    expect(screen.getByText("4 · bez limitu")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Przejdź na Pro" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Okres rozliczenia" })).toBeNull();
    expect(screen.getByText("Płatności w rhytm nie są jeszcze aktywne. Pro działa bez opłat.")).toBeTruthy();
    expect(screen.getByText("Brak zapisanej metody płatności.")).toBeTruthy();
    expect(screen.getByText("PDF z danymi podanymi przy płatności.")).toBeTruthy();
    expect(screen.getByText("Brak faktur")).toBeTruthy();
    expect(
      screen.getByText("Płatności nie są jeszcze aktywne, więc nie ma czego anulować. Gdy ruszą, tu zrezygnujesz z Pro."),
    ).toBeTruthy();
  });

  it("Pro: potwierdzenie anulowania tylko zamyka okno i pokazuje toast", () => {
    render(<PlanView plan="pro" usage={usage} />);
    fireEvent.click(screen.getByRole("button", { name: "Anuluj subskrypcję" }));
    const okno = screen.getByRole("alertdialog");
    expect(within(okno).getByText("Anulować Rhytm Pro?")).toBeTruthy();
    expect(
      within(okno).getByText("Płatności nie są jeszcze aktywne, więc niczego nie anulujemy. Pro zostaje na koncie bez opłat."),
    ).toBeTruthy();
    fireEvent.click(within(okno).getByRole("button", { name: "Anuluj subskrypcję" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(toast).toHaveBeenCalledWith("Płatności nie są jeszcze aktywne. Nic nie zostało anulowane.");
    expect(screen.getByText("Obecny plan: rhytm Pro")).toBeTruthy();
  });

  it("Pro: „Zostaję przy Pro” zamyka okno bez toastu", () => {
    render(<PlanView plan="pro" usage={usage} />);
    fireEvent.click(screen.getByRole("button", { name: "Anuluj subskrypcję" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Zostaję przy Pro" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it("telefon: nowe elementy tylko od 800 px", () => {
    const { container, unmount } = render(<PlanView plan="free" usage={usage} />);
    const ukryte = (el: Element | null) => {
      for (; el; el = el.parentElement) if (el.className?.toString().includes("max-[799px]:hidden")) return true;
      return false;
    };
    expect(ukryte(screen.getByRole("group", { name: "Okres rozliczenia" }))).toBe(true);
    expect(ukryte(screen.getByRole("heading", { name: "Metoda płatności" }))).toBe(true);
    expect(ukryte(screen.getByRole("heading", { name: "Faktury" }))).toBe(true);
    expect(container.querySelector("dl")?.className).toContain("gap-3");
    unmount();
    render(<PlanView plan="pro" usage={usage} />);
    expect(ukryte(screen.getByRole("heading", { name: "Anuluj subskrypcję" }))).toBe(true);
  });
});
