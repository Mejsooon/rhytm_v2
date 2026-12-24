import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { OnboardingDraft } from "@/features/onboarding/model";

import { Button } from "~/components/button";
import { Txt } from "~/components/text";
import { bottomEdge, colors, GUTTER, topEdge } from "~/theme";

export type StepProps = { draft: OnboardingDraft; onChange: (next: OnboardingDraft) => void; isReady: boolean; isBusy: boolean; onNext: () => void };

// Where a step begins, under the row of buttons
export const useTopSpace = () => topEdge(useSafeAreaInsets().top) + 56;
export const useBottomSpace = () => bottomEdge(useSafeAreaInsets().bottom, 34);

export function Heading({ title, children }: { title: string; children: string }) {
  return (
    <View>
      <Txt accessibilityRole="header" style={styles.title}>
        {title}
      </Txt>
      <Txt color={colors.closeIcon} style={styles.lead}>
        {children}
      </Txt>
    </View>
  );
}

// "Dalej" over the faded end of the list, with what to know above it
export function Footer({ note, isStrong, isReady, isBusy, onNext }: Pick<StepProps, "isReady" | "isBusy" | "onNext"> & { note?: string; isStrong?: boolean }) {
  const bottom = useBottomSpace();
  return (
    <View style={[styles.footer, { paddingBottom: bottom }]} pointerEvents="box-none">
      <LinearGradient pointerEvents="none" colors={["rgba(244,244,243,0)", colors.background]} style={styles.fade} />
      <View style={styles.solid} pointerEvents="none" />
      {note && (
        <Txt accessibilityLiveRegion="polite" style={[styles.note, isStrong && styles.strong]}>
          {note}
        </Txt>
      )}
      <Button label="Dalej" isLarge disabled={!isReady || isBusy} onPress={onNext} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: "Inter_700Bold", fontSize: 32, lineHeight: 38, letterSpacing: -0.96 },
  lead: { paddingTop: 6 },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 26, paddingHorizontal: GUTTER },
  fade: { position: "absolute", left: 0, right: 0, top: 0, height: 24 },
  solid: { position: "absolute", left: 0, right: 0, top: 24, bottom: 0, backgroundColor: colors.background },
  note: { fontFamily: "Inter_500Medium", fontSize: 15, lineHeight: 20, paddingHorizontal: 4, paddingBottom: 12 },
  strong: { fontFamily: "Inter_600SemiBold", fontSize: 17, lineHeight: 23, letterSpacing: -0.26 },
});
