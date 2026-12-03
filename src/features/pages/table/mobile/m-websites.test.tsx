import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PageField } from "../../fields";
import type { PageRow } from "../../table-model";
import type { PhoneTableApi } from "../page-table";
import { stronaTestowa } from "../test-page";
import { MWebsites } from "./m-websites";

const DZIS = "2026-11-17";

// Dane makiety MNWebsites
const WIERSZE: Record<string, unknown>[] = [
  { Nazwa: "Fanaberia", URL: "https://fanaberia.photo/", Klient: "Fanaberia", Status: "Na żywo", Hosting: "Framer" },
  { Nazwa: "rhytm", URL: "https://rhytm-delta.vercel.app", Klient: "własna", Status: "Na żywo", Hosting: "Vercel" },
  { Nazwa: "Portfolio", URL: "mejson.dev", Klient: "własna", Status: "W budowie", Hosting: "Next.js" },
  { Nazwa: "rhytm — landing", URL: "http://rhytm.pl/", Klient: "własna", Status: "W budowie", Hosting: "Framer" },
  { Nazwa: "Kwiaciarnia Lena", URL: "https://kwiaciarnia-lena.pl", Klient: "Kwiaciarnia Lena", Status: "Wycena", Hosting: "Framer" },
];

const BEZ_WIDOKU: PhoneTableApi["view"] = { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: [] };

function widok(
  wiersze: Record<string, unknown>[] = WIERSZE,
  // Wiersze aktywnego widoku (api.rows) i sam widok z pól i wierszy bloku
  widokTelefonu?: (fields: PageField[], rows: PageRow[]) => { rows?: PageRow[]; view?: Partial<PhoneTableApi["view"]> },
) {
  const strona = stronaTestowa("websites", "Strony WWW", wiersze);
  const blok = strona.blocks.find((b) => b.type === "table")!;
  const zmiana = widokTelefonu?.(blok.fields, blok.rows) ?? {};
  const nowy = { id: "row-nowy", values: {}, position: 99, deletedAt: null };
  const api = {
    fields: blok.fields,
    rows: zmiana.rows ?? blok.rows,
    view: { ...BEZ_WIDOKU, ...zmiana.view },
    patchView: vi.fn(async () => true),
    setGroupBy: vi.fn(async () => true),
    addField: vi.fn(async () => true),
    importCsv: vi.fn(async () => true),
    allRows: blok.rows,
    readOnly: false,
    addRow: vi.fn(async () => nowy),
    updateCell: vi.fn(async () => true),
    deleteRow: vi.fn(async () => true),
    duplicateRow: vi.fn(async () => true),
    editRow: vi.fn(),
  };
  const { rerender } = render(<MWebsites title="Strony WWW" api={api} today={DZIS} />);
  return { api, rerender, nowy };
}

const nazwy = () => screen.getAllByRole("button").map((b) => b.querySelector("b")?.textContent).filter(Boolean);

