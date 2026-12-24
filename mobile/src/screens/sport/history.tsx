import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Search from "lucide-react-native/icons/search";
import ListFilter from "lucide-react-native/icons/list-filter";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { formatKm, plPlural, type SportItem, sportStatus } from "@/features/sport/model";
import { weekStartOf } from "@/features/sport/overview-model";
import { activeFilterCount, type HistoryFilter, historyRows, NO_FILTER } from "@/features/sport/sport-table-model";
import { dm } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Chip, Segments } from "~/components/choices";
import { Glass } from "~/components/glass";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Sheet } from "~/components/sheet";
import { Txt } from "~/components/text";
import { Toggle } from "~/components/toggle";
import { letters, longDay, monthName } from "~/screens/calendar/look";
import { addMonths, monthDays } from "~/screens/calendar/model";
import { dayRange, weekdayName } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { Chips } from "./form-parts";
import { Go, Label, WorkoutRow } from "./look";
import { colorsOf, type Entry } from "./model";
import { useSport } from "./provider";

const TABS: [HistoryFilter["tab"], string][] = [["all", "Wszystkie"], ["run", "Bieg"], ["gym", "Siłownia"], ["other", "Inne"]];
const ORDERS: [HistoryFilter["sort"]["by"], string][] = [["date", "Data"], ["distance", "Dystans"], ["duration", "Czas"], ["effort", "Wysiłek"], ["title", "Nazwa"]];
const nameOfOrder = (by: HistoryFilter["sort"]["by"]) => ORDERS.find(([value]) => value === by)![1];
// Rows drawn at once
const PAGE = 100;

const workouts = (count: number) => plPlural(count, "trening", "treningi", "treningów");

export function HistoryScreen() {
  const { data, sport, remove } = useSport();
  const router = useRouter();
  const [isCalendar, setCalendar] = useState(false);
  const [filter, setFilter] = useState(NO_FILTER);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [month, setMonth] = useState<IsoDate>(sport.clock.today);

  // One that goes on now has no result to delete yet
  const items = historyRows(data.items, filter, null, sport.recordKeys, sport.clock).filter((item) => !picked || sportStatus(item, sport.clock) !== "live");
  const chosen = picked ? items.filter(({ key }) => picked.has(key)) : [];
  const removeChosen = () => {
    if (remove(chosen, `Usunięto ${workouts(chosen.length)}`)) setPicked(null);
  };
  return (
    <Place
      title="Treningi"
      lead={isCalendar ? `${monthName(month)} ${month.slice(0, 4)}`.toLowerCase() : picked ? `zaznaczone: ${chosen.length}` : workouts(items.length)}
      left={<BackPill label="Sport" accessibilityLabel="Wróć: Sport" onPress={() => router.dismissTo("/moduly/sport")} />}
      right={
        !isCalendar && items.length > 0 ? (
          <View style={styles.actions}>
            {chosen.length > 0 && <Pill label={`Usuń ${chosen.length}`} accessibilityLabel="Usuń zaznaczone" isDanger onPress={removeChosen} />}
            <Pill label={picked ? "Gotowe" : "Zaznacz"} onPress={() => setPicked(picked ? null : new Set())} />
          </View>
        ) : undefined
      }
    >
      <Segments
        label="Widok"
        options={[
          { value: "list", label: "Lista" },
          { value: "calendar", label: "Kalendarz" },
        ]}
        value={isCalendar ? "calendar" : "list"}
        onChange={(value) => {
          setCalendar(value === "calendar");
          setPicked(null);
        }}
      />
      {isCalendar ? <Month month={month} onMonth={setMonth} /> : <List items={items} filter={filter} onFilter={setFilter} picked={picked} onPick={setPicked} />}
    </Place>
  );
}

const Pill = ({ label, accessibilityLabel, isDanger, onPress }: { label: string; accessibilityLabel?: string; isDanger?: boolean; onPress: () => void }) => (
  <Press accessibilityLabel={accessibilityLabel} onPress={onPress}>
    <Glass radius={22} style={styles.pill}>
      <Txt variant="bodyStrong" color={isDanger ? colors.danger : colors.text}>
        {label}
      </Txt>
    </Glass>
  </Press>
);

type ListProps = { items: SportItem[]; filter: HistoryFilter; onFilter: (filter: HistoryFilter) => void; picked: Set<string> | null; onPick: (keys: Set<string>) => void };

