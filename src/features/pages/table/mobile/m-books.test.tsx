import * as React from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PageField } from "../../fields";
import type { PageRow } from "../../table-model";
import type { PhoneTableApi } from "../page-table";
import { stronaTestowa } from "../test-page";
import { MBooks } from "./m-books";

const DZIS = "2026-11-15";

// Dwie czytane, trzy przeczytane (jedna w 2025), jedna na później
const WIERSZE: Record<string, unknown>[] = [
  { Tytuł: "Atomic Habits", Autor: "James Clear", Status: "Czytam", Postęp: 62 },
  { Tytuł: "Hacking", Autor: "Jon Erickson", Status: "Czytam" },
  { Tytuł: "Deep Work", Autor: "Cal Newport", Status: "Przeczytane", Ocena: 4, Przeczytana: "2026-10-12" },
  { Tytuł: "Psychologia pieniędzy", Autor: "Morgan Housel", Status: "Przeczytane", Ocena: 5, Przeczytana: "2026-11-02" },
  { Tytuł: "Diuna", Autor: "Frank Herbert", Status: "Przeczytane", Ocena: 3, Przeczytana: "2025-06-15" },
  { Tytuł: "Clean Code", Autor: "Robert C. Martin", Status: "Chcę przeczytać", Ocena: 0 },
];

const BEZ_WIDOKU: PhoneTableApi["view"] = { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: [] };

// `widokTelefonu` dostaje pola i wiersze bloku i zwraca wiersze aktywnego widoku (api.rows), sam widok i dodatkowe pola
function widok(
  wiersze: Record<string, unknown>[] = WIERSZE,
  bezPostepu = false,
  widokTelefonu?: (
    fields: PageField[],
    rows: PageRow[],
  ) => { rows?: PageRow[]; allRows?: PageRow[]; view?: Partial<PhoneTableApi["view"]>; fields?: PageField[] },
) {
  const strona = stronaTestowa("books", "Książki", wiersze);
  const blok = strona.blocks.find((b) => b.type === "table")!;
  const pola = bezPostepu ? blok.fields.filter((f) => f.name !== "Postęp") : blok.fields;
  const zmiana = widokTelefonu?.(pola, blok.rows) ?? {};
  const fields = zmiana.fields ?? pola;
  const nowy = { id: "row-nowy", values: {}, position: 99, deletedAt: null };
  const api = {
    fields,
    rows: zmiana.rows ?? blok.rows,
    view: { ...BEZ_WIDOKU, ...zmiana.view },
    patchView: vi.fn(async () => true),
    setGroupBy: vi.fn(async () => true),
    addField: vi.fn(async () => true),
    importCsv: vi.fn(async () => true),
    allRows: zmiana.allRows ?? blok.rows,
    readOnly: false,
    addRow: vi.fn(async () => nowy),
    updateCell: vi.fn(async () => true),
    deleteRow: vi.fn(async () => true),
    duplicateRow: vi.fn(async () => true),
    editRow: vi.fn(),
  };
  const { rerender } = render(<MBooks title="Książki" api={api} today={DZIS} />);
  return { api, blok, rerender, nowy };
}

const tytuly = () => screen.getAllByRole("button").map((b) => b.querySelector("b")?.textContent).filter(Boolean);