describe("MWebsites (MNWebsites)", () => {
  it("nagłówek: Wstecz do /wiecej, tytuł, podpis i cele dotyku", () => {
    widok();
    expect(screen.getByRole("link", { name: "Wstecz" })).toHaveAttribute("href", "/wiecej");
    expect(screen.getByRole("heading", { level: 1, name: "Strony WWW" })).toBeInTheDocument();
    expect(screen.getByText("5 stron · 2 na żywo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj stronę" })).toHaveClass("size-11");
  });

  it("odmiana podpisu: 1 strona, 2 strony, 22 strony", () => {
    widok([{ Nazwa: "A", Status: "Na żywo" }]);
    expect(screen.getByText("1 strona · 1 na żywo")).toBeInTheDocument();
    cleanup();
    widok([{ Nazwa: "A" }, { Nazwa: "B" }]);
    expect(screen.getByText("2 strony · 0 na żywo")).toBeInTheDocument();
    cleanup();
    widok(Array.from({ length: 22 }, (_, i) => ({ Nazwa: `S${i}` })));
    expect(screen.getByText("22 strony · 0 na żywo")).toBeInTheDocument();
  });

  it("kolejność jak w tabeli, linia opisu „adres · klient · hosting” bez protokołu i końcowego /", () => {
    widok();
    expect(nazwy()).toEqual(["Fanaberia", "rhytm", "Portfolio", "rhytm — landing", "Kwiaciarnia Lena"]);
    expect(screen.getByText("fanaberia.photo · Fanaberia · Framer")).toBeInTheDocument();
    expect(screen.getByText("rhytm-delta.vercel.app · własna · Vercel")).toBeInTheDocument();
    expect(screen.getByText("rhytm.pl · własna · Framer")).toBeInTheDocument();
  });

  it("linia opisu pomija puste części", () => {
    widok([{ Nazwa: "A", URL: "https://a.pl/", Klient: "  " }, { Nazwa: "B", Klient: "Ola" }]);
    // Hosting ma domyślną opcję szablonu tylko przy tworzeniu przez UI; tu jest pusty
    expect(screen.getByText("a.pl")).toBeInTheDocument();
    expect(screen.getByText("Ola")).toBeInTheDocument();
  });

  it("plakietki Statusu w tonach makiety", () => {
    widok([...WIERSZE, { Nazwa: "Stara", Status: "Wstrzymana" }]);
    expect(screen.getAllByText("Na żywo")[0]).toHaveClass("text-[#15803d]");
    expect(screen.getAllByText("W budowie")[0]).toHaveClass("text-[#1d4ed8]");
    expect(screen.getByText("Wycena")).toHaveClass("text-[#92400e]");
    expect(screen.getByText("Wstrzymana")).toHaveClass("text-[#52525b]");
  });

  it("szukajka zawęża po nazwie i po adresie", async () => {
    const user = userEvent.setup();
    widok();
    const pole = screen.getByRole("searchbox", { name: "Szukaj stron" });
    await user.type(pole, "kwiac");
    expect(nazwy()).toEqual(["Kwiaciarnia Lena"]);
    await user.clear(pole);
    await user.type(pole, "mejson.dev");
    expect(nazwy()).toEqual(["Portfolio"]);
  });

  it("lista z wierszy aktywnego widoku: filtr ukrywa, sort zmienia kolejność, podpis ze wszystkich", () => {
    widok(WIERSZE, (fields, rows) => {
      const n = fields.find((f) => f.isTitle)!;
      return {
        rows: rows.filter((r) => r.values[n.id] !== "rhytm").sort((a, b) => String(a.values[n.id]).localeCompare(String(b.values[n.id]))),
        view: { sort: [{ field_id: n.id, dir: "asc" }], filters: [{ field_id: n.id, op: "not_equals", value: "rhytm" }] },
      };
    });
    expect(nazwy()).toEqual(["Fanaberia", "Kwiaciarnia Lena", "Portfolio", "rhytm — landing"]);
    expect(screen.getByText("5 stron · 2 na żywo")).toBeInTheDocument();
  });

  it("pusty wynik przy filtrze widoku: „Brak wyników” i „Wyczyść filtr”", async () => {
    const user = userEvent.setup();
    const { api } = widok(WIERSZE, (fields) => ({
      rows: [],
      view: { filters: [{ field_id: fields[0].id, op: "contains", value: "zzz" }] },
    }));
    expect(screen.getByText("Brak wyników")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Wyczyść filtr" }));
    expect(api.patchView).toHaveBeenCalledWith({ filters: [] });
  });

  it("stuknięcie wiersza otwiera arkusz Strona WWW", async () => {
    const user = userEvent.setup();
    widok();
    await user.click(screen.getByRole("button", { name: /Portfolio/ }));
    expect(screen.getByRole("dialog", { name: "Strona WWW" })).toBeInTheDocument();
  });

  it("„+” woła addRow i otwiera arkusz", async () => {
    const user = userEvent.setup();
    const { api, rerender, nowy } = widok();
    await user.click(screen.getByRole("button", { name: "Dodaj stronę" }));
    expect(api.addRow).toHaveBeenCalledTimes(1);
    rerender(<MWebsites title="Strony WWW" api={{ ...api, allRows: [...api.allRows, nowy] }} today={DZIS} />);
    expect(screen.getByRole("dialog", { name: "Strona WWW" })).toBeInTheDocument();
  });
});
