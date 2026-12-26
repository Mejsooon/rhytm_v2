"use client";

// The whole state lives here: clock, dialogs, address parameters and saves; every change of a workout is visible at
// once and has a toast with undo
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Dumbbell, Search } from "lucide-react";
import { toast } from "sonner";

import { MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { KpiRow } from "@/components/kpi-row";
import { PageHeading } from "@/components/page-heading";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button as UiButton } from "@/components/ui/button";
import { minutesNow } from "@/features/calendar/load-calendar";
import { SlotDialog } from "@/features/calendar/slot-dialog";
import { slotText, type Slot } from "@/features/calendar/slot-model";
import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import { addDays, isoWeekNumber } from "@/features/calendar/view-range";
import { openSearch } from "@/features/search/open-search";
import { cn } from "@/lib/utils";
import { activityKinds } from "./activities";
import { ActivityDialog } from "./activity-dialog";
import { ActivitySteps } from "./activity-steps";
import { cancelGymLog, openGymLog } from "./gym-actions";
import type { SportData } from "./load-sport";
import { takeSportAsk } from "./link-request";
import { MissedDialog } from "./missed-dialog";
import { hhmm, parseHour, plPlural, SKIP_REASONS, sportItemHref, sportStatus, type RunKind, type SkipReason, type SportItem } from "./model";
import { runContext } from "./overview-model";
import { extendText } from "./extend-run";
import { PlanDialog } from "./plan-dialog";
import { PlanSteps } from "./plan-steps";
import { RunDialog } from "./run-dialog";
import { RunResultDialog } from "./run-result-dialog";
import { RunSteps } from "./run-steps";
import {
  deleteItems,
  duplicateSession,
  extendRun,
  markMissed,
  moveSession,
  restoreToPlan,
  undoSession,
  type ChangeResult,
  type SessionBefore,
} from "./session-actions";
import { SportAddMenu } from "./sport-add-menu";
import { SAVE_ERROR, useUndoToast } from "./sport-dialog";
import { SportEmpty } from "./sport-empty";
import { SportHistory } from "./sport-history";
import { SportOwn } from "./sport-own";
import { RecordsPanel, UpcomingPanel } from "./sport-panels";
import { SportTime } from "./sport-time";
import { SportWeek, type PlanPrefill } from "./sport-week";
import { monthReadouts, ownReadouts, ownSummary, sportKpis } from "./stats-model";
import { useSportClock } from "./use-sport-clock";
import { shortDay, isOwn, ownSport, ownSports, planDay, targetOf, weekModel, weekRange, type ExtendableRun } from "./week-model";

const BTN = "border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground has-[>svg]:px-4";
const BTN_S = "h-8 border-black/10 bg-white px-3 text-[13.5px] hover:bg-[#f6f6f6] hover:text-foreground";
const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";

type Deletion = { id: string; items: SportItem[]; draftId?: string };

