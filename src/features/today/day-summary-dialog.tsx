"use client";

// Okno „Podsumuj dzień” (CMDaySummary / CMToday: .sr, .sr-h, .sugl, .mvto, .sel-t, .sel-p) na shadcn Dialog,
// ToggleGroup i Select. Reguły: spec „Dziś v3”, sekcja „Okno „Podsumuj dzień””. Komponent tylko pokazuje i woła callbacki; zapis podpina rodzic.
import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Calendar, Star } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
// Przyciski stopki (.btng / .btn / .btnp z makiety, 32 px) na shadcn Button
const BTN_G = "h-8 px-[11px] hover:text-foreground";
const BTN_OBW = "h-8 border-input bg-white px-[11px] shadow-btn hover:bg-panel hover:text-foreground";
const BTN_P = "h-8 px-[11px] shadow-[0_1px_2px_rgba(0,0,0,.18)] hover:bg-primary-hover";
// Chip powodu jak Chip variant="solid" (zaznaczony = ciemne wypełnienie), jak dni w „Zostaw albo przenieś”
const POWOD =
  "h-7 rounded-[8px] border border-input bg-white px-[9px] text-foreground shadow-xs hover:bg-panel hover:text-foreground focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:shadow-none";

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
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[calc(100%-64px)] w-[min(680px,calc(100vw-32px))] flex-col gap-0 p-0 text-sm sm:max-w-none">
        <div className="flex-none px-6 pt-6 pr-14 pb-4">
          <DialogTitle className="m-0">Podsumuj dzień</DialogTitle>
          <DialogPrimitive.Description className="m-0 mt-1 text-sm text-muted-foreground">{opis}</DialogPrimitive.Description>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-6 pb-5">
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
                  <ToggleGroup
                    type="single"
                    aria-label={`Status: ${b.title}`}
                    value={w.s}
                    // Pojedynczy ToggleGroup pozwala odznaczyć wybór (""), a status musi zostać
                    onValueChange={(s) => s && ustaw(b, { s: s as Wybor["s"] })}
                    spacing={0.5}
                    className="flex-none rounded-[9px] bg-[#f0f0f2] p-[3px]"
                  >
                    {[
                      { value: "done", label: "Zrobione" },
                      { value: "missed", label: "Niezrobione" },
                      ...(sloty.length > 0 ? [{ value: "move", label: "Przenieś" }] : []),
                    ].map((o) => (
                      <ToggleGroupItem
                        key={o.value}
                        value={o.value}
                        className="h-[26px] rounded-[7px] px-2.5 text-xs text-[#52525b] hover:bg-transparent hover:text-[#18181b] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:bg-white data-[state=on]:text-[#18181b] data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                      >
                        {o.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
                <span className="flex items-center gap-1.5 pl-10 text-xs text-[#7a5a06]">
                  <Star size={12} aria-hidden="true" />
                  {`Sugestia: ${sug.verdict} — ${sug.detail}`}
                </span>
                {w.s === "missed" && (
                  <ToggleGroup
                    type="single"
                    aria-label="Powód"
                    value={w.reason ?? ""}
                    // Drugi klik w wybrany powód odznacza go ("" = bez powodu)
                    onValueChange={(r) => ustaw(b, { reason: (r || null) as MissReason | null })}
                    spacing={1.5}
                    className="flex-wrap pl-10"
                  >
                    {(Object.keys(POWODY) as MissReason[]).map((r) => (
                      <ToggleGroupItem key={r} value={r} className={POWOD}>
                        {POWODY[r]}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
                {w.s === "move" && cel && (
                  // .mvto: „Na” + .sel-t z wybraną propozycją; lista .sel-p w portalu nad oknem (z-[70])
                  <div className="flex items-center gap-2 pl-10">
                    <span className="block text-xs font-medium text-[#52525b]">Na</span>
                    <Select value={String(w.slot)} onValueChange={(v) => ustaw(b, { slot: Number(v) })}>
                      <SelectTrigger
                        aria-label={`Przenieś „${b.title}” na: ${cel.label}`}
                        className="min-h-10 min-w-0 flex-1 gap-2.5 rounded-[10px] border-[#e4e4e7] bg-white px-2.5 py-1.5 text-left text-[#18181b] shadow-none hover:border-[#c4c4cc] aria-expanded:border-[#3f7350] aria-expanded:shadow-[0_0_0_3px_rgba(63,115,80,.15)] data-[size=default]:h-auto"
                      >
                        <Calendar size={14} aria-hidden="true" className="flex-none text-[#71717a]" />
                        {/* Bez SelectValue: wyzwalacz pokazuje termin w dwóch liniach (.sel-t), nie kopię opcji */}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <b className="truncate text-[13px] font-medium tabular-nums">{cel.label}</b>
                          <span className="truncate text-[11px] leading-[14px] text-[#71717a]">{cel.why}</span>
                        </span>
                      </SelectTrigger>
                      <SelectContent
                        aria-label="Wolne terminy"
                        position="popper"
                        align="start"
                        sideOffset={6}
                        collisionPadding={8}
                        className="z-[70] rounded-[12px] border-[#e4e4e7] bg-white text-[#18181b] shadow-[0_14px_34px_rgba(16,24,40,.16)] data-[side=bottom]:translate-y-0"
                      >
                        <SelectGroup>
                          <SelectLabel className="px-2 pt-1.5 pb-1 text-[11px] font-medium text-[#71717a]">
                            Wolne terminy w kalendarzu
                          </SelectLabel>
                          {sloty.map((p, i) => (
                            <SelectItem
                              key={`${p.date}:${p.startMin}`}
                              value={String(i)}
                              // Ptaszek zielony z makiety; `!`, bo shadcn barwi svg na szaro regułą o wyższej specyficzności
                              className="cursor-pointer rounded-[8px] py-[7px] pl-2 text-[#18181b] focus:bg-[#f4f4f5] focus:text-[#18181b] data-[state=checked]:bg-[#f4f4f5] [&_svg]:text-[#2f5239]!"
                            >
                              {/* Termin w dwóch liniach (.sel-p): własna kolumna zamiast nadpisywania spanu Radix */}
                              <span className="flex min-w-0 flex-col">
                                <b className="truncate text-[13px] font-medium tabular-nums">{p.label}</b>{" "}
                                <span className="truncate text-[11px] leading-[14px] text-[#71717a]">{p.why}</span>
                              </span>
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            );
          })}
          {n === 0 && <p className="m-0 text-sm text-muted-foreground">Nic nie czeka na potwierdzenie.</p>}
        </div>
        <div className="flex flex-none flex-wrap items-center justify-end gap-2 rounded-b-[13px] border-t border-border bg-panel px-6 py-4">
          <Button type="button" variant="ghost" onClick={wszystkoZrobione} className={`${BTN_G} mr-auto`}>
            Resztę oznacz jako zrobione
          </Button>
          <Button type="button" variant="outline" onClick={onClose} className={BTN_OBW}>
            Później
          </Button>
          <Button type="button" onClick={zapisz} disabled={zajete || n === 0} className={BTN_P}>
            {`Zapisz (${n})`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
