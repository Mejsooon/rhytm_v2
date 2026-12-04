// Pasek kafelków podsumowania (Northwind `nw-kpis`): Nawyki i sen, moduły tabel. Kafelek z akcją jest przyciskiem.
import { cn } from "@/lib/utils";

export type KpiItem = { label: string; value: string; unit?: string; delta?: string; tone: "up" | "dn" | "eq" | "lime"; bar?: number };

const PILL: Record<KpiItem["tone"], string> = {
  up: "bg-[#e3ede5] text-brand-foreground",
  dn: "bg-warning-soft text-warning-foreground",
  eq: "bg-subtle text-[#52525b]",
  // .pill.lime z northwind-2.css: żółte tło i kropka w kolorze tekstu
  lime: "gap-1 bg-[#fde68a] text-[#713f12] before:size-1.5 before:flex-none before:rounded-full before:bg-current",
};

export function KpiStrip({
  items,
  onItem = {},
  bare = false,
}: {
  items: KpiItem[];
  onItem?: Partial<Record<number, { label: string; run: () => void }>>;
  // Pasek wewnątrz karty „hero” (NWHabits): bez własnej ramki i regionu, tło #fafafa, kolumna na kafelek
  bare?: boolean;
}) {
  const Tag = bare ? "div" : "section";
  return (
    <Tag
      aria-label={bare ? undefined : "Podsumowanie"}
      className={
        bare
          ? "grid border-b border-black/[.07] bg-[#fafafa]"
          : "grid grid-cols-4 rounded-lg border border-border bg-white max-[1100px]:grid-cols-2"
      }
      style={bare ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {items.map((k, i) => {
        const akcja = onItem[i];
        const tresc = (
          <>
            <span className="text-[13px] text-muted-foreground min-[800px]:font-medium min-[800px]:text-[#52525b]">{k.label}</span>
            <span className="flex flex-wrap items-center gap-2">
              <b className="text-2xl leading-[30px] font-semibold tracking-[-0.02em] tabular-nums">{k.value}</b>
              {k.unit && <small className="text-sm text-muted-foreground tabular-nums">{k.unit}</small>}
              {k.delta && (
                <span
                  className={cn(
                    "inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap tabular-nums",
                    PILL[k.tone],
                  )}
                >
                  {k.delta}
                </span>
              )}
            </span>
            {k.bar !== undefined && (
              <span data-testid="kpi-pasek" className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-subtle">
                <i className="block h-full rounded-full bg-data" style={{ width: `${Math.max(0, Math.min(100, k.bar))}%` }} />
              </span>
            )}
          </>
        );
        const klasy = "flex min-w-0 flex-col gap-1.5 px-5 py-4 [&+&]:border-l [&+&]:border-black/[.07]";
        return akcja ? (
          <button
            key={k.label}
            type="button"
            data-testid="kafelek"
            aria-label={`${akcja.label}: ${k.label} ${k.value} ${k.unit ?? ""}`.trim()}
            onClick={akcja.run}
            className={cn(
              klasy,
              "cursor-pointer border-0 bg-transparent text-left font-[inherit] text-foreground outline-none hover:bg-black/[.02] focus-visible:shadow-focus-inset",
            )}
          >
            {tresc}
          </button>
        ) : (
          <div key={k.label} data-testid="kafelek" className={klasy}>
            {tresc}
          </div>
        );
      })}
    </Tag>
  );
}
