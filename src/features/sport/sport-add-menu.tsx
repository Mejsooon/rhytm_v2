"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { TemplateWithItems } from "./load-sport";
import type { IsoDate, SportItem } from "./model";
import { SportIcon } from "./sport-icon";
import { shortDay } from "./week-model";

const MENU_ITEM = "gap-2.5 rounded-lg px-2 py-[7px] text-foreground focus:bg-[#f4f4f5]";
const LABEL = "px-2 pt-1.5 pb-1 text-[11px] leading-4 font-medium text-muted-foreground";
const TEMPLATE = "h-[30px] cursor-pointer rounded-md border border-black/10 bg-white px-2.5 py-0 text-[13px] font-medium text-[#3f3f46] shadow-xs focus:bg-black/[.04]";
const SEPARATOR = "-mx-1.5 my-1 bg-[#f0f0f2]";

function MenuText({ title, description }: { title: string; description: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <b className="text-[13px] leading-5 font-medium">{title}</b>
      <small className="text-xs leading-4 text-muted-foreground">{description}</small>
    </span>
  );
}

export function SportAddMenu({
  templates,
  onRun,
  onEmptyGym,
  onTemplate,
  onActivity,
  onPlan,
}: {
  templates: TemplateWithItems[];
  onRun: () => void;
  onEmptyGym: () => void;
  onTemplate: (templateId: string) => void;
  onActivity: () => void;
  onPlan: () => void;
}) {
  return (
    // modal={false}: the items open dialogs, and a modal menu would block clicks below them
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button className="gap-1.5 px-4 shadow-none has-[>svg]:px-4">
          <Plus aria-hidden="true" className="size-[15px]" />
          Dodaj trening
          <ChevronDown aria-hidden="true" className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="flex w-[320px] flex-col gap-0.5 rounded-lg border-black/[.07] p-1.5 shadow-lg">
        <DropdownMenuLabel className={LABEL}>Zapisz trening</DropdownMenuLabel>
        <DropdownMenuItem className={MENU_ITEM} onSelect={onRun}>
          <SportIcon kind="run" />
          <MenuText title="Bieg" description="dystans, czas, tempo" />
        </DropdownMenuItem>
        <DropdownMenuItem className={MENU_ITEM} onSelect={onEmptyGym}>
          <SportIcon kind="gym" />
          <MenuText title="Siłownia, pusty trening" description="ćwiczenia i serie dodasz w trakcie" />
        </DropdownMenuItem>
        <DropdownMenuItem className={MENU_ITEM} onSelect={onActivity}>
          <SportIcon kind="other" color="#2f5fd0" />
          <MenuText title="Inny sport" description="tenis, rower, joga, pole dance…" />
        </DropdownMenuItem>
        <DropdownMenuSeparator className={SEPARATOR} />
        <DropdownMenuLabel className={LABEL}>Z szablonu siłowni</DropdownMenuLabel>
        <div className="flex flex-wrap gap-1.5 px-2 pb-1.5">
          {templates.map((t) => (
            <DropdownMenuItem key={t.id} onSelect={() => onTemplate(t.id)} className={TEMPLATE}>
              {t.name}
            </DropdownMenuItem>
          ))}
          {templates.length === 0 && (
            <DropdownMenuItem asChild className={cn(TEMPLATE, "border-dashed")}>
              <Link href="/sport/szablony/nowy">+ Utwórz szablon</Link>
            </DropdownMenuItem>
          )}
        </div>
        <DropdownMenuSeparator className={SEPARATOR} />
        <DropdownMenuItem className={MENU_ITEM} onSelect={onPlan}>
          <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-md bg-[#f4f4f5]">
            <CalendarDays className="size-[15px] text-[#3f3f46]" />
          </span>
          <MenuText title="Zaplanuj trening" description="dzień i godzina, trafi do Kalendarza" />
          <kbd className="rounded-[4px] border border-black/10 bg-white px-[5px] font-mono text-[11px] leading-4 text-[#52525b]">P</kbd>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Visible when the pointer is over the day cell (`group/day`) or from the keyboard; saves up to today, plans from
// tomorrow
export function DayAddMenu({
  date,
  day,
  future,
  column,
  row,
  onAdd,
}: {
  date: IsoDate;
  // "17 listopada"
  day: string;
  future: boolean;
  // Place in the grid: in the first four columns the menu aligns to the left edge of the day, from the fourth week it
  // opens upwards
  column: number;
  row: number;
  onAdd: (kind: SportItem["kind"], date: IsoDate) => void;
}) {
  const [leftOffset, setLeftOffset] = useState(0);
  const what = future ? "Zaplanuj trening" : "Zapisz trening";
  const alignLeft = column < 4;
  return (
    // modal={false}: as in the menu above
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${what}: ${day}`}
          title={`${what} · ${shortDay(date)}`}
          // Distance from the left edge of the day (without the 6 px gap), before the menu opens
          onPointerDown={(e) => setLeftOffset(e.currentTarget.offsetLeft - 6)}
          onKeyDown={(e) => setLeftOffset(e.currentTarget.offsetLeft - 6)}
          className="absolute top-1.5 right-1.5 grid size-[22px] after:absolute after:-inset-[3px] cursor-pointer place-items-center rounded-md text-[#52525b] opacity-0 transition-[opacity,background-color] duration-150 group-hover/day:opacity-100 hover:bg-black/[.06] hover:text-[#18181b] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#18181b] aria-expanded:bg-black/[.06] aria-expanded:text-[#18181b] aria-expanded:opacity-100"
        >
          <Plus aria-hidden="true" className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={row < 3 ? "bottom" : "top"}
        sideOffset={row < 3 ? 4 : 2}
        align={alignLeft ? "start" : "end"}
        alignOffset={alignLeft ? -leftOffset : 0}
        className="flex w-[208px] flex-col gap-0.5 rounded-lg border-black/[.07] p-1.5 shadow-lg data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
      >
        <DropdownMenuLabel className={LABEL}>{`${what} · ${shortDay(date)}`}</DropdownMenuLabel>
        {(
          [
            ["gym", "Siłownia"],
            ["run", "Bieg"],
            ["other", "Inny sport"],
          ] as const
        ).map(([kind, name]) => (
          <DropdownMenuItem key={kind} className={MENU_ITEM} onSelect={() => onAdd(kind, date)}>
            <SportIcon kind={kind} color="#2f5fd0" />
            <b className="text-[13px] leading-5 font-medium">{name}</b>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
