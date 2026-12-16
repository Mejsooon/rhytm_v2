// Panel wiersza na prawdziwych silnikach; edytor zastępuje pole tekstowe, a zapisy na serwerze są zamockowane
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { akcje, toast } = vi.hoisted(() => ({
  akcje: Object.fromEntries(
    ["deletePageRows", "insertRow", "saveRowBody", "setRowValues", "signImages", "fetchLinkTitles", "openRowContent", "savePageBody", "updatePage", "setFavorite", "setRowIcon", "createDatabase", "cloneDatabase", "createSubpage", "fillDatabase", "setDatabase", "addColumn", "addOption", "copyRows", "deleteColumn", "importRows", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows", "saveColumn", "saveTableSettings", "deletePage", "restorePage", "duplicatePage"].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("next/dynamic", () => ({ default: () => EdytorTestowy }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../actions", () => akcje);
vi.mock("../doc-actions", () => akcje);
vi.mock("./database-view", () => ({ DatabaseView: () => null }));

import type { DocBlock } from "../doc-model";
import type { LoadedDatabase } from "../load-page";
import { PageProvider, usePageContext } from "../page-context";
import { pluginy, strona, zakupy } from "../test-data";
import { RowPanel } from "./row-panel";

const akapit = (text: string): DocBlock => ({ id: "x", type: "paragraph", content: [{ type: "text", text, styles: {} }] });
const tekst = (doc: DocBlock[]) => doc.map((b) => (b.content as { text: string }[] | undefined)?.[0]?.text ?? `[${b.type} ${b.props?.ref}]`).join("\n");
function EdytorTestowy({ initial, onChange }: { initial: DocBlock[]; onChange: (d: DocBlock[]) => void }) {
  return <textarea aria-label="Treść wiersza" defaultValue={tekst(initial)} onChange={(e) => onChange([akapit(e.target.value)])} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true, urls: {}, bodies: {} });
  akcje.saveRowBody.mockImplementation(async (_id: string, _b: unknown, wersja: number) => ({ ok: true, version: wersja + 1 }));
  akcje.openRowContent.mockResolvedValue({ ok: true, databases: [], pages: [] });
});

const KOLEJNOSC = ["a", "a1", "a2", "a3"];
function Strona({ start, kolejna }: { start: string; kolejna?: { databaseId: string; rowId: string } }) {
  const ctx = usePageContext();
  return (
    <>
      <button onClick={() => ctx.openRow({ databaseId: "zakupy", rowId: start })}>tabela</button>
      <button onClick={() => ctx.reportOrder("zakupy", KOLEJNOSC)}>kolejność</button>
      {kolejna && <button onClick={() => ctx.openRow(kolejna)}>zagnieżdżona</button>}
      <RowPanel />
    </>
  );
}
async function otworz(start = "a2", body?: DocBlock[], kolejna?: { databaseId: string; rowId: string }) {
  const baza = zakupy();
  if (body) baza.rows.find((r) => r.id === start)!.body = body;
  const user = userEvent.setup();
  const wynik = render(
    <PageProvider data={strona(baza)}>
      <Strona start={start} kolejna={kolejna} />
    </PageProvider>,
  );
  await user.click(screen.getByRole("button", { name: "kolejność" }));
  await user.click(screen.getByRole("button", { name: "tabela" }));
  return { user, ...wynik };
}
const panel = (nazwa?: string) => screen.getByRole("dialog", nazwa ? { name: `Wiersz: ${nazwa}` } : {});
const pole = (nazwa: string) => screen.getByRole("textbox", { name: nazwa });

it("Esc zamyka panel i oddaje fokus, a w polu najpierw cofa wpisywanie", async () => {
  const { user } = await otworz();
  expect(panel("Łazienka")).toHaveFocus();
  await user.clear(pole("Opis"));
  await user.keyboard("coś innego{Escape}");
  expect(pole("Opis")).toHaveValue("Płytki i prysznic");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(akcje.setRowValues).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "tabela" })).toHaveFocus();
});

it("strzałki przechodzą między wierszami i kończą się na brzegach", async () => {
  const { user } = await otworz();
  await user.keyboard("{ArrowDown}{ArrowDown}");
  expect(panel("Podłogi")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Następny wiersz" })).toHaveAttribute("aria-disabled", "true");
  await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}");
  expect(panel("Remont mieszkania")).toBeInTheDocument();
});

