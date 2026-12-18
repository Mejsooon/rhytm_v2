"use client";

import { useRef, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronRight, Eye, EyeOff, GripVertical, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { toggleGroup, type GroupedRows } from "../group-model";
import { canGroup, newGrouping, type Grouping } from "../page-model";
import { Chips, FLD, LBL } from "./column-new";
import { GroupName } from "./page-grid";
import { MENU_ITEM, SWITCH, TypeIcon } from "./parts";
import { useDrag } from "./use-drag";

const ICON_BUTTON = "grid h-7 w-6 flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-[#6b6b73] outline-none hover:bg-black/[.06] hover:text-[#18181b] focus-visible:shadow-focus";
const LIST = "-mx-2 flex flex-col";

function Header({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  return (
    <div className="-mt-1 -ml-2 flex items-center gap-1.5 text-[14px] font-medium">
      {/* The previous page of the popover disappeared together with focus */}
      <button type="button" autoFocus aria-label="Wróć" title="Wróć" onClick={onBack} className={ICON_BUTTON}>
        <ArrowLeft aria-hidden="true" className="size-4" />
      </button>
      {children}
    </div>
  );
}

export function GroupColumn({ store, grouped, onBack, onDone }: { store: DatabaseStore; grouped: GroupedRows | null; onBack: () => void; onDone: (grouped: boolean) => void }) {
  const currentId = grouped?.field.id ?? null;
  const choose = (id: string | null) => {
    if (id !== currentId) store.setSettings({ grouping: id === null ? null : newGrouping(id, store.settings.grouping) });
    onDone(id !== null);
  };
  return (
    <>
      <Header onBack={onBack}>Grupuj według</Header>
      <div role="radiogroup" aria-label="Grupuj według" className={LIST}>
        {[null, ...store.fields.filter(canGroup)].map((f) => {
          const on = (f?.id ?? null) === currentId;
          return (
            <button key={f?.id ?? ""} type="button" role="radio" aria-checked={on} onClick={() => choose(f?.id ?? null)} className={MENU_ITEM}>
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
  const change = (patch: Partial<Grouping>) => store.setSettings({ grouping: { ...grouping, ...patch } });
  const listRef = useRef<HTMLDivElement>(null);
  const { start } = useDrag();
  const keys = groups.map((g) => g.key);
  const move = (key: string, to: number) => change({ order: keys.filter((k) => k !== key).toSpliced(to, 0, key) });
  const hasOptions = field.type === "select" || field.type === "status";

  return (
    <>
      <Header onBack={onBack}>Grupowanie</Header>
      <div className={LIST}>
        <button type="button" onClick={onColumn} className={MENU_ITEM}>
          Grupuj według
          <span className="ml-auto min-w-0 truncate text-[#6b6b73]">{field.name}</span>
          <ChevronRight aria-hidden="true" className="size-3.5 flex-none text-[#8a8a86]" />
        </button>
        <button type="button" role="switch" aria-checked={grouping.hide_empty} onClick={() => change({ hide_empty: !grouping.hide_empty })} className={cn(MENU_ITEM, "group")}>
          Ukryj puste grupy
          <span aria-hidden="true" className={SWITCH} />
        </button>
      </div>
      <div className={FLD}>
        <span className={LBL}>Kolejność</span>
        {/* After reordering by hand neither is chosen */}
        <Chips<"asc" | "desc" | "">
          label="Kolejność grup"
          value={grouping.order.length ? "" : grouping.dir}
          options={[
            { id: "asc", label: hasOptions ? "Jak w kolumnie" : "Rosnąco" },
            { id: "desc", label: hasOptions ? "Odwrotnie" : "Malejąco" },
          ]}
          onChange={(dir) => dir && change({ dir, order: [] })}
        />
      </div>
      <div className={FLD}>
        <div className="flex items-center justify-between">
          <span className={LBL}>Grupy</span>
          <button
            type="button"
            onClick={() => change({ hidden: grouping.hidden.length ? [] : keys })}
            className="cursor-pointer rounded-[4px] border-0 bg-transparent p-0 text-[13.5px] font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus"
          >
            {grouping.hidden.length ? "Pokaż wszystkie" : "Ukryj wszystkie"}
          </button>
        </div>
        <div ref={listRef} className="-mx-1">
          {groups.map((g, n) => {
            const eyeLabel = `${g.shown ? "Ukryj" : "Pokaż"} grupę: ${g.label}`;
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
                        const items = [...(listRef.current?.children ?? [])];
                        const i = items.findIndex((item) => y < item.getBoundingClientRect().bottom);
                        const next = i < 0 ? items.length - 1 : i;
                        if (next === to) return;
                        to = next;
                        move(g.key, to);
                      },
                      onEnd: (cancelled) => cancelled && change({ order }),
                    });
                  }}
                  onKeyDown={(e) => {
                    const to = n + (e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0);
                    if (to === n || !groups[to]) return;
                    e.preventDefault();
                    move(g.key, to);
                    // A moved element loses focus
                    const handle = e.currentTarget;
                    requestAnimationFrame(() => handle.focus());
                  }}
                  className={cn(ICON_BUTTON, "cursor-grab touch-none text-[#8a8a86] active:cursor-grabbing")}
                >
                  <GripVertical aria-hidden="true" className="size-3.5" />
                </button>
                <span className={cn("flex min-w-0 flex-1 items-center gap-2", !g.shown && "opacity-50")}>
                  <GroupName group={g} />
                </span>
                <button type="button" aria-pressed={g.shown} aria-label={eyeLabel} title={eyeLabel} onClick={() => store.setSettings({ grouping: toggleGroup(grouping, groups, g.key) })} className={ICON_BUTTON}>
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
          className={MENU_ITEM}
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
