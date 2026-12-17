import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ModulesContext } from "@/features/modules/modules-context";
import { NotFoundSearch } from "./not-found-search";

const field = () => screen.getByRole("searchbox", { name: "Szukaj strony lub modułu" });

describe("NotFoundSearch", () => {
  it("shows 6 links and the Ctrl K keycap without a query", () => {
    render(<NotFoundSearch />);
    expect(screen.getByRole("heading", { name: "Czego szukasz?" })).toBeInTheDocument();
    expect(screen.getByText("Ctrl K").tagName).toBe("KBD");
    expect(screen.getAllByRole("link")).toHaveLength(6);
  });

  it("\"kos\" matches a title and the description of another page", () => {
    render(<NotFoundSearch />);
    fireEvent.change(field(), { target: { value: "kos" } });
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/pieniadze", "/ustawienia/kosz"]);
  });

  it("does not suggest modules outside the account, and Polish letters are optional", () => {
    render(
      <ModulesContext value={["podroze"]}>
        <NotFoundSearch />
      </ModulesContext>,
    );
    fireEvent.change(field(), { target: { value: "ksiazki" } });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    fireEvent.change(field(), { target: { value: "podroze" } });
    expect(screen.getByRole("link", { name: /Podróże/ })).toBeInTheDocument();
  });

  it("finds pages by words from their descriptions", () => {
    render(<NotFoundSearch />);
    fireEvent.change(field(), { target: { value: "sejf" } });
    expect(screen.getByRole("link", { name: /Hasła/ })).toHaveAttribute("href", "/hasla");
    fireEvent.change(field(), { target: { value: "książki" } });
    expect(screen.getByRole("link", { name: /Nauka/ })).toHaveAttribute("href", "/nauka");
    fireEvent.change(field(), { target: { value: "zadania" } });
    expect(screen.getByRole("link", { name: /Projekty/ })).toHaveAttribute("href", "/projekty");
    fireEvent.change(field(), { target: { value: "przepisy" } });
    expect(screen.getByRole("link", { name: /Odżywianie/ })).toHaveAttribute("href", "/odzywianie");
    fireEvent.change(field(), { target: { value: "wyjazd" } });
    expect(screen.getByRole("link", { name: /Podróże/ })).toHaveAttribute("href", "/podroze");
    fireEvent.change(field(), { target: { value: "bieganie" } });
    expect(screen.getByRole("link", { name: /Sport/ })).toHaveAttribute("href", "/sport");
  });

  it("\"xyz\" shows the no-match message", () => {
    render(<NotFoundSearch />);
    fireEvent.change(field(), { target: { value: "xyz" } });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByText("Nic nie pasuje do „xyz”.")).toBeInTheDocument();
  });
});
