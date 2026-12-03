import * as React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PhoneTableApi } from "../page-table";
import { stronaTestowa } from "../test-page";
import { MTableMenu } from "./m-table-menu";

const BEZ_WIDOKU: PhoneTableApi["view"] = { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: [] };

// Menu Książek: 6 pól; widok ma sort po Statusie malejąco, grupę Status, 1 filtr i ukrytą Ocenę
function menu(
  props: Partial<React.ComponentProps<typeof MTableMenu>> = {},
  widok: Partial<PhoneTableApi["view"]> | null = null,
  readOnly = false,
) {
  const blok = stronaTestowa("books", "Książki", []).blocks.find((b) => b.type === "table")!;
  const pole = (n: string) => blok.fields.find((f) => f.name === n)!;
  const api = {
    fields: blok.fields,
    view: {
      ...BEZ_WIDOKU,
      ...(widok ?? {
        sort: [{ field_id: pole("Status").id, dir: "desc" as const }],
        groupBy: pole("Status").id,
        filters: [{ field_id: pole("Status").id, op: "in" as const, value: [] }],
        hiddenFieldIds: [pole("Ocena").id],
      }),
    },
    patchView: vi.fn(async () => true),
    setGroupBy: vi.fn(async () => true),
    readOnly,
  };
  const onClose = vi.fn();
  render(<MTableMenu open title="Książki" api={api} onClose={onClose} {...props} />);
  return { api, pole, onClose };
}

const wiersz = (nazwa: string) => screen.getByRole("button", { name: new RegExp(`^${nazwa}`) });

