import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { stronaTestowa } from "../test-page";
import { MProjects } from "./m-projects";

// „Dziś” makiety MNProjects
const DZIS = "2026-11-17";

// Dane makiety w pomieszanej kolejności
const WIERSZE: Record<string, unknown>[] = [
  { Nazwa: "LeetRepeat", Status: "Wstrzymane", Obszar: "Własne", Repo: "https://github.com/Mejsooon/leetrepeat" },
  { Nazwa: "Chainlock", Status: "Do zrobienia", Obszar: "Własne" },
  { Nazwa: "rhytm v3", Status: "W toku", Obszar: "Własne", Termin: "2026-12-15" },
  { Nazwa: "NetScope", Status: "Do zrobienia", Obszar: "Własne", Termin: "2027-02-15" },
  { Nazwa: "Strona Fanaberia", Status: "W toku", Obszar: "Klient", Termin: "2026-11-30" },
  { Nazwa: "Projekt z baz danych — drony", Status: "W toku", Obszar: "Studia", Termin: "2026-11-20" },
];

function widok(
  wiersze: Record<string, unknown>[] = WIERSZE,
  board: React.ComponentProps<typeof MProjects>["board"] = (onOpen) => (
    <button type="button" onClick={() => onOpen({ id: "row-4", values: {}, position: 3, deletedAt: null })}>
      TABLICA WEBU
    </button>
  ),
) {
  const strona = stronaTestowa("projects", "Projekty", wiersze);
  const blok = strona.blocks.find((b) => b.type === "table")!;
  const nowy = { id: "row-nowy", values: {}, position: 99, deletedAt: null };
  const api = {
    fields: blok.fields,
    allRows: blok.rows,
    readOnly: false,
    addRow: vi.fn(async () => nowy),
    updateCell: vi.fn(async () => true),
    deleteRow: vi.fn(async () => true),
    duplicateRow: vi.fn(async () => true),
    editRow: vi.fn(),
  };
  const { rerender } = render(<MProjects title="Projekty" api={api} today={DZIS} board={board} />);
  return { api, rerender, nowy, board };
}

const nazwy = () => screen.getAllByRole("button").map((b) => b.querySelector("b")?.textContent).filter(Boolean);

