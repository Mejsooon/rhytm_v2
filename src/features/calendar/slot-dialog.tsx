"use client";

// "Wybierz termin": one dialog for moving and duplicating blocks and workouts. It only picks a slot; the parent saves
// and closes it.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { hhmm } from "@/features/sport/model";
import { findClash } from "@/features/sport/plan-times";
import { DAYS, shortDay, weekRange } from "@/features/sport/week-model";
import { cn } from "@/lib/utils";
import { loadSlotBusy } from "./actions";
import { layoutDay } from "./day-layout";
import { clockText, dayPieces, firstSlot, isPast, latestStart, parseSlotTime, searchFrom, slotText, type Slot, type SlotBusy, type SlotItem } from "./slot-model";
import { tint } from "./time-grid";
import { useGridDrag } from "./use-grid-drag";
import { addDays, viewRange, weekdayOf } from "./view-range";

const HOUR = 44;
const COLUMNS = "grid grid-cols-[56px_repeat(7,minmax(0,1fr))]";
const NAV = "grid h-8 min-w-[34px] cursor-pointer place-items-center border-l border-black/10 bg-white px-2.5 text-[13.5px] font-medium outline-none first:border-l-0 hover:bg-[#f6f6f6] focus-visible:shadow-focus disabled:cursor-not-allowed disabled:text-[#a1a1aa]";
const box = (from: number, to: number) => ({ top: (from / 60) * HOUR + 1, height: Math.max(10, ((Math.min(1440, to) - from) / 60) * HOUR - 2) });

