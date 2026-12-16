"use client";

// Belki trybów nad tabelą „Przebiegu dnia” (CMTodayFlow: .ban, .ban-l; spec makiety §4, spec Decyzje 5–6):
// wieczór („Czas na podsumowanie” / „Dzień podsumowany”) i dzień wolny („Wolny dzień”, „Z szablonu dnia”,
// „Podpowiedzi na dziś” z „Na dziś ⇄ Dodane”). Dzień wolny sam zapisuje zmiany i pokazuje toasty z „Cofnij”.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { changeOccurrence, createBlock } from "@/features/calendar/actions";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { Checks, Habit } from "@/features/habits/model";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { pendingLabel } from "./model";
import { todaySuggestions } from "./slots-model";
import { moveOccurrence, restoreOccurrence } from "./status-actions";
import type { TodayBlock } from "./status-model";
import { TemplateDialog } from "./template-dialog";
import { PASTEL } from "./today-stats";
import type { templateBlocks } from "./flow-model";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const BELKA = "mx-6 mb-2 rounded-lg border px-4 py-3.5";
const BTN = "h-9 rounded-md px-4";

export function EveningBanner({
  clock,
  pending,
  meals,
  tomorrow,
  onSummary,
}: {
  // „22:05”
  clock: string;
  pending: number;
  // Posiłki z dziś bez odhaczenia
  meals: number;
  // Pierwszy jutrzejszy blok („Jutro o 07:00: Poranna rutyna.”)
  tomorrow: { time: string; title: string } | null;
  onSummary: () => void;
}) {
  const gotowe = pending + meals === 0;
  const ile = pendingLabel(pending, meals);
  const czeka = `${ile[0].toLocaleUpperCase("pl")}${ile.slice(1)}. Zajmie to minutę.`;
  return (
    <div
      className={cn(
        BELKA,
        gotowe ? "border-[rgba(63,115,80,.3)] bg-[rgba(63,115,80,.06)]" : "border-[rgba(208,104,42,.3)] bg-[rgba(208,104,42,.05)]",
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className={cn("kk", gotowe ? "text-[#2f5239]" : "text-[#b45309]")}>Koniec dnia · {clock}</span>
          <b className="text-base font-semibold tracking-[-.01em]">{gotowe ? "Dzień podsumowany" : "Czas na podsumowanie"}</b>
          <p className="m-0 text-[13.5px] text-[#52525b]">
            {gotowe ? `Dobranoc.${tomorrow ? ` Jutro o ${tomorrow.time}: ${tomorrow.title}.` : ""}` : czeka}
          </p>
        </div>
        {!gotowe && (
          <Button className={cn(BTN, "shadow-none")} onClick={onSummary}>
            Podsumuj dzień
          </Button>
        )}
      </div>
    </div>
  );
}

export function FreeDayBanner({
  today,
  nowMin,
  clock,
  blocks,
  occurrences,
  habits,
  checks,
  weekStart,
  categories,
  templates,
  weekdayName,
  onAdd,
}: {
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  blocks: TodayBlock[];
  occurrences: Occurrence[];
  habits: Habit[];
  checks: Checks;
  weekStart: "mon" | "sun";
  categories: CategoryRow[];
  templates: ReturnType<typeof templateBlocks>;
  // „Wtorek”
  weekdayName: string;
  onAdd: () => void;
}) {
  const router = useRouter();
  // Podpowiedzi liczone raz: po „Na dziś” blok jest już dziś i model by go nie zaproponował, a wiersz ma zostać z „Dodane”
  const [podpowiedzi] = useState(() =>
    todaySuggestions({ blocks, habits, checks, weekStart, today, nowMin }).map((s) => ({
      s,
      b: blocks.find((b) => b.key === s.key) ?? null,
      seria: occurrences.find((o) => o.key === s.key)?.recurring ?? false,
    })),
  );
  // Dodane z tej sesji: „Cofnij” dla każdej podpowiedzi
  const [dodane, setDodane] = useState<Record<string, () => Promise<ActionResult>>>({});
  const [szablon, setSzablon] = useState(false);
  const [zajete, setZajete] = useState<string | null>(null);

  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const zostalo = Math.max(0, 1380 - nowMin);
  const ile = `${Math.floor(zostalo / 60) ? `${Math.floor(zostalo / 60)} h ` : ""}${zostalo % 60} min`;
  const kolor = (categoryId: string | null, nawyk: boolean) => {
    if (nawyk) return "#3f7350";
    const k = categories.find((c) => c.id === categoryId);
    return k ? (PASTEL[k.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };

  // Toast przekazuje odwrotność wprost: jego domknięcie ma stan sprzed dodania, a belka mogła już zniknąć
  async function cofnij(key: string, tytul: string, odwrot = dodane[key]) {
    if (!odwrot) return;
    setZajete(key);
    const w = await odwrot().catch(() => null);
    setZajete(null);
    if (!w?.ok) {
      toast.error(w?.message ?? BLAD_ZAPISU);
      return;
    }
    setDodane((d) => {
      const reszta = { ...d };
      delete reszta[key];
      return reszta;
    });
    toast(`„${tytul}” usunięte z dziś`, { duration: 6000 });
    router.refresh();
  }

  async function naDzis(p: (typeof podpowiedzi)[number]) {
    const { s, b, seria } = p;
    setZajete(s.key);
    let odwrot: (() => Promise<ActionResult>) | null = null;
    if (s.block && b) {
      const w = await moveOccurrence({ ...s.block, to: { date: today, startMin: s.startMin }, scope: "all" }).catch(() => null);
      if (w?.ok) {
        const blok = s.block;
        const poprzedni = {
          status: b.status === "done" || b.status === "partial" || b.status === "missed" ? b.status : null,
          reason: b.reason,
          decidedAt: b.decidedAt,
          moves: b.moves,
          movedAt: b.movedAt,
        };
        // Wystąpienie serii zachowuje klucz, blok jednorazowy dostaje dzisiejszą datę
        odwrot = () =>
          restoreOccurrence({
            blockId: blok.blockId,
            date: seria ? blok.date : today,
            to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
            status: poprzedni,
          });
      } else toast.error(w?.message ?? BLAD_ZAPISU);
    } else {
      const w = await createBlock({
        title: s.title,
        categoryId: null,
        date: today,
        startMin: s.startMin,
        durationMin: s.durationMin,
        recurrence: null,
        note: "",
        remind: true,
      }).catch(() => null);
      if (w?.ok && w.id) {
        const id = w.id;
        odwrot = () => changeOccurrence({ blockId: id, date: today, scope: "this", delete: true, discard: true });
      } else toast.error((w && !w.ok && w.message) || BLAD_ZAPISU);
    }
    setZajete(null);
    if (!odwrot) return;
    const cofniecie = odwrot;
    setDodane((d) => ({ ...d, [s.key]: cofniecie }));
    toast(`„${s.title}” na dziś, ${godz(s.startMin)}–${godz(s.startMin + s.durationMin)}`, {
      duration: 6000,
      action: { label: "Cofnij", onClick: () => void cofnij(s.key, s.title, cofniecie) },
    });
    router.refresh();
  }

  return (
    <div className={cn(BELKA, "border-black/[.07] bg-black/[.02]")}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="kk">Dziś bez bloków · {godz(nowMin)}</span>
          <b className="text-base font-semibold tracking-[-.01em]">Wolny dzień</b>
          <p className="m-0 text-[13.5px] text-[#52525b]">
            {zostalo > 0
              ? `Nic nie zaplanowane. Odpocznij albo wstaw coś w wolny czas — od teraz do 23:00 masz ${ile}.`
              : "Nic nie zaplanowane. Odpocznij."}
          </p>
        </div>
        <div className="flex flex-none gap-2">
          <Button className={cn(BTN, "shadow-none")} onClick={onAdd}>
            Dodaj blok
          </Button>
          <Button variant="outline" className={BTN} disabled={templates.length === 0} onClick={() => setSzablon(true)}>
            Z szablonu dnia
          </Button>
        </div>
      </div>
      {podpowiedzi.length > 0 && (
        <>
          <span className="kk mt-3.5 mb-1.5 block">Podpowiedzi na dziś</span>
          <ul className="m-0 flex list-none flex-col border-t border-black/[.07] p-0">
            {podpowiedzi.map((p) => {
              const on = p.s.key in dodane;
              return (
                <li
                  key={p.s.key}
                  className="grid min-h-11 grid-cols-[8px_minmax(0,180px)_minmax(0,1fr)_auto] items-center gap-3 border-b border-black/[.07] text-sm last:border-b-0"
                >
                  <i aria-hidden="true" className="size-2 rounded-[3px]" style={{ background: kolor(p.s.categoryId, p.s.habitId !== null) }} />
                  <b className="truncate font-medium">{p.s.title}</b>
                  <span className={cn("font-mono text-xs text-muted-foreground", on && "text-[#2f5239]")}>
                    {on ? `dodane na dziś · ${godz(p.s.startMin)}–${godz(p.s.startMin + p.s.durationMin)}` : p.s.meta}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-pressed={on}
                    disabled={zajete === p.s.key}
                    className="h-8 px-3 aria-pressed:border-[rgba(63,115,80,.35)] aria-pressed:bg-[rgba(63,115,80,.08)] aria-pressed:text-[#2f5239]"
                    onClick={() => void (on ? cofnij(p.s.key, p.s.title) : naDzis(p))}
                  >
                    {on ? "Dodane" : "Na dziś"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {szablon && (
        <TemplateDialog
          items={templates}
          categories={categories}
          clock={clock}
          today={today}
          weekdayName={weekdayName}
          onClose={() => setSzablon(false)}
        />
      )}
    </div>
  );
}
