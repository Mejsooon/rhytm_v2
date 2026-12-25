import { BlockNoteEditor, createExtension } from "@blocknote/core";
import { pl } from "@blocknote/core/locales";

import { eachBlock, type DocBlock } from "../doc-model";
import { linkHref } from "../page-model";
import { schema, type Editor } from "./blocks";
import { cleanDoc } from "./clean-doc";
import { openToggle } from "./commands";
import { isTextBlock } from "./menu";

// Shortcuts call the current functions of the component, while the editor outlives a single render
export const ACTIONS = new WeakMap<object, { menu(id: string): void; duplicate(id: string): void; leaveTop(): boolean }>();

export function createEditor(initial: DocBlock[], ariaLabel: string): Editor {
  const doc = cleanDoc(initial);
  for (const b of eachBlock(doc)) if (b.type === "toggleListItem") openToggle(b.id, true);
  return BlockNoteEditor.create({
    schema,
    initialContent: doc as never,
    animations: false,
    trailingBlock: false,
    dictionary: { ...pl, placeholders: {}, toggle_blocks: { add_block_button: "Pusta lista. Kliknij, żeby coś dodać.", toggle_button: "Zwiń albo rozwiń" } },
    domAttributes: { editor: { role: "textbox", "aria-multiline": "true", "aria-label": ariaLabel, spellcheck: "false" } },
    dropCursor: { width: 3, color: "#3f7350" },
    sideMenu: { hoverMargin: 56 },
    disableExtensions: ["quote-block-shortcuts", "divider-block-shortcuts"],
    links: {
      isValidLink: (href) => linkHref(href) !== null && !/^[/#?]/.test(href.trim()),
      onClick: (e) => {
        const href = linkHref((e.target as Element).closest("a")?.getAttribute("href") ?? "");
        if (href) window.open(href, "_blank", "noopener,noreferrer");
      },
    },
    // The editor container handles image files (below); plain text is pasted line by line, Markdown as blocks
    pasteHandler: ({ defaultPasteHandler }) => defaultPasteHandler({ plainTextAsMarkdown: false }),
    extensions: [
      createExtension({
        key: "pages",
        inputRules: [
          {
            find: /^>\s$/,
            replace: ({ editor: e }) => {
              openToggle(e.getTextCursorPosition().block.id);
              return { type: "toggleListItem", props: {} };
            },
          },
          { find: /^["„”“]\s$/, replace: () => ({ type: "quote", props: {} }) },
          { find: /^1\)\s$/, replace: ({ editor: e }) => (e.getTextCursorPosition().block.type === "heading" ? undefined : { type: "numberedListItem", props: {} }) },
          { find: /^```$/, replace: ({ editor: e }) => (e.getTextCursorPosition().block.type === "paragraph" ? { type: "codeBlock", props: {}, content: [] } : undefined) },
          {
            find: /^(---|—-)$/,
            replace: ({ editor: e }) => {
              const { block } = e.getTextCursorPosition();
              if (block.type !== "paragraph") return undefined;
              // After the conversion the cursor moves to the line below the divider
              queueMicrotask(() => {
                const next = e.getNextBlock(block.id);
                e.setTextCursorPosition(next && isTextBlock(next.type) ? next : e.insertBlocks([{ type: "paragraph" }], block.id, "after")[0], "start");
              });
              return { type: "divider", props: {} };
            },
          },
        ],
        keyboardShortcuts: {
          "Mod-Enter": ({ editor: e }) => {
            const { block } = e.getTextCursorPosition();
            if (block.type === "checkListItem") e.updateBlock(block.id, { props: { checked: !block.props.checked } });
            return block.type === "checkListItem";
          },
          "Mod-d": ({ editor: e }) => {
            ACTIONS.get(e)?.duplicate(e.getTextCursorPosition().block.id);
            return true;
          },
          "Mod-/": ({ editor: e }) => {
            ACTIONS.get(e)?.menu(e.getTextCursorPosition().block.id);
            return true;
          },
          ArrowUp: ({ editor: e, event }) => !event.shiftKey && !!ACTIONS.get(e)?.leaveTop(),
        },
      }),
    ],
  }) as unknown as Editor;
}
