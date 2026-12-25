import { useEffect, useState } from "react";
import { Image, type ImageSourcePropType, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { cubicBezier, useReducedMotion } from "react-native-reanimated";

import { motion } from "~/utils/motion";

export type Pose = "watch" | "cover" | "peek" | "sleep" | "sad" | "wave";
// progress: 0 = night, 0.5 = dawn, 1 = day, as on the web
export type Scene = { progress: number; pose: Pose; wrong?: boolean };

const SKIES = [
  require("../../../assets/account/sky-0.png"),
  require("../../../assets/account/sky-1.png"),
  require("../../../assets/account/sky-2.png"),
  require("../../../assets/account/sky-3.png"),
  require("../../../assets/account/sky-4.png"),
  require("../../../assets/account/sky-5.png"),
  require("../../../assets/account/sky-6.png"),
  require("../../../assets/account/sky-7.png"),
  require("../../../assets/account/sky-8.png"),
  require("../../../assets/account/sky-9.png"),
  require("../../../assets/account/sky-10.png"),
] as ImageSourcePropType[];
const SUNRISE = [
  require("../../../assets/account/sunrise-0.png"),
  require("../../../assets/account/sunrise-1.png"),
  require("../../../assets/account/sunrise-2.png"),
  require("../../../assets/account/sunrise-3.png"),
] as ImageSourcePropType[];

// All frames are mounted, so a change never blinks while a picture loads
function Frames({ frames, current, height }: { frames: ImageSourcePropType[]; current: number; height: number }) {
  return frames.map((source, i) => (
    <Image key={i} source={source} fadeDuration={0} resizeMode="cover" accessible={false} style={[styles.frame, { height, opacity: i === current ? 1 : 0 }]} />
  ));
}

// The sun goes to its place one frame at a time
export function Sky({ progress }: { progress: number }) {
  const goal = Math.round(Math.min(1, Math.max(0, progress)) * (SKIES.length - 1));
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [frame, setFrame] = useState(goal);
  if (reduced && frame !== goal) setFrame(goal);
  useEffect(() => {
    if (frame === goal) return;
    const timer = setTimeout(() => setFrame(frame + Math.sign(goal - frame)), 70);
    return () => clearTimeout(timer);
  }, [frame, goal]);
  return <Frames frames={SKIES} current={frame} height={(width * 260) / 402} />;
}

export function Sunrise({ height }: { height: number }) {
  const reduced = useReducedMotion();
  const [frame, setFrame] = useState(reduced ? SUNRISE.length - 1 : 0);
  useEffect(() => {
    if (frame === SUNRISE.length - 1) return;
    const timer = setTimeout(() => setFrame(frame + 1), frame === 0 ? 850 : 500);
    return () => clearTimeout(timer);
  }, [frame]);
  return <Frames frames={SUNRISE} current={frame} height={height} />;
}

// Frame of the picture and how much of the figure stands above the panel
const POSES: Record<Pose, [frame: number, height: number]> = { watch: [0, 60], cover: [1, 50], sleep: [1, 46], sad: [2, 52], wave: [3, 76], peek: [5, 62] };
const CLOSED = 1;
const WAVE = [3, 4];

function useFrame(pose: Pose): number {
  const reduced = useReducedMotion();
  const [other, setOther] = useState(false);
  const isStill = reduced || pose === "sleep" || pose === "cover";
  useEffect(() => {
    if (isStill) return;
    // Waving changes the hand evenly, otherwise the figure blinks for a moment
    const [open, closed] = pose === "wave" ? [280, 280] : [4150, 150];
    let timer: ReturnType<typeof setTimeout>;
    const step = (next: boolean) => {
      timer = setTimeout(() => {
        setOther(next);
        step(!next);
      }, next ? open : closed);
    };
    step(true);
    return () => {
      clearTimeout(timer);
      setOther(false);
    };
  }, [pose, isStill]);
  const base = POSES[pose][0];
  if (!other || isStill) return base;
  return pose === "wave" ? WAVE[1] : CLOSED;
}

// `size` 1 = 88 wide. `bottom` of the parent is the edge of the panel, behind which the figure stands.
export function Figure({ pose, size = 1, raised, isJumping = false, isShaking = false }: { pose: Pose; size?: number; raised?: number; isJumping?: boolean; isShaking?: boolean }) {
  const frame = useFrame(pose);
  const reduced = useReducedMotion();
  const height = raised ?? POSES[pose][1];
  return (
    <Animated.View style={[reduced ? null : isJumping ? jump : isShaking ? shake : null]}>
      <Animated.View style={[rise, { width: 88 * size, height: 92 * size, transform: [{ translateY: -height }] }]}>
        <View style={styles.clip}>
          <Image source={require("../../../assets/account/figure.png")} fadeDuration={0} accessible={false} style={{ width: 528 * size, height: 92 * size, marginLeft: -88 * size * frame }} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const rise = motion({ transitionProperty: "transform", transitionDuration: "500ms", transitionTimingFunction: cubicBezier(0.32, 0.72, 0, 1) });
export const shake = motion({
  animationName: { "20%": { transform: [{ translateX: -7 }] }, "40%": { transform: [{ translateX: 6 }] }, "60%": { transform: [{ translateX: -4 }] }, "80%": { transform: [{ translateX: 3 }] } },
  animationDuration: "420ms",
});
const jump = motion({ animationName: { "50%": { transform: [{ translateY: -22 }] } }, animationDuration: "620ms", animationIterationCount: 3, animationTimingFunction: cubicBezier(0.3, 0, 0.4, 1) });

const styles = StyleSheet.create({
  frame: { position: "absolute", top: 0, left: 0, width: "100%" },
  clip: { flex: 1, overflow: "hidden" },
});
