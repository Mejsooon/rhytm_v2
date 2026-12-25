import { Platform } from "react-native";

export const colors = {
  background: "#f4f4f3",
  card: "#ffffff",
  sheet: "#fafaf9",
  text: "#18181b",
  secondary: "#5f5f67",
  titleMuted: "#7a7a82",
  tabLabel: "#3f3f46",
  line: "#dededf",
  quiet: "#efefee",
  close: "#ececeb",
  closeIcon: "#4b4b52",
  grabber: "#c9c9cc",
  green: "#3f7350",
  greenDark: "#2f5239",
  greenOnDark: "#b9d8c2",
  shade: "rgba(24,24,27,0.32)",
  toast: "rgba(24,24,27,0.9)",
  tabActive: "rgba(24,24,27,0.075)",
  warning: "#fbf1e6",
  warningText: "#7a3a06",
  good: "#e3eee6",
  link: "#2f5239",
  done: "#73737b",
  outline: "#a5a5ab",
  chevron: "#8b8b92",
  now: "#b54708",
  orangeText: "#9a4a08",
  danger: "#b42318",
  trip: "#235a61",
  track: "#ededec",
} as const;

export const radius = { card: 24, sheet: 38, tabBar: 32, tab: 28, toast: 26, button: 25 } as const;

// Side margin of every screen
export const GUTTER = 16;

export const shadow = {
  card: "0 0 0 0.5px rgba(24,24,27,0.05), 0 1px 2px rgba(24,24,27,0.04)",
  glass: "0 0 0 0.5px rgba(0,0,0,0.05), 0 8px 28px rgba(24,24,27,0.12)",
  sheet: "0 20px 60px rgba(0,0,0,0.25)",
} as const;

// Android picks a weight by the family name, not by fontWeight
export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  mono: "GeistMono_400Regular",
  monoStrong: "GeistMono_600SemiBold",
} as const;

export const TAB_BAR_HEIGHT = 64;

// The bar stands 24 above the edge, beside the home indicator. Android with buttons needs the whole inset below it.
export function bottomEdge(inset: number, gap = 24): number {
  return Platform.OS === "android" && inset > 30 ? inset + 8 : gap;
}

// Row of round buttons at the top of a screen: just under the notch, or under a plain status bar
export function topEdge(inset: number): number {
  return inset > 40 ? inset - 4 : inset + 8;
}
