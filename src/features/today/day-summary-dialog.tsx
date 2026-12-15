"use client";

// Okno „Podsumuj dzień” (CMDaySummary: .dlg-sum, .sm-r, .tg, .chip, .sm-pick, .sm-mv; spec makiety §5) na shadcn
// Dialog i ToggleGroup. Komponent tylko pokazuje i woła callbacki; zapis podpina rodzic.
import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DNI_PELNE, MIESIACE_DOP } from "@/features/calendar/pl";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { MealToConfirm } from "@/features/food/load-food";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { pendingLabel } from "./model";
import { CHIP } from "./move-dialog";
import { moveProposals, type Busy, type Proposal } from "./slots-model";
import type { saveDaySummary } from "./status-actions";
import { POWODY, pendingBlocks, suggestion, type MissReason, type TodayBlock } from "./status-model";
import { PASTEL } from "./today-stats";

type Pozycja = Parameters<typeof saveDaySummary>[0]["items"][number];
type Wybor = { s: "done" | "missed" | "move"; reason: MissReason | null; slot: number };

const DNI = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

// Posiłek bez wyboru zostaje do potwierdzenia na jutro, więc nie ma go w zapisie
export type MealChoice = { id: string; status: "eaten" | "skipped" };

export function DaySummaryDialog({
  blocks,
  meals = [],
  busy,
  today,
  nowMin,
  clock,
  evening,
  categories = [],
  onSave,
  onClose,
}: {
  blocks: TodayBlock[];
  meals?: MealToConfirm[];
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  evening: boolean;
  // Kolor kropki wiersza
  categories?: CategoryRow[];
  onSave: (items: Pozycja[], meals: MealChoice[]) => Promise<void>;
  onClose: () => void;
}) {
  const lista = pendingBlocks(blocks, today);
  // Propozycje liczone raz na otwarcie okna (jak w „Zostaw albo przenieś”)
  const [propozycje] = useState(
    () =>
      new Map<string, Proposal[]>(
        lista.map((b) => [
          b.key,
          moveProposals({ durationMin: b.durationMin, sameStartMin: b.startMin, busy, today, nowMin, clock }),
        ]),
      ),
  );
  const [wybory, setWybory] = useState<Record<string, Wybor>>({});
  const [posilki, setPosilki] = useState<Record<string, MealChoice["status"] | null>>({});
  // Wiersz z otwartą listą „Zmień termin” (okno robi się szersze)
  const [zmiana, setZmiana] = useState<string | null>(null);
  // Zapis w toku: ref blokuje drugi klik w tej samej klatce, stan rysuje `disabled`
  const wToku = useRef(false);
  const [zajete, setZajete] = useState(false);

  const slotyOf = (b: TodayBlock) => propozycje.get(b.key) ?? [];
  // Start = domyślny wybór z sugestii; bez wolnych terminów „Przenieś” znika, a start to Niezrobione
  const wyborOf = (b: TodayBlock): Wybor => {
    if (wybory[b.key]) return wybory[b.key];
    const pick = suggestion(b).pick;
    return { s: pick === "move" && slotyOf(b).length === 0 ? "missed" : pick, reason: null, slot: 0 };
  };
  const ustaw = (b: TodayBlock, zm: Partial<Wybor>) =>
    setWybory((w) => ({ ...w, [b.key]: { ...(w[b.key] ?? wyborOf(b)), ...zm } }));

  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const wczoraj = addDays(today, -1);
  const dzien = (d: IsoDate) =>
    d === today ? "Dziś" : d === wczoraj ? "Wczoraj" : `${DNI[weekdayOf(d) - 1]} ${Number(d.slice(8))}.${Number(d.slice(5, 7))}`;
  const kolor = (b: TodayBlock) => {
    const k = categories.find((c) => c.id === b.categoryId);
    return k ? (PASTEL[k.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };

  // „ · 2/3 zadań”; z nawykami w bloku: „ · 3/4 zadań i nawyków”
  const postep = (b: TodayBlock) => {
    const wszystkie = b.tasksTotal + b.habitsTotal;
    if (wszystkie === 0) return "";
    const czego = b.habitsTotal === 0 ? "zadań" : b.tasksTotal === 0 ? "nawyków" : "zadań i nawyków";
    return ` · ${b.tasksDone + b.habitsDone}/${wszystkie} ${czego}`;
  };

  const n = lista.length;
  const wybranePosilki = meals.flatMap((m): MealChoice[] => {
    const status = posilki[m.id];
    return status ? [{ id: m.id, status }] : [];
  });
  const doZapisu = n + wybranePosilki.length;
  const czeka = pendingLabel(n, meals.length);
  const opis = evening
    ? `${DNI_PELNE[weekdayOf(today)]}, ${Number(today.slice(8))} ${MIESIACE_DOP[Number(today.slice(5, 7)) - 1]} · ${czeka}`
    : `${czeka} (z dziś i wczoraj)`;

  function wszystkoZrobione() {
    setWybory(Object.fromEntries(lista.map((b) => [b.key, { ...wyborOf(b), s: "done" as const }])));
    // „Resztę”: posiłek oznaczony już jako pominięty zostaje pominięty
    setPosilki((p) => Object.fromEntries(meals.map((m) => [m.id, p[m.id] ?? "eaten"])));
  }

  async function zapisz() {
    if (wToku.current) return;
    wToku.current = true;
    setZajete(true);
    const pozycje = lista.map((b): Pozycja => {
      const w = wyborOf(b);
      if (w.s === "done") return { blockId: b.blockId, date: b.origDate, status: "done" };
      if (w.s === "missed") return { blockId: b.blockId, date: b.origDate, status: "missed", reason: w.reason };
      const cel = slotyOf(b)[w.slot];
      return { blockId: b.blockId, date: b.origDate, status: "move", to: { date: cel.date, startMin: cel.startMin } };
    });
    try {
      await onSave(pozycje, wybranePosilki);
    } catch {
      // Błąd zapisu pokazuje rodzic (toast); tu tylko odblokowujemy przycisk
    } finally {
      wToku.current = false;
      setZajete(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn(
          "flex max-h-[calc(100vh-48px)] w-[560px] flex-col gap-2.5 overflow-auto p-6 transition-[width] duration-300 ease-[cubic-bezier(.16,1,.3,1)] sm:max-w-[calc(100vw-48px)]",
          zmiana && "w-[900px]",
        )}
      >
        <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">Podsumuj dzień</DialogTitle>
        <DialogPrimitive.Description className="m-0 mb-1.5 text-sm text-[#6b6b73]">{opis}</DialogPrimitive.Description>
        {n + meals.length === 0 && (
          <p className="my-3 text-sm text-muted-foreground">Nic nie czeka na potwierdzenie.</p>
        )}
        {n > 0 && (
          <ul className="m-0 mt-1 flex list-none flex-col p-0">
            {lista.map((b) => {
              const w = wyborOf(b);
              const sloty = slotyOf(b);
              const sug = suggestion(b);
              const cel = sloty[w.slot];
              const meta = `${dzien(b.day)} ${godz(b.startMin)}–${godz(b.startMin + b.durationMin)}${postep(b)}`;
              return (
                // .sm-r
                <li key={b.key} className="flex flex-col gap-2 border-t border-black/[.07] py-3 first:border-t-0">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <i aria-hidden="true" className="size-2 flex-none self-center rounded-[3px]" style={{ background: kolor(b) }} />
                    <b className="font-medium whitespace-nowrap">{b.title}</b>
                    <span className="truncate font-mono text-[11.5px] text-muted-foreground tabular-nums">{meta}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      aria-label={`Status: ${b.title}`}
                      value={w.s}
                      // Pojedynczy ToggleGroup pozwala odznaczyć wybór (""), a status musi zostać
                      onValueChange={(s) => s && ustaw(b, { s: s as Wybor["s"] })}
                    >
                      <ToggleGroupItem value="done" className="h-8 px-3">
                        Zrobione
                      </ToggleGroupItem>
                      <ToggleGroupItem value="missed" className="h-8 px-3">
                        Niezrobione
                      </ToggleGroupItem>
                      {sloty.length > 0 && (
                        <ToggleGroupItem value="move" className="h-8 px-3">
                          Przenieś
                        </ToggleGroupItem>
                      )}
                    </ToggleGroup>
                    <span className="text-[12.5px] text-muted-foreground">{`Sugestia: ${sug.verdict} — ${sug.detail}`}</span>
                  </div>
                  {w.s === "missed" && (
                    <ToggleGroup
                      type="single"
                      aria-label={`Powód: ${b.title}`}
                      value={w.reason ?? ""}
                      // Drugi klik w wybrany powód odznacza go ("" = bez powodu)
                      onValueChange={(r) => ustaw(b, { reason: (r || null) as MissReason | null })}
                      spacing={1.5}
                      className="flex-wrap"
                    >
                      {(Object.keys(POWODY) as MissReason[]).map((r) => (
                        <ToggleGroupItem key={r} value={r} className={CHIP}>
                          {POWODY[r]}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  )}
                  {w.s === "move" && cel && zmiana !== b.key && (
                    <div className="flex items-center gap-2 text-[13px]">
                      <span className="kk">Na</span>
                      <b className="font-medium whitespace-nowrap tabular-nums">{cel.label}</b>
                      <Button type="button" variant="ghost" size="sm" className="h-8 px-3" onClick={() => setZmiana(b.key)}>
                        Zmień termin
                      </Button>
                    </div>
                  )}
                  {w.s === "move" && zmiana === b.key && (
                    <div role="group" aria-label={`Wolne terminy: ${b.title}`} className="grid grid-cols-3 gap-1.5">
                      {sloty.map((p, i) => (
                        <button
                          key={`${p.date}:${p.startMin}`}
                          type="button"
                          aria-pressed={i === w.slot}
                          onClick={() => {
                            ustaw(b, { slot: i });
                            setZmiana(null);
                          }}
                          className={cn(
                            "flex cursor-pointer flex-col items-start gap-0.5 rounded-md border border-black/[.07] bg-white px-2 py-1.5 text-left whitespace-nowrap transition-colors outline-none hover:bg-black/[.03] focus-visible:shadow-focus",
                            i === w.slot && "border-[#18181b] shadow-[inset_0_0_0_1px_#18181b]",
                          )}
                        >
                          <b className="text-[12.5px] font-medium tabular-nums">{p.label}</b>
                          <small className="text-[11.5px] text-muted-foreground">{p.why}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {meals.length > 0 && (
          // .sm-ml
          <div className={cn("flex flex-col", n > 0 && "mt-1 border-t border-black/[.07] pt-3")}>
            <span className="kk">Posiłki do potwierdzenia</span>
            <ul className="m-0 mt-1 flex list-none flex-col p-0">
              {meals.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 border-t border-black/[.07] py-2 first:border-t-0">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <b className="truncate font-medium">{m.name}</b>
                    <span className="flex-none font-mono text-[11.5px] text-muted-foreground tabular-nums">{`${m.meal} · ${m.kcal} kcal`}</span>
                  </div>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    aria-label={`Posiłek: ${m.name}`}
                    value={posilki[m.id] ?? ""}
                    // Drugi klik odznacza: posiłek znowu bez decyzji
                    onValueChange={(s) => setPosilki((p) => ({ ...p, [m.id]: (s || null) as MealChoice["status"] | null }))}
                    className="flex-none"
                  >
                    <ToggleGroupItem value="eaten" className="h-8 px-3">
                      Zjedzone
                    </ToggleGroupItem>
                    <ToggleGroupItem value="skipped" className="h-8 px-3">
                      Pominięte
                    </ToggleGroupItem>
                  </ToggleGroup>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-2 flex items-center gap-2">
          {n + meals.length > 0 && (
            <Button type="button" variant="ghost" onClick={wszystkoZrobione}>
              Resztę oznacz jako zrobione
            </Button>
          )}
          <span className="flex-1" />
          <Button type="button" variant="outline" onClick={onClose}>
            Później
          </Button>
          <Button type="button" onClick={zapisz} disabled={zajete || doZapisu === 0}>
            {`Zapisz (${doZapisu})`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
