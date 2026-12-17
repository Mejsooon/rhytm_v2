// Zachowanie bazy danych na prawdziwym silniku; zapisy na serwerze są zamockowane
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { akcje, toast } = vi.hoisted(() => ({
  akcje: Object.fromEntries(
    [
      "addColumn", "addOption", "copyRows", "deleteColumn", "deletePageRows", "importRows", "insertRow", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows", "saveColumn", "saveRowBody",
      "saveTableSettings", "setRowValues", "fillDatabase", "setDatabase", "setRowIcon", "cloneDatabase", "createDatabase", "createSubpage", "openRowContent", "savePageBody", "updatePage", "setFavorite",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), getToasts: vi.fn(() => []) }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../actions", () => akcje);
vi.mock("../doc-actions", () => akcje);

const signFiles = vi.hoisted(() => vi.fn<(bucket: string, paths: string[]) => Promise<Record<string, string>>>());
vi.mock("../sign-files", () => ({ signFiles }));

import type { LoadedDatabase } from "../load-page";
import type { StoredSettings } from "../table-model";
import { PageProvider, usePageContext } from "../page-context";
import { filmy, pluginy, pusta, strona, zakupy } from "../test-data";
import { DatabaseView } from "./database-view";

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true, urls: {}, bodies: {} });
});
// Cały ekran z wpisywaniem: przy równoległych testach 5 s bywa za mało
vi.setConfig({ testTimeout: 20_000 });

function Panel() {
  return <output aria-label="Panel">{JSON.stringify(usePageContext().panel)}</output>;
}
function pokaz(...bazy: LoadedDatabase[]) {
  const u = userEvent.setup();
  const dane = strona(...bazy);
  render(
    <PageProvider data={dane}>
      {bazy.map((b) => (
        <DatabaseView key={b.id} id={b.id} />
      ))}
      <Panel />
    </PageProvider>,
  );
  return u;
}
const panel = () => JSON.parse(screen.getByLabelText("Panel").textContent!) as { databaseId: string; rowId: string; focusName?: boolean }[];
const widoki = () => within(screen.getByRole("group", { name: "Widoki" })).getAllByRole("button").slice(0, -1).map((b) => b.textContent);
const cofnij = () => toast.mock.calls.at(-1)![1].action.onClick();

it("nowy wiersz dostaje wartości z filtra widoku i od razu otwiera się z fokusem w nazwie", async () => {
  const u = pokaz(zakupy());
  await u.click(screen.getByRole("button", { name: "Zbieram" }));
  await u.click(screen.getByRole("button", { name: "Nowy" }));
  const [{ rowId, ...reszta }] = panel();
  expect(reszta).toEqual({ databaseId: "zakupy", focusName: true });
  await waitFor(() => expect(akcje.insertRow).toHaveBeenCalledWith("zakupy", { id: rowId, parentId: null, values: { st: "st-zbieram" } }));
});

it("„Nowy wiersz” pod tabelą dodaje po Enterze, także bez nazwy, i zostawia fokus", async () => {
  const u = pokaz(pluginy());
  const pole = screen.getByRole("textbox", { name: "Nowy wiersz" });
  await u.type(pole, "Serena{Enter}");
  await u.keyboard("{Enter}");
  expect(document.activeElement).toBe(pole);
  expect(screen.getByRole("button", { name: "Zmień nazwę: Serena" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Zmień nazwę: Bez nazwy" })).toBeTruthy();
  expect(panel()).toEqual([]);
});

it("nazwę wiersza można wyczyścić, a Esc zostawia poprzednią", async () => {
  const u = pokaz(zakupy());
  await u.click(screen.getByRole("button", { name: "Zmień nazwę: Aparat" }));
  await u.keyboard("X{Escape}");
  await u.click(screen.getByRole("button", { name: "Zmień nazwę: Aparat" }));
  await u.clear(screen.getByRole("textbox", { name: "Nazwa wiersza" }));
  await u.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: "Zmień nazwę: Bez nazwy" })).toBeTruthy();
  await waitFor(() => expect(akcje.setRowValues.mock.calls).toEqual([["zakupy", { c: { name: null } }]]));
});

it("usunięty widok wraca po „Cofnij”, a ostatniego nie da się usunąć", async () => {
  const u = pokaz(pluginy());
  await u.click(screen.getByRole("button", { name: "Tabela" }));
  await u.click(await screen.findByRole("menuitem", { name: "Usuń widok" }));
  expect(widoki()).toEqual(["Tablica"]);
  await u.click(screen.getByRole("button", { name: "Tablica" }));
  expect(screen.queryByRole("menuitem", { name: "Usuń widok" })).toBeNull();
  await u.keyboard("{Escape}");
  await waitFor(() => expect(toast.mock.calls.at(-1)![0]).toBe("Usunięto widok „Tabela”, wiersze zostają"));
  cofnij();
  await waitFor(() => expect(widoki()).toEqual(["Tabela", "Tablica"]));
});

