import { useRouter } from "expo-router";
import { createContext, useContext, useMemo, useState } from "react";
import { View } from "react-native";

import type { PhoneSport } from "@/features/phone/contract";
import type { SportItem } from "@/features/sport/model";

import { run } from "~/auth/session";
import { Place } from "~/components/place";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { useDeferred } from "~/data/use-deferred";
import { Failed } from "~/screens/habits/provider";
import { Consent } from "~/screens/modules/consent";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { activityParts } from "./activity-form";
import { type PlanDraft, planDraft, readPlan } from "./form-model";
import { deletionOf, type Entry, readSport, type Sport } from "./model";
import { planParts } from "./plan-sheet";
import { runParts } from "./run-form";
import { addParts, nextParts, plannedParts } from "./sheets";
import { type SportActions, useSportActions } from "./use-sport-actions";

type NewSheet = { name: "add" } | { name: "run" | "activity"; item: SportItem | null } | { name: "planned"; item: SportItem } | { name: "next"; item: SportItem; onlyMove: boolean; onDone?: () => void } | { name: "plan"; draft: PlanDraft };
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
  const data = useMemo<PhoneSport | null>(() => {
    if (!loaded || !hidden) return loaded;
    const gone = new Set(hidden.split(","));
    return { ...loaded, items: loaded.items.filter(({ key }) => !gone.has(key)), setsHistory: loaded.setsHistory.filter(({ sessionId }) => !gone.has(`s:${sessionId}`)) };
  }, [loaded, hidden]);

  if (!data) return <Place title="Sport">{hasFailed ? <Failed what="treningów" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję treningi.</Txt>}</Place>;
  if (!data.hasHealth) return <Consent label="Sport" onAllowed={() => void refresh()} />;
  return (
    <Content data={data} now={now} refresh={refresh} retry={hasFailed ? () => void refresh() : null} remove={deletes.remove}>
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
  const openResult = (item: SportItem) => (item.kind === "gym" ? notYet("Zapis serii na siłowni") : show({ name: item.kind === "run" ? "run" : "activity", item }));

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
        <Sheet open={openId === sheet?.id} onClose={picker ? () => setPicker(null) : close} title={picker?.title ?? parts.title} subtitle={picker ? undefined : parts.subtitle}>
          <View style={picker ? { display: "none" } : { gap: 14 }}>{parts.body}</View>
          {picker?.body}
        </Sheet>
      )}
    </SportContext>
  );
}
