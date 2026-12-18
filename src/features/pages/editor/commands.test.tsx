// Commands on several blocks, in a real editor without a screen
import { BlockNoteEditor } from "@blocknote/core";
import { beforeEach, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast }));

import { refTracker, type DocBlock } from "../doc-model";
import { schema, type Editor } from "./blocks";
import { duplicate, moveBlocks, remove, setColor, turnInto } from "./commands";
import type { EditorHost } from "./host";

beforeEach(() => void toast.mockClear());

const text = (id: string, children: unknown[] = []) => ({ id, type: "paragraph", content: id, children });
const database = { id: "db", type: "database", props: { ref: "zakupy", from: "" } };
const page = { id: "pg", type: "page", props: { ref: "kuchnia" } };
function start(...blocks: unknown[]) {
  const ed = BlockNoteEditor.create({ schema, trailingBlock: false, initialContent: blocks as never }) as unknown as Editor;
  // Without a screen the editor gives no id to the empty block left after deleting everything
  ed.mount(document.createElement("div"));
  const tracker = refTracker(ed.document as DocBlock[]);
  const tree = (blocks = ed.document): string => blocks.map((b) => (b.children.length ? `${b.id}(${tree(b.children)})` : b.id)).join(" ");
  return { ed, tree, refs: () => tracker(ed.document as DocBlock[]) };
}
const undo = () => toast.mock.calls.at(-1)![1].action.onClick();

it("deletes several blocks with a database and a subpage, and undo puts every one in its place", () => {
  const { ed, tree, refs } = start(text("a"), database, text("b", [text("b1"), text("b2")]), text("c"), page);
  remove(ed, ["db", "b1", "b2", "pg"]);
  expect(tree()).toBe("a b c");
  expect(toast.mock.calls[0][0]).toBe("Usunięto 4 bloki, bazy danych i podstrony są w Koszu");
  expect(refs()).toEqual({ removed: ["zakupy", "kuchnia"], restored: [] });
  undo();
  expect(tree()).toBe("a db b(b1 b2) c pg");
  expect(refs()).toEqual({ removed: [], restored: ["zakupy", "kuchnia"] });
});

it("a block takes its nested ones, and a whole page comes back after undo", () => {
  const { ed, tree } = start(text("a", [text("a1")]), text("b"), database);
  remove(ed, ["a", "a1", "b", "db"]);
  expect(ed.document).toHaveLength(1);
  expect(toast.mock.calls[0][0]).toBe("Usunięto 4 bloki, baza danych jest w Koszu");
  undo();
  expect(tree()).toBe("a(a1) b db");
});

it("undo leaves a block added to the same list in the meantime", () => {
  const { ed, tree } = start(text("a", [text("a1"), text("a2")]));
  remove(ed, ["a1", "a2"]);
  ed.updateBlock("a", { children: [text("new")] } as never);
  undo();
  expect(tree()).toBe("a(a1 a2 new)");
});

it("moves blocks with gaps together, and the database stays in the document all the time", () => {
  const { ed, tree, refs } = start(text("a"), database, text("b"), text("c", [text("c1")]), text("d"));
  const seen: string[][] = [];
  ed.onChange(() => void seen.push(refs().removed));
  moveBlocks(ed, ["c", "db"], "a", "before");
  expect(tree()).toBe("db c(c1) a b d");
  expect(seen.flat()).toEqual([]);
  moveBlocks(ed, ["a", "b"], "c1", "after");
  expect(tree()).toBe("db c(c1 a b) d");
});

it("duplicates below the last one, each database with its own data", () => {
  const { ed, tree } = start(text("a"), database, text("b"));
  const cloneDatabase = vi.fn(() => "kopia");
  const ids = duplicate(ed, { cloneDatabase } as unknown as EditorHost, ["a", "db"]);
  expect(tree()).toBe(`a db ${ids.join(" ")} b`);
  expect(cloneDatabase).toHaveBeenCalledWith("zakupy");
  expect(ed.getBlock(ids[1])!.props).toMatchObject({ ref: "kopia" });
});

it("changes the type and color of text only", () => {
  const { ed } = start(text("a"), database, text("b"));
  turnInto(ed, ["a", "db", "b"], "checkListItem");
  setColor(ed, ["a", "db", "b"], "backgroundColor", "green");
  expect(ed.document.map((b) => b.type)).toEqual(["checkListItem", "database", "checkListItem"]);
  expect(ed.getBlock("b")!.props).toMatchObject({ backgroundColor: "green" });
});
