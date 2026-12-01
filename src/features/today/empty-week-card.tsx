// „Ten tydzień” na nowym koncie (NWEmptyToday): te same kafelki co w podsumowaniu, ale bez danych
// („—” i „brak danych”), z wyjaśnieniem, kiedy pojawią się statystyki.
import type { Kpi } from "./model";

export function EmptyWeekCard({ kpis, range }: { kpis: Kpi[]; range: string }) {
  return (
    <section aria-labelledby="ten-tydzien" className="rounded-lg border border-border bg-white">
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <h2 id="ten-tydzien" className="m-0 text-[15px] font-semibold">Ten tydzień</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{range}</span>
      </div>
      <div
        className="mt-2 grid border-t border-black/[.07]"
        style={{ gridTemplateColumns: `repeat(${Math.min(kpis.length, 4)}, minmax(0, 1fr))` }}
      >
        {kpis.map((k) => (
          <div key={k.key} data-testid="kafelek" className="flex min-w-0 flex-col gap-1.5 px-5 py-4 [&+&]:border-l [&+&]:border-black/[.07]">
            <span className="text-[13px] text-muted-foreground">{k.label}</span>
            <span className="flex flex-wrap items-center gap-2">
              <b aria-hidden="true" className="text-[22px] font-semibold text-[#a1a1aa]">—</b>
              <small className="text-sm text-muted-foreground">{k.unit}</small>
              <span className="inline-flex h-5 items-center rounded-md bg-subtle px-1.5 text-xs font-medium text-[#52525b]">brak danych</span>
            </span>
          </div>
        ))}
      </div>
      <p className="m-0 border-t border-black/[.07] px-5 pt-3 pb-4 text-xs text-muted-foreground">
        Statystyki pojawią się po pierwszym treningu albo wpisie snu, z porównaniem do poprzedniego tygodnia.
      </p>
    </section>
  );
}
