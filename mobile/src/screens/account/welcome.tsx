import { LinearGradient } from "expo-linear-gradient";
import Mail from "lucide-react-native/icons/mail";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { G, Path } from "react-native-svg";

import { SUN, WORDMARK } from "@/components/brand/logo-paths";

import { Txt } from "~/components/text";
import { bottomEdge, colors, topEdge } from "~/theme";

import { Figure, Sunrise } from "./landscape";
import { BigButton, LegalLink, Switcher } from "./parts";
import { SocialButtons } from "./social";

export function Welcome({ onRegister, onLogin }: { onRegister: () => void; onLogin: () => void }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const bottom = Math.max(34, bottomEdge(insets.bottom));
  const top = height - 388 - bottom;
  return (
    <View style={styles.screen}>
      <Sunrise height={top + 100} />
      <LinearGradient colors={["rgba(18,22,66,0.78)", "rgba(18,22,66,0.5)", "rgba(18,22,66,0)"]} locations={[0, 0.55, 1]} style={styles.shade} />
      <Svg width={208} height={56} viewBox="0 -4 3684 988" style={[styles.logo, { top: topEdge(insets.top) + 17 }]} accessibilityLabel="rhytm" accessibilityRole="image">
        <G transform="scale(40.8333)">
          {SUN.map(([color, d]) => (
            <Path key={color} d={d} fill={color} />
          ))}
        </G>
        <Path d={WORDMARK} transform="translate(1170 769)" fill="#ffffff" />
      </Svg>
      <View style={[styles.figure, { top }]}>
        <Figure pose="wave" size={1.5} raised={103} />
      </View>
      <ScrollView style={[styles.panel, { top }]} contentContainerStyle={styles.content} alwaysBounceVertical={false}>
        <Txt variant="title" accessibilityRole="header">
          Zacznij nowy dzień
        </Txt>
        <Txt color={colors.closeIcon} style={styles.lead}>
          Plan, trening, sen i pieniądze w jednym miejscu.
        </Txt>
        <View style={styles.buttons}>
          <SocialButtons isWide />
          <BigButton label="Załóż konto e-mailem" kind="outline" onPress={onRegister} style={{ minHeight: 54 }} icon={<Mail size={20} color={colors.text} strokeWidth={1.9} />} />
        </View>
        <Switcher question="Masz już konto?" label="Zaloguj się" onPress={onLogin} />
        <Txt variant="caption" color={colors.secondary} style={styles.legal}>
          Kontynuując, akceptujesz <LegalLink to="regulamin" />.{"\n"}Co robimy z danymi, opisuje <LegalLink to="prywatnosc" />.
        </Txt>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sheet, overflow: "hidden" },
  shade: { position: "absolute", top: 0, left: 0, right: 0, height: 260 },
  logo: { position: "absolute", alignSelf: "center" },
  figure: { position: "absolute", left: 64 },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.sheet, borderTopLeftRadius: 34, borderTopRightRadius: 34 },
  content: { paddingTop: 23, paddingHorizontal: 20, paddingBottom: 16 },
  lead: { paddingTop: 4 },
  buttons: { gap: 10, paddingTop: 20, paddingBottom: 6 },
  legal: { textAlign: "center" },
});
