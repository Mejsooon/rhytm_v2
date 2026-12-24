import { Image, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, SlideInUp, SlideOutUp, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts, topEdge } from "~/theme";

type Text = { title: string; body: string };

// Pushed up it goes away
export function Banner({ title, body, onOpen, onClose }: Text & { onOpen: () => void; onClose: () => void }) {
  const top = topEdge(useSafeAreaInsets().top);
  const offset = useSharedValue(0);
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  const drag = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onUpdate((e) => offset.set(e.translationY < 0 ? e.translationY : e.translationY / 6))
    .onEnd((e) => {
      if (e.translationY < -24 || e.velocityY < -400) scheduleOnRN(onClose);
      else offset.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: e.velocityY }));
    });
  return (
    <Animated.View entering={SlideInUp.duration(420).easing(Easing.bezier(0.32, 0.72, 0, 1))} exiting={SlideOutUp.duration(250)} style={[styles.place, { top }]}>
      <GestureDetector gesture={drag}>
        <Animated.View style={moved}>
          <Press accessibilityRole="alert" accessibilityLabel={`${title}, ${body}`} onPress={onOpen} style={styles.banner}>
            <BannerContent title={title} body={body} />
          </Press>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

export function BannerContent({ title, body }: Text) {
  return (
    <>
      <Image source={require("../../assets/icon.png")} accessible={false} style={styles.icon} />
      <View style={styles.text}>
        <Txt style={styles.title}>{title}</Txt>
        <Txt color={colors.tabLabel} style={styles.body}>
          {body}
        </Txt>
      </View>
      <Txt color="#52525b" style={styles.when}>
        teraz
      </Txt>
    </>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute", left: 10, right: 10, zIndex: 20 },
  banner: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 70, borderRadius: 24, paddingVertical: 13, paddingHorizontal: 14, backgroundColor: "rgba(250,250,250,0.96)", boxShadow: "0 0 0 0.5px rgba(0,0,0,0.05), 0 6px 22px rgba(16,24,48,0.16)" },
  icon: { width: 40, height: 40, borderRadius: 10 },
  text: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21 },
  body: { fontSize: 15, lineHeight: 20 },
  when: { fontSize: 13, lineHeight: 21, alignSelf: "flex-start" },
});
