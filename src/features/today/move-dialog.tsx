"use client";

// Okno „Zostaw albo przenieś” (CMMoveBlock: .dlg-mv, .rg, .rgi, .tg, .chip, .mv-own; spec makiety §5) na shadcn
// Dialog, RadioGroup i ToggleGroup. Komponent tylko pokazuje i woła callbacki; zapis podpina rodzic.
import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { dayChoices, freeStarts, moveProposals, slotShort, type Busy } from "./slots-model";
import { POWODY, type MissReason, type TodayBlock } from "./status-model";

const DNI = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];
// Godziny startu „Własnego terminu” z makiety; dochodzą do nich wolne starty dnia
const STARTY = [420, 600, 780, 900, 1050, 1200];

// .rgi: karta-opcja z kółkiem; zaznaczona = czarna ramka
export const RGI =
  "flex cursor-pointer items-start gap-2.5 rounded-lg border border-black/[.07] bg-white px-3 py-2.5 text-left hover:bg-black/[.02] has-focus-visible:shadow-focus has-data-[state=checked]:border-[#18181b]";
const RGI_B = "block text-sm font-medium whitespace-nowrap";
const RGI_S = "mt-0.5 block text-[12.5px] whitespace-nowrap text-muted-foreground";
// .chip: 30 px, wybrany czarny; .chip.free z kropką „wolne w kalendarzu”
export const CHIP =
  "h-[30px] rounded-md border border-black/10 bg-white px-2.5 text-[13px] text-[#3f3f46] shadow-xs hover:bg-black/[.03] hover:text-[#3f3f46] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white";
export const KROPKA =
  "relative pl-5 before:absolute before:top-1/2 before:left-[9px] before:-mt-[3px] before:size-1.5 before:rounded-[2px] before:bg-[#3f7350] data-[state=on]:before:bg-[#86cfa0]";

