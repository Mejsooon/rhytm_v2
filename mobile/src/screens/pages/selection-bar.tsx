import Ellipsis from "lucide-react-native/icons/ellipsis";
import X from "lucide-react-native/icons/x";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { rowsLabel } from "@/features/pages/rows-label";

import { Glass } from "~/components/glass";
import { useBottomBar } from "~/components/open-sheets";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { bottomEdge, colors, GUTTER } from "~/theme";

import { usePages } from "./provider";
import { pickedSheet, statusSheet, usePicked } from "./row-sheets";

// In place of the tabs while rows are being selected
export function SelectionBar({ databaseId }: { databaseId: string }) {
  const { open } = usePages();
  const insets = useSafeAreaInsets();
  const { store, ids, withinLimit, end } = usePicked(databaseId);
  useBottomBar(true);
  const hasStatus = store?.fields.some(({ type }) => type === "status");
  const isEmpty = ids.length === 0;
  return (
    <View pointerEvents="box-none" style={[styles.place, { bottom: bottomEdge(insets.bottom) }]}>
      <Glass isDense radius={28} style={styles.bar}>
        <Txt variant="bodyStrong" numberOfLines={1} accessibilityLiveRegion="polite" style={styles.count}>
          {ids.length ? rowsLabel(ids.length) : "Zaznacz wiersze"}
        </Txt>
        {hasStatus && (
          <Press disabled={isEmpty} onPress={() => open(statusSheet(databaseId, ids.length))} style={[styles.word, isEmpty && styles.off]}>
            <Txt variant="bodyStrong">Status</Txt>
          </Press>
        )}
        <Press
          disabled={isEmpty}
          onPress={withinLimit(() => {
            void store?.deleteRows(ids);
            end();
          })}
          style={[styles.word, isEmpty && styles.off]}
        >
          <Txt variant="bodyStrong" color={colors.danger}>
            Usuń
          </Txt>
        </Press>
        <Press accessibilityLabel="Więcej" disabled={isEmpty} onPress={() => open(pickedSheet(databaseId, ids.length))} style={[styles.button, isEmpty && styles.off]}>
          <Ellipsis size={20} color={colors.text} />
        </Press>
        <Press accessibilityLabel="Zakończ zaznaczanie" onPress={end} style={styles.button}>
          <X size={20} color={colors.text} />
        </Press>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute", left: GUTTER, right: GUTTER },
  bar: { height: 58, flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: 6 },
  count: { flex: 1, minWidth: 0 },
  word: { height: 44, justifyContent: "center", paddingHorizontal: 12 },
  off: { opacity: 0.35 },
  button: { width: 46, height: 44, alignItems: "center", justifyContent: "center" },
});