it("Tablica w bazie bez Statusu dokłada go sama", async () => {
  const u = pokaz(pusta());
  await u.click(screen.getByRole("button", { name: "Dodaj widok" }));
  await u.click(await screen.findByRole("menuitem", { name: "Tablica" }));
  expect(screen.getAllByRole("button", { name: /^Nowy wiersz: / }).map((b) => b.getAttribute("aria-label"))).toEqual(["Nowy wiersz: Do zrobienia", "Nowy wiersz: W trakcie", "Nowy wiersz: Gotowe"]);
  await waitFor(() => expect(toast.mock.calls.at(-1)![0]).toBe("Dodano kolumnę „Status”, bo ten widok jej potrzebuje"));
  await u.click(screen.getByRole("button", { name: "Nowy wiersz: W trakcie" }));
  const [, wiersz] = await waitFor(() => akcje.insertRow.mock.calls[0]);
  expect(Object.values(wiersz.values)).toEqual([akcje.addColumn.mock.calls[0][2].options[1].id]);
});

it("na Tablicy strzałka przenosi kartę i zostawia na niej fokus, a Enter ją otwiera", async () => {
  const u = pokaz(pluginy());
  await u.click(screen.getByRole("button", { name: "Tablica" }));
  screen.getByRole("button", { name: /^Superpowers, Używam/ }).focus();
  await u.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Superpowers, Do sprawdzenia/ }));
  await waitFor(() => expect(akcje.setRowValues).toHaveBeenCalledWith("pluginy", { r0: { st: "st-do-sprawdzenia" } }));
  await u.keyboard("{Enter}");
  expect(panel()).toEqual([{ databaseId: "pluginy", rowId: "r0" }]);
});

it("szablon wypełnia nową bazę i nadaje jej nazwę, a ramka startowa znika", async () => {
  const u = pokaz(pusta());
  await u.click(screen.getByRole("button", { name: "Filmy i seriale" }));
  expect(screen.queryByRole("group", { name: "Od czego zacząć" })).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>("Nazwa bazy danych").value).toBe("Filmy i seriale");
  const [, dane] = await waitFor(() => akcje.fillDatabase.mock.calls[0]);
  expect(dane).toMatchObject({ title: "Filmy i seriale", rows: [], settings: { version: 2, views: [{ name: "Tabela", layout: "table" }] } });
  expect(dane.fields).toHaveLength(8);
});

