"use client";

// Grupowanie w ustawieniach widoku (CMPageGroup): wybór kolumny, kolejność, puste i schowane grupy
import { useRef, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronRight, Eye, EyeOff, GripVertical, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { toggleGroup, type GroupedRows } from "../group-model";
import { canGroup, newGrouping, type Grouping } from "../page-model";
import { Chips, FLD, LBL } from "./column-new";
import { GroupName } from "./page-grid";
import { POZYCJA, SUWAK, TypeIcon } from "./parts";
import { useDrag } from "./use-drag";

const IKONA = "grid h-7 w-6 flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-[#6b6b73] outline-none hover:bg-black/[.06] hover:text-[#18181b] focus-visible:shadow-focus";
const LISTA = "-mx-2 flex flex-col";

function Naglowek({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  return (
    <div className="-mt-1 -ml-2 flex items-center gap-1.5 text-[14px] font-medium">
      {/* Poprzednia strona okienka znikła razem z fokusem */}
      <button type="button" autoFocus aria-label="Wróć" title="Wróć" onClick={onBack} className={IKONA}>
        <ArrowLeft aria-hidden="true" className="size-4" />
      </button>
      {children}
    </div>
  );
}

export function GroupColumn({ store, grouped, onBack, onDone }: { store: DatabaseStore; grouped: GroupedRows | null; onBack: () => void; onDone: (grouped: boolean) => void }) {
  const obecna = grouped?.field.id ?? null;
  const wybierz = (id: string | null) => {
    if (id !== obecna) store.setSettings({ grouping: id === null ? null : newGrouping(id, store.settings.grouping) });
    onDone(id !== null);
  };
  return (
    <>
      <Naglowek onBack={onBack}>Grupuj według</Naglowek>
      <div role="radiogroup" aria-label="Grupuj według" className={LISTA}>
        {[null, ...store.fields.filter(canGroup)].map((f) => {
          const on = (f?.id ?? null) === obecna;
          return (
            <button key={f?.id ?? ""} type="button" role="radio" aria-checked={on} onClick={() => wybierz(f?.id ?? null)} className={POZYCJA}>
              {f && <TypeIcon type={f.type} className="text-[#6b6b73]" />}
              <span className="min-w-0 truncate">{f ? f.name : "Bez grupowania"}</span>
              {on && <Check aria-hidden="true" className="ml-auto size-4 flex-none text-[#2f5239]" />}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function GroupSettings({ store, grouped, onColumn, onBack }: { store: DatabaseStore; grouped: GroupedRows; onColumn: () => void; onBack: () => void }) {
  const { field, groups } = grouped;
  const grouping = store.settings.grouping!;
  const zmien = (z: Partial<Grouping>) => store.setSettings({ grouping: { ...grouping, ...z } });
  const lista = useRef<HTMLDivElement>(null);
  const { start } = useDrag();
  const klucze = groups.map((g) => g.key);
  const przesun = (key: string, to: number) => zmien({ order: klucze.filter((k) => k !== key).toSpliced(to, 0, key) });
  const opcje = field.type === "select" || field.type === "status";

  return (
    <>
      <Naglowek onBack={onBack}>Grupowanie</Naglowek>
      <div className={LISTA}>
        <button type="button" onClick={onColumn} className={POZYCJA}>
          Grupuj według
          <span className="ml-auto min-w-0 truncate text-[#6b6b73]">{field.name}</span>
          <ChevronRight aria-hidden="true" className="size-3.5 flex-none text-[#8a8a86]" />
        </button>
        <button type="button" role="switch" aria-checked={grouping.hide_empty} onClick={() => zmien({ hide_empty: !grouping.hide_empty })} className={cn(POZYCJA, "group")}>
          Ukryj puste grupy
          <span aria-hidden="true" className={SUWAK} />
        </button>
      </div>
      <div className={FLD}>
        <span className={LBL}>Kolejność</span>
        {/* Po ręcznym przestawieniu żadna nie jest wybrana */}
        <Chips<"asc" | "desc" | "">
          label="Kolejność grup"
          value={grouping.order.length ? "" : grouping.dir}
          options={[
            { id: "asc", label: opcje ? "Jak w kolumnie" : "Rosnąco" },
            { id: "desc", label: opcje ? "Odwrotnie" : "Malejąco" },
          ]}
          onChange={(dir) => dir && zmien({ dir, order: [] })}
        />
      </div>
      <div className={FLD}>
        <div className="flex items-center justify-between">
          <span className={LBL}>Grupy</span>
          <button
            type="button"
            onClick={() => zmien({ hidden: grouping.hidden.length ? [] : klucze })}
            className="cursor-pointer rounded-[4px] border-0 bg-transparent p-0 text-[13.5px] font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus"
          >
            {grouping.hidden.length ? "Pokaż wszystkie" : "Ukryj wszystkie"}
          </button>
        </div>
        <div ref={lista} className="-mx-1">
          {groups.map((g, n) => {
            const oko = `${g.shown ? "Ukryj" : "Pokaż"} grupę: ${g.label}`;
            return (
              <div key={g.key} className="flex min-h-9 items-center gap-2 rounded-[6px] pr-1 pl-0.5 hover:bg-black/[.03]">
                <button
                  type="button"
                  aria-label={`Przesuń grupę: ${g.label}. Strzałki w górę i w dół`}
                  title="Przeciągnij, żeby zmienić kolejność"
                  onPointerDown={(e) => {
                    const { order } = grouping;
                    let to = n;
                    start(e, {
                      cursor: "grabbing",
                      threshold: 4,
                      onMove(_x, y) {
                        const wiersze = [...(lista.current?.children ?? [])];
                        const i = wiersze.findIndex((w) => y < w.getBoundingClientRect().bottom);
                        const nowe = i < 0 ? wiersze.length - 1 : i;
                        if (nowe === to) return;
                        to = nowe;
                        przesun(g.key, to);
                      },
                      onEnd: (cancelled) => cancelled && zmien({ order }),
                    });
                  }}
                  onKeyDown={(e) => {
                    const to = n + (e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0);
                    if (to === n || !groups[to]) return;
                    e.preventDefault();
                    przesun(g.key, to);
                    // Przeniesiony element gubi fokus
                    const uchwyt = e.currentTarget;
                    requestAnimationFrame(() => uchwyt.focus());
                  }}
                  className={cn(IKONA, "cursor-grab touch-none text-[#8a8a86] active:cursor-grabbing")}
                >
                  <GripVertical aria-hidden="true" className="size-3.5" />
                </button>
                <span className={cn("flex min-w-0 flex-1 items-center gap-2", !g.shown && "opacity-50")}>
                  <GroupName group={g} />
                </span>
                <button type="button" aria-pressed={g.shown} aria-label={oko} title={oko} onClick={() => store.setSettings({ grouping: toggleGroup(grouping, groups, g.key) })} className={IKONA}>
                  {g.shown ? <Eye aria-hidden="true" className="size-4" /> : <EyeOff aria-hidden="true" className="size-4" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <div className="-mx-2 -mb-1.5 border-t border-black/[.07] pt-1.5">
        <button
          type="button"
          className={POZYCJA}
          onClick={() => {
            store.setSettings({ grouping: null }, "Usunięto grupowanie");
            onBack();
          }}
        >
          <Trash2 aria-hidden="true" className="size-4 text-[#6b6b73]" />
          Usuń grupowanie
        </button>
      </div>
    </>
  );
}
