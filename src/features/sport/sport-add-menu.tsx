"use client";

// Menu „Dodaj trening” (CMSport .addm): zapis biegu, siłowni i innego sportu, szablony siłowni, „Zaplanuj trening”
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
import type { TemplateWithItems } from "./load-sport";
import { SportIcon } from "./sport-icon";

// .mit, .mlbl i .msep z makiety
const POZYCJA = "gap-2.5 rounded-lg px-2 py-[7px] text-foreground focus:bg-[#f4f4f5]";
const ETYKIETA = "px-2 pt-1.5 pb-1 text-[11px] leading-4 font-medium text-[#71717a]";
const KRESKA = "-mx-1.5 my-1 bg-[#f0f0f2]";

function Opis({ tytul, opis }: { tytul: string; opis: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <b className="text-[13px] leading-5 font-medium">{tytul}</b>
      <small className="text-xs leading-4 text-[#71717a]">{opis}</small>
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
    // modal={false}: pozycje otwierają okna, a menu modalne blokowałoby kliknięcia pod nimi
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button className="gap-1.5 px-4 shadow-none has-[>svg]:px-4">
          <Plus aria-hidden="true" className="size-[15px]" />
          Dodaj trening
          <ChevronDown aria-hidden="true" className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="flex w-[320px] flex-col gap-0.5 rounded-lg border-black/[.07] p-1.5 shadow-lg">
        <DropdownMenuLabel className={ETYKIETA}>Zapisz trening</DropdownMenuLabel>
        <DropdownMenuItem className={POZYCJA} onSelect={onRun}>
          <SportIcon kind="run" />
          <Opis tytul="Bieg" opis="dystans, czas, tempo" />
        </DropdownMenuItem>
        <DropdownMenuItem className={POZYCJA} onSelect={onEmptyGym}>
          <SportIcon kind="gym" />
          <Opis tytul="Siłownia, pusty trening" opis="ćwiczenia i serie dodasz w trakcie" />
        </DropdownMenuItem>
        <DropdownMenuItem className={POZYCJA} onSelect={onActivity}>
          <SportIcon kind="other" color="#2f5fd0" />
          <Opis tytul="Inny sport" opis="tenis, rower, joga, pole dance…" />
        </DropdownMenuItem>
        {templates.length > 0 && (
          <>
            <DropdownMenuSeparator className={KRESKA} />
            <DropdownMenuLabel className={ETYKIETA}>Z szablonu siłowni</DropdownMenuLabel>
            <div className="flex flex-wrap gap-1.5 px-2 pb-1.5">
              {templates.map((t) => (
                <DropdownMenuItem
                  key={t.id}
                  onSelect={() => onTemplate(t.id)}
                  className="h-[30px] cursor-pointer rounded-md border border-black/10 bg-white px-2.5 py-0 text-[13px] font-medium text-[#3f3f46] shadow-xs focus:bg-black/[.04]"
                >
                  {t.name}
                </DropdownMenuItem>
              ))}
            </div>
          </>
        )}
        <DropdownMenuSeparator className={KRESKA} />
        <DropdownMenuItem className={POZYCJA} onSelect={onPlan}>
          <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-md bg-[#f4f4f5]">
            <CalendarDays className="size-[15px] text-[#3f3f46]" />
          </span>
          <Opis tytul="Zaplanuj trening" opis="dzień i godzina, trafi do Kalendarza" />
          <kbd className="rounded-[4px] border border-black/10 bg-white px-[5px] font-mono text-[10.5px] leading-4 text-[#52525b]">P</kbd>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
