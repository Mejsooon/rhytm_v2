// A live preview of the app: the Today screen of a new account, made smaller. The preview window is decoration, so it is aria-hidden; screen readers read the caption.
import { Activity, Calendar, House, ListChecks, Lock } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import type { IsoDate } from "@/components/controls/calendar-math";
import { NAV_MODULES } from "@/components/shell/nav-items";
import { isoWeekNumber } from "@/features/calendar/view-range";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { CATEGORY_COLORS, hhmm, modulesForGoals, whenOptions, type OnboardingDraft, type Step } from "./model";

const NAV_ITEM = "relative flex h-7 items-center gap-2 rounded-[6px] px-2 font-medium whitespace-nowrap text-[#3f3f46] [&>svg]:flex-none [&>svg]:text-[#6b6b73]";
// The strip of the day: 6:00–24:00
const onStrip = (min: number) => `${((Math.min(1440, Math.max(360, min)) - 360) / 1080) * 100}%`;
const hours = (min: number) => `${(min / 60).toFixed(1).replace(".", ",")} h`;
const CARD = "flex flex-col rounded-[10px] border border-black/[.07] bg-white shadow-[0_1px_2px_rgba(0,0,0,.04)]";
const ENTRANCE = "animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] motion-reduce:animate-none";

export function LivePreview({ draft, step, today, nowMin, late }: { draft: OnboardingDraft; step: Step; today: IsoDate; nowMin: number; late: boolean }) {
  const name = draft.name.trim();
  const modules = modulesForGoals(draft.goals);
  const { blocks } = draft;
  const when = whenOptions(blocks).find((w) => w.key === draft.when);
  const habit = step === 3 ? draft.habit.trim() : "";
  const caption = step === 1 ? `tak będzie wyglądać Twój ${APP_NAME}` : step === 2 ? (late ? "Twoje jutro" : "Twój plan dnia") : "nawyk obok planu dnia";
  const planned = blocks.reduce((sum, b) => sum + b.end - b.start, 0);
  const next = late ? blocks[0] : blocks.find((b) => b.start >= nowMin);
  const stats = [
    {
      name: "Zrobione bloki",
      value: blocks.length ? `0 z ${blocks.length}` : "0",
      text: next ? `${late ? "jutro od" : "następny o"} ${hhmm(next.start)}` : blocks.length ? "na dziś koniec" : "brak planu",
    },
    { name: "Czas w blokach", value: "0,0 h", text: planned ? `w planie ${hours(planned)}` : "tylko zrobione" },
    { name: "Nawyki na dziś", value: habit && when ? "0 z 1" : "—", text: habit && when ? "do odhaczenia" : "w kroku 3" },
    { name: "Sen tej nocy", value: "—", text: "pierwsza noc" },
  ];

  return (
    <aside
      aria-label="Podgląd aplikacji"
      className="relative flex min-w-0 flex-col justify-center gap-3 overflow-hidden bg-[#f4f4f2] bg-[radial-gradient(rgba(24,24,27,.09)_1px,transparent_1px)] bg-size-[16px_16px] px-8 py-10 max-[1100px]:hidden"
    >
      <span className="kk-12 self-start rounded-[4px] border border-black/[.07] bg-white px-2 py-1">
        :: podgląd · <b>{caption}</b>
      </span>
      <div
        aria-hidden="true"
        className="grid h-[560px] w-full max-w-[960px] grid-cols-[184px_minmax(0,1fr)] overflow-hidden rounded-[12px] border border-black/10 bg-[#fafafa] shadow-[0_1px_2px_rgba(0,0,0,.05),0_24px_48px_-24px_rgba(16,24,40,.25)]"
      >
        <div className="flex min-w-0 flex-col gap-px border-r border-black/[.07] bg-white px-2 py-2.5 text-[12.5px]">
          <div className="flex h-9 items-center px-1.5 pb-1.5">
            <Logo size={22} withWordmark />
          </div>
          <span className={cn(NAV_ITEM, "bg-black/5 text-[#18181b] before:absolute before:inset-y-1.5 before:-left-2 before:w-[3px] before:rounded-r-[2px] before:bg-[#3f7350] [&>svg]:text-[#2f5239]")}>
            <House size={14} />
            Dziś
          </span>
          <span className={NAV_ITEM}>
            <Calendar size={14} />
            Kalendarz
          </span>
          <span className={NAV_ITEM}>
            <Activity size={14} />
            Sport
          </span>
          <span className={NAV_ITEM}>
            <ListChecks size={14} />
            Nawyki i sen
          </span>
          <span className="kk-12 px-2 pt-3.5 pb-1">Moduły</span>
          <span className={NAV_ITEM}>
            <Lock size={14} />
            Hasła
          </span>
          {NAV_MODULES.filter((m) => (modules as string[]).includes(m.key)).map((m) => (
            <span key={m.key} className={cn(NAV_ITEM, ENTRANCE)}>
              <m.icon size={14} />
              {m.label}
            </span>
          ))}
          <span className="mt-auto flex items-center gap-2 border-t border-black/[.07] px-1.5 pt-2 pb-0.5">
            <span className="grid size-[26px] flex-none place-items-center rounded-[6px] bg-[#3f7350] font-mono text-xs font-medium text-white">{(name[0] ?? "T").toUpperCase()}</span>
            <span className="flex min-w-0 flex-col">
              <b className="truncate text-xs font-medium">{name || "Ty"}</b>
              <span className="text-xs text-[#6b6b73]">Plan Free</span>
            </span>
          </span>
        </div>

        <div className="relative flex min-w-0 flex-col gap-3 overflow-hidden px-5 py-[18px]">
          <div>
            <span className="kk-12 block">{`:: 01 · Dziś · tydz. ${isoWeekNumber(today)} · nowe konto`}</span>
            <span className="mt-1 block truncate font-[family-name:var(--font-dm-sans)] text-[30px] leading-[34px] font-medium tracking-[-.04em]">
              {name ? `Cześć, ${name}!` : "Cześć!"}
              <span className="text-[#8a8a86]"> / {hhmm(nowMin)}</span>
            </span>
          </div>
          <div className={cn(CARD, "flex-none grid grid-cols-4")}>
            {stats.map((r) => (
              <div key={r.name} className="flex min-w-0 flex-col gap-0.5 border-l border-black/[.07] px-2.5 pt-2.5 pb-3 first:border-l-0">
                <span className="truncate text-xs leading-4 font-medium tracking-[-.02em] text-[#52525b]">{r.name}</span>
                <span className="text-xl leading-7 font-semibold tracking-[-.03em] whitespace-nowrap tabular-nums">{r.value}</span>
                <span className="truncate text-xs leading-4 text-[#6b6b73]">{r.text}</span>
              </div>
            ))}
          </div>
          <div className={cn(CARD, "min-h-0 overflow-hidden")}>
            <div className="flex h-9 flex-none items-center border-b border-black/[.07] px-3.5">
              <span className="kk-12 truncate">
                :: 02 · <b>{late ? "plan na jutro" : "przebieg dnia"}</b> · {blocks.length ? `${blocks.length} w planie` : "brak bloków"}
              </span>
            </div>
            <div className="flex-none px-3.5 pt-3 pb-1.5">
              <div className="relative h-2 overflow-hidden rounded-full bg-black/5">
                {!late && <span className="absolute inset-y-0 left-0 bg-black/[.04]" style={{ width: onStrip(nowMin) }} />}
                {blocks.map((b) => (
                  <i
                    key={b.id}
                    className="absolute inset-y-0 rounded-[2px] opacity-45"
                    style={{ left: onStrip(b.start), width: `calc(${onStrip(b.end)} - ${onStrip(b.start)})`, background: CATEGORY_COLORS[b.category] }}
                  />
                ))}
                {!late && <b className="absolute inset-y-0 w-0.5 -translate-x-px bg-[#d0682a]" style={{ left: onStrip(nowMin) }} />}
              </div>
              <div className="mt-1 flex justify-between font-mono text-xs leading-4 text-[#6b6b73]">
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>24:00</span>
              </div>
            </div>
            {blocks.map((b, i) => (
              <div key={b.id} className={cn("flex h-[46px] flex-none items-center gap-3 border-black/[.07] px-3.5", i > 0 && "border-t", ENTRANCE)}>
                <span className="w-[86px] flex-none font-mono text-xs text-[#18181b]">
                  {hhmm(b.start)}–{hhmm(b.end)}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[13px] leading-[18px] font-medium">{b.title}</b>
                  <span className="flex items-center gap-1.5 text-xs leading-4 text-[#6b6b73]">
                    <i className="size-2 flex-none rounded-[2px]" style={{ background: CATEGORY_COLORS[b.category] }} />
                    {b.category}
                  </span>
                </span>
                <span className="flex-none rounded-[4px] bg-[#f4f4f5] px-1.5 text-xs leading-5 font-medium text-[#52525b]">w planie</span>
              </div>
            ))}
            {blocks.length === 0 && (
              <span className="px-3.5 pt-1.5 pb-3.5 text-[12.5px] text-[#6b6b73]">
                {step === 1 ? "Pusty dzień. Ułożysz go w następnym kroku." : "Pusty dzień. Przeciągnij pierwszy blok na oś."}
              </span>
            )}
          </div>
          {habit && (
            <div className={cn(CARD, "flex-none", ENTRANCE)}>
              <div className="flex h-9 items-center justify-between border-b border-black/[.07] px-3.5">
                <span className="kk-12">
                  :: 03 · <b>nawyki</b> · dziś 0/1
                </span>
              </div>
              <div className="flex h-[38px] items-center gap-2.5 px-3.5 text-[12.5px]">
                <span className="mr-0.5 size-4 flex-none rounded-[4px] border border-[#8a8a86] bg-white" />
                <b className="min-w-0 flex-1 truncate font-medium">{habit}</b>
                <span className="max-w-[260px] truncate text-xs text-[#6b6b73]">{when?.phrase}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
