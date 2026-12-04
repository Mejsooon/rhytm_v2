import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NotFoundSearch } from "./not-found-search";

const pole = () => screen.getByRole("searchbox", { name: "Szukaj strony lub modułu" });

describe("NotFoundSearch", () => {
  it("bez frazy pokazuje 6 linków i keycap Ctrl K", () => {
    render(<NotFoundSearch />);
    expect(screen.getByRole("heading", { name: "Czego szukasz?" })).toBeInTheDocument();
    expect(screen.getByText("Ctrl K").tagName).toBe("KBD");
    expect(screen.getAllByRole("link")).toHaveLength(6);
  });

  it("„kos” zostawia tylko Kosz z adresem /ustawienia/kosz", () => {
    render(<NotFoundSearch />);
    fireEvent.change(pole(), { target: { value: "kos" } });
    const linki = screen.getAllByRole("link");
    expect(linki).toHaveLength(1);
    expect(linki[0]).toHaveAttribute("href", "/ustawienia/kosz");
    expect(linki[0]).toHaveTextContent("Kosz");
  });

  it("„xyz” pokazuje komunikat o braku trafień", () => {
    render(<NotFoundSearch />);
    fireEvent.change(pole(), { target: { value: "xyz" } });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByText("Nic nie pasuje do „xyz”.")).toBeInTheDocument();
  });
});
