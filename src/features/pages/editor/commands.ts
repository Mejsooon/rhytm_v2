import type { PartialBlock } from "@blocknote/core";
import { toast } from "sonner";

import { eachBlock, type DocBlock } from "../doc-model";
import { rowsForm } from "../rows-label";
import type { Editor } from "./blocks";
import type { DatabaseView, EditorHost } from "./host";
import { isTextBlock, itemType } from "./menu";

type Block = NonNullable<ReturnType<Editor["getBlock"]>>;
type Partial = PartialBlock<Editor["schema"]["blockSchema"], Editor["schema"]["inlineContentSchema"], Editor["schema"]["styleSchema"]>;
const block = (type: string, props: Record<string, unknown> = {}, id?: string) => ({ ...(id && { id }), type, props }) as Partial;

// BlockNote keeps the state of a toggle list in localStorage and collapses it without an entry; here a new one starts
// open
export function openToggle(id: string, onlyNew = false) {
  try {
    if (!onlyNew || localStorage.getItem(`toggle-${id}`) === null) localStorage.setItem(`toggle-${id}`, "true");
  } catch {
    // No space or blocked site data: the list stays collapsed
  }
}

export const isEmptyText = (b: Block): boolean => isTextBlock(b.type) && !(b.content as string | unknown[] | undefined)?.length;

// The text and the nested blocks stay
export function turnInto(ed: Editor, ids: readonly string[], item: string) {
  ed.transact(() => {
    for (const id of textBlocks(ed, ids)) {
      const { type, props } = itemType(item);
      if (type === "toggleListItem") openToggle(id);
      ed.updateBlock(id, block(type, props));
    }
  });
}
export const setColor = (ed: Editor, ids: readonly string[], prop: "textColor" | "backgroundColor", color: string) =>
  ed.transact(() => textBlocks(ed, ids).forEach((id) => ed.updateBlock(id, { props: { [prop]: color } })));
// Only text has a type to change and a color
const textBlocks = (ed: Editor, ids: readonly string[]) => ids.filter((id) => isTextBlock(ed.getBlock(id)?.type ?? ""));

// An empty text block is converted, a non-empty one gets a new block below. Returns the id of the new block.
export async function insertItem(ed: Editor, host: EditorHost, at: string, item: string): Promise<string | null> {
  const [kind, view = "table"] = item.split(":");
  const { type, props } = itemType(kind);
  if (type === "page") {
    const ref = await host.createSubpage();
    if (!ref) return null;
    props.ref = ref;
  }
  if (type === "database") props.ref = host.createDatabase(view as DatabaseView);
  // The block may have disappeared while waiting for the server
  const anchor = ed.getBlock(at) ?? ed.document.at(-1)!;
  const isText = isTextBlock(type);
  const id = isEmptyText(anchor) ? anchor.id : crypto.randomUUID();
  ed.transact(() => {
    if (type === "toggleListItem") openToggle(id);
    if (id === anchor.id) ed.updateBlock(id, block(type, props));
    else ed.insertBlocks([block(type, props, id)], anchor, "after");
    if (isText) return ed.setTextCursorPosition(id, "start");
    // There is always a place to write below a block without text
    const next = ed.getNextBlock(id);
    if (next && isTextBlock(next.type)) ed.setTextCursorPosition(next, "start");
    else ed.setTextCursorPosition(ed.insertBlocks([block("paragraph")], id, "after")[0], "start");
  });
  if (type === "page") host.openPage(props.ref as string);
  return id;
}

// A copy with new ids; every database inside gets its own copy of the data
function copy(b: Block, host: EditorHost): Partial {
  const id = crypto.randomUUID();
  if (b.type === "toggleListItem") openToggle(id);
  const ref = b.type === "database" ? b.props.ref || b.props.from : "";
  return { ...b, id, ...(ref && { props: { ref: host.cloneDatabase(ref), from: "" } }), children: b.children.map((d) => copy(d, host)) } as Partial;
}
// Selected blocks in order, without the ones nested in another selected block: they go along with it
export function rootBlocks(ed: Editor, ids: readonly string[]): Block[] {
  const wanted = new Set(ids);
  const collect = (blocks: Block[]): Block[] => blocks.flatMap((b) => (wanted.has(b.id) ? [b] : collect(b.children)));
  return collect(ed.document);
}
export const blocksLabel = (n: number): string => `${n} ${{ one: "blok", few: "bloki", many: "bloków" }[rowsForm(n)]}`;

