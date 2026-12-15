"use client";

import * as React from "react";
import { EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { activeLayout } from "../page-model";
import type { PageStore } from "../use-page-store";
import { filterButtonId } from "./filter-button";
import { TypeIcon } from "./parts";

const POZYCJA = "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 text-left outline-none hover:bg-black/[.04] focus-visible:ring-[3px] focus-visible:ring-ring/50";

// „Ukryte: N” nad tabelą (CMPageViews): kolumna wraca na swoje miejsce. Karty i Tablica nie mają kolumn do ukrycia.
export function HiddenColumns({ store }: { store: PageStore }) {
  const { fields, settings } = store;
  const [open, setOpen] = React.useState(false);
  const wszystkieRef = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => () => setOpen(false), []);

  const ukryte = fields.filter((f) => !f.isTitle && settings.hidden_field_ids.includes(f.id));
  if (!ukryte.length || activeLayout(settings, fields) !== "table") return null;

  const pokaz = (ids: string[]) => {
    const zostaje = ukryte.map((f) => f.id).filter((id) => !ids.includes(id));
    store.setSettings({ hidden_field_ids: zostaje });
    // Kliknięta pozycja znika, a z ostatnią cały przycisk
    if (zostaje.length) return wszystkieRef.current?.focus();
    setOpen(false);
    document.getElementById(filterButtonId(store))?.focus();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" className="h-9 gap-1.5 rounded-[6px] px-3 text-[13.5px] has-[>svg]:px-3">
          <EyeOff aria-hidden="true" className="size-3.5" />
          Ukryte: {ukryte.length}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Ukryte kolumny" align="end" sideOffset={6} className="max-h-(--radix-popover-content-available-height) w-[248px] overflow-y-auto rounded-[10px] border-black/[.07] p-1.5 text-[13.5px]">
        {ukryte.map((f) => (
          <button key={f.id} type="button" aria-label={`Pokaż kolumnę: ${f.name}`} onClick={() => pokaz([f.id])} className={POZYCJA}>
            <TypeIcon type={f.type} className="text-[#6b6b73]" />
            <span className="min-w-0 truncate">{f.name}</span>
            <span className="ml-auto text-[13px] font-medium text-[#2f5239]">Pokaż</span>
          </button>
        ))}
        <div className="my-1.5 h-px bg-black/[.07]" />
        <button ref={wszystkieRef} type="button" onClick={() => pokaz(ukryte.map((f) => f.id))} className={POZYCJA}>
          Pokaż wszystkie
        </button>
      </PopoverContent>
    </Popover>
  );
}