export function MoveDialog({
  block,
  busy,
  today,
  nowMin,
  clock,
  categoryName,
  initialOwn,
  onLeave,
  onMove,
  onClose,
}: {
  block: TodayBlock;
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  categoryName: string | null;
  // Wejście z „05 · Wniosek”: od razu „Własny termin” z tym dniem i godziną
  initialOwn?: { date: IsoDate; startMin: number };
  onLeave: (reason: MissReason | null) => Promise<void>;
  onMove: (to: { date: IsoDate; startMin: number }, scope: "all" | "rest") => Promise<void>;
  onClose: () => void;
}) {
  const [propozycje] = useState(() =>
    moveProposals({ durationMin: block.durationMin, sameStartMin: block.startMin, busy, today, nowMin, clock }),
  );
  // „Co przenieść?” tylko, gdy część zadań jest zrobiona, a część nie
  const czesciowo = block.tasksDone > 0 && block.tasksDone < block.tasksTotal;
  const [opcja, setOpcja] = useState<"leave" | "move">("move");
  const [powod, setPowod] = useState<MissReason | null>(null);
  const [zakres, setZakres] = useState<"all" | "rest">(czesciowo ? "rest" : "all");
  const [slot, setSlot] = useState<number | "own">(initialOwn || propozycje.length === 0 ? "own" : 0);
  // Własny termin startuje od pierwszej propozycji (wolne miejsce), bez niej: jutro o tej samej porze
  const [wlasny, setWlasny] = useState(
    () => initialOwn ?? propozycje[0] ?? { date: addDays(today, 1), startMin: block.startMin },
  );
  // Zapis w toku: ref blokuje drugi klik w tej samej klatce, stan rysuje `disabled`
  const wToku = useRef(false);
  const [zajete, setZajete] = useState(false);

  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const h = Math.floor(block.durationMin / 60);
  const m = block.durationMin % 60;
  const czas = h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
  const wczoraj = addDays(today, -1);
  const dzien =
    block.day === today
      ? "Dziś"
      : block.day === wczoraj
        ? "Wczoraj"
        : `${DNI[weekdayOf(block.day) - 1]} ${Number(block.day.slice(8))}.${Number(block.day.slice(5, 7))}`;
  const opis = [
    `${dzien} ${godz(block.startMin)}–${godz(block.startMin + block.durationMin)}`,
    categoryName,
    block.tasksTotal > 0 ? `${block.tasksDone}/${block.tasksTotal} zadań` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const cel = slot === "own" ? wlasny : propozycje[slot];
  // Chipy startu: godziny z makiety + wolne starty dnia; kropka = blok mieści się bez nakładania
  const najwczesniej = wlasny.date === today ? nowMin + 15 : 0;
  const wolny = (s: number) =>
    s >= najwczesniej &&
    s + block.durationMin <= 1440 &&
    !busy.some((b) => b.day === wlasny.date && b.startMin < s + block.durationMin && b.endMin > s);
  const starty = [
    ...new Set([...STARTY, ...freeStarts({ day: wlasny.date, durationMin: block.durationMin, busy, today, nowMin }), wlasny.startMin]),
  ]
    .filter((s) => s >= najwczesniej || s === wlasny.startMin)
    .sort((a, b) => a - b);
  const napis =
    opcja === "leave" ? "Zostaw jako niezrobiony" : `Przenieś na ${slotShort(cel.date, cel.startMin, today, clock)}`;

  async function zapisz() {
    if (wToku.current) return;
    wToku.current = true;
    setZajete(true);
    try {
      if (opcja === "leave") await onLeave(powod);
      else await onMove({ date: cel.date, startMin: cel.startMin }, czesciowo ? zakres : "all");
    } catch {
      // Błąd zapisu pokazuje rodzic (toast); tu tylko odblokowujemy przycisk
    } finally {
      wToku.current = false;
      setZajete(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[560px] flex-col gap-2.5 overflow-auto p-6 sm:max-w-[560px]">
        <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">{`${block.title} — niezrobione?`}</DialogTitle>
        <DialogPrimitive.Description className="m-0 mb-1.5 font-mono text-sm text-[#6b6b73] tabular-nums">
          {opis}
        </DialogPrimitive.Description>
        <RadioGroup
          aria-label="Co zrobić z blokiem"
          value={opcja}
          onValueChange={(v) => setOpcja(v as "leave" | "move")}
          className="mb-1.5 gap-1.5"
        >
          <label className={RGI}>
            <RadioGroupItem value="leave" className="mt-0.5" />
            <span>
              <b className={RGI_B}>Zostaw jako niezrobiony</b>{" "}
              <small className={RGI_S}>Zostanie w historii i w statystykach jako niezrobiony.</small>
            </span>
          </label>
          <label className={RGI}>
            <RadioGroupItem value="move" className="mt-0.5" />
            <span>
              <b className={RGI_B}>Przenieś na inny termin</b>{" "}
              <small className={RGI_S}>Podpowiadamy wolne miejsca w kalendarzu albo wybierzesz własny termin.</small>
            </span>
          </label>
        </RadioGroup>

        {opcja === "leave" ? (
          <div className="flex flex-col gap-2.5">
            <span className="kk mt-1">Powód (opcjonalnie)</span>
            <ToggleGroup
              type="single"
              aria-label="Powód"
              value={powod ?? ""}
              // Drugi klik w wybrany powód odznacza go ("" = bez powodu)
              onValueChange={(v) => setPowod((v || null) as MissReason | null)}
              spacing={1.5}
              className="flex-wrap"
            >
              {(Object.keys(POWODY) as MissReason[]).map((r) => (
                <ToggleGroupItem key={r} value={r} className={CHIP}>
                  {POWODY[r]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {czesciowo && (
              <>
                <span className="kk mt-1">Co przenieść?</span>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  aria-label="Co przenieść"
                  value={zakres}
                  // Pojedynczy ToggleGroup pozwala odznaczyć wybór (""), a zakres musi zostać
                  onValueChange={(v) => v && setZakres(v as "all" | "rest")}
                  className="self-start"
                >
                  <ToggleGroupItem value="rest" className="h-8 px-3">
                    {`Tylko niezrobione zadania (${block.tasksTotal - block.tasksDone})`}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="all" className="h-8 px-3">
                    Cały blok
                  </ToggleGroupItem>
                </ToggleGroup>
              </>
            )}
            <span className="kk mt-1">Propozycje</span>
            <RadioGroup
              aria-label="Propozycje terminu"
              value={String(slot)}
              onValueChange={(v) => setSlot(v === "own" ? "own" : Number(v))}
              className="mb-1.5 gap-1.5"
            >
              {propozycje.map((p, i) => (
                <label key={`${p.date}:${p.startMin}`} className={RGI}>
                  <RadioGroupItem value={String(i)} className="mt-0.5" />
                  <span>
                    <b className={cn(RGI_B, "tabular-nums")}>{p.label}</b>{" "}
                    <small className={cn(RGI_S, i === 0 && "text-[#2f5239]")}>{p.why}</small>
                  </span>
                </label>
              ))}
              <label className={RGI}>
                <RadioGroupItem value="own" className="mt-0.5" />
                <span>
                  <b className={RGI_B}>Własny termin</b>{" "}
                  <small className={RGI_S}>Wybierz dzień i godzinę startu.</small>
                </span>
              </label>
            </RadioGroup>
            {slot === "own" && (
              // .mv-own: dzień, start z kropkami wolnych miejsc i koniec bloku
              <div className="flex flex-col gap-2.5 rounded-lg border border-black/[.07] bg-black/[.02] p-3">
                <span className="kk">Dzień</span>
                <ToggleGroup
                  type="single"
                  aria-label="Dzień"
                  value={wlasny.date}
                  onValueChange={(v) => v && setWlasny({ ...wlasny, date: v as IsoDate })}
                  spacing={1.5}
                  className="flex-wrap"
                >
                  {dayChoices(today).map((d) => (
                    <ToggleGroupItem key={d.date} value={d.date} className={CHIP}>
                      {d.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <span className="kk">Start · kropka = wolne w kalendarzu</span>
                <ToggleGroup
                  type="single"
                  aria-label="Godzina startu"
                  value={String(wlasny.startMin)}
                  onValueChange={(v) => v && setWlasny({ ...wlasny, startMin: Number(v) })}
                  spacing={1.5}
                  className="flex-wrap"
                >
                  {starty.map((s) => (
                    <ToggleGroupItem
                      key={s}
                      value={String(s)}
                      aria-label={`${godz(s)}${wolny(s) ? ", wolne" : ""}`}
                      className={cn(CHIP, "font-mono tabular-nums", wolny(s) && KROPKA)}
                    >
                      {godz(s)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <span className="font-mono text-xs text-[#52525b] tabular-nums">
                  {`do ${godz(wlasny.startMin + block.durationMin)} · ${czas}, tyle co blok`}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Anuluj
          </Button>
          <Button type="button" onClick={zapisz} disabled={zajete}>
            {napis}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
