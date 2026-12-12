"use client";

// Tabela treningów (NWSport): zaznaczanie, status, dystans / objętość, tempo / serie, czas, wysiłek, notatka
import { CalendarClock, Play, SkipForward, SquareArrowOutUpRight, Trash2 } from "lucide-react";

import { Button, Checkbox } from "@/components/controls";
import { cn } from "@/lib/utils";
import type { SportClock, SportItem } from "./model";
import type { Dane } from "./overview-model";
import { dzienKrotko, KindIcon, StatusPill } from "./sport-cards";
import { tableCells, wPlanie } from "./sport-table-model";

const KOLUMNY = ["Trening", "Status", "Data", "Dystans / objętość", "Tempo / serie", "Czas", "Wysiłek", "Notatka"];
const PRAWE = new Set(["Dystans / objętość", "Tempo / serie", "Czas"]);
const KOMORKA = "px-3 py-2.5 align-middle";
const PRZYCISK_WIERSZA = "size-7 min-w-0 p-0";

export function SportTable({
  items,
  dane,
  clock,
  recordKeys,
  selected,
  busy = false,
  onToggle,
  onToggleAll,
  onOpen,
  onStart,
  onReschedule,
  onSkip,
  onDelete,
}: {
  items: SportItem[];
  dane: Dane;
  clock: SportClock;
  recordKeys: Set<string>;
  selected: Set<string>;
  // Zapis zmiany w toku: akcje wierszy zablokowane
  busy?: boolean;
  onToggle: (key: string) => void;
  onToggleAll: (on: boolean) => void;
  onOpen: (i: SportItem) => void;
  onStart: (i: SportItem) => void;
  onReschedule: (i: SportItem) => void;
  onSkip: (i: SportItem) => void;
  onDelete: (i: SportItem) => void;
}) {
  const wszystkie = items.length > 0 && items.every((i) => selected.has(i.key));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-[13px] font-medium text-muted-foreground">
            <th className="h-[42px] w-10 bg-subtle px-3 py-2.5">
              <Checkbox ariaLabel="Zaznacz wszystkie widoczne treningi" checked={wszystkie} onChange={onToggleAll} />
            </th>
            {KOLUMNY.map((k) => (
              <th key={k} className={cn("h-[42px] bg-subtle px-3 py-2.5 font-medium", PRAWE.has(k) && "text-right")}>
                {k}
              </th>
            ))}
            <th className="h-[42px] w-[110px] bg-subtle px-3 py-2.5">
              <span className="sr-only">Akcje</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => {
            const c = tableCells(i, dane, clock);
            const plan = c.status === "planned";
            const wToku = c.status === "live";
            // Rozpoczętego treningu serwer nie pozwala pominąć ani przenieść
            const doZrobienia = wPlanie(i, clock) && !i.startedAt;
            return (
              <tr
                key={i.key}
                aria-selected={selected.has(i.key)}
                className={cn(
                  "group border-b border-border last:border-b-0 hover:bg-[#fafafa] aria-selected:bg-[#f7faf8]",
                  plan && "[&>td:first-child]:shadow-[inset_3px_0_0_#a7c4ae]",
                  wToku && "[&>td:first-child]:shadow-[inset_3px_0_0_#1d4ed8]",
                )}
              >
                <td className={KOMORKA}>
                  <Checkbox
                    ariaLabel={`Zaznacz trening ${i.title} ${dzienKrotko(i.date)}`}
                    checked={selected.has(i.key)}
                    onChange={() => onToggle(i.key)}
                  />
                </td>
                <td className={KOMORKA}>
                  <span className="inline-flex items-center gap-2">
                    <KindIcon kind={i.kind} />
                    <button
                      type="button"
                      onClick={() => onOpen(i)}
                      className="cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-foreground underline decoration-border-strong underline-offset-[3px] outline-none hover:decoration-foreground focus-visible:shadow-focus"
                    >
                      {i.title}
                    </button>
                    {recordKeys.has(i.key) && (
                      <span className="inline-flex h-5 items-center gap-[5px] rounded-md bg-[#fef3c7] px-[7px] text-xs font-medium text-[#713f12] before:size-1.5 before:rounded-full before:bg-current before:content-['']">
                        rekord
                      </span>
                    )}
                  </span>
                </td>
                <td className={KOMORKA}>
                  <StatusPill item={i} clock={clock} />
                </td>
                <td className={cn(KOMORKA, "whitespace-nowrap tabular-nums")}>{dzienKrotko(i.date)}.</td>
                <td className={cn(KOMORKA, "text-right tabular-nums")}>{c.dist}</td>
                <td className={cn(KOMORKA, "text-right tabular-nums")}>{c.pace}</td>
                <td className={cn(KOMORKA, "text-right tabular-nums")}>{c.time}</td>
                <td className={KOMORKA}>
                  <span className="inline-flex items-center gap-2.5">
                    <span aria-hidden="true" className="block h-1.5 w-16 overflow-hidden rounded-full bg-subtle">
                      <span className="block h-full rounded-full bg-[#6b9a78]" style={{ width: `${(c.effort ?? 0) * 10}%` }} />
                    </span>
                    <span className="min-w-9 text-muted-foreground tabular-nums">{c.effort !== null ? `${c.effort}/10` : "—"}</span>
                  </span>
                </td>
                <td className={cn(KOMORKA, "max-w-[240px] truncate text-muted-foreground")} title={c.note === "—" ? undefined : c.note}>
                  {c.note}
                </td>
                <td className={cn(KOMORKA, "whitespace-nowrap")}>
                  <span className="inline-flex justify-end gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                    {doZrobienia && (
                      <>
                        <Button variant="ghost" size="xs" icon className={PRZYCISK_WIERSZA} aria-label={`Rozpocznij: ${i.title}`} disabled={busy} onClick={() => onStart(i)}>
                          <Play size={14} aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" size="xs" icon className={PRZYCISK_WIERSZA} aria-label={`Zmień termin: ${i.title}`} disabled={busy} onClick={() => onReschedule(i)}>
                          <CalendarClock size={14} aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" size="xs" icon className={PRZYCISK_WIERSZA} aria-label={`Pomiń: ${i.title}`} disabled={busy} onClick={() => onSkip(i)}>
                          <SkipForward size={14} aria-hidden="true" />
                        </Button>
                      </>
                    )}
                    {c.status === "done" && (
                      <Button variant="ghost" size="xs" icon className={PRZYCISK_WIERSZA} aria-label={`Otwórz: ${i.title}`} onClick={() => onOpen(i)}>
                        <SquareArrowOutUpRight size={14} aria-hidden="true" />
                      </Button>
                    )}
                    {i.sessionId !== null && (
                      <Button variant="ghost" size="xs" icon className={cn(PRZYCISK_WIERSZA, "hover:bg-destructive-soft hover:text-destructive-foreground")} aria-label={`Usuń: ${i.title}`} disabled={busy} onClick={() => onDelete(i)}>
                        <Trash2 size={14} aria-hidden="true" />
                      </Button>
                    )}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {items.length === 0 && (
        <p className="m-0 px-6 py-10 text-center text-sm text-muted-foreground">Brak treningów dla tych ustawień. Zmień filtry albo szukaną nazwę.</p>
      )}
    </div>
  );
}