function List({ items, filter, onFilter, picked, onPick }: ListProps) {
  const { sport, openEntry } = useSport();
  const { clock, details, own } = sport;
  const [isOpen, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const change = (next: Partial<HistoryFilter>) => {
    onFilter({ ...filter, ...next });
    setShown(PAGE);
  };
  const count = activeFilterCount(filter);
  const isFiltered = count > 0 || filter.query.trim() !== "" || filter.tab !== "all";
  const { by, dir } = filter.sort;
  const order = by === "date" && dir === -1 ? "" : nameOfOrder(by).toLowerCase();
  const entries = items.slice(0, shown).map((item): Entry => ({ item, status: sportStatus(item, clock) }));
  const km = (from: IsoDate) => {
    const sum = items.reduce((all, item) => all + (item.kind === "run" && !item.planned && item.date >= from && item.date <= addDays(from, 6) ? (item.distanceKm ?? 0) : 0), 0);
    return sum ? `${formatKm(sum)} km` : undefined;
  };

  const groups: { key: string; title: string; note?: string; entries: Entry[] }[] = [];
  for (const entry of entries) {
    const from = weekStartOf(entry.item.date, details.profile.weekStart);
    const key = by === "date" ? from : by;
    if (groups.at(-1)?.key !== key) {
      const title = by !== "date" ? nameOfOrder(by) : from === sport.week.from ? "Ten tydzień" : from.slice(0, 7) === addDays(from, 6).slice(0, 7) ? dayRange(from, addDays(from, 6)) : `${dm(from)}–${dm(addDays(from, 6))}`;
      groups.push({ key, title, note: by === "date" ? km(from) : undefined, entries: [] });
    }
    groups.at(-1)!.entries.push(entry);
  }
  const toggle = (key: string) => {
    const next = new Set(picked);
    if (!next.delete(key)) next.add(key);
    onPick(next);
  };
  return (
    <>
      <Card style={styles.search}>
        <Search size={18} color={colors.secondary} />
        <TextInput accessibilityLabel="Szukaj treningu" placeholder="Nazwa albo notatka" placeholderTextColor="#75757c" autoComplete="off" value={filter.query} onChangeText={(query) => change({ query })} style={styles.input} />
      </Card>
      {!own && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel="Rodzaj" style={styles.tabs} contentContainerStyle={styles.tabsBody}>
          {TABS.map(([tab, label]) => (
            <Chip key={tab} role="radio" isWhite label={label} isOn={tab === filter.tab} onPress={() => change({ tab })} />
          ))}
        </ScrollView>
      )}
      <Card style={styles.filters}>
        <Press accessibilityLabel={`Filtry i kolejność${count ? `, filtry: ${count}` : order && `, ${order}`}`} onPress={() => setOpen(true)} style={styles.filtersRow}>
          <ListFilter size={20} color={colors.text} />
          <Txt style={styles.grow}>Filtry i kolejność</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {count ? `filtry: ${count}` : order}
          </Txt>
          <Go />
        </Press>
      </Card>
      {groups.map(({ key, title, note, entries: rows }) => (
        <View key={key}>
          <SectionHead title={title} note={note} />
          <CardList inset={66}>
            {rows.map((entry) => (
              <WorkoutRow key={entry.item.key} entry={entry} sport={sport} isPicked={picked?.has(entry.item.key)} onPress={() => (picked ? toggle(entry.item.key) : openEntry(entry))} />
            ))}
          </CardList>
        </View>
      ))}
      {items.length > shown && <Button kind="quiet" label="Pokaż starsze" containerStyle={styles.more} onPress={() => setShown(shown + PAGE)} />}
      {items.length === 0 && (
        <Card style={styles.none}>
          <Txt variant="bodyStrong">{isFiltered ? "Brak treningów dla tych filtrów" : "Nic tu jeszcze nie ma"}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {isFiltered ? "Zmień rodzaj, wyszukiwanie albo filtry." : "Zapisany trening pojawi się tutaj."}
          </Txt>
          {isFiltered && <Button kind="quiet" label="Wyczyść filtry" containerStyle={styles.clear} onPress={() => onFilter(NO_FILTER)} />}
        </Card>
      )}
      <Sheet open={isOpen} onClose={() => setOpen(false)} title="Filtry i kolejność">
        <Filters filter={filter} change={change} />
        <View style={styles.buttons}>
          <Button label={`Pokaż ${workouts(items.length)}`} onPress={() => setOpen(false)} />
          <Button kind="quiet" label="Wyczyść" onPress={() => change({ ...NO_FILTER, query: filter.query, tab: filter.tab })} />
        </View>
      </Sheet>
    </>
  );
}

