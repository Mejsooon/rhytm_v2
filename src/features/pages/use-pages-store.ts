"use client";

// A local copy of the page list with optimistic changes (order, name, icon, favorites). An error undoes the change and
// shows a toast. New server data (after revalidatePath) replaces the copy through the previous-props pattern, because
// Next 16 Activity does not mount the route again.
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  movePage,
  reorderPages,
  renamePage,
  setFavorite,
  setPageIcon,
} from "./actions";
import type { PageSummary } from "./load-pages";
import { SAVE_ERROR } from "./messages";
import { PAGE_EVENT, type PageEventDetail } from "./page-event";

export type PagesStore = ReturnType<typeof usePagesStore>;

export function usePagesStore(initial: PageSummary[]) {
  const [source, setSource] = useState(initial);
  const [pages, setPages] = useState(initial);

  if (source !== initial) {
    setSource(initial);
    setPages(initial);
  }

  // The name, icon and star changed on the page screen, which also saves them
  useEffect(() => {
    const onPageEvent = (e: Event) => {
      const { id, ...patch } = (e as CustomEvent<PageEventDetail>).detail;
      setPages((l) => l.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    };
    window.addEventListener(PAGE_EVENT, onPageEvent);
    return () => window.removeEventListener(PAGE_EVENT, onPageEvent);
  }, []);

  // An error undoes only its own change (functionally), so that parallel changes of other items are not overwritten
  async function save(
    change: (list: PageSummary[]) => PageSummary[],
    revert: (list: PageSummary[]) => PageSummary[],
    action: () => Promise<{ ok: boolean }>,
  ): Promise<boolean> {
    setPages(change);
    let succeeded = false;
    try {
      succeeded = (await action()).ok;
    } catch {
      succeeded = false;
    }
    if (!succeeded) {
      setPages(revert);
      toast.error(SAVE_ERROR);
    }
    return succeeded;
  }

  function changeField<K extends "title" | "icon" | "favorite">(
    id: string,
    field: K,
    value: PageSummary[K],
    action: () => Promise<{ ok: boolean }>,
  ) {
    const oldValue = pages.find((p) => p.id === id)?.[field];
    return save(
      (l) => l.map((p) => (p.id === id ? { ...p, [field]: value } : p)),
      (l) => l.map((p) => (p.id === id && oldValue !== undefined ? { ...p, [field]: oldValue } : p)),
      action,
    );
  }

  return {
    pages,
    reorder: (ids: string[]) => {
      const previousIds = pages.map((p) => p.id);
      return save(
        (l) =>
          ids
            .map((id) => l.find((p) => p.id === id))
            .filter((p): p is PageSummary => p !== undefined),
        // Undo arranges the current list by the old order (new items at the end)
        (l) => {
          const positionOf = (id: string) => {
            const i = previousIds.indexOf(id);
            return i < 0 ? previousIds.length : i;
          };
          return [...l].sort((x, y) => positionOf(x.id) - positionOf(y.id));
        },
        () => reorderPages(ids),
      );
    },
    // Moving between sections: one optimistic change, one server call (move_page in one transaction), and on an error
    // one undo and one toast
    move: (ids: string[], id: string, favorite: boolean) => {
      const previousIds = pages.map((p) => p.id);
      const oldFavorite = pages.find((p) => p.id === id)?.favorite ?? !favorite;
      return save(
        (l) =>
          ids
            .map((i) => l.find((p) => p.id === i))
            .filter((p): p is PageSummary => p !== undefined)
            .map((p) => (p.id === id ? { ...p, favorite } : p)),
        (l) => {
          const positionOf = (i: string) => {
            const n = previousIds.indexOf(i);
            return n < 0 ? previousIds.length : n;
          };
          return [...l]
            .sort((x, y) => positionOf(x.id) - positionOf(y.id))
            .map((p) => (p.id === id ? { ...p, favorite: oldFavorite } : p));
        },
        () => movePage(ids, id, favorite),
      );
    },
    rename: (id: string, title: string) => changeField(id, "title", title, () => renamePage(id, title)),
    setIcon: (id: string, icon: string) => changeField(id, "icon", icon, () => setPageIcon(id, icon)),
    setFavorite: (id: string, on: boolean) =>
      changeField(id, "favorite", on, () => setFavorite(id, on)),
    removeLocal: (id: string) => setPages((list) => list.filter((p) => p.id !== id)),
  };
}
