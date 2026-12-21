"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { KpiRow } from "@/components/kpi-row";
import { PageHeading } from "@/components/page-heading";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { patchBook, setBookGoal, undoBook, type BookUndo } from "./book-actions";
import { BookDialog } from "./book-dialog";
import { CoursesPanel, GenresPanel, RecentPanel } from "./books-side";
import { Challenge } from "./challenge";
import { FillGenresDialog, GenresDialog } from "./genres-dialog";
import { Library } from "./library";
import { booksKpis, type Book, type LearnData } from "./model";
import { ReadingNow } from "./reading-now";
import { LearnSwitch } from "./readouts";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const GOAL = "goal";
const RATING = "rating:";

export type BooksDialog = { kind: "add" } | { kind: "edit" | "finish"; book: Book } | { kind: "genres" } | { kind: "fill" };

export function BooksView({ data: serverData }: { data: LearnData }) {
  // Key: book id (page), RATING + id or GOAL. `wanted` = a choice being saved, `saved` = confirmed, before new data
  // arrives
  const [numbers, setNumbers] = useState<{ source: LearnData; wanted: Record<string, number>; saved: Record<string, number> }>({
    source: serverData,
    wanted: {},
    saved: {},
  });
  let current = numbers;
  if (numbers.source !== serverData) {
    current = { source: serverData, wanted: numbers.wanted, saved: {} };
    setNumbers(current);
  }
  const visible = { ...current.saved, ...current.wanted };
  const data: LearnData = {
    ...serverData,
    bookGoal: visible[GOAL] ?? serverData.bookGoal,
    books: serverData.books.map((b) =>
      b.status === "now" && b.id in visible
        ? { ...b, page: visible[b.id] }
        : b.status === "read" && RATING + b.id in visible
          ? { ...b, rating: visible[RATING + b.id] }
          : b,
    ),
  };

  // A present key = a save is running, the value = the newest choice waiting for it
  const queue = useRef(new Map<string, number | null>());

  // Saves of one number go one by one, and only the newest waiting one is sent; an error returns the last confirmed
  // value. `onSaved` runs once per series: the final value and the state before the first save
  async function save(
    key: string,
    n: number,
    action: (n: number) => Promise<ActionResult & { undo?: BookUndo }>,
    onSaved?: (n: number, undo: BookUndo | undefined) => void,
  ) {
    setNumbers((s) => ({ ...s, wanted: { ...s.wanted, [key]: n } }));
    if (queue.current.has(key)) {
      queue.current.set(key, n);
      return;
    }
    let next: number | null = n;
    let undo: BookUndo | undefined;
    while (next !== null) {
      const sent: number = next;
      queue.current.set(key, null);
      const result = await action(sent).catch(() => null);
      if (result?.ok) undo ??= result.undo;
      next = queue.current.get(key) ?? null;
      const isLast = next === null;
      if (isLast) queue.current.delete(key);
      setNumbers((s) => ({
        ...s,
        wanted: isLast ? Object.fromEntries(Object.entries(s.wanted).filter(([k]) => k !== key)) : s.wanted,
        saved: result?.ok ? { ...s.saved, [key]: sent } : s.saved,
      }));
      if (isLast && !result?.ok) toast.error(result?.message ?? SAVE_ERROR);
      if (isLast && result?.ok) onSaved?.(sent, undo);
    }
  }

  function changePage(b: Book, page: number) {
    const target = Math.max(0, Math.min(b.pages ?? 0, page));
    if (target !== b.page) void save(b.id, target, (n) => patchBook(b.id, { page: n }));
  }

  const undoToast = useUndoToast();
  const rate = (b: Book, n: number) =>
    void save(
      RATING + b.id,
      n,
      (rating) => patchBook(b.id, { rating }),
      (rating, undo) => undoToast(`„${b.title}”: ${rating} z 5`, undo && (() => undoBook(undo))),
    );

  const [dialog, setDialog] = useState<BooksDialog | null>(null);
  const close = () => setDialog(null);
  const [addedId, setAddedId] = useState<string | null>(null);

  const year = data.today.slice(0, 4);

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title="Książki"
        webParent="Nauka"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setDialog({ kind: "add" })}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj książkę
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <PageHeading label={`01 · Nauka · książki · wyzwanie ${year}`} title="Nauka" after="książki" spaceBelow>
          <GenresPanel data={data} onEditGenres={() => setDialog({ kind: "genres" })} onFillGenres={() => setDialog({ kind: "fill" })} />
          <RecentPanel data={data} />
          <CoursesPanel data={data} />
          <LearnSwitch active="books" />
        </PageHeading>

        <div className={cn("[animation-delay:40ms]", ENTRANCE)}>
          <KpiRow label="Odczyt nauki" items={booksKpis(data)} />
        </div>

        <div className={cn("[animation-delay:80ms]", ENTRANCE)}>
          <Challenge data={data} onGoal={(n) => void save(GOAL, n, setBookGoal)} />
        </div>
        <div className={cn("[animation-delay:120ms]", ENTRANCE)}>
          <ReadingNow
            data={data}
            onPage={changePage}
            onEdit={(book) => setDialog({ kind: "edit", book })}
            onFinish={(book) => setDialog({ kind: "finish", book })}
            onAdd={() => setDialog({ kind: "add" })}
          />
        </div>
        <div className={cn("[animation-delay:160ms]", ENTRANCE)}>
          <Library
            data={data}
            addedId={addedId}
            onHighlighted={() => setAddedId(null)}
            onAdd={() => setDialog({ kind: "add" })}
            onEdit={(book) => setDialog({ kind: "edit", book })}
            onFinish={(book) => setDialog({ kind: "finish", book })}
            onRate={rate}
          />
        </div>
      </div>
      {dialog?.kind === "genres" ? (
        <GenresDialog data={data} onClose={close} />
      ) : dialog?.kind === "fill" ? (
        <FillGenresDialog data={data} onClose={close} />
      ) : (
        dialog && <BookDialog data={data} mode={dialog} onClose={close} onAdded={setAddedId} />
      )}
    </div>
  );
}
