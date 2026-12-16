// Działania na blokach wspólne dla menu „/”, menu uchwytu, paska i skrótów klawiszy.
import type { PartialBlock } from "@blocknote/core";
import { toast } from "sonner";

import type { Editor } from "./blocks";
import type { DatabaseView, EditorHost } from "./host";
import { isTextBlock, itemType } from "./menu";

type Block = NonNullable<ReturnType<Editor["getBlock"]>>;
type Partial = PartialBlock<Editor["schema"]["blockSchema"], Editor["schema"]["inlineContentSchema"], Editor["schema"]["styleSchema"]>;
const blok = (type: string, props: Record<string, unknown> = {}, id?: string) => ({ ...(id && { id }), type, props }) as Partial;

// BlockNote trzyma stan listy zwijanej w localStorage, a bez wpisu ją zwija; u nas nowa jest rozwinięta
export function openToggle(id: string, tylkoNowa = false) {
  try {
    if (!tylkoNowa || localStorage.getItem(`toggle-${id}`) === null) localStorage.setItem(`toggle-${id}`, "true");
  } catch {
    // Brak miejsca albo zablokowane dane strony: lista zostaje zwinięta
  }
}

export const isEmptyText = (b: Block): boolean => isTextBlock(b.type) && !(b.content as string | unknown[] | undefined)?.length;

// „Zamień na”: treść i to, co pod blokiem, zostaje
export function turnInto(ed: Editor, id: string, item: string) {
  const { type, props } = itemType(item);
  if (type === "toggleListItem") openToggle(id);
  ed.updateBlock(id, blok(type, props));
}

// Wstawia blok wybrany w menu „/”: pusty blok z tekstem zamienia, pod niepustym dokłada. Zwraca id nowego bloku.
export async function insertItem(ed: Editor, host: EditorHost, at: string, item: string): Promise<string | null> {
  const [rodzaj, widok = "table"] = item.split(":");
  const { type, props } = itemType(rodzaj);
  if (type === "page") {
    const ref = await host.createSubpage();
    if (!ref) return null;
    props.ref = ref;
  }
  if (type === "database") props.ref = host.createDatabase(widok as DatabaseView);
  // Po czekaniu na serwer blok mógł zniknąć
  const obok = ed.getBlock(at) ?? ed.document.at(-1)!;
  const tekst = isTextBlock(type);
  const id = isEmptyText(obok) ? obok.id : crypto.randomUUID();
  ed.transact(() => {
    if (type === "toggleListItem") openToggle(id);
    if (id === obok.id) ed.updateBlock(id, blok(type, props));
    else ed.insertBlocks([blok(type, props, id)], obok, "after");
    if (tekst) return ed.setTextCursorPosition(id, "start");
    // Pod blokiem bez tekstu zawsze jest gdzie pisać dalej
    const nastepny = ed.getNextBlock(id);
    if (nastepny && isTextBlock(nastepny.type)) ed.setTextCursorPosition(nastepny, "start");
    else ed.setTextCursorPosition(ed.insertBlocks([blok("paragraph")], id, "after")[0], "start");
  });
  if (type === "page") host.openPage(props.ref as string);
  return id;
}

// Kopia bloku z nowymi id; każda baza w środku dostaje własną kopię danych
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
  const [przed, po, nad] = [ed.getPrevBlock(id)?.id, ed.getNextBlock(id)?.id, ed.getParentBlock(id)?.id];
  ed.removeBlocks([id]);
  toast(b.type === "database" ? "Usunięto bazę danych, jest w Koszu" : b.type === "page" ? "Usunięto podstronę, jest w Koszu" : "Usunięto blok", {
    action: {
      label: "Cofnij",
      onClick: () => {
        // Blok wrócił już przez Ctrl+Z
        if (ed.getBlock(id)) return;
        const dawny = b as Partial;
        const jedyny = ed.document.length === 1 && ed.document[0].type === "paragraph" && isEmptyText(ed.document[0]) ? ed.document[0] : null;
        if (po && ed.getBlock(po)) ed.insertBlocks([dawny], po, "before");
        else if (przed && ed.getBlock(przed)) ed.insertBlocks([dawny], przed, "after");
        else if (nad && ed.getBlock(nad)) ed.updateBlock(nad, { children: [dawny] });
        else if (jedyny) ed.replaceBlocks([jedyny], [dawny]);
        else ed.insertBlocks([dawny], ed.document.at(-1)!, "after");
      },
    },
  });
}