export function SlotDialog({
  item,
  duplicate = false,
  initial,
  today,
  nowMin,
  clock,
  weekStart,
  onPick,
  onClose,
  onCloseAutoFocus,
}: {
  item: SlotItem;
  duplicate?: boolean;
  // A suggested slot instead of the item's own place
  initial?: Slot;
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  weekStart: "mon" | "sun";
  onPick: (to: Slot) => Promise<unknown>;
  onClose: () => void;
  onCloseAutoFocus?: (e: Event) => void;
}) {
  const now = { today, nowMin };
  const weekOf = (d: IsoDate) => viewRange("tydzien", d, weekStart).from;
  // Taken once, so that the passing minutes do not move the preview
  const [from] = useState(() => (initial ? null : searchFrom(item, duplicate, now)));
  const [picked, setPicked] = useState<Slot | null>(initial ?? null);
  // What is typed in the time field; null = the time of the slot
  const [typed, setTyped] = useState<string | null>(null);
  const [week, setWeek] = useState<IsoDate | null>(null);
  const [hover, setHover] = useState<Slot | null>(null);
  // By the first day of the week, 14 days each; null = failed to load
  const [loaded, setLoaded] = useState<Record<IsoDate, SlotBusy[] | null>>({});
  const saving = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  // A copy opens on the week of its original, unless that day has passed
  const firstWeek = weekOf(duplicate && item.date >= today ? item.date : (from ?? initial?.date ?? item.date));
  const ready = from === null || loaded[firstWeek] !== undefined;
  // null while a free day is being searched, and when a copy has none in its week
  const slot = picked ?? (ready ? firstSlot(item, from, loaded[firstWeek] ?? [], duplicate ? addDays(firstWeek, 6) : undefined) : null);
  const shownWeek = week ?? (slot ? weekOf(slot.date) : firstWeek);
  const days = Array.from({ length: 7 }, (_, i) => addDays(shownWeek, i));
  const busyOf = (from: IsoDate) => loaded[from] ?? loaded[addDays(from, -7)];
  const known = busyOf(shownWeek);
  const busy = known ?? [];

  const missing = known || shownWeek in loaded ? null : shownWeek;
  const excludeKey = duplicate ? null : item.key;
  useEffect(() => {
    if (missing === null) return;
    // Kept by week, so an answer that comes after the week has changed is still useful
    loadSlotBusy(excludeKey, missing)
      .catch(() => ({ ok: false as const }))
      .then((r) => setLoaded((all) => ({ ...all, [missing]: r.ok ? r.busy : null })));
  }, [missing, excludeKey]);

  function choose(to: Slot) {
    if (isPast(to, now)) return;
    setPicked(to);
    setTyped(null);
    setHover(null);
    setWeek(weekOf(to.date));
  }
  // A workout may end after midnight, so its dragging is limited by the start alone; one that starts later keeps its time
  const limit = Math.max(latestStart(item), slot?.startMin ?? 0);
  const typedLimit = item.workout ? 1439 : latestStart(item);
  const dragged = { key: item.key, startMin: slot?.startMin ?? 0, durationMin: 1440 - limit };
  const { preview, startDrag, suppressClick } = useGridDrag<typeof dragged>({
    scroller,
    hourHeight: HOUR,
    onBlock: (_, r) => choose({ date: r.date, startMin: r.startMin }),
  });
  const shown = preview && !isPast(preview, now) ? preview : slot;

  // The first view: the chosen time with a few hours before it. In a ref, because the dialog mounts after the effects.
  const scrolled = useRef(false);
  function attachScroller(el: HTMLDivElement | null) {
    scroller.current = el;
    if (!el || scrolled.current) return;
    scrolled.current = true;
    el.scrollTop = (Math.min(480, Math.max(0, (slot ?? item).startMin - 300)) / 60) * HOUR - 6;
  }

  const pointAt = (e: MouseEvent<HTMLElement>, date: IsoDate): Slot => {
    const min = Math.floor((((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR) * 60) / 30) * 30;
    return { date, startMin: Math.min(latestStart(item), Math.max(0, min)) };
  };
  // On another day the preview is a new element, so the arrows would lose focus
  const block = useRef<HTMLButtonElement>(null);
  const byKey = useRef(false);
  useEffect(() => {
    if (byKey.current) block.current?.focus({ preventScroll: true });
    byKey.current = false;
    // A typed time may lie outside the visible hours
    if (picked) block.current?.scrollIntoView?.({ block: "nearest" });
  }, [picked]);
  function moveByKey(e: KeyboardEvent) {
    const step = { ArrowUp: [0, -15], ArrowDown: [0, 15], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!step || !slot) return;
    e.preventDefault();
    const to = { date: addDays(slot.date, step[0]), startMin: Math.min(limit, Math.max(0, slot.startMin + step[1])) };
    // A refused step changes nothing, so the flag would wait and take the focus from the time field
    byKey.current = !isPast(to, now);
    choose(to);
  }
  function type(text: string) {
    setTyped(text);
    const min = parseSlotTime(text);
    if (min === null || min > typedLimit) return;
    // With nothing picked yet, the typed time goes to the first day on screen that can still take it
    const date = slot?.date ?? days.find((d) => !isPast({ date: d, startMin: min }, now)) ?? days[6];
    setPicked({ date, startMin: min });
    setWeek(weekOf(date));
  }

  const typedMin = typed === null ? null : parseSlotTime(typed);
  const typedError =
    typed === null ? "" : typedMin === null ? "Wpisz godzinę, np. 18:30." : typedMin > typedLimit ? "Blok nie może przechodzić przez północ." : "";
  const isSame = !duplicate && slot?.date === item.date && slot.startMin === item.startMin;
  const clash = slot && findClash(busyOf(weekOf(slot.date)) ?? [], slot.date, slot.startMin, item.durationMin);
  const blocked = typedError || (slot && isPast(slot, now) ? "Ten termin już minął." : "");
  const message =
    blocked ||
    (clash && !isSame
      ? `Masz już „${clash.title}” (${clockText(clash.startMin, clock)}–${clockText(clash.endMin, clock)}). Możesz zapisać mimo to.`
      : known === null || (known === undefined && loaded[shownWeek] === null)
        ? "Nie udało się wczytać zajętych terminów."
        : ready && !slot
          ? "Kliknij miejsce w kalendarzu albo wpisz godzinę."
          : "");
  const span = (s: Slot) => `${clockText(s.startMin, clock)}–${clockText(s.startMin + item.durationMin, clock)}`;

  async function save() {
    if (saving.current || !slot) return;
    saving.current = true;
    setSubmitting(true);
    try {
      await onPick(slot);
    } catch {
      // The parent shows the save error (toast); here only the button is unlocked
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  }

  const verb = duplicate ? "Duplikuj" : "Przenieś";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        {...(onCloseAutoFocus && { onCloseAutoFocus })}
        onEscapeKeyDown={(e) => preview && e.preventDefault()}
        className="flex h-[min(760px,calc(100vh-48px))] w-[min(980px,calc(100vw-48px))] max-w-none flex-col gap-0 overflow-hidden rounded-[10px] border-black/[.07] bg-white p-0 outline-none sm:max-w-none"
      >
        <div className="flex items-start justify-between gap-4 pt-5 pr-[60px] pb-3.5 pl-6">
          <div className="min-w-0">
            <DialogTitle className="truncate text-lg leading-6 font-medium tracking-[-.01em]">{`${verb} „${item.title}”`}</DialogTitle>
            <DialogPrimitive.Description className="m-0 mt-[3px] text-sm leading-5 text-[#6b6b73]">
              {duplicate
                ? item.workout
                  ? "Kopia trafi do planu bez wyników."
                  : "Powstanie jednorazowa kopia z zadaniami do zrobienia."
                : item.recurring
                  ? "Przeniesiesz tylko ten dzień. Całą serię zmienisz w „Edytuj”."
                  : "Kliknij wolne miejsce albo przeciągnij blok."}
            </DialogPrimitive.Description>
          </div>
          <div className="flex flex-none items-center gap-3">
            <b aria-live="polite" className="text-sm font-medium tabular-nums">
              {weekRange(days[0], days[6])}
            </b>
            <div className="inline-flex overflow-hidden rounded-md border border-black/10 shadow-xs">
              <button type="button" aria-label="Poprzedni tydzień" className={NAV} disabled={shownWeek <= weekOf(today)} onClick={() => setWeek(addDays(shownWeek, -7))}>
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
              <button type="button" className={NAV} onClick={() => setWeek(weekOf(today))}>
                Dziś
              </button>
              <button type="button" aria-label="Następny tydzień" className={NAV} onClick={() => setWeek(addDays(shownWeek, 7))}>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div ref={attachScroller} className="min-h-0 flex-1 overflow-y-scroll border-y border-black/[.07]">
          <div className={cn(COLUMNS, "sticky top-0 z-[6] bg-white")}>
            <div className="border-b border-black/[.07]" />
            {days.map((d) => (
              <div key={d} className="flex h-[46px] items-center justify-center gap-1.5 border-b border-l border-black/[.07] font-mono text-xs tracking-[.06em] text-[#6b6b73] uppercase">
                <span>{DAYS[weekdayOf(d)]}</span>
                <b
                  className={cn(
                    "grid h-7 min-w-7 place-items-center rounded-md px-[5px] text-sm font-semibold tracking-normal text-[#18181b]",
                    d === today && "bg-[#18181b] text-white",
                    d < today && "font-medium text-[#6b6b73]",
                  )}
                >
                  {Number(d.slice(8))}
                </b>
              </div>
            ))}
          </div>
          <div className={COLUMNS}>
            <div aria-hidden="true">
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} style={{ height: HOUR }} className="-translate-y-[7px] pr-2 text-right font-mono text-xs leading-[14px] text-[#6b6b73] first:invisible">
                  {clockText(h * 60, clock)}
                </div>
              ))}
            </div>
            {days.map((d) => {
              const pieces = dayPieces(busy, d);
              const places = new Map(layoutDay(pieces.map((p) => ({ key: p.key, startMin: p.from, durationMin: p.to - p.from }))).map((p) => [p.key, p]));
              const pastMin = d < today ? 1440 : d === today ? nowMin : 0;
              const ghost = !preview && hover?.date === d && !isPast(hover, now) && !(slot?.date === d && hover.startMin < slot.startMin + item.durationMin && hover.startMin + 30 > slot.startMin) ? hover : null;
              return (
                <div
                  key={d}
                  data-column={d}
                  onClickCapture={suppressClick}
                  onClick={(e) => !(e.target as Element).closest("button") && choose(pointAt(e, d))}
                  onMouseMove={(e) => {
                    const at = pointAt(e, d);
                    if (hover?.date !== at.date || hover.startMin !== at.startMin) setHover(at);
                  }}
                  onMouseLeave={() => setHover(null)}
                  style={{ height: 24 * HOUR, backgroundImage: `repeating-linear-gradient(to bottom,#ececef 0 1px,transparent 1px ${HOUR}px)` }}
                  className={cn("relative border-l border-[#f0f0f2]", d < today ? "cursor-not-allowed" : "cursor-pointer")}
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 bg-[repeating-linear-gradient(135deg,rgba(0,0,0,.03)_0_6px,transparent_6px_12px)]"
                    style={{ height: (pastMin / 60) * HOUR }}
                  />
                  {d === today && <div className="pointer-events-none absolute inset-x-0 z-[3] border-t-2 border-[#d0682a]" style={{ top: (nowMin / 60) * HOUR }} />}
                  {pieces.map((p) => {
                    const c = tint(p.color);
                    const { col, cols } = places.get(p.key)!;
                    const minutes = p.to - p.from;
                    return (
                      <div
                        key={p.key}
                        className={cn("pointer-events-none absolute overflow-hidden rounded-md border px-[7px] py-1 opacity-75", minutes < 36 && "py-px")}
                        style={{ ...box(p.from, p.to), left: `calc(${(col / cols) * 100}% + 4px)`, width: `calc(${100 / cols}% - 8px)`, background: c.background, borderColor: c.border, color: c.text }}
                      >
                        <b className="block truncate text-xs leading-4 font-medium">{p.title}</b>
                        {minutes >= 54 && (
                          <small className="block font-mono text-[11px] leading-[15px] whitespace-nowrap">{`${clockText(p.from, clock)}–${clockText(p.to, clock)}`}</small>
                        )}
                      </div>
                    );
                  })}
                  {!duplicate && !isSame && item.date === d && (
                    <div className="pointer-events-none absolute inset-x-1 overflow-hidden rounded-md border border-dashed border-[#a1a1aa] bg-white/80 px-[7px] py-1 text-xs leading-4 text-[#52525b]" style={box(item.startMin, item.startMin + item.durationMin)}>
                      {`teraz ${clockText(item.startMin, clock)}`}
                    </div>
                  )}
                  {ghost && (
                    <div
                      className="pointer-events-none absolute inset-x-1 rounded-md border border-dashed border-black/35 bg-black/[.03] px-[7px] py-[3px] font-mono text-[11px] leading-[15px] text-[#52525b]"
                      style={box(ghost.startMin, ghost.startMin + item.durationMin)}
                    >
                      {span(ghost)}
                    </div>
                  )}
                  {shown?.date === d && (
                    <button
                      ref={block}
                      type="button"
                      aria-label={`${item.title}, ${shortDay(d)} ${span(shown)}. Strzałki zmieniają termin.`}
                      onPointerDown={(e) => startDrag(e, "move", { occurrence: dragged })}
                      onKeyDown={moveByKey}
                      style={box(shown.startMin, shown.startMin + item.durationMin)}
                      className={cn(
                        "absolute inset-x-[3px] z-[4] flex scroll-mt-[54px] scroll-mb-2 cursor-grab flex-col items-stretch justify-start overflow-hidden rounded-md bg-[#18181b] px-2 py-[5px] text-left text-white shadow-[0_0_0_2px_#fff,0_6px_16px_rgba(16,24,40,.28)] outline-none focus-visible:shadow-focus active:cursor-grabbing",
                        item.durationMin < 36 && "flex-row items-center justify-between gap-1.5 py-0",
                      )}
                    >
                      <b className="block truncate text-xs leading-4 font-semibold">{item.title}</b>
                      <small className="block font-mono text-[11px] leading-[15px] whitespace-nowrap">{span(shown)}</small>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2.5 py-3.5 pr-5 pl-6 text-sm">
          <span className="min-w-[92px] font-medium">{shown && shortDay(shown.date)}</span>
          <label className="flex items-center gap-2 text-[#52525b]">
            od
            <input
              inputMode="numeric"
              aria-label="Godzina startu"
              aria-invalid={typedError !== ""}
              disabled={!ready}
              value={(preview ? null : typed) ?? (shown ? hhmm(shown.startMin) : "")}
              onChange={(e) => type(e.target.value)}
              className="h-9 w-[76px] rounded-md border border-black/10 bg-white px-2.5 font-mono text-sm text-[#18181b] outline-none focus-visible:shadow-focus"
            />
          </label>
          <span className="font-mono text-[13px] text-[#52525b] tabular-nums">{shown && `do ${clockText(shown.startMin + item.durationMin, clock)}`}</span>
          <span role="status" className={cn("min-w-0 flex-1 pl-3.5 text-[13px] leading-[18px]", slot || known === undefined ? "text-[#8a4b08]" : "text-[#52525b]")}>
            {message}
          </span>
          <Button type="button" variant="outline" className="border-black/10" onClick={onClose}>
            Anuluj
          </Button>
          <Button type="button" disabled={submitting || !slot || blocked !== "" || isSame} onClick={() => void save()}>
            {shown && (preview || !isSame) ? `${verb} na ${slotText(shown, clock)}` : verb}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
