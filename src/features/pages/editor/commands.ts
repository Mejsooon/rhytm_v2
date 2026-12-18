import type { PartialBlock } from "@blocknote/core";
import { toast } from "sonner";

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
export function turnInto(ed: Editor, id: string, item: string) {
  const { type, props } = itemType(item);
  if (type === "toggleListItem") openToggle(id);
  ed.updateBlock(id, block(type, props));
}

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
export function duplicate(ed: Editor, host: EditorHost, id: string) {
  const b = ed.getBlock(id);
  if (b) ed.insertBlocks([copy(b, host)], b, "after");
}

export function remove(ed: Editor, id: string) {
  const b = ed.getBlock(id);
  if (!b) return;
  const [before, after, parent] = [ed.getPrevBlock(id)?.id, ed.getNextBlock(id)?.id, ed.getParentBlock(id)?.id];
  ed.removeBlocks([id]);
  toast(b.type === "database" ? "Usunięto bazę danych, jest w Koszu" : b.type === "page" ? "Usunięto podstronę, jest w Koszu" : "Usunięto blok", {
    action: {
      label: "Cofnij",
      onClick: () => {
        // The block already returned through Ctrl+Z
        if (ed.getBlock(id)) return;
        const replacement = b as Partial;
        const onlyBlock = ed.document.length === 1 && ed.document[0].type === "paragraph" && isEmptyText(ed.document[0]) ? ed.document[0] : null;
        if (after && ed.getBlock(after)) ed.insertBlocks([replacement], after, "before");
        else if (before && ed.getBlock(before)) ed.insertBlocks([replacement], before, "after");
        else if (parent && ed.getBlock(parent)) ed.updateBlock(parent, { children: [replacement] });
        else if (onlyBlock) ed.replaceBlocks([onlyBlock], [replacement]);
        else ed.insertBlocks([replacement], ed.document.at(-1)!, "after");
      },
    },
  });
}
