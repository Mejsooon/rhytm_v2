import type { DocBlock } from "@/features/pages/doc-model";

// The public page with the editor of texts
export const EDITOR_PATH = "/telefon/edytor";
// What stands above the text: a title to change, or the name of a row
export type EditorHeader = { title: string; icon: string; canEdit: boolean };
export type EditorScene = {
  type: "open";
  // One opening; everything the page says carries it, so late words of the one before are dropped
  key: number;
  doc: DocBlock[];
  header: EditorHeader;
  // Signed addresses of pictures by path
  files: Record<string, string>;
  pages: Record<string, { title: string; icon: string }>;
  databases: Record<string, string>;
  // Where the cursor goes; null: to the end. Without `isWriting` only orders come, and no keyboard.
  focus: string | null;
  isWriting: boolean;
};
export type StyleName = "bold" | "italic" | "underline" | "strike" | "code";
export type ColorName = "textColor" | "backgroundColor";
export type EditorCommand =
  // Next to the block `at`. `newRef`: the subpage or the database the app has just made.
  | { do: "insert"; at: string; item: string; newRef?: string; props?: Record<string, string> }
  | { do: "turn"; ids: string[]; item: string }
  | { do: "colorBlocks"; ids: string[]; name: ColorName; color: string }
  // Of the selected text, and without a selection of the whole block
  | { do: "style"; name: StyleName }
  | { do: "color"; name: ColorName; color: string }
  | { do: "link"; href: string | null }
  | { do: "clear" }
  | { do: "nest"; by: 1 | -1 }
  | { do: "move"; id: string; by: 1 | -1 }
  | { do: "duplicate"; ids: string[] }
  | { do: "remove"; ids: string[] }
  // Takes back the last removal or copy
  | { do: "undo" }
  // The server refused to make this copy of a database
  | { do: "dropDatabase"; ref: string }
  | { do: "set"; id: string; props: Record<string, string> }
  | { do: "pick"; ids: string[] | null }
  | { do: "focus" }
  | { do: "done" };
export type EditorOrder =
  | EditorScene
  | { type: "do"; key: number; command: EditorCommand }
  | { type: "files"; key: number; files: EditorScene["files"]; pages: EditorScene["pages"]; databases: EditorScene["databases"]; icon: string };

export type EditorBlock = { id: string; type: string; props: Record<string, unknown>; canGoUp: boolean; canGoDown: boolean };
export type EditorState = {
  // With the cursor; null: the text is not being written
  block: EditorBlock | null;
  styles: Partial<Record<StyleName | ColorName, boolean | string>>;
  link: string | null;
  // null: blocks are not being selected
  picked: string[] | null;
};
export type EditorMessage =
  | { type: "ready" }
  | { type: "doc"; key: number; doc: DocBlock[] }
  | { type: "title"; key: number; title: string }
  | { type: "state"; key: number; state: EditorState }
  // A tap on something the app does by itself
  | { type: "tap"; key: number; what: "icon" | "calloutIcon" | "photo" | "view" | "link" | "page" | "options"; block: EditorBlock | null }
  | { type: "clone"; key: number; from: string; id: string }
  | { type: "said"; key: number; text: string }
  | { type: "closed"; key: number };
