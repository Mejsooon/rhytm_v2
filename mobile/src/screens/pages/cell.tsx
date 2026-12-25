import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import type { FieldOption } from "@/features/pages/fields";
import { cellText, cellValue, meter, optionTone, type PageField, type PageRow } from "@/features/pages/page-model";

import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

const GRAY = { background: "#ececeb", text: "#3f3f46" };
export const isPill = ({ type }: Pick<PageField, "type">) => type === "select" || type === "status";
export const optionOf = (field: PageField, id: unknown) => field.config.options?.find((option) => option.id === id) ?? null;

export function Pill({ label, option }: { label: string; option: FieldOption | null }) {
  const tone = option ? optionTone(option.color) : GRAY;
  return (
    <View style={[styles.pill, { backgroundColor: tone.background }]}>
      <Txt variant="secondary" color={tone.text} numberOfLines={1} style={styles.pillText}>
        {label}
      </Txt>
    </View>
  );
}

const SCORES = [1, 2, 3, 4, 5];
export const Squares = ({ value, size = 13 }: { value: number; size?: number }) => (
  <View accessible accessibilityRole="image" accessibilityLabel={`${value} z 5`} style={styles.squares}>
    {SCORES.map((score) => (
      <Square key={score} isOn={score <= value} size={size} />
    ))}
  </View>
);
export const Square = ({ isOn, size }: { isOn: boolean; size: number }) => <View style={{ width: size, height: size, borderRadius: Math.round(size * 0.31), backgroundColor: isOn ? colors.green : "#e4e4e2" }} />;

const RING = 20;
const WIDTH = 5;
const LENGTH = Math.PI * (RING - WIDTH);
function Ring({ percent, color }: { percent: number; color: string }) {
  const circle = { cx: RING / 2, cy: RING / 2, r: (RING - WIDTH) / 2, strokeWidth: WIDTH, fill: "none" };
  return (
    <Svg width={RING} height={RING}>
      <Circle {...circle} stroke="#e4e4e2" />
      <Circle {...circle} stroke={color} strokeDasharray={[(LENGTH * percent) / 100, LENGTH]} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
    </Svg>
  );
}

// `place`: in a table, among a few under a name, or on the page of a row
type Props = { row: PageRow; field: PageField; rows: PageRow[]; place: "table" | "props" | "row" };
export const isEmpty = (row: PageRow, field: PageField, rows: PageRow[]) => {
  const value = cellValue(row, field, rows);
  return value === null || value === "" || (isPill(field) && !optionOf(field, value));
};

// Nothing when it is empty. The checkbox is drawn by its place.
export function Cell({ row, field, rows, place }: Props) {
  const value = cellValue(row, field, rows);
  if (isPill(field)) {
    const option = optionOf(field, value);
    return option && <Pill label={option.label} option={option} />;
  }
  if (field.type === "rating") return <Squares value={Number(value) || 0} />;
  if (isEmpty(row, field, rows)) return null;
  const part = place === "props" ? null : meter(value, field, rows);
  return (
    <>
      {part?.show === "ring" && <Ring percent={part.percent} color={part.color} />}
      <Txt color={field.type === "url" ? "#2643a8" : place === "props" ? colors.secondary : colors.text} numberOfLines={place === "row" ? undefined : 1} style={[styles.text, place === "row" && styles.large, place === "props" && styles.small, field.type === "number" && styles.number]}>
        {cellText(value, field)}
      </Txt>
      {part?.show === "bar" && (
        <View style={[styles.bar, place === "row" && styles.longBar]}>
          <View style={[styles.fill, { width: `${part.percent}%`, backgroundColor: part.color }]} />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: "center", maxWidth: "100%", flexShrink: 1, borderRadius: 8, paddingVertical: 3, paddingHorizontal: 9 },
  pillText: { fontFamily: fonts.medium, lineHeight: 20 },
  squares: { flexDirection: "row", gap: 3 },
  text: { fontSize: 15, lineHeight: 20, flexShrink: 1 },
  small: { fontSize: 14 },
  large: { fontSize: 17, lineHeight: 24, textAlign: "right" },
  number: { fontVariant: ["tabular-nums"] },
  bar: { width: 44, height: 6, borderRadius: 3, backgroundColor: "#ececeb", overflow: "hidden" },
  longBar: { width: 72 },
  fill: { height: "100%", borderRadius: 3 },
});
