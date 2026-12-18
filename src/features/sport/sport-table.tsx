"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { SquareArrowOutUpRight, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { EffortBar, BADGE, RECORD, StatusPill } from "./item-popover";
import { sessionBurn } from "./kcal";
import { formatDuration, formatKm, formatPace, plPlural, sportStatus, type SportClock, type SportItem } from "./model";
import type { SportDetails } from "./overview-model";
import { SportIcon } from "./sport-icon";
import { gymResult } from "./sport-table-model";
import { shortDay, DAYS, formatNumber } from "./week-model";

// "☐, Trening, Data, Wynik, Czas, Wysiłek, Stan", actions (values from the mockup)
const COLUMNS = ["", "Trening", "Data", "Wynik", "Czas", "Wysiłek", "Stan", ""];
const DEFAULT_WIDTHS = [40, 314, 118, 172, 86, 134, 162, 100];
const MIN_WIDTHS = [40, 170, 90, 110, 70, 100, 110, 100];
const MAX_WIDTH = 600;
const TD = "truncate border-b border-[#f4f4f5] px-3 py-2.5 align-middle";
const NUMBERS = "font-mono text-[12.5px] tabular-nums";
const CHECKBOX =
  "block border-[1.5px] bg-white shadow-none data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground";
const ICON = "size-8 p-0 text-[#52525b]";

