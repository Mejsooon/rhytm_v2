// Wspólne części ekranów Strony (CMPage): plakietka opcji, kafel strony z linku, pasek albo pierścień liczby, ikona typu
import { Calendar, Hash, Link, List, SquareCheck, Star, Type, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { favicon, meter, optionTone, type CellValue, type FieldOption, type PageField, type PageRow } from "../page-model";

// null = pole bez wartości („brak”)
export function OptionPill({ option, className }: { option: FieldOption | null; className?: string }) {
  const ton = optionTone(option?.color ?? "");
  return (
    <span className={cn("inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-[6px] px-2 text-[12.5px] font-medium whitespace-nowrap", className)} style={{ background: ton.background, color: ton.text }}>
      <i aria-hidden="true" className="size-1.5 flex-none rounded-[1px]" style={{ background: ton.dot }} />
      <span className="truncate">{option ? option.label : "brak"}</span>
    </span>
  );
}

// Litera adresu na jasnym kaflu; large: 40 px na kartach
export function Favicon({ url, large = false }: { url: string; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center border border-[#ececef] bg-[#f4f4f5] font-mono font-semibold text-[#18181b]",
        large ? "size-10 rounded-[8px] text-[14px]" : "size-5 rounded-[4px] text-[11px]",
      )}
    >
      {favicon(url).letter}
    </span>
  );
}

// Pasek albo pierścień obok liczby; nic, gdy kolumna pokazuje samą liczbę albo komórka jest pusta
export function Meter({ value, field, rows, className }: { value: CellValue; field: PageField; rows: PageRow[]; className?: string }) {
  const m = meter(value, field, rows);
  if (!m) return null;
  if (m.show === "bar") {
    return (
      <span role="img" aria-label={m.label} title={m.label} className={cn("ml-auto h-1 w-14 flex-none overflow-hidden rounded-[2px] bg-black/[.08]", className)}>
        <i className="block h-full rounded-[2px]" style={{ width: `${m.percent}%`, background: m.color }} />
      </span>
    );
  }
  const maska = "radial-gradient(closest-side,transparent 60%,#000 62%)";
  return (
    <span
      role="img"
      aria-label={m.label}
      title={m.label}
      className={cn("size-4 flex-none rounded-full", className)}
      style={{ background: `conic-gradient(${m.color} ${m.percent}%,rgba(0,0,0,.1) 0)`, WebkitMask: maska, mask: maska }}
    />
  );
}

const IKONY: Partial<Record<PageField["type"], LucideIcon>> = { url: Link, select: List, number: Hash, date: Calendar, checkbox: SquareCheck, rating: Star };
// Ikona typu kolumny; rozmiar przez className (domyślnie 13 px)
export function TypeIcon({ type, className }: { type: PageField["type"]; className?: string }) {
  // Koło w połowie pełne; Contrast z Lucide ma mniejsze wypełnienie niż makieta
  if (type === "status") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className={cn("size-[13px] flex-none", className)}>
        <circle cx={12} cy={12} r={10} />
        <path d="M12 2a10 10 0 0 1 0 20z" fill="currentColor" />
      </svg>
    );
  }
  const Ikona = IKONY[type] ?? Type;
  return <Ikona aria-hidden="true" strokeWidth={2.2} className={cn("size-[13px] flex-none", className)} />;
}