export function SportView({
  data,
  selectedKey,
  newGym,
  runId = null,
  newRun = null,
  deleteKey = null,
  planBack = null,
}: {
  data: SportData;
  // `?wybrany={key}` (from the main calendar): the popover of this workout is open at once
  selectedKey: string | null;
  // `?nowy=silownia&data&godzina`: a gym log opened at once, the plan dialog in the future (null in a field = today /
  // just finished)
  newGym: { date: IsoDate | null; start: string | null } | null;
  // `?bieg={id}`: run dialog to edit or complete
  runId?: string | null;
  // `?nowy=bieg&data&godzina`: dialog of a new run (null in a field = today / now)
  newRun?: { date: IsoDate | null; start: string | null } | null;
  // `?usun={key}`: deletion from another screen; here the workout disappears, with undo in the toast
  deleteKey?: string | null;
  // `?plan={day}&od&do&szablon&trening`: back from the template editor to the plan dialog with the same schedule;
  // `?plan={day}&rodzaj&km`: "Zaplanuj ten bieg" from Today
  planBack?: { date: IsoDate; start?: string; end?: string; templateId?: string; itemKey: string | null; run?: { runKind: RunKind; distanceText?: string } } | null;
}) {
  const router = useRouter();
  const { profile, month, today } = data;
  const { timezone } = profile;

  const clock = useSportClock({ today, nowMin: data.nowMin, timezone });

  // The change is visible at once; after the server responds (also with an error) the server data stays
  const [workouts, showChange] = useOptimistic(data.items, (list, c: { key: string; patch: Partial<SportItem> }) =>
    list.map((i) => (i.key === c.key ? { ...i, ...c.patch } : i)),
  );
  const [saving, startSaving] = useTransition();

  // The workout disappears at once, the server gets the deletion after 6 s or when the screen is left
  const deferred = useDeferredDelete<Deletion>({
    delayMs: 6000,
    commit: async ({ items, draftId }) => {
      try {
        if (draftId) return await cancelGymLog(draftId);
        return await deleteItems({
          sessionIds: items.flatMap((i) => i.sessionId ?? []),
          occurrences: items.flatMap((i) => (i.sessionId ? [] : { templateId: i.templateId ?? "", date: planDay(i) })),
        });
      } finally {
        // Also after an error: some may have been deleted
        router.refresh();
      }
    },
  });
  const { flush } = deferred;
  const hidden = useMemo(
    () => new Set([...deferred.hidden.flatMap((j) => j.items.map((i) => i.key)), ...(deleteKey ? [deleteKey] : [])]),
    [deferred.hidden, deleteKey],
  );
  const items = useMemo(() => workouts.filter((i) => !hidden.has(i.key)), [workouts, hidden]);

  // Without the sets of workouts being deleted, so that they do not count for records
  const details = useMemo(
    () => ({
      exercises: data.exercises,
      setsHistory: data.setsHistory.filter((s) => !hidden.has(`s:${s.sessionId}`)),
      templates: data.templates,
      profile,
    }),
    [data.exercises, data.setsHistory, data.templates, profile, hidden],
  );
  // Own sport (without running and gym in the settings): the week, side blocks and numbers show only this sport; the
  // history has the "Wszystkie" tab
  const own = useMemo(() => ownSport(profile.tracked), [profile.tracked]);
  // There may be several tracked sports: the goal, numbers and card concern the first, the other views all of them
  const ownList = useMemo(() => ownSports(profile.tracked), [profile.tracked]);
  const visible = useMemo(() => (own ? items.filter((i) => isOwn(i, ownList)) : items), [items, own, ownList]);
  const week = useMemo(() => weekModel(visible, profile, clock), [visible, profile, clock]);
  const monthNumbers = useMemo(
    () => (own ? ownReadouts(items, own.name, clock) : monthReadouts(items, details, clock)),
    [own, items, details, clock],
  );
  // Records: without gym sets when gym is hidden
  const visibleDetails = useMemo(() => (own ? { ...details, setsHistory: [] } : details), [own, details]);
  const summary = useMemo(() => (own ? ownSummary(items, own.name, clock) : null), [own, items, clock]);
  const ownColor = own ? activityKinds(data.activityKinds).find((k) => k.name.toLowerCase() === own.name.toLowerCase())?.color : undefined;

  const [selected, setSelected] = useState<string | null>(selectedKey);
  // `?wybrany=` leads to a popover in the calendar
  const [mode, setMode] = useState<"list" | "calendar">(selectedKey ? "calendar" : "list");

  // New server data (Next 16 Activity keeps the route in memory, so the state is set during render): `wybrany` in the
  // address opens its popover (also when coming again from the calendar), and another month closes popovers.
  const [dataFor, setDataFor] = useState(data);
  if (dataFor !== data) {
    setDataFor(data);
    if (selectedKey) {
      setSelected(selectedKey);
      setMode("calendar");
    } else if (dataFor.month !== data.month) {
      setSelected(null);
    }
  }
  // A workout that is deleted (or outside the data) has no popover
  if (selected !== null && !items.some((i) => i.key === selected)) {
    setSelected(null);
  }

  // `?wybrany=` leaves the address right after it is taken over (otherwise each refresh would open the popover again),
  // not when the popover closes: a click on a link closes it too, and clearing would interrupt that navigation. A
  // workout of another month (an old or shortened link) first moves to its month. Once per key and month.
  const takenKey = useRef<string | null>(null);
  useEffect(() => {
    const takingKey = selectedKey && `${selectedKey}|${month}`;
    if (takenKey.current === takingKey) return;
    takenKey.current = takingKey;
    if (selectedKey === null) return;
    const item = items.find((i) => i.key === selectedKey);
    const href = item && item.date.slice(0, 7) !== month ? sportItemHref(item) : `/sport?miesiac=${month}`;
    router.replace(href, { scroll: false });
  }, [selectedKey, items, month, router]);

  function remove(list: SportItem[]) {
    const [i] = list;
    deferred.schedule(
      { id: list.map((x) => x.key).join(), items: list },
      list.length === 1 ? `Usunięto „${i.title}” · ${shortDay(i.date)}` : `Usunięto ${plPlural(list.length, "trening", "treningi", "treningów")}`,
    );
  }

  // `?usun=`: one deferred deletion and a clean address. After the current step, because in development React runs
  // effects twice, and unmounting performs deferred deletions at once. The workout may be gone (refreshed address).
  const handledDelete = useRef<string | null>(null);
  useEffect(() => {
    if (deleteKey === null) {
      handledDelete.current = null;
      return;
    }
    if (handledDelete.current === deleteKey) return;
    const t = window.setTimeout(() => {
      handledDelete.current = deleteKey;
      const item = data.items.find((i) => i.key === deleteKey);
      if (takeSportAsk(`usun:${deleteKey}`) && item) remove([item]);
      router.replace(`/sport?miesiac=${month}`, { scroll: false });
    });
    return () => window.clearTimeout(t);
    // remove only calls the stable `schedule`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteKey, data.items, month, router]);

  // The run dialog follows from the address; closing clears the address (the month stays) and hides the dialog at once
  const runKey = runId ? `b|${runId}` : newRun ? `n|${newRun.date ?? ""}|${newRun.start ?? ""}` : null;
  const [closedRun, setClosedRun] = useState<string | null>(null);
  if (closedRun !== null && runKey !== closedRun) {
    setClosedRun(null);
  }
  const editedRun = runId ? (items.find((i) => i.kind === "run" && i.sessionId === runId) ?? null) : null;
  // A schedule in the future (such as from the calendar grid): planning opens instead of saving
  const runToPlan = newRun !== null && ((newRun.date ?? today) > today || ((newRun.date ?? today) === today && (parseHour(newRun.start ?? "") ?? 0) > clock.nowMin));
  const runDialogOpen = runKey !== null && runKey !== closedRun && ((newRun !== null && !runToPlan) || editedRun !== null);
  // A plan whose time has come gets the result dialog; a future plan and a completed run get the editor. Chosen once
  // per address, so that neither the passing time nor fresh data replaces an open dialog.
  const [urlDialog, setUrlDialog] = useState<{ key: string; result: boolean } | null>(null);
  if (runKey === null ? urlDialog !== null : urlDialog?.key !== runKey && runDialogOpen) {
    setUrlDialog(
      runKey === null
        ? null
        : { key: runKey, result: editedRun !== null && editedRun.planned && sportStatus(editedRun, clock) !== "planned" },
    );
  }
  function closeRun() {
    setClosedRun(runKey);
    router.replace(`/sport?miesiac=${month}`, { scroll: false });
  }

  // "Now" in the profile time zone, rounded down to 15 min (a new workout from the button)
  function currentTime() {
    const min = minutesNow(timezone);
    return hhmm(min - (min % 15));
  }

  // The run dialog reads its state from the address: `?bieg={id}` or `?nowy=bieg&data&godzina`
  function openRun(req: { sessionId: string } | { date: IsoDate; start: string }) {
    router.push(
      "sessionId" in req
        ? `/sport?miesiac=${month}&bieg=${req.sessionId}`
        : `/sport?miesiac=${month}&nowy=bieg&data=${req.date}&godzina=${req.start}`,
      { scroll: false },
    );
  }

  // A new workout in steps or, with `item`, the editor of a planned one
  const [plan, openPlan] = useState<PlanPrefill | null>(null);

  // `?plan=`: the plan dialog once per visit and a clean address. The template or workout may be gone, then only the
  // schedule stays.
  const handledPlan = useRef(false);
  useEffect(() => {
    if (planBack === null) {
      handledPlan.current = false;
      return;
    }
    if (handledPlan.current) return;
    handledPlan.current = true;
    const { itemKey, templateId, run, ...schedule } = planBack;
    const item = data.items.find((i) => i.key === itemKey && i.planned);
    const known = templateId === "pusty" ? null : data.templates.some((t) => t.id === templateId) ? templateId : undefined;
    openPlan(run ? { kind: "run", ...schedule, ...run } : { kind: "gym", ...schedule, templateId: known, item });
    router.replace(`/sport?miesiac=${month}`, { scroll: false });
  }, [planBack, data.items, data.templates, month, router]);

  const edit = (item: SportItem) => openPlan({ kind: item.kind, item });

  // Not while typing and not with an open dialog, popover or menu
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "p" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      e.preventDefault();
      openPlan(own ? { kind: "other" } : {});
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [own]);

  // Protects from a second log after a double click
  const opening = useRef(false);
  async function goToLog(action: () => Promise<{ ok: boolean; id?: string; message?: string }>) {
    if (opening.current) return;
    opening.current = true;
    // Deferred deletions first: a discarded draft of this workout would come back as this log and disappear when the
    // screen changes
    if (!(await flush())) {
      opening.current = false;
      return;
    }
    const result = await action().catch(() => null);
    opening.current = false;
    if (result?.ok && result.id) router.push(`/sport/trening/${result.id}`);
    else toast.error(result?.message ?? SAVE_ERROR);
  }

  // `?nowy=silownia`: open the log once and replace the address with the workout screen (going back does not open
  // another one); a future schedule gets the plan dialog instead of a log. The ref resets when the parameters leave the
  // address: Next 16 Activity keeps the screen in memory, and the same calendar slot must work again. A new run with a
  // future schedule goes to the plan too; the others are opened by the dialog above.
  const newDate = newGym ? (newGym.date ?? today) : runToPlan ? (newRun?.date ?? today) : null;
  const newStart = (newGym ?? newRun)?.start ?? undefined;
  const newKind = newGym ? ("gym" as const) : ("run" as const);
  const newPlan = newDate !== null && (newDate > today || (newDate === today && (parseHour(newStart ?? "") ?? 0) > clock.nowMin));
  const handledNew = useRef<string | null>(null);
  useEffect(() => {
    if (newDate === null) {
      handledNew.current = null;
      return;
    }
    const key = `${newKind}|${newDate}|${newStart}`;
    if (handledNew.current === key) return;
    handledNew.current = key;
    // Taken also for a plan, so that the marker does not wait for a later address from outside
    const asked = takeSportAsk("silownia");
    void (async () => {
      if (newPlan) {
        openPlan({ kind: newKind, date: newDate, start: newStart });
        router.replace(`/sport?miesiac=${month}`, { scroll: false });
        return;
      }
      // Opened from outside: the entry is made only after a click
      if (!asked) {
        router.replace(`/sport?miesiac=${month}`, { scroll: false });
        toast("Zapisać nowy trening siłowy?", {
          action: { label: "Otwórz wpis", onClick: () => void goToLog(() => openGymLog({ date: newDate, start: newStart })) },
        });
        return;
      }
      // A failed deletion has already shown its message
      const result = (await flush()) ? await openGymLog({ date: newDate, start: newStart }).catch(() => null) : undefined;
      if (result?.ok && result.id) {
        router.replace(`/sport/trening/${result.id}`);
        return;
      }
      if (result !== undefined) toast.error(result && !result.ok ? result.message : SAVE_ERROR);
      router.replace(`/sport?miesiac=${month}`);
    })();
    // goToLog only calls the stable `flush` and `router`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newDate, newStart, newPlan, newKind, month, router, flush]);

  // Dialog of another sport (item: null = new workout, `date` = its day instead of today) and of a run result
  const [activity, setActivity] = useState<{ item: SportItem | null; date?: IsoDate } | null>(null);
  const [runResult, setRunResult] = useState<{ item: SportItem; mode: "save" | "done" } | null>(null);

  // From tomorrow a plan, up to today a save with this day
  function addOnDay(kind: SportItem["kind"], date: IsoDate) {
    if (date > today) openPlan({ kind, date });
    else if (kind === "run") openRun({ date, start: currentTime() });
    else if (kind === "other") setActivity({ item: null, date });
    // A past day with a time: without it, right after midnight the log would land on the day before
    else void goToLog(() => openGymLog(date === today ? { date } : { date, start: currentTime() }));
  }

  function enterResult(i: SportItem, mode: "save" | "done") {
    if (i.kind === "run") {
      setRunResult({ item: i, mode });
      return;
    }
    if (i.kind === "other") {
      setActivity({ item: i });
      return;
    }
    const { sessionId, templateId } = i;
    // A missed template day is saved without sets, under its plan day: openGymLog adds empty sets, and the workout
    // stops being missed only after "Zapisz trening"
    const skippedWithoutSets = i.skippedAt && templateId && i.templateDate && !data.setsHistory.some((s) => s.sessionId === sessionId);
    if (sessionId === null || skippedWithoutSets) {
      const occurrenceDate = i.templateDate ?? planDay(i);
      void goToLog(() => openGymLog({ date: i.date, start: hhmm(i.startMin), templateId: templateId ?? undefined, occurrenceDate }));
    } else {
      router.push(`/sport/trening/${sessionId}`);
    }
  }

  // Gym without a log or missed shows a popover in the calendar: opening alone neither creates a log nor restores the
  // plan
  function openItem(i: SportItem) {
    if (i.kind === "gym" && (i.sessionId === null || sportStatus(i, clock) === "missed")) {
      if (i.date.slice(0, 7) !== month) {
        router.push(sportItemHref(i), { scroll: false });
        return;
      }
      setMode("calendar");
      setSelected(i.key);
    } else if (i.kind === "other") {
      // A plan before its time is a change of the plan, after it a result
      if (sportStatus(i, clock) === "planned") edit(i);
      else setActivity({ item: i });
    }
    else if (i.kind === "run" && i.sessionId) openRun({ sessionId: i.sessionId });
    else enterResult(i, "save");
  }

  // One change at a time; true = saved. The ref blocks a second click before `saving` disables the buttons, and lets go
  // together with it, so when fresh server data is already here.
  const inProgress = useRef(false);
  useEffect(() => {
    if (!saving) inProgress.current = false;
  }, [saving]);
  function change(item: SportItem, patch: Partial<SportItem>, action: () => Promise<ChangeResult>, text: string): Promise<boolean> {
    if (inProgress.current) return Promise.resolve(false);
    inProgress.current = true;
    return new Promise((resolve) =>
      startSaving(async () => {
        showChange({ key: item.key, patch });
        if (!(await flush())) {
          resolve(false);
          return;
        }
        const result = await action().catch(() => null);
        if (result?.ok) announce(text, result);
        else toast.error(result?.message ?? SAVE_ERROR);
        router.refresh();
        resolve(Boolean(result?.ok));
      }),
    );
  }
  const undoToast = useUndoToast();
  function announce(text: string, saved: { id: string; before: SessionBefore }) {
    undoToast(text, () => undoSession(saved.id, saved.before));
  }

  const [missed, setMissed] = useState<SportItem | null>(null);
  const [picking, setPicking] = useState<{ item: SportItem; duplicate: boolean } | null>(null);
  // The workout from which the dialog was opened gets focus after closing (when it is gone, the week card or the
  // history gets it)
  const dialogItem = useRef<string | null>(null);
  const dialogCard = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const history = useRef<HTMLDivElement>(null);
  function askFrom(item: SportItem, origin = card) {
    dialogItem.current = item.key;
    dialogCard.current = origin.current;
  }
  function askMissed(item: SportItem, origin = card) {
    askFrom(item, origin);
    setMissed(item);
  }
  function pickSlot(item: SportItem, duplicate: boolean, origin = card) {
    askFrom(item, origin);
    setPicking({ item, duplicate });
  }
  function returnFocus(e: Event) {
    e.preventDefault();
    // "Wybierz termin" took the place of the missed dialog and already holds focus
    if (document.querySelector("[data-slot=dialog-content]")) return;
    const focusTargets = [...(dialogCard.current?.querySelectorAll<HTMLElement>("[data-workout]") ?? [])];
    (focusTargets.find((k) => k.dataset.workout === dialogItem.current) ?? dialogCard.current?.querySelector<HTMLElement>("section"))?.focus();
  }
  const skipped = (skipReason: SkipReason | null) => ({ skippedAt: new Date().toISOString(), skipReason });
  // An error leaves the dialog open
  async function leaveMissed(i: SportItem, reason: SkipReason | null) {
    const text = `„${i.title}” niezrobiony${reason ? ` · ${SKIP_REASONS[reason].toLowerCase()}` : ""}`;
    if (!(await change(i, skipped(reason), () => markMissed(targetOf(i), reason), text))) return;
    // A template occurrence comes back from the server as a session with a new key, so its tile is about to disappear
    if (!i.sessionId) dialogItem.current = null;
    setMissed(null);
  }
  async function saveSlot({ item: i, duplicate }: { item: SportItem; duplicate: boolean }, to: Slot) {
    const start = hhmm(to.startMin);
    const when = slotText(to, profile.clock);
    const ok = await (duplicate
      ? change(i, {}, () => duplicateSession(targetOf(i), to.date, start), `Skopiowano „${i.title}” na ${when}`)
      : change(i, { ...to, skippedAt: null, skipReason: null }, () => moveSession(targetOf(i), to.date, start), `„${i.title}” przeniesiony na ${when}`));
    if (!ok) return;
    if (!duplicate && !i.sessionId) dialogItem.current = null;
    setPicking(null);
  }
  const skip = (i: SportItem) =>
    void change(i, skipped(null), () => markMissed(targetOf(i), null), `Pominięto „${i.title}” · ${shortDay(i.date)}`);
  function restore(i: SportItem) {
    const id = i.sessionId;
    if (id) void change(i, { skippedAt: null, skipReason: null }, () => restoreToPlan(id), `Przywrócono „${i.title}”`);
  }
  function extend(i: ExtendableRun, km: number) {
    void change(i, { distanceKm: km }, () => extendRun(i.sessionId, km), extendText(i, km, week.goals));
  }

  const runProps = { today, profile, ...runContext(items, profile, today, editedRun?.key), flush };

  // New account: nothing saved, no unfinished log and no template (a template alone gives the regular screen)
  const draft = data.draft && !deferred.hidden.some((j) => j.draftId === data.draft?.id) ? data.draft : null;
  const isNewAccount = data.items.length === 0 && data.templates.length === 0 && data.draft === null;

  return (
    <div data-testid="web-sport" className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title="Sport"
        webBefore={
          <UiButton variant="outline" className={cn(BTN, "gap-1.5 font-normal text-[#52525b] hover:text-[#52525b]")} onClick={() => openSearch("sport")}>
            <Search aria-hidden="true" className="size-[15px]" />
            Szukaj treningów
          </UiButton>
        }
        webAction={
          <>
            <UiButton asChild variant="outline" className={cn(BTN, "gap-1.5")}>
              <Link href="/sport/szablony">
                <ClipboardList aria-hidden="true" className="size-[15px]" />
                Szablony
              </Link>
            </UiButton>
            <UiButton asChild variant="outline" className={cn(BTN, "gap-1.5")}>
              <Link href="/sport/cwiczenia">
                <Dumbbell aria-hidden="true" className="size-[15px]" />
                Ćwiczenia
              </Link>
            </UiButton>
            <SportAddMenu
              templates={data.templates}
              onRun={() => openRun({ date: today, start: currentTime() })}
              onEmptyGym={() => void goToLog(() => openGymLog({ date: today }))}
              onTemplate={(templateId) => void goToLog(() => openGymLog({ date: today, templateId }))}
              onActivity={() => setActivity({ item: null })}
              onPlan={() => openPlan({})}
            />
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        {!isNewAccount && (
          <PageHeading
            // ISO number from the middle of the week (a week from Sunday starts in the previous one)
            label={`01 · Sport · ${MONTHS[Number(today.slice(5, 7)) - 1]} ${today.slice(0, 4)} · tydz. ${isoWeekNumber(addDays(week.from, 3))}`}
            title="Sport"
            after={weekRange(week.from, week.to)}
            spaceBelow
          >
            <UpcomingPanel items={visible} data={visibleDetails} clock={clock} busy={saving} onSkip={skip} onReschedule={edit} />
            <RecordsPanel items={visible} data={visibleDetails} clock={clock} />
          </PageHeading>
        )}

        {draft && (
          <div className="flex items-center gap-2 rounded-[12px] border border-black/[.07] bg-white px-6 py-3 text-sm shadow-xs">
            <span className="min-w-0 flex-1 truncate">
              Niedokończony wpis: <b className="font-medium">{draft.title}</b>
              {` · ${Number(draft.date.slice(8))}.${draft.date.slice(5, 7)}`}
            </span>
            <UiButton asChild variant="outline" className={BTN_S}>
              <Link href={`/sport/trening/${draft.id}`}>Dokończ</Link>
            </UiButton>
            <UiButton
              variant="ghost"
              size="sm"
              className="text-[13.5px]"
              onClick={() => deferred.schedule({ id: `draft:${draft.id}`, items: [], draftId: draft.id }, `Odrzucono wpis „${draft.title}”`)}
            >
              Odrzuć
            </UiButton>
          </div>
        )}

        {isNewAccount ? (
          <SportEmpty
            profile={profile}
            onGym={() => void goToLog(() => openGymLog({ date: today }))}
            onRun={() => openRun({ date: today, start: currentTime() })}
            onActivity={() => setActivity({ item: null })}
          />
        ) : (
          <>
            <div className={cn("[animation-delay:40ms]", ENTRANCE)}>
              <KpiRow label="Odczyt tygodnia i miesiąca" items={sportKpis(week.goals, monthNumbers)} />
            </div>

            <div ref={card} className={cn("[animation-delay:80ms]", ENTRANCE)}>
              <SportWeek
                model={week}
                today={today}
                items={visible}
                queue={items}
                details={details}
                clock={clock}
                busy={saving}
                onMissed={(item) => askMissed(item)}
                onMove={(item) => pickSlot(item, false)}
                onDuplicate={(item) => pickSlot(item, true)}
                onSkip={skip}
                onRestore={restore}
                onResult={enterResult}
                onOpen={openItem}
                onPlan={openPlan}
                onExtend={extend}
              />
            </div>
            <div className={cn("[animation-delay:120ms]", ENTRANCE)}>
              {own && summary ? (
                <SportOwn name={own.name} color={ownColor} summary={summary} />
              ) : (
                <SportTime items={items} weekStart={profile.weekStart} clock={clock} />
              )}
            </div>

            <div ref={history} className={cn("[animation-delay:160ms]", ENTRANCE)}>
              <SportHistory
                key={own?.name ?? ""}
                num={own ? "03" : "04"}
                items={items}
                details={details}
                clock={clock}
                month={month}
                mode={mode}
                onMode={(m) => {
                  setMode(m);
                  setSelected(null);
                }}
                selectedKey={selected}
                onSelect={setSelected}
                busy={saving}
                onAdd={addOnDay}
                onOpen={openItem}
                onDelete={(list) => {
                  remove(list);
                  // The button disappears together with the row or popover
                  history.current?.querySelector<HTMLElement>("section")?.focus({ preventScroll: true });
                }}
                onResult={enterResult}
                onReschedule={edit}
                onSkip={skip}
                onMissed={(item) => askMissed(item, history)}
                onMove={(item) => pickSlot(item, false, history)}
                onDuplicate={(item) => pickSlot(item, true, history)}
                onRestore={restore}
              />
            </div>
          </>
        )}
      </div>

      {missed && (
        <MissedDialog
          item={missed}
          status={sportStatus(missed, clock)}
          onLeave={(reason) => leaveMissed(missed, reason)}
          onMove={() => {
            setMissed(null);
            setPicking({ item: missed, duplicate: false });
          }}
          onClose={() => setMissed(null)}
          onCloseAutoFocus={returnFocus}
        />
      )}
      {picking && (
        <SlotDialog
          item={{ ...picking.item, workout: true }}
          duplicate={picking.duplicate}
          today={today}
          nowMin={clock.nowMin}
          clock={profile.clock}
          weekStart={profile.weekStart}
          onPick={(to) => saveSlot(picking, to)}
          onClose={() => setPicking(null)}
          onCloseAutoFocus={returnFocus}
        />
      )}
      {plan?.item && (
        <PlanDialog prefill={{ ...plan, item: plan.item }} data={data} flush={flush} onDelete={(i) => remove([i])} onClose={() => openPlan(null)} />
      )}
      {plan && !plan.item && (
        <PlanSteps
          prefill={plan}
          data={{ ...data, items, nowMin: clock.nowMin }}
          ownSport={own?.name}
          flush={flush}
          onLogNow={(templateId) => void goToLog(() => openGymLog({ date: today, templateId: templateId ?? undefined }))}
          onClose={() => openPlan(null)}
        />
      )}
      {runDialogOpen &&
        (!editedRun ? (
          <RunSteps
            key={runKey}
            date={newRun?.date ?? today}
            start={newRun?.start ?? currentTime()}
            items={items}
            {...runProps}
            onPlan={(prefill) => {
              closeRun();
              openPlan(prefill);
            }}
            onClose={closeRun}
          />
        ) : urlDialog?.result ? (
          <RunResultDialog key={runKey} item={editedRun} mode="save" data={{ ...data, items }} flush={flush} onClose={closeRun} />
        ) : (
          <RunDialog
            key={runKey}
            item={editedRun}
            date={editedRun.date}
            start={hhmm(editedRun.startMin)}
            {...runProps}
            onClose={closeRun}
          />
        ))}
      {runResult && <RunResultDialog item={runResult.item} mode={runResult.mode} data={{ ...data, items }} flush={flush} onClose={() => setRunResult(null)} />}
      {activity && !activity.item && (
        <ActivitySteps
          date={activity.date ?? today}
          start={currentTime()}
          today={today}
          profile={profile}
          kinds={data.activityKinds}
          items={items}
          flush={flush}
          onClose={() => setActivity(null)}
        />
      )}
      {activity?.item && (
        <ActivityDialog
          item={activity.item}
          // A result before the schedule is a workout done on another day
          date={activity.item.date > today ? today : activity.item.date}
          start={hhmm(activity.item.startMin)}
          today={today}
          profile={profile}
          kinds={data.activityKinds}
          flush={flush}
          onDelete={(i) => {
            setActivity(null);
            remove([i]);
          }}
          onClose={() => setActivity(null)}
        />
      )}
    </div>
  );
}
