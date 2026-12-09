"use client";

// Okno „Zostaw albo przenieś” (CMMoveBlock: .opt, .slot, .rd, .subp, .chipb, .own) na shadcn Dialog, RadioGroup
// i ToggleGroup. Reguły: spec „Dziś v3”, sekcja „Okno „Zostaw albo przenieś””. Komponent tylko pokazuje i woła
// callbacki; zapis podpina rodzic.
import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { TimePicker } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { dayChoices, freeStarts, moveProposals, slotShort, type Busy } from "./slots-model";
import { POWODY, type MissReason, type TodayBlock } from "./status-model";

const DNI = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

// .opt / .slot: karta-opcja (label) z kółkiem .rd; zaznaczona = zielona ramka i tło
const OPT =
  "flex w-full cursor-pointer items-start gap-3 rounded-[12px] border border-[#e4e4e7] bg-white px-3.5 py-3 text-left text-foreground hover:border-[#c4c4cc] has-focus-visible:shadow-focus has-data-[state=checked]:border-[#3f7350] has-data-[state=checked]:bg-[#f6faf7] has-data-[state=checked]:shadow-[0_0_0_1px_#3f7350]";
const SLOT = "py-[9px] px-3";
// .rd: puste kółko, zaznaczone = gruba zielona obwódka; kropka shadcn schowana, bo makieta jej nie ma
const RD =
  "mt-0.5 size-4 border-[1.5px] border-[#a1a1aa] bg-white shadow-none focus-visible:ring-0 data-[state=checked]:border-[5px] data-[state=checked]:border-[#3f7350] [&_svg]:hidden";
const SUB = "mt-px block text-xs leading-4 text-[#71717a]";
const SUBP = "flex flex-col gap-1.5 pt-1 pr-1 pb-1.5 pl-[42px]";
const LBL = "block text-xs font-medium text-[#52525b]";
// .seg: szare tło, wybrana opcja to biała pigułka
const SEG = "rounded-[9px] bg-[#f0f0f2] p-[3px]";
const SEG_BTN =
  "h-7 rounded-[7px] px-3 text-[#52525b] hover:bg-transparent hover:text-[#18181b] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:bg-white data-[state=on]:text-[#18181b] data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.08)]";
