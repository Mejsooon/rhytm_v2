import * as React from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PageField } from "../../fields";
import type { PageRow } from "../../table-model";
import type { PhoneTableApi } from "../page-table";
import { stronaTestowa } from "../test-page";
import { MSubs } from "./m-subs";

const DZIS = "2026-11-15";

// Cztery aktywne (Netflix jutro, Spotify za 7 dni, Claude 5 gru, Google One roczny w marcu) i wstrzymany Disney+
const WIERSZE: Record<string, unknown>[] = [
  { Nazwa: "Google One", "Kwota cykliczna": { amount: 99.99, cycle: "year" }, "Data odnowienia": "2027-03-12", Kategoria: "Chmura", Aktywna: true },
  { Nazwa: "Netflix", "Kwota cykliczna": { amount: 43, cycle: "month" }, "Data odnowienia": "2026-11-16", Kategoria: "Rozrywka", Aktywna: true },
  { Nazwa: "Disney+", "Kwota cykliczna": { amount: 37.99, cycle: "month" }, "Data odnowienia": "2026-12-01", Kategoria: "Rozrywka", Aktywna: false },
  { Nazwa: "Spotify", "Kwota cykliczna": { amount: 23.99, cycle: "month" }, "Data odnowienia": "2026-11-22", Kategoria: "Rozrywka", Aktywna: true },
  { Nazwa: "Claude", "Kwota cykliczna": { amount: 99, cycle: "month" }, "Data odnowienia": "2026-12-05", Kategoria: "Praca", Aktywna: true },
];

const BEZ_WIDOKU: PhoneTableApi["view"] = { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: [] };

function widok(
  wiersze: Record<string, unknown>[] = WIERSZE,
  // Wiersze aktywnego widoku (api.rows) i sam widok z pól i wierszy bloku
  widokTelefonu?: (fields: PageField[], rows: PageRow[]) => { rows?: PageRow[]; view?: Partial<PhoneTableApi["view"]> },
) {
  const strona = stronaTestowa("subscriptions", "Subskrypcje", wiersze);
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
  const { rerender } = render(<MSubs title="Subskrypcje" api={api} today={DZIS} />);
  return { api, blok, rerender };
}

const lista = () => screen.getByRole("group", { name: "Lista subskrypcji" });
const nazwyListy = () => within(lista()).getAllByRole("button").map((b) => b.querySelector("b")?.textContent);
const kolejka = () => screen.getByRole("region", { name: "Najbliższe odnowienia" });

