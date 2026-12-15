"use client";

// „03 · Tydzień” wg CMTodayFlow (.wk; spec makiety §6): godziny w blokach, kategoria × dzień, Σ i „Razem”.
// Dni minione i dziś: zrobione albo zrobione/plan; przyszłe: sam plan na szaro; pusto: kropka.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { PASTEL, type WeekCell, type WeekTable as WeekTableData } from "./today-stats";

// 3.5 → „3,5”, 4 → „4”; Σ zawsze z jedną cyfrą po przecinku
const h = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const h1 = (n: number) => n.toFixed(1).replace(".", ",");
const TH = "h-10 px-2 text-center text-[13px] font-medium text-[#18181b] first:pl-6 first:text-left last:pr-6";

export function WeekTable({
  table,
  range,
  empty = false,
  num = "03",
}: {
  table: WeekTableData;
  // „16–22.11”
  range: string;
  // Nowe konto: pusty stan zamiast tabeli
  empty?: boolean;
  num?: string;
}) {
  const komorka = (c: WeekCell, stan: "past" | "today" | "plan", suma = false) => {
    if (c.plan === 0 && c.done === 0) return { v: "·", cls: "text-muted-foreground" };
    if (stan === "plan") return { v: h(c.plan), cls: "text-muted-foreground" };
    return { v: c.done >= c.plan ? h(c.done) : `${h(c.done)}/${h(c.plan)}`, cls: suma ? "font-semibold" : "" };
  };
  const wiersz = (key: string, nazwa: React.ReactNode, cells: WeekCell[], sum: WeekCell, razem = false) => (
    <TableRow key={key} className={cn("hover:bg-black/[.02]", razem && "border-t border-black/[.12]")}>
      <TableCell className={cn("py-2 pr-2 pl-6 text-[12.5px] whitespace-nowrap", razem && "pt-1.5")}>{nazwa}</TableCell>
      {cells.map((c, i) => {
        const k = komorka(c, table.days[i].state, razem);
        return (
          <TableCell key={table.days[i].day} className={cn("p-2 text-center", razem && "pt-1.5")}>
            <span
              className={cn(
                "grid h-7 place-items-center rounded-[4px] font-mono text-xs text-[#18181b] tabular-nums",
                k.cls,
                table.days[i].state === "today" && "bg-[#f1f1ee] font-semibold",
              )}
            >
              {k.v}
            </span>
          </TableCell>
        );
      })}
      <TableCell className={cn("py-2 pr-6 pl-2 text-right font-mono text-xs whitespace-nowrap tabular-nums", razem && "pt-1.5 font-semibold")}>
        {h1(sum.done)}
        <em className="text-muted-foreground not-italic"> / {h1(sum.plan)}</em>
      </TableCell>
    </TableRow>
  );

  return (
    <section aria-labelledby="wk-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <span className="kk whitespace-nowrap" id="wk-t">
          :: {num} · <b>Tydzień</b> · godziny w blokach · {range}
        </span>
        {empty ? (
          <span className="kk">brak danych</span>
        ) : (
          <span className="kk">
            zrobione <b className="font-mono">{h1(table.total.sum.done)} h</b> / plan <b className="font-mono">{h1(table.total.sum.plan)} h</b>
          </span>
        )}
      </div>
      {empty ? (
        <div className="flex flex-col items-start gap-1.5 px-6 py-5">
          <b className="text-[15px] font-semibold">Tu zobaczysz rytm swojego tygodnia</b>
          <p className="m-0 max-w-[520px] text-[13.5px] text-muted-foreground">
            Gdy dodasz pierwszy blok, w tej tabeli pojawią się godziny według kategorii i dni: ile zaplanowane, ile zrobione.
          </p>
        </div>
      ) : (
        <div className="pb-2.5">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={TH}>Kategoria</TableHead>
                {table.days.map((d) => (
                  <TableHead key={d.day} className={cn(TH, d.state === "today" && "font-semibold")}>
                    {d.label}
                  </TableHead>
                ))}
                <TableHead className={cn(TH, "text-right")}>Σ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.rows.map((r) =>
                wiersz(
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
              {wiersz("razem", "Razem", table.total.cells, table.total.sum, true)}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
