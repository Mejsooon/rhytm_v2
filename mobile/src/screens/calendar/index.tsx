import Check from "lucide-react-native/icons/check";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import Plus from "lucide-react-native/icons/plus";
import SearchIcon from "lucide-react-native/icons/search";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import { useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, type ScrollViewInstance, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, clampDay } from "@/features/calendar/view-range";
import type { CalendarLayers, PhoneCalendar } from "@/features/phone/contract";
import { localClock } from "@/features/travel/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Glass } from "~/components/glass";
import { MenuFrame } from "~/components/menu";
import { NETWORK_BAR_SPACE } from "~/components/network-bar";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { Toggle } from "~/components/toggle";
import { useEntries } from "~/data/changes";
import { useNetworkNotice } from "~/data/network";
import { useScreen } from "~/data/screens";
import { withChanges } from "~/screens/today/day";
import { EndSheet } from "~/screens/today/sheets";
import { bottomEdge, colors, fonts, GUTTER, TAB_BAR_HEIGHT, topEdge } from "~/theme";
import { useNow } from "~/utils/use-now";

import { BlockSheet, PickSheet } from "./block-sheet";
import { Grid } from "./grid";
import { InfoSheet } from "./info-sheet";
import { List, MOST_WEEKS } from "./list";
import { monthName } from "./look";
import { type Info, type Item, type LoadedCalendar, rangeOf, readCalendar } from "./model";
import { Month } from "./month";
import { MISSING } from "./rows";
import { Search } from "./search";
import { useCalendarActions } from "./use-calendar-actions";

const VIEWS = [
  { value: "day", label: "Dzień" },
  { value: "three", label: "3 dni" },
  { value: "month", label: "Miesiąc" },
  { value: "list", label: "Lista" },
] as const;
type CalendarView = (typeof VIEWS)[number]["value"];

const LAYERS: { key: keyof CalendarLayers; label: string }[] = [
  { key: "showSport", label: "Treningi" },
  { key: "showRenewals", label: "Odnowienia" },
  { key: "showPages", label: "Daty ze Stron" },
];

type OpenSheet = { id: number } & ({ name: "item"; item: Item } | { name: "info"; info: Info } | { name: "finish" | "move" | "pick"; key: string });
type NewSheet = OpenSheet extends infer Sheet ? (Sheet extends unknown ? Omit<Sheet, "id"> : never) : never;

