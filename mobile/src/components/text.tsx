import { StyleSheet, Text, type TextProps } from "react-native";

import { colors, fonts } from "~/theme";

export type TextVariant = keyof typeof styles;

export function Txt({ variant = "body", color = colors.text, style, ...props }: TextProps & { variant?: TextVariant; color?: string }) {
  return <Text {...props} style={[styles[variant], { color }, style]} />;
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 41, letterSpacing: -0.95 },
  screenTitle: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.84 },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.48 },
  heading: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, letterSpacing: -0.18 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, letterSpacing: -0.18 },
  secondary: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, letterSpacing: -0.08 },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  mono: { fontFamily: fonts.mono, fontSize: 14, lineHeight: 19, letterSpacing: -0.28 },
});
