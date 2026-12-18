"use client";

// The mouse or ← and → move a card, Enter opens it.
import { useLayoutEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { hasContent } from "../doc-model";
import { boardField, boardLanes, optionTone, rowProps, rowTitle, type CellValue, type PageRow, type PageTree } from "../page-model";
import { PAGE_SIZE } from "./cards-view";
import { OptionPill, RowIcon, RowProps } from "./parts";
import { useDrag } from "./use-drag";

export function BoardView({ store, tree, panelRowId, onOpen, onNew }: { store: DatabaseStore; tree: PageTree; panelRowId: string | null; onOpen: (id: string) => void; onNew: (values: Record<string, CellValue>) => void }) {
  const { fields, rows, settings } = store;
  const field = boardField(fields, settings);
  const lanes = field ? boardLanes(field, tree) : [];
  const board = useRef<HTMLDivElement>(null);
  const { start, justDropped } = useDrag();
  const [drag, setDrag] = useState<{ id: string; to: string } | null>(null);
  // The last moved card is visible also beyond the column limit
  const [movedId, setMovedId] = useState<string | null>(null);
  const [extraByLane, setExtraByLane] = useState<Record<string, number>>({});

  // The card mounts again in the new column, so focus has to be given back to it; when a filter hid it, the column gets
  // focus
  const refocus = useRef<{ id: string; laneId: string } | null>(null);
  useLayoutEffect(() => {
    const f = refocus.current;
    if (!f) return;
    refocus.current = null;
    (board.current?.querySelector<HTMLElement>(`[data-row="${f.id}"]`) ?? board.current?.querySelector<HTMLElement>(`[data-column="${f.laneId}"]`))?.focus({ preventScroll: true });
  });

  if (!field) return null;

  function move(row: PageRow, to: string, withFocus: boolean) {
    if (to === (lanes.find((l) => l.rows.includes(row))?.id ?? to)) return;
    if (withFocus) refocus.current = { id: row.id, laneId: to };
    setMovedId(row.id);
    void store.setCell(row.id, field!.id, to || null);
  }

  return (
    <div ref={board} className="grid items-start gap-3 overflow-x-auto pt-2 pb-1" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(220px, 1fr))` }}>
      {lanes.map((lane, index) => {
        const tone = optionTone(lane.option?.color ?? "");
        const limit = Math.ceil(PAGE_SIZE / lanes.length) + (extraByLane[lane.id] ?? 0);
        const cards = lane.rows.filter((r, i) => i < limit || r.id === movedId);
        return (
          <section
            key={lane.id}
            data-column={lane.id}
            tabIndex={-1}
            aria-label={lane.label}
            className={cn("flex min-w-0 flex-col gap-2 rounded-[10px] p-2.5 outline-none focus-visible:shadow-focus", drag?.to === lane.id && "shadow-[inset_0_0_0_2px_#3f7350]")}
            style={{ background: `color-mix(in srgb, ${tone.background} 45%, #fff)` }}
          >
            <header className="flex min-h-[26px] min-w-0 items-center gap-2">
              <OptionPill option={lane.option ?? { id: "", label: lane.label, color: "" }} className="text-[13px]" />
              <span className="flex-none font-mono text-[12px] text-[#6b6b73]">{lane.rows.length}</span>
            </header>
            {cards.map((row) => {
              const title = rowTitle(row, fields);
              return (
                <article
                  key={row.id}
                  data-row={row.id}
                  data-focus=""
                  role="button"
                  tabIndex={0}
                  aria-label={`${title}, ${lane.label}. Enter otwiera, strzałki w bok przenoszą`}
                  onPointerDown={(e) => {
                    let to = lane.id;
                    start(e, {
                      cursor: "grabbing",
                      threshold: 6,
                      scroll: board.current,
                      onMove(x) {
                        const over = [...(board.current?.querySelectorAll<HTMLElement>("[data-column]") ?? [])].find((l) => {
                          const r = l.getBoundingClientRect();
                          return x >= r.left && x <= r.right;
                        });
                        to = over?.dataset.column ?? to;
                        setDrag((r) => (r?.to === to ? r : { id: row.id, to }));
                      },
                      onEnd(cancelled) {
                        setDrag(null);
                        if (!cancelled) move(row, to, false);
                      },
                    });
                  }}
                  onClick={() => !justDropped() && onOpen(row.id)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    const neighbor = e.key === "ArrowRight" ? lanes[index + 1] : e.key === "ArrowLeft" ? lanes[index - 1] : undefined;
                    if (e.key !== "Enter" && e.key !== " " && !neighbor) return;
                    e.preventDefault();
                    if (neighbor) move(row, neighbor.id, true);
                    else onOpen(row.id);
                  }}
                  className={cn(
                    "flex min-w-0 cursor-pointer flex-col items-start gap-[7px] rounded-[6px] border border-black/[.07] bg-white p-3 shadow-xs outline-none select-none hover:border-black/[.16] focus-visible:shadow-focus",
                    panelRowId === row.id && "border-[#3f7350]/50 bg-[#f1f6f2]",
                    drag?.id === row.id && "opacity-35",
                  )}
                >
                  <div className="flex max-w-full min-w-0 items-center gap-2">
                    {row.icon && <RowIcon icon={row.icon} filled={hasContent(row.body)} />}
                    <b title={title} className="min-w-0 truncate text-[14px] leading-5 font-medium">
                      {title}
                    </b>
                  </div>
                  <RowProps props={rowProps(row, fields, settings, rows, field.id)} />
                </article>
              );
            })}
            {lane.rows.length > cards.length && (
              <Button variant="outline" size="sm" aria-label={`Pokaż więcej: ${lane.label}`} onClick={() => setExtraByLane({ ...extraByLane, [lane.id]: (extraByLane[lane.id] ?? 0) + PAGE_SIZE })}>
                Pokaż więcej ({lane.rows.length - cards.length})
              </Button>
            )}
            <button
              type="button"
              aria-label={`Nowy wiersz: ${lane.label}`}
              onClick={() => onNew({ [field.id]: lane.id || null })}
              className="flex h-8 cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-2 text-left text-[14px] leading-5 outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
              style={{ color: tone.text }}
            >
              <Plus aria-hidden="true" className="size-4" />
              Nowy wiersz
            </button>
          </section>
        );
      })}
    </div>
  );
}
