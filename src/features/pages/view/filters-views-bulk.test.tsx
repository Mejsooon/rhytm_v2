import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLayoutEffect, useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const { akcje, toast } = vi.hoisted(() => ({
  akcje: Object.fromEntries(
    [
      "addColumn", "addOption", "copyRows", "deleteColumn", "deletePageRows", "importRows", "insertRow", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows",
      "saveColumn", "saveRowBody", "saveTableSettings", "setRowValues", "updatePage",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), getToasts: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../actions", () => akcje);

import { rowTitle, visibleTree, type TableSettings } from "../page-model";
import { zakupy } from "../test-data";
import { usePageStore, type PageStore } from "../use-page-store";
import { BulkBar } from "./bulk-bar";
import { FilterButton } from "./filter-button";
import { HiddenColumns } from "./hidden-columns";
import { ViewBar } from "./view-bar";

let store: PageStore;
function Ekran({ dane, ids, rozwiniete = ["a"] }: { dane: ReturnType<typeof zakupy>; ids: string[]; rozwiniete?: string[] }) {
  const stan = usePageStore(dane);
  useLayoutEffect(() => void (store = stan), [stan]);
  const [zaznaczone, setZaznaczone] = useState(ids);
  const { fields, rows, settings, today } = stan;
  const tree = visibleTree(fields, rows, { query: "", filters: settings.filters, sort: settings.sort, expanded: new Set(rozwiniete), today });
  return (
    <>
      <HiddenColumns store={stan} />
      <FilterButton store={stan} />
      <ViewBar store={stan} />
      <ul aria-label="wiersze">
        {tree.nodes.map((n) => (
          <li key={n.row.id}>{rowTitle(n.row, fields)}</li>
        ))}
      </ul>
      <BulkBar store={stan} ids={zaznaczone} tree={tree} onClear={() => setZaznaczone([])} />
    </>
  );
}
const start = (settings: Partial<TableSettings> = {}, ids: string[] = []) => {
  const dane = zakupy();
  Object.assign(dane.blocks[0].content.settings as object, settings);
  render(<Ekran dane={dane} ids={ids} />);
  return userEvent.setup();
};
const wiersze = () => within(screen.getByRole("list", { name: "wiersze" })).getAllByRole("listitem").map((x) => x.textContent);
const klik = (u: ReturnType<typeof start>, name: string | RegExp) => u.click(screen.getByRole("button", { name }));
const jest = (name: string) => screen.queryByRole("button", { name }) !== null;
const cofnij = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());

const ZBIERAM = { field_id: "st", op: "in" as const, value: ["st-zbieram"] };
const widok = { id: "v1", name: "Zbieram", filters: [ZBIERAM], sort: [], hidden_field_ids: ["desc"], group_by: null, layout: "table" as const };
const OTWARTY = { views: [widok], active_view_id: "v1", filters: [ZBIERAM], hidden_field_ids: ["desc"], all_view: { sort: [], hidden_field_ids: [] } };

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
  toast.getToasts.mockReturnValue([]);
});

it("niedokończony warunek nic nie filtruje, nie trafia do zapisu i znika po zamknięciu okienka", async () => {
  const u = start();
  await klik(u, "Filtruj");
  expect(screen.getByRole("combobox", { name: "Warunek 1, kolumna: Status" })).toBeInTheDocument();
  expect(wiersze()).toHaveLength(5);
  await u.click(screen.getByRole("checkbox", { name: "Zbieram" }));
  expect(wiersze()).toEqual(["Remont mieszkania", "Stanowisko do pracy", "Rower gravel"]);
  await klik(u, "+ Dodaj warunek");
  expect(screen.getByRole("combobox", { name: /^Warunek 2, kolumna/ })).toBeInTheDocument();
  expect(store.settings.filters).toEqual([ZBIERAM]);
  await klik(u, "Pokaż 3 wiersze");
  await klik(u, /^Filtruj/);
  expect(screen.queryByRole("combobox", { name: /^Warunek 2/ })).toBeNull();
  await klik(u, "Wyczyść");
  expect(wiersze()).toHaveLength(5);
  expect(jest("Zapisz jako widok")).toBe(false);
});

it("zła liczba pokazuje komunikat i nie filtruje, a dobra wraca do pola po ponownym otwarciu", async () => {
  const u = start({ filters: [{ field_id: "price", op: "gte", value: 6000 }] });
  expect(wiersze()).toHaveLength(2);
  await klik(u, /^Filtruj/);
  const pole = screen.getByRole("textbox", { name: "Warunek 1, wartość" });
  expect(pole).toHaveValue("6000");
  await u.clear(pole);
  await u.type(pole, "dużo");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz liczbę.");
  expect(wiersze()).toHaveLength(5);
  await u.keyboard("{Escape}");
  expect(jest("Filtruj")).toBe(true);
});

it("plakietka otwiera filtr, a jej krzyżyk usuwa warunek", async () => {
  const u = start({ filters: [ZBIERAM] });
  await klik(u, "Status: Zbieram");
  expect(screen.getByRole("dialog", { name: "Filtry" })).toBeInTheDocument();
  await u.keyboard("{Escape}");
  await klik(u, "Usuń filtr: Status: Zbieram");
  expect(wiersze()).toHaveLength(5);
});

it("filtr i widok po usuniętej kolumnie nie wywracają ekranu", async () => {
  const brak = { field_id: "nie-ma", op: "in" as const, value: ["x"] };
  const u = start({ ...OTWARTY, filters: [brak], views: [{ ...widok, filters: [brak], hidden_field_ids: ["nie-ma"] }], hidden_field_ids: [] });
  expect(wiersze()).toHaveLength(5);
  expect(jest("Zapisz zmiany")).toBe(false);
  await klik(u, "Wszystkie 5");
  await klik(u, "Zbieram 5");
  await klik(u, "Filtruj");
  expect(screen.getByRole("combobox", { name: "Warunek 1, kolumna: Status" })).toBeInTheDocument();
  await act(() => store.deleteField("st"));
  expect(screen.queryByRole("combobox")).toBeNull();
});

it("nowy widok: „Wszystkie”, pusta i zajęta nazwa odrzucone, dobra otwiera widok", async () => {
  const u = start({ filters: [ZBIERAM], sort: [{ field_id: "price", dir: "desc" }] });
  await klik(u, "Zapisz jako widok");
  const pole = screen.getByRole("textbox", { name: "Nazwa widoku" });
  expect(pole).toHaveFocus();
  await u.keyboard("{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz nazwę widoku.");
  await u.keyboard("wszystkie{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("Taki widok już jest.");
  expect(store.settings.views).toHaveLength(0);
  await u.clear(pole);
  await u.keyboard("Zbieram{Enter}");
  expect(screen.getByRole("button", { name: "Zbieram 3" })).toHaveAttribute("aria-pressed", "true");
  expect(jest("Zapisz jako widok")).toBe(false);
  await klik(u, "Wszystkie 5");
  expect(store.settings).toMatchObject({ filters: [], sort: [], active_view_id: null });
});

it("zmieniony widok: „Cofnij zmiany” wraca do zapisanego, „Zapisz zmiany” zapamiętuje", async () => {
  const u = start(OTWARTY);
  expect(jest("Zapisz zmiany") || jest("Cofnij zmiany") || jest("Zapisz jako widok")).toBe(false);
  await klik(u, "Ukryte: 1");
  await klik(u, "Pokaż kolumnę: Opis");
  expect(jest("Zapisz jako widok")).toBe(true);
  await klik(u, "Cofnij zmiany");
  expect(store.settings.hidden_field_ids).toEqual(["desc"]);
  await klik(u, "Usuń filtr: Status: Zbieram");
  expect(jest("Zapisz jako widok")).toBe(false);
  await klik(u, "Zapisz zmiany");
  expect(store.settings.views[0].filters).toEqual([]);
  expect(jest("Zapisz zmiany")).toBe(false);
});

it("zmiana nazwy widoku z menu", async () => {
  const u = start(OTWARTY);
  await klik(u, "Menu widoku: Zbieram");
  await u.click(screen.getByRole("menuitem", { name: "Zmień nazwę" }));
  const pole = screen.getByRole("textbox", { name: "Nazwa widoku" });
  await waitFor(() => expect(pole).toHaveFocus());
  await u.keyboard("Na raty{Enter}");
  expect(jest("Na raty 3")).toBe(true);
});

it("usunięcie widoku wraca do „Wszystkie”, a „Cofnij” oddaje widok z filtrem", async () => {
  const u = start(OTWARTY);
  await klik(u, "Menu widoku: Zbieram");
  await u.click(screen.getByRole("menuitem", { name: "Usuń widok" }));
  expect(store.settings).toMatchObject({ views: [], active_view_id: null, filters: [], hidden_field_ids: [] });
  await waitFor(() => expect(toast.mock.calls.at(-1)![0]).toBe("Usunięto widok „Zbieram”, wiersze zostają"));
  await cofnij();
  expect(store.settings).toMatchObject(OTWARTY);
});

it("pasek liczy widoczne wiersze razem z podwierszami i zmienia im status", async () => {
  const u = start({}, ["a"]);
  const pasek = screen.getByRole("toolbar", { name: "Zaznaczone wiersze" });
  expect(pasek).toHaveTextContent("Zaznaczone: 5");
  await klik(u, "Zmień: Status");
  await u.click(screen.getByRole("menuitem", { name: "Kupione" }));
  expect(Object.keys(akcje.setRowValues.mock.calls[0][1])).toEqual(["a", "a1", "a2", "a3", "a4"]);
  await waitFor(() => expect(toast.mock.calls.at(-1)![0]).toBe("Status „Kupione” · 5 wierszy"));
});

it("zwinięty wiersz nadrzędny zabiera podwiersze: licznik, status, kopia i usunięcie tak samo", async () => {
  render(<Ekran dane={zakupy()} ids={["a"]} rozwiniete={[]} />);
  const u = userEvent.setup();
  const pasek = screen.getByRole("toolbar", { name: "Zaznaczone wiersze" });
  expect(pasek).toHaveTextContent("Zaznaczone: 5");
  await klik(u, "Zmień: Status");
  await u.click(screen.getByRole("menuitem", { name: "Kupione" }));
  expect(Object.keys(akcje.setRowValues.mock.calls[0][1])).toEqual(["a", "a1", "a2", "a3", "a4"]);
  await klik(u, "Usuń");
  expect(store.rows).toHaveLength(7);
});

it("przy filtrze nadrzędny, który sam do niego nie pasuje, zabiera tylko pasujące podwiersze", async () => {
  const dane = zakupy();
  dane.blocks[0].rows.find((r) => r.id === "a1")!.values.st = "st-kupione";
  Object.assign(dane.blocks[0].content.settings as object, { filters: [{ field_id: "st", op: "in", value: ["st-kupione"] }] });
  render(<Ekran dane={dane} ids={["a"]} rozwiniete={[]} />);
  const u = userEvent.setup();
  expect(wiersze()).toContain("Remont mieszkania");
  const ile = Number(screen.getByRole("toolbar").textContent!.match(/Zaznaczone: (\d+)/)![1]);
  expect(ile).toBeLessThan(5);
  const przed = store.rows.length;
  await klik(u, "Usuń");
  expect(store.rows).toHaveLength(przed - ile);
  expect(store.rows.some((r) => r.id === "a")).toBe(true);
});

it.each(["Usuń", "Duplikuj", "Odznacz wszystkie"])("„%s” zdejmuje zaznaczenie", async (nazwa) => {
  const u = start({}, ["c", "d"]);
  await klik(u, nazwa);
  expect(screen.queryByRole("toolbar")).toBeNull();
  expect(store.rows.length).toBe(nazwa === "Usuń" ? 10 : nazwa === "Duplikuj" ? 14 : 12);
});

it("Esc zamyka najpierw menu, a potem odznacza", async () => {
  const u = start({}, ["c"]);
  await klik(u, "Zmień: Status");
  await u.keyboard("{Escape}");
  expect(screen.getByRole("toolbar")).toBeInTheDocument();
  await u.keyboard("{Escape}");
  expect(screen.queryByRole("toolbar")).toBeNull();
});

it("eksport zaznaczonych pobiera plik z BOM i samymi zaznaczonymi", async () => {
  let plik: Blob | undefined;
  URL.createObjectURL = vi.fn((b: Blob) => ((plik = b), "blob:x"));
  URL.revokeObjectURL = vi.fn();
  const klikniete = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.download).toBe("zakupy.csv");
  });
  const u = start({}, ["c", "d"]);
  await klik(u, "Eksportuj CSV");
  expect(klikniete).toHaveBeenCalledOnce();
  const bajty = new Uint8Array(await new Promise<ArrayBuffer>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as ArrayBuffer);
    r.readAsArrayBuffer(plik!);
  }));
  expect([...bajty.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const linie = new TextDecoder().decode(bajty).trim().split("\r\n");
  expect(linie.slice(1).map((l) => l.split(",")[0])).toEqual(["Aparat", "Rower gravel"]);
  expect(toast).toHaveBeenCalledWith("Pobrano zakupy.csv · 2 wiersze");
  expect(screen.getByRole("toolbar")).toBeInTheDocument();
});

it("ponad 500 zaznaczonych: komunikat, nic się nie zmienia i zaznaczenie zostaje", () => {
  const dane = zakupy();
  const wzor = dane.blocks[0].rows.at(-1)!;
  dane.blocks[0].rows = Array.from({ length: 501 }, (_, i) => ({ ...wzor, id: `w${i}`, position: i }));
  render(<Ekran dane={dane} ids={dane.blocks[0].rows.map((r) => r.id)} />);
  for (const name of ["Usuń", "Duplikuj", "Eksportuj CSV"]) fireEvent.click(screen.getByText(name));
  expect(toast.error).toHaveBeenCalledTimes(3);
  expect(toast.error.mock.calls[0][0]).toBe("Zaznacz najwyżej 500 wierszy naraz.");
  expect(store.rows).toHaveLength(501);
  expect(screen.getByRole("toolbar")).toHaveTextContent("Zaznaczone: 501");
});
