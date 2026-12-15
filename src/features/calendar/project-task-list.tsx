"use client";

// „Dodaj z projektu” (CMBlockTasks .ptk): otwarte zadania projektu według kamieni, z polami wyboru. Ta sama lista jest
// w dymku bloku i w oknie bloku.
import { useEffect, useState } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { loadBlockTaskOptions, type BlockTaskOption } from "@/features/projects/block-tasks";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { POLE_LISTY } from "./project-field";

export type TaskOptions = Awaited<ReturnType<typeof loadBlockTaskOptions>>;
export const zadan = (n: number) => plPlural(n, "zadanie", "zadania", "zadań");

// Zadania projektu z serwera; null = jeszcze się wczytują
export function useTaskOptions(projectId: string | null, at: { blockId: string; date: IsoDate } | null): TaskOptions | null {
  const [stan, setStan] = useState<{ klucz: string; wynik: TaskOptions } | null>(null);
  const blok = at?.blockId ?? "";
  const dzien = at?.date ?? "";
  const klucz = `${projectId}|${blok}|${dzien}`;
  useEffect(() => {
    if (projectId === null) return;
    let aktywne = true;
    loadBlockTaskOptions(projectId, blok ? { blockId: blok, date: dzien } : null)
      .catch(() => ({ ok: false as const, message: "Nie udało się wczytać zadań projektu." }))
      .then((wynik) => aktywne && setStan({ klucz, wynik }));
    return () => {
      aktywne = false;
    };
  }, [projectId, blok, dzien, klucz]);
  return projectId !== null && stan?.klucz === klucz ? stan.wynik : null;
}

export function ProjectTaskList({ options, selected, onToggle }: { options: BlockTaskOption[]; selected: string[]; onToggle: (id: string) => void }) {
  const kamienie = [...new Set(options.map((o) => o.milestone))];
  return kamienie.map((kamien) => (
    <div key={kamien} role="group" aria-label={kamien}>
      <span aria-hidden="true" className="block px-2 pt-2 pb-1 font-mono text-[11px] tracking-[.06em] text-muted-foreground uppercase">
        {kamien}
      </span>
      {options
        .filter((o) => o.milestone === kamien)
        .map((o) => {
          const on = selected.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => onToggle(o.id)}
              className="flex w-full cursor-pointer items-start gap-2.5 rounded-[6px] border-0 bg-transparent px-2 py-1.5 text-left text-[13px] leading-[18px] text-[#18181b] outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
            >
              <i
                aria-hidden="true"
                className={cn("mt-px grid size-4 flex-none place-items-center rounded-[4px] border border-[#8a8a86] text-transparent", on && "border-[#3f7350] bg-[#3f7350] text-white")}
              >
                <CheckIcon className="size-[11px]" strokeWidth={3} />
              </i>
              <span className="min-w-0 break-words">
                {o.title}
                {o.sub && <small className="block text-xs leading-4 text-muted-foreground">{o.sub}</small>}
              </span>
            </button>
          );
        })}
    </div>
  ));
}

// Pole „Zadania z projektu” w oknie bloku (.sel-t.prj i lista 460 px)
export function ProjectTaskField({
  options,
  selected,
  onToggle,
  series,
}: {
  options: BlockTaskOption[];
  selected: string[];
  onToggle: (id: string) => void;
  // Blok cykliczny: zadania trafiają tylko do jednego terminu
  series: string | null;
}) {
  const napis = options.filter((o) => selected.includes(o.id)).map((o) => o.title).join(", ") || "Bez zadań, wybierz z listy";
  return (
    <div className="mb-1.5 flex min-w-0 flex-col gap-1.5">
      <span className="block font-mono text-[11px] font-normal tracking-[.07em] text-muted-foreground uppercase">
        Zadania z projektu <span className="font-normal text-[#52525b]">opcjonalnie</span>
      </span>
      {/* modal: bez tego okno bloku blokuje przewijanie listy kółkiem */}
      <Popover modal>
        <PopoverPrimitive.Trigger asChild>
          <Button type="button" variant="outline" aria-label={`Zadania z projektu: ${napis}`} className={cn(POLE_LISTY, "h-9 justify-between text-sm font-normal shadow-xs has-[>svg]:px-2.5")}>
            <span className="min-w-0 flex-1 truncate text-left">{napis}</span>
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </PopoverPrimitive.Trigger>
        <PopoverContent align="start" sideOffset={2} aria-label="Zadania z projektu" className="max-h-[min(300px,var(--radix-popover-content-available-height))] w-[460px] max-w-[calc(100vw-32px)] overflow-y-auto rounded-[8px] border-black/[.07] p-1.5">
          <ProjectTaskList options={options} selected={selected} onToggle={onToggle} />
        </PopoverContent>
      </Popover>
      {series && selected.length > 0 && <span className="text-xs text-[#52525b]">{series}</span>}
    </div>
  );
}
