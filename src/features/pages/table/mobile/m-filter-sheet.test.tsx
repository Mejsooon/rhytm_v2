import * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PageField } from "../../fields";
import type { FilterCond } from "../../table-model";
import type { PhoneTableApi } from "../page-table";
import { stronaTestowa } from "../test-page";
import { MFilterSheet } from "./m-filter-sheet";

const DZIS = "2026-11-15";

// Trzy przeczytane (jedna w 2025, jedna 20 dni temu), dwie czytane, jedna na później
const WIERSZE: Record<string, unknown>[] = [
  { Tytuł: "Atomic Habits", Status: "Czytam" },
  { Tytuł: "Hacking", Status: "Czytam" },
  { Tytuł: "Deep Work", Status: "Przeczytane", Ocena: 4, Przeczytana: "2026-10-26" },
  { Tytuł: "Psychologia pieniędzy", Status: "Przeczytane", Ocena: 5, Przeczytana: "2026-03-02" },
  { Tytuł: "Diuna", Status: "Przeczytane", Ocena: 3, Przeczytana: "2025-06-15" },
  { Tytuł: "Clean Code", Status: "Chcę przeczytać" },
];

// Warunki widoku: lista albo funkcja budująca je z pól i opcji Statusu
function arkusz(
  warunki: FilterCond[] | ((pole: (n: string) => PageField, opcja: (n: string) => string) => FilterCond[]) = [],
) {
  const blok = stronaTestowa("books", "Książki", WIERSZE).blocks.find((b) => b.type === "table")!;
  const pole = (n: string) => blok.fields.find((f) => f.name === n)!;
  const opcja = (n: string) => pole("Status").config.options!.find((o) => o.label === n)!.id;
  const filters = typeof warunki === "function" ? warunki(pole, opcja) : warunki;
  const api = {
    fields: blok.fields,
    allRows: blok.rows,
    view: { name: "Wszystkie", filters, sort: [], groupBy: null, hiddenFieldIds: [] } as PhoneTableApi["view"],
    patchView: vi.fn(async () => true),
  };
  const onClose = vi.fn();
  const NOUN = ["książkę", "książki", "książek"] as const;
  const { rerender } = render(<MFilterSheet open api={api} noun={NOUN} today={DZIS} onClose={onClose} />);
  // Zamknięcie i ponowne otwarcie arkusza (ten sam widok)
  const otworz = (open: boolean) =>
    rerender(<MFilterSheet open={open} api={api} noun={NOUN} today={DZIS} onClose={onClose} />);
  return { api, pole, opcja, onClose, otworz };
}

const pokaz = () => screen.getByRole("button", { name: /^Pokaż/ });

