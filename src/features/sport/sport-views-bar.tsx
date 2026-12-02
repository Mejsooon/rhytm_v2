"use client";

// Stopka tabeli treningów (NWSport): zakładki widoków (wbudowane i zapisane), „Nowy widok”, „1–16 z 16”
import { useState } from "react";
import { Ellipsis, Plus } from "lucide-react";

import { ActionPopover, Button, MENU_ITEM, MENU_ITEM_DANGER, TextField } from "@/components/controls";
import { cn } from "@/lib/utils";

export type ViewTab = { id: string; name: string; count: number; saved: boolean };

const ZAKLADKA =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:shadow-focus aria-pressed:bg-subtle aria-pressed:text-foreground";

export function SportViewsBar({
  tabs,
  activeId,
  visible,
  total,
  onSelect,
  onSave,
  onDelete,
}: {
  tabs: ViewTab[];
  activeId: string;
  visible: number;
  total: number;
  onSelect: (id: string) => void;
  // Zwraca komunikat błędu albo null, gdy widok zapisano
  onSave: (name: string) => Promise<string | null>;
  onDelete: (id: string) => void;
}) {
  const [nowy, setNowy] = useState(false);
  const [nazwa, setNazwa] = useState("");
  const [blad, setBlad] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);

  async function zapisz() {
    const wynik = await onSave(nazwa);
    if (wynik) {
      setBlad(wynik);
      return;
    }
    setNowy(false);
    setNazwa("");
    setBlad(null);
  }

  return (
    <div className="flex flex-wrap items-center gap-1 border-t border-border px-3 py-2">
      <div role="group" aria-label="Widoki treningów" className="flex flex-wrap items-center gap-1">
        {tabs.map((t) => (
          <span key={t.id} className="inline-flex items-center">
            <button type="button" aria-pressed={t.id === activeId} className={ZAKLADKA} onClick={() => onSelect(t.id)}>
              {t.name}
              <span className="text-xs font-normal tabular-nums opacity-70">{t.count}</span>
            </button>
            {t.saved && t.id === activeId && (
              <ActionPopover
                open={menu === t.id}
                onOpenChange={(o) => setMenu(o ? t.id : null)}
                align="start"
                width={180}
                className="p-1"
                trigger={
                  <Button variant="ghost" size="xs" icon aria-label={`Menu widoku ${t.name}`}>
                    <Ellipsis size={14} aria-hidden="true" />
                  </Button>
                }
              >
                <button
                  type="button"
                  className={cn(MENU_ITEM, MENU_ITEM_DANGER)}
                  onClick={() => {
                    setMenu(null);
                    onDelete(t.id);
                  }}
                >
                  Usuń widok
                </button>
              </ActionPopover>
            )}
          </span>
        ))}
        <ActionPopover
          open={nowy}
          onOpenChange={(o) => {
            setNowy(o);
            if (!o) setBlad(null);
          }}
          align="start"
          width={260}
          ariaLabel="Nowy widok"
          trigger={
            <Button variant="ghost" size="sm">
              <Plus size={14} aria-hidden="true" />
              Nowy widok
            </Button>
          }
        >
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void zapisz();
            }}
          >
            <TextField label="Nazwa widoku" value={nazwa} onChange={(e) => setNazwa(e.target.value)} maxLength={40} error={blad ?? undefined} />
            <p className="m-0 text-xs text-muted-foreground">Zapisze obecne filtry, szukanie i sortowanie.</p>
            <Button type="submit" variant="primary" size="sm">
              Zapisz widok
            </Button>
          </form>
        </ActionPopover>
      </div>
      <span className="ml-auto text-xs text-muted-foreground tabular-nums">{total === 0 ? "0 z 0" : `1–${visible} z ${total}`}</span>
    </div>
  );
}
