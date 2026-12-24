import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { createContext, useContext, useEffect, useState } from "react";
import { Keyboard, Platform, ScrollView, StyleSheet, View } from "react-native";
import Animated, { cubicBezier, FadeIn, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Glass } from "~/components/glass";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { bottomEdge, colors, fonts, GUTTER, topEdge } from "~/theme";
import { motion } from "~/utils/motion";

import { Figure, type Pose, type Scene, Sky } from "./landscape";

// The panel rises by this much while writing, and reaches this much below the screen, so nothing shows under it
const RISE = 84;
const BELOW = 120;

const SceneContext = createContext<(scene: Scene) => void>(() => {});

// Each step says how high the sun is and what the figure does
export function useScene(progress: number, pose: Pose, wrong = false) {
  const show = useContext(SceneContext);
  useEffect(() => show({ progress, pose, wrong }), [show, progress, pose, wrong]);
}

function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const [show, hide] = Platform.OS === "ios" ? (["keyboardWillShow", "keyboardWillHide"] as const) : (["keyboardDidShow", "keyboardDidHide"] as const);
    const subscriptions = [Keyboard.addListener(show, (event) => setHeight(event.endCoordinates.height)), Keyboard.addListener(hide, () => setHeight(0))];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return height;
}

type Props = { name: string; top?: number; onBack?: () => void; onSignOut?: () => void; isJoyful?: boolean; children: React.ReactNode };

// One landscape for all steps, so it goes on living while they change
export function AccountFrame({ name, top = 226, onBack, onSignOut, isJoyful = false, children }: Props) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keyboard = useKeyboardHeight();
  const [scene, setScene] = useState<Scene>({ progress: 1, pose: "wave" });
  const up = keyboard > 0;
  const bottom = up ? keyboard + BELOW - RISE + 10 : BELOW + Math.max(34, bottomEdge(insets.bottom));
  return (
    <View style={styles.screen}>
      <Animated.View style={[StyleSheet.absoluteFill, slide, { transform: [{ translateY: up ? -44 : 0 }] }]}>
        <Sky progress={scene.progress} />
      </Animated.View>
      <Animated.View style={[styles.figure, slide, { top, transform: [{ translateY: up ? -RISE : 0 }] }]}>
        <Figure pose={scene.pose} isJumping={isJoyful} isShaking={scene.wrong} />
      </Animated.View>
      <Animated.View style={[styles.panel, slide, { top, transform: [{ translateY: up ? -RISE : 0 }] }]}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: bottom }]}>
          <Animated.View key={name} entering={reduced ? FadeIn.duration(150) : undefined} style={[styles.step, !reduced && enter]}>
            <SceneContext value={setScene}>{children}</SceneContext>
          </Animated.View>
        </ScrollView>
      </Animated.View>
      <View style={[styles.nav, { top: topEdge(insets.top) }]}>
        {onBack ? (
          <Press onPress={onBack} accessibilityLabel="Wróć">
            <Glass radius={22} style={styles.round}>
              <View>
                <ChevronLeft size={22} color={colors.text} strokeWidth={2.25} />
              </View>
            </Glass>
          </Press>
        ) : (
          <View />
        )}
        {onSignOut && (
          <Press onPress={onSignOut}>
            <Glass radius={22} style={styles.pill}>
              <Txt style={styles.pillText}>Wyloguj się</Txt>
            </Glass>
          </Press>
        )}
      </View>
    </View>
  );
}

const CURVE = cubicBezier(0.32, 0.72, 0, 1);
const slide = motion({ transitionProperty: "transform", transitionDuration: "420ms", transitionTimingFunction: CURVE });
const enter = motion({ animationName: { from: { transform: [{ translateX: 36 }], opacity: 0 }, to: { transform: [{ translateX: 0 }], opacity: 1 } }, animationDuration: "360ms", animationTimingFunction: CURVE });

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sheet, overflow: "hidden" },
  figure: { position: "absolute", left: 92 },
  panel: { position: "absolute", left: 0, right: 0, bottom: -BELOW, backgroundColor: colors.sheet, borderTopLeftRadius: 34, borderTopRightRadius: 34, overflow: "hidden" },
  content: { flexGrow: 1, paddingTop: 28, paddingHorizontal: 20 },
  step: { flexGrow: 1 },
  nav: { position: "absolute", left: GUTTER, right: GUTTER, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  round: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pill: { height: 44, paddingHorizontal: 18, justifyContent: "center" },
  pillText: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
});
