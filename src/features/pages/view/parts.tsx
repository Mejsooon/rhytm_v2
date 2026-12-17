// Wspólne części bazy danych (CMDatabase): plakietka opcji, litera strony z linku, pasek albo pierścień liczby, ikona typu
import { Calendar, File, FileText, Hash, Link, List, SquareCheck, Star, Type, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { favicon, meter, optionTone, type CellValue, type FieldOption, type PageField, type PageRow, type RowProp } from "../page-model";
import { PageIcon } from "../page-icon";

// Napis nad grupą (.lbl)
export const KK = "kk text-[#6b6b73]";
// Przycisk z samą ikoną w pasku bazy (.ti-b)
export const NARZEDZIE =
  "grid size-[30px] flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-[#6b6b73] outline-none hover:bg-black/[.05] hover:text-[#18181b] focus-visible:shadow-focus aria-expanded:bg-black/[.05] aria-expanded:text-[#18181b]";
// Okienko (.pg-pop) i jego pozycja (.ce-a); MENU to ta sama pozycja w DropdownMenu
export const OKIENKO = "max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-32px)] overflow-y-auto rounded-[10px] border-black/[.07] text-[13.5px] leading-5";
export const POZYCJA =
  "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-2 text-left text-[13.5px] leading-5 text-[#18181b] outline-none hover:bg-black/[.04] focus-visible:bg-black/[.06]";
export const MENU = "min-h-9 cursor-pointer gap-2 rounded-[6px] px-2 text-[13.5px] leading-5 text-[#18181b] focus:bg-black/[.04] focus:text-[#18181b] [&_svg]:text-[#6b6b73]";
export const MENU_USUN = "text-[#b42318]! focus:bg-[#b42318]/[.06]! [&_svg]:text-[#b42318]!";
export const MENU_OKNO = "w-[248px] rounded-[10px] border-black/[.07] p-1.5 shadow-lg motion-reduce:animate-none!";

// Suwak włącznika; `group` i role="switch" ma przycisk, w którym stoi
export const SUWAK =
  "relative ml-auto h-[18px] w-8 flex-none rounded-full bg-[#8a8a86] transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-white after:shadow-[0_1px_2px_rgba(0,0,0,.2)] after:transition-transform group-aria-checked:bg-[#3f7350] group-aria-checked:after:translate-x-3.5 motion-reduce:transition-none motion-reduce:after:transition-none";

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

// Ikona wiersza, a bez niej dokumencik: pusty albo z liniami, gdy wiersz ma treść
export function RowIcon({ icon, filled }: { icon: string; filled: boolean }) {
  const Dokument = filled ? FileText : File;
  return <PageIcon icon={icon} size={icon ? 18 : 17} empty={<Dokument aria-hidden="true" className="size-[17px] flex-none text-[#8a8a86]" />} />;
}

// Właściwości wiersza pod nazwą na Karcie, Liście i Tablicy
export function RowProps({ props }: { props: RowProp[] }) {
  return props.map((p) =>
    p.option ? (
      <OptionPill key={p.id} option={p.option} />
    ) : (
      <span key={p.id} title={p.text} className="max-w-full truncate text-[13px] leading-5 text-[#52525b]">
        {p.text}
      </span>
    ),
  );
}

// Suwaki z makiety: ustawienia widoku
export function Sliders() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx={16} cy={7} r={2} />
      <circle cx={8} cy={17} r={2} />
    </svg>
  );
}
