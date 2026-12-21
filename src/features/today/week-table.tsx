"use client";

import { SectionCard } from "@/components/section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { PASTEL, type WeekCell, type WeekTable as WeekTableData } from "./today-stats";

const h = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const TH = "h-10 px-1.5 text-center text-sm font-medium text-[#18181b] first:w-[200px] first:pl-6 first:text-left last:w-[150px] last:pr-6";

export function WeekTable({
  table,
  range,
  empty = false,
  num = "03",
}: {
  table: WeekTableData;
  range: string;
  empty?: boolean;
  num?: string;
}) {
  const cellView = (c: WeekCell, state: "past" | "today" | "plan", isSum = false) => {
    if (c.plan === 0 && c.done === 0) return { v: "·", cls: "text-muted-foreground" };
    if (state === "plan") return { v: h(c.plan), cls: "text-muted-foreground" };
    return { v: c.done >= c.plan ? h(c.done) : `${h(c.done)}/${h(c.plan)}`, cls: isSum ? "font-semibold" : "" };
  };
  const row = (key: string, name: React.ReactNode, cells: WeekCell[], sum: WeekCell, isTotal = false) => (
    <TableRow key={key} className={cn("hover:bg-black/[.02]", isTotal && "border-t border-black/[.12]")}>
      <TableCell className={cn("truncate py-2 pr-1.5 pl-6 text-sm", isTotal && "pt-1.5")}>{name}</TableCell>
      {cells.map((c, i) => {
        const view = cellView(c, table.days[i].state, isTotal);
        return (
          <TableCell key={table.days[i].day} className={cn("px-1.5 py-2 text-center", isTotal && "pt-1.5")}>
            <span
              className={cn(
                "grid h-9 place-items-center rounded-[4px] font-mono text-[15px] text-[#18181b] tabular-nums",
                view.cls,
                table.days[i].state === "today" && "bg-[#f1f1ee] font-semibold",
              )}
            >
              {view.v}
            </span>
          </TableCell>
        );
      })}
      <TableCell className={cn("py-2 pr-6 pl-1.5 text-right font-mono text-[15px] whitespace-nowrap tabular-nums", isTotal && "pt-1.5")}>
        {h(sum.done)}
        <em className="text-muted-foreground not-italic"> / {h(sum.plan)}</em>
      </TableCell>
    </TableRow>
  );

  return (
    <SectionCard
      num={num}
      name="Tydzień"
      meta={`godziny w blokach · ${range}`}
      side={
        <span className="kk-13 flex-none">
          {empty ? (
            "brak danych"
          ) : (
            <>
              zrobione <b>{h(table.total.sum.done)} h</b> / plan <b>{h(table.total.sum.plan)} h</b>
            </>
          )}
        </span>
      }
    >
      {empty ? (
        <div className="flex flex-col items-start gap-1.5 px-6 py-5">
          <b className="text-[15px] font-semibold">Tu zobaczysz rytm swojego tygodnia</b>
          <p className="m-0 max-w-[520px] text-[13.5px] text-muted-foreground">
            Gdy dodasz pierwszy blok, w tej tabeli pojawią się godziny według kategorii i dni: ile zaplanowane, ile zrobione.
          </p>
        </div>
      ) : (
        <div className="pb-2.5">
          <Table className="table-fixed">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={TH}>Kategoria</TableHead>
                {table.days.map((d) => (
                  <TableHead key={d.day} className={TH}>
                    {d.label}
                  </TableHead>
                ))}
                <TableHead className={cn(TH, "text-right")}>Σ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.rows.map((r) =>
                row(
                  r.key,
                  <>
                    <i
                      aria-hidden="true"
                      className="mr-2 inline-block size-[9px] rounded-[3px]"
                      style={{ background: PASTEL[r.color.toLowerCase()] ?? "#c4c4cc" }}
                    />
                    {r.name}
                  </>,
                  r.cells,
                  r.sum,
                ),
              )}
              {row("total", <><i aria-hidden="true" className="mr-2 inline-block size-[9px] rounded-[3px] bg-[#18181b]" />Razem</>, table.total.cells, table.total.sum, true)}
            </TableBody>
          </Table>
        </div>
      )}
    </SectionCard>
  );
}
