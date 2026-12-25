import type { ViewStyle } from "react-native";

// CSS transitions and animations of Reanimated, whose types do not match the styles of its own views
export const motion = (style: object) => style as ViewStyle;