it("zmiana wiersza i wyjście ze strony od razu zapisują ostatnie znaki treści", async () => {
  const { user, unmount } = await otworz("a2", [akapit("Ba")]);
  await user.type(pole("Treść wiersza"), "t");
  await user.click(screen.getByRole("button", { name: "Następny wiersz" }));
  await waitFor(() => expect(akcje.saveRowBody).toHaveBeenLastCalledWith("a2", [akapit("Bat")], 0, [], []));
  await user.click(screen.getByRole("button", { name: "Poprzedni wiersz" }));
  expect(pole("Treść wiersza")).toHaveValue("Bat");
  await user.type(pole("Treść wiersza"), "eria");
  unmount();
  await waitFor(() => expect(akcje.saveRowBody).toHaveBeenLastCalledWith("a2", [akapit("Bateria")], 1, [], []));
});

it("baza z treści wiersza, o której treść nie wie, dochodzi na końcu; jej wiersz otwiera się w tym samym panelu z powrotem", async () => {
  const wTresci: LoadedDatabase = { ...pluginy(), id: "b-w-wierszu" };
  akcje.openRowContent.mockResolvedValue({ ok: true, databases: [wTresci], pages: [] });
  const { user } = await otworz("a2", [akapit("Ba")], { databaseId: "b-w-wierszu", rowId: wTresci.rows[0].id });
  await waitFor(() => expect(pole("Treść wiersza")).toHaveValue("Ba\n[database b-w-wierszu]"));

  await user.click(screen.getByRole("button", { name: "zagnieżdżona" }));
  expect(panel("Superpowers")).toBeInTheDocument();
  await user.click(within(panel()).getByRole("button", { name: "Łazienka" }));
  expect(panel("Łazienka")).toBeInTheDocument();
  // Wiersz z bazy na stronie zastępuje cały stos
  await user.click(screen.getByRole("button", { name: "zagnieżdżona" }));
  await user.click(screen.getByRole("button", { name: "tabela" }));
  expect(within(panel("Łazienka")).queryByRole("button", { name: "Superpowers" })).not.toBeInTheDocument();
});

it("liczby wiersza z podwierszami są sumą bez edycji, a zła liczba się nie zapisuje", async () => {
  const { user } = await otworz("a");
  expect(screen.queryByRole("textbox", { name: "Cena" })).not.toBeInTheDocument();
  expect(screen.getByText(/^suma \d podwierszy$/)).toBeInTheDocument();
  await user.clear(pole("Zebrane"));
  await user.keyboard("dużo{Enter}");
  expect(toast.error).toHaveBeenLastCalledWith("To pole przyjmuje tylko liczby.", expect.anything());
  expect(pole("Zebrane")).toHaveValue("45");
  await user.clear(pole("Zebrane"));
  await user.keyboard("50 %{Enter}");
  await waitFor(() => expect(akcje.setRowValues).toHaveBeenCalledWith("zakupy", { a: { saved: 50 } }));
});

it("klik w zaznaczoną opcję ją czyści, nazwę można wyczyścić, a nowy podwiersz dochodzi do listy", async () => {
  const { user } = await otworz("a");
  await user.click(within(screen.getByRole("radiogroup", { name: "Status" })).getByRole("radio", { name: "Zbieram" }));
  await waitFor(() => expect(akcje.setRowValues).toHaveBeenLastCalledWith("zakupy", { a: { st: null } }));
  await user.type(pole("Nowy podwiersz"), "Balkon{Enter}");
  expect(screen.getByRole("button", { name: /Balkon/ })).toBeInTheDocument();
  await user.clear(pole("Nazwa wiersza"));
  await user.keyboard("{Enter}");
  expect(panel("Bez nazwy")).toBeInTheDocument();
});

it("usunięcie wiersza zamyka panel", async () => {
  const { user } = await otworz();
  await user.click(screen.getByRole("button", { name: "Usuń wiersz" }));
  await waitFor(() => expect(akcje.deletePageRows).toHaveBeenCalledWith(["a2"]));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
