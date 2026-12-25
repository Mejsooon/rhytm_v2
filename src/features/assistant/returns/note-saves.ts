// What was agreed and remembered in the open conversations of the screen: what an answer brings and what a click changes
import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import type * as Actions from "../actions";
import type { MemoryView } from "../memory/memory-store";
import type { StoredNotes } from "../simple/note-tools";
import { isOpenReturn, returnText } from "./return-dates";
import type { ReturnView } from "./return-store";

// isForgotten: by a click here; the next load does not have it any more
export type ShownMemory = MemoryView & { isForgotten?: boolean };
export type ChatNotes = { returns: ReturnView[]; memories: ShownMemory[] };

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

const closed = (returns: ReturnView[], except: ReturnView[] = []) => returns.map((r) => (isOpenReturn(r) && !except.some((e) => e.id === r.id) ? { ...r, state: "dropped" as const } : r));
const unknown = <T extends { id: string }>(added: T[], known: T[]) => added.filter((a) => !known.some((k) => k.id === a.id));

// After an answer. A conversation has one open return, so a new one closes the one before. A load can have brought the same
// answer already, then nothing changes.
export const withStored = ({ returns, memories }: ChatNotes, { droppedReturns, returns: added = [], memories: noted = [], forgotten = [] }: StoredNotes): ChatNotes => ({
  returns: droppedReturns || added.length > 0 ? [...closed(returns, added), ...unknown(added, returns)] : returns,
  memories: [...memories.filter((m) => !forgotten.includes(m.id)), ...unknown(noted, memories)],
});

type Screen = {
  openId: () => string | null;
  read: (id: string) => ChatNotes | undefined;
  put: (id: string, notes: Partial<ChatNotes>) => void;
  reload: (id: string) => void;
  say: (text: string) => void;
  showError: (message: string) => void;
};
export type NoteActions = Pick<typeof Actions, "dropReturn" | "forgetMemory" | "setReturn" | "waitForData">;

// Shown at once; a failed save brings the old state back
export function createNoteSaves({ openId, read, put, reload, say, showError }: Screen, actions: NoteActions) {
  async function saveReturns(change: (returns: ReturnView[], conversationId: string) => ReturnView[], save: (conversationId: string) => Promise<ActionResult>, said: string) {
    const id = openId();
    const before = id && read(id)?.returns;
    if (!id || !before) return;
    const shown = change(before, id);
    put(id, { returns: shown });
    const result = await save(id).catch(() => null);
    const now = read(id);
    if (result?.ok) say(said);
    else showError(result?.message ?? SAVE_ERROR);
    if (!now) return;
    const isShown = now.returns === shown;
    // Also after a success: a load that began before the save must not bring the old day back
    if (isShown) put(id, { returns: result?.ok ? shown : before });
    // Changed in the meantime, or no reply, which does not tell whether it was saved
    if (!isShown || !result?.ok) reload(id);
  }
  const local = (conversationId: string, rest: Pick<ReturnView, "kind" | "text" | "dueOn" | "messageId">): ReturnView => ({ id: "local", conversationId, state: "waiting", createdAt: new Date().toISOString(), ...rest });

  return {
    setReturn: (date: IsoDate) =>
      saveReturns(
        (returns, id) => {
          const open = returns.findLast(isOpenReturn);
          // As on the server: an agreement moves and keeps its line, another return gives way
          if (open?.kind === "agreement") return returns.map((r) => (r === open ? { ...r, dueOn: date, state: "waiting" } : r));
          return [...closed(returns), local(id, { kind: "agreement", text: open?.text ?? "", dueOn: date, messageId: null })];
        },
        (id) => actions.setReturn(id, date),
        returnText(date),
      ),
    dropReturn: () => saveReturns((returns) => closed(returns), (id) => actions.dropReturn(id), "Nie będę wracać do tej rozmowy"),
    waitForData: (messageId: string) =>
      saveReturns((returns, id) => [...closed(returns), local(id, { kind: "data", text: "", dueOn: null, messageId })], () => actions.waitForData(messageId), "Dam znać, gdy się uzbiera"),
    async forgetMemory(memoryId: string) {
      const id = openId();
      if (!id) return;
      const mark = (isForgotten: boolean) => {
        const notes = read(id);
        if (notes) put(id, { memories: notes.memories.map((m) => (m.id === memoryId ? { ...m, isForgotten } : m)) });
      };
      mark(true);
      const result = await actions.forgetMemory(memoryId).catch(() => null);
      // Also after a success: a load that began before the save must not bring it back
      mark(result?.ok === true);
      if (result?.ok) return say("Zapomniane");
      showError(result?.message ?? SAVE_ERROR);
      // No reply does not tell whether it was deleted
      reload(id);
    },
  };
}
