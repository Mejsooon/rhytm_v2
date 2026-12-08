"use client";

// „Nawyki na dziś” wg CMToday (.tbl, .chk, .dots, .bar): tabela z kwadratem do odhaczenia, ostatnimi 7 dniami,
// serią i skutecznością z 30 dni. Bez nawyków na dziś pusty stan z CMEmptyToday.
// shadcn Data Table (Table + @tanstack/react-table), Checkbox odhaczenia, Progress skuteczności, Badge licznika.
// Lista przychodzi gotowa z `todayHabits` (model.ts); kropki i skuteczność liczymy z pełnych nawyków i odhaczeń.
import { motion } from "motion/react";
import { useId } from "react";
import Link from "next/link";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { Flame, ListChecks } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { HabitQtyPopover } from "@/features/habits/habit-qty-popover";
import { lastSevenDays, scheduleOn, successRate30, type Checks, type Habit } from "@/features/habits/model";
import { describeSchedule } from "@/features/habits/text";
import { cn } from "@/lib/utils";

import type { TodayHabit } from "./model";
import { wejscie } from "./wejscie";

export function TodayHabits({
  habits,
  allHabits,
  checks,
  onToggle,
  onCreate,
  today,
  progress = [],
}: {
  habits: TodayHabit[];
  allHabits: Habit[];
  checks: Checks;
  onToggle: (habitId: string) => void;
  onCreate: () => void;
  today: IsoDate;
  progress?: Array<{ habitId: string; qty: number }>;
}) {
  const id = useId();
  const odhaczone = habits.filter((h) => h.done).length;

  // Kolumny makiety; komórki liczą kropki i skuteczność z pełnego nawyku
  const kolumny: ColumnDef<TodayHabit>[] = [
    {
      id: "nawyk",
      header: "Nawyk",
      cell: ({ row: { original: h } }) => {
        const pelny = allHabits.find((x) => x.id === h.id);
        const wersja = pelny ? scheduleOn(pelny, today) : null;
        // Wypełnienie po aria-checked: wyzwalacz popovera (nawyk ilościowy) nadpisuje data-state na open/closed;
        // data-[state=checked] te same kolory, żeby bazowe bg-primary z ui/checkbox nie wygrało u zwykłych nawyków
        // Obrys niezaznaczonego: field-border zamiast #c4c4cc z makiety (kontrast 3:1, tokens.test.ts)
        const kwadrat = (
          <Checkbox
            checked={h.done}
            aria-label={`${h.done ? "Odznacz" : "Odhacz"} nawyk: ${h.name}`}
            onCheckedChange={h.goal ? undefined : () => onToggle(h.id)}
            className="size-5 cursor-pointer rounded-[6px] border-[1.5px] border-field-border bg-white shadow-none focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid aria-checked:border-[#3f7350] aria-checked:bg-[#3f7350] aria-checked:text-white data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white [&_svg]:size-3 [&_svg]:stroke-3"
          />
        );
        return (
          <div className="flex min-w-0 items-center gap-2.5">
            {h.goal ? (
              <HabitQtyPopover
                habit={{ id: h.id, name: h.name, goalQty: h.goal.qty, goalUnit: h.goal.unit }}
                date={today}
                qty={progress.find((p) => p.habitId === h.id)?.qty ?? 0}
                done={h.done}
                trigger={kwadrat}
              />
            ) : (
              kwadrat
            )}
            <span className="min-w-0">
              <b className="block font-medium text-[#18181b]">{h.name}</b>
              {wersja && <span className="block text-xs text-[#71717a]">{describeSchedule(wersja)}</span>}
            </span>
          </div>
        );
      },
    },
    {
      id: "siedem",
      header: "Ostatnie 7 dni",
      cell: ({ row: { original: h } }) => {
        const pelny = allHabits.find((x) => x.id === h.id);
        const siedem = pelny ? lastSevenDays(pelny, checks, today) : [];
        // Dziś zawsze z listy (optymistyczne odhaczenie), poprzednie 6 dni z odhaczeń
        const kropki = [...siedem.slice(0, 6).map((s) => s === "done"), h.done];
        return (
          <span role="img" aria-label={`${h.name}: ${kropki.filter(Boolean).length} z 7 dni`} className="flex gap-1">
            {kropki.map((on, i) => (
              <i
                key={i}
                className={cn("size-2.5 rounded-[3px]", on ? "bg-[#7fae8c]" : "bg-[#ececef]", i === 6 && "shadow-[inset_0_0_0_1.5px_#18181b]")}
              />
            ))}
          </span>
        );
      },
    },
    {
      id: "seria",
      header: "Seria",
      cell: ({ row: { original: h } }) => (
        <span data-testid="seria" className="inline-flex items-center gap-1 text-[#3f3f46] tabular-nums">
          <Flame size={13} color="#c2410c" aria-hidden="true" />
          {h.streak.unit === "weeks" ? `${h.streak.value} tyg.` : h.streak.value}
        </span>
      ),
    },
    {
      id: "skutecznosc",
      header: "Skuteczność",
      cell: ({ row: { original: h } }) => {
        const pelny = allHabits.find((x) => x.id === h.id);
        const procent = pelny ? successRate30(pelny, checks, today) : null;
        const dobry = procent === null || procent >= 70;
        return (
          <div className="flex items-center justify-end gap-2">
            <b className="font-medium tabular-nums" style={{ color: dobry ? "#18181b" : "#b42318" }}>
              {procent === null ? "—" : `${procent}%`}
            </b>
            {/* Procent obok mówi to samo, pasek tylko dla oka */}
            <Progress
              value={procent ?? 0}
              aria-hidden="true"
              className={cn(
                "h-1.5 w-12 flex-none bg-[#f0f0f2] [&>*]:rounded-full [&>*]:duration-[900ms] [&>*]:ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:[&>*]:transition-none",
                dobry ? "[&>*]:bg-[#3f7350]" : "[&>*]:bg-[#c2410c]",
              )}
            />
          </div>
        );
      },
    },
  ];
  // React Compiler pomija memoizację tego komponentu (TanStack zwraca funkcje); tabela jest mała, to nie szkodzi
  // eslint-disable-next-line react-hooks/incompatible-library
  const tabela = useReactTable({ data: habits, columns: kolumny, getCoreRowModel: getCoreRowModel(), getRowId: (h) => h.id });

  return (
    <motion.section
      aria-labelledby={id}
      className="min-w-0 rounded-[14px] border border-[#ececef] bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)]"
      {...wejscie(0.32)}
    >
      <div className="flex items-center justify-between gap-2 px-[18px] pt-4">
        <div className="flex items-center">
          <h2 id={id} className="m-0 text-[15px] leading-5 font-semibold">
            Nawyki na dziś
          </h2>
          {habits.length > 0 && (
            <Badge
              data-testid="licznik-nawykow"
              variant="secondary"
              className="ml-1.5 h-5 min-w-5 rounded-[6px] bg-[#f4f4f5] px-1.5 py-0 text-[#52525b] tabular-nums"
            >
              {`${odhaczone}/${habits.length}`}
            </Badge>
          )}
        </div>
        {habits.length > 0 && (
          <Link href="/nawyki" className="text-[13px] leading-[18px] font-medium text-[#2f5239] underline hover:text-[#1f3a28]">
            Wszystkie
          </Link>
        )}
      </div>
      {habits.length === 0 ? (
        <div className="flex flex-col items-center gap-1 px-6 pt-7 pb-[30px] text-center">
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-[10px] bg-[#f4f4f5] text-[#52525b]">
            <ListChecks size={20} />
          </span>
          <b className="mt-1.5 text-[15px] font-semibold">Brak nawyków</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">
            Codziennie albo w wybrane dni. Odhaczasz je tutaj, a serie liczą się same.
          </span>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
            {/* .btnp.s / .btn.s z makiety (28 px) na shadcn Button */}
            <Button size="sm" onClick={onCreate} className="h-7 px-[9px] shadow-[0_1px_2px_rgba(0,0,0,.18)] hover:bg-primary-hover">
              Dodaj nawyk
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-7 border-input bg-white px-[9px] shadow-btn hover:bg-panel hover:text-foreground"
            >
              <Link href="/nawyki">Zobacz przykłady</Link>
            </Button>
          </div>
        </div>
      ) : (
        // Table shadcn sam owija tabelę w przewijany poziomo kontener (800–1180 px)
        <div className="px-1.5 pt-1.5 pb-2">
          <Table>
            <TableHeader>
              {tabela.getHeaderGroups().map((g) => (
                <TableRow key={g.id} className="border-0 hover:bg-transparent">
                  {g.headers.map((k) => (
                    <TableHead
                      key={k.id}
                      className={cn(
                        "h-auto border-b border-[#f0f0f2] px-2 py-2.5 text-xs text-[#71717a]",
                        k.column.id === "skutecznosc" && "text-right",
                      )}
                    >
                      {flexRender(k.column.columnDef.header, k.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {tabela.getRowModel().rows.map((r) => (
                <TableRow key={r.id} className="border-0 hover:bg-[#fafafa]">
                  {r.getVisibleCells().map((c) => (
                    <TableCell
                      key={c.id}
                      className={cn(
                        "border-b border-[#f4f4f5] px-2 py-2.5 [tr:last-child>&]:border-b-0 [&:has([role=checkbox])]:pr-2",
                        c.column.id === "skutecznosc" && "text-right",
                      )}
                    >
                      {flexRender(c.column.columnDef.cell, c.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </motion.section>
  );
}
