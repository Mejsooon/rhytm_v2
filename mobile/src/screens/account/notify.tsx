// Asks once after the setup or signing in, before the system does, because the system asks only once
import { useState } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { finishGreeting } from "~/auth/session";
import { Button } from "~/components/button";
import { BannerContent } from "~/push/banner";
import { askForPush } from "~/push/register";
import { bottomEdge, colors, GUTTER, topEdge } from "~/theme";

import { Figure } from "./landscape";
import { Head, TextButton } from "./parts";

const PICTURE = 366;

export function Notify() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [isBusy, setBusy] = useState(false);

  async function turnOn() {
    setBusy(true);
    // Whatever the answer, the app opens. Without the internet the phone is saved when it comes back.
    await askForPush();
    finishGreeting();
  }

  return (
    <View style={styles.screen}>
      <View style={styles.picture} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Image source={require("../../../assets/account/sunrise-3.png")} fadeDuration={0} style={[styles.sky, { height: (width * 552) / 402 }]} />
        <View style={styles.figure}>
          <Figure pose="wave" size={1.5} raised={94} />
        </View>
        <View style={[styles.example, { top: Math.max(132, topEdge(insets.top) + 20) }]}>
          <BannerContent title="Za 5 min: Praca albo zajęcia" body="09:00–13:00" />
        </View>
      </View>
      <View style={styles.text}>
        <Head title="Przypominać Ci o planie?">Damy znać przed blokiem i w porze nawyku. Inne przypomnienia, godziny i ciszę nocną ustawisz w Ustawieniach.</Head>
      </View>
      <View style={[styles.buttons, { paddingBottom: bottomEdge(insets.bottom, 34) }]}>
        <Button label="Włącz przypomnienia" isLarge disabled={isBusy} onPress={() => void turnOn()} />
        <TextButton label="Nie teraz" disabled={isBusy} onPress={() => finishGreeting()} style={styles.later} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  picture: { height: PICTURE, overflow: "hidden" },
  sky: { position: "absolute", left: 0, bottom: -40, width: "100%" },
  figure: { position: "absolute", left: 60, top: PICTURE },
  example: { position: "absolute", left: GUTTER, right: GUTTER, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 70, borderRadius: 24, paddingVertical: 13, paddingHorizontal: 14, backgroundColor: "rgba(255,255,255,0.86)" },
  text: { flex: 1, paddingTop: 24, paddingHorizontal: 20 },
  buttons: { gap: 4, paddingHorizontal: GUTTER },
  later: { alignSelf: "center" },
});
