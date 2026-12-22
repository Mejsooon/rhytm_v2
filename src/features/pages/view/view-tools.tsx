"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowDownUp, ArrowUpFromLine, ChevronRight } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { Drawing } from "../editor/block-icon";
import type { GroupedRows } from "../group-model";
import { usePageContext } from "../page-context";
import { activeLayout, boardField, dateField, exportCsv, LAYOUTS, renameView, VIEW_NAMES, type PageTree, type ViewLayout } from "../page-model";
import { Chips, FLD, LBL, INPUT } from "./column-new";
import { downloadCsv } from "./download-csv";
import { GroupColumn, GroupSettings } from "./group-settings";
import { KK, MENU, MENU_PANEL, TOOL, POPOVER, MENU_ITEM, Sliders, SWITCH, TypeIcon } from "./parts";
import { TILE, ViewIconButton } from "./view-tabs";

export function SortButton({ store }: { store: DatabaseStore }) {
  const { fields, settings } = store;
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  const [key] = settings.sort;
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Sortowanie" title="Sortowanie" className={cn(TOOL, key && "text-[#2f6b45]!")}>
          <ArrowDownUp aria-hidden="true" className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={MENU_PANEL}>
        <DropdownMenuLabel className={cn(KK, "px-2 py-1 text-xs leading-5 font-normal")}>Sortuj według</DropdownMenuLabel>
        {fields.map((f) => {
          const dir = key?.field_id === f.id ? key.dir : null;
          return (
            <DropdownMenuItem
              key={f.id}
              role="menuitemradio"
              aria-checked={dir !== null}
              className={MENU}
              // A second click reverses the direction, so the menu stays
              onSelect={(e) => {
                e.preventDefault();
                store.setSettings({ sort: [{ field_id: f.id, dir: dir === "asc" ? "desc" : "asc" }] });
              }}
            >
              <TypeIcon type={f.type} />
              <span className="min-w-0 truncate">{f.name}</span>
              {dir && <span className="ml-auto flex-none text-[13px] font-medium text-[#2f5239]">{dir === "asc" ? "↑ rosnąco" : "↓ malejąco"}</span>}
            </DropdownMenuItem>
          );
        })}
        {key && (
          <>
            <DropdownMenuSeparator className="mx-0 my-1.5 bg-black/[.07]" />
            <DropdownMenuItem className={MENU} onSelect={() => store.setSettings({ sort: [] })}>
              Bez sortowania
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ViewSettings({
  store,
  tree,
  grouped,
  open,
  onOpenChange,
  onLayout,
  onImport,
}: {
  store: DatabaseStore;
  tree: PageTree;
  grouped: GroupedRows | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLayout: (layout: ViewLayout) => void;
  onImport: () => void;
}) {
  const { fields, rows, settings } = store;
  const ctx = usePageContext();
  const menuButton = useRef<HTMLButtonElement>(null);
  const view = settings.views.find((v) => v.id === settings.active_view_id)!;
  const layout = activeLayout(settings, fields);
  const groupable = layout === "calendar" ? fields.filter((f) => f.type === "date") : layout === "board" ? fields.filter((f) => f.type === "select" || f.type === "status") : [];
  const { hidden_field_ids: hiddenIds } = settings;
  // Grouping has its own pages in the same popover; after returning focus goes back to its row
  const [page, setPage] = useState<"start" | "back" | "groups" | "column">("start");
  const changeOpen = (o: boolean) => {
    setPage("start");
    onOpenChange(o);
  };

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <button ref={menuButton} type="button" aria-label="Ustawienia widoku" title="Ustawienia widoku" className={TOOL}>
          <Sliders />
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label="Ustawienia widoku" align="end" sideOffset={6} collisionPadding={8} className={cn(POPOVER, "flex w-[332px] flex-col gap-3 p-4")}>
        {page === "column" ? (
          <GroupColumn store={store} grouped={grouped} onBack={() => setPage(grouped ? "groups" : "back")} onDone={(hasGrouping) => setPage(hasGrouping ? "groups" : "back")} />
        ) : page === "groups" && grouped ? (
          <GroupSettings store={store} grouped={grouped} onColumn={() => setPage("column")} onBack={() => setPage("back")} />
        ) : (
          <>
            <div className={FLD}>
              <span className={LBL}>Widok</span>
              <div className="flex gap-1.5">
                <ViewIconButton store={store} view={view} alignOffset={-57} sideOffset={6} />
                {/* A name taken from the layout changes with it, so the field then reads it again */}
                <ViewName key={`${view.id} ${view.layout}`} start={view.name} onChange={(name) => store.setSettings(renameView(settings, view.id, name))} />
              </div>
            </div>
            <div role="radiogroup" aria-label="Układ" className="grid grid-cols-3 gap-1.5">
              {LAYOUTS.map((l) => (
                <button key={l} type="button" role="radio" aria-checked={settings.layout === l} onClick={() => settings.layout !== l && onLayout(l)} className={TILE}>
                  <Drawing name={l} size={16} />
                  {VIEW_NAMES[l]}
                </button>
              ))}
            </div>
            {groupable.length > 0 && (
              <div className={FLD}>
                <span className={LBL}>{layout === "calendar" ? "Kolumna z datą" : "Grupuj według"}</span>
                <Chips
                  label={layout === "calendar" ? "Kolumna z datą" : "Grupuj według"}
                  value={(layout === "calendar" ? dateField(fields, settings) : boardField(fields, settings))?.id ?? ""}
                  options={groupable.map((f) => ({ id: f.id, label: f.name }))}
                  onChange={(id) => store.setSettings(layout === "calendar" ? { date_field: id } : { group_by: id })}
                />
              </div>
            )}
            {layout === "table" && (
              <button type="button" autoFocus={page === "back"} onClick={() => setPage(grouped ? "groups" : "column")} className={cn(MENU_ITEM, "-mx-2 w-auto")}>
                Grupowanie
                <span className="ml-auto min-w-0 truncate text-[#6b6b73]">{grouped?.field.name ?? "brak"}</span>
                <ChevronRight aria-hidden="true" className="size-3.5 flex-none text-[#8a8a86]" />
              </button>
            )}
            <button type="button" role="switch" aria-checked={!settings.hide_title} onClick={() => store.setSettings({ hide_title: !settings.hide_title })} className={cn(MENU_ITEM, "group -mx-2 w-auto")}>
              Pokaż tytuł bazy
              <span aria-hidden="true" className={SWITCH} />
            </button>
            {fields.length > 1 && (
              <div className={FLD}>
                <span className={LBL}>Widoczne kolumny</span>
                <div className="-mx-2 flex flex-col">
                  {fields
                    .filter((f) => !f.isTitle)
                    .map((f) => {
                      const isVisible = !hiddenIds.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          role="switch"
                          aria-checked={isVisible}
                          onClick={() => store.setSettings({ hidden_field_ids: isVisible ? [...hiddenIds, f.id] : hiddenIds.filter((x) => x !== f.id) })}
                          className={cn(MENU_ITEM, "group")}
                        >
                          <TypeIcon type={f.type} className="text-[#6b6b73]" />
                          <span className="min-w-0 truncate">{f.name}</span>
                          <span aria-hidden="true" className={SWITCH} />
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
            <div className="-mx-2 -mb-1.5 border-t border-black/[.07] pt-1.5">
              <button
                type="button"
                className={MENU_ITEM}
                onClick={() => {
                  onOpenChange(false);
                  downloadCsv(exportCsv(store.title || ctx.doc.get().page.title || "Baza danych", fields, rows, tree.narrowed ? tree.order : null));
                }}
              >
                <ArrowDownToLine aria-hidden="true" className="size-4 text-[#6b6b73]" />
                Eksportuj CSV
              </button>
              <button
                type="button"
                className={MENU_ITEM}
                onClick={() => {
                  // The item disappears with the menu, so the dialog returns focus to this button
                  menuButton.current?.focus();
                  onOpenChange(false);
                  onImport();
                }}
              >
                <ArrowUpFromLine aria-hidden="true" className="size-4 text-[#6b6b73]" />
                Importuj z CSV…
              </button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

// Saves with every character; an empty field keeps the old name
function ViewName({ start, onChange }: { start: string; onChange: (name: string) => void }) {
  const [name, setName] = useState(start);
  return (
    <Input
      aria-label="Nazwa bieżącego widoku"
      maxLength={40}
      value={name}
      onChange={(e) => {
        setName(e.target.value);
        onChange(e.target.value);
      }}
      className={INPUT}
    />
  );
}
