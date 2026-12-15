import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { visibleTree, type ImportPlan } from "../page-model";
import { filmy, zakupy } from "../test-data";
import { createPageStore, type PageStore } from "../use-page-store";
import { ImportDialog } from "./import-dialog";
import { PageActions } from "./page-actions";

vi.mock("../actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const importRows = vi.fn((plan: ImportPlan) => Promise.resolve(!!plan));
const onOpenChange = vi.fn();
beforeEach(() => void vi.clearAllMocks());

function magazyn(dane = zakupy()): PageStore {
  const s = createPageStore(dane, () => {});
  return { ...s.get(), ...s.actions, today: s.today, readOnly: s.readOnly, importRows };
}
async function okno(csv: string, store = magazyn()) {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  render(<ImportDialog store={store} open onOpenChange={onOpenChange} />);
  await user.upload(screen.getByLabelText("Plik CSV"), new File([csv], "zakupy.csv", { type: "text/csv" }));
  await screen.findByText("zakupy.csv");
  return user;
}
async function wybierz(user: ReturnType<typeof userEvent.setup>, kolumna: string, cel: string) {
  await user.click(screen.getByRole("combobox", { name: `Kolumna dla „${kolumna}”` }));
  await user.click(await screen.findByRole("option", { name: cel }));
}
const CSV = "Rzecz;Cena;Uwagi\nLampa;240;do biurka\nDywan;890;\nRemont mieszkania;120;\n";

it("dopasowuje kolumny po nazwie, pomija powtórzone i dodaje jeden plan", async () => {
  const user = await okno(CSV);
  expect(screen.getByRole("status")).toHaveTextContent("zakupy.csv · 3 wiersze, 3 kolumny");
  expect(screen.getByText("W pliku: Remont mieszkania")).toBeInTheDocument();
  await user.click(screen.getByRole("switch", { name: "Pomiń wiersze, które już są w tabeli" }));
  expect(screen.getByRole("button", { name: "Dodaj 3 wiersze" })).toBeInTheDocument();
  await user.click(screen.getByRole("switch", { name: "Pomiń wiersze, które już są w tabeli" }));
  await user.click(screen.getByRole("button", { name: "Dodaj 2 wiersze" }));
  expect(importRows).toHaveBeenCalledTimes(1);
  const plan = importRows.mock.calls[0][0];
  expect(plan.rows.map((r) => r.values.name)).toEqual(["Lampa", "Dywan"]);
  expect(plan.newFields.map((f) => f.name)).toEqual(["Uwagi"]);
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it("ta sama kolumna dwa razy albo brak kolumny nazwy blokują import", async () => {
  const user = await okno(CSV);
  await wybierz(user, "Uwagi", "Cena");
  expect(screen.getByRole("alert")).toHaveTextContent("Kolumna „Cena” jest wybrana dwa razy.");
  await user.click(screen.getByRole("button", { name: "Dodaj wiersze" }));
  expect(importRows).not.toHaveBeenCalled();
  await wybierz(user, "Uwagi", "Nie importuj");
  await wybierz(user, "Rzecz", "+ Nowa kolumna „Rzecz”");
  expect(screen.getByRole("alert")).toHaveTextContent("Wskaż, która kolumna pliku to „Rzecz”.");
  await wybierz(user, "Rzecz", "Rzecz");
  expect(screen.getByRole("button", { name: "Dodaj 2 wiersze" })).toBeInTheDocument();
});

it("same powtórzone wiersze: nie ma czego dodać", async () => {
  const user = await okno("Rzecz\nAparat\n");
  await user.click(screen.getByRole("button", { name: "Nie ma czego dodać" }));
  expect(importRows).not.toHaveBeenCalled();
});

it("„Wiersz nadrzędny” nie jest w dopasowaniu; podwiersze powstają, ale nie na stronie z filmami", async () => {
  const csv = "Tytuł;Rzecz;Wiersz nadrzędny\nOgród;Ogród;\nAltana;Altana;Ogród\n";
  const user = await okno(csv);
  expect(within(screen.getByRole("list", { name: "Dopasowanie kolumn" })).getAllByRole("listitem")).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: "Dodaj 2 wiersze" }));
  const [ogrod, altana] = importRows.mock.calls[0][0].rows;
  expect(altana.parentId).toBe(ogrod.id);
});
it("strona z filmami nie dostaje podwierszy", async () => {
  const user = await okno("Tytuł;Wiersz nadrzędny\nOgród;\nAltana;Ogród\n", magazyn(filmy()));
  await user.click(screen.getByRole("button", { name: "Dodaj 2 wiersze" }));
  expect(importRows.mock.calls[0][0].rows.map((r) => r.parentId)).toEqual([null, null]);
});

it("eksport: cała tabela, a przy szukaniu widoczne wiersze, zawsze ze wszystkimi kolumnami i z BOM", async () => {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  const pliki: Blob[] = [];
  URL.createObjectURL = vi.fn((b: Blob) => `blob:${pliki.push(b)}`) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  const klik = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const store = magazyn();
  store.settings = { ...store.settings, hidden_field_ids: ["price"] };
  const drzewo = (query: string) => visibleTree(store.fields, store.rows, { query, filters: [], sort: [], expanded: new Set(), today: store.today });
  const eksport = async (nazwa: RegExp) => {
    await user.click(screen.getByRole("button", { name: "Menu strony" }));
    await user.click(await screen.findByRole("menuitem", { name: nazwa }));
    const bajty = new Uint8Array(await pliki.at(-1)!.arrayBuffer());
    expect([...bajty.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    return new TextDecoder().decode(bajty).trim().split("\r\n");
  };
  const { rerender } = render(<PageActions store={store} tree={drzewo("")} onImport={vi.fn()} />);
  expect(await eksport(/Cała tabela, 12 wierszy/)).toHaveLength(13);
  rerender(<PageActions store={store} tree={drzewo("aparat")} onImport={vi.fn()} />);
  const linie = await eksport(/Tylko widoczne, 1 wiersz/);
  expect(linie).toEqual(["Rzecz,Opis,Status,Cena,Zebrane", 'Aparat,"Używany, z jednym obiektywem",Pomysł,4800,10']);
  expect((klik.mock.contexts[1] as HTMLAnchorElement).download).toBe("zakupy.csv");
  klik.mockRestore();
});

it("przed importem mówi, ile wartości nie pasuje do typu kolumny", async () => {
  const user = await okno("Rzecz;Ile\nLampa;dużo\nDywan;890\n");
  expect(screen.queryByText(/Nie pasuje do typu kolumny/)).toBeNull();
  await wybierz(user, "Ile", "Cena");
  expect(screen.getByRole("combobox", { name: "Kolumna dla „Ile”" })).toHaveAccessibleDescription("Nie pasuje do typu kolumny: 1 z 2. To pole będzie puste.");
  expect(screen.getByRole("button", { name: "Dodaj 2 wiersze" })).toBeInTheDocument();
});
