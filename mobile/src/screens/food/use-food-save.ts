import { randomUUID } from "expo-crypto";
import { useMemo, useRef, useState } from "react";

import { applyOps, type EntryOp, type FoodData } from "@/features/food/model";
import type { ShoppingState } from "@/features/food/shopping";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { isOnline } from "~/data/network";
import { isSaved as wasSaved, type Reply, useSend } from "~/data/use-send";
import { useSettle } from "~/data/use-settle";

import { libraryOf } from "./model";

type Shop = { atHome?: boolean; boughtQty?: number };
type Change = { ops: EntryOp[] } | { productId: string; shop: Shop } | { recipeId: string; favorite: boolean };
// `savedAt`: null while it is on its way. Until a copy read after that comes, the screen shows the change.
type Pending = { id: number; change: Change; at: string; savedAt: number | null };
type Saved<Undo> = { ok: true; undo?: Undo } | { ok: false; message: string };
type Done<Result> = Extract<Result, { ok: true }>;
type Undo<Result extends Saved<unknown>> = NonNullable<Done<Result>["undo"]>;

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
  const { settle, whenFresh } = useSettle();
  const storing = useRef(new Set<number>());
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
      if ("recipeId" in change) return { ...state, recipes: state.recipes.map((recipe) => (recipe.id === change.recipeId ? { ...recipe, favorite: change.favorite } : recipe)) };
      const { productId, shop } = change;
      const before: ShoppingState = state.shopping.find((one) => one.productId === productId) ?? { productId, atHome: false, boughtQty: 0, boughtAt: null };
      const after = { ...before, ...shop, ...(shop.boughtQty !== undefined && { boughtAt: shop.boughtQty > 0 ? at : null }) };
      return { ...state, shopping: [...state.shopping.filter((one) => one.productId !== productId), after] };
    }, loaded);

  // An undo writes back whole rows, so only the newest change has one
  const undoOf = <Undo,>(id: number, given: Undo | undefined, undo: (undo: Undo) => Promise<CallResult<Reply>>) => (id === lastId.current && given ? () => undoing(() => undo(given)) : undefined);

  // `text`: null for what can be taken back with the same tap
  function save<Undo>(change: Change, ask: () => Promise<CallResult<Saved<Undo>>>, undo: (undo: Undo) => Promise<CallResult<Reply>>, text: string | null) {
    const id = ++lastId.current;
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
    void send(own, (result) => text !== null && toast(text, undoOf(id, result.undo, undo)), { waits: true, once: true, noRetry: text === null }).finally(() => !isSaved && settle());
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
    setFavorite(recipeId: string, favorite: boolean) {
      if (!isOffline()) save({ recipeId, favorite }, () => run("toggleFavorite", recipeId, favorite), async () => ({ ok: true, result: { ok: true } }), null);
    },
    whenFresh,
    // Recipes and products: the form waits for the answer, and its button is the retry. `formId`: a second tap in the
    // same form is dropped. `undo`: null for what an open form already uses. `onFresh`: once the new copy is here.
    store<Result extends Saved<unknown>>(formId: number, ask: () => Promise<CallResult<Result>>, undo: ((undo: Undo<Result>) => Promise<CallResult<Reply>>) | null, textOf: (result: Done<Result>) => string, then: { onSaved?: () => void; onFresh?: (result: Done<Result>) => void }) {
      if (storing.current.has(formId)) return;
      storing.current.add(formId);
      let id = 0;
      let saved: Done<Result>;
      const own = async () => {
        id = ++lastId.current;
        toast("");
        const answer = await ask();
        if (!wasSaved(answer)) storing.current.delete(formId);
        return answer;
      };
      const done = (result: Done<Result>) => {
        saved = result;
        const given = result.undo as Undo<Result> | undefined;
        toast(textOf(result), undo && id === lastId.current && given ? () => void settle(send(() => undo(given), undefined, { waits: true })) : undefined);
        then.onSaved?.();
      };
      void settle(send(own, done, { waits: true, noRetry: true, onFresh: () => then.onFresh?.(saved) })).finally(() => storing.current.delete(formId));
    },
    shop(productId: string, shop: Shop, text: string | null): boolean {
      if (isOffline()) return false;
      save({ productId, shop }, () => run("setShopping", productId, shop), (undo) => run("undoShopping", undo), text);
      return true;
    },
  };
}
