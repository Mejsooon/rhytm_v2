import { blocksLabel } from "@/features/pages/blocks-label";
import { eachBlock, type DocBlock } from "@/features/pages/doc-model";
import { duplicate, insertItem, moveBlocks, removeBlocks, rootBlocks, setColor, turnInto } from "@/features/pages/editor/commands";
import type { Editor } from "@/features/pages/editor/blocks";
import type { EditorHost } from "@/features/pages/editor/host";
import { isTextBlock } from "@/features/pages/editor/menu";
import type { EditorBlock, EditorCommand } from "./editor-scene";

type Block = NonNullable<ReturnType<Editor["getBlock"]>>;

// Out of a nested place too, when there is nothing before or after it there
const neighbor = (editor: Editor, id: string, by: 1 | -1) => (by < 0 ? editor.getPrevBlock(id) : editor.getNextBlock(id)) ?? editor.getParentBlock(id);

export const describe = (editor: Editor, { id, type, props }: Block): EditorBlock => ({ id, type, props, canGoUp: !!neighbor(editor, id, -1), canGoDown: !!neighbor(editor, id, 1) });

// Without a selection a format covers the whole block
function selectForFormat(editor: Editor) {
  const { selection } = editor.prosemirrorState;
  if (!selection.empty || !isTextBlock(editor.getTextCursorPosition().block.type)) return;
  const { $from } = selection;
  editor._tiptapEditor.commands.setTextSelection({ from: $from.start(), to: $from.end() });
}

export type Undo = { text: string; undo: () => void };

// Returns what to say, with a way back, when there is something to say
export async function runCommand(editor: Editor, host: EditorHost, command: Exclude<EditorCommand, { do: "undo" | "pick" | "focus" | "done" }>): Promise<Undo | null> {
  switch (command.do) {
    case "insert": {
      const id = await insertItem(editor, host, command.at, command.item);
      if (id && command.props) editor.updateBlock(id, { props: command.props } as never);
      return null;
    }
    case "turn":
      turnInto(editor, command.ids, command.item);
      return null;
    case "colorBlocks":
      setColor(editor, command.ids, command.name, command.color);
      return null;
    case "style":
      selectForFormat(editor);
      editor.toggleStyles({ [command.name]: true });
      return null;
    case "color":
      selectForFormat(editor);
      if (command.color === "default") editor.removeStyles({ [command.name]: "" });
      else editor.addStyles({ [command.name]: command.color });
      return null;
    case "link":
      if (command.href === null) editor.deleteLink();
      else {
        selectForFormat(editor);
        editor.createLink(command.href);
      }
      return null;
    case "clear":
      selectForFormat(editor);
      editor.transact((tr) => void tr.removeMark(tr.selection.from, tr.selection.to));
      return null;
    case "nest":
      if (command.by > 0 ? editor.canNestBlock() : editor.canUnnestBlock()) editor[command.by > 0 ? "nestBlock" : "unnestBlock"]();
      return null;
    case "move": {
      const next = neighbor(editor, command.id, command.by);
      if (next) moveBlocks(editor, [command.id], next.id, command.by < 0 ? "before" : "after");
      return null;
    }
    case "duplicate": {
      const ids = duplicate(editor, host, command.ids);
      return ids.length ? { text: ids.length === 1 ? "Utworzono kopię" : `Zduplikowano ${blocksLabel(ids.length)}`, undo: () => void editor.removeBlocks(rootBlocks(editor, ids)) } : null;
    }
    case "remove":
      return removeBlocks(editor, command.ids);
    case "dropDatabase": {
      const blocks = [...eachBlock(editor.document as DocBlock[])].filter(({ type, props }) => type === "database" && props?.ref === command.ref);
      if (blocks.length) editor.removeBlocks(blocks.map(({ id }) => id));
      return null;
    }
    case "set":
      if (editor.getBlock(command.id)) editor.updateBlock(command.id, { props: command.props } as never);
      return null;
  }
}
