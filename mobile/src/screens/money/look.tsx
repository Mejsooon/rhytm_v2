import type { LucideIcon } from "lucide-react-native";
import ArrowDownLeft from "lucide-react-native/icons/arrow-down-left";
import ArrowLeftRight from "lucide-react-native/icons/arrow-left-right";
import Bus from "lucide-react-native/icons/bus";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import GraduationCap from "lucide-react-native/icons/graduation-cap";
import Plane from "lucide-react-native/icons/plane";
import Repeat from "lucide-react-native/icons/repeat";
import Scale from "lucide-react-native/icons/scale";
import Shapes from "lucide-react-native/icons/shapes";
import ShoppingBasket from "lucide-react-native/icons/shopping-basket";
import Tag from "lucide-react-native/icons/tag";
import Ticket from "lucide-react-native/icons/ticket";
import { StyleSheet, View } from "react-native";

import type { MoneyData, Tx } from "@/features/money/model";

import { CardList, Row } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { type Budget, type DayGroup, type IconName, type Look, txRow } from "./model";
import { useMoney } from "./provider";

const ICONS: Record<IconName, LucideIcon> = { food: ShoppingBasket, trans: Bus, fun: Ticket, sport: Dumbbell, uni: GraduationCap, fixed: Repeat, trip: Plane, other: Shapes, tag: Tag, income: ArrowDownLeft, transfer: ArrowLeftRight, correction: Scale };

export function IconTile({ look: { icon, color } }: { look: Look }) {
  const Icon = ICONS[icon];
  return (
    <View style={[styles.tile, { backgroundColor: `${color}1c` }]}>
      <Icon size={20} color={color} />
    </View>
  );
}

export const Go = () => <ChevronRight size={18} color={colors.chevron} />;
export const Amount = ({ children, color }: { children: string; color?: string }) => (
  <Txt color={color} style={styles.amount}>
    {children}
  </Txt>
);
export const Quiet = ({ children }: { children: string }) => (
  <Txt color={colors.secondary} style={styles.quiet}>
    {children}
  </Txt>
);
// The last row of a list, which adds to it or shows its rest
export const LinkRow = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.linkRow}>
    <Txt color={colors.link} style={styles.link}>
      {label}
    </Txt>
  </Press>
);

export function TxList({ txs, data, isShort }: { txs: Tx[]; data: MoneyData; isShort?: boolean }) {
  const { openTx } = useMoney();
  return (
    <CardList inset={66}>
      {txs.map((tx) => {
        const { title, detail, value, color, look } = txRow(tx, data, isShort);
        return <Row key={tx.id} title={title} detail={detail} leading={<IconTile look={look} />} trailing={<Amount color={color}>{value}</Amount>} onPress={() => openTx(tx)} />;
      })}
    </CardList>
  );
}

export const TxDays = ({ groups, data }: { groups: DayGroup[]; data: MoneyData }) =>
  groups.map(({ day, title, sum, txs }) => (
    <View key={day}>
      <View style={styles.day}>
        <Txt variant="bodyStrong" accessibilityRole="header">
          {title}
        </Txt>
        <Txt variant="secondary" color={colors.secondary} style={styles.sum}>
          {sum}
        </Txt>
      </View>
      <TxList txs={txs} data={data} />
    </View>
  ));

export function BudgetBar({ budget: { fill, pace }, isLarge }: { budget: Budget; isLarge?: boolean }) {
  if (!fill) return null;
  return (
    <View style={[styles.bar, isLarge && styles.largeBar]}>
      <View style={[styles.fill, { width: `${Math.min(1, Math.max(0, fill.part)) * 100}%`, backgroundColor: fill.color }]} />
      {pace !== null && <View style={[styles.pace, isLarge && styles.largePace, { left: `${pace * 100}%` }]} />}
    </View>
  );
}
export const BudgetNote = ({ budget: { note, tone }, isLarge }: { budget: Budget; isLarge?: boolean }) => (
  <Txt variant="secondary" color={tone === "bad" ? colors.danger : tone === "link" ? colors.link : colors.secondary} style={[isLarge && styles.largeNote, tone === "bad" ? styles.bad : tone === "link" && styles.link]}>
    {note}
  </Txt>
);

const styles = StyleSheet.create({
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  amount: { fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  quiet: { paddingHorizontal: 4 },
  linkRow: { minHeight: 52, justifyContent: "center", paddingHorizontal: 16 },
  link: { fontFamily: fonts.medium },
  bad: { fontFamily: fonts.semibold },
  day: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, paddingTop: 20, paddingHorizontal: 4, paddingBottom: 8 },
  sum: { fontFamily: fonts.medium, fontVariant: ["tabular-nums"] },
  bar: { height: 6, borderRadius: 3, backgroundColor: "#e9e9e8", marginTop: 7, marginBottom: 6 },
  largeBar: { height: 10, borderRadius: 5, marginTop: 14, marginBottom: 10 },
  fill: { height: "100%", borderRadius: 5 },
  pace: { position: "absolute", top: -2, width: 2, height: 10, borderRadius: 1, backgroundColor: "#4b4b52", boxShadow: "0 0 0 1.5px #ffffff" },
  largePace: { height: 14 },
  largeNote: { fontSize: 15, lineHeight: 20 },
});
