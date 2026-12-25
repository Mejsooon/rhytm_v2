import { randomUUID } from "expo-crypto";
import { useRouter } from "expo-router";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";

import type { PhoneSport } from "@/features/phone/contract";
import type { CatalogItem } from "@/features/sport/library";
import type { TemplateWithItems } from "@/features/sport/load-sport";
import { plPlural, type SportItem } from "@/features/sport/model";

import { run } from "~/auth/session";
import { limitParts } from "~/components/limit-sheet";
import { Place } from "~/components/place";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { isOnline } from "~/data/network";
import { useDeferred } from "~/data/use-deferred";
import { canDropWorkout, currentGym, dropWorkout, isWorkoutWaiting, onProblem, reopenWorkout, setGym, useFinished } from "~/data/workouts";
import { Failed } from "~/screens/habits/provider";
import { Consent } from "~/screens/modules/consent";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { activityParts } from "./activity-form";
import { type ExerciseForm, exerciseParts, exercisesParts, type Into } from "./exercise-sheets";
import { type PlanDraft, planDraft, readPlan } from "./form-model";
import { doneCount, editGym, type Gym, hasContent, newGym, withWorkouts } from "./gym-model";
import { discardParts, finishParts, pastParts } from "./gym-sheets";
import { deletionOf, type Entry, readSport, type Sport } from "./model";
import { planParts } from "./plan-sheet";
import { runParts } from "./run-form";
import { addParts, nextParts, plannedParts } from "./sheets";
import { TEMPLATE_LIMIT, type TemplateDraft } from "./template-model";
import { dropParts, targetParts } from "./template-sheets";
import { type SportActions, useSportActions } from "./use-sport-actions";
import { type TemplateActions, useTemplateActions } from "./use-template-actions";

type NewSheet = { name: "add" | "past" | "limit" } | { name: "exercises"; into: Exclude<Into, null> } | { name: "exercise"; form: ExerciseForm } | { name: "target"; key: string } | { name: "drop"; template: string | null; missing: string; onDrop: () => void } | { name: "finish" | "discard"; gym: Gym } | { name: "run" | "activity"; item: SportItem | null } | { name: "planned"; item: SportItem } | { name: "next"; item: SportItem; onlyMove: boolean; onDone?: () => void } | { name: "plan"; draft: PlanDraft };
type GymStart = { template?: TemplateWithItems | null; item?: SportItem; later?: { day: string; startMin: number; minutes: number } };
type Picker = { title: string; body: React.ReactNode };

type Value = {
  data: PhoneSport;
  sport: Sport;
  actions: SportActions;
  refresh: () => Promise<void>;
  close: () => void;
  // Something chosen on top of a form, which waits behind it
  pick: (picker: Picker) => void;
  closePick: () => void;
  openAdd: () => void;
  openRun: (item: SportItem | null) => void;
  openActivity: (item: SportItem | null) => void;
  openPlan: (draft?: PlanDraft) => void;
  openChange: (item: SportItem) => void;
  openResult: (item: SportItem) => void;
  startGym: (from: GymStart) => void;
  openEdit: (item: SportItem) => void;
  openPast: () => void;
  openFinish: () => void;
  openDiscard: () => void;
  // `instead`: only when that sheet is still open
  openExercises: (into: Exclude<Into, null>, instead?: number) => void;
  // Deletes that still can be undone go to the server now
  flush: () => Promise<void>;
  openExercise: (form: ExerciseForm) => void;
  // The template being changed, saved all at once
  template: TemplateDraft | null;
  setTemplate: React.Dispatch<React.SetStateAction<TemplateDraft | null>>;
  changeTemplate: (change: (draft: TemplateDraft) => TemplateDraft) => void;
  templates: TemplateActions;
  openLimit: () => void;
  openTarget: (key: string) => void;
  openDrop: (template: string | null, missing: string, onDrop: () => void) => void;
  openNext: (item: SportItem, onlyMove: boolean, onDone?: () => void) => void;
  openEntry: (entry: Entry) => void;
  // True when they are gone from the screen
  remove: (items: SportItem[], message: string) => boolean;
  removeTemplate: (template: { id: string; name: string }) => boolean;
  removeExercise: (exercise: CatalogItem) => boolean;
  retry: (() => void) | null;
};
const SportContext = createContext<Value | null>(null);
export function useSport(): Value {
  const value = useContext(SportContext);
  if (!value) throw new Error("Outside of SportProvider");
  return value;
}

type Deletion = { items: SportItem[] } | { template: string } | { exercise: string };
const send = (job: Deletion) => ("items" in job ? run("deleteItems", deletionOf(job.items)) : "template" in job ? run("deleteTemplate", job.template) : run("deleteExercise", job.exercise));
const keyOf = (job: Deletion) => ("items" in job ? job.items.map(({ key }) => key).join() : "template" in job ? `template:${job.template}` : `exercise:${job.exercise}`);
let nextId = 1;

