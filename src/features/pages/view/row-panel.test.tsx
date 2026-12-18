// The real engines; a text field replaces the editor, and server saves are mocked
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { actions, toast } = vi.hoisted(() => ({
  actions: Object.fromEntries(
    ["deletePageRows", "insertRow", "saveRowBody", "setRowValues", "fetchLinkTitles", "openRowContent", "savePageBody", "updatePage", "setFavorite", "setRowIcon", "createDatabase", "cloneDatabase", "createSubpage", "fillDatabase", "setDatabase", "addColumn", "addOption", "copyRows", "deleteColumn", "importRows", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows", "saveColumn", "saveTableSettings", "deletePage", "restorePage", "duplicatePage"].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("next/dynamic", () => ({ default: () => TestEditor }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../actions", () => actions);
vi.mock("../doc-actions", () => actions);
vi.mock("./database-view", () => ({ DatabaseView: () => null }));

import type { DocBlock } from "../doc-model";
import type { LoadedDatabase } from "../load-page";
import { PageProvider, usePageContext } from "../page-context";
import { pluginsDatabase, pageWith, shoppingDatabase } from "../test-data";
import { RowPanel } from "./row-panel";

const paragraph = (text: string): DocBlock => ({ id: "x", type: "paragraph", content: [{ type: "text", text, styles: {} }] });
const textOf = (doc: DocBlock[]) => doc.map((b) => (b.content as { text: string }[] | undefined)?.[0]?.text ?? `[${b.type} ${b.props?.ref}]`).join("\n");
function TestEditor({ initial, onChange }: { initial: DocBlock[]; onChange: (d: DocBlock[]) => void }) {
  return <textarea aria-label="Treść wiersza" defaultValue={textOf(initial)} onChange={(e) => onChange([paragraph(e.target.value)])} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true, urls: {}, bodies: {} });
  actions.saveRowBody.mockImplementation(async (_id: string, _b: unknown, version: number) => ({ ok: true, version: version + 1 }));
  actions.openRowContent.mockResolvedValue({ ok: true, databases: [], pages: [] });
});

const ORDER = ["a", "a1", "a2", "a3"];
function TestScreen({ start, nextOpen }: { start: string; nextOpen?: { databaseId: string; rowId: string } }) {
  const ctx = usePageContext();
  return (
    <>
      <button onClick={() => ctx.openRow({ databaseId: "zakupy", rowId: start })}>tabela</button>
      <button onClick={() => ctx.reportOrder("zakupy", ORDER)}>kolejność</button>
      {nextOpen && <button onClick={() => ctx.openRow(nextOpen)}>zagnieżdżona</button>}
      <RowPanel />
    </>
  );
}
async function openPanel(start = "a2", body?: DocBlock[], nextOpen?: { databaseId: string; rowId: string }) {
  const database = shoppingDatabase();
  if (body) database.rows.find((r) => r.id === start)!.body = body;
  const user = userEvent.setup();
  const result = render(
    <PageProvider data={pageWith(database)}>
      <TestScreen start={start} nextOpen={nextOpen} />
    </PageProvider>,
  );
  await user.click(screen.getByRole("button", { name: "kolejność" }));
  await user.click(screen.getByRole("button", { name: "tabela" }));
  return { user, ...result };
}
const panel = (name?: string) => screen.getByRole("dialog", name ? { name: `Wiersz: ${name}` } : {});
const field = (name: string) => screen.getByRole("textbox", { name });

it("Esc closes the panel and returns focus, and in a field it undoes typing first", async () => {
  const { user } = await openPanel();
  expect(panel("Łazienka")).toHaveFocus();
  await user.clear(field("Opis"));
  await user.keyboard("coś innego{Escape}");
  expect(field("Opis")).toHaveValue("Płytki i prysznic");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(actions.setRowValues).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "tabela" })).toHaveFocus();
});