// The copies stand below the last block; returns their ids
export function duplicate(ed: Editor, host: EditorHost, ids: readonly string[]): string[] {
  const blocks = rootBlocks(ed, ids);
  if (!blocks.length) return [];
  return ed.insertBlocks(blocks.map((b) => copy(b, host)), blocks.at(-1)!, "after").map((b) => b.id);
}

export function moveBlocks(ed: Editor, ids: readonly string[], at: string, side: "before" | "after") {
  const blocks = rootBlocks(ed, ids);
  // One step, so the databases and subpages inside never leave the document
  ed.transact(() => {
    ed.removeBlocks(blocks);
    ed.insertBlocks(blocks as Partial[], at, side);
  });
}

function removedText(blocks: Block[]): string {
  const all = [...eachBlock(blocks as DocBlock[])];
  const databases = all.filter((b) => b.type === "database").length;
  const pages = all.filter((b) => b.type === "page").length;
  if (all.length === 1) return databases ? "Usunięto bazę danych, jest w Koszu" : pages ? "Usunięto podstronę, jest w Koszu" : "Usunięto blok";
  const trash =
    databases && pages
      ? ", bazy danych i podstrony są w Koszu"
      : databases
        ? databases === 1 ? ", baza danych jest w Koszu" : ", bazy danych są w Koszu"
        : pages
          ? pages === 1 ? ", podstrona jest w Koszu" : ", podstrony są w Koszu"
          : "";
  return `Usunięto ${blocksLabel(all.length)}${trash}`;
}

// `text`: what to say about it
export function removeBlocks(ed: Editor, ids: readonly string[]): { text: string; undo: () => void } | null {
  const blocks = rootBlocks(ed, ids);
  if (!blocks.length) return null;
  const removed = new Set(blocks.map((b) => b.id));
  const places = blocks.map((b) => {
    let before = ed.getPrevBlock(b.id);
    while (before && removed.has(before.id)) before = ed.getPrevBlock(before.id);
    return { block: b, before: before?.id, after: ed.getNextBlock(b.id)?.id, parent: ed.getParentBlock(b.id)?.id };
  });
  ed.removeBlocks(blocks);

  const restore = ({ block: b, before, after, parent }: (typeof places)[number]) => {
    // The block already returned through Ctrl+Z
    if (ed.getBlock(b.id)) return;
    const replacement = b as Partial;
    const onlyBlock = ed.document.length === 1 && ed.document[0].type === "paragraph" && isEmptyText(ed.document[0]) ? ed.document[0] : null;
    if (after && ed.getBlock(after)) ed.insertBlocks([replacement], after, "before");
    else if (before && ed.getBlock(before)) ed.insertBlocks([replacement], before, "after");
    else if (parent && ed.getBlock(parent)) {
      // A block added there since then stays
      const [first] = ed.getBlock(parent)!.children;
      if (first) ed.insertBlocks([replacement], first, "before");
      else ed.updateBlock(parent, { children: [replacement] });
    }
    else if (onlyBlock) ed.replaceBlocks([onlyBlock], [replacement]);
    else ed.insertBlocks([replacement], ed.document.at(-1)!, "after");
  };
  // From the last one, because a block finds its place by the next one
  return { text: removedText(blocks), undo: () => places.toReversed().forEach(restore) };
}

// Returns the id of the toast with undo
export function remove(ed: Editor, ids: readonly string[]) {
  const removed = removeBlocks(ed, ids);
  return removed ? toast(removed.text, { action: { label: "Cofnij", onClick: removed.undo } }) : undefined;
}