export function CalendarScreen() {
  const now = useNow();
  const toast = useToast();
  const deviceToday = localClock(Intl.DateTimeFormat().resolvedOptions().timeZone, now).today;
  const [view, setView] = useState<CalendarView>("day");
  // null: today, also after midnight
  const [chosen, setChosen] = useState<IsoDate | null>(null);
  const [weeks, setWeeks] = useState(1);
  const [layers, setLayers] = useState<Partial<CalendarLayers>>({});
  const [timezone, setTimezone] = useState<string | null>(null);
  const today = timezone ? localClock(timezone, now).today : deviceToday;
  const date = chosen ?? today;

  const range = rangeOf(view === "list" ? today : date, view === "list" ? Math.floor((weeks - 1) / 4) : 0);
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("calendar", range);
  // Until another month comes, the last one still knows the days next to it
  const [kept, setKept] = useState<{ data: PhoneCalendar; loadedAt: number } | null>(null);
  if (loaded && loaded !== kept?.data) setKept({ data: loaded, loadedAt });
  if (loaded && loaded.profile.timezone !== timezone) setTimezone(loaded.profile.timezone);
  const source = loaded ? { data: loaded, loadedAt } : kept;

  const entries = useEntries();
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const data = useMemo<LoadedCalendar | null>(() => source && withChanges({ ...source.data, layers: { ...source.data.layers, ...layers } }, entries.values(), source.loadedAt), [source?.data, source?.loadedAt, entries, layers]); // eslint-disable-line react-hooks/exhaustive-deps
  const calendar = useMemo(() => data && readCalendar(data, now, unfolded), [data, now, unfolded]);

  const saveLayer = (key: keyof CalendarLayers, isOn: boolean, onSaved?: () => void) => {
    setLayers((shown) => ({ ...shown, [key]: isOn }));
    void run("saveCalendarLayers", { [key]: isOn }).then((answer) => {
      if (answer.ok && "result" in answer && answer.result.ok) {
        onSaved?.();
        return refresh();
      }
      setLayers((shown) => ({ ...shown, [key]: !isOn }));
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
      data={data}
      calendar={calendar}
      view={view}
      date={date}
      weeks={weeks}
      missing={hasFailed ? MISSING.failed : MISSING.waiting}
      unfolded={unfolded}
      refresh={refresh}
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
  onView: (view: CalendarView) => void;
  onDate: (date: IsoDate) => void;
  onMore: () => void;
  onLayer: (key: keyof CalendarLayers, isOn: boolean, onSaved?: () => void) => void;
  onUnfold: (tripId: string) => void;
};

function Content({ data, calendar, view, date, weeks, missing, unfolded, refresh, onView, onDate, onMore, onLayer, onUnfold }: ContentProps) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [panel, setPanel] = useState<"menu" | "search" | null>(null);
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [isOpen, setOpen] = useState(false);
  const closePanel = useCallback(() => setPanel(null), []);
  useFocusEffect(useCallback(() => () => setPanel((open) => (open === "menu" ? null : open)), []));
  useEffect(() => {
    if (panel !== "search") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      closePanel();
      return true;
    });
    return () => back.remove();
  }, [panel, closePanel]);

  const closeSheet = () => setOpen(false);
  const show = (next: NewSheet) => {
    setSheet((last) => ({ ...next, id: (last?.id ?? 0) + 1 }) as OpenSheet);
    setOpen(true);
  };
  const actions = useCalendarActions(data, calendar, refresh, closeSheet);
  const notYet = (what: string) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`);
  const addBlock = () => notYet("Dodawanie bloku z kalendarza");
  const open = { onItem: (item: Item) => show({ name: "item", item }), onInfo: (info: Info) => show({ name: "info", info }) };

  const axis = useRef<ScrollViewInstance>(null);
  const [origin] = useState(date);
  const [startMin] = useState(() => (data.hasBlocks ? Math.min(720, Math.max(0, calendar.nowMin - 180)) : 420));
  const { clock, weekStart } = data.profile;
  const isGrid = view === "day" || view === "three";
  const top = topEdge(insets.top) + (useNetworkNotice() ? NETWORK_BAR_SPACE : 0);
  const { today } = calendar;
  const seesToday = date === today || (view === "three" && today > date && today <= addDays(date, 2));
  const goToday = () => {
    onDate(today);
    if (isGrid) axis.current?.scrollTo({ y: Math.max(0, ((calendar.nowMin - 180) / 60) * 64), animated: true });
  };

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
        { Icon: Plus, label: "Dodaj blok", onPress: addBlock },
      ]}
    />
  );
  const overlays = (
    <>
      {panel === "menu" && <ViewMenu view={view} layers={data.layers} hasHealth={data.hasHealth} onView={onView} onLayer={onLayer} onClose={closePanel} />}
      {panel === "search" && <Search calendar={calendar} clock={clock} hasHealth={data.hasHealth} {...open} onAdd={addBlock} onClose={closePanel} />}
    </>
  );

  const block = sheet && "key" in sheet ? calendar.blocks.find((b) => b.key === sheet.key) : undefined;
  return (
    <>
      {isGrid ? (
        <View style={styles.screen}>
          <Grid key={view} calendar={calendar} clock={clock} weekStart={weekStart} date={date} span={view === "day" ? 1 : 3} origin={origin} top={top + 53} startMin={startMin} missing={missing} onDate={onDate} {...open} axis={axis} />
          {!data.hasBlocks && (
            <Card style={[styles.first, { top: top + 314 }]}>
              <Txt variant="sheetTitle">Zaplanuj pierwszą rzecz</Txt>
              <Txt color={colors.secondary}>Przytrzymaj wolne miejsce na osi albo zacznij od przycisku.</Txt>
              <Button label="Dodaj blok" onPress={addBlock} containerStyle={styles.firstButton} />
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
            <Month calendar={calendar} clock={clock} weekStart={weekStart} date={date} missing={missing} onDate={onDate} onDay={() => onView("day")} onAdd={addBlock} {...open} />
          ) : (
            <List calendar={calendar} clock={clock} missing={missing} weeks={weeks} onMore={onMore} {...open} />
          )}
        </Place>
      )}
      {sheet?.name === "item" && <ShownItem key={sheet.id} open={isOpen} onClose={closeSheet} item={sheet.item} data={data} calendar={calendar} actions={actions} notYet={notYet} onEnd={(name, { key }) => show({ name, key })} onPick={({ key }) => show({ name: "pick", key })} />}
      {sheet?.name === "info" && (
        <InfoSheet
          key={sheet.id}
          open={isOpen}
          onClose={closeSheet}
          info={sheet.info}
          data={data}
          calendar={calendar}
          notYet={notYet}
          isUnfolded={sheet.info.source.kind === "trip" && unfolded.has(sheet.info.source.event.tripId)}
          onUnfold={(tripId) => {
            onUnfold(tripId);
            closeSheet();
          }}
          onHide={(layer) => {
            closeSheet();
            onLayer(layer, false, () => toast(layer === "showPages" ? "Ukryto daty ze Stron" : "Ukryto odnowienia", () => onLayer(layer, true)));
          }}
        />
      )}
      {(sheet?.name === "finish" || sheet?.name === "move") && block && <EndSheet key={sheet.id} name={sheet.name} open={isOpen} onClose={closeSheet} data={data} day={calendar} actions={actions} block={block} />}
      {sheet?.name === "pick" && block && <PickSheet key={sheet.id} open={isOpen} onClose={closeSheet} block={block} data={data} actions={actions} />}
    </>
  );
}

// The entry changes while its sheet is open. One that is gone stays as it was until the sheet slides away.
function ShownItem({ item, ...props }: Parameters<typeof BlockSheet>[0]) {
  const { calendar } = props;
  const found = calendar.has(item.day) ? calendar.dayOf(item.day).items.find((other) => other.key === item.key) : undefined;
  const [last, setLast] = useState(item);
  if (found && found !== last) setLast(found);
  return <BlockSheet {...props} item={found ?? last} />;
}

function ViewMenu({ view, layers, hasHealth, onView, onLayer, onClose }: { view: CalendarView; layers: CalendarLayers; hasHealth: boolean; onView: (view: CalendarView) => void; onLayer: (key: keyof CalendarLayers, isOn: boolean) => void; onClose: () => void }) {
  return (
    <MenuFrame label="Widok i warstwy" width={268} onClose={onClose}>
      {VIEWS.map(({ value, label }) => (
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