it("arrows move between rows and stop at the ends", async () => {
  const { user } = await openPanel();
  await user.keyboard("{ArrowDown}{ArrowDown}");
  expect(panel("Podłogi")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Następny wiersz" })).toHaveAttribute("aria-disabled", "true");
  await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}");
  expect(panel("Remont mieszkania")).toBeInTheDocument();
});

it("changing the row and leaving the page save the last typed characters at once", async () => {
  const { user, unmount } = await openPanel("a2", [paragraph("Ba")]);
  await user.type(field("Treść wiersza"), "t");
  await user.click(screen.getByRole("button", { name: "Następny wiersz" }));
  await waitFor(() => expect(actions.saveRowBody).toHaveBeenLastCalledWith("a2", [paragraph("Bat")], 0, [], []));
  await user.click(screen.getByRole("button", { name: "Poprzedni wiersz" }));
  expect(field("Treść wiersza")).toHaveValue("Bat");
  await user.type(field("Treść wiersza"), "eria");
  unmount();
  await waitFor(() => expect(actions.saveRowBody).toHaveBeenLastCalledWith("a2", [paragraph("Bateria")], 1, [], []));
});

it("a database the body does not know about is added at the end; its row opens in the same panel with a way back", async () => {
  const inBody: LoadedDatabase = { ...pluginsDatabase(), id: "b-w-wierszu" };
  actions.openRowContent.mockResolvedValue({ ok: true, databases: [inBody], pages: [] });
  const { user } = await openPanel("a2", [paragraph("Ba")], { databaseId: "b-w-wierszu", rowId: inBody.rows[0].id });
  await waitFor(() => expect(field("Treść wiersza")).toHaveValue("Ba\n[database b-w-wierszu]"));

  await user.click(screen.getByRole("button", { name: "zagnieżdżona" }));
  expect(panel("Superpowers")).toBeInTheDocument();
  await user.click(within(panel()).getByRole("button", { name: "Łazienka" }));
  expect(panel("Łazienka")).toBeInTheDocument();
  // A row of a database on the page replaces the whole stack
  await user.click(screen.getByRole("button", { name: "zagnieżdżona" }));
  await user.click(screen.getByRole("button", { name: "tabela" }));
  expect(within(panel("Łazienka")).queryByRole("button", { name: "Superpowers" })).not.toBeInTheDocument();
});

it("numbers of a row with children are sums without editing, and a bad number is not saved", async () => {
  const { user } = await openPanel("a");
  expect(screen.queryByRole("textbox", { name: "Cena" })).not.toBeInTheDocument();
  expect(screen.getByText(/^suma \d podwierszy$/)).toBeInTheDocument();
  await user.clear(field("Zebrane"));
  await user.keyboard("dużo{Enter}");
  expect(toast.error).toHaveBeenLastCalledWith("To pole przyjmuje tylko liczby.", expect.anything());
  expect(field("Zebrane")).toHaveValue("45");
  await user.clear(field("Zebrane"));
  await user.keyboard("50 %{Enter}");
  await waitFor(() => expect(actions.setRowValues).toHaveBeenCalledWith("zakupy", { a: { saved: 50 } }));
});

it("clicking a selected option clears it, the name can be cleared, and a new child joins the list", async () => {
  const { user } = await openPanel("a");
  await user.click(within(screen.getByRole("radiogroup", { name: "Status" })).getByRole("radio", { name: "Zbieram" }));
  await waitFor(() => expect(actions.setRowValues).toHaveBeenLastCalledWith("zakupy", { a: { st: null } }));
  await user.type(field("Nowy podwiersz"), "Balkon{Enter}");
  expect(screen.getByRole("button", { name: /Balkon/ })).toBeInTheDocument();
  await user.clear(field("Nazwa wiersza"));
  await user.keyboard("{Enter}");
  expect(panel("Bez nazwy")).toBeInTheDocument();
});

it("deleting the row closes the panel", async () => {
  const { user } = await openPanel();
  await user.click(screen.getByRole("button", { name: "Usuń wiersz" }));
  await waitFor(() => expect(actions.deletePageRows).toHaveBeenCalledWith(["a2"]));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
