// The real engine; server saves are mocked
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { actions, toast } = vi.hoisted(() => ({
  actions: Object.fromEntries(
    [
      "addColumn", "addOption", "copyRows", "deleteColumn", "deletePageRows", "importRows", "insertRow", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows", "saveColumn", "saveRowBody",
      "saveTableSettings", "setRowValues", "fillDatabase", "setDatabase", "setRowIcon", "cloneDatabase", "createDatabase", "createSubpage", "openRowContent", "savePageBody", "updatePage", "setFavorite",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), getToasts: vi.fn(() => []) }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../actions", () => actions);
vi.mock("../doc-actions", () => actions);

const signFiles = vi.hoisted(() => vi.fn<(bucket: string, paths: string[]) => Promise<Record<string, string>>>());
vi.mock("../sign-files", () => ({ signFiles }));

import type { LoadedDatabase } from "../load-page";
import type { StoredSettings } from "../table-model";
import { PageProvider, usePageContext } from "../page-context";
import { filmsDatabase, pluginsDatabase, emptyDatabase, pageWith, shoppingDatabase } from "../test-data";
import { DatabaseView } from "./database-view";

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true, urls: {}, bodies: {} });
});
// The whole screen with typing: 5 s can be too little when tests run in parallel
vi.setConfig({ testTimeout: 20_000 });

function Panel() {
  return <output aria-label="Panel">{JSON.stringify(usePageContext().panel)}</output>;
}
function show(...databases: LoadedDatabase[]) {
  const u = userEvent.setup();
  const data = pageWith(...databases);
  render(
    <PageProvider data={data}>
      {databases.map((b) => (
        <DatabaseView key={b.id} id={b.id} />
      ))}
      <Panel />
    </PageProvider>,
  );
  return u;
}
const panel = () => JSON.parse(screen.getByLabelText("Panel").textContent!) as { databaseId: string; rowId: string; focusName?: boolean }[];
const views = () => within(screen.getByRole("group", { name: "Widoki" })).getAllByRole("button").slice(0, -1).map((b) => b.textContent);
const undo = () => toast.mock.calls.at(-1)![1].action.onClick();

it("a new row gets values from the view filter and opens at once with focus in the name", async () => {
  const u = show(shoppingDatabase());
  await u.click(screen.getByRole("button", { name: "Zbieram" }));
  await u.click(screen.getByRole("button", { name: "Nowy" }));
  const [{ rowId, ...rest }] = panel();
  expect(rest).toEqual({ databaseId: "zakupy", focusName: true });
  await waitFor(() => expect(actions.insertRow).toHaveBeenCalledWith("zakupy", { id: rowId, parentId: null, values: { st: "st-zbieram" } }));
});

it("the new row field below the table adds on Enter, also without a name, and keeps focus", async () => {
  const u = show(pluginsDatabase());
  const field = screen.getByRole("textbox", { name: "Nowy wiersz" });
  await u.type(field, "Serena{Enter}");
  await u.keyboard("{Enter}");
  expect(document.activeElement).toBe(field);
  expect(screen.getByRole("button", { name: "Zmień nazwę: Serena" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Zmień nazwę: Bez nazwy" })).toBeTruthy();
  expect(panel()).toEqual([]);
});

it("a row name can be cleared, and Esc keeps the previous one", async () => {
  const u = show(shoppingDatabase());
  await u.click(screen.getByRole("button", { name: "Zmień nazwę: Aparat" }));
  await u.keyboard("X{Escape}");
  await u.click(screen.getByRole("button", { name: "Zmień nazwę: Aparat" }));
  await u.clear(screen.getByRole("textbox", { name: "Nazwa wiersza" }));
  await u.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: "Zmień nazwę: Bez nazwy" })).toBeTruthy();
  await waitFor(() => expect(actions.setRowValues.mock.calls).toEqual([["zakupy", { c: { name: null } }]]));
});

it("a deleted view returns after undo, and the last one cannot be deleted", async () => {
  const u = show(pluginsDatabase());
  await u.click(screen.getByRole("button", { name: "Tabela" }));
  await u.click(await screen.findByRole("menuitem", { name: "Usuń widok" }));
  expect(views()).toEqual(["Tablica"]);
  await u.click(screen.getByRole("button", { name: "Tablica" }));
  expect(screen.queryByRole("menuitem", { name: "Usuń widok" })).toBeNull();
  await u.keyboard("{Escape}");
  await waitFor(() => expect(toast.mock.calls.at(-1)![0]).toBe("Usunięto widok „Tabela”, wiersze zostają"));
  undo();
  await waitFor(() => expect(views()).toEqual(["Tabela", "Tablica"]));
});

