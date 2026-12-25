import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { boardField, boardLanes, type PageField, type PageRow, rowTitle, visibleFields } from "@/features/pages/page-model";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts, GUTTER } from "~/theme";

import { Cell, isEmpty, Pill } from "./cell";
import { PART, ShowMore, type ViewProps } from "./database";

const COLUMN = 290;

export function BoardView({ store, view, onOpen, onAdd }: ViewProps) {
  const [shown, setShown] = useState(PART);
  const { fields, settings } = store;
  const column = boardField(fields, settings)!;
  const lanes = boardLanes(column, view.tree);
  const longest = Math.max(...lanes.map(({ rows }) => rows.length));
  return (
    <>
      <ScrollView horizontal accessibilityLabel="Tablica" showsHorizontalScrollIndicator={false} snapToInterval={COLUMN + 12} decelerationRate="fast" style={styles.board} contentContainerStyle={styles.lanes}>
        {lanes.map((lane) => (
          <View key={lane.id} style={styles.lane}>
            <View style={styles.head}>
              <Pill label={lane.label} option={lane.option} />
              <Txt variant="secondary" color={colors.secondary}>
                {lane.rows.length}
              </Txt>
            </View>
            {lane.rows.slice(0, shown).map((row) => (
              <Press key={row.id} accessibilityLabel={rowTitle(row, fields)} onPress={() => onOpen(row.id)} style={styles.card}>
                <Txt style={styles.name}>{rowTitle(row, fields)}</Txt>
                <Props row={row} fields={propsOf(row, visibleFields(fields, settings), store.rows, column.id).slice(0, 3)} rows={store.rows} />
              </Press>
            ))}
            <Press accessibilityLabel={`Nowy wiersz: ${lane.option ? lane.label : lane.label.toLowerCase()}`} onPress={() => onAdd({ [column.id]: lane.id || null })} style={styles.add}>
              <Txt color={colors.link} style={styles.medium}>
                Nowy wiersz
              </Txt>
            </Press>
          </View>
        ))}
      </ScrollView>
      <ShowMore left={longest - shown} onPress={() => setShown(shown + PART)} />
    </>
  );
}

// Columns worth a place under a name
export const propsOf = (row: PageRow, fields: PageField[], rows: PageRow[], skip?: string) =>
  fields.filter((field) => !field.isTitle && field.id !== skip && field.type !== "checkbox" && !isEmpty(row, field, rows) && !(field.type === "rating" && !row.values[field.id]));

export const Props = ({ row, fields, rows }: { row: PageRow; fields: PageField[]; rows: PageRow[] }) =>
  fields.length > 0 && (
    <View style={styles.props}>
      {fields.map((field) => (
        <View key={field.id} style={styles.prop}>
          <Cell row={row} field={field} rows={rows} place="props" />
        </View>
      ))}
    </View>
  );

const styles = StyleSheet.create({
  medium: { fontFamily: fonts.medium },
  board: { marginHorizontal: -GUTTER, flexGrow: 0 },
  lanes: { paddingHorizontal: GUTTER, gap: 12 },
  lane: { width: COLUMN, gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 4, paddingHorizontal: 4, paddingBottom: 2 },
  card: { minHeight: 56, borderRadius: 18, paddingTop: 13, paddingHorizontal: 16, paddingBottom: 14, backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.07)" },
  name: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  props: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 6, paddingTop: 8 },
  prop: { maxWidth: 240 },
  add: { height: 48, justifyContent: "center", paddingHorizontal: 16 },
});
