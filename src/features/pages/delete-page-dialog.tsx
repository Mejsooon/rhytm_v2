"use client";

import * as React from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/controls";
import { countPageRows, deletePage, restorePage } from "./actions";
import { rowsForm, rowsLabel } from "./rows-label";
import { SAVE_ERROR, MODULE_EXISTS } from "./messages";
import type { PageSummary } from "./load-pages";
import { showLimit } from "@/features/plan/limits";

// The dialog waits for the server. `onDeleteStart` runs right after the deletion is sent, before the server responds.
export function DeletePageDialog({
  page,
  open,
  onOpenChange,
  onDeleteStart,
  onDeleted,
}: {
  page: PageSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleteStart?: () => void;
  onDeleted: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  // The count from the page list may be outdated; it is shown until the fresh one arrives (or on an error)
  const [count, setCount] = React.useState<number | null>(null);
  const [previouslyOpen, setPreviouslyOpen] = React.useState(open);
  if (previouslyOpen !== open) {
    setPreviouslyOpen(open);
    if (open) setCount(null);
  }
  React.useEffect(() => {
    if (!open) return;
    let active = true;
    countPageRows(page.id)
      .then((result) => {
        if (active && result.ok) setCount(result.count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, page.id]);

  const title = page.title.trim() === "" ? "Nowa strona" : page.title;
  const rowCount = count ?? page.rowCount;

  let content = "Strona trafi do kosza na 30 dni. Daty z tej strony znikną z kalendarza.";
  if (rowCount > 0) {
    const verb = rowsForm(rowCount) === "few" ? "trafią" : "trafi";
    content = `${rowsLabel(rowCount)} ${verb} do kosza na 30 dni. Daty z tej strony znikną z kalendarza.`;
  }

  async function remove() {
    setPending(true);
    let succeeded = false;
    try {
      const request = deletePage(page.id);
      onDeleteStart?.();
      succeeded = (await request).ok;
    } catch {
      succeeded = false;
    }
    setPending(false);
    if (!succeeded) {
      toast.error(SAVE_ERROR);
      return;
    }
    onOpenChange(false);
    onDeleted();
    toast("Usunięto", {
      action: {
        label: "Cofnij",
        onClick: async () => {
          try {
            const result = await restorePage(page.id);
            if (result.ok || showLimit(result)) return;
            toast.error(result.message === MODULE_EXISTS ? MODULE_EXISTS : SAVE_ERROR);
          } catch {
            toast.error(SAVE_ERROR);
          }
        },
      },
    });
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Usunąć stronę „${title}”?`}
      description={content}
      confirmLabel="Usuń"
      pending={pending}
      onConfirm={remove}
    />
  );
}
