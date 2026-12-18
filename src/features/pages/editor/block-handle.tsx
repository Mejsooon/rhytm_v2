"use client";

import { SideMenuExtension, SuggestionMenu } from "@blocknote/core/extensions";
import { useBlockNoteEditor, useExtension, useExtensionState } from "@blocknote/react";

import type { Editor } from "./blocks";
import { isEmptyText } from "./commands";
import { useBlockContext } from "./host";
import { blockName } from "./menu";

export function BlockHandle() {
  const editor = useBlockNoteEditor() as unknown as Editor;
  const { openMenu, isSelected, grabSelected, justDropped } = useBlockContext();
  const sideMenu = useExtension(SideMenuExtension);
  const slashMenu = useExtension(SuggestionMenu);
  const id = useExtensionState(SideMenuExtension, { selector: (s) => s?.blockId });
  const b = id === undefined ? undefined : editor.getBlock(id);
  if (!b) return null;
  return (
    <div className="dx-g" data-block={b.id}>
      <button
        type="button"
        aria-label="Dodaj blok niżej"
        title="Dodaj blok niżej"
        onClick={() => {
          const isEmpty = isEmptyText(b) && b.type !== "codeBlock" ? b : editor.insertBlocks([{ type: "paragraph" }], b, "after")[0];
          editor.setTextCursorPosition(isEmpty, "end");
          slashMenu.openSuggestionMenu("/", { deleteTriggerCharacter: true });
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M5 12h14M12 5v14" />
        </svg>
      </button>
      <button
        type="button"
        className="hd"
        aria-label={`Menu bloku: ${blockName(b.type, b.props)}`}
        title="Kliknij: menu bloku. Przeciągnij: przenieś."
        aria-haspopup="menu"
        // Selected blocks may have gaps between them, which the browser drag of the editor cannot carry
        draggable={!isSelected(b.id)}
        onPointerDown={(e) => isSelected(b.id) && grabSelected(e)}
        onDragStart={(e) => sideMenu.blockDragStart(e.nativeEvent, b.id)}
        onDragEnd={() => sideMenu.blockDragEnd()}
        onClick={(e) => {
          if (justDropped()) return;
          const r = e.currentTarget.getBoundingClientRect();
          openMenu(b.id, r.left - 22, r.bottom);
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {[6, 12, 18].flatMap((cy) => [9, 15].map((cx) => <circle key={`${cx} ${cy}`} cx={cx} cy={cy} r="1.6" />))}
        </svg>
      </button>
    </div>
  );
}
