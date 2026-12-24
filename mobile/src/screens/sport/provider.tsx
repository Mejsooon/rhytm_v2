import { randomUUID } from "expo-crypto";
import { useRouter } from "expo-router";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { View } from "react-native";

import type { PhoneSport } from "@/features/phone/contract";
import type { TemplateWithItems } from "@/features/sport/load-sport";
import type { SportItem } from "@/features/sport/model";

import { run } from "~/auth/session";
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
import { type PlanDraft, planDraft, readPlan } from "./form-model";
import { doneCount, editGym, type Gym, hasContent, newGym, withWorkouts } from "./gym-model";
import { discardParts, exercisesParts, finishParts, newExerciseParts, pastParts } from "./gym-sheets";
import { deletionOf, type Entry, readSport, type Sport } from "./model";
import { planParts } from "./plan-sheet";
import { runParts } from "./run-form";
import { addParts, nextParts, plannedParts } from "./sheets";
import { type SportActions, useSportActions } from "./use-sport-actions";

type NewSheet = { name: "add" | "past" | "exercises" } | { name: "finish" | "discard"; gym: Gym } | { name: "newExercise"; text: string; group: string } | { name: "run" | "activity"; item: SportItem | null } | { name: "planned"; item: SportItem } | { name: "next"; item: SportItem; onlyMove: boolean; onDone?: () => void } | { name: "plan"; draft: PlanDraft };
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
  openExercises: () => void;
  openNewExercise: (text: string, group: string) => void;
  openNext: (item: SportItem, onlyMove: boolean, onDone?: () => void) => void;
  openEntry: (entry: Entry) => void;
  // True when they are gone from the screen
  remove: (items: SportItem[], message: string) => boolean;
  notYet: (what: string) => void;
  retry: (() => void) | null;
};
const SportContext = createContext<Value | null>(null);
export function useSport(): Value {
  const value = useContext(SportContext);
  if (!value) throw new Error("Outside of SportProvider");
  return value;
}

const send = (items: SportItem[]) => run("deleteItems", deletionOf(items));
const keyOf = (items: SportItem[]) => items.map(({ key }) => key).join();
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
    return { ...all, items: all.items.filter(({ key }) => !gone.has(key)), setsHistory: all.setsHistory.filter(({ sessionId }) => !gone.has(`s:${sessionId}`)) };
  }, [loaded, loadedAt, finished, hidden]);

  const remove = (items: SportItem[], message: string) => {
    const waiting = items.filter(({ sessionId }) => sessionId !== null && isWorkoutWaiting(sessionId));
    if (waiting.length === 0) return deletes.remove(items, message);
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
    <Content data={data} now={now} refresh={refresh} retry={hasFailed ? () => void refresh() : null} remove={remove}>
      {children}
    </Content>
  );
}

function Content({ data, now, refresh, retry, remove, children }: { data: PhoneSport; now: Date; refresh: () => Promise<void>; retry: Value["retry"]; remove: Value["remove"]; children: React.ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const sport = useMemo(() => readSport(data, now), [data, now]);
  const actions = useSportActions(data, sport, refresh);

  const [sheet, setSheet] = useState<(NewSheet & { id: number }) | null>(null);
  const [openId, setOpenId] = useState(0);
  const [picker, setPicker] = useState<Picker | null>(null);
  const show = (next: NewSheet) => {
    const id = nextId++;
    setPicker(null);
    setSheet({ ...next, id });
    setOpenId(id);
  };
  // The one that was open when this was made: a late answer must not close a form opened since
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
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
    openExercises: () => show({ name: "exercises" }),
    openNewExercise: (text, group) => show({ name: "newExercise", text, group }),
    openNext: (item, onlyMove, onDone) => show({ name: "next", item, onlyMove, onDone }),
    openEntry({ item, status }) {
      if (status === "planned") return show({ name: "planned", item });
      if (status === "live" || status === "toConfirm") return openResult(item);
      router.push({ pathname: "/moduly/sport/[id]", params: { id: item.key } });
    },
    remove,
    notYet,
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
        return exercisesParts(id);
      case "newExercise":
        return newExerciseParts(id, current.text, current.group);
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