describe("MFilterSheet (MNFilterSheet)", () => {
  it("chipy Statusu, segment Oceny i Daty budują warunki", async () => {
    const user = userEvent.setup();
    const { api, pole, opcja, onClose } = arkusz();
    await user.click(screen.getByRole("button", { name: "Przeczytane" }));
    await user.click(screen.getByRole("button", { name: "Czytam" }));
    await user.click(screen.getByRole("button", { name: "★ 4+" }));
    await user.click(screen.getByRole("button", { name: "W 2026" }));
    expect(screen.getByRole("button", { name: "★ 4+" })).toHaveAttribute("aria-pressed", "true");
    await user.click(pokaz());
    expect(api.patchView).toHaveBeenCalledTimes(1);
    expect(api.patchView).toHaveBeenCalledWith({
      filters: [
        { field_id: pole("Status").id, op: "in", value: [opcja("Przeczytane"), opcja("Czytam")] },
        { field_id: pole("Ocena").id, op: "gte", value: 4 },
        { field_id: pole("Przeczytana").id, op: "this_year" },
      ],
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("„Ostatnie 30 dni” to last_days 30; „Kiedykolwiek” i „Dowolna” usuwają warunek", async () => {
    const user = userEvent.setup();
    const { api, pole } = arkusz();
    await user.click(screen.getByRole("button", { name: "Ostatnie 30 dni" }));
    await user.click(screen.getByRole("button", { name: "★ 5" }));
    await user.click(screen.getByRole("button", { name: "Dowolna" }));
    await user.click(pokaz());
    expect(api.patchView).toHaveBeenCalledWith({ filters: [{ field_id: pole("Przeczytana").id, op: "last_days", value: 30 }] });
  });

  it("licznik „Pokaż N książek” zmienia się na żywo", async () => {
    const user = userEvent.setup();
    arkusz();
    expect(pokaz()).toHaveTextContent("Pokaż 6 książek");
    await user.click(screen.getByRole("button", { name: "Przeczytane" }));
    expect(pokaz()).toHaveTextContent("Pokaż 3 książki");
    await user.click(screen.getByRole("button", { name: "Ostatnie 30 dni" }));
    expect(pokaz()).toHaveTextContent("Pokaż 1 książkę");
    await user.click(screen.getByRole("button", { name: "Kiedykolwiek" }));
    await user.click(screen.getByRole("button", { name: "Czytam" }));
    await user.click(screen.getByRole("button", { name: "Chcę przeczytać" }));
    expect(pokaz()).toHaveTextContent("Pokaż 6 książek");
    await user.click(screen.getByRole("button", { name: "Czytam" }));
    expect(pokaz()).toHaveTextContent("Pokaż 4 książki");
  });

  it("obce warunki (tekst z webu) zostają przy zapisie i liczą się w plakietce", async () => {
    const user = userEvent.setup();
    // Autor (pole tekstowe) — arkusz go nie pokazuje
    const { api, pole } = arkusz((p) => [{ field_id: p("Autor").id, op: "contains", value: "Cal" }]);
    const autor = { field_id: pole("Autor").id, op: "contains", value: "Cal" };
    expect(screen.getByText("1 aktywny")).toBeInTheDocument();
    expect(pokaz()).toHaveTextContent("Pokaż 0 książek");
    await user.click(screen.getByRole("button", { name: "★ 3+" }));
    expect(screen.getByText("2 aktywne")).toBeInTheDocument();
    await user.click(pokaz());
    expect(api.patchView).toHaveBeenCalledWith({ filters: [autor, { field_id: pole("Ocena").id, op: "gte", value: 3 }] });
  });

  it("stan z widoku: zaznaczone chipy i segmenty, plakietka „1 aktywny”", () => {
    arkusz((p, o) => [{ field_id: p("Status").id, op: "in", value: [o("Czytam")] }]);
    expect(screen.getByText("1 aktywny")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Czytam" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Dowolna" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Kiedykolwiek" })).toHaveAttribute("aria-pressed", "true");
    expect(pokaz()).toHaveTextContent("Pokaż 2 książki");
  });

  it("„Wyczyść” zapisuje pusty filtr", async () => {
    const user = userEvent.setup();
    const { api, onClose } = arkusz([{ field_id: "x", op: "contains", value: "a" }]);
    await user.click(screen.getByRole("button", { name: "Wyczyść" }));
    expect(api.patchView).toHaveBeenCalledTimes(1);
    expect(api.patchView).toHaveBeenCalledWith({ filters: [] });
    expect(onClose).toHaveBeenCalled();
  });

  it("obcy warunek na polu segmentu: nic nie jest wciśnięte; obce gte 2 i not_in przeżywają edycję", async () => {
    const user = userEvent.setup();
    const { api, pole, opcja } = arkusz((p, o) => [
      { field_id: p("Ocena").id, op: "gte", value: 2 },
      { field_id: p("Przeczytana").id, op: "last_days", value: 7 },
      { field_id: p("Status").id, op: "not_in", value: [o("Chcę przeczytać")] },
    ]);
    for (const n of ["Dowolna", "★ 3+", "★ 4+", "★ 5", "Kiedykolwiek", "W 2026", "Ostatnie 30 dni"]) {
      expect(screen.getByRole("button", { name: n })).toHaveAttribute("aria-pressed", "false");
    }
    await user.click(screen.getByRole("button", { name: "★ 4+" }));
    await user.click(screen.getByRole("button", { name: "Czytam" }));
    expect(screen.getByRole("button", { name: "★ 4+" })).toHaveAttribute("aria-pressed", "true");
    await user.click(pokaz());
    expect(api.patchView).toHaveBeenCalledWith({
      filters: [
        { field_id: pole("Ocena").id, op: "gte", value: 2 },
        { field_id: pole("Przeczytana").id, op: "last_days", value: 7 },
        { field_id: pole("Status").id, op: "not_in", value: [opcja("Chcę przeczytać")] },
        { field_id: pole("Ocena").id, op: "gte", value: 4 },
        { field_id: pole("Status").id, op: "in", value: [opcja("Czytam")] },
      ],
    });
  });

  it("zamknięcie bez zapisu odrzuca szkic; ponowne otwarcie pokazuje zapisany widok", async () => {
    const user = userEvent.setup();
    const { api, onClose, otworz } = arkusz((p) => [{ field_id: p("Ocena").id, op: "gte", value: 5 }]);
    await user.click(screen.getByRole("button", { name: "★ 3+" }));
    await user.click(screen.getByRole("button", { name: "Przeczytane" }));
    // ✕ arkusza (FormDialog ma też własny „Zamknij” dla webu)
    await user.click(screen.getAllByRole("button", { name: "Zamknij" })[0]);
    expect(onClose).toHaveBeenCalled();
    expect(api.patchView).not.toHaveBeenCalled();
    otworz(false);
    otworz(true);
    expect(screen.getByRole("button", { name: "★ 5" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "★ 3+" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Przeczytane" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("1 aktywny")).toBeInTheDocument();
  });

  it("bez warunków nie ma plakietki", () => {
    arkusz();
    expect(screen.queryByText(/aktywn/)).not.toBeInTheDocument();
  });
});