describe("MProjects (MNProjects)", () => {
  it("nagłówek: Wstecz do /wiecej, tytuł, podpis i cele dotyku", () => {
    widok();
    expect(screen.getByRole("link", { name: "Wstecz" })).toHaveAttribute("href", "/wiecej");
    expect(screen.getByRole("heading", { level: 1, name: "Projekty" })).toBeInTheDocument();
    expect(screen.getByText("6 projektów · 3 w toku")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj projekt" })).toHaveClass("size-11");
  });

  it("odmiana podpisu: 1 projekt, 2 projekty", () => {
    widok([{ Nazwa: "A", Status: "W toku" }]);
    expect(screen.getByText("1 projekt · 1 w toku")).toBeInTheDocument();
    cleanup();
    widok([{ Nazwa: "A" }, { Nazwa: "B" }]);
    expect(screen.getByText("2 projekty · 0 w toku")).toBeInTheDocument();
  });

  it("kolejność: W toku, Do zrobienia, Wstrzymane; w grupie termin rosnąco, bez terminu na końcu", () => {
    widok();
    expect(nazwy()).toEqual(["Projekt z baz danych — drony", "Strona Fanaberia", "rhytm v3", "NetScope", "Chainlock", "LeetRepeat"]);
  });

  it("termin: względny do 14 dni, rok tylko inny niż bieżący, repo albo „bez terminu”", () => {
    widok();
    expect(screen.getByText("do 20.11 · za 3 dni")).toBeInTheDocument();
    expect(screen.getByText("do 30.11 · za 13 dni")).toBeInTheDocument();
    expect(screen.getByText("do 15.12")).toBeInTheDocument();
    expect(screen.getByText("do 15.02.2027")).toBeInTheDocument();
    expect(screen.getByText("bez terminu")).toBeInTheDocument();
    expect(screen.getByText("Mejsooon/leetrepeat")).toBeInTheDocument();
  });

  it("repo bez protokołu: github.com/mejson/rhytm → mejson/rhytm", () => {
    widok([{ Nazwa: "rhytm", Repo: "github.com/mejson/rhytm" }]);
    expect(screen.getByText("mejson/rhytm")).toBeInTheDocument();
  });

  it("pilny termin (≤ 3 dni) pomarańczowy, dalszy nie", () => {
    widok();
    expect(screen.getByText("do 20.11 · za 3 dni")).toHaveClass("text-[#92400e]");
    expect(screen.getByText("do 30.11 · za 13 dni")).not.toHaveClass("text-[#92400e]");
  });

  it("dziś, jutro, przeterminowane; zrobiony projekt nie jest pilny", () => {
    widok([
      { Nazwa: "A", Status: "W toku", Termin: "2026-11-17" },
      { Nazwa: "B", Status: "W toku", Termin: "2026-11-18" },
      { Nazwa: "C", Status: "W toku", Termin: "2026-11-12" },
      { Nazwa: "D", Status: "Zrobione", Termin: "2026-11-16" },
    ]);
    expect(screen.getByText("do 17.11 · dziś")).toHaveClass("text-[#92400e]");
    expect(screen.getByText("do 18.11 · jutro")).toHaveClass("text-[#92400e]");
    expect(screen.getByText("do 12.11 · 5 dni temu")).toHaveClass("text-[#92400e]");
    expect(screen.getByText("do 16.11 · 1 dzień temu")).not.toHaveClass("text-[#92400e]");
  });

  it("plakietki Statusu i Obszaru pod nazwą", () => {
    widok();
    expect(screen.getAllByText("W toku")).toHaveLength(3);
    expect(screen.getByText("Studia")).toBeInTheDocument();
    expect(screen.getByText("Wstrzymane")).toBeInTheDocument();
  });

  it("szukajka zawęża po nazwie", async () => {
    const user = userEvent.setup();
    widok();
    await user.type(screen.getByRole("searchbox", { name: "Szukaj w projektach" }), "fanab");
    expect(nazwy()).toEqual(["Strona Fanaberia"]);
  });

  it("Tablica pokazuje tablicę webu zamiast listy", async () => {
    const user = userEvent.setup();
    widok();
    expect(screen.queryByText("TABLICA WEBU")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Tablica" }));
    expect(screen.getByText("TABLICA WEBU")).toBeInTheDocument();
    expect(screen.queryByText("Strona Fanaberia")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Lista" }));
    expect(screen.getByText("Strona Fanaberia")).toBeInTheDocument();
  });

  it("karta Tablicy otwiera ten sam arkusz Projekt co Lista", async () => {
    const user = userEvent.setup();
    widok();
    await user.click(screen.getByRole("radio", { name: "Tablica" }));
    await user.click(screen.getByRole("button", { name: "TABLICA WEBU" }));
    expect(screen.getByRole("dialog", { name: "Projekt" })).toBeInTheDocument();
  });

  it("bez tablicy (brak pola Statusu) nie ma przełącznika", () => {
    widok(WIERSZE, null);
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  });

  it("stuknięcie wiersza otwiera arkusz Projekt", async () => {
    const user = userEvent.setup();
    widok();
    await user.click(screen.getByRole("button", { name: /NetScope/ }));
    expect(screen.getByRole("dialog", { name: "Projekt" })).toBeInTheDocument();
  });

  it("„+” woła addRow i otwiera arkusz", async () => {
    const user = userEvent.setup();
    const { api, rerender, nowy, board } = widok();
    await user.click(screen.getByRole("button", { name: "Dodaj projekt" }));
    expect(api.addRow).toHaveBeenCalledTimes(1);
    rerender(<MProjects title="Projekty" api={{ ...api, allRows: [...api.allRows, nowy] }} today={DZIS} board={board} />);
    expect(screen.getByRole("dialog", { name: "Projekt" })).toBeInTheDocument();
  });
});
