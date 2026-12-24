import type { IsoDate } from "@/components/controls/calendar-math";
import type { PhoneFunctions, PhoneSport } from "@/features/phone/contract";
import type { ActivityKind } from "@/features/sport/activities";
import { formatPace, hhmm, type SkipReason, type SportItem } from "@/features/sport/model";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { isSaved, type Reply, useSend } from "~/data/use-send";
import { clockText, joined } from "~/screens/today/words";

import { type ActivityDraft, activityInput, activityInputOf, beforeOf, endOf, type PlanDraft, planDraft, type readActivity, readPlan, type readRun, type RunDraft, runInput, runInputOf } from "./form-model";
import { dayWord, kmText, type Sport, targetOf } from "./model";

type Answer = CallResult<Reply & { id?: string }>;
type Before = Parameters<PhoneFunctions["undoSession"]>[1];

export function useSportActions(data: PhoneSport, sport: Sport, refresh: () => Promise<void>) {
  const toast = useToast();
  const { submit, undoing } = useSend(refresh, "Nie wiadomo, czy trening się zapisał. Sprawdź w Sporcie.");
  const { clock, details } = sport;
  const dayOf = (day: IsoDate) => dayWord(day, clock.today);
  const at = (day: IsoDate, startMin: number) => joined(dayOf(day), clockText(startMin, details.profile.clock));

  const remove = (id: string) => run("deleteItems", { sessionIds: [id], occurrences: [] });
  const saveOld = (item: SportItem): Promise<Answer> => (item.kind === "run" ? run("saveRun", runInputOf(item)) : run("saveActivity", activityInputOf(item, data)));
  // Back to the workout as it was: its values first, then the times and marks of a plan
  const bringBack = async (item: SportItem): Promise<Answer> => {
    const answer = await saveOld(item);
    return item.planned && item.sessionId && isSaved(answer) ? run("undoSession", item.sessionId, beforeOf(item)) : answer;
  };
  // A new one goes away, a changed one gets its old values
  const undoOf = (item: SportItem | null, id?: string) => (item?.sessionId ? () => undoing(() => bringBack(item)) : id ? () => undoing(() => remove(id)) : undefined);

  const planCall = async (draft: PlanDraft, startMin: number): Promise<CallResult<Reply & { id?: string; before?: Before }>> => {
    const { item, copyOf, day } = draft;
    const plan = readPlan(draft, data);
    const start = hhmm(startMin);
    const end = endOf(day, startMin, plan.minutes);
    if (copyOf?.kind === "gym" && copyOf.sessionId) {
      const copy = await run("copyWorkout", copyOf.sessionId, day);
      if (!copy.ok || !("result" in copy) || !copy.result.ok || !copy.result.id) return copy;
      const { id } = copy.result;
      const moved = await run("moveSession", { sessionId: id }, day, start, end.end, { endDate: end.endDate });
      // Without its time it would stand at the hour of the old workout
      if (!isSaved(moved)) await remove(id);
      return moved.ok && "result" in moved && moved.result.ok ? { ...moved, result: { ok: true, id } } : (moved as Answer);
    }
    if (draft.kind === "gym")
      return run("planGymSession", {
        ...(item?.sessionId && { sessionId: item.sessionId }),
        ...(item ? item.templateId && { templateId: item.templateId } : draft.templateId && { templateId: draft.templateId }),
        ...(item && draft.templateId !== item.templateId && { newTemplateId: draft.templateId }),
        ...(item && !item.sessionId && { originalDate: item.key.slice(-10) }),
        date: day,
        start,
        ...end,
        showInCalendar: item?.showInCalendar ?? true,
      });
    // A plan without an end does not get one that nobody chose
    const isOpenEnded = item !== null && item.endLocal === null && readPlan(planDraft(sport, { item }), data).minutes === plan.minutes;
    const shared = { ...(item?.sessionId && { id: item.sessionId }), date: day, start, difficulty: item?.difficulty ?? null, note: item?.note ?? "", showInCalendar: item?.showInCalendar ?? true };
    if (draft.kind === "run") return run("saveRun", { ...shared, kind: draft.runKind, distanceKm: plan.km, durationS: null, plannedMin: isOpenEnded ? null : plan.minutes, feeling: item?.feeling ?? null });
    const { name, color, hasDistance } = plan.sport!;
    return run("saveActivity", { ...shared, kind: name, color, hasDistance, done: false, distanceKm: item?.title === name ? item.distanceKm : null, durationS: isOpenEnded ? null : plan.minutes * 60 });
  };

  return {
    saveRun: (draft: RunDraft, read: ReturnType<typeof readRun>, onSaved: () => void) =>
      submit(
        () => run("saveRun", runInput(draft, read)),
        ({ id }) => {
          onSaved();
          const isEdit = draft.item !== null && !draft.item.planned;
          toast(isEdit ? "Zapisano zmiany" : `Zapisano bieg: ${kmText(read.km ?? 0)}, ${formatPace(read.pace ?? 0)} /km`, undoOf(draft.item, id));
        },
        { once: draft.item === null },
      ),
    saveActivity: (draft: ActivityDraft, { km }: ReturnType<typeof readActivity>, kind: ActivityKind, onSaved: () => void) =>
      submit(
        () => run("saveActivity", activityInput(draft, kind, km)),
        ({ id }) => {
          onSaved();
          const isEdit = draft.item !== null && !draft.item.planned;
          toast(isEdit ? "Zapisano zmiany" : `Zapisano: ${kind.name}, ${dayOf(draft.day)}`, undoOf(draft.item, id));
        },
        { once: draft.item === null },
      ),
    savePlan: (draft: PlanDraft, startMin: number, onSaved: () => void) =>
      submit(
        () => planCall(draft, startMin),
        ({ id, before }) => {
          onSaved();
          const { item } = draft;
          // Another template replaced the exercises, so there is no way back to the old ones
          const canUndo = !(item && draft.kind === "gym" && draft.templateId !== item.templateId);
          const undo = draft.kind === "gym" && !draft.copyOf ? id && (() => undoing(() => undoSession(id, before ?? null))) : undoOf(item, id);
          toast(`${item ? "Zmieniono" : "Zaplanowano"}: ${readPlan(draft, data).name}, ${at(draft.day, startMin)}`, (canUndo && undo) || undefined);
        },
        { once: draft.item === null },
      ),
    move: (item: SportItem, day: IsoDate, startMin: number, onSaved: () => void) =>
      submit(
        () => run("moveSession", targetOf(item), day, hhmm(startMin)),
        ({ id, before }) => {
          onSaved();
          toast(`Przeniesiono: ${item.title}, ${at(day, startMin)}`, () => undoing(() => undoSession(id, before)));
        },
      ),
    // `isAhead`: skipped before its time
    miss: (item: SportItem, reason: SkipReason | null, isAhead: boolean, onSaved: () => void) =>
      submit(
        () => run("markMissed", targetOf(item), reason),
        ({ id, before }) => {
          onSaved();
          toast(isAhead ? `Pominięto: ${item.title}, ${dayOf(item.date)}` : `${item.title} zostaje jako niezrobiony`, () => undoing(() => undoSession(id, before)));
        },
      ),
    restore: (item: SportItem, onSaved: () => void) =>
      submit(
        () => run("restoreToPlan", item.sessionId ?? ""),
        ({ id, before }) => {
          onSaved();
          toast(`Przywrócono: ${item.title}`, () => undoing(() => undoSession(id, before)));
        },
      ),
    extend(item: SportItem, km: number) {
      const { sessionId } = item;
      if (!sessionId) return;
      void submit(
        () => run("extendRun", sessionId, km),
        ({ id, before }) => toast(`${item.title} ma teraz ${kmText(km)}`, () => undoing(() => undoSession(id, before))),
      );
    },
  };
}
export type SportActions = ReturnType<typeof useSportActions>;

const undoSession = (...args: Parameters<PhoneFunctions["undoSession"]>) => run("undoSession", ...args);
