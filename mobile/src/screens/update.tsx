import { Image, Linking, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "~/components/button";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { bottomEdge, colors, GUTTER } from "~/theme";

// shortcut: opens the App Store itself, put the app's own address here once it is listed
const STORE = Platform.OS === "ios" ? "itms-apps://apps.apple.com" : "https://play.google.com/store/apps/details?id=pl.rhytm.app";

// Instead of the whole app, when the server refuses its version
export function Update() {
  const insets = useSafeAreaInsets();
  const showToast = useToast();
  return (
    <View style={[styles.screen, { paddingBottom: bottomEdge(insets.bottom) }]}>
      <View style={styles.middle}>
        <Image source={require("../../assets/icon.png")} style={styles.icon} accessible={false} />
        <Txt variant="screenTitle" accessibilityRole="header" style={styles.center}>
          Zaktualizuj aplikację
        </Txt>
        <Txt color={colors.secondary} style={styles.center}>
          Ta wersja już nie działa. Twoje dane są bezpieczne, znajdziesz je w nowej.
        </Txt>
      </View>
      <Button label="Zaktualizuj" onPress={() => Linking.openURL(STORE).catch(() => showToast("Nie udało się otworzyć sklepu."))} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: GUTTER, backgroundColor: colors.background },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  icon: { width: 80, height: 80, borderRadius: 18, marginBottom: 16 },
  center: { textAlign: "center" },
});
