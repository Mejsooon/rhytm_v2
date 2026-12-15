"use client";

// Okienko opcji Wyboru i Statusu w komórce (CMPage .opm): szukanie, wybór, nowa opcja i czyszczenie
import { createContext, use, useState, type KeyboardEvent, type RefObject } from "react";
import { Check } from "lucide-react";

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { optionColor, type PageField, type PageRow } from "../page-model";
import type { PageStore } from "../use-page-store";
import { KK } from "./page-masthead";
import { OptionPill } from "./parts";

// Świeży stan dla okienka otwartego w wierszu: sam wiersz renderuje się tylko po własnej zmianie (memo w page-grid)
export const StoreContext = createContext<PageStore | null>(null);

const POZYCJA = "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-1.5 py-1 text-left outline-none";

// anchor: plakietka, pod którą stoi okienko; po zamknięciu wraca na nią fokus
export function OptionMenu({ row, field, anchor, onClose }: { row: PageRow; field: PageField; anchor: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const store = use(StoreContext)!;
  const [szukane, setSzukane] = useState("");
  const status = field.type === "status";
  const opcje = field.config.options ?? [];
  const tekst = szukane.trim();
  const male = tekst.toLowerCase();
  const pasujace = opcje.filter((o) => !male || o.label.toLowerCase().includes(male));
  const taSama = opcje.find((o) => o.label.trim().toLowerCase() === male);
  const wybrana = row.values[field.id];
  const moznaUtworzyc = tekst !== "" && !taSama;
  const ile = new Map<unknown, number>();
  for (const r of store.rows) ile.set(r.values[field.id], (ile.get(r.values[field.id]) ?? 0) + 1);

  const wybierz = (id: string | null) => {
    onClose();
    void store.setCell(row.id, field.id, id);
  };
  const utworz = () => {
    onClose();
    void store.createOption(field.id, tekst, [row.id]);
  };
  // Strzałki przechodzą między polem i pozycjami
  const strzalki = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const pola = [...e.currentTarget.querySelectorAll<HTMLElement>("input,button")];
    pola[(pola.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1) + pola.length) % pola.length]?.focus();
  };

  return (
    <Popover open onOpenChange={(o) => !o && onClose()}>
      <PopoverAnchor virtualRef={anchor as RefObject<HTMLButtonElement>} />
      <PopoverContent
        align="start"
        alignOffset={-4}
        sideOffset={6}
        aria-label={`Opcje: ${field.name}`}
        onKeyDown={strzalki}
        // Klik w plakietkę zamyka okienko sam
        onInteractOutside={(e) => anchor.current?.contains(e.target as Node) && e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (document.activeElement === document.body) anchor.current?.focus();
        }}
        className="flex w-[260px] flex-col rounded-[8px] border-black/[.07] p-1.5"
      >
        <input
          value={szukane}
          onChange={(e) => setSzukane(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const trafiona = taSama ?? (pasujace.length === 1 ? pasujace[0] : undefined);
            if (trafiona) wybierz(trafiona.id);
            else if (moznaUtworzyc) utworz();
          }}
          maxLength={60}
          placeholder={status ? "Szukaj albo utwórz status…" : "Szukaj albo utwórz opcję…"}
          aria-label={status ? "Szukaj albo utwórz status" : "Szukaj albo utwórz opcję"}
          className="-mx-0.5 -mt-0.5 mb-1 h-[34px] rounded-t-[6px] border-0 border-b border-black/[.07] bg-transparent px-2 text-[13.5px] text-[#18181b] outline-none placeholder:text-[#6b6b73]"
        />
        <span className={cn(KK, "px-1.5 pt-1.5 pb-1")}>{`${status ? "Status" : "Opcje"} · ${opcje.length}`}</span>
        <div role="listbox" aria-label={field.name} className="flex max-h-[220px] flex-col overflow-auto">
          {pasujace.map((o) => (
            <button key={o.id} type="button" role="option" aria-selected={o.id === wybrana} onClick={() => wybierz(o.id)} className={cn(POZYCJA, "flex-none hover:bg-black/[.04] focus-visible:bg-black/[.04]")}>
              <OptionPill option={o} />
              <span className="ml-auto font-mono text-[11px] text-[#6b6b73]">{ile.get(o.id) ?? 0}</span>
              {o.id === wybrana && <Check aria-hidden="true" strokeWidth={2.5} className="size-[13px] flex-none" />}
            </button>
          ))}
        </div>
        {tekst !== "" && !pasujace.length && <span className="px-1.5 py-2 text-[12px] text-[#6b6b73]">Brak pasujących opcji</span>}
        {moznaUtworzyc && (
          <button type="button" onClick={utworz} className={cn(POZYCJA, "mt-1 rounded-t-none border-t border-black/[.07] text-[13px] text-[#52525b] hover:bg-[#f6faf7] hover:text-[#18181b] focus-visible:bg-[#f6faf7]")}>
            <span className="flex-none">+ Utwórz</span>
            <OptionPill option={{ id: "", label: tekst, color: optionColor(status ? "status" : "select", opcje.length) }} />
          </button>
        )}
        {!!wybrana && (
          <div className="mt-1 border-t border-black/[.07] pt-1">
            <button type="button" onClick={() => wybierz(null)} className={cn(POZYCJA, "text-[13px] text-[#6b6b73] hover:bg-[#f4f4f5] hover:text-[#b42318] focus-visible:bg-[#f4f4f5]")}>
              Wyczyść wartość
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