it("plik CSV zakłada kolumny i wiersze; zły plik mówi, co poprawić", async () => {
  const u = pokaz(pusta());
  const pole = screen.getByLabelText("Plik CSV");
  await u.upload(pole, new File([""], "puste.csv", { type: "text/csv" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Plik jest pusty.");
  await u.upload(pole, new File(["Nazwa;Cena\nLampa;240 zł\nDywan;890 zł"], "zakupy.csv", { type: "text/csv" }));
  expect(await screen.findByRole("button", { name: "Zmień nazwę: Lampa" })).toBeTruthy();
  expect(akcje.fillDatabase.mock.calls[0][1]).toMatchObject({ title: "zakupy", rows: [{ cells: ["Lampa", 240] }, { cells: ["Dywan", 890] }] });
});

it("zaznaczenie w drugiej bazie zdejmuje pierwsze, a Esc chowa pasek", async () => {
  const u = pokaz(zakupy(), filmy());
  await u.click(screen.getByRole("checkbox", { name: "Zaznacz: Aparat" }));
  await u.click(screen.getByRole("checkbox", { name: "Zaznacz: Dark" }));
  await u.click(screen.getByRole("checkbox", { name: "Zaznacz: Severance" }));
  expect(screen.getAllByRole("toolbar")).toHaveLength(1);
  expect(screen.getByRole("toolbar").textContent).toContain("Zaznaczone: 2");
  expect(screen.getByRole("checkbox", { name: "Zaznacz: Aparat" }).getAttribute("aria-checked")).toBe("false");
  await u.keyboard("{Escape}");
  expect(screen.queryByRole("toolbar")).toBeNull();
});

it("tytuł bazy zapisuje się po wyjściu z pola, a Esc go przywraca", async () => {
  const u = pokaz(zakupy());
  const tytul = screen.getByLabelText<HTMLInputElement>("Nazwa bazy danych");
  await u.type(tytul, "!{Escape}");
  expect(tytul.value).toBe("Na co zbieram");
  await u.clear(tytul);
  fireEvent.blur(tytul);
  await waitFor(() => expect(akcje.setDatabase.mock.calls).toEqual([["zakupy", { title: "" }]]));
  expect(tytul.placeholder).toBe("Baza danych");
});

it("baza, której nie ma, mówi o tym zamiast znikać", () => {
  render(
    <PageProvider data={strona()}>
      <DatabaseView id="nie-ma" />
    </PageProvider>,
  );
  expect(screen.getByText("Tej bazy danych nie ma albo jest w Koszu.")).toBeTruthy();
});

it("nieudany zapis nowego wiersza oddaje wpisaną nazwę", async () => {
  akcje.insertRow.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
  const u = pokaz(zakupy());
  const pole = screen.getByRole<HTMLInputElement>("textbox", { name: "Nowy wiersz" });
  await u.type(pole, "Lampa{Enter}");
  await waitFor(() => expect(pole.value).toBe("Lampa"));
});

it("import do bazy: powtórzona kolumna blokuje, a „Dodaj” wysyła jeden plan bez powtórzonych wierszy", async () => {
  const u = pokaz(zakupy());
  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("button", { name: "Importuj z CSV…" }));
  await u.upload(screen.getByLabelText("Plik CSV"), new File(["Rzecz;Cena;Uwagi\nLampa;240;do biurka\nDywan;dużo;\nAparat;120;\n"], "x.csv", { type: "text/csv" }));
  const uwagi = await screen.findByRole("combobox", { name: "Kolumna dla „Uwagi”" });
  const wybierz = async (cel: string) => {
    await u.click(uwagi);
    await u.click(await screen.findByRole("option", { name: cel }));
  };
  await wybierz("Cena");
  expect(screen.getByRole("alert").textContent).toBe("Kolumna „Cena” jest wybrana dwa razy.");
  await u.click(screen.getByRole("button", { name: "Dodaj wiersze" }));
  expect(akcje.importRows).not.toHaveBeenCalled();
  await wybierz("+ Nowa kolumna „Uwagi”");
  expect(screen.getByText("Nie pasuje do typu kolumny: 1 z 2. To pole będzie puste.")).toBeTruthy();
  await u.click(screen.getByRole("button", { name: "Dodaj 2 wiersze" }));
  expect(await screen.findByRole("button", { name: "Zmień nazwę: Dywan" })).toBeTruthy();
  expect(akcje.importRows).toHaveBeenCalledTimes(1);
});

it("eksport bierze całą bazę, a przy szukaniu tylko widoczne wiersze", async () => {
  const pliki: Blob[] = [];
  URL.createObjectURL = vi.fn((b: Blob) => `blob:${pliki.push(b)}`) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  const klik = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const u = pokaz(zakupy());
  const eksport = async () => {
    await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
    await u.click(screen.getByRole("button", { name: "Eksportuj CSV" }));
    return (await pliki.at(-1)!.text()).trim().split("\r\n");
  };
  expect(await eksport()).toHaveLength(13);
  await u.click(screen.getByRole("button", { name: "Szukaj" }));
  await u.keyboard("aparat");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Zmień nazwę: Rower gravel" })).toBeNull());
  expect(await eksport()).toEqual(["Rzecz,Opis,Status,Cena,Zebrane", 'Aparat,"Używany, z jednym obiektywem",Pomysł,4800,10']);
  expect((klik.mock.contexts[0] as HTMLAnchorElement).download).toBe("na-co-zbieram.csv");
  klik.mockRestore();
});

it("usunięcie ostatniego wiersza z menu nie gubi fokusu", async () => {
  const u = pokaz(zakupy());
  await u.click(screen.getByRole("button", { name: "Menu wiersza: Zegarek do biegania" }));
  await u.click(await screen.findByRole("menuitem", { name: "Usuń" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Zmień nazwę: Zegarek do biegania" })).toBeNull());
  await waitFor(() => expect(document.activeElement).not.toBe(document.body));
});

it("okładki kart: zdjęcia podpisane jedną prośbą, a wygasły adres pobrany od nowa tylko raz", async () => {
  const dane = zakupy();
  const obraz = (id: string, path: string) => (dane.rows.find((r) => r.id === id)!.body = [{ id: "i", type: "image", props: { url: `img:${path}` } }]);
  obraz("c", "u1/aparat.png");
  obraz("d", "u1/rower.png");
  dane.rows.find((r) => r.id === "e")!.body = [{ id: "t", type: "paragraph", content: [{ type: "text", text: "Koniecznie z mapami", styles: {} }] }];
  signFiles.mockImplementation(async (_, paths) => Object.fromEntries(paths.map((p) => [p, `https://x.test/${p}?${signFiles.mock.calls.length}`])));
  const u = pokaz(dane);
  await u.click(screen.getByRole("button", { name: "Dodaj widok" }));
  await u.click(await screen.findByRole("menuitem", { name: "Karty" }));
  const zdjecia = () => [...document.querySelectorAll("article img")].map((i) => i.getAttribute("src"));
  await waitFor(() => expect(zdjecia()).toEqual(["https://x.test/u1/aparat.png?1", "https://x.test/u1/rower.png?1"]));
  expect(signFiles.mock.calls).toEqual([["page-images", ["u1/aparat.png", "u1/rower.png"]]]);
  expect(screen.getByText("Koniecznie z mapami")).toBeTruthy();
  fireEvent.error(document.querySelector("article img")!);
  await waitFor(() => expect(zdjecia()[0]).toBe("https://x.test/u1/aparat.png?2"));
  fireEvent.error(document.querySelector("article img")!);
  await waitFor(() => expect(zdjecia()).toHaveLength(1));
  expect(signFiles).toHaveBeenCalledTimes(2);
});

it("„Pokaż tytuł bazy” chowa nazwę tylko w otwartym widoku, a po włączeniu wraca ta sama", async () => {
  const u = pokaz(zakupy());
  const tytul = () => screen.queryByRole("textbox", { name: "Nazwa bazy danych" }) as HTMLInputElement | null;
  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  const przelacznik = screen.getByRole("switch", { name: "Pokaż tytuł bazy" });
  await u.click(przelacznik);
  expect(tytul()).toBeNull();
  await waitFor(() => expect(akcje.saveTableSettings).toHaveBeenCalled());
  const [, zapisane] = akcje.saveTableSettings.mock.calls.at(-1)!;
  expect(zapisane.views.map((v: { hide_title: boolean }) => v.hide_title).filter(Boolean)).toHaveLength(1);
  await u.keyboard("{Escape}");

  const [pierwszy, drugi] = within(screen.getByRole("group", { name: "Widoki" })).getAllByRole("button");
  await u.click(drugi);
  expect(tytul()!.value).toBe("Na co zbieram");
  await u.click(pierwszy);
  expect(tytul()).toBeNull();
  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("switch", { name: "Pokaż tytuł bazy" }));
  expect(tytul()!.value).toBe("Na co zbieram");
});

it("własna ikona widoku: zapisuje się w widoku, nie gubi wpisanej nazwy, a po usunięciu wraca ikona układu", async () => {
  const u = pokaz(zakupy());
  const zakladka = () => within(screen.getByRole("group", { name: "Widoki" })).getAllByRole("button")[0];
  const ikona = () => zakladka().querySelector("[data-page-icon]")?.getAttribute("data-page-icon") ?? null;
  const ostatnie = () => akcje.saveTableSettings.mock.calls.at(-1)![1].views as { name: string; icon: string }[];
  const stara = zakladka().textContent;
  expect(ikona()).toBeNull();

  await u.click(zakladka());
  await u.click(await screen.findByRole("menuitem", { name: "Zmień nazwę" }));
  const nazwa = await screen.findByRole("textbox", { name: "Nazwa widoku" });
  await waitFor(() => expect(document.activeElement).toBe(nazwa));
  await u.clear(nazwa);
  await u.type(nazwa, "Zakupy");
  await u.click(screen.getByRole("button", { name: "Zmień ikonę widoku" }));
  await u.click(document.querySelector<HTMLElement>("[data-id=star]")!);
  expect(ikona()).toBe("star");
  expect((screen.getByRole("textbox", { name: "Nazwa widoku" }) as HTMLInputElement).value).toBe("Zakupy");
  expect(zakladka().textContent).toBe(stara);
  await u.type(screen.getByRole("textbox", { name: "Nazwa widoku" }), "{Enter}");
  await waitFor(() => expect(ostatnie()[0]).toMatchObject({ name: "Zakupy", icon: "lucide:star#0" }));
  expect(ostatnie().slice(1).every((v) => v.icon === "")).toBe(true);

  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("button", { name: "Zmień ikonę widoku" }));
  await u.click(screen.getByRole("button", { name: "Usuń ikonę" }));
  expect(ikona()).toBeNull();
  await waitFor(() => expect(ostatnie()[0].icon).toBe(""));
});

it("grupowanie po Status: wiersz dodany w grupie ma jej status, suma jest w każdej, a „Usuń” da się cofnąć", async () => {
  const u = pokaz(zakupy());
  const grupy = () => screen.queryAllByRole("button", { name: /^(Zwiń|Rozwiń) grupę: / }).map((b) => b.getAttribute("aria-label"));
  const sumy = () => [...document.querySelectorAll("[data-suma]")].map((w) => w.textContent!.replaceAll("\u00a0", " "));
  expect(sumy()).toEqual(["suma40 500 zł"]);

  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("button", { name: /^Grupowanie/ }));
  await u.click(screen.getByRole("radio", { name: "Status" }));
  expect(screen.getByRole("button", { name: "Wróć" })).toHaveFocus();
  expect(grupy()).toHaveLength(3);
  expect(sumy().sort()).toEqual(["suma1 450 zł", "suma34 250 zł", "suma4 800 zł"]);
  await u.click(screen.getByRole("button", { name: "Ukryj grupę: Zbieram" }));
  expect(grupy()).not.toContain("Zwiń grupę: Zbieram");
  await u.click(screen.getByRole("button", { name: "Pokaż wszystkie" }));
  const pierwsza = grupy()[0]!.replace("Zwiń grupę: ", "");
  screen.getByRole("button", { name: new RegExp(`^Przesuń grupę: ${pierwsza}`) }).focus();
  await u.keyboard("{ArrowDown}");
  expect(grupy()[1]).toBe(`Zwiń grupę: ${pierwsza}`);
  await u.keyboard("{Escape}");

  await u.type(screen.getByRole("textbox", { name: "Nowy wiersz w grupie: Kupione" }), "Namiot{Enter}");
  expect(akcje.insertRow.mock.calls.at(-1)![1]).toMatchObject({ values: { name: "Namiot", st: "st-kupione" } });
  await u.click(screen.getByRole("button", { name: "Zwiń grupę: Kupione" }));
  expect(screen.queryByRole("button", { name: "Zmień nazwę: Namiot" })).toBeNull();
  expect(screen.getByRole("button", { name: "Zmień nazwę: Aparat" })).toBeTruthy();

  await u.click(screen.getByRole("button", { name: "Ustawienia widoku" }));
  await u.click(screen.getByRole("button", { name: /^Grupowanie/ }));
  await u.click(screen.getByRole("button", { name: "Usuń grupowanie" }));
  expect(grupy()).toEqual([]);
  await waitFor(() => expect(toast.mock.calls.at(-1)![0]).toBe("Usunięto grupowanie"));
  cofnij();
  await waitFor(() => expect(grupy()).toHaveLength(3));
});

it("zaznaczanie w grupie bierze tylko jej wiersze i nie rusza zaznaczonych gdzie indziej", async () => {
  const dane = zakupy();
  (dane.settings as StoredSettings).views[0].grouping = { field_id: "st", dir: "asc", order: ["st-pomysł", "st-zbieram", "st-kupione"], hidden: [], collapsed: [], hide_empty: true };
  const u = pokaz(dane);
  const zaznaczone = () => screen.getAllByRole("checkbox", { name: /^Zaznacz: / }).filter((c) => c.getAttribute("aria-checked") === "true").map((c) => c.getAttribute("aria-label")!.slice(9));
  await u.click(screen.getByRole("checkbox", { name: "Zaznacz: Aparat" }));
  const zbieram = screen.getByRole("checkbox", { name: "Zaznacz wiersze w grupie: Zbieram" });
  await u.click(zbieram);
  expect(zaznaczone()).toEqual(["Aparat", "Remont mieszkania", "Stanowisko do pracy", "Rower gravel"]);
  await u.click(zbieram);
  expect(zaznaczone()).toEqual(["Aparat"]);
});

it("wiersz dodany do zwiniętej grupy: komunikat mówi, gdzie jest, a „Pokaż grupę” go odsłania", async () => {
  const dane = zakupy();
  (dane.settings as StoredSettings).views[0].grouping = { field_id: "name", dir: "asc", order: [], hidden: [], collapsed: ["R"], hide_empty: true };
  const u = pokaz(dane);
  await u.type(screen.getByRole("textbox", { name: "Nowy wiersz" }), "Rakieta{Enter}");
  expect(screen.queryByRole("button", { name: "Zmień nazwę: Rakieta" })).toBeNull();
  expect(screen.getByText(/Wiersz „Rakieta” jest w zwiniętej grupie „R”/)).toBeTruthy();
  await u.click(screen.getByRole("button", { name: "Pokaż grupę" }));
  expect(screen.getByRole("button", { name: "Zmień nazwę: Rakieta" })).toBeTruthy();
  expect(screen.queryByText(/Wiersz „Rakieta” jest/)).toBeNull();
});
