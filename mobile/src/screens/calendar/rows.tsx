import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, View } from "react-native";

import { Card, CardList, Dot } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { type Clock, clockText, joined } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { isCrossed, labelOf, STATUS_TEXT } from "./look";
import type { CalendarDay, Info, Item } from "./model";
import { shortHours } from "./model";

export type OnOpen = { onItem: (item: Item) => void; onInfo: (info: Info) => void };

function detailOf(item: Item): string {
  if (item.status === "skipped") return "pominięty, trwa wyjazd";
  if (item.source.kind === "sport" && item.status === "planned") return "Sport, trening";
  return joined(item.category || "bez kategorii", item.status !== "planned" && item.status !== "trip" && STATUS_TEXT[item.status]);
}

// Everything of one day in rows, also what takes no time
export function DayRows({ day, clock, onItem, onInfo }: OnOpen & { day: CalendarDay; clock: Clock }) {
  return (
    <CardList inset={84}>
      {day.infos.map((info) => (
        <EntryRow key={info.key} start="cały" length="dzień" title={info.title} label={`${info.title}, cały dzień`} dot={colors.outline} detail="nie zajmuje czasu" onPress={() => onInfo(info)} />
      ))}
      {day.items.map((item) => (
        <EntryRow key={item.key} start={clockText(item.startMin, clock)} length={shortHours(item.durationMin)} title={item.title} label={labelOf(item, clock)} dot={item.color} detail={detailOf(item)} isOff={isCrossed(item)} onPress={() => onItem(item)} />
      ))}
    </CardList>
  );
}

type EntryProps = { start: string; length: string; title: string; label: string; dot: string; detail: string; isOff?: boolean; onPress: () => void };

function EntryRow({ start, length, title, label, dot, detail, isOff, onPress }: EntryProps) {
  return (
    <Press accessibilityLabel={label} onPress={onPress} style={styles.row}>
      <View style={styles.time}>
        <Txt variant="mono" numberOfLines={1} adjustsFontSizeToFit style={styles.start}>
          {start}
        </Txt>
        <Txt variant="mono" color={colors.secondary} numberOfLines={1} style={styles.length}>
          {length}
        </Txt>
      </View>
      <View style={styles.text}>
        <Txt variant="bodyStrong" color={isOff ? colors.secondary : colors.text}>
          {title}
        </Txt>
        <View style={styles.detail}>
          <Dot color={dot} />
          <Txt variant="secondary" color={colors.secondary} style={styles.detailText}>
            {detail}
          </Txt>
        </View>
      </View>
      <ChevronRight size={18} color={colors.chevron} />
    </Press>
  );
}

export const isEmpty = (day: CalendarDay) => day.items.length + day.infos.length === 0;

export function EmptyDay({ text = "Nic nie zaplanowane", detail, action, onAction }: { text?: string; detail?: string; action?: string; onAction?: () => void }) {
  return (
    <Card style={[styles.empty, action !== undefined && styles.emptyWithAction]}>
      <Txt variant="bodyStrong">{text}</Txt>
      {detail && (
        <Txt variant="secondary" color={colors.secondary}>
          {detail}
        </Txt>
      )}
      {action && onAction && (
        <Press onPress={onAction} style={styles.action}>
          <Txt variant="bodyStrong" color={colors.link}>
            {action}
          </Txt>
        </Press>
      )}
    </Card>
  );
}

// For a day outside the loaded range, which must not look free
export const MISSING = { failed: "Nie udało się wczytać", waiting: "Wczytuję" } as const;

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  time: { width: 56 },
  start: { fontFamily: fonts.mono, fontSize: 14, lineHeight: 20 },
  length: { fontSize: 12, lineHeight: 16 },
  text: { flex: 1, minWidth: 0 },
  detail: { flexDirection: "row", alignItems: "center", gap: 6 },
  detailText: { flexShrink: 1 },
  empty: { paddingVertical: 18, paddingHorizontal: 20 },
  emptyWithAction: { paddingBottom: 8 },
  action: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
