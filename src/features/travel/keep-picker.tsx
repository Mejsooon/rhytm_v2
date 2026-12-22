"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { plPlural } from "@/features/sport/model";
import { PASTEL } from "@/features/today/today-stats";
import { cn } from "@/lib/utils";
import type { SkipPreview } from "./model";

const tasksText = (n: number) => (n ? `${plPlural(n, "zadanie", "zadania", "zadań")} do zrobienia` : "");

export function KeepPicker({
  preview,
  value,
  onChange,
  open,
  onOpenChange,
}: {
  // skipPreview counted with `value` as keep; null = no valid dates yet
  preview: SkipPreview | null;
  // Also names from outside these days (they stay for the next trip)
  value: string[];
  onChange: (keep: string[]) => void;
  // Without `open` the list remembers itself whether it is expanded
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const names = preview?.names ?? [];
  const visible = (open ?? expanded) && names.length > 0;
  const without = (name: string) => value.filter((v) => v.trim().toLowerCase() !== name.toLowerCase());

  return (
    <div className="flex-none rounded-[8px] border border-black/[.07]">
      <button
        type="button"
        aria-expanded={visible}
        aria-controls={visible ? id : undefined}
        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[8px] border-0 bg-transparent px-3 py-2.5 text-left text-[#18181b] outline-none hover:bg-[#f6f6f6] focus-visible:shadow-focus"
        onClick={() => {
          setExpanded(!visible);
          onOpenChange?.(!visible);
        }}
      >
        <span className="flex min-w-0 flex-col">
          <b className="leading-5 font-medium">Zabierz na wyjazd</b>
          <small className="text-[12.5px] leading-[17px] text-muted-foreground">{preview?.text ?? "podaj daty, żeby zobaczyć stałe bloki"}</small>
        </span>
        <ChevronDown aria-hidden="true" className={cn("size-4 flex-none text-muted-foreground transition-transform duration-200", visible && "rotate-180")} />
      </button>
      {visible && (
        <div id={id} className="border-t border-black/[.07] px-3 pt-1 pb-3">
          <div role="group" aria-label="Zabierz na wyjazd" className="grid grid-cols-2 gap-x-5">
            {names.map((n) => (
              <label key={n.name} className="flex min-h-[34px] min-w-0 cursor-pointer items-center gap-2.5 text-[13.5px]">
                <Checkbox
                  checked={n.kept}
                  aria-label={[n.name, n.when, !n.kept && tasksText(n.todo)].filter(Boolean).join(", ")}
                  onCheckedChange={() => onChange(n.kept ? without(n.name) : [...without(n.name), n.name])}
                  className="data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
                />
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <i aria-hidden="true" className="size-[7px] flex-none rounded-[2px]" style={{ background: (n.color && PASTEL[n.color.toLowerCase()]) ?? "#c4c4cc" }} />
                  <b title={n.name} className={cn("truncate leading-5", n.kept ? "font-medium" : "font-normal")}>{n.name}</b>
                  <small className="ml-auto font-mono text-xs whitespace-nowrap text-muted-foreground">{n.when}</small>
                  {n.todo > 0 && !n.kept && <small className="font-mono text-xs whitespace-nowrap text-[#b45309]">{tasksText(n.todo)}</small>}
                </span>
              </label>
            ))}
          </div>
          <p className="m-0 mt-2.5 text-xs leading-4 text-[#52525b]">
            Zaznaczone zostają w planie. Reszta znika na czas wyjazdu i nie liczy się do statystyk. Zapamiętamy wybór na następny wyjazd. Nawyki zostają zawsze.
          </p>
        </div>
      )}
    </div>
  );
}
