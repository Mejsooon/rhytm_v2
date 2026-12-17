"use client";

// Opens with Ctrl/⌘ ⇧ K or the window event `rhytm:quick-add` (`detail.text` is the initial text), without changing the
// route. A server action loads fresh data on every opening; the dialog shows right away, while saving and recognition
// wait for the data.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { QuickAddDialog } from "@/features/today/quick-add-dialog";
import { loadQuickAddData } from "@/features/today/quick-add-data";
import { quickHref } from "@/features/today/quick-request";

type QuickAddData = Awaited<ReturnType<typeof loadQuickAddData>>;

export function QuickAddHost() {
  const router = useRouter();
  // Number of the opening: only the answer to the current one counts, and a new one remounts the dialog
  const counter = useRef(0);
  const [opened, setOpened] = useState<{ n: number; text: string } | null>(null);
  const [data, setData] = useState<QuickAddData | null>(null);
  // For the shortcut, which cannot wait for a render: Ctrl ⇧ K again must not clear the typed text
  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = opened !== null;
  }, [opened]);

  useEffect(() => {
    function show(start: string) {
      openRef.current = true;
      const n = ++counter.current;
      setOpened({ n, text: start });
      setData(null);
      void loadQuickAddData()
        .catch((): QuickAddData => ({ ok: false, message: "Nie udało się wczytać danych. Spróbuj ponownie." }))
        .then((result) => {
          if (n === counter.current) setData(result);
        });
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!openRef.current) show("");
      }
    };
    const onEvent = (e: Event) => show((e as CustomEvent<{ text?: string }>).detail?.text ?? "");
    window.addEventListener("keydown", onKey);
    window.addEventListener("rhytm:quick-add", onEvent);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("rhytm:quick-add", onEvent);
    };
  }, []);

  if (opened === null) return null;
  if (data !== null && !data.ok) {
    return (
      <Dialog open onOpenChange={(o) => !o && setOpened(null)}>
        <DialogContent aria-describedby={undefined} className="top-[120px] translate-y-0 sm:max-w-[620px]">
          <DialogTitle>Szybkie dodawanie</DialogTitle>
          <p role="alert" className="m-0 text-sm text-destructive-foreground">
            {data.message}
          </p>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <QuickAddDialog
      key={opened.n}
      // Placeholder values until the data arrives: the dialog neither shows nor saves them (loading)
      loading={data === null}
      today={data?.today ?? "2000-01-01"}
      nowMin={data?.nowMin ?? 0}
      templates={data?.templates ?? []}
      kinds={data?.kinds ?? []}
      sleepLogs={data?.sleepLogs ?? []}
      initialText={opened.text}
      onClose={() => setOpened(null)}
      onFullForm={(kind) => {
        setOpened(null);
        // The full form is a dialog on the today screen
        router.push(
          quickHref(
            kind === "run" ? "bieg" : kind === "gym" ? "trening" : kind === "other" ? "aktywnosc" : kind === "sleep" ? "sen" : kind === "habit" ? "nawyk" : "blok",
          ),
        );
      }}
    />
  );
}
