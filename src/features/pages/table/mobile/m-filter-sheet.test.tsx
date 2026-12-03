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
  render(<MFilterSheet open api={api} noun="książek" today={DZIS} onClose={onClose} />);
  return { api, pole, opcja, onClose };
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
    expect(pokaz()).toHaveTextContent("Pokaż 3 książek");
    await user.click(screen.getByRole("button", { name: "Ostatnie 30 dni" }));
    expect(pokaz()).toHaveTextContent("Pokaż 1 książek");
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
    expect(pokaz()).toHaveTextContent("Pokaż 2 książek");
  });

  it("„Wyczyść” zapisuje pusty filtr", async () => {
    const user = userEvent.setup();
    const { api, onClose } = arkusz([{ field_id: "x", op: "contains", value: "a" }]);
    await user.click(screen.getByRole("button", { name: "Wyczyść" }));
    expect(api.patchView).toHaveBeenCalledTimes(1);
    expect(api.patchView).toHaveBeenCalledWith({ filters: [] });
    expect(onClose).toHaveBeenCalled();
  });

  it("bez warunków nie ma plakietki", () => {
    arkusz();
    expect(screen.queryByText(/aktywn/)).not.toBeInTheDocument();
  });
});
