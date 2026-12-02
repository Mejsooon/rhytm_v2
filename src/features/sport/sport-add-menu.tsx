"use client";

// Menu „Dodaj trening” (NWSport): Bieg, Siłownia (pusty trening, z szablonu), Inny sport, Zaplanuj trening
import { useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronDown, Plus } from "lucide-react";

import { ActionPopover, Button, MENU_ITEM, MENU_SEPARATOR } from "@/components/controls";
import { cn } from "@/lib/utils";
import type { TemplateWithItems } from "./load-sport";

const IKONA = "grid size-7 flex-none place-items-center rounded-lg text-xs font-bold";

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
  const [open, setOpen] = useState(false);
  const zamknij = (akcja: () => void) => () => {
    setOpen(false);
    akcja();
  };

  return (
    <ActionPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      width={300}
      ariaLabel="Dodaj trening"
      className="p-1.5"
      trigger={
        <Button variant="primary">
          <Plus size={16} aria-hidden="true" />
          Dodaj trening
          <ChevronDown size={16} aria-hidden="true" />
        </Button>
      }
    >
      <div className="flex flex-col gap-0.5">
        <button type="button" className={cn(MENU_ITEM, "h-auto gap-2.5 py-2")} onClick={zamknij(onRun)}>
          <span aria-hidden="true" className={cn(IKONA, "bg-[#fef6e0] text-[#92400e]")}>B</span>
          <span className="flex flex-col"><b className="font-medium">Bieg</b><small className="text-xs text-muted-foreground">dystans, czas, tempo</small></span>
        </button>
        <button type="button" className={cn(MENU_ITEM, "h-auto gap-2.5 py-2")} onClick={zamknij(onEmptyGym)}>
          <span aria-hidden="true" className={cn(IKONA, "bg-[#f4f4f5] text-[#3f3f46]")}>S</span>
          <span className="flex flex-col"><b className="font-medium">Siłownia · pusty trening</b><small className="text-xs text-muted-foreground">ćwiczenia i serie dodasz w trakcie</small></span>
        </button>
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 pr-2 pb-2 pl-[46px]">
          <span className="w-full text-xs text-muted-foreground">Z szablonu</span>
          {templates.slice(0, 4).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={zamknij(() => onTemplate(t.id))}
              className="inline-flex h-[26px] cursor-pointer items-center rounded-full border border-input bg-white px-2.5 text-[13px] text-foreground outline-none hover:bg-accent focus-visible:shadow-focus"
            >
              {t.name}
            </button>
          ))}
          <Link href="/sport/szablony" className="ml-auto text-xs text-[#52525b]">Wszystkie szablony</Link>
        </div>
        <div className={MENU_SEPARATOR} />
        <button type="button" className={cn(MENU_ITEM, "h-auto gap-2.5 py-2")} onClick={zamknij(onActivity)}>
          <span aria-hidden="true" className={cn(IKONA, "bg-[#fef3c7] text-[#713f12]")}>I</span>
          <span className="flex flex-col"><b className="font-medium">Inny sport</b><small className="text-xs text-muted-foreground">tenis, rower, joga, pole dance…</small></span>
        </button>
        <button type="button" className={cn(MENU_ITEM, "h-auto gap-2.5 py-2")} onClick={zamknij(onPlan)}>
          <span aria-hidden="true" className={cn(IKONA, "bg-[#f1f6f2] text-[#2f5239]")}><CalendarClock size={14} /></span>
          <span className="flex flex-col"><b className="font-medium">Zaplanuj trening</b><small className="text-xs text-muted-foreground">dzień i godzina, trafi do kalendarza</small></span>
        </button>
      </div>
    </ActionPopover>
  );
}
