"use client";

// Okno „Podsumuj dzień” (CMDaySummary / CMToday: .sr, .sr-h, .sugl, .mvto, .sel-t, .sel-p). Reguły: spec „Dziś v3”,
// sekcja „Okno „Podsumuj dzień””. Komponent tylko pokazuje i woła callbacki; zapis podpina rodzic.
import { useRef, useState } from "react";
import { Popover } from "radix-ui";
import { Calendar, Check, ChevronDown, Star } from "lucide-react";

import { Button, Chip, FormDialog, Segment } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { DNI_PELNE, MIESIACE_DOP } from "@/features/calendar/mobile/pl";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { rowsForm } from "@/features/pages/rows-label";
import { formatClockTime } from "@/lib/time/timezones";
import { blocksCountLabel } from "./model";
import { moveProposals, type Busy, type Proposal } from "./slots-model";
import type { saveDaySummary } from "./status-actions";
import { POWODY, pendingBlocks, suggestion, type MissReason, type TodayBlock } from "./status-model";
import { CHIP_KATEGORII } from "./today-stats";

type Pozycja = Parameters<typeof saveDaySummary>[0]["items"][number];
type Wybor = { s: "done" | "missed" | "move"; reason: MissReason | null; slot: number };

const DNI = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];
const CHIP_INNE = { bg: "#f4f4f5", fg: "#3f3f46" };

