import { StyleSheet, View } from "react-native";

import type { TileKey } from "@/features/modules/model";

import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { LOOKS, shadeOf, TONES } from "./look";
import { labelOf, type Tile } from "./model";

export function ModuleIcon({ tileKey, size = 38 }: { tileKey: TileKey; size?: 30 | 38 }) {
  const { Icon, background, color } = LOOKS[tileKey];
  return (
    <View style={[styles.icon, { width: size, height: size, borderRadius: size === 30 ? 10 : 12, backgroundColor: background }]}>
      <Icon size={size === 30 ? 18 : 20} color={color} />
    </View>
  );
}

export const tileLabel = (tileKey: TileKey, { value, detail }: Tile) => `${labelOf(tileKey)}: ${value}, ${detail}`;

export function TileBody({ tileKey, tile }: { tileKey: TileKey; tile: Tile }) {
  return (
    <>
      <View style={styles.head}>
        <ModuleIcon tileKey={tileKey} size={30} />
        <Txt style={styles.name}>{labelOf(tileKey)}</Txt>
      </View>
      <View style={styles.chart}>
        <Chart tileKey={tileKey} tile={tile} />
      </View>
      <Txt numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.value}>
        {tile.value}
      </Txt>
      <Txt variant="secondary" color={tile.tone ? TONES[tile.tone] : colors.secondary} numberOfLines={2} style={tile.tone && styles.strong}>
        {tile.detail}
      </Txt>
    </>
  );
}

function Chart({ tileKey, tile }: { tileKey: TileKey; tile: Tile }) {
  if (tile.route) {
    const { shades } = LOOKS[tileKey];
    return (
      <>
        <View style={[styles.way, { borderColor: shades.light }]} />
        <View style={[styles.start, { backgroundColor: shades.main }]} />
        <View style={[styles.goal, { borderColor: shades.strong }]} />
      </>
    );
  }
  if (tile.days) {
    return (
      <View style={styles.days}>
        {tile.days.map((shade, i) => (
          <View key={i} style={[styles.day, { backgroundColor: shadeOf(tileKey, shade) }]} />
        ))}
      </View>
    );
  }
  const rows = tile.bars ?? [];
  const isThin = rows.length > 1;
  return rows.map((bars, row) =>
    bars.map(({ from, width, shade }, i) => (
      <View key={`${row}:${i}`} style={[styles.bar, isThin ? { top: row * 7, height: 4, borderRadius: 2 } : styles.thick, { left: `${from}%`, width: `${width}%`, backgroundColor: shadeOf(tileKey, shade) }]} />
    )),
  );
}

const styles = StyleSheet.create({
  icon: { alignItems: "center", justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 9 },
  name: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  chart: { height: 25, marginTop: 13, marginBottom: 9 },
  value: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.57, fontVariant: ["tabular-nums"] },
  strong: { fontFamily: fonts.semibold },
  days: { flexDirection: "row", gap: 3, height: 24 },
  day: { flex: 1, borderRadius: 6 },
  bar: { position: "absolute" },
  thick: { top: 7, height: 10, borderRadius: 5 },
  way: { position: "absolute", left: 5, right: 5, top: 11, borderTopWidth: 2, borderStyle: "dashed" },
  start: { position: "absolute", left: 0, top: 7, width: 10, height: 10, borderRadius: 5 },
  goal: { position: "absolute", right: 0, top: 5, width: 14, height: 14, borderRadius: 7, borderWidth: 4, backgroundColor: colors.card },
});
