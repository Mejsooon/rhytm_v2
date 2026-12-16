"use client";

// Widok Tablica (CMPageBoard .brd): kolumna na każdą opcję Statusu albo Wyboru. Kartę przenosi mysz albo ← i →, Enter otwiera.
import { useLayoutEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { hasContent } from "../doc-model";
import { boardField, boardLanes, optionTone, rowProps, rowTitle, type CellValue, type PageRow, type PageTree } from "../page-model";
import { NA_RAZ } from "./cards-view";
import { OptionPill, RowIcon, RowProps } from "./parts";
import { useDrag } from "./use-drag";

export function BoardView({ store, tree, panelRowId, onOpen, onNew }: { store: DatabaseStore; tree: PageTree; panelRowId: string | null; onOpen: (id: string) => void; onNew: (values: Record<string, CellValue>) => void }) {
  const { fields, rows, settings } = store;
  const pole = boardField(fields, settings);
  const lanes = pole ? boardLanes(pole, tree) : [];
  const tablica = useRef<HTMLDivElement>(null);
  const { start, justDropped } = useDrag();
  const [ruch, setRuch] = useState<{ id: string; to: string } | null>(null);
  // Ostatnio przeniesiona karta jest widoczna także poza limitem kolumny
  const [przeniesiona, setPrzeniesiona] = useState<string | null>(null);
  // Karty dołożone w kolumnie przez „Pokaż więcej”
  const [dolozone, setDolozone] = useState<Record<string, number>>({});

  // Karta montuje się w nowej kolumnie od nowa, więc fokus trzeba jej oddać; gdy schował ją filtr, dostaje go kolumna
  const fokus = useRef<{ id: string; kolumna: string } | null>(null);
  useLayoutEffect(() => {
    const f = fokus.current;
    if (!f) return;
    fokus.current = null;
    (tablica.current?.querySelector<HTMLElement>(`[data-wiersz="${f.id}"]`) ?? tablica.current?.querySelector<HTMLElement>(`[data-kolumna="${f.kolumna}"]`))?.focus({ preventScroll: true });
  });

  if (!pole) return null;

  function przenies(row: PageRow, to: string, zFokusem: boolean) {
    if (to === (lanes.find((l) => l.rows.includes(row))?.id ?? to)) return;
    if (zFokusem) fokus.current = { id: row.id, kolumna: to };
    setPrzeniesiona(row.id);
    void store.setCell(row.id, pole!.id, to || null);
  }

  return (
    <div ref={tablica} className="grid items-start gap-3 overflow-x-auto pt-2 pb-1" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(220px, 1fr))` }}>
      {lanes.map((lane, nr) => {
        const ton = optionTone(lane.option?.color ?? "");
        const ile = Math.ceil(NA_RAZ / lanes.length) + (dolozone[lane.id] ?? 0);
        const karty = lane.rows.filter((r, i) => i < ile || r.id === przeniesiona);
        return (
          <section
            key={lane.id}
            data-kolumna={lane.id}
            tabIndex={-1}
            aria-label={lane.label}
            className={cn("flex min-w-0 flex-col gap-2 rounded-[10px] p-2.5 outline-none focus-visible:shadow-focus", ruch?.to === lane.id && "shadow-[inset_0_0_0_2px_#3f7350]")}
            style={{ background: `color-mix(in srgb, ${ton.background} 45%, #fff)` }}
          >
            <header className="flex min-h-[26px] min-w-0 items-center gap-2">
              <OptionPill option={lane.option ?? { id: "", label: lane.label, color: "" }} className="text-[13px]" />
              <span className="flex-none font-mono text-[12px] text-[#6b6b73]">{lane.rows.length}</span>
            </header>
            {karty.map((row) => {
              const tytul = rowTitle(row, fields);
              return (
                <article
                  key={row.id}
                  data-wiersz={row.id}
                  data-fokus=""
                  role="button"
                  tabIndex={0}
                  aria-label={`${tytul}, ${lane.label}. Enter otwiera, strzałki w bok przenoszą`}
                  onPointerDown={(e) => {
                    let to = lane.id;
                    start(e, {
                      cursor: "grabbing",
                      threshold: 6,
                      scroll: tablica.current,
                      onMove(x) {
                        const nad = [...(tablica.current?.querySelectorAll<HTMLElement>("[data-kolumna]") ?? [])].find((l) => {
                          const r = l.getBoundingClientRect();
                          return x >= r.left && x <= r.right;
                        });
                        to = nad?.dataset.kolumna ?? to;
                        setRuch((r) => (r?.to === to ? r : { id: row.id, to }));
                      },
                      onEnd(cancelled) {
                        setRuch(null);
                        if (!cancelled) przenies(row, to, false);
                      },
                    });
                  }}
                  onClick={() => !justDropped() && onOpen(row.id)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    const obok = e.key === "ArrowRight" ? lanes[nr + 1] : e.key === "ArrowLeft" ? lanes[nr - 1] : undefined;
                    if (e.key !== "Enter" && e.key !== " " && !obok) return;
                    e.preventDefault();
                    if (obok) przenies(row, obok.id, true);
                    else onOpen(row.id);
                  }}
                  className={cn(
                    "flex min-w-0 cursor-pointer flex-col items-start gap-[7px] rounded-[6px] border border-black/[.07] bg-white p-3 shadow-xs outline-none select-none hover:border-black/[.16] focus-visible:shadow-focus",
                    panelRowId === row.id && "border-[#3f7350]/50 bg-[#f1f6f2]",
                    ruch?.id === row.id && "opacity-35",
                  )}
                >
                  <div className="flex max-w-full min-w-0 items-center gap-2">
                    {row.icon && <RowIcon icon={row.icon} filled={hasContent(row.body)} />}
                    <b title={tytul} className="min-w-0 truncate text-[14px] leading-5 font-medium">
                      {tytul}
                    </b>
                  </div>
                  <RowProps props={rowProps(row, fields, settings, rows, pole.id)} />
                </article>
              );
            })}
            {lane.rows.length > karty.length && (
              <Button variant="outline" size="sm" aria-label={`Pokaż więcej: ${lane.label}`} onClick={() => setDolozone({ ...dolozone, [lane.id]: (dolozone[lane.id] ?? 0) + NA_RAZ })}>
                Pokaż więcej ({lane.rows.length - karty.length})
              </Button>
            )}
            <button
              type="button"
              aria-label={`Nowy wiersz: ${lane.label}`}
              onClick={() => onNew({ [pole.id]: lane.id || null })}
              className="flex h-8 cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-2 text-left text-[14px] leading-5 outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
              style={{ color: ton.text }}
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
