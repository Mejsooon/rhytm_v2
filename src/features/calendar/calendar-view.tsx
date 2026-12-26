"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import type { NewCategory } from "@/features/categories/category-dialog";
import {
  habitItemsByOccurrence,
  type HabitBlockItem,
} from "@/features/habits/block-items";
import { isMinutes } from "@/features/habits/model";
import { showLimit } from "@/features/plan/limits";
import { applyChange, saveDay, type DayQueue } from "@/features/habits/use-habits-store";
import { duplicateSession, moveSession, undoSession, type SessionBefore } from "@/features/sport/session-actions";
import { hhmm, sportStatus, type SportItem } from "@/features/sport/model";
import { useUndoToast } from "@/features/sport/sport-dialog";
import { targetOf } from "@/features/sport/week-model";
import { movePoint, restoreSkipped, setBookingCalendar, setPointCalendar, undoTrip, type TripResult } from "@/features/travel/actions";
import { isLastTripToast, nextTripToast } from "@/features/travel/use-trip-save";
import { tripDays, tripEvents, type TripData, type TripEvent } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { Json } from "@/types/database";
import { changeOccurrence, createBlock, loadMoveBusy } from "./actions";
import { AgendaView } from "./agenda-view";
import { BlockDialog, type BlockDialogInitial } from "./block-dialog";
import { BlockPopover } from "./block-popover";
import { CalendarHeader } from "./calendar-header";
import { toast } from "sonner";
import { DEFAULT_SETTINGS, type CalendarSettings } from "./settings";
import { saveCalendarSettings } from "./settings-actions";
import { DeleteBlockDialog } from "./delete-block-dialog";
import type { DragResult } from "./drag";
import {
  minutesNow,
  type BlockProject,
  type CalendarData,
  type PageDate,
  type RenewalsData,
  type TermItem,
} from "./load-calendar";
import { MonthGrid } from "./month-grid";
import { NewEntryPopover } from "./new-entry-popover";
import { MoveDialog } from "@/features/today/move-dialog";
import type { Busy } from "@/features/today/slots-model";
import {
  moveOccurrence,
  restoreOccurrence,
  setBlockStatus,
} from "@/features/today/status-actions";
import {
  buildTodayBlocks,
  MISS_REASONS,
  type MissReason,
  type TodayBlock,
} from "@/features/today/status-model";
import { expandOccurrences, type Occurrence } from "./occurrences";
import { repeatsText } from "./recurrence-text";
import { PageDatePopover } from "./page-date-popover";
import { RenewalPopover } from "./renewal-popover";
import { TermPopover } from "./term-popover";
import { TrainingPopover } from "./training-popover";
import { withoutSecondPart, longDateRange, tripBars, tripBlocks, type SkippedItem, type TripBlock } from "./trip-model";
import { TripPopover } from "./trip-popover";
import { ScopeDialog } from "./scope-dialog";
import { SlotDialog } from "./slot-dialog";
import { slotText, type Slot, type SlotItem } from "./slot-model";
import {
  isHiddenByJob,
  planScopeChange,
  DAY_CHANGE_NOT_FOLLOWING,
  DAY_CHANGE_WEEKLY_ONLY,
  type BlockPatch,
  type Scope,
} from "./scope";
import { TimeGrid } from "./time-grid";
import { useCalendarStore, type CalendarChange } from "./use-calendar-store";
import { useDeferredDelete } from "./use-deferred-delete";
import { viewRange, weekdayOf, type CalendarView } from "./view-range";

const WEEKDAYS_SHORT = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];

function timeText(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
}

// A constant, so that the identity of the data does not change on every render
const NO_RENEWALS: RenewalsData = { items: [], sources: [] };

type OpenDialog =
  | { type: "entry"; date: IsoDate; startMin: number }
  | {
      type: "block";
      mode: "create" | "edit";
      initial: BlockDialogInitial;
    }
  | { type: "delete"; occurrence: Occurrence }
  // A dragged recurring block waits for the scope of the change
  | { type: "drag"; occurrence: Occurrence; result: DragResult };

