// „Godziny w blokach”: tydzień, 3 słupki na dzień (rano · popołudnie · wieczór) wg NWToday.
// Zrobione i w toku to ciemniejsza zieleń danych, plan to jasna (na wierzchu), pominięte mają pomarańczową kropkę.
import { DNI_SKROT } from "@/features/calendar/mobile/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import type { Bucket, DayHours } from "./model";

// Oś zaczyna się od 4 h i rośnie co 4 h, gdy któraś pora dnia ma więcej godzin
const BAZA_H = 4;
const godz = (h: number) => `${String(Math.round(h * 10) / 10).replace(".", ",")} h`;

export function HoursChart({ days, averageH }: { days: DayHours[]; averageH: number }) {
  const najwyzszy = Math.max(averageH, ...days.flatMap((d) => [d.morning, d.afternoon, d.evening].map((b) => b.doneH + b.plannedH)));
  const maxH = BAZA_H * Math.ceil(najwyzszy / BAZA_H) || BAZA_H;
  const opis = days
    .map((d) => {
      const razem = [d.morning, d.afternoon, d.evening].reduce((s, b) => s + b.doneH + b.plannedH, 0);
      const pominiete = [d.morning, d.afternoon, d.evening].filter((b) => b.skipped).length;
      return `${DNI_SKROT[weekdayOf(d.day)]} ${godz(razem)}${d.state === "plan" ? " (plan)" : ""}${pominiete ? ", są pominięte bloki" : ""}`;
    })
    .join(", ");
  const pory: (keyof Pick<DayHours, "morning" | "afternoon" | "evening">)[] = ["morning", "afternoon", "evening"];

  return (
    <div>
      <div className="flex items-center justify-between px-5 pt-3.5 pb-1">
        <span className="font-medium">Godziny w blokach</span>
        <span className="text-xs text-muted-foreground">rano · popołudnie · wieczór</span>
      </div>
      <div
        role="img"
        aria-label={`Godziny w blokach w tym tygodniu: ${opis}. Średnio ${godz(averageH)} na porę dnia.`}
        className="grid grid-cols-[36px_minmax(0,1fr)] gap-2 px-5 pt-2"
      >
        <div aria-hidden="true" className="flex h-[180px] flex-col justify-between text-right text-xs text-muted-foreground tabular-nums">
          {[4, 3, 2, 1].map((k) => (
            <span key={k}>{`${(maxH * k) / 4} h`}</span>
          ))}
          <span>0</span>
        </div>
        <div aria-hidden="true" className="relative grid h-[180px] grid-cols-7 gap-2 border-b border-black/[.08]">
          {[25, 50, 75].map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-dashed border-black/[.07]" style={{ top: `${t}%` }} />
          ))}
          <div
            data-testid="srednia"
            className="absolute inset-x-0 z-[1] border-t-[1.5px] border-dashed border-[#eab308]"
            style={{ bottom: `${(averageH / maxH) * 100}%` }}
          >
            <span className="absolute -top-3 right-0 rounded-md bg-lime px-1.5 py-0.5 text-xs font-semibold text-lime-foreground">
              śr. {godz(averageH)}
            </span>
          </div>
          {days.map((d) => (
            <div key={d.day} className="relative flex h-full items-end justify-center gap-[5px]">
              {pory.map((p) => (
                <BucketBar key={p} b={d[p]} maxH={maxH} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="mt-1.5 ml-11 grid grid-cols-7 gap-2 pr-5 text-center text-xs text-muted-foreground">
        {days.map((d) => (
          <span key={d.day} className={cn(d.state === "today" && "font-semibold text-foreground")}>
            {DNI_SKROT[weekdayOf(d.day)]} {Number(d.day.slice(8))}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 pt-3 pb-4 text-[13px] text-[#52525b]">
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2 rounded-full bg-data" />
          Zrobione
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2 rounded-full bg-[#ea580c]" />
          Pominięte
        </span>
        <span className="text-xs text-muted-foreground">Jasne słupki to plan na resztę tygodnia</span>
      </div>
    </div>
  );
}

function BucketBar({ b, maxH }: { b: Bucket; maxH: number }) {
  const razem = b.doneH + b.plannedH;
  return (
    <div className="relative flex w-2.5 flex-col-reverse overflow-visible rounded-t-[3px] rounded-b-[1px]" style={{ height: `${(razem / maxH) * 100}%` }}>
      {b.doneH > 0 && <div className="bg-data" style={{ flex: b.doneH }} />}
      {b.plannedH > 0 && <div className="bg-data-soft" style={{ flex: b.plannedH }} />}
      {b.skipped && (
        <span
          data-testid="pominiety"
          className="absolute -top-3.5 left-1/2 -ml-[4.5px] size-[9px] rounded-full bg-[#ea580c] shadow-[0_0_0_2px_#fff]"
        />
      )}
    </div>
  );
}
