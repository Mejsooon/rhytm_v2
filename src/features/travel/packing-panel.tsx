"use client";

// Panel „Do spakowania” (CMTrip 06): rzeczy z szablonu i własne, w grupach
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { itemNote, PACK_GROUPS, TEMPLATES, type PackGroup } from "./packing";
import type { TripSideProps } from "./trip-side";
import { LINK, POLE_PANELU, Segment, SidePanel } from "./trip-ui";

const SKROTY: Record<PackGroup, string> = { Dokumenty: "Dok.", Ubrania: "Ubr.", Elektronika: "Elek.", Sprzęt: "Sprz." };

export function PackingPanel({ page, save, onEdit, highlight }: Pick<TripSideProps, "page" | "save" | "onEdit"> & { highlight: boolean }) {
  const { trip, items } = page.data;
  const [nowa, setNowa] = useState("");
  const [grupa, setGrupa] = useState<PackGroup>("Ubrania");
  const spakowane = items.filter((i) => i.done).length;
  const grupy = PACK_GROUPS.map((grp) => ({ grp, rzeczy: items.filter((i) => i.grp === grp) })).filter((g) => g.rzeczy.length);
  // Wąska kolumna ma miejsce na czwarty przycisk tylko wtedy, gdy „Sprzęt” jest na liście (szablon gór)
  const doWyboru = PACK_GROUPS.filter((g) => g !== "Sprzęt" || grupy.some((x) => x.grp === g));
  const wybrana = doWyboru.includes(grupa) ? grupa : "Ubrania";

  async function dodaj() {
    const title = nowa.trim();
    if (!title) return document.getElementById("pk-n")?.focus();
    if (items.some((i) => i.title.trim().toLowerCase() === title.toLowerCase())) return void toast(`„${title}” jest już na liście`);
    setNowa("");
    // Nieudany wpis wraca do pola, chyba że jest w nim już następny
    if (!(await save.addItem(wybrana, title))) setNowa((n) => n || title);
  }

  return (
    <SidePanel
      id="tp-pack"
      nr="06"
      title="Do spakowania"
      delay={180}
      highlight={highlight}
      right={<span className="kk">{`${spakowane}/${items.length}`}</span>}
      footer={
        <>
          <span>
            <b>{spakowane}</b> z {items.length} spakowane
          </span>
          <button type="button" className={LINK} disabled={spakowane === 0} onClick={() => void save.uncheckItems("Odznaczono listę pakowania")}>
            Odznacz wszystko
          </button>
        </>
      }
    >
      <div className="flex flex-col px-6 pt-3 pb-4">
        <div className="grid h-7 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 text-[13px] whitespace-nowrap text-[#52525b]">
          <span>
            Szablon <b className="font-medium text-[#18181b]">{trip.template ? TEMPLATES[trip.template].label : "Bez listy"}</b>
          </span>
          <span role="img" aria-label={`Spakowane ${spakowane} z ${items.length}`} className="block h-2 overflow-hidden rounded-full bg-black/[.06]">
            <i
              className="block h-full rounded-full bg-[#3f7350] transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
              style={{ width: `${items.length ? (spakowane / items.length) * 100 : 0}%` }}
            />
          </span>
        </div>
        {items.length === 0 && (
          <p className="mt-2.5 mb-0 text-[13.5px] leading-5 text-muted-foreground">
            Lista jest pusta. Dodaj pierwszą rzecz albo wybierz szablon w oknie{" "}
            <button type="button" className={cn(LINK, "ml-0 text-[13.5px]")} onClick={onEdit}>
              Edytuj wyjazd
            </button>
            .
          </p>
        )}
        {grupy.map(({ grp, rzeczy }) => (
          <div key={grp} role="group" aria-label={grp}>
            <div className="mt-2.5 flex h-6 items-center justify-between">
              <span className="kk">{grp}</span>
              <span className="kk">{`${rzeczy.filter((i) => i.done).length}/${rzeczy.length}`}</span>
            </div>
            {rzeczy.map((i) => {
              const dopisek = itemNote(i.title, trip.country);
              return (
                <label key={i.id} className="flex min-h-[30px] cursor-pointer items-center gap-2.5 border-t border-black/[.07] text-[13.5px]">
                  <Checkbox
                    checked={i.done}
                    onCheckedChange={(v) => void save.toggleItem(i.id, v === true)}
                    className="rounded-[3px] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
                  />
                  <span className={cn("min-w-0 flex-1 py-1 leading-5 break-words", i.done && "text-muted-foreground line-through")}>{i.title}</span>
                  {dopisek && <small className="flex-none font-mono text-[11px] text-muted-foreground">{dopisek}</small>}
                </label>
              );
            })}
          </div>
        ))}
        <form
          noValidate
          // Z czwartą grupą pole nazwy dostaje własny wiersz
          className={cn("mt-3 grid gap-1.5", doWyboru.length > 3 ? "grid-cols-[minmax(0,1fr)_auto] *:data-[slot=input]:col-span-2" : "grid-cols-[minmax(0,1fr)_auto_auto]")}
          onSubmit={(e) => {
            e.preventDefault();
            void dodaj();
          }}
        >
          <Input
            id="pk-n"
            autoComplete="off"
            maxLength={80}
            placeholder="Dodaj rzecz"
            aria-label="Nowa rzecz do spakowania"
            value={nowa}
            onChange={(e) => setNowa(e.target.value)}
            className={POLE_PANELU}
          />
          <Segment label="Grupa" value={wybrana} options={doWyboru.map((g) => [g, SKROTY[g]] as const)} onChange={setGrupa} className="px-2 text-[12.5px]" />
          <Button type="submit" variant="outline" size="icon-sm" aria-label="Dodaj rzecz" className="size-8 border-black/10 bg-white hover:bg-[#f4f4f5]">
            <Plus aria-hidden="true" className="size-3.5" />
          </Button>
        </form>
      </div>
    </SidePanel>
  );
}
