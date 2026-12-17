"use client";

// Messages with an entry name: after the vault locks or the screen is left the name disappears, and "Cofnij" still
// works
import { useLayoutEffect, useRef } from "react";
import { toast } from "sonner";

import { useUndoToast } from "@/features/sport/sport-dialog";
import { useVault } from "@/features/vault/vault-provider";

let counter = 0;

// `neutral`: text without the name, such as "Usunięto wpis z sejfu". A message without `undo` closes after a lock.
export function useEntryToast() {
  const { status } = useVault();
  const undoToast = useUndoToast();
  const open = useRef(false);
  const shown = useRef(new Map<string, () => void>());

  // Layout: <Activity> hides the screen without unmounting it, and a lock is then not visible here, so the cleanup runs
  // at once
  useLayoutEffect(() => {
    if (status !== "unlocked") return;
    const list = shown.current;
    open.current = true;
    return () => {
      open.current = false;
      // A closed message must not be touched, because it would appear again
      for (const { id } of toast.getToasts()) list.get(String(id))?.();
      list.clear();
    };
  }, [status]);

  return (text: string, neutral: string, undo?: Parameters<typeof undoToast>[1]) => {
    const id = `entry-${++counter}`;
    const show = (t: string) => undoToast(t, undo, undefined, id);
    // The save ended after a lock
    if (!open.current) return show(neutral);
    shown.current.set(id, () => {
      // The text first: in a background tab sonner closes a message only after the return to it
      show(neutral);
      if (!undo) toast.dismiss(id);
    });
    show(text);
  };
}
