"use client";

// Step 2: planning the day on the 7–23 axis. Suggestions can be dragged or clicked, the bottom edge of a block changes
// its length, arrow keys move it by a quarter, Delete removes it.
import { useEffect, useRef, useState } from "react";
import { CalendarDays, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  CATEGORY_COLORS,
  DAY_FROM,
  DAY_TO,
  firstFree,
  hhmm,
  lengthLabel,
  MAX_BLOCKS,
  nearestFree,
  overlaps,
  parseOwnBlock,
  QUARTER,
  resizedEnd,
  suggestions,
  type CategoryName,
  type DraftBlock,
  type OnboardingDraft,
  type Suggestion,
} from "../model";
import { StepHeading } from "./parts";

// 32 px per hour
const PX = 32 / 60;
const HOURS = [7, 9, 11, 13, 15, 17, 19, 21];
// The movement from which a click becomes a drag
const DRAG_THRESHOLD_PX = 5;

type Dragged = { title: string; category: CategoryName; duration: number; at: number | null; x: number; y: number; id?: string };

const position = (start: number, end: number, category: CategoryName) =>
  ({
    top: (start - DAY_FROM) * PX + 1,
    height: (end - start) * PX - 2,
    "--c": CATEGORY_COLORS[category],
    "--lh": `${Math.max(8, Math.min(26, (end - start) * PX - 2))}px`,
  }) as React.CSSProperties;

const BLOCK =
  "absolute right-2 left-[58px] z-[2] flex items-start gap-2 overflow-hidden rounded-[5px] border-l-[3px] border-[var(--c)] bg-[color-mix(in_srgb,var(--c)_13%,#fff)] pr-1 pl-[9px] text-[12.5px] leading-[var(--lh)] font-medium text-[#18181b] select-none";

