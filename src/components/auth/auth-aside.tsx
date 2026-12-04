import { Activity, Check } from "lucide-react";
import type { ReactNode } from "react";

import { StatusBadge } from "@/components/controls";

// Panel podglądu obok formularza kont (NWLogin / NWRegister, `.lx-r`): tylko web, ukrywany poniżej 1100 px.
export function AuthAside({
  pill,
  title,
  text,
  label,
  children,
}: {
  pill: string;
  title: string;
  text: string;
  label: string;
  children?: ReactNode;
}) {
  return (
    <aside
      aria-label={label}
      className="relative m-3 flex flex-col overflow-hidden rounded-[20px] bg-brand-soft pt-12 pl-12 max-[1100px]:hidden"
    >
      {/* Warstwa kropek, wygaszana ku dołowi */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(63,115,80,.18)_1px,transparent_1px)] bg-[length:20px_20px] [mask-image:linear-gradient(180deg,#000,transparent_70%)]"
      />
      <div className="relative max-w-[440px]">
        {/* .pill.lime z makiety */}
        <StatusBadge
          tone="gray"
          size="lg"
          className="bg-[#fde68a] text-[#713f12] before:size-1.5 before:flex-none before:rounded-full before:bg-current"
        >
          {pill}
        </StatusBadge>
        <h2 className="mt-3.5 mb-0 text-[32px] leading-[38px] font-semibold tracking-[-0.03em] text-foreground">
          {title}
        </h2>
        <p className="mt-2.5 mb-0 text-[15px] leading-[1.55] text-[#52525b]">
          {text}
        </p>
      </div>
      <div aria-hidden="true">{children}</div>
    </aside>
  );
}

// Kolory kategorii z makiety: [tło, tekst, lewa krawędź]
const KOLORY = {
  rutyna: ["#fef3c7", "#713f12", "#eab308"],
  praca: ["#e3ede5", "#2f5239", "#3f7350"],
  nauka: ["#eff6ff", "#1d4ed8", "#3b82f6"],
  sport: ["#fff1e8", "#9a3412", "#ea580c"],
  inne: ["#f4f4f5", "#3f3f46", "#a1a1aa"],
} as const;
type Kat = keyof typeof KOLORY;

const DNI = ["pn 16", "wt 17", "śr 18", "cz 19", "pt 20", "sb 21", "nd 22"];

// Bloki dni z makiety: [góra px, wysokość px, kategoria, tytuł, godzina]
const BLOKI: [number, number, Kat, string, string?][][] = [
  [[1, 19, "rutyna", "Poranna rutyna"], [133, 107, "praca", "rhytm — kod", "10:00"], [265, 63, "nauka", "Wykład SO", "13:00"], [441, 41, "sport", "Siłownia", "17:00"]],
  [[1, 19, "rutyna", "Poranna rutyna"], [89, 63, "nauka", "Bazy danych", "09:00"], [221, 85, "praca", "rhytm — kod", "12:00"], [397, 41, "sport", "Bieg 10 km", "16:00"]],
  [[1, 19, "rutyna", "Poranna rutyna"], [45, 85, "nauka", "Matematyka", "08:00"], [177, 129, "inne", "Framer — klient", "11:00"], [485, 63, "nauka", "Nauka", "18:00"]],
  [[1, 19, "rutyna", "Poranna rutyna"], [133, 63, "nauka", "Wykład C#", "10:00"], [265, 85, "praca", "rhytm — kod", "13:00"], [441, 41, "sport", "Siłownia", "17:00"]],
  [[45, 63, "nauka", "Cyberbezp.", "08:00"], [177, 85, "inne", "Framer — klient", "11:00"], [397, 41, "sport", "Bieg 6 km", "16:00"]],
  [[89, 85, "sport", "Długi bieg", "09:00"], [265, 85, "praca", "rhytm — kod", "13:00"]],
  [[133, 63, "rutyna", "Plan tygodnia", "10:00"], [221, 41, "sport", "Rozciąganie", "12:00"]],
];

export type AuthChip = {
  t: string;
  s: string;
  left?: number;
  right?: number;
  top: number;
};

// Okno „Kalendarz · 16 – 22 lis 2026” z makiety (900 px, siatka 7 dni × 08:00–19:00) i chipy na wierzchu.
// Chip z lewej (bieg) ma ikonę aktywności, z prawej (nawyk) — ptaszek.
export function AuthWeekPreview({ chips = [] }: { chips?: AuthChip[] }) {
  return (
    <>
      <div className="relative mt-10 w-[900px] overflow-hidden rounded-tl-[14px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,.06),0_30px_60px_-24px_rgba(47,82,57,.35)]">
        <div className="flex items-center gap-2.5 border-b border-black/[.06] px-3.5 py-2.5 text-[13px]">
          <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
          <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
          <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
          <b className="ml-2 font-semibold">Kalendarz</b>
          <span className="text-xs text-muted-foreground">16 – 22 lis 2026</span>
        </div>
        <div className="px-3">
          <div className="grid grid-cols-[44px_repeat(7,116px)] border-b border-black/[.07] py-2 text-xs text-muted-foreground">
            <span />
            {DNI.map((d) => (
              <span
                key={d}
                className={
                  d === "wt 17"
                    ? "font-semibold text-foreground after:ml-1.5 after:inline-block after:size-1.5 after:rounded-full after:bg-[#eab308] after:align-middle"
                    : undefined
                }
              >
                {d}
              </span>
            ))}
          </div>
          <div className="relative grid h-[572px] grid-cols-[44px_repeat(7,116px)] bg-[linear-gradient(rgba(0,0,0,.05)_1px,transparent_1px)] bg-[length:100%_44px]">
            <div className="relative">
              {Array.from({ length: 12 }, (_, i) => (
                <span
                  key={i}
                  className="absolute left-0 text-[11px] text-[#a1a1aa] tabular-nums"
                  style={{ top: 37 + 44 * i }}
                >
                  {String(8 + i).padStart(2, "0")}:00
                </span>
              ))}
            </div>
            {BLOKI.map((blokiDnia, d) => (
              <div key={d} className="relative border-l border-black/[.05]">
                {blokiDnia.map(([top, h, kat, tytul, godz]) => (
                  <div
                    key={top}
                    className="absolute right-[3px] left-[3px] box-border flex flex-col gap-px overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-[11px] leading-[14px]"
                    style={{
                      top,
                      height: h,
                      background: KOLORY[kat][0],
                      color: KOLORY[kat][1],
                      borderLeftColor: KOLORY[kat][2],
                    }}
                  >
                    <b className="overflow-hidden font-semibold text-ellipsis whitespace-nowrap">
                      {tytul}
                    </b>
                    {godz && <span className="tabular-nums opacity-75">{godz}</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {chips.map((c) => (
        <div
          key={c.t}
          className="absolute z-[2] flex items-center gap-2.5 rounded-xl bg-white py-2.5 pr-3.5 pl-2.5 text-[13px] shadow-[0_0_0_1px_rgba(0,0,0,.06),0_16px_32px_-12px_rgba(0,0,0,.25)]"
          style={{ left: c.left, right: c.right, top: c.top }}
        >
          <span
            className={
              c.left !== undefined
                ? "grid size-7 flex-none place-items-center rounded-lg bg-[#fff1e8] text-[#c2410c]"
                : "grid size-7 flex-none place-items-center rounded-lg bg-[#e3ede5] text-[#2f5239]"
            }
          >
            {c.left !== undefined ? (
              <Activity className="size-4" strokeWidth={2.5} />
            ) : (
              <Check className="size-3" strokeWidth={3} />
            )}
          </span>
          <span>
            <b className="font-semibold">{c.t}</b>
            <small className="block text-xs text-[#6b6b73]">{c.s}</small>
          </span>
        </div>
      ))}
    </>
  );
}
