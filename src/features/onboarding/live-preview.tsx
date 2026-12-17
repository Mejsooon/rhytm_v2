// A live preview of the app. The preview window is decoration, so it is aria-hidden; screen readers read the caption.
import { Activity, Calendar, House, ListChecks, Lock } from "lucide-react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import type { IsoDate } from "@/components/controls/calendar-math";
import { NAV_MODULES } from "@/components/shell/nav-items";
import { weekdayOf } from "@/features/calendar/view-range";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { CATEGORY_COLORS, hhmm, modulesForGoals, whenOptions, type OnboardingDraft, type Step } from "./model";

const WEEKDAYS = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];
const NAV_ITEM = "relative flex h-7 items-center gap-2 rounded-[6px] px-2 font-medium whitespace-nowrap text-[#3f3f46] [&>svg]:flex-none [&>svg]:text-[#6b6b73]";
const CARD = "flex flex-col rounded-[10px] border border-black/[.07] bg-white shadow-[0_1px_2px_rgba(0,0,0,.04)]";
const ENTRANCE = "animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] motion-reduce:animate-none";

export function LivePreview({ draft, step, today, nowMin, late }: { draft: OnboardingDraft; step: Step; today: IsoDate; nowMin: number; late: boolean }) {
  const name = draft.name.trim();
  const modules = modulesForGoals(draft.goals);
  const { blocks } = draft;
  const trains = draft.goals.includes("train");
  const when = whenOptions(blocks).find((w) => w.key === draft.when);
  const habit = step === 3 ? draft.habit.trim() : "";
  const caption = step === 1 ? "tak będzie wyglądać Twój Rhytm" : step === 2 ? (late ? "Twoje jutro" : "Twój plan dnia") : "nawyk obok planu dnia";
  const stats = [
    { k: "Bloki", v: String(blocks.length), u: late ? "jutro" : "dziś", p: blocks.length * 25, s: blocks[0] ? `pierwszy o ${hhmm(blocks[0].start)}` : "pusty dzień" },
    { k: "Nawyki", v: "0", u: `/ ${habit && when ? 1 : 0}`, p: 0, s: habit && when ? "do odhaczenia" : "w kroku 3" },
    ...(trains
      ? [{ k: "Sport", v: String(draft.sports.length), u: plPlural(draft.sports.length, "sport", "sporty", "sportów").replace(/^\d+\s/, ""), p: draft.sports.length * 25, s: draft.sports.slice(0, 2).join(", ") || "wybierz sporty" }]
      : []),
    ...(modules.includes("nauka") ? [{ k: "Nauka", v: "0", u: "h", p: 0, s: "ten tydzień" }] : []),
  ];

  return (
    <aside
      aria-label="Podgląd aplikacji"
      className="relative flex min-w-0 flex-col justify-center gap-3 overflow-hidden bg-[#f4f4f2] bg-[radial-gradient(rgba(24,24,27,.09)_1px,transparent_1px)] bg-size-[16px_16px] px-8 py-10 max-[1100px]:hidden"
    >
      <span className="kk self-start rounded-[4px] border border-black/[.07] bg-white px-2 py-1">
        :: podgląd · <b>{caption}</b>
      </span>
      <div
        aria-hidden="true"
        className="grid h-[560px] w-full max-w-[960px] grid-cols-[184px_minmax(0,1fr)] overflow-hidden rounded-[12px] border border-black/10 bg-[#fafafa] shadow-[0_1px_2px_rgba(0,0,0,.05),0_24px_48px_-24px_rgba(16,24,40,.25)]"
      >
        <div className="flex min-w-0 flex-col gap-px border-r border-black/[.07] bg-white px-2 py-2.5 text-[12.5px]">
          <div className="flex h-9 items-center px-1.5 pb-1.5">
            <RhytmLogo size={22} withWordmark />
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
          <span className="kk px-2 pt-3.5 pb-1">Moduły</span>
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
            <span className="grid size-[26px] flex-none place-items-center rounded-[6px] bg-[#3f7350] font-mono text-[11px] font-medium text-white">{(name[0] ?? "T").toUpperCase()}</span>
            <span className="flex min-w-0 flex-col">
              <b className="truncate text-xs font-medium">{name || "Ty"}</b>
              <span className="text-[11px] text-[#6b6b73]">Plan Free</span>
            </span>
          </span>
        </div>

        <div className="relative flex min-w-0 flex-col gap-3 overflow-hidden px-5 py-[18px]">
          <span className="kk">
            :: 01 · dziś ·{" "}
            <b>
              {WEEKDAYS[weekdayOf(today) - 1]} {Number(today.slice(8))}.{today.slice(5, 7)} · {hhmm(nowMin)}
            </b>
          </span>
          <span className="mt-0.5 truncate font-[family-name:var(--font-dm-sans)] text-[26px] leading-[30px] font-semibold tracking-[-.035em]">
            {late ? "Dobry wieczór" : "Dzień dobry"}
            {name && `, ${name}`}!
          </span>
          <div className={cn(CARD, "grid auto-cols-[minmax(0,1fr)] grid-flow-col")}>
            {stats.map((r) => (
              <div key={r.k} className={cn("flex min-w-0 flex-col gap-[5px] border-l border-black/[.07] px-3 pt-3 pb-[13px] first:border-l-0", ENTRANCE)}>
                <span className="kk">{r.k}</span>
                <span className="text-2xl leading-[26px] font-semibold tracking-[-.04em] whitespace-nowrap">
                  {r.v}
                  <small className="ml-[3px] font-mono text-[11px] font-normal tracking-normal text-[#6b6b73]">{r.u}</small>
                </span>
                <span className="block h-1.5 overflow-hidden rounded-[2px] bg-[rgba(63,115,80,.15)]">
                  <i className="block h-full rounded-[2px] bg-[#3f7350] transition-[width] duration-[400ms]" style={{ width: `${Math.min(100, r.p)}%` }} />
                </span>
                <span className="truncate text-[11px] leading-[14px] text-[#6b6b73]">{r.s}</span>
              </div>
            ))}
          </div>
          <div className={cn(CARD, "min-h-0")}>
            <div className="flex h-9 flex-none items-center justify-between border-b border-black/[.07] px-3.5">
              <span className="kk">
                :: 02 · <b>{late ? "plan na jutro" : "plan dnia"}</b>
              </span>
              <span className="kk">{plPlural(blocks.length, "blok", "bloki", "bloków")}</span>
            </div>
            {blocks.map((b) => (
              <div key={b.id} className={cn("flex h-[38px] flex-none items-center gap-2.5 border-t border-black/[.07] px-3.5 text-[12.5px] first-of-type:border-t-0", ENTRANCE)}>
                <span className="w-[58px] font-mono text-[11.5px] text-[#52525b]">{hhmm(b.start)}</span>
                <i className="size-2 flex-none rounded-[2px]" style={{ background: CATEGORY_COLORS[b.category] }} />
                <b className="min-w-0 flex-1 truncate font-medium">{b.title}</b>
              </div>
            ))}
            {blocks.length === 0 && (
              <span className="p-3.5 text-[12.5px] text-[#6b6b73]">
                {step === 1 ? "Pusty dzień. Ułożysz go w następnym kroku." : "Pusty dzień. Przeciągnij pierwszy blok na oś."}
              </span>
            )}
          </div>
          {habit && (
            <div className={cn(CARD, "flex-none", ENTRANCE)}>
              <div className="flex h-9 items-center justify-between border-b border-black/[.07] px-3.5">
                <span className="kk">
                  :: 03 · <b>nawyki</b>
                </span>
                <span className="kk">0/1</span>
              </div>
              <div className="flex h-[38px] items-center gap-2.5 px-3.5 text-[12.5px]">
                <span className="mr-0.5 size-4 flex-none rounded-[4px] border border-[#8a8a86] bg-white" />
                <b className="min-w-0 flex-1 truncate font-medium">{habit}</b>
                <span className="max-w-[260px] truncate text-[11px] text-[#6b6b73]">{when?.phrase}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
