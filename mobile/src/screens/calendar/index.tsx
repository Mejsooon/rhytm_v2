import Check from "lucide-react-native/icons/check";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import Plus from "lucide-react-native/icons/plus";
import SearchIcon from "lucide-react-native/icons/search";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useMemo, useRef, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";
import { useAnimatedRef } from "react-native-reanimated";
import type AnimatedType from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { refOf } from "@/features/assistant/ref";
import type { IsoDate } from "@/components/controls/calendar-math";
import type { StartInsight } from "@/features/today/insight-model";
import { addDays, clampDay } from "@/features/calendar/view-range";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { BlockPatch, Scope } from "@/features/calendar/scope";
import type { CalendarLayers, PhoneCalendar } from "@/features/phone/contract";
import { localClock } from "@/features/travel/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Glass } from "~/components/glass";
import { MenuFrame } from "~/components/menu";
import { NETWORK_BAR_SPACE } from "~/components/network-bar";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { Toggle } from "~/components/toggle";
import { useEntries } from "~/data/changes";
import { useNetworkNotice } from "~/data/network";
import { CALENDAR_VIEWS, type CalendarView, useStartView } from "~/data/start-view";
import { useScreen } from "~/data/screens";
import { withChanges } from "~/screens/today/day";
import { endParts } from "~/screens/today/sheets";
import { clockText, dayText } from "~/screens/today/words";
import { bottomEdge, colors, fonts, GUTTER, TAB_BAR_HEIGHT, topEdge } from "~/theme";
import { useNow } from "~/utils/use-now";
import { useAskAssistant } from "~/screens/assistant/places";

import { type Form, formParts, type OnSave } from "./block-form";
import { entryParts, pickParts, type SheetProps, workoutParts } from "./block-sheet";
import { newDraft, draftOf, originalOf, patchOf, tasksToSet } from "./form-model";
import { Grid } from "./grid";
import { infoParts } from "./info-sheet";
import { BlockMenu, HOUR, type Lift } from "./lift";
import { List, MOST_WEEKS } from "./list";
import { monthName } from "./look";
import { type Info, type Item, type LoadedCalendar, rangeOf, readCalendar } from "./model";
import { Month } from "./month";
import { MISSING } from "./rows";
import { type Question, scopeParts } from "./scope-sheet";
import { Search } from "./search";
import { scopeText, useCalendarActions } from "./use-calendar-actions";
import { type Deletes, useDeletes } from "./use-deletes";

const NEW_MIN = 60;
const isGridView = (view: CalendarView) => view === "day" || view === "three";

const LAYERS: { key: keyof CalendarLayers; label: string }[] = [
  { key: "showSport", label: "Treningi" },
  { key: "showRenewals", label: "Odnowienia" },
  { key: "showPages", label: "Daty ze Stron" },
];

// `savedAt`: data asked for later already know it. null: still being saved.
type LayerTaps = Partial<Record<keyof CalendarLayers, { isOn: boolean; savedAt: number | null }>>;

function withTaps(layers: CalendarLayers, taps: LayerTaps, loadedAt: number): CalendarLayers {
  const shown = { ...layers };
  for (const { key } of LAYERS) {
    const tap = taps[key];
    if (tap && (tap.savedAt === null || loadedAt < tap.savedAt)) shown[key] = tap.isOn;
  }
  return shown;
}

type OpenSheet = { id: number } & ({ name: "item"; item: Item } | { name: "workout"; item: Item } | { name: "form"; form: Form } | { name: "scope"; question: Question } | { name: "info"; info: Info } | { name: "finish" | "move" | "pick"; key: string });
type NewSheet = OpenSheet extends infer Sheet ? (Sheet extends unknown ? Omit<Sheet, "id"> : never) : never;

