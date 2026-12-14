"use client";

// Zapis talerza, planu i zakupów: ekran zmienia się od razu, zapisy idą po kolei, a toast ma „Cofnij”.
import { startTransition, useMemo, useOptimistic, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import { changeEntries, setShopping, undoEntries, undoShopping } from "./entry-actions";
import { allProducts, applyOps, foodIndex, type EntryOp, type FoodData } from "./model";

type Zmiana = { ops: EntryOp[] } | { productId: string; shop: { atHome?: boolean; boughtQty?: number } };

// `data`: dane z nałożonymi zmianami, które jeszcze się zapisują. `library`: produkty użytkownika i reszta biblioteki.
export function useFoodSave(zSerwera: FoodData) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const library = useMemo(() => allProducts(zSerwera.products), [zSerwera.products]);
  const index = useMemo(() => foodIndex({ ...zSerwera, products: library }), [zSerwera, library]);

  const policz = (stan: FoodData, ops: EntryOp[]) =>
    applyOps(stan.entries, ops, { today: stan.today, weekStart: stan.weekStart, index, now: new Date().toISOString(), newId: () => crypto.randomUUID() });
  const [data, pokaz] = useOptimistic(zSerwera, (stan: FoodData, z: Zmiana): FoodData => {
    if ("ops" in z) {
      const w = policz(stan, z.ops);
      return w.ok ? { ...stan, entries: w.entries } : stan;
    }
    const stary = stan.shopping.find((s) => s.productId === z.productId) ?? { productId: z.productId, atHome: false, boughtQty: 0, boughtAt: null };
    const nowy = { ...stary, ...z.shop, ...(z.shop.boughtQty !== undefined && { boughtAt: z.shop.boughtQty > 0 ? new Date().toISOString() : null }) };
    return { ...stan, shopping: [...stan.shopping.filter((s) => s !== stary), nowy] };
  });

  // Ostatni zapis w kolejce i klucz ostatniej czynności, dopóki trwa: drugie kliknięcie w to samo przepada,
  // ale „zjedz – cofnij – zjedz” zapisuje się w całości
  const kolejka = useRef<Promise<unknown>>(Promise.resolve());
  const ostatnia = useRef("");

  function wykonaj<U>(klucz: string, zmiana: Zmiana, akcja: () => Promise<{ ok: true; undo: U } | { ok: false; message: string }>, tekst: string | null, cofnij: (u: U) => ReturnType<typeof undoEntries>) {
    if (ostatnia.current === klucz) return Promise.resolve(false);
    ostatnia.current = klucz;
    const zapis = kolejka.current.then(() => akcja().catch(() => null));
    kolejka.current = zapis;
    let koniec!: (ok: boolean) => void;
    const gotowe = new Promise<boolean>((r) => (koniec = r));
    startTransition(async () => {
      pokaz(zmiana);
      const w = await zapis;
      if (ostatnia.current === klucz) ostatnia.current = "";
      koniec(w?.ok === true);
      if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
      else if (tekst !== null) {
        undoToast(tekst, () => {
          const u = kolejka.current.then(() => cofnij(w.undo));
          kolejka.current = u.catch(() => null);
          return u;
          // Jeden komunikat naraz: „Cofnij” ze starszego nadpisałoby nowszą zmianę
        }, undefined, "odzywianie");
      }
      router.refresh();
    });
    return gotowe;
  }

  return {
    data,
    library,
    index,
    // tekst null = bez toastu. false = nie zapisano (komunikat już był).
    save(ops: EntryOp[], tekst: string | null): Promise<boolean> {
      const zId = ops.map((o) => (o.op === "add" || o.op === "duplicate" ? { ...o, newId: crypto.randomUUID() } : o));
      const w = policz(data, zId);
      if (!w.ok) {
        toast.error(w.message);
        return Promise.resolve(false);
      }
      return wykonaj(JSON.stringify(ops), { ops: zId }, () => changeEntries(zId), tekst, undoEntries);
    },
    shop(productId: string, shop: { atHome?: boolean; boughtQty?: number }, tekst: string | null): Promise<boolean> {
      return wykonaj(JSON.stringify([productId, shop]), { productId, shop }, () => setShopping(productId, shop), tekst, undoShopping);
    },
  };
}
