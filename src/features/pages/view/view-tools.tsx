"use client";

// Sortowanie i ustawienia widoku w pasku bazy (CMDatabase, CMPageViewSet)
import { useLayoutEffect, useState } from "react";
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
import { Chips, FLD, LBL, POLE } from "./column-new";
import { downloadCsv } from "./download-csv";
import { GroupColumn, GroupSettings } from "./group-settings";
import { KK, MENU, MENU_OKNO, NARZEDZIE, OKIENKO, POZYCJA, Sliders, SUWAK, TypeIcon } from "./parts";
import { KAFEL, ViewIconButton } from "./view-tabs";

export function SortButton({ store }: { store: DatabaseStore }) {
  const { fields, settings } = store;
  const [otwarte, setOtwarte] = useState(false);
  useLayoutEffect(() => () => setOtwarte(false), []);
  const [klucz] = settings.sort;
  return (
    <DropdownMenu open={otwarte} onOpenChange={setOtwarte}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Sortowanie" title="Sortowanie" className={cn(NARZEDZIE, klucz && "text-[#2f6b45]!")}>
          <ArrowDownUp aria-hidden="true" className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={MENU_OKNO}>
        <DropdownMenuLabel className={cn(KK, "px-2 py-1 text-[11px] leading-5 font-normal")}>Sortuj według</DropdownMenuLabel>
        {fields.map((f) => {
          const dir = klucz?.field_id === f.id ? klucz.dir : null;
          return (
            <DropdownMenuItem
              key={f.id}
              role="menuitemradio"
              aria-checked={dir !== null}
              className={MENU}
              // Drugi klik odwraca kierunek, więc menu zostaje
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
        {klucz && (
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
  const widok = settings.views.find((v) => v.id === settings.active_view_id)!;
  const uklad = activeLayout(settings, fields);
  const grupy = uklad === "calendar" ? fields.filter((f) => f.type === "date") : uklad === "board" ? fields.filter((f) => f.type === "select" || f.type === "status") : [];
  const { hidden_field_ids: ukryte } = settings;
  // Grupowanie ma w tym samym okienku własne strony; po powrocie fokus wraca na jego wiersz
  const [strona, setStrona] = useState<"start" | "powrot" | "grupy" | "kolumna">("start");
  const zmienOtwarcie = (o: boolean) => {
    setStrona("start");
    onOpenChange(o);
  };

  return (
    <Popover open={open} onOpenChange={zmienOtwarcie}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Ustawienia widoku" title="Ustawienia widoku" className={NARZEDZIE}>
          <Sliders />
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label="Ustawienia widoku" align="end" sideOffset={6} collisionPadding={8} className={cn(OKIENKO, "flex w-[332px] flex-col gap-3 p-4")}>
        {strona === "kolumna" ? (
          <GroupColumn store={store} grouped={grouped} onBack={() => setStrona(grouped ? "grupy" : "powrot")} onDone={(jest) => setStrona(jest ? "grupy" : "powrot")} />
        ) : strona === "grupy" && grouped ? (
          <GroupSettings store={store} grouped={grouped} onColumn={() => setStrona("kolumna")} onBack={() => setStrona("powrot")} />
        ) : (
          <>
            <div className={FLD}>
              <span className={LBL}>Widok</span>
              <div className="flex gap-1.5">
                <ViewIconButton store={store} view={widok} alignOffset={-57} sideOffset={6} />
                {/* Nazwa nadana od układu zmienia się razem z nim, więc pole czyta ją wtedy od nowa */}
                <NazwaWidoku key={`${widok.id} ${widok.layout}`} start={widok.name} onChange={(nazwa) => store.setSettings(renameView(settings, widok.id, nazwa))} />
              </div>
            </div>
            <div role="radiogroup" aria-label="Układ" className="grid grid-cols-3 gap-1.5">
              {LAYOUTS.map((l) => (
                <button key={l} type="button" role="radio" aria-checked={settings.layout === l} onClick={() => settings.layout !== l && onLayout(l)} className={KAFEL}>
                  <Drawing name={l} size={16} />
                  {VIEW_NAMES[l]}
                </button>
              ))}
            </div>
            {grupy.length > 0 && (
              <div className={FLD}>
                <span className={LBL}>{uklad === "calendar" ? "Kolumna z datą" : "Grupuj według"}</span>
                <Chips
                  label={uklad === "calendar" ? "Kolumna z datą" : "Grupuj według"}
                  value={(uklad === "calendar" ? dateField(fields, settings) : boardField(fields, settings))?.id ?? ""}
                  options={grupy.map((f) => ({ id: f.id, label: f.name }))}
                  onChange={(id) => store.setSettings(uklad === "calendar" ? { date_field: id } : { group_by: id })}
                />
              </div>
            )}
            {uklad === "table" && (
              <button type="button" autoFocus={strona === "powrot"} onClick={() => setStrona(grouped ? "grupy" : "kolumna")} className={cn(POZYCJA, "-mx-2 w-auto")}>
                Grupowanie
                <span className="ml-auto min-w-0 truncate text-[#6b6b73]">{grouped?.field.name ?? "brak"}</span>
                <ChevronRight aria-hidden="true" className="size-3.5 flex-none text-[#8a8a86]" />
              </button>
            )}
            <button type="button" role="switch" aria-checked={!settings.hide_title} onClick={() => store.setSettings({ hide_title: !settings.hide_title })} className={cn(POZYCJA, "group -mx-2 w-auto")}>
              Pokaż tytuł bazy
              <span aria-hidden="true" className={SUWAK} />
            </button>
            {fields.length > 1 && (
              <div className={FLD}>
                <span className={LBL}>Widoczne kolumny</span>
                <div className="-mx-2 flex flex-col">
                  {fields
                    .filter((f) => !f.isTitle)
                    .map((f) => {
                      const widoczna = !ukryte.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          role="switch"
                          aria-checked={widoczna}
                          onClick={() => store.setSettings({ hidden_field_ids: widoczna ? [...ukryte, f.id] : ukryte.filter((x) => x !== f.id) })}
                          className={cn(POZYCJA, "group")}
                        >
                          <TypeIcon type={f.type} className="text-[#6b6b73]" />
                          <span className="min-w-0 truncate">{f.name}</span>
                          <span aria-hidden="true" className={SUWAK} />
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
            <div className="-mx-2 -mb-1.5 border-t border-black/[.07] pt-1.5">
              <button
                type="button"
                className={POZYCJA}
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
                className={POZYCJA}
                onClick={() => {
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

// Zapis przy każdym znaku; puste pole zostawia starą nazwę
function NazwaWidoku({ start, onChange }: { start: string; onChange: (nazwa: string) => void }) {
  const [nazwa, setNazwa] = useState(start);
  return (
    <Input
      aria-label="Nazwa bieżącego widoku"
      maxLength={40}
      value={nazwa}
      onChange={(e) => {
        setNazwa(e.target.value);
        onChange(e.target.value);
      }}
      className={POLE}
    />
  );
}