export function CalendarScreen() {
  const now = useNow();
  const toast = useToast();
  const deviceToday = localClock(Intl.DateTimeFormat().resolvedOptions().timeZone, now).today;
  const startView = useStartView();
  // null: the one from the settings
  const [picked, setView] = useState<CalendarView | null>(null);
  const view = picked ?? startView;
  // null: today, also after midnight
  const [chosen, setChosen] = useState<IsoDate | null>(null);
  const [weeks, setWeeks] = useState(1);
  const [layers, setLayers] = useState<LayerTaps>({});
  const [timezone, setTimezone] = useState<string | null>(null);
  const today = timezone ? localClock(timezone, now).today : deviceToday;
  // Opened from a notification: `link` makes the same day work twice
  const { data: linkedDay, link: linkId } = useLocalSearchParams<{ data?: string; link?: string }>();
  const [usedLink, setUsedLink] = useState<string>();
  if (linkId !== usedLink) {
    setUsedLink(linkId);
    if (linkedDay) {
      setView("day");
      setChosen(linkedDay === today ? null : clampDay(linkedDay));
    }
  }
  const date = chosen ?? today;

  const range = rangeOf(view === "list" ? today : date, view === "list" ? Math.floor((weeks - 1) / 4) : 0);
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("calendar", range);
  // Until another month comes, the last one still knows the days next to it. It also stays when the other one is only an
  // older copy: that would take back what was just changed.
  const [kept, setKept] = useState<{ data: PhoneCalendar; loadedAt: number } | null>(null);
  const near = view === "day" || view === "three" ? { from: addDays(date, -3), to: addDays(date, 5) } : range;
  const isNewer = kept !== null && kept.loadedAt > loadedAt && kept.data.range.from <= near.from && near.to <= kept.data.range.to;
  if (loaded && loaded !== kept?.data && !isNewer) setKept({ data: loaded, loadedAt });
  if (loaded && loaded.profile.timezone !== timezone) setTimezone(loaded.profile.timezone);
  const source = kept;

  const entries = useEntries();
  const deletes = useDeletes(refresh);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const occurrences = source && deletes.without(source.data, source.loadedAt);
  const data = useMemo<LoadedCalendar | null>(() => source && occurrences && withChanges({ ...source.data, occurrences, layers: withTaps(source.data.layers, layers, source.loadedAt) }, entries.values(), source.loadedAt), [source?.data, source?.loadedAt, occurrences, entries, layers]); // eslint-disable-line react-hooks/exhaustive-deps
  const calendar = useMemo(() => data && readCalendar(data, now, unfolded), [data, now, unfolded]);

  const saveLayer = (key: keyof CalendarLayers, isOn: boolean, onSaved?: () => void) => {
    const tap = { isOn, savedAt: null };
    const before = layers[key];
    // Only while nobody tapped it again
    const settle = (next: LayerTaps[keyof CalendarLayers]) => setLayers((taps) => (taps[key] === tap ? { ...taps, [key]: next } : taps));
    setLayers((taps) => ({ ...taps, [key]: tap }));
    void run("saveCalendarLayers", { [key]: isOn }).then((answer) => {
      if (answer.ok && "result" in answer && answer.result.ok) {
        settle({ isOn, savedAt: Date.now() });
        onSaved?.();
        return refresh();
      }
      settle(before);
      toast("Nie udało się zapisać. Spróbuj ponownie.");
    });
  };

  if (!data || !calendar) {
    return (
      <Place title="Kalendarz">
        {hasFailed ? (
          <Card style={styles.failed}>
            <Txt color={colors.secondary}>Nie udało się wczytać kalendarza. Sprawdź internet i spróbuj ponownie.</Txt>
            <Button label="Spróbuj ponownie" onPress={() => void refresh()} />
          </Card>
        ) : (
          <Txt color={colors.secondary}>Wczytuję kalendarz.</Txt>
        )}
      </Place>
    );
  }
  return (
    <Content
      // A linked day must not open under the search or a sheet
      key={usedLink}
      data={data}
      calendar={calendar}
      view={view}
      date={date}
      weeks={weeks}
      missing={hasFailed ? MISSING.failed : MISSING.waiting}
      unfolded={unfolded}
      refresh={refresh}
      deletes={deletes}
      onView={setView}
      onDate={(day) => setChosen(day === today ? null : clampDay(day))}
      onMore={() => setWeeks((count) => Math.min(MOST_WEEKS, count + 1))}
      onLayer={saveLayer}
      onUnfold={(tripId) =>
        setUnfolded((trips) => {
          const next = new Set(trips);
          if (!next.delete(tripId)) next.add(tripId);
          return next;
        })
      }
    />
  );
}

