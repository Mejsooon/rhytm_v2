"use client";

// Saving the plate, plan and shopping: the screen changes at once, saves go in order, and the toast has "Cofnij".
import { startTransition, useMemo, useOptimistic, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import { changeEntries, setShopping, undoEntries, undoShopping } from "./entry-actions";
import { allProducts, applyOps, foodIndex, type EntryOp, type FoodData } from "./model";

type Change = { ops: EntryOp[] } | { productId: string; shop: { atHome?: boolean; boughtQty?: number } };

// `data`: data with the changes still being saved applied. `library`: the user's products and the rest of the library.
export function useFoodSave(serverData: FoodData) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const library = useMemo(() => allProducts(serverData.products), [serverData.products]);
  const index = useMemo(() => foodIndex({ ...serverData, products: library }), [serverData, library]);

  const compute = (state: FoodData, ops: EntryOp[]) =>
    applyOps(state.entries, ops, { today: state.today, weekStart: state.weekStart, index, now: new Date().toISOString(), newId: () => crypto.randomUUID() });
  const [data, applyOptimistic] = useOptimistic(serverData, (state: FoodData, change: Change): FoodData => {
    if ("ops" in change) {
      const result = compute(state, change.ops);
      return result.ok ? { ...state, entries: result.entries } : state;
    }
    const previous = state.shopping.find((s) => s.productId === change.productId) ?? { productId: change.productId, atHome: false, boughtQty: 0, boughtAt: null };
    const next = { ...previous, ...change.shop, ...(change.shop.boughtQty !== undefined && { boughtAt: change.shop.boughtQty > 0 ? new Date().toISOString() : null }) };
    return { ...state, shopping: [...state.shopping.filter((s) => s !== previous), next] };
  });

  // The last save in the queue and the key of the last action while it runs: a second click on the same thing is
  // dropped, but "zjedz – cofnij – zjedz" saves in full
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const lastKey = useRef("");

  function run<U>(key: string, patch: Change, action: () => Promise<{ ok: true; undo: U } | { ok: false; message: string }>, text: string | null, undo: (u: U) => ReturnType<typeof undoEntries>) {
    if (lastKey.current === key) return Promise.resolve(false);
    lastKey.current = key;
    const write = queue.current.then(() => action().catch(() => null));
    queue.current = write;
    let end!: (ok: boolean) => void;
    const done = new Promise<boolean>((r) => (end = r));
    startTransition(async () => {
      applyOptimistic(patch);
      const result = await write;
      if (lastKey.current === key) lastKey.current = "";
      end(result?.ok === true);
      if (!result?.ok) toast.error(result?.message ?? BLAD_ZAPISU);
      else if (text !== null) {
        undoToast(text, () => {
          const u = queue.current.then(() => undo(result.undo));
          queue.current = u.catch(() => null);
          return u;
          // One message at a time: "Cofnij" from an older one would overwrite a newer change
        }, undefined, "food");
      }
      router.refresh();
    });
    return done;
  }

  return {
    data,
    library,
    index,
    // text null = no toast. false = not saved (the message was already shown).
    save(ops: EntryOp[], text: string | null): Promise<boolean> {
      const opsWithIds = ops.map((o) => (o.op === "add" || o.op === "duplicate" ? { ...o, newId: crypto.randomUUID() } : o));
      const result = compute(data, opsWithIds);
      if (!result.ok) {
        toast.error(result.message);
        return Promise.resolve(false);
      }
      return run(JSON.stringify(ops), { ops: opsWithIds }, () => changeEntries(opsWithIds), text, undoEntries);
    },
    shop(productId: string, shop: { atHome?: boolean; boughtQty?: number }, text: string | null): Promise<boolean> {
      return run(JSON.stringify([productId, shop]), { productId, shop }, () => setShopping(productId, shop), text, undoShopping);
    },
  };
}
