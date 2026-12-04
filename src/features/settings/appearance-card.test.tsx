import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveClock } = vi.hoisted(() => ({ saveClock: vi.fn() }));
vi.mock("./actions", () => ({ saveClock }));

import { AppearanceCard } from "./appearance-card";

describe("AppearanceCard", () => {
  beforeEach(() => saveClock.mockReset());

  it("tytuł, opis i wiersz „Format godziny” z podpisem dla 24 h", () => {
    render(<AppearanceCard clock="24" />);
    expect(screen.getByRole("heading", { name: "Wygląd i region" })).toBeInTheDocument();
    expect(screen.getByText("Zmiany zapisują się od razu na tym koncie.")).toBeInTheDocument();
    expect(screen.getByText("Format godziny")).toBeInTheDocument();
    expect(screen.getByText("np. 14:30 – 15:45")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "24 h" })).toBeChecked();
  });

  it("„12 h” woła saveClock(\"12\"), zmienia podpis i pokazuje „Zapisano”", async () => {
    saveClock.mockResolvedValue({ ok: true });
    render(<AppearanceCard clock="24" />);
    fireEvent.click(screen.getByRole("radio", { name: "12 h" }));
    expect(saveClock).toHaveBeenCalledWith("12");
    expect(screen.getByText("np. 2:30 PM – 3:45 PM")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Zapisano"));
  });

  it("błąd zapisu cofa wybór i pokazuje komunikat", async () => {
    saveClock.mockResolvedValue({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    render(<AppearanceCard clock="24" />);
    fireEvent.click(screen.getByRole("radio", { name: "12 h" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Nie udało się zapisać."));
    expect(screen.getByRole("radio", { name: "24 h" })).toBeChecked();
    expect(screen.getByText("np. 14:30 – 15:45")).toBeInTheDocument();
  });

  it("karta tylko na webie (telefon bez zmian)", () => {
    render(<AppearanceCard clock="24" />);
    expect(screen.getByTestId("karta-wyglad")).toHaveClass("max-[799px]:hidden");
  });
});