export function StepDay({
  draft,
  onChange,
  nowMin,
  late,
}: {
  draft: OnboardingDraft;
  onChange: (next: OnboardingDraft) => void;
  nowMin: number;
  // In the evening tomorrow is planned: the whole axis is free
  late: boolean;
}) {
  const axis = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The click that ends a drag on the same button adds nothing
  const didDrag = useRef(false);
  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);

  const { blocks } = draft;
  const min = firstFree(late ? null : nowMin);
  const list = suggestions(draft.goals, draft.sports, blocks);

  // After a removal the focus returns to the axis, not to the top of the page
  function remove(b: DraftBlock) {
    save(blocks.filter((x) => x.id !== b.id));
    axis.current?.focus();
  }

  const save = (next: DraftBlock[]) => onChange({ ...draft, blocks: [...next].sort((a, b) => a.start - b.start) });

  function insert(s: Suggestion, at: number) {
    const start = nearestFree(blocks, at, s.duration, min);
    if (start === null || blocks.length >= MAX_BLOCKS) {
      toast(`Na osi nie ma już miejsca na „${s.title}”.`);
      return;
    }
    save([...blocks, { id: crypto.randomUUID(), title: s.title, category: s.category, start, end: start + s.duration }]);
  }

  // The minute of the day under the pointer and whether the pointer is over the axis
  function underPointer(e: PointerEvent | React.PointerEvent) {
    const r = axis.current!.getBoundingClientRect();
    return {
      over: e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom,
      min: DAY_FROM + (e.clientY - r.top) / PX,
    };
  }

  function track(onMove: (e: PointerEvent) => void, onEnd: (cancelled: boolean) => void) {
    const cleanUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      document.body.style.cursor = "";
      detach.current = null;
    };
    const drop = () => {
      cleanUp();
      onEnd(false);
    };
    const cancel = () => {
      cleanUp();
      onEnd(true);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    detach.current = cleanUp;
  }

  // From the list: a card follows the pointer, and the axis shows where it will land
  function dragFromList(s: Suggestion, e: React.PointerEvent) {
    if (e.button !== 0) return;
    const [x0, y0] = [e.clientX, e.clientY];
    let at: number | null = null;
    didDrag.current = false;
    track(
      (m) => {
        if (!didDrag.current && Math.hypot(m.clientX - x0, m.clientY - y0) < DRAG_THRESHOLD_PX) return;
        didDrag.current = true;
        document.body.style.cursor = "grabbing";
        const p = underPointer(m);
        at = p.over ? nearestFree(blocks, p.min - s.duration / 2, s.duration, min) : null;
        setDragged({ ...s, at, x: m.clientX, y: m.clientY });
      },
      (cancelled) => {
        setDragged(null);
        // The click after the release comes right away; after that the button works from the keyboard again
        setTimeout(() => (didDrag.current = false));
        if (!cancelled && at !== null) insert(s, at);
      },
    );
  }

  function dragBlock(b: DraftBlock, e: React.PointerEvent) {
    if (e.button !== 0) return;
    const grab = underPointer(e).min - b.start;
    const y0 = e.clientY;
    const duration = b.end - b.start;
    let at: number | null = null;
    track(
      (m) => {
        if (at === null && Math.abs(m.clientY - y0) < DRAG_THRESHOLD_PX) return;
        document.body.style.cursor = "grabbing";
        at = nearestFree(blocks, underPointer(m).min - grab, duration, min, b.id) ?? b.start;
        setDragged({ title: b.title, category: b.category, duration, at, x: 0, y: 0, id: b.id });
      },
      (cancelled) => {
        setDragged(null);
        if (!cancelled && at !== null) save(blocks.map((x) => (x.id === b.id ? { ...x, start: at!, end: at! + duration } : x)));
      },
    );
  }

  function resize(b: DraftBlock, e: React.PointerEvent) {
    if (e.button !== 0) return;
    e.stopPropagation();
    track(
      (m) => {
        document.body.style.cursor = "ns-resize";
        const end = resizedEnd(blocks, b, underPointer(m).min);
        save(blocks.map((x) => (x.id === b.id ? { ...x, end } : x)));
      },
      (cancelled) => {
        if (cancelled) save(blocks);
      },
    );
  }

  function onBlockKeyDown(b: DraftBlock, e: React.KeyboardEvent) {
    // Keys on the remove button inside the block do not move the block
    if (e.target !== e.currentTarget) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(b);
      return;
    }
    const offset = e.key === "ArrowDown" ? QUARTER : e.key === "ArrowUp" ? -QUARTER : 0;
    if (offset === 0) return;
    e.preventDefault();
    // Shift: the bottom edge instead of the whole block
    if (e.shiftKey) {
      const end = resizedEnd(blocks, b, b.end + offset);
      save(blocks.map((x) => (x.id === b.id ? { ...x, end } : x)));
      return;
    }
    const [start, end] = [b.start + offset, b.end + offset];
    if (start >= min && end <= DAY_TO && !overlaps(blocks, start, end, b.id)) save(blocks.map((x) => (x.id === b.id ? { ...x, start, end } : x)));
  }

  function addCustom() {
    if (blocks.length >= MAX_BLOCKS) return setError(`Na start wystarczy ${MAX_BLOCKS} bloków.`);
    const parsed = parseOwnBlock(custom, blocks, min);
    if (!parsed.ok) return setError(parsed.message);
    save([...blocks, { id: crypto.randomUUID(), title: parsed.title, category: "Dom", start: parsed.start, end: parsed.end }]);
    setCustom("");
    setError(null);
  }

  return (
    <div className="flex flex-col gap-3.5">
      <StepHeading title={late ? "Ułóż swoje jutro" : "Ułóż swój dzień"}>
        Przeciągnij na oś to, co {late ? "jutro" : "dziś"} zrobisz. Długość zmienisz, ciągnąc za dolną krawędź.
      </StepHeading>

      <div className="grid grid-cols-[212px_minmax(0,1fr)] items-start gap-4">
        <div className="flex flex-col gap-[7px]">
          <span className="kk">Pod Twoje cele</span>
          {list.map((s) => (
            <button
              key={s.title}
              type="button"
              title="Przeciągnij na oś albo kliknij"
              onPointerDown={(e) => dragFromList(s, e)}
              onClick={() => {
                if (didDrag.current) {
                  didDrag.current = false;
                  return;
                }
                insert(s, s.at);
              }}
              className="flex h-[38px] cursor-grab touch-none items-center gap-[9px] rounded-[7px] border border-black/10 bg-white px-2.5 text-left text-[13.5px] font-medium text-[#18181b] shadow-xs outline-none select-none hover:border-black/[.22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f7350] active:cursor-grabbing"
            >
              <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: CATEGORY_COLORS[s.category] }} />
              <span className="min-w-0 flex-1 truncate">{s.title}</span>
              <em className="font-mono text-[11.5px] font-normal text-[#6b6b73] not-italic">{lengthLabel(s.duration)}</em>
            </button>
          ))}
          <div className="mt-1 flex h-[38px] items-center gap-2 rounded-[6px] border border-black/10 bg-white pr-1 pl-2.5 shadow-xs focus-within:border-[#a1a1aa] focus-within:shadow-[0_0_0_3px_rgba(24,24,27,.06)]">
            <input
              aria-label="Własny blok: godzina i nazwa"
              placeholder="18:00 Kolacja"
              value={custom}
              aria-invalid={error !== null || undefined}
              onChange={(e) => {
                setCustom(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                addCustom();
              }}
              className="min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-none placeholder:text-[#6b6b73]"
            />
            <button
              type="button"
              aria-label="Dodaj własny blok"
              onClick={addCustom}
              className="grid size-7 flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-[#6b6b73] outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:outline-2 focus-visible:outline-[#3f7350]"
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
          {error && (
            <span role="alert" className="text-[12.5px] leading-[17px] text-[#b42318]">
              {error}
            </span>
          )}
          <button
            type="button"
            disabled
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2 text-[13px] font-medium whitespace-nowrap text-[#6b6b73] shadow-xs"
          >
            <CalendarDays size={14} aria-hidden="true" />
            Wczytaj z kalendarza
          </button>
          <span className="kk text-center">Google, Outlook · wkrótce</span>
        </div>

        <div
          ref={axis}
          tabIndex={-1}
          role="group"
          aria-label="Oś dnia"
          className={cn(
            "relative h-[514px] touch-none overflow-hidden outline-none rounded-[10px] border border-black/[.07] bg-white shadow-xs",
            dragged && !dragged.id && dragged.at !== null && "border-[#3f7350] shadow-[0_0_0_3px_rgba(63,115,80,.14)]",
          )}
        >
          {!late && nowMin > DAY_FROM && (
            <div
              aria-hidden="true"
              className="absolute top-0 right-0 left-[52px] bg-[repeating-linear-gradient(135deg,rgba(0,0,0,.035)_0_6px,transparent_6px_12px)]"
              style={{ height: (Math.min(nowMin, DAY_TO) - DAY_FROM) * PX }}
            />
          )}
          {HOURS.map((h) => (
            <div
              key={h}
              aria-hidden="true"
              className={cn("absolute inset-x-0 h-0 border-t border-black/[.07]", h * 60 === DAY_FROM && "border-transparent")}
              style={{ top: (h * 60 - DAY_FROM) * PX }}
            >
              <span className="absolute top-[3px] left-2.5 font-mono text-[11px] leading-[13px] text-[#6b6b73]">{hhmm(h * 60)}</span>
            </div>
          ))}
          {!late && nowMin >= DAY_FROM && nowMin <= DAY_TO && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 left-[52px] z-[3] h-0 border-t-[1.5px] border-[#d0682a] before:absolute before:top-[-4.5px] before:-left-1 before:size-2 before:rounded-full before:bg-[#d0682a]"
              style={{ top: (nowMin - DAY_FROM) * PX }}
            />
          )}
          {blocks.map((b) => (
            <div
              key={b.id}
              role="group"
              tabIndex={0}
              aria-label={`${b.title}, ${hhmm(b.start)}–${hhmm(b.end)}. Strzałki przesuwają, Shift i strzałki zmieniają długość, Delete usuwa`}
              onPointerDown={(e) => dragBlock(b, e)}
              onKeyDown={(e) => onBlockKeyDown(b, e)}
              style={position(b.start, b.end, b.category)}
              className={cn(
                BLOCK,
                "group cursor-grab touch-none outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3f7350]",
                dragged?.id === b.id && "opacity-35",
              )}
            >
              <em className="flex-none font-mono text-[11px] font-normal text-[#52525b] not-italic">{hhmm(b.start)}</em>
              <b className="min-w-0 truncate font-medium">{b.title}</b>
              <button
                type="button"
                aria-label={`Usuń: ${b.title}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => remove(b)}
                className="ml-auto grid h-[var(--lh)] w-6 flex-none cursor-pointer place-items-center border-0 bg-transparent p-0 text-[#52525b] opacity-0 outline-none group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3f7350]"
              >
                <X size={13} aria-hidden="true" />
              </button>
              <span aria-hidden="true" onPointerDown={(e) => resize(b, e)} className="absolute inset-x-0 bottom-0 h-[5px] cursor-ns-resize" />
            </div>
          ))}
          {dragged && dragged.at !== null && (
            <div
              aria-hidden="true"
              style={position(dragged.at, dragged.at + dragged.duration, dragged.category)}
              className={cn(BLOCK, "pointer-events-none opacity-75 outline-[1.5px] -outline-offset-1 outline-[var(--c)] outline-dashed")}
            >
              <em className="flex-none font-mono text-[11px] font-normal text-[#52525b] not-italic">{hhmm(dragged.at)}</em>
              <b className="min-w-0 truncate font-medium">{dragged.title}</b>
            </div>
          )}
          {blocks.length === 0 && !dragged && (
            <div className="pointer-events-none absolute top-[204px] right-0 left-[52px] px-7 text-center text-[13.5px] leading-5 text-[#52525b]">
              Tu powstanie Twój plan.
              <br />
              Zacznij od czegoś, co i tak zrobisz.
            </div>
          )}
        </div>
      </div>

      {dragged && !dragged.id && (
        <div
          aria-hidden="true"
          style={{ left: dragged.x, top: dragged.y }}
          className="pointer-events-none fixed z-[60] flex h-[38px] w-[200px] -translate-x-5 -translate-y-[19px] -rotate-[1.5deg] items-center gap-[9px] rounded-[7px] border border-black/10 bg-white px-2.5 text-[13.5px] font-medium shadow-[0_12px_26px_-8px_rgba(0,0,0,.35)]"
        >
          <i className="size-2 flex-none rounded-[2px]" style={{ background: CATEGORY_COLORS[dragged.category] }} />
          <span className="truncate">{dragged.title}</span>
        </div>
      )}
    </div>
  );
}