// One copy of the data for the main screen, the history and the page of a workout
export function SportProvider({ children }: { children: React.ReactNode }) {
  const now = useNow();
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("sport");
  const deletes = useDeferred(send, keyOf, refresh);
  const hidden = deletes.hiding(loadedAt).map(keyOf).join();
  const finished = useFinished();
  const toast = useToast();
  useEffect(() => onProblem(toast), [toast]);
  const data = useMemo<PhoneSport | null>(() => {
    const newer = finished.filter(({ savedAt }) => savedAt === null || savedAt > loadedAt).map(({ workout }) => workout);
    const all = loaded && newer.length > 0 ? withWorkouts(loaded, newer) : loaded;
    if (!all || !hidden) return all;
    const gone = new Set(hidden.split(","));
    return {
      ...all,
      // A template takes the workouts it only repeats in the plan with it
      items: all.items.filter(({ key, sessionId, templateId }) => !gone.has(key) && (sessionId !== null || !gone.has(`template:${templateId}`))),
      setsHistory: all.setsHistory.filter(({ sessionId }) => !gone.has(`s:${sessionId}`)),
      templates: all.templates.filter(({ id }) => !gone.has(`template:${id}`)),
      exercises: all.exercises.filter(({ id }) => !gone.has(`exercise:${id}`)),
    };
  }, [loaded, loadedAt, finished, hidden]);

  const remove = (items: SportItem[], message: string) => {
    const waiting = items.filter(({ sessionId }) => sessionId !== null && isWorkoutWaiting(sessionId));
    if (waiting.length === 0) return deletes.remove({ items }, message);
    if (waiting.length < items.length) {
      toast("Zaznacz osobno treningi, które czekają na internet.");
      return false;
    }
    // On its way, or sent without an answer: the server may have it already
    if (!waiting.every(({ sessionId }) => canDropWorkout(sessionId!))) {
      toast("Ten trening jeszcze się zapisuje. Usuń go za chwilę.");
      return false;
    }
    const undos = waiting.map(({ sessionId }) => dropWorkout(sessionId!));
    toast(message, () => undos.forEach((undo) => undo()));
    return true;
  };

  if (!data) return <Place title="Sport">{hasFailed ? <Failed what="treningów" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję treningi.</Txt>}</Place>;
  if (!data.hasHealth) return <Consent label="Sport" onAllowed={() => void refresh()} />;
  return (
    <Content data={data} now={now} refresh={refresh} retry={hasFailed ? () => void refresh() : null} flush={deletes.flush} deletions={{
      remove,
      removeTemplate: ({ id, name }) => deletes.remove({ template: id }, `Usunięto szablon: ${name}`),
      removeExercise: ({ id, name }) => id !== null && deletes.remove({ exercise: id }, `Usunięto: ${name}`),
    }}>
      {children}
    </Content>
  );
}

