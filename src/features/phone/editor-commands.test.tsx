import { beforeEach, expect, it, vi } from "vitest";

import type { DocBlock } from "@/features/pages/doc-model";
import { createEditor } from "@/features/pages/editor/create-editor";
import type { EditorHost } from "@/features/pages/editor/host";

import { describe as placeOf, runCommand } from "./editor-commands";
import type { EditorCommand } from "./editor-scene";

const text = (id: string, content: string): DocBlock => ({ id, type: "paragraph", props: {}, content: [{ type: "text", text: content, styles: {} }], children: [] }) as DocBlock;
const host = { cloneDatabase: vi.fn(() => "copy"), createDatabase: () => "new", createSubpage: async () => "sub" } as unknown as EditorHost;
let editor: ReturnType<typeof createEditor>;
const run = (command: EditorCommand) => runCommand(editor, host, command);
const ids = () => editor.document.map(({ id }) => id);

beforeEach(() => {
  editor = createEditor([text("a", "jeden"), text("b", "dwa"), text("c", "trzy")], "Treść");
  editor.mount(document.body.appendChild(document.createElement("div")));
});

it("moves a block and stops at the end", async () => {
  await run({ do: "move", id: "a", by: 1 });
  expect(ids().slice(0, 3)).toEqual(["b", "a", "c"]);
  expect(placeOf(editor, editor.getBlock("b")!)).toMatchObject({ canGoUp: false, canGoDown: true });
});

it("takes a removal back", async () => {
  const said = await run({ do: "remove", ids: ["a", "b"] });
  expect(ids()).not.toContain("a");
  expect(said?.text).toContain("2 bloki");
  said?.undo();
  expect(ids().slice(0, 3)).toEqual(["a", "b", "c"]);
});

it("marks the whole block when nothing is selected", async () => {
  editor.setTextCursorPosition("b", "end");
  await run({ do: "style", name: "bold" });
  expect(editor.getBlock("b")?.content).toEqual([{ type: "text", text: "dwa", styles: { bold: true } }]);
  expect(editor.getBlock("a")?.content).toEqual([{ type: "text", text: "jeden", styles: {} }]);
});

it("turns blocks and takes out only the database the server refused", async () => {
  await run({ do: "turn", ids: ["a"], item: "checkListItem" });
  expect(editor.getBlock("a")?.type).toBe("checkListItem");
  editor.insertBlocks([{ id: "d1", type: "database", props: { ref: "one" } }, { id: "d2", type: "database", props: { ref: "two" } }] as never, "c", "after");
  await run({ do: "dropDatabase", ref: "two" });
  expect(ids()).toContain("d1");
  expect(ids()).not.toContain("d2");
});
