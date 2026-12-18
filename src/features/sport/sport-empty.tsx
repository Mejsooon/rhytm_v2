import Link from "next/link";
import { ChartScatter, ClipboardList, Trophy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SportProfile } from "./load-sport";
import { plPlural } from "./model";
import { SportGlyph } from "./sport-icon";
import { formatNumber, ownSport } from "./week-model";

const CARD = "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const BTN = "border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground";
const BAR = "block h-2 rounded-full bg-[#ececef]";

export function SportEmpty({
  profile,
  onGym,
  onRun,
  onActivity,
}: {
  profile: SportProfile;
  onGym: () => void;
  onRun: () => void;
  onActivity: () => void;
}) {
  // Own sport in sessions, otherwise km of running and workouts (only those that are on)
  const own = ownSport(profile.tracked);
  const goals = own
    ? own.goal !== null && own.goal > 0
      ? [`${own.name} · ${plPlural(own.goal, "sesja", "sesje", "sesji")}`]
      : []
    : [
        ...(profile.kmGoalOn && profile.weeklyKmGoal > 0 ? [`Bieg · ${formatNumber(profile.weeklyKmGoal)} km`] : []),
        ...(profile.workoutsGoalOn && profile.weeklyWorkoutsGoal > 0 ? [`Treningi · ${profile.weeklyWorkoutsGoal}`] : []),
      ];
  const cards = [
    {
      Glyph: ClipboardList,
      color: "bg-[#eef1f5] text-[#334155]",
      title: "Treningi i szablony",
      description: "Serie i ciężary wpisujesz po treningu. Ulubiony plan zapiszesz jako szablon.",
      skeleton: (
        <div className="flex flex-col gap-[7px]">
          {[70, 52, 61].map((w) => (
            <i key={w} className={BAR} style={{ width: `${w}%` }} />
          ))}
        </div>
      ),
    },
    {
      Glyph: ChartScatter,
      color: "bg-[#fff1e8] text-[#9a3412]",
      title: "Biegi i cel tygodnia",
      description: "Dystans, czas i tempo. Ustawisz cel kilometrów, a pasek pokaże, ile zostało.",
      skeleton: (
        <div className="flex h-10 items-end gap-2">
          {[40, 65, 30, 80, 55].map((h) => (
            <i key={h} className="block flex-1 rounded-t-[4px] bg-[#ececef]" style={{ height: `${h}%` }} />
          ))}
        </div>
      ),
    },
    {
      Glyph: Trophy,
      color: "bg-[#fdf4d7] text-[#7a5a06]",
      title: "Rekordy",
      description: "Szacowany 1RM i najlepsze czasy liczą się same. Nowy rekord dostanie plakietkę.",
      skeleton: (
        <div className="flex flex-col gap-[7px]">
          {[58, 44, 66].map((w) => (
            <i key={w} className={BAR} style={{ width: `${w}%` }} />
          ))}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]">
        <span className="kk">:: 01 · Sport · nowe konto</span>
        <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
          Sport<span className="text-[#8a8a86]"> / jeszcze bez treningów</span>
        </h2>
        <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">Zapisz pierwszy trening, a tu pojawią się cele tygodnia, liczby i rekordy.</p>
      </div>

      <section
        aria-labelledby="sport-start"
        className={cn(CARD, "flex flex-col items-center gap-2.5 bg-[radial-gradient(ellipse_at_top,#f6faf7,#fff_70%)] px-6 pt-11 pb-9 text-center [animation-delay:60ms]")}
      >
        <div aria-hidden="true" className="flex gap-2.5">
          {(
            [
              ["run", "#fff1e8", "#9a3412"],
              ["gym", "#eef1f5", "#334155"],
              ["other", "#eef2fd", "#1d3b8f"],
            ] as const
          ).map(([kind, bg, ink], i) => (
            <span
              key={kind}
              className={cn("grid size-12 place-items-center rounded-[14px] shadow-[0_1px_2px_rgba(16,24,40,.06)]", i === 1 && "-translate-y-1.5")}
              style={{ background: bg, color: ink }}
            >
              <SportGlyph kind={kind} size={22} />
            </span>
          ))}
        </div>
        <h2 id="sport-start" className="m-0 mt-1.5 text-2xl leading-[30px] font-medium tracking-[-.02em]">
          Zacznij od pierwszego treningu
        </h2>
        <p className="m-0 mb-1.5 max-w-[520px] text-sm leading-5 text-[#52525b]">
          Zapisz bieg, trening na siłowni albo inny sport. Statystyki, rekordy i kalendarz sportu pojawią się po pierwszym wpisie.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={onGym}>Zapisz trening na siłowni</Button>
          <Button variant="outline" className={BTN} onClick={onRun}>
            Zapisz bieg
          </Button>
          <Button variant="outline" className={BTN} onClick={onActivity}>
            Inny sport
          </Button>
        </div>
        <Link href="/sport/szablony" className="mt-1 rounded-sm text-xs text-[#18181b] underline decoration-[#d4d4d8] underline-offset-[3px] outline-none focus-visible:shadow-focus">
          albo najpierw przygotuj szablony treningów
        </Link>
      </section>

      <div className="grid grid-cols-3 gap-4">
        {cards.map(({ Glyph, color, title, description, skeleton }, i) => (
          <section key={title} className={cn(CARD, "flex flex-col gap-2 p-[18px]")} style={{ animationDelay: `${120 + 40 * i}ms` }}>
            <span aria-hidden="true" className={cn("grid size-[30px] place-items-center rounded-md", color)}>
              <Glyph className="size-[15px]" />
            </span>
            <b className="font-semibold">{title}</b>
            <span className="text-sm leading-5 text-[#52525b]">{description}</span>
            {/* The skeleton is decoration: screen readers skip it */}
            <div aria-hidden="true" className="mt-2 rounded-[10px] bg-[#fafafa] p-3">
              {skeleton}
            </div>
          </section>
        ))}
      </div>

      <section aria-labelledby="sport-goals" className={cn(CARD, "flex flex-wrap items-center justify-between gap-3 px-[18px] py-4 [animation-delay:240ms]")}>
        <div>
          <b id="sport-goals" className="block font-semibold">
            Ustaw cele tygodnia
          </b>
          <span className="text-sm leading-5 text-[#52525b]">
            Ile km biegu i ile treningów chcesz robić? Możesz to zmienić w Ustawieniach → Twój sport.
          </span>
        </div>
        <div className="flex items-center gap-2">
          {goals.map((c) => (
            <span key={c} className="inline-flex h-6 items-center rounded-[4px] bg-[#f4f4f5] px-[9px] text-xs font-medium whitespace-nowrap text-[#52525b]">
              {c}
            </span>
          ))}
          <Button asChild variant="outline" size="sm" className={cn(BTN, "h-8 px-3 text-[13.5px]")}>
            <Link href="/ustawienia/ogolne">{goals.length > 0 ? "Zmień cele" : "Ustaw cele"}</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