describe("MBooks (MNBooks)", () => {
  it("nagłówek: Wstecz do /wiecej, tytuł i podpis z odmianą", () => {
    widok();
    expect(screen.getByRole("link", { name: "Wstecz" })).toHaveAttribute("href", "/wiecej");
    expect(screen.getByRole("heading", { level: 1, name: "Książki" })).toBeInTheDocument();
    // Przeczytane w 2026: dwie (Diuna jest z 2025)
    expect(screen.getByText("6 książek · 2 przeczytane w 2026")).toBeInTheDocument();
  });

  it("odmiana podpisu: 1 książka, 2 książki, 5 książek", () => {
    const w = (n: number) => Array.from({ length: n }, (_, i) => ({ Tytuł: `K${i}`, Status: "Przeczytane", Przeczytana: "2026-01-02" }));
    widok(w(1));
    expect(screen.getByText("1 książka · 1 przeczytana w 2026")).toBeInTheDocument();
    cleanup();
    widok(w(2));
    expect(screen.getByText("2 książki · 2 przeczytane w 2026")).toBeInTheDocument();
    cleanup();
    widok(w(5));
    expect(screen.getByText("5 książek · 5 przeczytanych w 2026")).toBeInTheDocument();
  });

  it("cele dotyku: Wstecz i „+” 44 px, chipy z polem 44 px", () => {
    widok();
    expect(screen.getByRole("link", { name: "Wstecz" })).toHaveClass("max-[799px]:w-11");
    expect(screen.getByRole("button", { name: "Dodaj książkę" })).toHaveClass("size-11");
    expect(screen.getByRole("button", { name: "Wszystkie" })).toHaveClass("after:-inset-y-1");
  });

  it("grupy w kolejności Czytam, Przeczytane (data malejąco), Chcę przeczytać", () => {
    widok();
    expect(tytuly()).toEqual(["Atomic Habits", "Hacking", "Psychologia pieniędzy", "Deep Work", "Diuna", "Clean Code"]);
    expect(screen.getByText("Morgan Housel · 2.11")).toBeInTheDocument();
    expect(screen.getByText("James Clear")).toBeInTheDocument();
  });

  it("chipy filtrują listę", async () => {
    const user = userEvent.setup();
    widok();
    await user.click(screen.getByRole("button", { name: "Czytam 2" }));
    expect(tytuly()).toEqual(["Atomic Habits", "Hacking"]);
    expect(screen.getByRole("button", { name: "Czytam 2" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Do przeczytania 1" }));
    expect(tytuly()).toEqual(["Clean Code"]);
    // Chip roku: przeczytane w bieżącym roku (Diuna z 2025 odpada)
    await user.click(screen.getByRole("button", { name: "2026 2" }));
    expect(tytuly()).toEqual(["Psychologia pieniędzy", "Deep Work"]);
    await user.click(screen.getByRole("button", { name: "Wszystkie" }));
    expect(tytuly()).toHaveLength(6);
  });

  it("szukajka zawęża po tytule i autorze", async () => {
    const user = userEvent.setup();
    widok();
    await user.type(screen.getByRole("searchbox", { name: "Szukaj w książkach" }), "newport");
    expect(tytuly()).toEqual(["Deep Work"]);
  });

  it("karty: tylko bieżący rok i oceny > 0", () => {
    widok();
    const przeczytane = screen.getByText("Przeczytane w 2026").parentElement!;
    expect(within(przeczytane).getByText("2")).toBeInTheDocument();
    expect(within(przeczytane).getByText("ostatnia: Psychologia pieniędzy")).toBeInTheDocument();
    const srednia = screen.getByText("Średnia ocena").parentElement!;
    // (4 + 5 + 3) / 3 = 4,0; zero z Clean Code się nie liczy
    expect(within(srednia).getByText("4,0")).toBeInTheDocument();
    expect(within(srednia).getByText("3 oceny")).toBeInTheDocument();
  });

  it("Czytam z postępem: pasek i 62%; gwiazdki przy przeczytanych", () => {
    widok();
    expect(screen.getByText("62%")).toBeInTheDocument();
    expect(screen.getAllByTestId("postep")).toHaveLength(1);
    expect(screen.getByLabelText("5 na 5")).toBeInTheDocument();
    expect(screen.getByLabelText("4 na 5")).toBeInTheDocument();
  });

  it("bez pola Postęp nie ma paska", () => {
    widok(WIERSZE.map((w) => Object.fromEntries(Object.entries(w).filter(([k]) => k !== "Postęp"))), true);
    expect(screen.queryByText("62%")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId("postep")).toHaveLength(0);
  });

  it("stuknięcie wiersza otwiera arkusz Książka", async () => {
    const user = userEvent.setup();
    widok();
    await user.click(screen.getByRole("button", { name: /Deep Work/ }));
    expect(screen.getByRole("dialog", { name: "Książka" })).toBeInTheDocument();
  });

  it("„+” woła addRow i otwiera arkusz", async () => {
    const user = userEvent.setup();
    const { api, rerender, nowy } = widok();
    await user.click(screen.getByRole("button", { name: "Dodaj książkę" }));
    expect(api.addRow).toHaveBeenCalledTimes(1);
    // Magazyn dopisuje nowy wiersz do allRows: arkusz otwiera się na nim
    rerender(<MBooks title="Książki" api={{ ...api, allRows: [...api.allRows, nowy] }} today={DZIS} />);
    expect(screen.getByRole("dialog", { name: "Książka" })).toBeInTheDocument();
  });

  it("lista z wierszy aktywnego widoku (filtr ukrywa), liczniki dalej ze wszystkich", () => {
    const tytulRow = (fields: PageField[], r: PageRow) => r.values[fields.find((f) => f.isTitle)!.id];
    widok(WIERSZE, false, (fields, rows) => ({
      rows: rows.filter((r) => tytulRow(fields, r) !== "Hacking"),
      view: { filters: [{ field_id: fields[0].id, op: "not_equals", value: "Hacking" }] },
    }));
    expect(tytuly()).toEqual(["Atomic Habits", "Psychologia pieniędzy", "Deep Work", "Diuna", "Clean Code"]);
    expect(screen.getByText("6 książek · 2 przeczytane w 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Czytam 2" })).toBeInTheDocument();
  });

  it("sort widoku zmienia kolejność w grupie (Przeczytane bez własnego sortu po dacie)", () => {
    widok(WIERSZE, false, (fields, rows) => {
      const tytul = fields.find((f) => f.isTitle)!;
      return {
        rows: rows.slice().sort((a, b) => String(a.values[tytul.id]).localeCompare(String(b.values[tytul.id]))),
        view: { sort: [{ field_id: tytul.id, dir: "asc" }] },
      };
    });
    expect(tytuly()).toEqual(["Atomic Habits", "Hacking", "Deep Work", "Diuna", "Psychologia pieniędzy", "Clean Code"]);
  });

  it("grupy według view.groupBy, gdy to pole Wyboru; inne pole grupy zostawia grupy Statusu", () => {
    const gatunek: PageField = {
      id: "f-gatunek",
      name: "Gatunek",
      type: "select",
      position: 99,
      isTitle: false,
      config: {
        options: [
          { id: "g-1", label: "Poradnik", color: "blue" },
          { id: "g-2", label: "Powieść", color: "green" },
        ],
      },
    };
    const zGatunkiem = (fields: PageField[], rows: PageRow[]) => {
      const tytul = fields.find((f) => f.isTitle)!;
      const powiesci = ["Diuna", "Hacking"];
      return rows.map((r) => ({ ...r, values: { ...r.values, [gatunek.id]: powiesci.includes(String(r.values[tytul.id])) ? "g-2" : r.values[tytul.id] === "Clean Code" ? null : "g-1" } }));
    };
    widok(WIERSZE, false, (fields, rows) => {
      const wiersze = zGatunkiem(fields, rows);
      return { fields: [...fields, gatunek], rows: wiersze, allRows: wiersze, view: { groupBy: gatunek.id } };
    });
    const sekcje = screen.getAllByRole("region");
    expect(sekcje.map((s) => s.getAttribute("aria-label"))).toEqual(["Poradnik", "Powieść", "Bez wartości"]);
    expect(within(sekcje[1]).getAllByRole("button").map((b) => b.querySelector("b")?.textContent)).toEqual(["Hacking", "Diuna"]);
    cleanup();
    // Grupa po polu tekstowym (Autor): zostają grupy Statusu
    widok(WIERSZE, false, (fields) => ({ view: { groupBy: fields.find((f) => f.name === "Autor")!.id } }));
    expect(screen.getAllByRole("region").map((s) => s.getAttribute("aria-label"))).toEqual(["Czytam", "Przeczytane", "Chcę przeczytać"]);
  });

  it("pusty wynik przy filtrze widoku: „Brak wyników” i „Wyczyść filtr” czyści filtry widoku", async () => {
    const user = userEvent.setup();
    const { api } = widok(WIERSZE, false, (fields) => ({
      rows: [],
      view: { filters: [{ field_id: fields[0].id, op: "contains", value: "zzz" }] },
    }));
    expect(screen.getByText("Brak wyników")).toBeInTheDocument();
    const wyczysc = screen.getByRole("button", { name: "Wyczyść filtr" });
    expect(wyczysc).toHaveClass("min-h-11");
    await user.click(wyczysc);
    expect(api.patchView).toHaveBeenCalledWith({ filters: [] });
  });

  it("„+” jest wyłączony, dopóki addRow trwa (podwójne stuknięcie nie dodaje dwóch książek)", async () => {
    const user = userEvent.setup();
    const { api, nowy } = widok();
    let rozwiaz!: (v: typeof nowy) => void;
    api.addRow.mockImplementationOnce(() => new Promise((r) => (rozwiaz = r)));
    const plus = screen.getByRole("button", { name: "Dodaj książkę" });
    await user.click(plus);
    await user.click(plus);
    expect(api.addRow).toHaveBeenCalledTimes(1);
    expect(plus).toBeDisabled();
    await act(async () => rozwiaz(nowy));
    expect(plus).toBeEnabled();
  });

  it("Więcej → Filtr otwiera arkusz filtra z licznikiem książek", async () => {
    const user = userEvent.setup();
    widok();
    await user.click(screen.getByRole("button", { name: "Więcej" }));
    await user.click(screen.getByRole("button", { name: /^Filtr/ }));
    const arkusz = screen.getByRole("dialog", { name: "Filtr" });
    expect(within(arkusz).getByRole("button", { name: /^Pokaż/ })).toHaveTextContent("Pokaż 6 książek");
  });

  it("Więcej → Nowa kolumna otwiera arkusz i zakłada pole przez api.addField", async () => {
    const user = userEvent.setup();
    const { api } = widok();
    await user.click(screen.getByRole("button", { name: "Więcej" }));
    await user.click(screen.getByRole("button", { name: /^Nowa kolumna/ }));
    const arkusz = screen.getByRole("dialog", { name: "Nowa kolumna" });
    await user.type(within(arkusz).getByLabelText("Nazwa kolumny"), "Gatunek");
    await user.click(within(arkusz).getByRole("button", { name: "Dodaj kolumnę" }));
    expect(api.addField).toHaveBeenCalledWith({ name: "Gatunek", type: "text", config: {} });
  });
});