type ContentProps = Pick<Value, "data" | "refresh" | "retry"> & { now: Date; flush: () => Promise<void>; deletions: Pick<Value, "remove" | "removeTemplate" | "removeExercise">; children: React.ReactNode };
function Content({ data, now, refresh, retry, flush, deletions, children }: ContentProps) {
  const router = useRouter();
  const toast = useToast();
  const sport = useMemo(() => readSport(data, now), [data, now]);
  const actions = useSportActions(data, sport, refresh);

  const [sheet, setSheet] = useState<(NewSheet & { id: number }) | null>(null);
  const [openId, setOpenId] = useState(0);
  const shownId = useRef(openId);
  useEffect(() => {
    shownId.current = openId;
  }, [openId]);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [template, setTemplate] = useState<TemplateDraft | null>(null);
  const show = (next: NewSheet) => {
    const id = nextId++;
    setPicker(null);
    setSheet({ ...next, id });
    setOpenId(id);
  };
  // The one that was open when this was made: a late answer must not close a form opened since
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
  const openLimit = () => show({ name: "limit" });
  const templates = useTemplateActions({ data, refresh, flush, onFull: openLimit });
  const notYet = (what: string) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`);
  const openGym = (make: () => Gym) => {
    const open = currentGym();
    close();
    // One workout does not wipe out another
    if (!open || !hasContent(open)) setGym(make());
    // Without a finished set there is nothing to end, only to throw away
    else if (open.mode === "edit" || doneCount(open) > 0) toast("Najpierw zakończ trwający trening");
    else show({ name: "discard", gym: open });
    router.navigate("/moduly/sport/trwa");
  };
  const startGym = ({ template, item, later }: GymStart) =>
    openGym(() => {
      // Started from the list of templates, it is still the one in the plan for today
      const planned = template && data.items.find((one) => one.planned && !one.skippedAt && one.templateId === template.id && one.date === (later?.day ?? sport.clock.today));
      return newGym({ id: randomUUID(), now: Date.now(), clock: sport.clock, data, template, item: item ?? planned ?? undefined, later });
    });
  const { today } = sport.clock;
  const openResult = (item: SportItem) =>
    item.kind === "gym"
      ? startGym({ item, later: { day: item.date > today ? today : item.date, startMin: item.startMin, minutes: item.durationMin } })
      : show({ name: item.kind === "run" ? "run" : "activity", item });

  const withGym = (open: (gym: Gym) => void) => {
    const gym = currentGym();
    if (gym) open(gym);
  };

  const value: Value = {
    data,
    sport,
    actions,
    refresh,
    close,
    pick: setPicker,
    closePick: () => setPicker(null),
    openAdd: () => show({ name: "add" }),
    openRun: (item) => show({ name: "run", item }),
    openActivity: (item) => show({ name: "activity", item }),
    openPlan: (draft) => show({ name: "plan", draft: draft ?? planDraft(sport) }),
    openChange: (item) => show({ name: "plan", draft: planDraft(sport, { item }) }),
    openResult,
    startGym,
    openEdit(item) {
      if (item.kind !== "gym") return show({ name: item.kind === "run" ? "run" : "activity", item });
      if (item.sessionId && reopenWorkout(item.sessionId)) return router.navigate("/moduly/sport/trwa");
      if (item.sessionId && isWorkoutWaiting(item.sessionId)) return toast("Ten trening czeka jeszcze na internet.");
      if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
      openGym(() => editGym(item, data, Date.now()));
    },
    openPast: () => show({ name: "past" }),
    openFinish: () => withGym((gym) => show({ name: "finish", gym })),
    openDiscard: () => withGym((gym) => show({ name: "discard", gym })),
    openExercises: (into, instead) => (instead === undefined || instead === shownId.current) && show({ name: "exercises", into }),
    flush,
    openExercise: (form) => show({ name: "exercise", form }),
    template,
    setTemplate,
    changeTemplate: (change) => setTemplate((draft) => draft && change(draft)),
    templates,
    openLimit,
    openTarget: (key) => show({ name: "target", key }),
    openDrop: (id, missing, onDrop) => show({ name: "drop", template: id, missing, onDrop }),
    openNext: (item, onlyMove, onDone) => show({ name: "next", item, onlyMove, onDone }),
    openEntry({ item, status }) {
      if (status === "planned") return show({ name: "planned", item });
      if (status === "live" || status === "toConfirm") return openResult(item);
      router.push({ pathname: "/moduly/sport/[id]", params: { id: item.key } });
    },
    ...deletions,
    retry,
  };

  const partsOf = (current: NewSheet & { id: number }): SheetParts => {
    const { id } = current;
    switch (current.name) {
      case "add":
        return addParts(id);
      case "past":
        return pastParts(id);
      case "exercises":
        return exercisesParts(id, current.into);
      case "exercise":
        return exerciseParts(id, current.form);
      case "target":
        return targetParts(id, current.key, template);
      case "limit":
        return limitParts({
          title: `Masz już ${TEMPLATE_LIMIT} z ${TEMPLATE_LIMIT} szablonów`,
          amount: plPlural(TEMPLATE_LIMIT, "szablon", "szablony", "szablonów"),
          advice: "Możesz też zwolnić miejsce: usuń szablon, którego nie używasz. Zapisane treningi zostaną.",
          onPlans: () => {
            close();
            notYet("Porównanie planów");
          },
          onClose: close,
        });
      case "drop":
        return dropParts(current.template, current.missing, () => {
          close();
          current.onDrop();
        }, close);
      case "finish":
        return finishParts(id, current.gym, data.profile.weightKg);
      case "discard":
        return discardParts(id, current.gym);
      case "run":
        return runParts(id, current.item);
      case "activity":
        return activityParts(id, current.item);
      case "planned":
        return plannedParts(id, current.item, sport);
      case "next":
        return nextParts(id, current.item, current.onlyMove, sport, () => {
          close();
          current.onDone?.();
        });
      case "plan": {
        const { draft } = current;
        const change = (next: Partial<PlanDraft>) => setSheet((now) => (now?.id === id && now.name === "plan" ? { ...now, draft: { ...now.draft, ...next } } : now));
        return planParts(id, { draft, change }, readPlan(draft, data).subtitle);
      }
    }
  };
  const parts = sheet && partsOf(sheet);

  return (
    <SportContext value={value}>
      {children}
      {parts && (
        <Sheet open={openId === sheet?.id} onClose={picker ? () => setPicker(null) : close} title={picker?.title ?? parts.title} subtitle={picker ? undefined : parts.subtitle} isTall={parts.isTall}>
          <View style={picker ? { display: "none" } : parts.isTall ? { flex: 1 } : { gap: 14 }}>{parts.body}</View>
          {picker?.body}
        </Sheet>
      )}
    </SportContext>
  );
}
