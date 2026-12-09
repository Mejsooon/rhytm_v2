"use client";

// Menu „Dodaj trening” (CMSport .addm, shadcn DropdownMenu, 320 px): „Zapisz trening” (Bieg, Siłownia — pusty
// trening, Inny sport), chipy „Z szablonu siłowni”, „Zaplanuj trening” ze skrótem P.
// Skrót P działa też przy zamkniętym menu: poza polami tekstowymi i gdy nie ma otwartego okna.
import { useEffect, useRef, useState } from "react";
import { CalendarClock, ChevronDown, Plus } from "lucide-react";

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

// .mit z makiety: ikona 30 px, nazwa i opis pod spodem
const POZYCJA = "gap-2.5 rounded-[8px] px-2 py-[7px] text-sm text-foreground focus:bg-[#f4f4f5]";
const ETYKIETA = "px-2 pt-1.5 pb-1 text-[11px] font-medium text-muted-foreground";
const KBD = "ml-auto rounded-[4px] border border-input bg-[#fafafa] px-[5px] font-sans text-[11px] leading-4 text-muted-foreground";

function Opis({ tytul, opis }: { tytul: string; opis: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <b className="font-medium">{tytul}</b>
      <small className="text-xs text-muted-foreground">{opis}</small>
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
  triggerClassName,
}: {
  templates: TemplateWithItems[];
  onRun: () => void;
  onEmptyGym: () => void;
  onTemplate: (templateId: string) => void;
  onActivity: () => void;
  onPlan: () => void;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  // Najnowsze onPlan bez ponownego podpinania nasłuchu
  const planuj = useRef(onPlan);
  useEffect(() => {
    planuj.current = onPlan;
  }, [onPlan]);

  useEffect(() => {
    function klawisz(e: KeyboardEvent) {
      if (e.key !== "p" && e.key !== "P") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      // Tylko web (telefon ma własne drzewo)
      if (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 799px)").matches) return;
      const cel = e.target as HTMLElement | null;
      if (cel && (cel.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(cel.tagName))) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      e.preventDefault();
      setOpen(false);
      planuj.current();
    }
    document.addEventListener("keydown", klawisz);
    return () => document.removeEventListener("keydown", klawisz);
  }, []);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button className={triggerClassName}>
          <Plus size={15} aria-hidden="true" />
          Dodaj trening
          <ChevronDown size={15} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        aria-label="Dodaj trening"
        className="flex w-[320px] flex-col gap-0.5 rounded-[12px] border-input p-1.5 shadow-[0_16px_40px_rgba(16,24,40,.16)]"
      >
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
            <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
            <DropdownMenuLabel className={ETYKIETA}>Z szablonu siłowni</DropdownMenuLabel>
            <div className="flex flex-wrap gap-1.5 px-2 pb-1.5">
              {templates.map((t) => (
                <DropdownMenuItem
                  key={t.id}
                  onSelect={() => onTemplate(t.id)}
                  className="h-7 rounded-full border border-input bg-white px-2.5 py-0 text-xs font-medium text-[#3f3f46] focus:bg-[#f4f4f5]"
                >
                  {t.name}
                </DropdownMenuItem>
              ))}
            </div>
          </>
        )}
        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
        <DropdownMenuItem className={POZYCJA} onSelect={onPlan}>
          <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[#3f3f46]">
            <CalendarClock size={15} className="text-[#3f3f46]" />
          </span>
          <Opis tytul="Zaplanuj trening" opis="dzień i godzina, trafi do Kalendarza" />
          <kbd className={KBD}>P</kbd>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
