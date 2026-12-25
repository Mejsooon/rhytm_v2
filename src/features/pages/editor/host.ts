// The contract between the editor and the page or row screen, and the context for blocks drawn inside the document.
import { createContext, useContext, type ReactNode } from "react";

import type { DatabaseView } from "./menu";

export type { DatabaseView };
export type EditorApi = { focusStart(): void; add(type: "database" | "todo" | "page"): void };
export type EditorHost = {
  // An empty `refId` with `from` set lasts only until the copy is made
  renderDatabase(props: { blockId: string; refId: string }): ReactNode;
  // Returns the id at once, the save runs in the background
  createDatabase(view: DatabaseView): string;
  // Returns the id of the copy at once
  cloneDatabase(from: string): string;
  // null = it failed (the message was already shown)
  createSubpage(): Promise<string | null>;
  openPage(id: string): void;
  // null = the page does not exist or is in the trash
  pageInfo(id: string): { title: string; icon: string } | null;
  blockLink(blockId: string): string;
  imageUrl(path: string): Promise<string | null>;
  // The path of the uploaded image; null = an error, the message was already shown
  uploadImage(file: File): Promise<string | null>;
  // Changes a block in the saved content when the editor is no longer on screen
  patchBlock(blockId: string, props: Record<string, unknown>): void;
  linkTitle(url: string): Promise<string | null>;
  renderIcon(icon: string, size: number): ReactNode;
  renderIconPicker(props: { value: string; onPick(icon: string): void; onClose(): void }): ReactNode;
};

export type BlockContextValue = {
  host: EditorHost;
  uploading: ReadonlySet<string>;
  upload(blockId: string, file: File): void;
  // A link block inserted a moment ago: its field should get the cursor
  focusField: string | null;
  // The place is given in the window
  openMenu(blockId: string, x: number, y: number): void;
  // Several blocks are selected and this is one of them: its handle works for all
  isSelected(blockId: string): boolean;
  grabSelected(e: Pick<PointerEvent, "button" | "clientX" | "clientY">): void;
  // The click after dropping blocks does not open the menu
  justDropped(): boolean;
  // The phone draws blocks without text, and the icon of a callout, in its own way
  renderCard?(block: { id: string; type: string; props: Record<string, unknown> }): ReactNode;
};
export const BlockContext = createContext<BlockContextValue | null>(null);
export function useBlockContext(): BlockContextValue {
  const value = useContext(BlockContext);
  if (!value) throw new Error("Blok edytora poza DocEditor");
  return value;
}