export function SportTable({
  items,
  total,
  details,
  clock,
  recordKeys,
  selected,
  busy,
  note,
  nav,
  onSelect,
  onOpen,
  onDelete,
  onClear,
}: {
  // Shown rows and the number of all matching ones (the list has a limit)
  items: SportItem[];
  total: number;
  details: SportDetails;
  clock: SportClock;
  recordKeys: Set<string>;
  selected: Set<string>;
  busy: boolean;
  // Range in the footer: "w historii · listopad 2026" or "w całej historii"
  note: string;
  nav: ReactNode;
  onSelect: (keys: Set<string>) => void;
  onOpen: (item: SportItem) => void;
  onDelete: (items: SportItem[]) => void;
  onClear: () => void;
}) {
  const [widths, setWidths] = useState(DEFAULT_WIDTHS);
  const setWidth = (k: number, w: number) =>
    setWidths((s) => s.map((x, i) => (i === k ? Math.max(MIN_WIDTHS[k], Math.min(MAX_WIDTH, Math.round(w))) : x)));
  // Dragged edge: the column with the starting point and width
  const [dragged, setDragged] = useState<number | null>(null);
  const start = useRef({ x: 0, w: 0 });

  const selectedItems = items.filter((i) => selected.has(i.key));
  const allSelected = items.length > 0 && selectedItems.length === items.length;

  // "12,0 km · 5:51 /km", "plan 10 km", "13 serii · 4 322,5 kg", "≈ 570 kcal"
  function resultText(i: SportItem): string {
    if (i.kind === "gym") {
      const { sets, volume } = gymResult(i, details);
      return [sets, volume].filter(Boolean).join(" · ") || "—";
    }
    if (i.planned) return i.distanceKm !== null ? `plan ${formatNumber(i.distanceKm)} km` : "—";
    const kcal = i.kind === "other" ? sessionBurn(i, clock, details.profile.weightKg, []).kcal : 0;
    if (kcal > 0) return `≈ ${kcal} kcal`;
    if (i.distanceKm === null) return "—";
    const paceText = i.kind === "run" && i.distanceKm > 0 && i.durationS ? ` · ${formatPace(i.durationS / i.distanceKm)} /km` : "";
    return `${formatKm(i.distanceKm)} km${paceText}`;
  }

  return (
    <>
      {selectedItems.length > 0 && (
        <div className="flex items-center gap-2 border-b border-[#e7efe9] bg-[#f6faf7] px-4 py-2">
          <b className={cn(NUMBERS, "mr-auto font-medium")}>{plPlural(selectedItems.length, "zaznaczony", "zaznaczone", "zaznaczonych")}</b>
          <Button size="sm" variant="outline" className="border-black/10 text-[13.5px]" onClick={() => onSelect(new Set())}>
            Odznacz
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-black/10 text-[13.5px] text-[#b42318] hover:text-[#b42318]"
            disabled={busy}
            onClick={() => {
              onDelete(selectedItems);
              onSelect(new Set());
            }}
          >
            Usuń zaznaczone
          </Button>
        </div>
      )}

      {/* Header background across the whole card, also beside a narrower table */}
      <div className="overflow-x-auto [background:linear-gradient(#fafafa,#fafafa)_0_0/100%_38px_no-repeat,linear-gradient(#f0f0f2,#f0f0f2)_0_38px/100%_1px_no-repeat]">
        <table
          className={cn("table-fixed border-separate border-spacing-0 text-[13px]", dragged !== null && "cursor-col-resize select-none")}
          // The "Trening" column has no width and takes the rest of the card; its set width is the minimum of the table
          style={{ width: "100%", minWidth: widths.reduce((a, b) => a + b, 0) }}
        >
          <thead>
            <tr>
              {COLUMNS.map((name, k) => (
                <th
                  key={k}
                  scope="col"
                  style={k === 1 ? undefined : { width: widths[k] }}
                  className={cn(
                    "relative h-[39px] border-b border-[#f0f0f2] bg-[#fafafa] px-3 text-left text-xs font-medium whitespace-nowrap text-[#18181b]",
                    k === 4 && "text-right",
                    k === 0 && "pr-0",
                  )}
                >
                  {k === 0 && (
                    <Checkbox
                      aria-label="Zaznacz wszystkie widoczne"
                      className={CHECKBOX}
                      checked={allSelected || (selectedItems.length > 0 && "indeterminate")}
                      onCheckedChange={() => onSelect(new Set(allSelected ? [] : items.map((i) => i.key)))}
                    />
                  )}
                  {k === 7 ? <span className="sr-only">Akcje</span> : name}
                  {k > 0 && k < 7 && (
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      tabIndex={0}
                      aria-label={`Zmień szerokość kolumny ${name}`}
                      aria-valuenow={widths[k]}
                      aria-valuemin={MIN_WIDTHS[k]}
                      aria-valuemax={MAX_WIDTH}
                      title="Przeciągnij, żeby zmienić szerokość · dwuklik przywraca domyślną"
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        start.current = { x: e.clientX, w: widths[k] };
                        setDragged(k);
                      }}
                      onPointerMove={(e) => dragged === k && setWidth(k, start.current.w + e.clientX - start.current.x)}
                      onLostPointerCapture={() => setDragged(null)}
                      onDoubleClick={() => setWidth(k, DEFAULT_WIDTHS[k])}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                        e.preventDefault();
                        setWidth(k, widths[k] + (e.key === "ArrowRight" ? 10 : -10));
                      }}
                      className={cn(
                        "absolute top-1.5 -right-[5px] bottom-1.5 z-[2] w-2.5 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:left-1 after:w-0.5 after:rounded-[2px] after:bg-[#e4e4e7] after:transition-colors hover:after:bg-[#3f7350] focus-visible:after:bg-[#3f7350]",
                        dragged === k && "after:bg-[#3f7350]",
                      )}
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const status = sportStatus(i, clock);
              const live = status === "live";
              const isSelected = selected.has(i.key);
              const rowLabel = `${i.title}, ${shortDay(i.date)}`;
              const note = i.note?.trim();
              // The year only outside the current one (search in the whole history)
              const yearText = i.date.slice(0, 4) === clock.today.slice(0, 4) ? "" : `.${i.date.slice(2, 4)}`;
              return (
                <tr
                  key={i.key}
                  aria-selected={isSelected}
                  className={cn(
                    "group transition-colors duration-100 last:[&>td]:border-b-0 hover:bg-[#fafafa]",
                    live && "bg-[#fbfdfb] [&>td:first-child]:shadow-[inset_3px_0_0_#3f7350]",
                    isSelected && "bg-[#f6faf7] hover:bg-[#f6faf7]",
                  )}
                >
                  <td className={cn(TD, "pr-0")}>
                    <Checkbox
                      aria-label={`Zaznacz: ${rowLabel}`}
                      className={CHECKBOX}
                      checked={isSelected}
                      onCheckedChange={() => onSelect(new Set(isSelected ? [...selected].filter((k) => k !== i.key) : [...selected, i.key]))}
                    />
                  </td>
                  <td className={TD}>
                    <span className="flex min-w-0 items-center gap-2.5">
                      <SportIcon kind={i.kind} color={i.color} size={14} className="size-7" />
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-2">
                          <b className="truncate leading-5 font-medium">{i.title}</b>
                          {recordKeys.has(i.key) && <span className={cn(BADGE, RECORD, "h-5")}>rekord</span>}
                        </span>
                        {note && (
                          <span title={note} className="block truncate text-xs leading-4 text-[#52525b]">
                            {note}
                          </span>
                        )}
                      </span>
                    </span>
                  </td>
                  <td className={cn(TD, NUMBERS)}>{`${DAYS[weekdayOf(i.date)]} ${i.date.slice(8)}.${i.date.slice(5, 7)}${yearText}`}</td>
                  <td className={cn(TD, NUMBERS)} title={resultText(i)}>
                    {resultText(i)}
                  </td>
                  <td className={cn(TD, NUMBERS, "text-right")}>{status === "done" ? formatDuration(i.durationS ?? i.durationMin * 60) : "—"}</td>
                  <td className={TD}>
                    <span className="flex items-center gap-2">
                      <EffortBar value={i.difficulty} />
                      <span className="sr-only">{i.difficulty !== null ? `Wysiłek ${i.difficulty} na 10` : "Bez oceny wysiłku"}</span>
                      <span aria-hidden="true" className={cn(NUMBERS, "leading-4 text-[#52525b]")}>
                        {i.difficulty !== null ? `${i.difficulty}/10` : "—"}
                      </span>
                    </span>
                  </td>
                  <td className={TD}>
                    <StatusPill
                      item={i}
                      status={status}
                      clockFormat={details.profile.clock}
                      className={cn(live && "before:animate-pulse before:rounded-full before:bg-[#3f7350]")}
                    />
                  </td>
                  <td className={cn(TD, "text-right")}>
                    <span className="inline-flex gap-0.5 opacity-60 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                      {i.kind === "gym" && i.sessionId && status !== "missed" ? (
                        <Button asChild variant="ghost" className={ICON} title="Otwórz">
                          <Link href={`/sport/trening/${i.sessionId}`} aria-label={`Otwórz: ${rowLabel}`}>
                            <SquareArrowOutUpRight aria-hidden="true" className="size-3.5" />
                          </Link>
                        </Button>
                      ) : (
                        <Button variant="ghost" className={ICON} title="Otwórz" aria-label={`Otwórz: ${rowLabel}`} onClick={() => onOpen(i)}>
                          <SquareArrowOutUpRight aria-hidden="true" className="size-3.5" />
                        </Button>
                      )}
                      <Button variant="ghost" className={ICON} title="Usuń" aria-label={`Usuń: ${rowLabel}`} disabled={busy} onClick={() => onDelete([i])}>
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      </Button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {items.length === 0 && (
        <div className="flex flex-col items-center gap-1.5 py-7">
          <b className="text-[13px] font-semibold">Brak treningów dla tych filtrów</b>
          <span className="text-xs leading-4 text-[#52525b]">Zmień rodzaj, wyszukiwanie albo filtry.</span>
          <Button size="sm" variant="outline" className="border-black/10 text-[13.5px]" onClick={onClear}>
            Wyczyść filtry
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0f0f2] px-4 py-2.5 font-mono text-[11px] leading-4 text-[#52525b] tabular-nums">
        <span className="inline-flex items-center gap-2.5">
          <span role="status">
            {`${plPlural(total, "trening", "treningi", "treningów")} ${note}${total > items.length ? ` · pokazano ${items.length} z ${total}` : ""}`}
          </span>
          {nav}
        </span>
        <span className="inline-flex items-center gap-2.5">
          {widths.some((w, k) => w !== DEFAULT_WIDTHS[k]) && (
            <Button size="xs" variant="ghost" onClick={() => setWidths(DEFAULT_WIDTHS)}>
              Przywróć szerokości kolumn
            </Button>
          )}
          <span>Przeciągnij krawędź nagłówka, żeby zmienić szerokość kolumny.</span>
        </span>
      </div>
    </>
  );
}
