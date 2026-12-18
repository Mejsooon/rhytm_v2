"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { itemNote, PACK_GROUPS, TEMPLATES, type PackGroup } from "./packing";
import type { TripSideProps } from "./trip-side";
import { LINK, PANEL_FIELD, Segment, SidePanel } from "./trip-ui";

const SHORT_LABELS: Record<PackGroup, string> = { Dokumenty: "Dok.", Ubrania: "Ubr.", Elektronika: "Elek.", Sprzęt: "Sprz." };

export function PackingPanel({ page, save, onEdit, highlight }: Pick<TripSideProps, "page" | "save" | "onEdit"> & { highlight: boolean }) {
  const { trip, items } = page.data;
  const [newItem, setNewItem] = useState("");
  const [group, setGroup] = useState<PackGroup>("Ubrania");
  const packed = items.filter((i) => i.done).length;
  const groups = PACK_GROUPS.map((grp) => ({ grp, items: items.filter((i) => i.grp === grp) })).filter((g) => g.items.length);
  // The narrow column fits a fourth button only when "Sprzęt" is on the list (the mountain template)
  const groupOptions = PACK_GROUPS.filter((g) => g !== "Sprzęt" || groups.some((x) => x.grp === g));
  const selected = groupOptions.includes(group) ? group : "Ubrania";

  async function add() {
    const title = newItem.trim();
    if (!title) return document.getElementById("pk-n")?.focus();
    if (items.some((i) => i.title.trim().toLowerCase() === title.toLowerCase())) return void toast(`„${title}” jest już na liście`);
    setNewItem("");
    // A failed entry returns to the field, unless it already holds the next one
    if (!(await save.addItem(selected, title))) setNewItem((n) => n || title);
  }

  return (
    <SidePanel
      id="tp-pack"
      number="06"
      title="Do spakowania"
      delay={180}
      highlight={highlight}
      right={<span className="kk">{`${packed}/${items.length}`}</span>}
      footer={
        <>
          <span>
            <b>{packed}</b> z {items.length} spakowane
          </span>
          <button type="button" className={LINK} disabled={packed === 0} onClick={() => void save.uncheckItems("Odznaczono listę pakowania")}>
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
          <span role="img" aria-label={`Spakowane ${packed} z ${items.length}`} className="block h-2 overflow-hidden rounded-full bg-black/[.06]">
            <i
              className="block h-full rounded-full bg-[#3f7350] transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
              style={{ width: `${items.length ? (packed / items.length) * 100 : 0}%` }}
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
        {groups.map(({ grp, items }) => (
          <div key={grp} role="group" aria-label={grp}>
            <div className="mt-2.5 flex h-6 items-center justify-between">
              <span className="kk">{grp}</span>
              <span className="kk">{`${items.filter((i) => i.done).length}/${items.length}`}</span>
            </div>
            {items.map((i) => {
              const note = itemNote(i.title, trip.country);
              return (
                <label key={i.id} className="flex min-h-[30px] cursor-pointer items-center gap-2.5 border-t border-black/[.07] text-[13.5px]">
                  <Checkbox
                    checked={i.done}
                    onCheckedChange={(v) => void save.toggleItem(i.id, v === true)}
                    className="rounded-[3px] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
                  />
                  <span className={cn("min-w-0 flex-1 py-1 leading-5 break-words", i.done && "text-muted-foreground line-through")}>{i.title}</span>
                  {note && <small className="flex-none font-mono text-[11px] text-muted-foreground">{note}</small>}
                </label>
              );
            })}
          </div>
        ))}
        <form
          noValidate
          // With a fourth group the name field gets its own row
          className={cn("mt-3 grid gap-1.5", groupOptions.length > 3 ? "grid-cols-[minmax(0,1fr)_auto] *:data-[slot=input]:col-span-2" : "grid-cols-[minmax(0,1fr)_auto_auto]")}
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Input
            id="pk-n"
            autoComplete="off"
            maxLength={80}
            placeholder="Dodaj rzecz"
            aria-label="Nowa rzecz do spakowania"
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            className={PANEL_FIELD}
          />
          <Segment label="Grupa" value={selected} options={groupOptions.map((g) => [g, SHORT_LABELS[g]] as const)} onChange={setGroup} className="px-2 text-[12.5px]" />
          <Button type="submit" variant="outline" size="icon-sm" aria-label="Dodaj rzecz" className="size-8 border-black/10 bg-white hover:bg-[#f4f4f5]">
            <Plus aria-hidden="true" className="size-3.5" />
          </Button>
        </form>
      </div>
    </SidePanel>
  );
}