describe("MSubs (MNSubs)", () => {
  it("nagłówek: tytuł, podpis z liczbą aktywnych i czarny „+” bez „Wstecz”", () => {
    widok();
    expect(screen.getByRole("heading", { level: 1, name: "Subskrypcje" })).toBeInTheDocument();
    expect(screen.getByText("4 aktywne")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj subskrypcję" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Wstecz" })).toBeNull();
  });

  it("odmiana podpisu: 1 aktywna, 5 aktywnych", () => {
    widok(WIERSZE.slice(0, 1));
    expect(screen.getByText("1 aktywna")).toBeInTheDocument();
    cleanup();
    const piec = Array.from({ length: 5 }, (_, i) => ({ Nazwa: `S${i}`, "Kwota cykliczna": { amount: 1, cycle: "month" }, Aktywna: true }));
    widok(piec);
    expect(screen.getByText("5 aktywnych")).toBeInTheDocument();
  });

  it("suma: miesięcznie aktywne (roczne jako 1/12), przełącznik Rok pokazuje sumę roczną", async () => {
    const user = userEvent.setup();
    widok();
    // 43 + 23,99 + 99 + 99,99 / 12 = 174,32 zł; wstrzymany Disney+ nie wchodzi
    expect(screen.getByText("Miesięcznie")).toBeInTheDocument();
    expect(screen.getByText("174,32 zł")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Rok" }));
    expect(screen.getByText("Rocznie")).toBeInTheDocument();
    expect(screen.getByText("2 091,87 zł")).toBeInTheDocument();
  });

  it("legenda kategorii: kwoty zaokrąglone do złotych, od największej; pasek ma odcinek na kategorię", async () => {
    const user = userEvent.setup();
    widok();
    const legenda = screen.getByTestId("legenda");
    expect([...legenda.children].map((e) => e.textContent)).toEqual(["Praca 99 zł", "Rozrywka 67 zł", "Chmura 8 zł"]);
    expect(screen.getByTestId("pasek").children).toHaveLength(3);
    await user.click(screen.getByRole("radio", { name: "Rok" }));
    expect([...screen.getByTestId("legenda").children].map((e) => e.textContent)).toEqual(["Praca 1188 zł", "Rozrywka 804 zł", "Chmura 100 zł"]);
  });

  it("kolejka odnowień: tylko aktywne z datą, po dacie, czas „jutro” / „za N dni” / dzień i miesiąc", () => {
    widok();
    const karty = within(kolejka()).getAllByRole("button");
    expect(karty.map((k) => k.textContent)).toEqual([
      "NNetflixjutro · 43,00 zł",
      "SSpotifyza 7 dni · 23,99 zł",
      "CClaude5 gru · 99,00 zł",
      "GGoogle One12 mar · 99,99 zł",
    ]);
  });

  it("kolejka odnowień: najwyżej 6 kart", () => {
    const osiem = Array.from({ length: 8 }, (_, i) => ({
      Nazwa: `S${i}`,
      "Kwota cykliczna": { amount: 10, cycle: "month" },
      "Data odnowienia": `2026-11-${20 + i}`,
      Aktywna: true,
    }));
    widok(osiem);
    expect(within(kolejka()).getAllByRole("button")).toHaveLength(6);
  });

  it("chipy kategorii z liczbą filtrują listę; Wszystkie przywraca", async () => {
    const user = userEvent.setup();
    widok();
    expect(screen.getByRole("button", { name: "Wszystkie 5" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /^Sport/ })).toBeNull();
    // Aktywne po dacie, wstrzymane na końcu
    expect(nazwyListy()).toEqual(["Netflix", "Spotify", "Claude", "Google One", "Disney+"]);
    await user.click(screen.getByRole("button", { name: "Rozrywka 3" }));
    expect(nazwyListy()).toEqual(["Netflix", "Spotify", "Disney+"]);
    await user.click(screen.getByRole("button", { name: "Wszystkie 5" }));
    expect(nazwyListy()).toHaveLength(5);
  });

  it("chipy: od najliczniejszej kategorii, remis w kolejności opcji", () => {
    // Praca 2 wyprzedza Chmurę 1, choć w opcjach Chmura jest wcześniej; Chmura i Sport po 1 w kolejności opcji
    widok([
      ...WIERSZE,
      { Nazwa: "Copilot", "Kwota cykliczna": { amount: 40, cycle: "month" }, Kategoria: "Praca", Aktywna: true },
      { Nazwa: "Strava", "Kwota cykliczna": { amount: 10, cycle: "month" }, Kategoria: "Sport", Aktywna: true },
    ]);
    const chipy = screen.getAllByRole("button", { pressed: false }).filter((b) => /^(Rozrywka|Chmura|Praca|Sport)/.test(b.textContent ?? ""));
    expect(chipy.map((b) => b.textContent)).toEqual(["Rozrywka 3", "Praca 2", "Chmura 1", "Sport 1"]);
  });

  it("kategoria bez wierszy po zmianie danych wraca do „Wszystkie”", async () => {
    const user = userEvent.setup();
    const { api, blok, rerender } = widok();
    await user.click(screen.getByRole("button", { name: "Praca 1" }));
    expect(nazwyListy()).toEqual(["Claude"]);
    // Claude znika (np. usunięty w arkuszu): chip Praca znika, lista pokazuje wszystko
    act(() => {
      rerender(<MSubs title="Subskrypcje" api={{ ...api, allRows: blok.rows.filter((r) => r.id !== "row-5") }} today={DZIS} />);
    });
    expect(screen.queryByRole("button", { name: /^Praca/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Wszystkie 4" })).toHaveAttribute("aria-pressed", "true");
    expect(nazwyListy()).toHaveLength(4);
  });

  it("wiersz: kategoria i data odnowienia, kwota z „/ mies.” albo „/ rok”; wstrzymany wyszarzony", () => {
    widok();
    const netflix = within(lista()).getByRole("button", { name: /Netflix/ });
    expect(netflix).toHaveTextContent("Rozrywka · odnowienie 16.11");
    expect(netflix).toHaveTextContent("43,00 zł/ mies.");
    const google = within(lista()).getByRole("button", { name: /Google One/ });
    expect(google).toHaveTextContent("Chmura · odnowienie 12.03.2027");
    expect(google).toHaveTextContent("99,99 zł/ rok");
    const disney = within(lista()).getByRole("button", { name: /Disney\+/ });
    expect(disney).toHaveClass("opacity-55");
    expect(disney).toHaveTextContent("Rozrywka · wstrzymana");
    expect(netflix).not.toHaveClass("opacity-55");
  });

  it("stuknięcie wiersza otwiera arkusz „Subskrypcja” z Edytuj dla kwoty i odnowienia", async () => {
    const user = userEvent.setup();
    widok();
    await user.click(within(lista()).getByRole("button", { name: /Spotify/ }));
    const arkusz = screen.getByRole("dialog", { name: "Subskrypcja" });
    expect(within(arkusz).getByText("Spotify")).toBeInTheDocument();
    expect(within(arkusz).getByRole("button", { name: "Edytuj: Kwota cykliczna" })).toBeInTheDocument();
  });

  it("„+” otwiera arkusz „Nowa subskrypcja”, zapis idzie przez api.addRow", async () => {
    const user = userEvent.setup();
    const { api } = widok();
    await user.click(screen.getByRole("button", { name: "Dodaj subskrypcję" }));
    const arkusz = screen.getByRole("dialog", { name: "Nowa subskrypcja" });
    await user.type(within(arkusz).getByLabelText("Nazwa"), "Duolingo");
    await user.type(within(arkusz).getByLabelText("Cena"), "29,99");
    await user.click(within(arkusz).getByRole("button", { name: "Dodaj subskrypcję" }));
    expect(api.addRow).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Nowa subskrypcja" })).toBeNull();
  });

  it("lista z wierszy aktywnego widoku: filtr ukrywa, sort zmienia kolejność; suma, podpis i chipy ze wszystkich", () => {
    widok(WIERSZE, (fields, rows) => {
      const n = fields.find((f) => f.isTitle)!;
      return {
        rows: rows.filter((r) => r.values[n.id] !== "Netflix").sort((a, b) => String(a.values[n.id]).localeCompare(String(b.values[n.id]))),
        view: { sort: [{ field_id: n.id, dir: "asc" }], filters: [{ field_id: n.id, op: "not_equals", value: "Netflix" }] },
      };
    });
    // Sort widoku w obrębie aktywnych; wstrzymany Disney+ zawsze na końcu
    expect(nazwyListy()).toEqual(["Claude", "Google One", "Spotify", "Disney+"]);
    expect(screen.getByText("174,32 zł")).toBeInTheDocument();
    expect(screen.getByText("4 aktywne")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wszystkie 5" })).toBeInTheDocument();
  });

  it("sort widoku z szablonu (odnowienie rosnąco): wstrzymane dalej na końcu listy", () => {
    widok(WIERSZE, (fields, rows) => {
      const odn = fields.find((f) => f.type === "renewal")!;
      return {
        // Kolejność api.rows po kotwicy odnowienia rosnąco (Disney+ w środku)
        rows: rows.slice().sort((a, b) => String(a.values[odn.id]).localeCompare(String(b.values[odn.id]))),
        view: { sort: [{ field_id: odn.id, dir: "asc" }] },
      };
    });
    expect(nazwyListy()).toEqual(["Netflix", "Spotify", "Claude", "Google One", "Disney+"]);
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

  it("brak wierszy: zachęta, suma 0,00 zł", () => {
    widok([]);
    expect(screen.getByText("Brak subskrypcji. Dodaj pierwszą przyciskiem +.")).toBeInTheDocument();
    expect(screen.getByText("0,00 zł")).toBeInTheDocument();
  });
});
