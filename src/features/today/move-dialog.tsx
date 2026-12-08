"use client";

// Okno „Zostaw albo przenieś” (CMMoveBlock: .opt, .slot, .rd, .subp, .chipb, .own). Reguły: spec „Dziś v3”,
// sekcja „Okno „Zostaw albo przenieś””. Komponent tylko pokazuje i woła callbacki; zapis podpina rodzic.
import { useRef, useState } from "react";

import { Button, Chip, FormDialog, Segment, TimePicker } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { dayChoices, freeStarts, moveProposals, slotShort, type Busy } from "./slots-model";
import { POWODY, type MissReason, type TodayBlock } from "./status-model";

const DNI = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];

// .opt / .slot: karta-opcja z kółkiem .rd; zaznaczona = zielona ramka i tło
const OPT =
  "group flex w-full cursor-pointer items-start gap-3 rounded-[12px] border border-[#e4e4e7] bg-white px-3.5 py-3 text-left text-foreground outline-none hover:border-[#c4c4cc] focus-visible:shadow-focus aria-checked:border-[#3f7350] aria-checked:bg-[#f6faf7] aria-checked:shadow-[0_0_0_1px_#3f7350]";
const SLOT = "py-[9px] px-3";
const RD =
  "mt-0.5 size-4 flex-none rounded-full border-[1.5px] border-[#a1a1aa] bg-white group-aria-checked:border-[5px] group-aria-checked:border-[#3f7350]";
const SUB = "mt-px block text-xs leading-4 text-[#71717a]";
const SUBP = "flex flex-col gap-1.5 pt-1 pr-1 pb-1.5 pl-[42px]";
const LBL = "block text-xs font-medium text-[#52525b]";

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
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${block.title} — niezrobione?`}
      description={opis}
      contentClassName="min-[800px]:w-[min(540px,calc(100vw-32px))]"
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Anuluj
          </Button>
          <Button type="button" variant="primary" onClick={zapisz} disabled={zajete}>
            {napis}
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Co zrobić z blokiem" className="flex flex-col gap-2">
        <button type="button" role="radio" aria-checked={opcja === "leave"} onClick={() => setOpcja("leave")} className={OPT}>
          <span aria-hidden="true" className={RD} />
          <span>
            <b className="block font-medium">Zostaw jako niezrobiony</b>{" "}
            <span className={SUB}>Zostanie w historii i w statystykach jako niezrobiony.</span>
          </span>
        </button>
        {opcja === "leave" && (
          <div className={SUBP}>
            <span className={LBL}>Powód (opcjonalnie)</span>
            <div role="group" aria-label="Powód" className="flex flex-wrap gap-1.5">
              {(Object.keys(POWODY) as MissReason[]).map((r) => (
                <Chip key={r} variant="solid" selected={powod === r} onClick={() => setPowod(powod === r ? null : r)}>
                  {POWODY[r]}
                </Chip>
              ))}
            </div>
          </div>
        )}
        <button type="button" role="radio" aria-checked={opcja === "move"} onClick={() => setOpcja("move")} className={OPT}>
          <span aria-hidden="true" className={RD} />
          <span>
            <b className="block font-medium">Przenieś na inny termin</b>{" "}
            <span className={SUB}>Podpowiadamy wolne miejsca w kalendarzu albo wybierzesz własny termin.</span>
          </span>
        </button>
        {opcja === "move" && (
          <div className={SUBP}>
            {czesciowo && (
              <>
                <span className={LBL}>Co przenieść?</span>
                <Segment
                  ariaLabel="Co przenieść"
                  value={zakres}
                  onChange={setZakres}
                  options={[
                    { value: "rest", label: `Tylko niezrobione zadania (${block.tasksTotal - block.tasksDone})` },
                    { value: "all", label: "Cały blok" },
                  ]}
                />
              </>
            )}
            <span className={`${LBL} mt-1.5`}>Propozycje</span>
            <div role="radiogroup" aria-label="Propozycje terminu" className="flex flex-col gap-1.5">
              {propozycje.map((p, i) => (
                <button
                  key={`${p.date}:${p.startMin}`}
                  type="button"
                  role="radio"
                  aria-checked={slot === i}
                  onClick={() => setSlot(i)}
                  className={`${OPT} ${SLOT}`}
                >
                  <span aria-hidden="true" className={RD} />
                  <span>
                    <b className="block font-medium tabular-nums">{p.label}</b>{" "}
                    <span className={SUB}>{p.why}</span>
                  </span>
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={slot === "own"}
                onClick={() => setSlot("own")}
                className={`${OPT} ${SLOT}`}
              >
                <span aria-hidden="true" className={RD} />
                <span>
                  <b className="block font-medium">Własny termin</b>{" "}
                  <span className={SUB}>Wybierz dzień i godzinę startu.</span>
                </span>
              </button>
            </div>
            {slot === "own" && (
              // .own: dzień na całą szerokość, pod nim start, podpis i wolne starty tego dnia
              <div className="mt-1 flex flex-wrap items-end gap-x-3.5 gap-y-2.5">
                <div className="flex basis-full flex-col gap-1.5">
                  <span className={LBL}>Dzień</span>
                  <div role="group" aria-label="Dzień" className="flex flex-wrap gap-1.5">
                    {dayChoices(today).map((d) => (
                      <Chip
                        key={d.date}
                        variant="solid"
                        selected={wlasny.date === d.date}
                        onClick={() => setWlasny({ ...wlasny, date: d.date })}
                      >
                        {d.label}
                      </Chip>
                    ))}
                  </div>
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
                            <div role="group" aria-label="Wolne w kalendarzu" className="flex flex-wrap gap-1.5">
                              {wolne.map((s) => (
                                <Chip
                                  key={s}
                                  variant="solid"
                                  selected={wlasny.startMin === s}
                                  onClick={() => {
                                    setWlasny({ ...wlasny, startMin: s });
                                    close();
                                  }}
                                  className="tabular-nums"
                                >
                                  {godz(s)}
                                </Chip>
                              ))}
                            </div>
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
      </div>
    </FormDialog>
  );
}