export function DaySummaryDialog({
  blocks,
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
  busy: Busy[];
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  evening: boolean;
  // Kolor i skrót chipu wiersza (.it-c); bez kategorii szary chip z tytułu
  categories?: CategoryRow[];
  onSave: (items: Pozycja[]) => Promise<void>;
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
  const [otwarty, setOtwarty] = useState<string | null>(null);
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
  const ustaw = (b: TodayBlock, zmiana: Partial<Wybor>) =>
    setWybory((w) => ({ ...w, [b.key]: { ...(w[b.key] ?? wyborOf(b)), ...zmiana } }));

  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const wczoraj = addDays(today, -1);
  const dzien = (d: IsoDate) =>
    d === today ? "dziś" : d === wczoraj ? "wczoraj" : `${DNI[weekdayOf(d) - 1]} ${Number(d.slice(8))}.${Number(d.slice(5, 7))}`;
  const chip = (b: TodayBlock) => {
    const k = categories.find((c) => c.id === b.categoryId) ?? null;
    const kolor = (k && CHIP_KATEGORII[k.color.toLowerCase()]) ?? CHIP_INNE;
    const skrot = (k?.name ?? b.title).slice(0, 2);
    return (
      <span
        aria-hidden="true"
        className="grid size-[30px] flex-none place-items-center rounded-[8px] text-xs font-semibold"
        style={{ background: kolor.bg, color: kolor.fg }}
      >
        {skrot.charAt(0).toUpperCase() + skrot.slice(1)}
      </span>
    );
  };

  const n = lista.length;
  const czeka = `${blocksCountLabel(n)} ${rowsForm(n) === "few" ? "czekają" : "czeka"} na decyzję`;
  const opis = evening
    ? `${DNI_PELNE[weekdayOf(today)]}, ${Number(today.slice(8))} ${MIESIACE_DOP[Number(today.slice(5, 7)) - 1]} · ${czeka}`
    : `${blocksCountLabel(n)} z dziś i wczoraj ${rowsForm(n) === "few" ? "czekają" : "czeka"} na decyzję`;

  function wszystkoZrobione() {
    setWybory(Object.fromEntries(lista.map((b) => [b.key, { ...wyborOf(b), s: "done" as const }])));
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
      await onSave(pozycje);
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
      title="Podsumuj dzień"
      description={opis}
      contentClassName="min-[800px]:w-[min(680px,calc(100vw-32px))]"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={wszystkoZrobione} className="mr-auto">
            Resztę oznacz jako zrobione
          </Button>
          <Button type="button" onClick={onClose}>
            Później
          </Button>
          <Button type="button" variant="primary" onClick={zapisz} disabled={zajete || n === 0}>
            {`Zapisz (${n})`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5">
        {lista.map((b) => {
          const w = wyborOf(b);
          const sloty = slotyOf(b);
          const sug = suggestion(b);
          const cel = sloty[w.slot];
          return (
            // .sr: wiersz bloku; chipy, sugestia i „Na” wcięte o 40 px pod tytuł
            <div key={b.key} className="flex flex-col gap-2 rounded-[12px] border border-[#f0f0f2] p-3">
              <div className="flex items-center gap-2.5">
                {chip(b)}
                <span className="min-w-0 flex-1">
                  <b className="block overflow-hidden font-medium text-ellipsis whitespace-nowrap text-[#18181b]">
                    {b.title}
                  </b>{" "}
                  <span className="block overflow-hidden text-xs text-ellipsis whitespace-nowrap text-[#71717a] tabular-nums">
                    {`${dzien(b.day)} ${godz(b.startMin)}–${godz(b.startMin + b.durationMin)}${b.tasksTotal > 0 ? ` · ${b.tasksDone}/${b.tasksTotal} zadań` : ""}`}
                  </span>
                </span>
                <Segment
                  ariaLabel={`Status: ${b.title}`}
                  value={w.s}
                  onChange={(s) => ustaw(b, { s })}
                  options={[
                    { value: "done" as const, label: "Zrobione" },
                    { value: "missed" as const, label: "Niezrobione" },
                    ...(sloty.length > 0 ? [{ value: "move" as const, label: "Przenieś" }] : []),
                  ]}
                />
              </div>
              <span className="flex items-center gap-1.5 pl-10 text-xs text-[#7a5a06]">
                <Star size={12} aria-hidden="true" />
                {`Sugestia: ${sug.verdict} — ${sug.detail}`}
              </span>
              {w.s === "missed" && (
                <div role="group" aria-label="Powód" className="flex flex-wrap gap-1.5 pl-10">
                  {(Object.keys(POWODY) as MissReason[]).map((r) => (
                    <Chip
                      key={r}
                      variant="solid"
                      selected={w.reason === r}
                      onClick={() => ustaw(b, { reason: w.reason === r ? null : r })}
                    >
                      {POWODY[r]}
                    </Chip>
                  ))}
                </div>
              )}
              {w.s === "move" && cel && (
                // .mvto: „Na” + .sel-t z wybraną propozycją; lista .sel-p w portalu (nie ginie w przewijanym oknie)
                <div className="flex items-center gap-2 pl-10">
                  <span className="block text-xs font-medium text-[#52525b]">Na</span>
                  <Popover.Root open={otwarty === b.key} onOpenChange={(o) => setOtwarty(o ? b.key : null)}>
                    <Popover.Trigger asChild>
                      <button
                        type="button"
                        aria-haspopup="listbox"
                        aria-label={`Przenieś „${b.title}” na: ${cel.label}`}
                        className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#e4e4e7] bg-white px-2.5 py-1.5 text-left text-[#18181b] hover:border-[#c4c4cc] aria-expanded:border-[#3f7350] aria-expanded:shadow-[0_0_0_3px_rgba(63,115,80,.15)]"
                      >
                        <Calendar size={14} aria-hidden="true" className="flex-none text-[#71717a]" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <b className="truncate text-[13px] font-medium tabular-nums">{cel.label}</b>
                          <span className="truncate text-[11px] leading-[14px] text-[#71717a]">{cel.why}</span>
                        </span>
                        <ChevronDown size={14} aria-hidden="true" className="flex-none text-[#71717a]" />
                      </button>
                    </Popover.Trigger>
                    <Popover.Portal>
                      <Popover.Content
                        align="start"
                        sideOffset={6}
                        collisionPadding={8}
                        style={{ width: "var(--radix-popover-trigger-width)" }}
                        className="z-[70] rounded-[12px] border border-[#e4e4e7] bg-white p-1 shadow-[0_14px_34px_rgba(16,24,40,.16)] outline-none"
                      >
                        <div role="listbox" aria-label="Wolne terminy">
                          <span className="block px-2 pt-1.5 pb-1 text-[11px] font-medium text-[#71717a]">
                            Wolne terminy w kalendarzu
                          </span>
                          {sloty.map((p, i) => (
                            <button
                              key={`${p.date}:${p.startMin}`}
                              type="button"
                              role="option"
                              aria-selected={w.slot === i}
                              onClick={() => {
                                ustaw(b, { slot: i });
                                setOtwarty(null);
                              }}
                              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left text-[#18181b] hover:bg-[#f4f4f5] aria-selected:bg-[#f4f4f5]"
                            >
                              <span className="flex min-w-0 flex-1 flex-col">
                                <b className="truncate text-[13px] font-medium tabular-nums">{p.label}</b>{" "}
                                <span className="truncate text-[11px] leading-[14px] text-[#71717a]">{p.why}</span>
                              </span>
                              {w.slot === i && (
                                <Check size={14} strokeWidth={2.5} color="#2f5239" aria-hidden="true" className="flex-none" />
                              )}
                            </button>
                          ))}
                        </div>
                      </Popover.Content>
                    </Popover.Portal>
                  </Popover.Root>
                </div>
              )}
            </div>
          );
        })}
        {n === 0 && <p className="m-0 text-sm text-muted-foreground">Nic nie czeka na potwierdzenie.</p>}
      </div>
    </FormDialog>
  );
}