it("a board in a database without Status adds it on its own", async () => {
  const u = show(emptyDatabase());
  await u.click(screen.getByRole("button", { name: "Dodaj widok" }));
  await u.click(await screen.findByRole("menuitem", { name: "Tablica" }));
  expect(screen.getAllByRole("button", { name: /^Nowy wiersz: / }).map((b) => b.getAttribute("aria-label"))).toEqual(["Nowy wiersz: Do zrobienia", "Nowy wiersz: W trakcie", "Nowy wiersz: Gotowe"]);
  await waitFor(() => expect(toast.mock.calls.at(-1)![0]).toBe("Dodano kolumnę „Status”, bo ten widok jej potrzebuje"));
  await u.click(screen.getByRole("button", { name: "Nowy wiersz: W trakcie" }));
  const [, row] = await waitFor(() => actions.insertRow.mock.calls[0]);
  expect(Object.values(row.values)).toEqual([actions.addColumn.mock.calls[0][2].options[1].id]);
});

it("an arrow on the board moves the card and keeps focus on it, and Enter opens it", async () => {
  const u = show(pluginsDatabase());
  await u.click(screen.getByRole("button", { name: "Tablica" }));
  screen.getByRole("button", { name: /^Superpowers, Używam/ }).focus();
  await u.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Superpowers, Do sprawdzenia/ }));
  await waitFor(() => expect(actions.setRowValues).toHaveBeenCalledWith("pluginy", { r0: { st: "st-do-sprawdzenia" } }));
  await u.keyboard("{Enter}");
  expect(panel()).toEqual([{ databaseId: "pluginy", rowId: "r0" }]);
});

it("a template fills a new database and names it, and the start box disappears", async () => {
  const u = show(emptyDatabase());
  await u.click(screen.getByRole("button", { name: "Filmy i seriale" }));
  expect(screen.queryByRole("group", { name: "Od czego zacząć" })).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>("Nazwa bazy danych").value).toBe("Filmy i seriale");
  const [, data] = await waitFor(() => actions.fillDatabase.mock.calls[0]);
  expect(data).toMatchObject({ title: "Filmy i seriale", rows: [], settings: { version: 2, views: [{ name: "Tabela", layout: "table" }] } });
  expect(data.fields).toHaveLength(8);
});