type ContentProps = {
  data: LoadedCalendar;
  calendar: ReturnType<typeof readCalendar>;
  view: CalendarView;
  date: IsoDate;
  weeks: number;
  missing: string;
  unfolded: ReadonlySet<string>;
  refresh: () => Promise<void>;
  deletes: Deletes;
  onView: (view: CalendarView) => void;
  onDate: (date: IsoDate) => void;
  onMore: () => void;
  onLayer: (key: keyof CalendarLayers, isOn: boolean, onSaved?: () => void) => void;
  onUnfold: (tripId: string) => void;
};

function Content({ data, calendar, view, date, weeks, missing, unfolded, refresh, deletes, onView, onDate, onMore, onLayer, onUnfold }: ContentProps) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [panel, setPanel] = useState<"menu" | "search" | null>(null);
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [openId, setOpenId] = useState(0);
  const isOpen = sheet !== null && openId === sheet.id;
  const nextId = useRef(1);
  const [lift, setLift] = useState<Lift | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  const ask = useAskAssistant();
  const askAbout = ({ source, title, day }: Item) => {
    const about = { kind: "block", label: title, detail: dayText(day, calendar.today) } as const;
    ask(source.kind === "sport" ? { ...about, module: "sport" } : source.kind === "trip" ? { ...about, module: "travel" } : { ...about, module: "calendar", ref: source.kind === "block" ? refOf(source.block.blockId) : undefined });
  };
  const leave = useCallback(() => {
    setPanel((open) => (open === "menu" ? null : open));
    setLift(null);
  }, []);
  useFocusEffect(useCallback(() => leave, [leave]));
  useFocusEffect(
    useCallback(() => {
      if (panel !== "search") return;
      const back = BackHandler.addEventListener("hardwareBackPress", () => {
        closePanel();
        return true;
      });
      return () => back.remove();
    }, [panel, closePanel]),
  );

  // The one that was open when this was made: a late answer must not close a form opened since
  const closeSheet = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
  const show = useCallback((next: NewSheet) => {
    const id = nextId.current++;
    setSheet({ ...next, id });
    setOpenId(id);
  }, []);
  const router = useRouter();
  // A month without the last weeks cannot count it, so the last known one stays
  const [insight, setInsight] = useState(calendar.insight);
  if (calendar.insight && calendar.insight !== insight) setInsight(calendar.insight);
  const actions = useCalendarActions(data, calendar, refresh, closeSheet);
  const notYet = (what: string) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`);
  const { clock, weekStart } = data.profile;
  const { today } = calendar;
  const newMin = data.blockMin ?? NEW_MIN;

  // Closed by the person: a question goes back to its form, and a dragged block to its place
  const dismiss = () => {
    if (sheet?.name === "scope" && sheet.question.draft) return show({ name: "form", form: { original: sheet.question.original, draft: sheet.question.draft } });
    closeSheet();
    // Other sheets can be open while a dragged block is still being saved
    if (sheet?.name === "scope") setLift(null);
  };
  const addBlock = (title = "") => {
    const isLater = isGridView(view) && date > today;
    show({ name: "form", form: { original: null, draft: newDraft({ date: isLater ? date : today, startMin: isLater ? 600 : 1020, title }, newMin) } });
  };
  const editBlock = (occurrence: Occurrence) => {
    const original = originalOf(data, occurrence);
    show({ name: "form", form: { original, draft: draftOf(original) } });
  };
  const remove = (question: Pick<Question, "original">, scope: Scope) => {
    const { occurrence, date: day } = question.original;
    const { blockId, title, recurring } = occurrence;
    const hasProjectTasks = data.tasks.some((task) => task.block_id === blockId && task.occurrence_date === day && task.project_task_id !== null && !task.done);
    closeSheet();
    deletes.remove({ blockId, date: day, scope }, `${title}: usunięte${recurring ? `, ${scopeText(scope, occurrence.date, today)}` : ""}${hasProjectTasks ? ", zadania projektu zostają w projekcie" : ""}`);
  };
  const deleteBlock = (occurrence: Occurrence) => {
    const original = originalOf(data, occurrence);
    if (occurrence.recurring) show({ name: "scope", question: { intent: "delete", original, patch: {}, tasks: null } });
    else remove({ original }, "all");
  };
  const pickScope = async ({ intent, original, patch, tasks }: Question, scope: Scope) => {
    if (intent === "delete") return remove({ original }, scope);
    const { title, date: day } = original.occurrence;
    await actions.changeBlock(original, patch, scope, { taskIds: tasks, message: `${title}: ${intent === "move" ? "przeniesione" : "zmienione"}, ${scopeText(scope, day, today)}`, onSaved: () => intent === "edit" && patch.date && scope === "this" && onDate(patch.date) });
    setLift(null);
  };
  const saveForm = ({ original }: Form): OnSave => (draft, project, list) => {
    if (!original) return void actions.addBlock(draft, project, tasksToSet(null, draft, {}, list), (at) => goTo(at.date, at.startMin - 150));
    const patch = patchOf(original, draft, project);
    const tasks = tasksToSet(original, draft, patch, list);
    const isChanged = Object.keys(patch).length > 0;
    if (!isChanged && !tasks) return closeSheet();
    if (isChanged && original.occurrence.recurring) return show({ name: "scope", question: { intent: "edit", original, patch, tasks, draft } });
    void actions.changeBlock(original, patch, original.occurrence.recurring ? "this" : "all", { taskIds: tasks, message: `Zapisano: ${draft.title.trim()}`, onSaved: () => patch.date && onDate(patch.date) });
  };

  const drop = async ({ item, from, to, durationMin }: Lift) => {
    if (!item) {
      setLift(null);
      return show({ name: "form", form: { original: null, draft: newDraft({ date: to.date, startMin: to.startMin, endMin: to.startMin + durationMin }) } });
    }
    const { source } = item;
    if (source.kind === "block") {
      const occurrence = data.occurrences.find(({ key }) => key === item.key);
      if (!occurrence) return setLift(null);
      const original = originalOf(data, occurrence);
      const patch: BlockPatch = { ...(to.date !== from.date && { date: to.date }), ...(to.startMin !== from.startMin && { startMin: to.startMin }) };
      if (occurrence.recurring) return show({ name: "scope", question: { intent: "move", original, patch, tasks: null } });
      await actions.changeBlock(original, patch, "all", { isDropped: true, message: `${item.title}: ${dayText(to.date, today)}, ${clockText(to.startMin, clock)}` });
    } else if (source.kind === "sport") await actions.moveWorkout(item, to, true);
    else if (source.kind === "trip") await actions.movePoint(source.event, to);
    setLift(null);
  };
  const open = useMemo(() => ({ onItem: (item: Item) => show({ name: "item", item }), onInfo: (info: Info) => show({ name: "info", info }) }), [show]);

  const axis = useAnimatedRef<AnimatedType.ScrollView>();
  const [origin] = useState(date);
  const [startMin] = useState(() => (data.hasBlocks ? Math.min(720, Math.max(0, calendar.nowMin - 180)) : 420));
  const isGrid = isGridView(view);
  const top = topEdge(insets.top) + (useNetworkNotice() ? NETWORK_BAR_SPACE : 0);
  const seesToday = date === today || (view === "three" && today > date && today <= addDays(date, 2));
  const goTo = (day: IsoDate, min: number) => {
    onDate(day);
    if (isGrid) axis.current?.scrollTo({ y: Math.max(0, (min / 60) * HOUR), animated: true });
  };
  const goToday = () => goTo(today, calendar.nowMin - 180);

  const left = isGrid ? (
    <Press accessibilityLabel={`Miesiąc: ${monthName(date)}`} onPress={() => onView("month")}>
      <Glass radius={22} style={styles.month}>
        <ChevronLeft size={22} color={colors.text} strokeWidth={2.25} />
        <Txt variant="bodyStrong">{monthName(date)}</Txt>
      </Glass>
    </Press>
  ) : (
    <Press
      onPress={() => {
        goToday();
        if (view === "list") onView("day");
      }}
    >
      <Glass radius={22} style={styles.today}>
        <Txt variant="bodyStrong">Dziś</Txt>
      </Glass>
    </Press>
  );
  const right = (
    <RoundButtons
      actions={[
        { Icon: SlidersHorizontal, label: "Widok i warstwy", onPress: () => setPanel("menu") },
        { Icon: SearchIcon, label: "Szukaj w kalendarzu", onPress: () => setPanel("search") },
        { Icon: Plus, label: "Dodaj blok", onPress: () => addBlock() },
      ]}
    />
  );
  const overlays = (
    <>
      {panel === "menu" && <ViewMenu view={view} layers={data.layers} hasHealth={data.hasHealth} onView={onView} onLayer={onLayer} onClose={closePanel} />}
      {panel === "search" && <Search calendar={calendar} clock={clock} hasHealth={data.hasHealth} {...open} onAdd={addBlock} onClose={closePanel} />}
      {lift?.item && !lift.hasMoved && (
        <BlockMenu
          lift={lift}
          onClose={() => setLift(null)}
          onAsk={(item) => askAbout(item)}
          onMove={(item) => (item.source.kind === "sport" ? show({ name: "workout", item }) : show({ name: "move", key: item.key }))}
          onDetails={(item) => show({ name: "item", item })}
        />
      )}
    </>
  );

  return (
    <>
      {isGrid ? (
        <View style={styles.screen}>
          <Grid key={view} calendar={calendar} clock={clock} weekStart={weekStart} date={date} span={view === "day" ? 1 : 3} origin={origin} top={top + 53} startMin={startMin} missing={missing} onDate={onDate} {...open} axis={axis} lift={lift} newMin={newMin} onLift={setLift} onDrop={(dropped) => void drop(dropped)} />
          {!data.hasBlocks && (
            <Card style={[styles.first, { top: top + 314 }]}>
              <Txt variant="sheetTitle">Zaplanuj pierwszą rzecz</Txt>
              <Txt color={colors.secondary}>Przytrzymaj wolne miejsce na osi albo zacznij od przycisku.</Txt>
              <Button label="Dodaj blok" onPress={() => addBlock()} containerStyle={styles.firstButton} />
              <Txt variant="secondary" color={colors.secondary} style={styles.center}>
                Import z Google i Outlook: wkrótce
              </Txt>
            </Card>
          )}
          <LinearGradient pointerEvents="none" colors={["rgba(255,255,255,0)", "#ffffff", "#ffffff"]} locations={[0, 0.58, 1]} style={[styles.bottom, { height: bottomEdge(insets.bottom) + TAB_BAR_HEIGHT + 40 }]} />
          {!seesToday && (
            <Press onPress={goToday} containerStyle={[styles.back, { bottom: bottomEdge(insets.bottom) + TAB_BAR_HEIGHT + 14 }]}>
              <Glass radius={22} isDense style={styles.today}>
                <Txt variant="bodyStrong">Dziś</Txt>
              </Glass>
            </Press>
          )}
          <View style={[styles.bar, { top: topEdge(insets.top) }]} pointerEvents="box-none">
            {left}
            {right}
          </View>
          {overlays}
        </View>
      ) : (
        <Place key={view} left={left} right={right} overlay={overlays} shortTitle={view === "month" ? monthName(date) : "Lista"}>
          {view === "month" ? (
            <Month calendar={calendar} clock={clock} weekStart={weekStart} hasNumbers={data.weekNumbers ?? false} date={date} missing={missing} onDate={onDate} onDay={() => onView("day")} onAdd={() => addBlock()} {...open} />
          ) : (
            <List calendar={calendar} clock={clock} missing={missing} weeks={weeks} onMore={onMore} {...open} />
          )}
        </Place>
      )}
      {sheet && (
        <EntrySheet
          sheet={sheet}
          isOpen={isOpen}
          onClose={dismiss}
          onShow={show}
          onEdit={editBlock}
          onDelete={deleteBlock}
          onScope={(question, scope) => void pickScope(question, scope)}
          onSave={saveForm}
          insight={insight}
          data={data}
          calendar={calendar}
          actions={actions}
          notYet={(what, id) => {
            if (what !== "Subskrypcje" && what !== "Nauka" && what !== "Projekty" && what !== "Podróże" && what !== "Strony") return notYet(what);
            closeSheet();
            if (what === "Subskrypcje") router.navigate("/moduly/pieniadze/subskrypcje");
            else if (what === "Projekty") router.navigate({ pathname: "/moduly/projekty/projekt/[id]", params: { id: id! } });
            else if (what === "Strony") router.navigate(`/moduly/strony/${id}`);
            else if (what === "Podróże") router.navigate({ pathname: "/moduly/podroze/wyjazd/[id]", params: { id: id! } });
            else if (id) router.navigate({ pathname: "/moduly/nauka/kurs/[id]", params: { id } });
            else router.navigate("/moduly/nauka");
          }}
          unfolded={unfolded}
          onUnfold={(tripId) => {
            onUnfold(tripId);
            closeSheet();
          }}
          onWorkout={(workout) => { closeSheet(); router.navigate({ pathname: "/moduly/sport", params: { workout, link: String(Date.now()) } }); }} onHide={(layer) => {
            closeSheet();
            onLayer(layer, false, () => toast(layer === "showPages" ? "Ukryto daty ze Stron" : "Ukryto odnowienia", () => onLayer(layer, true)));
          }}
        />
      )}
    </>
  );
}

type EntryProps = SheetProps & {
  sheet: OpenSheet;
  isOpen: boolean;
  onClose: () => void;
  onShow: (next: NewSheet) => void;
  onScope: (question: Question, scope: Scope) => void;
  onSave: (form: Form) => OnSave;
  insight: StartInsight | null;
  unfolded: ReadonlySet<string>;
  onUnfold: (tripId: string) => void;
  onHide: (layer: keyof CalendarLayers) => void;
  onWorkout: (key: string) => void;
};

// The entry changes while its sheet is open. One that is gone (deleted, or in a month that is no longer shown) stays as
// it was until the sheet slides away.
function EntrySheet(props: EntryProps) {
  const { sheet, isOpen, onClose, data, calendar } = props;
  const now = { id: sheet.id, sheet, data, calendar };
  const [last, setLast] = useState(now);
  const isKnown = knows(sheet, calendar);
  if (isKnown && (last.id !== sheet.id || last.data !== data || last.calendar !== calendar)) setLast(now);
  const seen = isKnown || last.id !== sheet.id ? now : last;
  const parts = partsOf({ ...props, data: seen.data, calendar: seen.calendar });
  if (!parts) return null;
  const { body, ...head } = parts;
  return (
    <Sheet open={isOpen} onClose={onClose} {...head}>
      {body}
    </Sheet>
  );
}

const itemIn = (calendar: SheetProps["calendar"], item: Item) => (calendar.has(item.day) ? calendar.dayOf(item.day).items.find((other) => other.key === item.key) : undefined);

function knows(sheet: OpenSheet, calendar: SheetProps["calendar"]): boolean {
  // These hold everything themselves
  if (sheet.name === "form" || sheet.name === "scope") return true;
  if (sheet.name === "item" || sheet.name === "workout") return itemIn(calendar, sheet.item) !== undefined;
  if (sheet.name === "info") return calendar.has(sheet.info.day) && calendar.dayOf(sheet.info.day).infos.some((info) => info.key === sheet.info.key);
  return calendar.blocks.some((block) => block.key === sheet.key);
}

function partsOf({ sheet, onClose, onShow, onScope, onSave, insight, unfolded, onUnfold, onHide, onWorkout, ...props }: EntryProps): SheetParts | null {
  const { data, calendar, actions } = props;
  const { today } = calendar;
  if (sheet.name === "form") {
    return formParts(sheet.id, { form: sheet.form, data, today, insight, onCategory: (...category) => void actions.addCategory(...category), onSave: onSave(sheet.form) });
  }
  if (sheet.name === "scope") return scopeParts(sheet.id, { question: sheet.question, data, today, clock: data.profile.clock, onPick: (scope) => onScope(sheet.question, scope) });
  if (sheet.name === "workout") return workoutParts(sheet.id, { item: itemIn(calendar, sheet.item) ?? sheet.item, data, calendar, actions });
  if (sheet.name === "item") {
    return entryParts(sheet.id, { ...props, item: itemIn(calendar, sheet.item) ?? sheet.item, onEnd: (name, { key }) => onShow({ name, key }), onPick: ({ key }) => onShow({ name: "pick", key }), onMoveWorkout: (item) => onShow({ name: "workout", item }), onWorkout });
  }
  if (sheet.name === "info") {
    const { info } = sheet;
    return infoParts(sheet.id, { ...props, info, isUnfolded: info.source.kind === "trip" && unfolded.has(info.source.event.tripId), onUnfold, onHide });
  }
  const block = calendar.blocks.find((other) => other.key === sheet.key);
  if (!block) return null;
  return sheet.name === "pick" ? pickParts(sheet.id, data, { actions, block, onSaved: onClose }) : endParts(sheet.name, sheet.id, { data, day: calendar, actions, block });
}

function ViewMenu({ view, layers, hasHealth, onView, onLayer, onClose }: { view: CalendarView; layers: CalendarLayers; hasHealth: boolean; onView: (view: CalendarView) => void; onLayer: (key: keyof CalendarLayers, isOn: boolean) => void; onClose: () => void }) {
  return (
    <MenuFrame label="Widok i warstwy" width={268} onClose={onClose}>
      {CALENDAR_VIEWS.map(({ value, label }) => (
        <Press
          key={value}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === view }}
          onPress={() => {
            onClose();
            onView(value);
          }}
          style={styles.option}
        >
          <Txt style={[styles.grow, value === view && styles.strong]}>{label}</Txt>
          {value === view && <Check size={19} color={colors.text} strokeWidth={2.5} />}
        </Press>
      ))}
      <View style={styles.separator} />
      <Txt variant="secondary" color={colors.secondary} style={styles.menuLabel}>
        Pokaż na kalendarzu
      </Txt>
      {LAYERS.filter(({ key }) => hasHealth || key !== "showSport").map(({ key, label }) => (
        <Toggle key={key} label={label} isOn={layers[key]} onChange={(isOn) => onLayer(key, isOn)} />
      ))}
    </MenuFrame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  grow: { flex: 1 },
  strong: { fontFamily: fonts.semibold },
  center: { textAlign: "center" },
  failed: { padding: 20, gap: 14 },
  bar: { position: "absolute", left: GUTTER, right: GUTTER, height: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  month: { height: 44, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 10, paddingRight: 18 },
  today: { height: 44, justifyContent: "center", paddingHorizontal: 18 },
  back: { position: "absolute", left: GUTTER },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0 },
  first: { position: "absolute", left: 2 * GUTTER, right: 2 * GUTTER, paddingTop: 22, paddingHorizontal: 20, paddingBottom: 18, borderRadius: 28, gap: 4, boxShadow: "0 0 0 0.5px rgba(24,24,27,0.06), 0 16px 44px rgba(24,24,27,0.14)" },
  firstButton: { marginTop: 12, marginBottom: 6 },
  option: { minHeight: 46, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  separator: { height: 8, backgroundColor: "rgba(24,24,27,0.05)", marginVertical: 8 },
  menuLabel: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 4 },
});