describe("MTableMenu (MNTableMenu)", () => {
  it("wiersze pokazują sort, grupę, liczbę filtrów i widoczne kolumny", () => {
    menu();
    expect(screen.getByRole("dialog", { name: "Książki" })).toBeInTheDocument();
    expect(wiersz("Sortuj")).toHaveTextContent("Status ↓");
    expect(wiersz("Grupuj")).toHaveTextContent("Status");
    expect(wiersz("Kolumny")).toHaveTextContent("5 z 6");
  });

  it("bez widoku: sort i grupa „Brak”, filtr „Brak” (z obsługą filtra)", async () => {
    const user = userEvent.setup();
    const onFilter = vi.fn();
    const { onClose } = menu({ onFilter }, {});
    expect(wiersz("Sortuj")).toHaveTextContent("Brak");
    expect(wiersz("Grupuj")).toHaveTextContent("Brak");
    expect(wiersz("Filtr")).toHaveTextContent("Brak");
    expect(wiersz("Kolumny")).toHaveTextContent("6 z 6");
    await user.click(wiersz("Filtr"));
    expect(onFilter).toHaveBeenCalled();
    // Menu zamyka się samo, ekran otwiera tylko swój arkusz
    expect(onClose).toHaveBeenCalled();
  });

  it("Filtr: odmiana liczby aktywnych", () => {
    const f = { field_id: "x", op: "checked" as const };
    menu({ onFilter: vi.fn() }, { filters: [f] });
    expect(wiersz("Filtr")).toHaveTextContent("1 aktywny");
  });

  it("Filtr: 2 aktywne, a bez obsługi wiersza nie ma", () => {
    const f = { field_id: "x", op: "checked" as const };
    menu({ onFilter: vi.fn() }, { filters: [f, f] });
    expect(wiersz("Filtr")).toHaveTextContent("2 aktywne");
  });

  it("bez onFilter, onAddField i onImport ich wierszy nie ma; Kosz bez liczby", () => {
    menu();
    expect(screen.queryByRole("button", { name: /^Filtr/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Nowa kolumna/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Import z CSV/ })).toBeNull();
    expect(screen.getByRole("link", { name: /^Kosz/ })).toHaveAttribute("href", "/ustawienia/kosz");
    expect(screen.getByRole("link", { name: /^Kosz/ })).toHaveTextContent(/^Kosz$/);
  });

  it("Sortuj: pole ustawia sort, stuknięcie sortowanego pola odwraca kierunek, „Bez sortowania” czyści", async () => {
    const user = userEvent.setup();
    const { api, pole } = menu();
    await user.click(wiersz("Sortuj"));
    // Bez sekretów; Książki ich nie mają, więc wszystkie pola
    await user.click(screen.getByRole("menuitemradio", { name: /Tytuł/ }));
    expect(api.patchView).toHaveBeenLastCalledWith({ sort: [{ field_id: pole("Tytuł").id, dir: "asc" }] });
    await user.click(screen.getByRole("menuitemradio", { name: /Status/ }));
    expect(api.patchView).toHaveBeenLastCalledWith({ sort: [{ field_id: pole("Status").id, dir: "asc" }] });
    await user.click(screen.getByRole("menuitemradio", { name: "Bez sortowania" }));
    expect(api.patchView).toHaveBeenLastCalledWith({ sort: [] });
  });

  it("Sortuj: stuknięcie pola sortowanego rosnąco ustawia malejąco", async () => {
    const user = userEvent.setup();
    const blok = stronaTestowa("books", "Książki", []).blocks.find((b) => b.type === "table")!;
    const tytul = blok.fields.find((f) => f.name === "Tytuł")!;
    const { api } = menu({}, { sort: [{ field_id: tytul.id, dir: "asc" }] });
    expect(wiersz("Sortuj")).toHaveTextContent("Tytuł ↑");
    await user.click(wiersz("Sortuj"));
    await user.click(screen.getByRole("menuitemradio", { name: /Tytuł/ }));
    expect(api.patchView).toHaveBeenLastCalledWith({ sort: [{ field_id: tytul.id, dir: "desc" }] });
  });

  it("Grupuj: pola Wyboru i Statusu oraz „Brak”", async () => {
    const user = userEvent.setup();
    const { api, pole } = menu({}, {});
    await user.click(wiersz("Grupuj"));
    const opcje = screen.getAllByRole("menuitemradio").map((o) => o.textContent);
    expect(opcje).toEqual(["Brak", "Status"]);
    await user.click(screen.getByRole("menuitemradio", { name: "Status" }));
    expect(api.setGroupBy).toHaveBeenLastCalledWith(pole("Status").id);
    await user.click(screen.getByRole("menuitemradio", { name: "Brak" }));
    expect(api.setGroupBy).toHaveBeenLastCalledWith(null);
  });

  it("Kolumny: przełącznik ukrywa i pokazuje pole, tytuł jest wyłączony", async () => {
    const user = userEvent.setup();
    const { api, pole } = menu();
    await user.click(wiersz("Kolumny"));
    expect(screen.getByRole("switch", { name: "Tytuł" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("switch", { name: "Ocena" })).toHaveAttribute("aria-checked", "false");
    await user.click(screen.getByRole("switch", { name: "Autor" }));
    expect(api.patchView).toHaveBeenLastCalledWith({ hidden_field_ids: [pole("Ocena").id, pole("Autor").id] });
    await user.click(screen.getByRole("switch", { name: "Ocena" }));
    expect(api.patchView).toHaveBeenLastCalledWith({ hidden_field_ids: [] });
    await user.click(screen.getByRole("switch", { name: "Tytuł" }));
    expect(api.patchView).toHaveBeenCalledTimes(2);
  });

  it("Nowa kolumna i Import z CSV wołają obsługę, a przy readOnly ich nie ma", async () => {
    const user = userEvent.setup();
    const onAddField = vi.fn();
    const onImport = vi.fn();
    const { onClose } = menu({ onAddField, onImport, trashCount: 3 });
    await user.click(wiersz("Nowa kolumna"));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(wiersz("Import z CSV"));
    expect(onAddField).toHaveBeenCalled();
    expect(onImport).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("link", { name: /^Kosz/ })).toHaveTextContent("3");
  });

  it("readOnly ukrywa „Nowa kolumna” i „Import z CSV”", () => {
    menu({ onAddField: vi.fn(), onImport: vi.fn() }, null, true);
    expect(screen.queryByRole("button", { name: /^Nowa kolumna/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Import z CSV/ })).toBeNull();
  });

  it("„Ukryj moduł” woła akcję ukrycia", async () => {
    const user = userEvent.setup();
    const onHide = vi.fn();
    menu({ onHide });
    expect(wiersz("Ukryj moduł")).toHaveTextContent("Wróci w Więcej → Moduły");
    await user.click(wiersz("Ukryj moduł"));
    expect(onHide).toHaveBeenCalled();
  });

  it("„Nazwa, ikona i usunięcie strony” zamyka menu i otwiera menu strony", async () => {
    const user = userEvent.setup();
    const pageMenu = vi.fn((open: boolean) => (open ? <p>Menu strony</p> : null));
    const { onClose } = menu({ pageMenu });
    expect(screen.queryByText("Menu strony")).toBeNull();
    await user.click(wiersz("Nazwa, ikona i usunięcie strony"));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByText("Menu strony")).toBeInTheDocument();
  });

  it("✕ zamyka menu", async () => {
    const user = userEvent.setup();
    const { onClose } = menu();
    await user.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Zamknij" })[0]);
    expect(onClose).toHaveBeenCalled();
  });
});
