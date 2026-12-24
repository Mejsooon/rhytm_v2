import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { HABIT_ICONS } from "@/features/habits/icons";
import type { Habit, HabitColorKey, HabitIconKey } from "@/features/habits/model";

import { CheckMark } from "~/components/choices";
import { colors } from "~/theme";

export const HABIT_COLORS: Record<HabitColorKey, { label: string; background: string; text: string; dot: string }> = {
  szalwia: { label: "Szałwia", background: "#e4efe6", text: "#2f5239", dot: "#6b9a78" },
  oliwka: { label: "Oliwka", background: "#eaf1d9", text: "#4a5d1c", dot: "#8aa05a" },
  piasek: { label: "Piasek", background: "#efece6", text: "#5d5347", dot: "#b0a592" },
  grafit: { label: "Grafit", background: "#e9e9ea", text: "#3f3f46", dot: "#71717a" },
  lupek: { label: "Łupek", background: "#e2e8f7", text: "#2b437f", dot: "#7b93d6" },
};
// From nothing done to everything
export const LEVELS = ["#e9e9e8", "#cfe2d4", "#a3c8ad", "#6b9a78", "#3f7350"];

export const HabitDrawing = ({ icon, color, size }: { icon: HabitIconKey; color: string; size: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <Path d={HABIT_ICONS.find(({ key }) => key === icon)?.d ?? ""} />
  </Svg>
);

export function HabitTile({ habit, size = 38 }: { habit: Pick<Habit, "icon" | "color">; size?: 38 | 44 | 56 }) {
  const { background, text } = HABIT_COLORS[habit.color];
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: { 38: 12, 44: 14, 56: 18 }[size], backgroundColor: background }]}>
      <HabitDrawing icon={habit.icon} color={text} size={size === 56 ? 26 : size === 44 ? 22 : 20} />
    </View>
  );
}

const MARK = 30;
// `part`: how much of the goal is done, drawn as a piece of the circle
export function HabitMark({ isOn, part }: { isOn: boolean; part: number }) {
  const length = 2 * Math.PI * (MARK / 4);
  return (
    <View>
      {!isOn && part > 0 && (
        <Svg width={MARK} height={MARK} style={styles.part}>
          <Circle cx={MARK / 2} cy={MARK / 2} r={MARK / 4} fill="none" stroke="#a3c8ad" strokeWidth={MARK / 2 - 1} strokeDasharray={`${part * length} ${length}`} />
        </Svg>
      )}
      <CheckMark isOn={isOn} size={MARK} />
    </View>
  );
}

const RING = 2 * Math.PI * 17.5;
export function DayRing({ part, children }: { part: number; children: React.ReactNode }) {
  return (
    <View style={styles.ring}>
      <Svg width={40} height={40} style={[StyleSheet.absoluteFill, styles.turned]}>
        <Circle cx={20} cy={20} r={17.5} fill={part >= 1 ? colors.green : "none"} stroke="#e2e2e1" strokeWidth={3.5} />
        {part > 0 && <Circle cx={20} cy={20} r={17.5} fill="none" stroke={colors.green} strokeWidth={3.5} strokeLinecap="round" strokeDasharray={`${part * RING} ${RING}`} />}
      </Svg>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: "center", justifyContent: "center" },
  part: { position: "absolute", transform: [{ rotate: "-90deg" }] },
  turned: { transform: [{ rotate: "-90deg" }] },
  ring: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
});
