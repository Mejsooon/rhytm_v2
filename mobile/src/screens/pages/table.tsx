import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Check from "lucide-react-native/icons/check";
import Plus from "lucide-react-native/icons/plus";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import { normalizeValue } from "@/features/pages/fields";
import { columnSums, isRowSelected, type PageField, rowTitle, visibleFields } from "@/features/pages/page-model";

import { CheckMark } from "~/components/choices";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { Turn } from "./blocks";
import { Cell, Pill } from "./cell";
import { columnSheet } from "./column-sheet";
import { PART, ShowMore, type ViewProps } from "./database";
import { useLook, usePages } from "./provider";
import { type Line, linesOf } from "./tree";

const NAME = 174;
const WIDTHS: Partial<Record<PageField["type"], number>> = { text: 176, url: 196, number: 132, date: 114, checkbox: 100, rating: 118 };
const widthOf = ({ type }: PageField) => WIDTHS[type] ?? 142;
const HEAD = 44;
const HEIGHTS: Record<Line["kind"], number> = { group: 46, row: 54, add: 48, sum: 46 };

// Names stay while the other columns move under them, so both halves draw the same lines at the same heights
export function TableView({ store, view, onOpen, onAdd }: ViewProps) {
  const { open } = usePages();
  const [{ expanded, picked }, change] = useLook(store.id);
  const [shown, setShown] = useState(PART);
  const scale = Math.max(1, useWindowDimensions().fontScale);
  const { fields, rows, settings } = store;
  const all = useMemo(() => linesOf(view.tree, view.grouped, expanded, picked !== null), [view, expanded, picked]);
  const lines = all.slice(0, shown);
  const [name, ...columns] = visibleFields(fields, settings);
  const width = columns.reduce((sum, field) => sum + widthOf(field), 0) + HEAD;
  const sort = settings.sort[0];
  const Arrow = sort?.dir === "desc" ? ArrowDown : ArrowUp;

  const sums = new Map(
    lines.flatMap((line) => {
      if (line.kind !== "sum") return [];
      const cells = columnSums(columns, line.nodes, rows);
      const found = cells.filter((cell) => cell !== null && cell.text !== "—");
      return found.length ? [[line.key, { cells, title: found.every((cell) => cell!.label === "średnia") ? "Średnia" : "Razem" }] as const] : [];
    }),
  );
  const heightOf = (line: Line) => (line.kind === "sum" && !sums.has(line.key) ? 0 : HEIGHTS[line.kind] * scale);
  const toggleRow = (id: string) => {
    const next = new Set(expanded);
    if (!next.delete(id)) next.add(id);
    change({ expanded: next });
  };
  const toggleGroup = (key: string) => {
    const { grouping } = settings;
    if (grouping) store.setSettings({ grouping: { ...grouping, collapsed: grouping.collapsed.includes(key) ? grouping.collapsed.filter((one) => one !== key) : [...grouping.collapsed, key] } });
  };
  const head = (field: PageField, isName: boolean) => (
    <Press key={field.id} accessibilityLabel={`Kolumna: ${field.name}`} onPress={() => open(columnSheet(store.id, field))} style={[styles.head, isName ? styles.nameHead : { width: widthOf(field) }, { height: HEAD * scale }]}>
      <Txt variant="secondary" color={colors.secondary} numberOfLines={1} style={styles.shrink}>
        {field.name}
      </Txt>
      {sort?.field_id === field.id && <Arrow size={14} color={colors.secondary} />}
    </Press>
  );

  return (
    <View>
      <Card style={styles.card}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.wide}>
          <View style={[styles.right, { minWidth: width }]}>
            <View style={styles.line}>
              {columns.map((field) => head(field, false))}
              <Press accessibilityLabel="Nowa kolumna" onPress={() => open(columnSheet(store.id, null))} style={[styles.newColumn, { height: HEAD * scale }]}>
                <Plus size={18} color={colors.secondary} />
              </Press>
            </View>
            {lines.map((line) => {
              const height = heightOf(line);
              if (line.kind === "row") {
                return (
                  // The name on the left is the button for screen readers
                  <Pressable key={line.key} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden onPress={() => onOpen(line.row.id)} style={[styles.line, styles.border, { height }]}>
                    {columns.map((field) => (
                      <View key={field.id} style={[styles.cell, { width: widthOf(field) }]}>
                        {field.type === "checkbox" ? <Box isOn={normalizeValue(field, line.row.values[field.id]) === true} /> : <Cell row={line.row} field={field} rows={rows} place="table" />}
                      </View>
                    ))}
                  </Pressable>
                );
              }
              if (line.kind === "sum") {
                const sum = sums.get(line.key);
                return (
                  sum && (
                    <View key={line.key} style={[styles.line, styles.border, { height }]}>
                      {columns.map((field, i) => (
                        <View key={field.id} style={[styles.cell, { width: widthOf(field) }]}>
                          {sum.cells[i] && sum.cells[i].text !== "—" && <Txt color={colors.secondary} style={styles.sum}>{`${sum.cells[i].label === "średnia" ? "śr. " : ""}${sum.cells[i].text}`}</Txt>}
                        </View>
                      ))}
                    </View>
                  )
                );
              }
              return <View key={line.key} style={[styles.border, { height }]} />;
            })}
          </View>
        </ScrollView>
        <View pointerEvents="box-none" style={styles.left}>
          {name && head(name, true)}
          {lines.map((line) => {
            const height = heightOf(line);
            if (line.kind === "group") {
              const { group } = line;
              return (
                <View key={line.key} style={styles.groupPlace}>
                  <View style={styles.edge} />
                  <Press accessibilityLabel={`${group.open ? "Zwiń" : "Rozwiń"} grupę: ${group.label}`} accessibilityState={{ expanded: group.open }} onPress={() => toggleGroup(group.key)} style={[styles.group, { height }]}>
                    <GroupName isOpen={group.open} label={group.label} option={group.option} count={group.nodes.length} />
                  </Press>
                </View>
              );
            }
            if (line.kind === "sum") {
              const sum = sums.get(line.key);
              return (
                sum && (
                  <View key={line.key} style={[styles.name, styles.sumName, { height }]}>
                    <View style={styles.edge} />
                    <Txt color={colors.secondary} style={styles.sum}>
                      {sum.title}
                    </Txt>
                  </View>
                )
              );
            }
            if (line.kind === "add") {
              return (
                <View key={line.key} style={styles.name}>
                  <View style={styles.edge} />
                  <Press accessibilityLabel={`Nowy wiersz w grupie: ${line.group.label}`} onPress={() => onAdd({ [view.grouped!.field.id]: line.group.value })} style={[styles.addRow, { height }]}>
                    <Txt color={colors.link} style={styles.medium}>
                      Nowy wiersz
                    </Txt>
                  </Press>
                </View>
              );
            }
            const { row, isChild, fold } = line;
            const title = rowTitle(row, fields);
            return (
              <View key={line.key} style={[styles.name, { height }]}>
                <View style={styles.edge} />
                {picked ? (
                  <View style={styles.pick}>
                    <CheckMark isOn={isRowSelected(row, picked)} />
                  </View>
                ) : (
                  fold && (
                    <Press accessibilityLabel={`${fold.isOpen ? "Zwiń" : "Rozwiń"}: ${title}`} accessibilityState={{ expanded: fold.isOpen }} onPress={() => toggleRow(row.id)} style={[styles.fold, { height }]}>
                      <Turn isOpen={fold.isOpen} />
                    </Press>
                  )
                )}
                <Press accessibilityLabel={title} accessibilityRole={picked ? "checkbox" : "button"} accessibilityState={picked ? { checked: isRowSelected(row, picked) } : undefined} onPress={() => onOpen(row.id)} containerStyle={styles.grow} style={[styles.title, { height, paddingLeft: picked || fold ? 0 : isChild ? 36 : 16 }]}>
                  <Txt numberOfLines={2} style={styles.titleText}>
                    {title}
                  </Txt>
                </Press>
              </View>
            );
          })}
        </View>
      </Card>
      <ShowMore left={all.length - shown} onPress={() => setShown(shown + PART)} />
    </View>
  );
}

