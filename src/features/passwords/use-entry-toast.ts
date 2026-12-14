"use client";

// Komunikaty z nazwą wpisu: po blokadzie sejfu i po wyjściu z ekranu nazwa znika, a „Cofnij” działa dalej
import { useLayoutEffect, useRef } from "react";
import { toast } from "sonner";

import { useUndoToast } from "@/features/sport/sport-dialog";
import { useVault } from "@/features/vault/vault-provider";

let numer = 0;

// `neutralny`: tekst bez nazwy, np. „Usunięto wpis z sejfu”. Komunikat bez `cofnij` po blokadzie się zamyka.
export function useEntryToast() {
  const { status } = useVault();
  const undoToast = useUndoToast();
  const otwarty = useRef(false);
  const pokazane = useRef(new Map<string, () => void>());

  // Layout: <Activity> chowa ekran bez odmontowania, a wtedy blokady już tu nie widać, więc sprzątamy od razu
  useLayoutEffect(() => {
    if (status !== "odblokowany") return;
    const lista = pokazane.current;
    otwarty.current = true;
    return () => {
      otwarty.current = false;
      // Zamkniętego komunikatu nie wolno ruszyć, bo pojawiłby się od nowa
      for (const { id } of toast.getToasts()) lista.get(String(id))?.();
      lista.clear();
    };
  }, [status]);

  return (tekst: string, neutralny: string, cofnij?: Parameters<typeof undoToast>[1]) => {
    const id = `wpis-${++numer}`;
    const pokaz = (t: string) => undoToast(t, cofnij, undefined, id);
    // Zapis skończył się po blokadzie
    if (!otwarty.current) return pokaz(neutralny);
    pokazane.current.set(id, () => {
      // Najpierw tekst: w karcie w tle sonner zamyka komunikat dopiero po powrocie do niej
      pokaz(neutralny);
      if (!cofnij) toast.dismiss(id);
    });
    pokaz(tekst);
  };
}