const STATUSES = [["done", "Zrobione"], ["missed", "Niezrobione"], ["live", "Trwa"]] as const;
const EFFORTS = [[0, "Dowolny"], [5, "5+"], [7, "7+"], [9, "9+"]] as const;

function Filters({ filter, change }: { filter: HistoryFilter; change: (next: Partial<HistoryFilter>) => void }) {
  const { statuses, minEffort, onlyRecords, onlyNotes, sort } = filter;
  const directions = sort.by === "date" ? ["Najnowsze", "Najstarsze"] : sort.by === "title" ? ["Z → A", "A → Z"] : ["Malejąco", "Rosnąco"];
  const options = [
    { value: "-1", label: directions[0] },
    { value: "1", label: directions[1] },
  ];
  return (
    <>
      <View>
        <Label>Stan</Label>
        <View style={styles.chips}>
          {STATUSES.map(([status, label]) => (
            <Chip key={status} isWhite label={label} isOn={statuses.includes(status)} onPress={() => change({ statuses: statuses.includes(status) ? statuses.filter((other) => other !== status) : [...statuses, status] })} />
          ))}
        </View>
      </View>
      <View>
        <Label>Wysiłek co najmniej</Label>
        <Chips label="Wysiłek co najmniej">
          {EFFORTS.map(([effort, label]) => (
            <Chip key={effort} role="radio" isWhite label={label} isOn={effort === minEffort} onPress={() => change({ minEffort: effort })} />
          ))}
        </Chips>
      </View>
      <CardList>
        <Toggle inCard label="Tylko z rekordem" isOn={onlyRecords} onChange={(isOn) => change({ onlyRecords: isOn })} />
        <Toggle inCard label="Tylko z notatką" isOn={onlyNotes} onChange={(isOn) => change({ onlyNotes: isOn })} />
      </CardList>
      <View style={styles.order}>
        <View>
          <Label>Kolejność</Label>
        <Chips label="Kolejność">
          {ORDERS.map(([by, label]) => (
            <Chip key={by} role="radio" isWhite label={label} isOn={by === sort.by} onPress={() => change({ sort: { by, dir: by === "title" ? 1 : -1 } })} />
          ))}
        </Chips>
        </View>
        <Segments label="Kierunek" options={sort.by === "title" ? options.toReversed() : options} value={String(sort.dir)} onChange={(dir) => change({ sort: { by: sort.by, dir: dir === "1" ? 1 : -1 } })} />
      </View>
    </>
  );
}

