"use client";

import type { Dispatch, SetStateAction } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { useHeadingPanelClose } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { itemNote, PACK_GROUPS, TEMPLATES, type PackGroup } from "./packing";
import type { TripSideProps } from "./trip-side";
import { LINK, PANEL_FIELD, Segment } from "./trip-ui";

const SHORT_LABELS: Record<PackGroup, string> = { Dokumenty: "Dok.", Ubrania: "Ubr.", Elektronika: "Elek.", Sprzęt: "Sprz." };

export type NewItem = { title: string; group: PackGroup };

// The typed item lives above the block, which unmounts when it closes, also before the server answers
type Props = Pick<TripSideProps, "page" | "save" | "onEdit"> & { newItem: NewItem; setNewItem: Dispatch<SetStateAction<NewItem>> };

export function PackingPanel({ page, save, onEdit, newItem, setNewItem }: Props) {
  const { trip, items } = page.data;
  const close = useHeadingPanelClose();
  const setTitle = (title: string) => setNewItem((n) => ({ ...n, title }));
  const packed = items.filter((i) => i.done).length;
  const groups = PACK_GROUPS.map((grp) => ({ grp, items: items.filter((i) => i.grp === grp) })).filter((g) => g.items.length);
  // The narrow block fits a fourth button only when "Sprzęt" is on the list (the mountain template)
  const groupOptions = PACK_GROUPS.filter((g) => g !== "Sprzęt" || groups.some((x) => x.grp === g));
  const selected = groupOptions.includes(newItem.group) ? newItem.group : "Ubrania";

  async function add() {
    const title = newItem.title.trim();
    if (!title) return document.getElementById("pk-n")?.focus();
    if (items.some((i) => i.title.trim().toLowerCase() === title.toLowerCase())) return void toast(`„${title}” jest już na liście`);
    setTitle("");
    // A failed entry returns to the field, unless it already holds the next one
    if (!(await save.addItem(selected, title))) setNewItem((n) => (n.title ? n : { ...n, title }));
  }

  return (
      <div className="flex max-h-[min(600px,70vh)] flex-col overflow-y-auto px-5 pt-3 pb-5">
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
            <button type="button" className={cn(LINK, "ml-0 text-[13.5px]")} onClick={() => (close(), onEdit())}>
              Edytuj wyjazd
            </button>
            .
          </p>
        )}
        {groups.map(({ grp, items }) => (
          <div key={grp} role="group" aria-label={grp}>
            <div className="mt-2.5 flex h-6 items-center justify-between">
              <span className="kk-12">{grp}</span>
              <span className="kk-12">{`${items.filter((i) => i.done).length}/${items.length}`}</span>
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
                  {note && <small className="flex-none font-mono text-xs text-muted-foreground">{note}</small>}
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
            value={newItem.title}
            onChange={(e) => setTitle(e.target.value)}
            className={PANEL_FIELD}
          />
          <Segment label="Grupa" value={selected} options={groupOptions.map((g) => [g, SHORT_LABELS[g]] as const)} onChange={(group) => setNewItem((n) => ({ ...n, group }))} className="px-2 text-[12.5px]" />
          <Button type="submit" variant="outline" size="icon-sm" aria-label="Dodaj rzecz" className="size-8 border-black/10 bg-white hover:bg-[#f4f4f5]">
            <Plus aria-hidden="true" className="size-3.5" />
          </Button>
        </form>
      </div>
  );
}
