import Moon from "lucide-react-native/icons/moon";
import Sun from "lucide-react-native/icons/sun";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import Svg, { Circle, Path, Text as SvgText } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import { formatDuration } from "@/features/habits/text";
import { hoursText } from "@/features/travel/model";

import { Txt } from "~/components/text";
import { type Clock, clockText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { DIAL, dialMin, dialPoint, type Grab, grabAt, LAST, RING, type Times, turned } from "./night-model";

const at = (min: number, radius: number) => dialPoint(min, radius).map((n) => n.toFixed(1)).join(" ");
const HOURS = Array.from({ length: 24 }, (_, hour) => `M${at(hour * 60, 80)}L${at(hour * 60, hour % 6 ? 77 : 74)}`).join("");
const LABELS = [0, 6, 12, 18].map((hour) => ({ hour, place: dialPoint(hour * 60, 62) }));

export function Dial({ times, goalMin, clock, onChange }: { times: Times; goalMin: number; clock: Clock; onChange: (times: Times) => void }) {
  const { from, to } = times;
  const length = (to - from + 1440) % 1440;
  const start = useSharedValue<{ grab: Grab; min: number; times: Times } | null>(null);
  const last = useSharedValue(times);
  const turn = Gesture.Pan()
    .withTestId("dial")
    .minDistance(0)
    // With two the place would be halfway between the fingers
    .maxPointers(1)
    .onTouchesDown((e, state) => {
      "worklet";
      const touch = e.allTouches[0];
      // Beside the night the finger scrolls the sheet
      if (!start.get() && !grabAt(touch.x, touch.y, { from, to })) state.fail();
    })
    .onBegin(({ x, y }) => {
      "worklet";
      const grab = grabAt(x, y, { from, to });
      start.set(grab && { grab, min: dialMin(x, y), times: { from, to } });
      last.set({ from, to });
    })
    .onUpdate(({ x, y }) => {
      "worklet";
      const origin = start.get();
      const next = origin && turned(origin.times, origin.grab, dialMin(x, y) - origin.min);
      if (!next || (next.from === last.get().from && next.to === last.get().to)) return;
      last.set(next);
      scheduleOnRN(onChange, next);
    })
    .onFinalize(() => {
      "worklet";
      start.set(null);
    });

  const marks: string[] = [];
  for (let min = 45; min < length - 40; min += 20) marks.push(`M${at(from + min, 102)}L${at(from + min, 114)}`);
  const step = (grab: Grab, by: number) => {
    const next = turned(times, grab, by);
    if (next) onChange(next);
  };
  return (
    <GestureDetector gesture={turn}>
      <View style={styles.dial} collapsable={false}>
        <Svg width={DIAL} height={DIAL} viewBox={`0 0 ${DIAL} ${DIAL}`} style={StyleSheet.absoluteFill}>
          <Circle cx={DIAL / 2} cy={DIAL / 2} r={RING} fill="none" stroke="#ececeb" strokeWidth={44} />
          <Path d={HOURS} stroke="#c4c4c8" strokeWidth={1.5} fill="none" />
          {length > 0 && <Path d={`M${at(from, RING)}A${RING} ${RING} 0 ${length > 720 ? 1 : 0} 1 ${at(to, RING)}`} fill="none" stroke={LAST} strokeWidth={44} strokeLinecap="round" />}
          {marks.length > 0 && <Path d={marks.join("")} stroke="rgba(255,255,255,0.34)" strokeWidth={2} strokeLinecap="round" fill="none" />}
          {LABELS.map(({ hour, place: [x, y] }) => (
            <SvgText key={hour} x={x} y={y + 4.5} textAnchor="middle" fontSize={13} fontFamily={fonts.regular} fill={colors.secondary}>
              {hour}
            </SvgText>
          ))}
        </Svg>
        <View style={styles.middle} pointerEvents="none">
          <Txt style={styles.length}>{`${formatDuration(length)} h`}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {length === 0 ? "ta sama godzina" : length >= goalMin ? "cel osiągnięty" : `${hoursText(goalMin - length)} do celu`}
          </Txt>
        </View>
        <Knob label="Zaśnięcie" Icon={Moon} min={from} clock={clock} onStep={(by) => step("from", by)} />
        <Knob label="Pobudka" Icon={Sun} min={to} clock={clock} onStep={(by) => step("to", by)} />
      </View>
    </GestureDetector>
  );
}

function Knob({ label, Icon, min, clock, onStep }: { label: string; Icon: typeof Moon; min: number; clock: Clock; onStep: (by: number) => void }) {
  const [left, top] = dialPoint(min, RING);
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: clockText(min, clock) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === "increment" ? 5 : -5)}
      style={[styles.knob, { left: left - 22, top: top - 22 }]}
    >
      <View style={styles.face}>
        <Icon size={18} color={LAST} strokeWidth={2.25} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dial: { width: DIAL, height: DIAL, alignSelf: "center" },
  middle: { position: "absolute", left: 60, right: 60, top: 100, alignItems: "center" },
  length: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 38, letterSpacing: -1.2, fontVariant: ["tabular-nums"] },
  knob: { position: "absolute", width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  face: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 6px rgba(0,0,0,0.25)" },
});
