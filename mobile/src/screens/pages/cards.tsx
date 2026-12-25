import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { cellText, linkField, rowTitle, visibleFields } from "@/features/pages/page-model";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { Props, propsOf } from "./board";
import { isPill } from "./cell";
import { PART, ShowMore, type ViewProps } from "./database";

const TONES = [
  { background: "#e6ebf7", text: "#2643a8" },
  { background: "#fde6d6", text: "#b23a0a" },
  { background: "#e4eee7", text: "#2f5239" },
  { background: "#eee7f6", text: "#6b3fa0" },
  { background: "#e1ecf0", text: "#2f5f6a" },
  { background: "#fdf1d6", text: "#8a6408" },
];
// The same address or name always gets the same color
const toneOf = (text: string) => TONES[[...text].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TONES.length];

export function CardsView({ store, view, onOpen }: ViewProps) {
  const [shown, setShown] = useState(PART);
  const { fields, settings, rows } = store;
  const link = linkField(fields);
  const columns = visibleFields(fields, settings).filter((field) => isPill(field) || field.type === "rating");
  return (
    <>
      <View style={styles.grid}>
        {view.tree.nodes.slice(0, shown).map(({ row }) => {
          const title = rowTitle(row, fields);
          const address = link ? String(row.values[link.id] ?? "") : "";
          const tone = toneOf(address || title);
          return (
            <Press key={row.id} accessibilityLabel={title} onPress={() => onOpen(row.id)} containerStyle={styles.place} style={styles.card}>
              <View style={[styles.cover, { backgroundColor: tone.background }]}>
                <Txt color={tone.text} style={styles.initial}>
                  {[...title][0]}
                </Txt>
              </View>
              <View style={styles.text}>
                <Txt style={styles.name}>{title}</Txt>
                {address !== "" && (
                  <Txt variant="secondary" color={colors.secondary} numberOfLines={1}>
                    {cellText(address, link!)}
                  </Txt>
                )}
                <Props row={row} fields={propsOf(row, columns, rows).slice(0, 4)} rows={rows} />
              </View>
            </Press>
          );
        })}
      </View>
      <ShowMore left={view.tree.nodes.length - shown} onPress={() => setShown(shown + PART)} />
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  place: { flexBasis: "40%", flexGrow: 1, maxWidth: "50%" },
  card: { flex: 1, borderRadius: 20, overflow: "hidden", paddingBottom: 13, backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.07)" },
  cover: { height: 84, alignItems: "center", justifyContent: "center", marginBottom: 11 },
  initial: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36 },
  text: { paddingHorizontal: 13 },
  name: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
});
