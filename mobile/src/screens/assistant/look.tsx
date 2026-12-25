import type { LucideIcon } from "lucide-react-native";
import BookOpen from "lucide-react-native/icons/book-open";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Folder from "lucide-react-native/icons/folder";
import Footprints from "lucide-react-native/icons/footprints";
import ListChecks from "lucide-react-native/icons/list-checks";
import MessageCircle from "lucide-react-native/icons/message-circle";
import Moon from "lucide-react-native/icons/moon";
import Plane from "lucide-react-native/icons/plane";
import Utensils from "lucide-react-native/icons/utensils";
import Wallet from "lucide-react-native/icons/wallet";
import { StyleSheet, View } from "react-native";

import type { SourceKey } from "@/features/assistant/sources";

import { Txt } from "~/components/text";
import { colors } from "~/theme";

type Look = { Icon: LucideIcon; background: string; color: string };
export const SOURCE_LOOKS: Record<SourceKey, Look> = {
  calendar: { Icon: CalendarDays, background: "#eef2fd", color: "#2643a8" },
  projects: { Icon: Folder, background: "#ecf5ee", color: "#2f5239" },
  sport: { Icon: Footprints, background: "#fff1e8", color: "#9a3412" },
  sleep: { Icon: Moon, background: "#f3effe", color: "#5b21b6" },
  habits: { Icon: ListChecks, background: "#e6f4f7", color: "#0e5f73" },
  money: { Icon: Wallet, background: "#fdf4d7", color: "#7a5a06" },
  learn: { Icon: BookOpen, background: "#e8edfb", color: "#2b437f" },
  travel: { Icon: Plane, background: "#fbeaf2", color: "#8f1d50" },
  food: { Icon: Utensils, background: "#eff6e2", color: "#3f6212" },
};
export const PLAIN_LOOK: Look = { Icon: MessageCircle, background: colors.quiet, color: "#3f3f46" };

export const Tile = ({ look: { Icon, background, color } }: { look: Look }) => (
  <View style={[styles.tile, { backgroundColor: background }]}>
    <Icon size={20} color={color} />
  </View>
);

export const Bar = ({ part, isFull }: { part: number; isFull?: boolean }) => (
  <View style={styles.bar}>
    <View style={[styles.filled, { width: `${Math.min(100, Math.max(0, part * 100))}%` }, isFull && styles.full]} />
  </View>
);

export const Gray = ({ children, isLive }: { children: string; isLive?: boolean }) => (
  <Txt variant="secondary" color={colors.secondary} accessibilityLiveRegion={isLive ? "polite" : undefined} style={styles.gray}>
    {children}
  </Txt>
);

const styles = StyleSheet.create({
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.track, overflow: "hidden" },
  full: { backgroundColor: "#d97706" },
  filled: { height: 6, borderRadius: 3, backgroundColor: colors.green },
  gray: { paddingHorizontal: 4 },
});