export const Box = ({ isOn }: { isOn: boolean }) => <View style={[styles.box, isOn && styles.boxOn]}>{isOn && <Check size={15} color="#ffffff" strokeWidth={3} />}</View>;

export const GroupName = ({ isOpen, label, option, count }: { isOpen: boolean; label: string; option: React.ComponentProps<typeof Pill>["option"]; count: number }) => (
  <>
    <Turn isOpen={isOpen} />
    <Pill label={label} option={option} />
    <Txt variant="secondary" color={colors.secondary}>
      {count}
    </Txt>
  </>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  medium: { fontFamily: fonts.medium },
  card: { borderRadius: 22, overflow: "hidden" },
  wide: { flexGrow: 1, paddingLeft: NAME },
  right: { flexGrow: 1 },
  left: { position: "absolute", top: 0, left: 0, right: 0 },
  line: { flexDirection: "row", alignItems: "center" },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  edge: { position: "absolute", top: 0, left: 16, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.line, zIndex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12 },
  nameHead: { width: NAME, paddingLeft: 16, backgroundColor: colors.card, borderRightWidth: 1, borderRightColor: "#ececeb" },
  newColumn: { width: HEAD, alignItems: "center", justifyContent: "center" },
  cell: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  sum: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  name: { width: NAME, flexDirection: "row", alignItems: "center", backgroundColor: colors.card, borderRightWidth: 1, borderRightColor: "#ececeb" },
  sumName: { paddingLeft: 16 },
  groupPlace: { backgroundColor: colors.card },
  group: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  addRow: { justifyContent: "center", paddingLeft: 16 },
  fold: { width: 44, marginRight: -8, alignItems: "center", justifyContent: "center" },
  pick: { width: 48, alignItems: "center" },
  title: { justifyContent: "center", paddingRight: 10 },
  titleText: { fontFamily: fonts.medium, lineHeight: 20 },
  box: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.75, borderColor: colors.outline, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.green, borderColor: colors.green },
});