// Przyciski stopki (.btn / .btnp z makiety, 32 px) na shadcn Button
const BTN_OBW = "h-8 border-input bg-white px-[11px] shadow-btn hover:bg-panel hover:text-foreground";
const BTN_P = "h-8 px-[11px] shadow-[0_1px_2px_rgba(0,0,0,.18)] hover:bg-primary-hover";
// Chip dnia, powodu i wolnego startu jak Chip variant="solid" (zaznaczony = ciemne wypełnienie)
const DZIEN =
  "h-7 rounded-[8px] border border-input bg-white px-[9px] text-foreground shadow-xs hover:bg-panel hover:text-foreground focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-none";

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
  // Wejście z „Zaproponuj termin”: od razu „Własny termin” z tym dniem i godziną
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
  const wolne = freeStarts({ day: wlasny.date, durationMin: block.durationMin, busy, today, nowMin });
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
      <DialogContent className="flex max-h-[calc(100%-64px)] w-[min(540px,calc(100vw-32px))] flex-col gap-0 p-0 text-sm sm:max-w-none">
        <div className="flex-none px-6 pt-6 pr-14 pb-4">
          <DialogTitle className="m-0">{`${block.title} — niezrobione?`}</DialogTitle>
          <DialogPrimitive.Description className="m-0 mt-1 text-sm text-muted-foreground">{opis}</DialogPrimitive.Description>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-5">
          <RadioGroup
            aria-label="Co zrobić z blokiem"
            value={opcja}
            onValueChange={(v) => setOpcja(v as "leave" | "move")}
            className="flex flex-col gap-2"
          >
            <label className={OPT}>
              <RadioGroupItem value="leave" className={RD} />
              <span>
                <b className="block font-medium">Zostaw jako niezrobiony</b>{" "}
                <span className={SUB}>Zostanie w historii i w statystykach jako niezrobiony.</span>
              </span>
            </label>
            {opcja === "leave" && (
              <div className={SUBP}>
                <span className={LBL}>Powód (opcjonalnie)</span>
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
                    <ToggleGroupItem key={r} value={r} className={DZIEN}>
                      {POWODY[r]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            )}
            <label className={OPT}>
              <RadioGroupItem value="move" className={RD} />
              <span>
                <b className="block font-medium">Przenieś na inny termin</b>{" "}
                <span className={SUB}>Podpowiadamy wolne miejsca w kalendarzu albo wybierzesz własny termin.</span>
              </span>
            </label>
            {opcja === "move" && (
              <div className={SUBP}>
                {czesciowo && (
                  <>
                    <span className={LBL}>Co przenieść?</span>
                    <ToggleGroup
                      type="single"
                      aria-label="Co przenieść"
                      value={zakres}
                      // Pojedynczy ToggleGroup pozwala odznaczyć wybór (""), a zakres musi zostać
                      onValueChange={(v) => v && setZakres(v as "all" | "rest")}
                      spacing={0.5}
                      className={SEG}
                    >
                      <ToggleGroupItem value="rest" className={SEG_BTN}>
                        {`Tylko niezrobione zadania (${block.tasksTotal - block.tasksDone})`}
                      </ToggleGroupItem>
                      <ToggleGroupItem value="all" className={SEG_BTN}>
                        Cały blok
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </>
                )}
                <span className={`${LBL} mt-1.5`}>Propozycje</span>
                <RadioGroup
                  aria-label="Propozycje terminu"
                  value={String(slot)}
                  onValueChange={(v) => setSlot(v === "own" ? "own" : Number(v))}
                  className="flex flex-col gap-1.5"
                >
                  {propozycje.map((p, i) => (
                    <label key={`${p.date}:${p.startMin}`} className={`${OPT} ${SLOT}`}>
                      <RadioGroupItem value={String(i)} className={RD} />
                      <span>
                        <b className="block font-medium tabular-nums">{p.label}</b>{" "}
                        <span className={SUB}>{p.why}</span>
                      </span>
                    </label>
                  ))}
                  <label className={`${OPT} ${SLOT}`}>
                    <RadioGroupItem value="own" className={RD} />
                    <span>
                      <b className="block font-medium">Własny termin</b>{" "}
                      <span className={SUB}>Wybierz dzień i godzinę startu.</span>
                    </span>
                  </label>
                </RadioGroup>
                {slot === "own" && (
                  // .own: dzień na całą szerokość, pod nim start, podpis i wolne starty tego dnia
                  <div className="mt-1 flex flex-wrap items-end gap-x-3.5 gap-y-2.5">
                    <div className="flex basis-full flex-col gap-1.5">
                      <span className={LBL}>Dzień</span>
                      <ToggleGroup
                        type="single"
                        aria-label="Dzień"
                        value={wlasny.date}
                        onValueChange={(v) => v && setWlasny({ ...wlasny, date: v as IsoDate })}
                        spacing={1.5}
                        className="flex-wrap"
                      >
                        {dayChoices(today).map((d) => (
                          <ToggleGroupItem key={d.date} value={d.date} className={DZIEN}>
                            {d.label}
                          </ToggleGroupItem>
                        ))}
                      </ToggleGroup>
                    </div>
                    <div className="flex flex-col items-start gap-1.5">
                      <span className={LBL}>Start</span>
                      <TimePicker
                        ariaLabel="Godzina startu"
                        clock={clock}
                        value={`${String(Math.floor(wlasny.startMin / 60)).padStart(2, "0")}:${String(wlasny.startMin % 60).padStart(2, "0")}`}
                        onChange={(v) => setWlasny({ ...wlasny, startMin: Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)) })}
                        // Makieta: godziny 06–23 co 15 min, w stopce dymku „Wolne w kalendarzu”; wybór startu zamyka dymek
                        hours={[6, 23]}
                        minuteStep={15}
                        // Bez wolnych startów zostaje zwykłe „Gotowe”
                        footer={
                          wolne.length === 0
                            ? undefined
                            : (close) => (
                              <div className="flex flex-col gap-1.5">
                                <span className={LBL}>Wolne w kalendarzu</span>
                                <ToggleGroup
                                  type="single"
                                  aria-label="Wolne w kalendarzu"
                                  value={String(wlasny.startMin)}
                                  // Wybór startu zamyka dymek; klik w już wybrany start ("") też
                                  onValueChange={(v) => {
                                    if (v) setWlasny({ ...wlasny, startMin: Number(v) });
                                    close();
                                  }}
                                  spacing={1.5}
                                  className="flex-wrap"
                                >
                                  {wolne.map((s) => (
                                    <ToggleGroupItem key={s} value={String(s)} className={`${DZIEN} tabular-nums`}>
                                      {godz(s)}
                                    </ToggleGroupItem>
                                  ))}
                                </ToggleGroup>
                              </div>
                            )
                        }
                      />
                    </div>
                    <span className="pb-2 text-sm text-muted-foreground tabular-nums">
                      {`do ${godz(wlasny.startMin + block.durationMin)} · ${czas}, tyle co blok`}
                    </span>
                  </div>
                )}
              </div>
            )}
          </RadioGroup>
        </div>
        <div className="flex flex-none flex-wrap items-center justify-end gap-2 rounded-b-[13px] border-t border-border bg-panel px-6 py-4">
          <Button type="button" variant="outline" onClick={onClose} className={BTN_OBW}>
            Anuluj
          </Button>
          <Button type="button" onClick={zapisz} disabled={zajete} className={BTN_P}>
            {napis}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
