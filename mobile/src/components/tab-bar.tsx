import type { LucideIcon } from "lucide-react-native";
import Calendar from "lucide-react-native/icons/calendar";
import House from "lucide-react-native/icons/house";
import LayoutGrid from "lucide-react-native/icons/layout-grid";
import ListChecks from "lucide-react-native/icons/list-checks";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { bottomEdge, colors, fonts, GUTTER, radius, TAB_BAR_HEIGHT } from "~/theme";

import { AssistantFace } from "./assistant-face";
import { Glass } from "./glass";
import { Press } from "./press";
import { Txt } from "./text";

export const TABS = [
  { name: "dzis", label: "Dziś", Icon: House },
  { name: "kalendarz", label: "Kalendarz", Icon: Calendar },
  { name: "nawyki", label: "Nawyki", Icon: ListChecks },
  { name: "moduly", label: "Moduły", Icon: LayoutGrid },
] as const satisfies readonly { name: string; label: string; Icon: LucideIcon }[];

export type TabName = (typeof TABS)[number]["name"];

export function TabBar({ active, onSelect, onAssistant }: { active: string; onSelect: (name: TabName) => void; onAssistant: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { bottom: bottomEdge(insets.bottom) }]} pointerEvents="box-none">
      <Glass radius={radius.tabBar} style={styles.tabs}>
        <View style={styles.row} accessibilityRole="tablist">
          {TABS.map(({ name, label, Icon }) => {
            const selected = name === active;
            const color = selected ? colors.greenDark : colors.tabLabel;
            return (
              <Press
                key={name}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={label}
                onPress={() => onSelect(name)}
                containerStyle={styles.cell}
                style={[styles.tab, selected && styles.selected]}
              >
                <Icon size={22} color={color} />
                <Txt variant="caption" color={color} numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.label, selected && styles.selectedLabel]}>
                  {label}
                </Txt>
              </Press>
            );
          })}
        </View>
      </Glass>
      <Press onPress={onAssistant} accessibilityLabel="Zapytaj asystenta">
        <Glass radius={radius.tabBar} style={styles.assistant}>
          <View>
            <AssistantFace />
          </View>
        </Glass>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", left: GUTTER, right: GUTTER, flexDirection: "row", gap: 10 },
  tabs: { flex: 1, height: TAB_BAR_HEIGHT },
  row: { flex: 1, flexDirection: "row", padding: 4 },
  cell: { flex: 1 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: radius.tab },
  selected: { backgroundColor: colors.tabActive },
  label: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  selectedLabel: { fontFamily: fonts.semibold },
  assistant: { width: TAB_BAR_HEIGHT, height: TAB_BAR_HEIGHT, alignItems: "center", justifyContent: "center" },
});
