import { randomUUID } from "expo-crypto";
import { useMemo, useRef, useState } from "react";

import { applyOps, type EntryOp, type FoodData } from "@/features/food/model";
import type { ShoppingState } from "@/features/food/shopping";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { isOnline } from "~/data/network";
import { type Reply, useSend } from "~/data/use-send";

import { libraryOf } from "./model";

type Shop = { atHome?: boolean; boughtQty?: number };
type Change = { ops: EntryOp[] } | { productId: string; shop: Shop };
// `savedAt`: null while it is on its way. Until a copy read after that comes, the screen shows the change.
type Pending = { id: number; change: Change; at: string; savedAt: number | null };
type Saved<Undo> = { ok: true; undo: Undo } | { ok: false; message: string };

// Messages written for the web end with asking to reload the page
const RELOAD = / Odśwież stronę.*$/;

// The screen changes at once and saves go one after another, as on the web
export function useFoodSave(loaded: FoodData, loadedAt: number, refresh: () => Promise<void>) {
  const toast = useToast();
  const { send, undoing } = useSend(refresh, "Nie wiadomo, czy zmiana się zapisała. Sprawdź na liście.", (result) => {
    if (result.ok || !RELOAD.test(result.message)) return false;
    toast(result.message.replace(RELOAD, ""));
    return true;
  });
  const lastId = useRef(0);
  const [pending, setPending] = useState<Pending[]>([]);
  const library = useMemo(() => libraryOf(loaded), [loaded]);

  const compute = (data: FoodData, ops: EntryOp[], now: string) => applyOps(data.entries, ops, { today: data.today, weekStart: data.weekStart, index: library.index, now, newId: randomUUID });
  const data = pending
    .filter(({ savedAt }) => savedAt === null || loadedAt < savedAt)
    .reduce<FoodData>((state, { change, at }) => {
      if ("ops" in change) {
        const result = compute(state, change.ops, at);
        return result.ok ? { ...state, entries: result.entries } : state;
      }
      const { productId, shop } = change;
      const before: ShoppingState = state.shopping.find((one) => one.productId === productId) ?? { productId, atHome: false, boughtQty: 0, boughtAt: null };
      const after = { ...before, ...shop, ...(shop.boughtQty !== undefined && { boughtAt: shop.boughtQty > 0 ? at : null }) };
      return { ...state, shopping: [...state.shopping.filter((one) => one.productId !== productId), after] };
    }, loaded);

  // `text`: null for what can be taken back with the same tap
  function save<Undo>(change: Change, ask: () => Promise<CallResult<Saved<Undo>>>, undo: (undo: Undo) => Promise<CallResult<Reply>>, text: string | null) {
    const id = ++lastId.current;
    // An undo writes back whole rows, so one from before this change would take it away too
    toast("");
    setPending((now) => [...now.filter(({ savedAt }) => savedAt === null || loadedAt < savedAt), { id, change, at: new Date().toISOString(), savedAt: null }]);
    let isSaved = false;
    const settle = () => setPending((now) => (isSaved ? now.map((one) => (one.id === id ? { ...one, savedAt: Date.now() } : one)) : now.filter((one) => one.id !== id)));
    const own = async () => {
      const answer = await ask();
      isSaved = answer.ok && "result" in answer && answer.result.ok;
      settle();
      return answer;
    };
    void send(own, (result) => text !== null && toast(text, id === lastId.current ? () => undoing(() => undo(result.undo)) : undefined), { waits: true, once: true, noRetry: text === null }).finally(() => !isSaved && settle());
  }

  const isOffline = () => {
    if (isOnline()) return false;
    toast("Do tego potrzebujesz internetu.");
    return true;
  };

  return {
    data,
    library,
    // False when nothing was changed, which the toast already said
    change(ops: EntryOp[], text: string | null): boolean {
      if (isOffline()) return false;
      // The same ids on the screen and on the server
      const own = ops.map((op) => (op.op === "add" || op.op === "duplicate" ? { ...op, newId: op.newId ?? randomUUID() } : op));
      const result = compute(data, own, new Date().toISOString());
      if (!result.ok) {
        toast(result.message.replace(RELOAD, ""));
        void refresh();
        return false;
      }
      save({ ops: own }, () => run("changeEntries", own), (undo) => run("undoEntries", undo), text);
      return true;
    },
    shop(productId: string, shop: Shop, text: string | null): boolean {
      if (isOffline()) return false;
      save({ productId, shop }, () => run("setShopping", productId, shop), (undo) => run("undoShopping", undo), text);
      return true;
    },
  };
}
