import { useRouter } from "expo-router";
import X from "lucide-react-native/icons/x";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AssistantFace } from "~/components/assistant-face";
import { Glass } from "~/components/glass";
import { useCountedSheet } from "~/components/open-sheets";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, GUTTER, topEdge } from "~/theme";

export default function AssistantScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Covers the rest of the app like a sheet does, also our banner of a notification
  useCountedSheet(true);
  return (
    <View style={[styles.screen, { paddingTop: topEdge(insets.top) }]}>
      <Press onPress={() => (router.canGoBack() ? router.back() : router.replace("/dzis"))} accessibilityLabel="Zamknij" containerStyle={styles.closeCell}>
        <Glass radius={22} style={styles.close}>
          <View>
            <X size={20} color={colors.text} />
          </View>
        </Glass>
      </Press>
      <View style={styles.center}>
        <AssistantFace width={70} />
        <Txt variant="screenTitle" accessibilityRole="header" style={styles.title}>
          O czym chcesz pomyśleć?
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingHorizontal: GUTTER },
  closeCell: { alignSelf: "flex-end" },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  center: { alignItems: "center", paddingTop: 44, gap: 30 },
  title: { fontSize: 26, lineHeight: 32, letterSpacing: -0.68, textAlign: "center" },
});