function Month({ month, onMonth }: { month: IsoDate; onMonth: (month: IsoDate) => void }) {
  const { data, sport, openEntry } = useSport();
  const { clock, own } = sport;
  const { weekStart } = data.profile;
  const [day, setDay] = useState(month);
  const go = (by: number) => {
    const next = addMonths(month, by);
    onMonth(next);
    setDay(next.slice(0, 7) === clock.today.slice(0, 7) ? clock.today : next);
  };
  const byDay = new Map<IsoDate, Entry[]>();
  for (const item of data.items) byDay.set(item.date, [...(byDay.get(item.date) ?? []), { item, status: sportStatus(item, clock) }]);
  const cells = monthDays(month, weekStart);
  const entries = byDay.get(day) ?? [];
  const from = weekStartOf(day, weekStart);
  const week = Array.from({ length: 7 }, (_, i) => byDay.get(addDays(from, i)) ?? []).flat();
  const done = week.filter(({ status }) => status === "done");
  const planned = week.filter(({ status }) => status !== "done" && status !== "missed").length;
  const km = done.reduce((sum, { item }) => sum + (item.kind === "run" ? (item.distanceKm ?? 0) : 0), 0);
  const isLast = month.slice(0, 7) >= data.lastMonth;
  return (
    <>
      <Card style={styles.month}>
        <View style={styles.row}>
          <Press accessibilityLabel="Poprzedni miesiąc" onPress={() => go(-1)} style={styles.arrow}>
            <ChevronLeft size={20} color={colors.text} strokeWidth={2.25} />
          </Press>
          <Txt variant="bodyStrong" accessibilityLiveRegion="polite" style={styles.monthName}>{`${monthName(month)} ${month.slice(0, 4)}`.toLowerCase()}</Txt>
          <Press accessibilityLabel="Następny miesiąc" disabled={isLast} onPress={() => go(1)} style={styles.arrow}>
            <ChevronRight size={20} color={colors.text} strokeWidth={2.25} />
          </Press>
        </View>
        <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {cells.slice(0, 7).map(({ date }) => (
            <Txt key={date} variant="caption" color={colors.secondary} style={styles.letter}>
              {letters(date)}
            </Txt>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, i) => (
          <View key={cells[i * 7].date} style={styles.row}>
            {cells.slice(i * 7, i * 7 + 7).map(({ date, isOutside }) => {
              const isOn = date === day;
              const isToday = date === clock.today;
              const all = byDay.get(date) ?? [];
              return (
                <Press key={date} accessibilityLabel={`${longDay(date)}${all.length ? `, ${workouts(all.length)}` : ""}`} accessibilityState={{ selected: isOn, disabled: isOutside }} disabled={isOutside} onPress={() => setDay(date)} containerStyle={styles.grow} style={styles.cell}>
                  <View style={[styles.circle, isOn && { backgroundColor: isToday ? colors.now : colors.text }]}>
                    <Txt color={isOn ? "#ffffff" : isToday ? colors.now : colors.text} maxFontSizeMultiplier={1.2} style={[styles.number, (isOn || isToday) && styles.strong]}>
                      {Number(date.slice(8))}
                    </Txt>
                  </View>
                  <View style={styles.marks}>
                    {all.slice(0, 2).map(({ item, status }) => {
                      const { bar } = colorsOf(item);
                      return <View key={item.key} style={[styles.mark, status === "done" ? { backgroundColor: bar } : status === "missed" ? styles.missed : { borderWidth: 1.25, borderColor: bar }]} />;
                    })}
                  </View>
                </Press>
              );
            })}
          </View>
        ))}
      </Card>
      <SectionHead title={`${weekdayName(day)}, ${dm(day)}`} />
      {entries.length > 0 ? (
        <CardList inset={66}>
          {entries.map((entry) => (
            <WorkoutRow key={entry.item.key} entry={entry} sport={sport} onPress={() => openEntry(entry)} />
          ))}
        </CardList>
      ) : (
        <Txt color={colors.secondary} style={styles.note}>
          Dzień bez treningu.
        </Txt>
      )}
      <Txt variant="secondary" color={colors.secondary} style={styles.summary}>
        {`${from === sport.week.from ? "W tym tygodniu" : "W tygodniu"}: ${[!own && (km ? `${formatKm(km)} km` : "0 km"), plPlural(done.length, "zrobiony", "zrobione", "zrobionych"), planned > 0 && `${planned} w planie`].filter(Boolean).join(", ")}.`}
      </Txt>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  row: { flexDirection: "row", alignItems: "center" },
  actions: { flexDirection: "row", gap: 8 },
  pill: { height: 44, justifyContent: "center", paddingHorizontal: 18 },
  search: { height: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, marginTop: 12 },
  input: { flex: 1, height: 46, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  tabs: { marginHorizontal: -16, marginTop: 10, flexGrow: 0 },
  tabsBody: { paddingHorizontal: 16, gap: 8 },
  filters: { marginTop: 10 },
  filtersRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  more: { marginTop: 16 },
  none: { paddingVertical: 18, paddingHorizontal: 20, marginTop: 16, gap: 2 },
  clear: { marginTop: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  order: { gap: 10 },
  buttons: { gap: 10 },
  month: { paddingTop: 6, paddingHorizontal: 8, paddingBottom: 8, marginTop: 12 },
  monthName: { flex: 1, textAlign: "center" },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  letter: { flex: 1, textAlign: "center", paddingBottom: 4 },
  cell: { height: 56, alignItems: "center", gap: 3, paddingTop: 4 },
  circle: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  number: { fontFamily: fonts.medium, fontSize: 18, lineHeight: 22, fontVariant: ["tabular-nums"] },
  marks: { width: 28, height: 4, flexDirection: "row", gap: 1.5, justifyContent: "center" },
  mark: { flex: 1, maxWidth: 14, height: 4, borderRadius: 2 },
  missed: { backgroundColor: "#cfcfd3" },
  note: { paddingHorizontal: 4 },
  summary: { paddingTop: 12, paddingHorizontal: 4 },
});