export function CalendarView({
  view,
  date,
  today: serverToday,
  nowMinutes: serverNow,
  data: serverData,
  newBlock = null,
  renewals: serverRenewals = NO_RENEWALS,
  terms = [],
  pageDates: serverPageDates = [],
  settings = DEFAULT_SETTINGS,
  agenda = false,
}: {
  view: CalendarView;
  date: IsoDate;
  today: IsoDate;
  nowMinutes: number;
  data: CalendarData;
  newBlock?: { date: IsoDate; startMin: number; title: string; categoryId?: string | null; project?: BlockProject } | null;
  renewals?: RenewalsData;
  terms?: TermItem[];
  pageDates?: PageDate[];
  settings?: CalendarSettings;
  agenda?: boolean;
}) {
  const router = useRouter();
  const [layers, setLayers] = useState(settings);
  const [layersFor, setLayersFor] = useState(settings);
  if (layersFor !== settings) {
    setLayersFor(settings);
    setLayers(settings);
  }
  // `value` is passed by Undo after "Ukryj odnowienia" and "Ukryj daty ze Stron" (the toast closure sees the old
  // layers)
  async function toggleLayer(
    setting: "showSport" | "showRenewals" | "showPages",
    value = !layers[setting],
  ) {
    setLayers((current) => ({ ...current, [setting]: value }));
    let saved = false;
    try {
      saved = (await saveCalendarSettings({ [setting]: value })).ok;
    } catch {}
    if (!saved) {
      setLayers((current) => ({ ...current, [setting]: !value }));
      toast.error("Nie udało się zapisać. Spróbuj ponownie.");
    }
  }
  // The entry the focus would return to disappears with its layer, so the focus goes to the layer switch in the header
  function hideLayer(setting: "showRenewals" | "showPages", name: string) {
    setOpenEntry(null);
    void toggleLayer(setting, false);
    toast(`Ukryto warstwę „${name}”`, { action: { label: "Cofnij", onClick: () => void toggleLayer(setting, true) } });
    window.setTimeout(() => document.querySelector<HTMLElement>(`[role="switch"][aria-label="${name}"]`)?.focus());
  }
  // Renewals are part of the store data, so that toggling a source is optimistic like a category
  const storeData = useMemo(
    () => ({ ...serverData, renewals: serverRenewals }),
    [serverData, serverRenewals],
  );
  const { data, applyOptimistic } = useCalendarStore(storeData);
  const deferredDelete = useDeferredDelete({
    commit: (j) => changeOccurrence({ blockId: j.blockId, date: j.date, scope: j.scope, delete: true }),
  });
  const { weekStart } = data.profile;

  // The clock starts from the server value (no hydration mismatch), then ticks every minute in the profile time zone
  const [now, setNow] = useState({
    today: serverToday,
    nowMinutes: serverNow,
  });
  const [nowFor, setNowFor] = useState(`${serverToday}|${serverNow}`);
  if (nowFor !== `${serverToday}|${serverNow}`) {
    setNowFor(`${serverToday}|${serverNow}`);
    setNow({ today: serverToday, nowMinutes: serverNow });
  }
  const timeZone = data.profile.timezone;
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow({ today: todayIso(timeZone), nowMinutes: minutesNow(timeZone) });
    }, 60_000);
    return () => window.clearInterval(id);
  }, [timeZone]);
  const { today, nowMinutes } = now;
  const range = useMemo(
    () => viewRange(agenda ? "tydzien" : view, date, weekStart),
    [agenda, view, date, weekStart],
  );

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // The open renewal, course term, Pages date or trip entry (their keys do not overlap) with the clicked element, which
  // is the popover anchor
  const [openEntry, setOpenEntry] = useState<{
    key: string;
    anchor: HTMLElement;
  } | null>(null);
  // Going to another page (for example "Otwórz wyjazd") closes the popovers: <Activity> keeps the screen left behind
  // together with its state
  useLayoutEffect(
    () => () => {
      setSelectedKey(null);
      setOpenEntry(null);
    },
    [],
  );
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [entryAnchor, setEntryAnchor] = useState<HTMLElement | null>(null);
  // The block in the "leave or move" dialog; busy: busy times from the server (today to today+6, all categories)
  const [moving, setMoving] = useState<{ block: TodayBlock; busy: Busy[] } | null>(null);
  const [blockPreview, setBlockPreview] = useState<
    ({ key: string } & DragResult) | null
  >(null);
  // New server data (for example after a series split) replaces the preview
  const [dataFor, setDataFor] = useState(serverData);
  if (dataFor !== serverData) {
    setDataFor(serverData);
    setBlockPreview(null);
  }
  const [viewFor, setViewFor] = useState(`${view}|${date}|${agenda}`);
  if (viewFor !== `${view}|${date}|${agenda}`) {
    setViewFor(`${view}|${date}|${agenda}`);
    setSelectedKey(null);
    setOpenEntry(null);
    setDialog((current) => (current?.type === "entry" ? null : current));
  }

  const occurrences = useMemo(
    () =>
      expandOccurrences(data.blocks, data.exceptions, range.from, range.to),
    [data.blocks, data.exceptions, range.from, range.to],
  );

  const hiddenCategories = useMemo(
    () => new Set(data.categories.filter((c) => c.hidden).map((c) => c.id)),
    [data.categories],
  );
  // A stable identity between renders, because the statuses below depend on it
  const visibleOccurrences = useMemo(
    () =>
      occurrences.filter(
        (o) =>
          (!o.categoryId || !hiddenCategories.has(o.categoryId)) &&
          !deferredDelete.hidden.some((j) => isHiddenByJob(o, j)),
      ),
    [occurrences, hiddenCategories, deferredDelete.hidden],
  );
  const blockHabits = useMemo(
    () =>
      habitItemsByOccurrence({
        occurrences: visibleOccurrences,
        habits: data.habits?.habits ?? [],
        checks: data.habits?.checks ?? new Map(),
        today,
        weekStart,
      }),
    [visibleOccurrences, data.habits, today, weekStart],
  );
  const todayBlockByKey = useMemo(
    () =>
      new Map(
        buildTodayBlocks({
          occurrences: visibleOccurrences,
          tasks: data.tasks,
          statuses: data.statuses,
          today,
          nowMin: nowMinutes,
          since: data.statusSince,
          habitItems: blockHabits,
        }).map((b) => [b.key, b]),
      ),
    [visibleOccurrences, data.tasks, data.statuses, today, nowMinutes, data.statusSince, blockHabits],
  );
  const workouts = layers.showSport ? data.sport : [];

  const sources = data.renewals?.sources ?? [];
  const shownSources = new Set(
    sources.filter((s) => s.shown).map((s) => s.fieldId),
  );
  const renewals = (data.renewals?.items ?? []).filter(
    (i) => layers.showRenewals && shownSources.has(i.fieldId),
  );
  const openRenewal = openEntry
    ? renewals.find((i) => i.key === openEntry.key)
    : undefined;
  const tripCalendar = data.trips;
  const tripEntries = useMemo(
    () => tripCalendar?.trips.flatMap((t) => tripEvents(t, range.from, range.to, tripCalendar.context)) ?? [],
    [tripCalendar, range.from, range.to],
  );
  const tripBarEntries = tripEntries.filter((e) => e.kind === "bar");
  const dueEntries = tripEntries.filter((e) => e.kind === "due");
  const tripEntryBlocks = tripBlocks(tripEntries);
  const skippedItems = Object.entries(tripCalendar?.skips ?? {}).flatMap(([tripId, items]) =>
    items.flatMap((s): SkippedItem[] => {
      const [kind, id] = s.key.split(":");
      const training = kind === "t";
      const categoryId = data.blocks.find((b) => b.id === id)?.category_id;
      if (training ? !layers.showSport : categoryId && hiddenCategories.has(categoryId)) return [];
      return [{ ...s, tripId, training, durationMin: s.endMin - s.startMin, categoryName: data.categories.find((c) => c.id === categoryId)?.name ?? null }];
    }),
  );
  const [revealedTrips, setRevealedTrips] = useState<string[]>([]);
  const shownSkipped = skippedItems.filter((s) => revealedTrips.includes(s.tripId) && s.date >= range.from && s.date <= range.to);
  // In the agenda the bar key has the day added ("trip:<id>|<date>")
  const tripEntryKey = openEntry?.key.split("|")[0];
  const openTripEntry = tripEntries.find((e) => e.key === tripEntryKey);
  const openSkipped = shownSkipped.find((s) => s.key === tripEntryKey);
  const popoverTrip = tripCalendar?.trips.find((t) => t.trip.id === (openTripEntry ?? openSkipped)?.tripId);
  const openTerm = openEntry
    ? terms.find((t) => t.key === openEntry.key)
    : undefined;
  const shownPageDates = layers.showPages ? serverPageDates : [];
  const openPageDate = openEntry && shownPageDates.find((p) => p.key === openEntry.key);
  // When the entry is gone (a hidden source, new data) the popover closes and does not come back when it is shown again
  if (openEntry && !openRenewal && !openTerm && !openPageDate && !popoverTrip) setOpenEntry(null);

  function clickEntry(item: { key: string }, anchor: HTMLElement) {
    setSelectedKey(null);
    setDialog((current) => (current?.type === "entry" ? null : current));
    setOpenEntry((current) =>
      current?.key === item.key ? null : { key: item.key, anchor },
    );
  }

  // A trip entry clicked in the month: the link leads to the week, where its popover opens
  const openAfterNavigation = useRef<string | null>(null);
  useEffect(() => {
    const key = openAfterNavigation.current;
    if (key === null || view === "miesiac") return;
    openAfterNavigation.current = null;
    const entry = document.querySelector<HTMLElement>(`[data-trip-key="${key}"]`);
    if (!entry) return;
    entry.scrollIntoView?.({ block: "center" });
    setOpenEntry({ key, anchor: entry });
  }, [view, date]);

  // Trip saves run in order and there is one toast: Undo restores the whole trip from before the last change
  const undoToast = useUndoToast();
  const tripQueue = useRef<Promise<unknown>>(Promise.resolve());
  async function saveTrip(text: string, change: CalendarChange, action: () => Promise<TripResult>) {
    const enqueue = <T,>(save: () => Promise<T>): Promise<T> => {
      const result = tripQueue.current.then(save);
      tripQueue.current = result.catch(() => null);
      return result;
    };
    setOpenEntry(null);
    const toastId = nextTripToast();
    let undo: Json | undefined;
    const saved = await applyOptimistic(
      change,
      () =>
        enqueue(async () => {
          const result = await action();
          if (result.ok) undo = result.undo;
          return result;
        }),
      true,
    );
    if (saved && isLastTripToast(toastId)) undoToast(text, undo === undefined ? undefined : async () => (isLastTripToast(toastId) ? enqueue(() => undoTrip(undo!)) : { ok: true }), undefined, toastId);
  }
  const patchTrip =
    (tripId: string, change: (t: TripData) => TripData): CalendarChange =>
    (d) =>
      d.trips ? { ...d, trips: { ...d.trips, trips: d.trips.trips.map((t) => (t.trip.id === tripId ? change(t) : t)) } } : d;

  // A dragged plan point is saved in the trip plan; the times of a flight or a ticket are changed in the booking
  function dragTripEntry(e: TripBlock, result: DragResult) {
    setOpenEntry(null);
    const { pointId } = e;
    if (!pointId) {
      toast(e.kind === "flight" ? "Godziny lotu zmienisz w rezerwacji." : "Godziny zmienisz w rezerwacji.");
      return;
    }
    if (result.date === e.date && result.startMin === e.startMin && result.durationMin === e.durationMin) return;
    const tripData = tripCalendar?.trips.find((t) => t.trip.id === e.tripId);
    if (!tripData) return;
    const { trip } = tripData;
    const tripDay = tripDays(trip).find((d) => d.date === result.date);
    if (!tripDay) {
      toast(`Punkt planu musi zostać w dniach wyjazdu, ${longDateRange({ date: trip.start, endDate: trip.end })}.`);
      return;
    }
    const to = { day: tripDay.day, startMin: result.startMin, endMin: result.startMin + result.durationMin };
    const clockText = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, data.profile.clock);
    const moved = result.date !== e.date || result.startMin !== e.startMin;
    void saveTrip(
      `„${e.title}” · ${moved ? `${WEEKDAYS_SHORT[weekdayOf(result.date)]} ` : ""}${clockText(to.startMin)}–${clockText(to.endMin)} · w planie wyjazdu też`,
      patchTrip(trip.id, (t) => ({ ...t, points: t.points.map((p) => (p.id === pointId ? { ...p, ...to } : p)) })),
      () => movePoint(trip.id, pointId, to),
    );
  }

  function removeFromCalendar(e: TripEvent) {
    const { tripId, pointId, bookingId } = e;
    if (pointId) {
      void saveTrip(
        "Usunięto z Kalendarza. Punkt zostaje w planie wyjazdu.",
        patchTrip(tripId, (t) => ({ ...t, points: t.points.map((p) => (p.id === pointId ? { ...p, inCalendar: false } : p)) })),
        () => setPointCalendar(tripId, pointId, false),
      );
    } else if (bookingId) {
      const booking = tripCalendar?.trips.flatMap((t) => t.bookings).find((b) => b.id === bookingId);
      void saveTrip(
        // A return booking has one switch, so both flights disappear
        `Usunięto z Kalendarza. ${e.kind !== "flight" ? "Rezerwacja zostaje w wyjeździe." : booking?.date2 ? "Oba loty zostają w rezerwacjach." : "Lot zostaje w rezerwacjach."}`,
        patchTrip(tripId, (t) => ({ ...t, bookings: t.bookings.map((b) => (b.id === bookingId ? { ...b, inCalendar: false } : b)) })),
        () => setBookingCalendar(tripId, bookingId, false),
      );
    }
  }

  // The occurrence returns with the server data (the database removes the exception), so nothing is guessed on screen
  function restoreSkippedItem(s: SkippedItem) {
    void saveTrip(
      `„${s.title}” wraca do planu · ${WEEKDAYS_SHORT[weekdayOf(s.date)]} ${s.date.slice(8)}.${s.date.slice(5, 7)}`,
      (d) => d,
      () => restoreSkipped(s.tripId, s.key),
    );
  }

  // The new category goes into the data at once as a stand-in row (user_id and position are approximate). After the
  // save the action refreshes the page and the real row with the same id replaces it.
  function addCategory(newCategory: NewCategory) {
    void applyOptimistic(
      (d) =>
        d.categories.some((c) => c.id === newCategory.id)
          ? d
          : {
              ...d,
              categories: [
                ...d.categories,
                {
                  id: newCategory.id,
                  name: newCategory.name,
                  color: newCategory.color,
                  hidden: false,
                  is_system: false,
                  position:
                    Math.max(0, ...d.categories.map((c) => c.position)) + 1,
                  user_id: d.categories[0]?.user_id ?? "",
                  created_at: null,
                },
              ],
            },
      async () => ({ ok: true }),
    );
  }

  const gridOccurrences = blockPreview
    ? visibleOccurrences.map((o) =>
        o.key === blockPreview.key
          ? {
              ...o,
              date: blockPreview.date,
              startMin: blockPreview.startMin,
              durationMin: blockPreview.durationMin,
            }
          : o,
      )
    : visibleOccurrences;

  // The start of a series always belongs to it, so the first occurrence has the block's start date
  function isFirstOccurrence(o: Occurrence): boolean {
    return (
      data.blocks.find((b) => b.id === o.blockId)?.start_local.slice(0, 10) ===
      o.key.slice(o.blockId.length + 1)
    );
  }

  function saveDrag(
    o: Occurrence,
    scope: Scope,
    result: DragResult,
    undo = false,
  ) {
    // A drag has no toast of its own: hide the Undo of an earlier edit of this block (the id as in BlockDialog), so
    // that it cannot overwrite the new place
    toast.dismiss(`edit-block-${o.blockId}`);
    // The key holds the original date of the occurrence (the block may have been moved)
    const originalDate = o.key.slice(o.blockId.length + 1);
    const patch: BlockPatch = {};
    if (result.date !== o.date) patch.date = result.date;
    if (result.startMin !== o.startMin) patch.startMin = result.startMin;
    if (result.durationMin !== o.durationMin)
      patch.durationMin = result.durationMin;

    // The optimistic change comes from the same plan that the action runs; a series split waits for refreshed data
    // (until then the block keeps the preview)
    const block = data.blocks.find((b) => b.id === o.blockId);
    const plan = block
      ? planScopeChange({ block, occurrence: o, scope, patch })
      : null;
    const change: CalendarChange = (d) => {
      if (plan?.kind === "updateBlock") {
        const p = plan.patch;
        // A one-off block on another day: its status and tasks follow it (as in actions.ts)
        const oldDate = block?.start_local.slice(0, 10);
        const moved =
          !o.recurring && !!p.date && !!oldDate && p.date !== oldDate;
        return {
          ...d,
          statuses: moved
            ? d.statuses.map((s) =>
                s.blockId === o.blockId && s.date === oldDate
                  ? { ...s, date: p.date! }
                  : s,
              )
            : d.statuses,
          tasks: moved
            ? d.tasks.map((t) =>
                t.block_id === o.blockId
                  ? { ...t, occurrence_date: p.date!, due_date: p.date! }
                  : t,
              )
            : d.tasks,
          blocks: d.blocks.map((b) =>
            b.id !== o.blockId
              ? b
              : {
                  ...b,
                  start_local: `${p.date ?? b.start_local.slice(0, 10)}T${
                    p.startMin === undefined
                      ? b.start_local.slice(11, 19)
                      : `${timeText(p.startMin)}:00`
                  }`,
                  duration_min: p.durationMin ?? b.duration_min,
                  // A custom series moved to another day has its weekdays rotated
                  recurrence:
                    p.recurrence === undefined ? b.recurrence : p.recurrence,
                },
          ),
        };
      }
      if (plan?.kind === "deleteException") {
        return {
          ...d,
          exceptions: d.exceptions.filter(
            (e) => !(e.block_id === o.blockId && e.occurrence_date === plan.date),
          ),
        };
      }
      if (plan?.kind === "upsertException") {
        return {
          ...d,
          exceptions: [
            ...d.exceptions.filter(
              (e) =>
                !(
                  e.block_id === plan.row.block_id &&
                  e.occurrence_date === plan.row.occurrence_date
                ),
            ),
            { ...plan.row, trip_id: null },
          ],
        };
      }
      return d;
    };

    return applyOptimistic(change, () =>
      changeOccurrence({
        blockId: o.blockId,
        date: originalDate,
        scope,
        patch,
        ...(undo && { undo }),
      }),
    ).then((saved) => {
      // A series split has no optimistic change: the preview stays until new server data
      if (!saved || plan?.kind !== "split") setBlockPreview(null);
      return saved;
    });
  }

  function dragBlock(o: Occurrence, result: DragResult) {
    setSelectedKey(null);
    if (
      result.date === o.date &&
      result.startMin === o.startMin &&
      result.durationMin === o.durationMin
    )
      return;
    if (!o.recurring) {
      setDialog((current) => (current?.type === "entry" ? null : current));
      // A one-off block has its current date in the key: after a move it is `blockId:new date`
      const moved: Occurrence = {
        ...o,
        ...result,
        key: `${o.blockId}:${result.date}`,
      };
      void saveDrag(o, "all", result).then((saved) => {
        if (!saved) return;
        // The id as in BlockDialog: the next edit, drag or delete of this block hides this Undo. The resize handle
        // changes only the end, so the toast gives the new end time.
        const end = result.startMin + result.durationMin;
        toast(
          result.date === o.date && result.startMin === o.startMin
            ? `„${o.title}” do ${formatClockTime(Math.floor(end / 60), end % 60, data.profile.clock)}`
            : `„${o.title}” przeniesiony na ${WEEKDAYS_SHORT[weekdayOf(result.date)]} ${formatClockTime(Math.floor(result.startMin / 60), result.startMin % 60, data.profile.clock)}`,
          {
            id: `edit-block-${o.blockId}`,
            action: {
              label: "Cofnij",
              onClick: () =>
                void saveDrag(moved, "all", {
                  date: o.date,
                  startMin: o.startMin,
                  durationMin: o.durationMin,
                }, true),
            },
          },
        );
      });
      return;
    }
    setBlockPreview({ key: o.key, ...result });
    setDialog({ type: "drag", occurrence: o, result });
  }

  function dragRange(range: DragResult) {
    setSelectedKey(null);
    setDialog({
      type: "block",
      mode: "create",
      initial: {
        title: "",
        categoryId: null,
        date: range.date,
        startMin: range.startMin,
        durationMin: range.durationMin,
        recurrence: null,
        note: "",
        remind: true,
      },
    });
  }

  const selectedOccurrence = selectedKey
    ? visibleOccurrences.find((o) => o.key === selectedKey)
    : undefined;
  // The same selection covers a workout (key s:… or t:…)
  const selectedWorkout = selectedKey
    ? workouts.find((i) => i.key === selectedKey)
    : undefined;
  // The occurrence is gone (a hidden category, a deleted block): the selection is cleared, so the popover does not come
  // back when the category is shown again
  if (selectedKey && !selectedOccurrence && !selectedWorkout) setSelectedKey(null);

  function clickWorkout(item: SportItem, e: React.MouseEvent) {
    // Ctrl/⌘/Shift/Alt + click stays a plain link (a new tab)
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setOpenEntry(null);
    setDialog((current) => (current?.type === "entry" ? null : current));
    setSelectedKey((current) => (current === item.key ? null : item.key));
  }

  function editBlock(o: Occurrence) {
    setSelectedKey(null);
    setDialog({
      type: "block",
      mode: "edit",
      initial: {
        title: o.title,
        categoryId: o.categoryId,
        date: o.date,
        startMin: o.startMin,
        durationMin: o.durationMin,
        recurrence: o.recurrence,
        note: o.note ?? "",
        remind: o.remind,
        project: data.blockProjects.get(o.blockId),
        blockId: o.blockId,
        // The key holds the original date of the occurrence (the block may have been moved)
        occurrenceDate: o.key.slice(o.blockId.length + 1),
        firstOccurrence: isFirstOccurrence(o),
      },
    });
  }

  function deleteBlock(o: Occurrence) {
    setSelectedKey(null);
    setDialog({ type: "delete", occurrence: o });
  }

  // `?nowy=blok` and `?projekt=`: the dialog opens once per address (Next 16 Activity keeps the route in memory, so the
  // ref is reset only when the parameters leave the address)
  const handledNewBlock = useRef<string | null>(null);
  useEffect(() => {
    if (newBlock === null) {
      handledNewBlock.current = null;
      return;
    }
    // With `?projekt=` the time and day are counted from now, so they must not open the dialog again
    const key = newBlock.project?.id ?? `${newBlock.date}|${newBlock.startMin}|${newBlock.title}`;
    if (handledNewBlock.current === key) return;
    handledNewBlock.current = key;
    setSelectedKey(null);
    setDialog({
      type: "block",
      mode: "create",
      initial: {
        title: newBlock.title,
        categoryId: newBlock.categoryId ?? null,
        date: newBlock.date,
        startMin: newBlock.startMin,
        // A block does not cross midnight
        durationMin: Math.min(layers.blockMin, 1440 - newBlock.startMin),
        recurrence: null,
        note: "",
        remind: !newBlock.project,
        project: newBlock.project,
      },
    });
  }, [newBlock, layers.blockMin]);

  // When the address has `?nowy=blok` or `?projekt=`, the new block parameters leave it; `widok` and `data` stay, so
  // the calendar stays on the day of the new block
  function closeBlockDialog() {
    setDialog(null);
    if (newBlock === null) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("nowy");
    params.delete("godzina");
    params.delete("tytul");
    params.delete("projekt");
    const rest = params.toString();
    router.replace(`/kalendarz${rest ? `?${rest}` : ""}`, {
      scroll: false,
    });
  }

  // Popovers in the two bottom rows of the month align to the bottom of the cell and grow upwards
  const popoverAlign = (day: IsoDate) =>
    view === "miesiac" && range.days.indexOf(day) >= 28 ? "end" : "start";

  const timeGrid = (
    <TimeGrid
      days={range.days}
      occurrences={gridOccurrences}
      sport={workouts}
      categories={data.categories}
      statuses={todayBlockByKey}
      clock={data.profile.clock}
      currency={data.profile.currency}
      today={today}
      nowMinutes={nowMinutes}
      variant={view === "dzien" ? "day" : "week"}
      blockMin={layers.blockMin}
      timeZone={data.profile.timezone}
      selectedKey={selectedKey}
      onBlockClick={(key) => {
        setOpenEntry(null);
        setSelectedKey((current) => (current === key ? null : key));
      }}
      renewals={renewals}
      terms={terms}
      openRenewalKey={openEntry?.key ?? null}
      onRenewalClick={clickEntry}
      onTermClick={clickEntry}
      pageDates={shownPageDates}
      onPageDateClick={clickEntry}
      openSportKey={selectedWorkout?.key ?? null}
      onSportClick={clickWorkout}
      activeSlot={dialog?.type === "entry" ? dialog : null}
      onSlotAnchor={setEntryAnchor}
      tripBars={tripBars(tripBarEntries, tripCalendar?.trips ?? [], range.days, data.profile.timezone)}
      tripBlocks={tripEntryBlocks}
      tripDues={dueEntries}
      skipped={shownSkipped}
      onTripClick={clickEntry}
      onTripDrag={dragTripEntry}
      onRangeDrag={dragRange}
      onBlockDrag={dragBlock}
      onSlotClick={(day, startMin) => {
        setSelectedKey(null);
        setOpenEntry(null);
        setDialog((current) =>
          current?.type === "entry" && current.date === day && current.startMin === startMin
            ? null
            : { type: "entry", date: day, startMin },
        );
      }}
    />
  );

  function scheduleDelete(o: Occurrence, scope: Scope) {
    const originalDate = o.key.slice(o.blockId.length + 1) as IsoDate;
    const dayText = `${originalDate.slice(8, 10)}.${originalDate.slice(5, 7)}`;
    deferredDelete.schedule(
      { id: `${o.key}:${scope}:${Date.now()}`, blockId: o.blockId, date: originalDate, scope },
      scope === "all" && !o.recurrence
        ? `Usunięto „${o.title}”`
        : scope === "all"
          ? `Usunięto wszystkie „${o.title}”`
          : scope === "following"
            ? `Usunięto „${o.title}” od ${dayText}`
            : `Usunięto „${o.title}” z ${dayText}`,
    );
  }

  function newBlockToday() {
    setSelectedKey(null);
    const start = Math.min((Math.floor(nowMinutes / 60) + 1) * 60, 23 * 60);
    setDialog({
      type: "block",
      mode: "create",
      initial: {
        title: "",
        categoryId: null,
        date: view === "dzien" ? date : today,
        startMin: start,
        durationMin: Math.min(layers.blockMin, 1440 - start),
        recurrence: null,
        note: "",
        remind: true,
      },
    });
  }

  const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
  function announce(text: string, undo: (() => void) | null) {
    if (undo) toast(text, { duration: 6000, action: { label: "Cofnij", onClick: undo } });
    else toast(text, { duration: 6000 });
  }
  function afterUndo(result: { ok: boolean; message?: string } | null) {
    if (!result?.ok) toast.error(result?.message ?? SAVE_ERROR);
    router.refresh();
  }
  // The status row from before the change, for Undo
  function previousStatus(b: TodayBlock) {
    const row = data.statuses.find((s) => s.blockId === b.blockId && s.date === b.origDate);
    return row ? { status: row.status, reason: row.reason, decidedAt: row.decidedAt, moves: row.moves, movedAt: row.movedAt } : null;
  }
  async function saveStatus(b: TodayBlock, status: "done" | "missed" | "partial" | null, reason: MissReason | null) {
    const decidedAt = status === null ? null : new Date().toISOString();
    const saved = await applyOptimistic(
      (d) => ({
        ...d,
        statuses: [
          ...d.statuses.filter((s) => !(s.blockId === b.blockId && s.date === b.origDate)),
          { blockId: b.blockId, date: b.origDate, status, reason, moves: b.moves, movedAt: b.movedAt, decidedAt },
        ],
      }),
      () => setBlockStatus({ blockId: b.blockId, date: b.origDate, status, reason }),
    );
    if (saved) router.refresh();
    return saved;
  }
  const habitQueue = useRef<DayQueue>(new Map());
  async function changeHabit({ habit, date: day, done }: HabitBlockItem, amount?: number) {
    const goal = habit.goalQty ?? 0;
    const change = {
      habitId: habit.id,
      date: day,
      done: amount === undefined ? !done : amount >= goal,
      // Minutes above the goal are saved too
      qty: amount === undefined ? null : isMinutes(habit.goalUnit ?? null) ? amount : Math.min(amount, goal),
    };
    const saved = await applyOptimistic(
      (d) => (d.habits ? { ...d, habits: { ...d.habits, ...applyChange(d.habits, change) } } : d),
      () => saveDay(habitQueue.current, change),
      true,
    );
    // The sidebar has its own habit counts
    if (saved) router.refresh();
  }
  async function confirmDone(b: TodayBlock) {
    const prev = previousStatus(b);
    if (!(await saveStatus(b, "done", null))) return;
    announce(`„${b.title}” — zrobione`, () => void saveStatus(b, prev?.status ?? null, prev?.reason ?? null));
  }
  // Not optimistic: an error keeps the dialog open
  async function leaveMissed(b: TodayBlock, reason: MissReason | null) {
    const prev = previousStatus(b);
    const result = await setBlockStatus({ blockId: b.blockId, date: b.origDate, status: "missed", reason }).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR, { action: { label: "Ponów", onClick: () => void leaveMissed(b, reason) } });
      return;
    }
    setMoving(null);
    announce(
      `„${b.title}” niezrobione${reason ? ` · ${MISS_REASONS[reason].toLowerCase()}` : ""}`,
      () => void saveStatus(b, prev?.status ?? null, prev?.reason ?? null),
    );
    router.refresh();
  }
  // Undo only for a whole block (the old time with the old status)
  async function moveBlock(b: TodayBlock, to: { date: IsoDate; startMin: number }, scope: "all" | "rest") {
    const prev = previousStatus(b);
    // An occurrence of a series keeps its key, a one-off block gets the new date
    const recurring = occurrences.find((o) => o.key === b.key)?.recurring ?? false;
    const result = await moveOccurrence({ blockId: b.blockId, date: b.origDate, to, scope }).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR, { action: { label: "Ponów", onClick: () => void moveBlock(b, to, scope) } });
      return;
    }
    setMoving(null);
    setPicking(null);
    announce(
      `„${b.title}” przeniesiony na ${slotText(to, data.profile.clock)}`,
      scope === "all"
        ? () =>
            void restoreOccurrence({
              blockId: b.blockId,
              date: recurring ? b.origDate : to.date,
              to: { date: b.day, startMin: b.startMin, durationMin: b.durationMin },
              status: prev,
            })
              .catch(() => null)
              .then(afterUndo)
        : null,
    );
    router.refresh();
  }
  const [picking, setPicking] = useState<{ item: SlotItem; duplicate: boolean; save: (to: Slot) => Promise<unknown> } | null>(null);
  function pickSlot(next: NonNullable<typeof picking>) {
    setSelectedKey(null);
    setPicking(next);
  }
  // Not optimistic: an error leaves the dialog open
  async function saveSlot(
    action: Promise<{ ok: true; id?: string; before?: SessionBefore } | { ok: false; message: string }>,
    text: string,
    undo: (id: string, before: SessionBefore) => ReturnType<typeof changeOccurrence>,
  ) {
    const result = await action.catch(() => null);
    if (!result?.ok) {
      if (!showLimit(result)) toast.error(result?.message ?? SAVE_ERROR);
      return;
    }
    setPicking(null);
    const { id, before = null } = result;
    undoToast(text, id ? () => undo(id, before) : undefined);
    router.refresh();
  }
  // A one-off copy with its own tasks to do again; project tasks stay with the original
  function copyBlock(o: Occurrence, to: Slot) {
    const originalDate = o.key.slice(o.blockId.length + 1);
    const project = data.blockProjects.get(o.blockId);
    return saveSlot(
      createBlock({
        title: o.title,
        categoryId: data.categories.some((c) => c.id === o.categoryId && c.is_system) ? null : o.categoryId,
        ...to,
        durationMin: o.durationMin,
        recurrence: null,
        note: o.note ?? "",
        remind: o.remind,
        tasks: data.tasks
          .filter((t) => t.block_id === o.blockId && t.occurrence_date === originalDate && t.project_task_id === null)
          .sort((a, b) => a.position - b.position)
          .map((t) => t.title),
        // The server links only an open project
        project: project && ["wip", "plan"].includes(project.status) ? { id: project.id, origin: project.origin === "project" ? "project" : "calendar" } : undefined,
      }),
      `Skopiowano „${o.title}” na ${slotText(to, data.profile.clock)}`,
      (id) => changeOccurrence({ blockId: id, date: to.date, scope: "all", delete: true, discard: true }),
    );
  }
  function pickWorkout(item: SportItem, duplicate: boolean) {
    pickSlot({
      item: { ...item, workout: true },
      duplicate,
      save: (to) =>
        saveSlot(
          (duplicate ? duplicateSession : moveSession)(targetOf(item), to.date, hhmm(to.startMin)),
          duplicate ? `Skopiowano „${item.title}” na ${slotText(to, data.profile.clock)}` : `„${item.title}” przeniesiony na ${slotText(to, data.profile.clock)}`,
          undoSession,
        ),
    });
  }
  // The dialog opens only with the busy times from the server (suggestions reach today+6)
  async function openMove(b: TodayBlock) {
    const result = await loadMoveBusy(b.key).catch(() => null);
    if (!result?.ok) {
      toast.error("Nie udało się wczytać kalendarza. Spróbuj ponownie.");
      return;
    }
    setMoving({ block: b, busy: result.busy });
  }

  return (
    <>
      <div className="flex min-h-0 flex-col h-dvh bg-white">
        <CalendarHeader
          view={view}
          date={date}
          today={today}
          weekStart={weekStart}
          agenda={agenda}
          showSport={layers.showSport}
          showRenewals={layers.showRenewals}
          showPages={layers.showPages}
          onToggleSport={() => void toggleLayer("showSport")}
          onToggleRenewals={() => void toggleLayer("showRenewals")}
          onTogglePages={() => void toggleLayer("showPages")}
          onNewBlock={newBlockToday}
        />
        <div className="flex min-h-0 flex-1 flex-col gap-3.5 px-7 pb-8">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {agenda && (
          <AgendaView
            days={range.days}
            occurrences={visibleOccurrences}
            sport={workouts}
            renewals={renewals}
            terms={terms}
            categories={data.categories}
            tasks={data.tasks}
            statuses={todayBlockByKey}
            today={today}
            nowMinutes={nowMinutes}
            clock={data.profile.clock}
            currency={data.profile.currency}
            selectedKey={selectedKey}
            openRenewalKey={openEntry?.key ?? null}
            openSportKey={selectedWorkout?.key ?? null}
            onSportClick={clickWorkout}
            onBlockClick={(key) => {
              setOpenEntry(null);
              setSelectedKey((current) => (current === key ? null : key));
            }}
            onRenewalClick={clickEntry}
            onTermClick={clickEntry}
            pageDates={shownPageDates}
            onPageDateClick={clickEntry}
            tripBars={tripBarEntries}
            tripBlocks={withoutSecondPart(tripEntryBlocks, range.from)}
            tripDues={dueEntries}
            skipped={shownSkipped}
            onTripClick={clickEntry}
          />
        )}
        {!agenda && view !== "miesiac" && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] border border-black/[.07] bg-card shadow-[0_1px_2px_rgba(0,0,0,.05)]">
            {timeGrid}
          </div>
        )}
        {!agenda && view === "miesiac" && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <MonthGrid
                days={range.days}
                month0={Number(date.slice(5, 7)) - 1}
                occurrences={visibleOccurrences}
                sport={workouts}
                categories={data.categories}
                statuses={todayBlockByKey}
                today={today}
                nowMinutes={nowMinutes}
                clock={data.profile.clock}
                currency={data.profile.currency}
                activeEntryKey={selectedKey}
                activeDay={dialog?.type === "entry" ? dialog.date : null}
                weekNumbers={layers.weekNumbers}
                onEntryClick={(key) => {
                  setOpenEntry(null);
                  setDialog((current) => (current?.type === "entry" ? null : current));
                  setSelectedKey((current) => (current === key ? null : key));
                }}
                onMoreClick={() => {
                  setSelectedKey(null);
                  setOpenEntry(null);
                  setDialog((current) => (current?.type === "entry" ? null : current));
                }}
                renewals={renewals}
                terms={terms}
                openRenewalKey={openEntry?.key ?? null}
                onRenewalClick={clickEntry}
                onTermClick={clickEntry}
                pageDates={shownPageDates}
                onPageDateClick={clickEntry}
                tripBars={tripBarEntries}
                tripBlocks={withoutSecondPart(tripEntryBlocks, range.from)}
                tripDues={dueEntries}
                skipped={shownSkipped}
                onTripClick={(key) => {
                  openAfterNavigation.current = key;
                }}
                openSportKey={selectedWorkout?.key ?? null}
                onSportClick={clickWorkout}
                onDayClick={(day, anchor) => {
                  setSelectedKey(null);
                  setOpenEntry(null);
                  setEntryAnchor(anchor);
                  setDialog((current) =>
                    current?.type === "entry" && current.date === day
                      ? null
                      : { type: "entry", date: day, startMin: 540 },
                  );
                }}
              />
            </div>
          </>
        )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {!agenda && (
            <p className="m-0">
              {tripBarEntries.length > 0 && view !== "miesiac"
                ? "Bloki z wyjazdu: przeciągnij, żeby zmienić godzinę, albo złap dolną krawędź, żeby zmienić długość. Plan wyjazdu zmieni się razem z nimi."
                : "Przeciągnij blok, żeby zmienić dzień lub godzinę (blok cykliczny zapyta o zakres). Kliknij puste pole, żeby dodać blok."}
            </p>
          )}
          {hiddenCategories.size > 0 && (
            <p className="m-0">
              {`Ukryte kategorie: ${hiddenCategories.size} · `}
              <Link href="/ustawienia/kalendarz" className="font-medium text-foreground underline underline-offset-2">
                Pokaż w ustawieniach
              </Link>
            </p>
          )}
        </div>
        </div>
      </div>
      {selectedKey && selectedOccurrence && (
        <BlockPopover
          // The key makes the popover open anew, with its entrance animation, when going from block to block
          key={selectedOccurrence.key}
          occurrence={selectedOccurrence}
          tasks={data.tasks}
          habits={blockHabits.get(selectedOccurrence.key) ?? []}
          progress={data.habits?.progress ?? []}
          onToggleHabit={(item, amount) => void changeHabit(item, amount)}
          category={data.categories.find(
            (c) => c.id === selectedOccurrence.categoryId,
          )}
          project={data.blockProjects.get(selectedOccurrence.blockId)}
          projectTasks={data.projectTasks}
          clock={data.profile.clock}
          status={todayBlockByKey.get(selectedOccurrence.key)?.status ?? "planned"}
          onConfirm={() => {
            const b = todayBlockByKey.get(selectedOccurrence.key);
            if (b) void confirmDone(b);
          }}
          onMissed={() => {
            const b = todayBlockByKey.get(selectedOccurrence.key);
            setSelectedKey(null);
            if (b) void openMove(b);
          }}
          align={popoverAlign(selectedOccurrence.date)}
          // Agenda rows take the full width of the card: the popover opens below the row
          side={agenda ? "bottom" : "right"}
          applyOptimistic={applyOptimistic}
          onEdit={() => editBlock(selectedOccurrence)}
          onDuplicate={() =>
            pickSlot({ item: { ...selectedOccurrence, workout: false }, duplicate: true, save: (to) => copyBlock(selectedOccurrence, to) })
          }
          onMove={
            ["done", "partial"].includes(todayBlockByKey.get(selectedOccurrence.key)?.status ?? "planned")
              ? undefined
              : () => {
                  const b = todayBlockByKey.get(selectedOccurrence.key);
                  if (b) pickSlot({ item: { ...selectedOccurrence, workout: false }, duplicate: false, save: (to) => moveBlock(b, to, "all") });
                }
          }
          onDelete={() => {
            if (selectedOccurrence.recurrence) deleteBlock(selectedOccurrence);
            else {
              setSelectedKey(null);
              // The Undo of an earlier edit of this block has nothing to undo any more
              toast.dismiss(`edit-block-${selectedOccurrence.blockId}`);
              scheduleDelete(selectedOccurrence, "all");
              // The block the focus would return to is gone: focus the Undo in the newest toast (sonner mounts it a
              // moment later, the newest one has data-index 0)
              window.setTimeout(() =>
                document
                  .querySelector<HTMLElement>(
                    '[data-sonner-toast][data-index="0"] [data-button]',
                  )
                  ?.focus(),
              );
            }
          }}
          // Closes only its own selection: a late close after a click on another entry does not clear the new popover
          onClose={() => setSelectedKey((current) => (current === selectedOccurrence.key ? null : current))}
        />
      )}
      {selectedWorkout && (
        <TrainingPopover
          key={selectedWorkout.key}
          item={selectedWorkout}
          status={sportStatus(selectedWorkout, { today, nowMin: nowMinutes })}
          anchor={document.querySelector<HTMLElement>(
            `[data-sport-key="${selectedWorkout.key}"]`,
          )}
          clock={data.profile.clock}
          align={popoverAlign(selectedWorkout.date)}
          // Agenda rows take the full width of the card: the popover opens below the row
          side={agenda ? "bottom" : "right"}
          onClose={() => setSelectedKey((current) => (current === selectedWorkout.key ? null : current))}
          onDuplicate={() => pickWorkout(selectedWorkout, true)}
          onMove={() => pickWorkout(selectedWorkout, false)}
        />
      )}
      {picking && (
        <SlotDialog
          item={picking.item}
          duplicate={picking.duplicate}
          today={today}
          nowMin={nowMinutes}
          clock={data.profile.clock}
          weekStart={weekStart}
          onPick={picking.save}
          onClose={() => setPicking(null)}
        />
      )}
      {moving && (
        <MoveDialog
          block={moving.block}
          busy={moving.busy}
          today={today}
          nowMin={nowMinutes}
          clock={data.profile.clock}
          weekStart={weekStart}
          recurring={occurrences.find((o) => o.key === moving.block.key)?.recurring}
          categoryName={data.categories.find((c) => c.id === moving.block.categoryId)?.name ?? null}
          onLeave={(reason) => leaveMissed(moving.block, reason)}
          onMove={(to, scope) => moveBlock(moving.block, to, scope)}
          onClose={() => setMoving(null)}
        />
      )}
      {openEntry && openRenewal && (
        <RenewalPopover
          key={openRenewal.key}
          item={openRenewal}
          anchor={openEntry.anchor}
          today={today}
          currency={data.profile.currency}
          side={view === "miesiac" ? "right" : "bottom"}
          align={
            view === "miesiac" ? popoverAlign(openRenewal.date) : "center"
          }
          onClose={() => setOpenEntry(null)}
          onHide={() => hideLayer("showRenewals", "Odnowienia")}
        />
      )}
      {openEntry && openTerm && (
        <TermPopover
          key={openTerm.key}
          item={openTerm}
          anchor={openEntry.anchor}
          today={today}
          clock={data.profile.clock}
          side={view === "miesiac" ? "right" : "bottom"}
          align={view === "miesiac" ? popoverAlign(openTerm.date) : "center"}
          // A late close (a click on another term has already opened the next popover) does not close the new one
          onClose={() => setOpenEntry((current) => (current?.key === openTerm.key ? null : current))}
        />
      )}
      {openEntry && openPageDate && (
        <PageDatePopover
          key={openPageDate.key}
          item={openPageDate}
          anchor={openEntry.anchor}
          today={today}
          side={view === "miesiac" ? "right" : "bottom"}
          align={view === "miesiac" ? popoverAlign(openPageDate.date) : "center"}
          onClose={() => setOpenEntry((current) => (current?.key === openPageDate.key ? null : current))}
          onHide={() => hideLayer("showPages", "Strony")}
        />
      )}
      {openEntry && tripCalendar && popoverTrip && (openTripEntry || openSkipped) && (
        <TripPopover
          key={openEntry.key}
          item={openTripEntry ? { type: "entry", event: openTripEntry } : { type: "skipped", skip: openSkipped! }}
          data={popoverTrip}
          context={tripCalendar.context}
          skippedCount={skippedItems.filter((s) => s.tripId === popoverTrip.trip.id).length}
          skippedShown={revealedTrips.includes(popoverTrip.trip.id)}
          onToggleSkipped={() => {
            const { id } = popoverTrip.trip;
            setOpenEntry(null);
            setRevealedTrips((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
          }}
          onRemove={removeFromCalendar}
          onRestore={restoreSkippedItem}
          anchor={openEntry.anchor}
          side={agenda || openTripEntry?.startMin === null ? "bottom" : "right"}
          onClose={() => setOpenEntry((current) => (current?.key === openEntry.key ? null : current))}
        />
      )}
      {dialog?.type === "entry" && (
        <NewEntryPopover
          anchor={entryAnchor}
          date={dialog.date}
          startMin={dialog.startMin}
          clock={data.profile.clock}
          align={popoverAlign(dialog.date)}
          onBlock={() =>
            setDialog({
              type: "block",
              mode: "create",
              initial: {
                title: "",
                categoryId: null,
                date: dialog.date,
                startMin: dialog.startMin,
                // A block does not cross midnight
                durationMin: Math.min(layers.blockMin, 1440 - dialog.startMin),
                recurrence: null,
                note: "",
                remind: true,
              },
            })
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "block" && (
        <BlockDialog
          mode={dialog.mode}
          initial={dialog.initial}
          categories={data.categories}
          projects={data.projects}
          projectCategoryId={data.projectCategoryId}
          clock={data.profile.clock}
          weekStart={weekStart}
          today={today}
          onCategoryCreated={addCategory}
          onSaved={closeBlockDialog}
          onCancel={closeBlockDialog}
          onUndone={() => router.refresh()}
        />
      )}
      {dialog?.type === "drag" && (
        <ScopeDialog
          intent="move"
          subtitle={`${[
            `„${dialog.occurrence.title}” powtarza się ${dialog.occurrence.recurrence ? repeatsText(dialog.occurrence.recurrence) : "co tydzień"}`,
            dialog.result.date !== dialog.occurrence.date
              ? `nowy dzień: ${WEEKDAYS_SHORT[weekdayOf(dialog.result.date)]}`
              : null,
            `nowa godzina: ${formatClockTime(Math.floor(dialog.result.startMin / 60), dialog.result.startMin % 60, data.profile.clock)}–${formatClockTime(Math.floor((dialog.result.startMin + dialog.result.durationMin) / 60), (dialog.result.startMin + dialog.result.durationMin) % 60, data.profile.clock)}`,
          ]
            .filter(Boolean)
            .join(" · ")}.`}
          date={dialog.occurrence.key.slice(dialog.occurrence.blockId.length + 1)}
          timeLabel={`${formatClockTime(Math.floor(dialog.occurrence.startMin / 60), dialog.occurrence.startMin % 60, data.profile.clock)}–${formatClockTime(Math.floor((dialog.occurrence.startMin + dialog.occurrence.durationMin) / 60), (dialog.occurrence.startMin + dialog.occurrence.durationMin) % 60, data.profile.clock)}`}
          // Another day: a daily or weekdays series allows only "only this", other series allow "following" only on the
          // first occurrence (the same rules as in planScopeChange)
          disableFollowing={
            dialog.result.date === dialog.occurrence.date
              ? undefined
              : dialog.occurrence.recurrence?.freq === "daily" ||
                  dialog.occurrence.recurrence?.freq === "weekdays"
                ? DAY_CHANGE_WEEKLY_ONLY
                : !isFirstOccurrence(dialog.occurrence)
                  ? DAY_CHANGE_NOT_FOLLOWING
                  : undefined
          }
          disableAll={
            dialog.result.date !== dialog.occurrence.date &&
            (dialog.occurrence.recurrence?.freq === "daily" ||
              dialog.occurrence.recurrence?.freq === "weekdays")
              ? DAY_CHANGE_WEEKLY_ONLY
              : undefined
          }
          onPick={(scope) => {
            setDialog(null);
            saveDrag(dialog.occurrence, scope, dialog.result);
          }}
          onCancel={() => {
            setDialog(null);
            setBlockPreview(null);
          }}
        />
      )}
      {dialog?.type === "delete" && (
        <DeleteBlockDialog
          occurrence={dialog.occurrence}
          clock={data.profile.clock}
          onDeleted={() => setDialog(null)}
          onCancel={() => setDialog(null)}
          onSchedule={(scope) => scheduleDelete(dialog.occurrence, scope)}
        />
      )}
    </>
  );
}