it("a CSV file creates columns and rows; a bad file says what to fix", async () => {
  const u = show(emptyDatabase());
  const field = screen.getByLabelText("Plik CSV");
  await u.upload(field, new File([""], "puste.csv", { type: "text/csv" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Plik jest pusty.");
  await u.upload(field, new File(["Nazwa;Cena\nLampa;240 zł\nDywan;890 zł"], "zakupy.csv", { type: "text/csv" }));
  expect(await screen.findByRole("button", { name: "Zmień nazwę: Lampa" })).toBeTruthy();
  expect(actions.fillDatabase.mock.calls[0][1]).toMatchObject({ title: "zakupy", rows: [{ cells: ["Lampa", 240] }, { cells: ["Dywan", 890] }] });
});

it("a selection in another database clears the first one, and Esc hides the bar", async () => {
  const u = show(shoppingDatabase(), filmsDatabase());
  await u.click(screen.getByRole("checkbox", { name: "Zaznacz: Aparat" }));
  await u.click(screen.getByRole("checkbox", { name: "Zaznacz: Dark" }));
  await u.click(screen.getByRole("checkbox", { name: "Zaznacz: Severance" }));
  expect(screen.getAllByRole("toolbar")).toHaveLength(1);
  expect(screen.getByRole("toolbar").textContent).toContain("Zaznaczone: 2");
  expect(screen.getByRole("checkbox", { name: "Zaznacz: Aparat" }).getAttribute("aria-checked")).toBe("false");
  await u.keyboard("{Escape}");
  expect(screen.queryByRole("toolbar")).toBeNull();
});

it("the database title is saved on leaving the field, and Esc restores it", async () => {
  const u = show(shoppingDatabase());
  const title = screen.getByLabelText<HTMLInputElement>("Nazwa bazy danych");
  await u.type(title, "!{Escape}");
  expect(title.value).toBe("Na co zbieram");
  await u.clear(title);
  fireEvent.blur(title);
  await waitFor(() => expect(actions.setDatabase.mock.calls).toEqual([["zakupy", { title: "" }]]));
  expect(title.placeholder).toBe("Baza danych");
});

it("a missing database says so instead of disappearing", () => {
  render(
    <PageProvider data={pageWith()}>
      <DatabaseView id="nie-ma" />
    </PageProvider>,
  );
  expect(screen.getByText("Tej bazy danych nie ma albo jest w Koszu.")).toBeTruthy();
});

it("a failed save of a new row returns the typed name", async () => {
  actions.insertRow.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
  const u = show(shoppingDatabase());
  const field = screen.getByRole<HTMLInputElement>("textbox", { name: "Nowy wiersz" });
  await u.type(field, "Lampa{Enter}");
  await waitFor(() => expect(field.value).toBe("Lampa"));
});

it("import into a database: a repeated column blocks, and adding sends one plan without repeated rows", async () => {
  const u = show(shoppingDatabase());
  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("button", { name: "Importuj z CSV…" }));
  await u.upload(screen.getByLabelText("Plik CSV"), new File(["Rzecz;Cena;Uwagi\nLampa;240;do biurka\nDywan;dużo;\nAparat;120;\n"], "x.csv", { type: "text/csv" }));
  const notesField = await screen.findByRole("combobox", { name: "Kolumna dla „Uwagi”" });
  const choose = async (chooseTarget: string) => {
    await u.click(notesField);
    await u.click(await screen.findByRole("option", { name: chooseTarget }));
  };
  await choose("Cena");
  expect(screen.getByRole("alert").textContent).toBe("Kolumna „Cena” jest wybrana dwa razy.");
  await u.click(screen.getByRole("button", { name: "Dodaj wiersze" }));
  expect(actions.importRows).not.toHaveBeenCalled();
  await choose("+ Nowa kolumna „Uwagi”");
  expect(screen.getByText("Nie pasuje do typu kolumny: 1 z 2. To pole będzie puste.")).toBeTruthy();
  await u.click(screen.getByRole("button", { name: "Dodaj 2 wiersze" }));
  expect(await screen.findByRole("button", { name: "Zmień nazwę: Dywan" })).toBeTruthy();
  expect(actions.importRows).toHaveBeenCalledTimes(1);
});

it("export takes the whole database, and only visible rows while searching", async () => {
  const files: Blob[] = [];
  URL.createObjectURL = vi.fn((b: Blob) => `blob:${files.push(b)}`) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const u = show(shoppingDatabase());
  const exportCsvFile = async () => {
    await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
    await u.click(screen.getByRole("button", { name: "Eksportuj CSV" }));
    return (await files.at(-1)!.text()).trim().split("\r\n");
  };
  expect(await exportCsvFile()).toHaveLength(13);
  await u.click(screen.getByRole("button", { name: "Szukaj" }));
  await u.keyboard("aparat");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Zmień nazwę: Rower gravel" })).toBeNull());
  expect(await exportCsvFile()).toEqual(["Rzecz,Opis,Status,Cena,Zebrane", 'Aparat,"Używany, z jednym obiektywem",Pomysł,4800,10']);
  expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("na-co-zbieram.csv");
  click.mockRestore();
});

it("deleting the last row from the menu does not lose focus", async () => {
  const u = show(shoppingDatabase());
  await u.click(screen.getByRole("button", { name: "Menu wiersza: Zegarek do biegania" }));
  await u.click(await screen.findByRole("menuitem", { name: "Usuń" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Zmień nazwę: Zegarek do biegania" })).toBeNull());
  await waitFor(() => expect(document.activeElement).not.toBe(document.body));
});

it("card covers: images signed in one request, and an expired address fetched again only once", async () => {
  const data = shoppingDatabase();
  const withImage = (id: string, path: string) => (data.rows.find((r) => r.id === id)!.body = [{ id: "i", type: "image", props: { url: `img:${path}` } }]);
  withImage("c", "u1/aparat.png");
  withImage("d", "u1/rower.png");
  data.rows.find((r) => r.id === "e")!.body = [{ id: "t", type: "paragraph", content: [{ type: "text", text: "Koniecznie z mapami", styles: {} }] }];
  signFiles.mockImplementation(async (_, paths) => Object.fromEntries(paths.map((p) => [p, `https://x.test/${p}?${signFiles.mock.calls.length}`])));
  const u = show(data);
  await u.click(screen.getByRole("button", { name: "Dodaj widok" }));
  await u.click(await screen.findByRole("menuitem", { name: "Karty" }));
  const images = () => [...document.querySelectorAll("article img")].map((i) => i.getAttribute("src"));
  await waitFor(() => expect(images()).toEqual(["https://x.test/u1/aparat.png?1", "https://x.test/u1/rower.png?1"]));
  expect(signFiles.mock.calls).toEqual([["page-images", ["u1/aparat.png", "u1/rower.png"]]]);
  expect(screen.getByText("Koniecznie z mapami")).toBeTruthy();
  fireEvent.error(document.querySelector("article img")!);
  await waitFor(() => expect(images()[0]).toBe("https://x.test/u1/aparat.png?2"));
  fireEvent.error(document.querySelector("article img")!);
  await waitFor(() => expect(images()).toHaveLength(1));
  expect(signFiles).toHaveBeenCalledTimes(2);
});

it("the title switch hides the name only in the open view, and turning it on brings the same one back", async () => {
  const u = show(shoppingDatabase());
  const title = () => screen.queryByRole("textbox", { name: "Nazwa bazy danych" }) as HTMLInputElement | null;
  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  const titleSwitch = screen.getByRole("switch", { name: "Pokaż tytuł bazy" });
  await u.click(titleSwitch);
  expect(title()).toBeNull();
  await waitFor(() => expect(actions.saveTableSettings).toHaveBeenCalled());
  const [, saved] = actions.saveTableSettings.mock.calls.at(-1)!;
  expect(saved.views.map((v: { hide_title: boolean }) => v.hide_title).filter(Boolean)).toHaveLength(1);
  await u.keyboard("{Escape}");

  const [first, second] = within(screen.getByRole("group", { name: "Widoki" })).getAllByRole("button");
  await u.click(second);
  expect(title()!.value).toBe("Na co zbieram");
  await u.click(first);
  expect(title()).toBeNull();
  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("switch", { name: "Pokaż tytuł bazy" }));
  expect(title()!.value).toBe("Na co zbieram");
});

it("own view icon: saved in the view, keeps a typed name, and after removal the layout icon returns", async () => {
  const u = show(shoppingDatabase());
  const tab = () => within(screen.getByRole("group", { name: "Widoki" })).getAllByRole("button")[0];
  const shownIcon = () => tab().querySelector("[data-page-icon]")?.getAttribute("data-page-icon") ?? null;
  const lastViews = () => actions.saveTableSettings.mock.calls.at(-1)![1].views as { name: string; icon: string }[];
  const old = tab().textContent;
  expect(shownIcon()).toBeNull();

  await u.click(tab());
  await u.click(await screen.findByRole("menuitem", { name: "Zmień nazwę" }));
  const nameInput = await screen.findByRole("textbox", { name: "Nazwa widoku" });
  await waitFor(() => expect(document.activeElement).toBe(nameInput));
  await u.clear(nameInput);
  await u.type(nameInput, "Zakupy");
  await u.click(screen.getByRole("button", { name: "Zmień ikonę widoku" }));
  await u.click(document.querySelector<HTMLElement>("[data-id=star]")!);
  expect(shownIcon()).toBe("star");
  expect((screen.getByRole("textbox", { name: "Nazwa widoku" }) as HTMLInputElement).value).toBe("Zakupy");
  expect(tab().textContent).toBe(old);
  await u.type(screen.getByRole("textbox", { name: "Nazwa widoku" }), "{Enter}");
  await waitFor(() => expect(lastViews()[0]).toMatchObject({ name: "Zakupy", icon: "lucide:star#0" }));
  expect(lastViews().slice(1).every((v) => v.icon === "")).toBe(true);

  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("button", { name: "Zmień ikonę widoku" }));
  await u.click(screen.getByRole("button", { name: "Usuń ikonę" }));
  expect(shownIcon()).toBeNull();
  await waitFor(() => expect(lastViews()[0].icon).toBe(""));
});

it("grouping by Status: a row added in a group has its status, every group has a sum, and deleting can be undone", async () => {
  const u = show(shoppingDatabase());
  const groups = () => screen.queryAllByRole("button", { name: /^(Zwiń|Rozwiń) grupę: / }).map((b) => b.getAttribute("aria-label"));
  const sums = () => [...document.querySelectorAll("[data-sum]")].map((el) => el.textContent!.replaceAll("\u00a0", " "));
  expect(sums()).toEqual(["suma40 500 zł"]);

  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("button", { name: /^Grupowanie/ }));
  await u.click(screen.getByRole("radio", { name: "Status" }));
  expect(screen.getByRole("button", { name: "Wróć" })).toHaveFocus();
  expect(groups()).toHaveLength(3);
  expect(sums().sort()).toEqual(["suma1 450 zł", "suma34 250 zł", "suma4 800 zł"]);
  await u.click(screen.getByRole("button", { name: "Ukryj grupę: Zbieram" }));
  expect(groups()).not.toContain("Zwiń grupę: Zbieram");
  await u.click(screen.getByRole("button", { name: "Pokaż wszystkie" }));
  const firstGroup = groups()[0]!.replace("Zwiń grupę: ", "");
  screen.getByRole("button", { name: new RegExp(`^Przesuń grupę: ${firstGroup}`) }).focus();
  await u.keyboard("{ArrowDown}");
  expect(groups()[1]).toBe(`Zwiń grupę: ${firstGroup}`);
  await u.keyboard("{Escape}");

  await u.type(screen.getByRole("textbox", { name: "Nowy wiersz w grupie: Kupione" }), "Namiot{Enter}");
  expect(actions.insertRow.mock.calls.at(-1)![1]).toMatchObject({ values: { name: "Namiot", st: "st-kupione" } });
  await u.click(screen.getByRole("button", { name: "Zwiń grupę: Kupione" }));
  expect(screen.queryByRole("button", { name: "Zmień nazwę: Namiot" })).toBeNull();
  expect(screen.getByRole("button", { name: "Zmień nazwę: Aparat" })).toBeTruthy();

  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("button", { name: /^Grupowanie/ }));
  await u.click(screen.getByRole("button", { name: "Usuń grupowanie" }));
  expect(groups()).toEqual([]);
  await waitFor(() => expect(toast.mock.calls.at(-1)![0]).toBe("Usunięto grupowanie"));
  undo();
  await waitFor(() => expect(groups()).toHaveLength(3));
});

it("selecting in a group takes only its rows and leaves others selected", async () => {
  const data = shoppingDatabase();
  (data.settings as StoredSettings).views[0].grouping = { field_id: "st", dir: "asc", order: ["st-pomysł", "st-zbieram", "st-kupione"], hidden: [], collapsed: [], hide_empty: true };
  const u = show(data);
  const checkedRows = () => screen.getAllByRole("checkbox", { name: /^Zaznacz: / }).filter((c) => c.getAttribute("aria-checked") === "true").map((c) => c.getAttribute("aria-label")!.slice(9));
  await u.click(screen.getByRole("checkbox", { name: "Zaznacz: Aparat" }));
  const collecting = screen.getByRole("checkbox", { name: "Zaznacz wiersze w grupie: Zbieram" });
  await u.click(collecting);
  expect(checkedRows()).toEqual(["Aparat", "Remont mieszkania", "Stanowisko do pracy", "Rower gravel"]);
  await u.click(collecting);
  expect(checkedRows()).toEqual(["Aparat"]);
});

it("a row added to a collapsed group: the message says where it is, and its button reveals it", async () => {
  const data = shoppingDatabase();
  (data.settings as StoredSettings).views[0].grouping = { field_id: "name", dir: "asc", order: [], hidden: [], collapsed: ["R"], hide_empty: true };
  const u = show(data);
  await u.type(screen.getByRole("textbox", { name: "Nowy wiersz" }), "Rakieta{Enter}");
  expect(screen.queryByRole("button", { name: "Zmień nazwę: Rakieta" })).toBeNull();
  expect(screen.getByText(/Wiersz „Rakieta” jest w zwiniętej grupie „R”/)).toBeTruthy();
  await u.click(screen.getByRole("button", { name: "Pokaż grupę" }));
  expect(screen.getByRole("button", { name: "Zmień nazwę: Rakieta" })).toBeTruthy();
  expect(screen.queryByText(/Wiersz „Rakieta” jest/)).toBeNull();
});
