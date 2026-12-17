import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ModulesContext } from "@/features/modules/modules-context";
import { NotFoundSearch } from "./not-found-search";

const pole = () => screen.getByRole("searchbox", { name: "Szukaj strony lub modułu" });

describe("NotFoundSearch", () => {
  it("bez frazy pokazuje 6 linków i keycap Ctrl K", () => {
    render(<NotFoundSearch />);
    expect(screen.getByRole("heading", { name: "Czego szukasz?" })).toBeInTheDocument();
    expect(screen.getByText("Ctrl K").tagName).toBe("KBD");
    expect(screen.getAllByRole("link")).toHaveLength(6);
  });

  it("„kos” pasuje do tytułu Kosz i opisu Pieniędzy („koszty”)", () => {
    render(<NotFoundSearch />);
    fireEvent.change(pole(), { target: { value: "kos" } });
    const linki = screen.getAllByRole("link");
    expect(linki).toHaveLength(2);
    expect(linki.map((l) => l.getAttribute("href"))).toEqual(["/pieniadze", "/ustawienia/kosz"]);
  });

  it("nie proponuje modułów spoza konta, a polskie znaki nie są potrzebne", () => {
    render(
      <ModulesContext value={["podroze"]}>
        <NotFoundSearch />
      </ModulesContext>,
    );
    fireEvent.change(pole(), { target: { value: "ksiazki" } });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    fireEvent.change(pole(), { target: { value: "podroze" } });
    expect(screen.getByRole("link", { name: /Podróże/ })).toBeInTheDocument();
  });

  it("fraza z opisu: „sejf” znajduje Hasła, „bieganie” Sport", () => {
    render(<NotFoundSearch />);
    fireEvent.change(pole(), { target: { value: "sejf" } });
    expect(screen.getByRole("link", { name: /Hasła/ })).toHaveAttribute("href", "/hasla");
    fireEvent.change(pole(), { target: { value: "książki" } });
    expect(screen.getByRole("link", { name: /Nauka/ })).toHaveAttribute("href", "/nauka");
    fireEvent.change(pole(), { target: { value: "zadania" } });
    expect(screen.getByRole("link", { name: /Projekty/ })).toHaveAttribute("href", "/projekty");
    fireEvent.change(pole(), { target: { value: "przepisy" } });
    expect(screen.getByRole("link", { name: /Odżywianie/ })).toHaveAttribute("href", "/odzywianie");
    fireEvent.change(pole(), { target: { value: "wyjazd" } });
    expect(screen.getByRole("link", { name: /Podróże/ })).toHaveAttribute("href", "/podroze");
    fireEvent.change(pole(), { target: { value: "bieganie" } });
    expect(screen.getByRole("link", { name: /Sport/ })).toHaveAttribute("href", "/sport");
  });

  it("„xyz” pokazuje komunikat o braku trafień", () => {
    render(<NotFoundSearch />);
    fireEvent.change(pole(), { target: { value: "xyz" } });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByText("Nic nie pasuje do „xyz”.")).toBeInTheDocument();
  });
});
