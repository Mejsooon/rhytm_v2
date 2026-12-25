import { type ReactNode, useId } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Svg, { Defs, Pattern, Rect } from "react-native-svg";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Project, ProjectsData, Task } from "@/features/projects/model";

import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { Bar } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { colorOf, rowOf, taskRow } from "./model";

export const Label = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.secondary} style={styles.label}>
    {children}
  </Txt>
);

// After the due date
export function Hatch({ style }: { style?: StyleProp<ViewStyle> }) {
  const id = useId();
  return (
    <View style={[styles.hatch, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Rect width={6} height={6} fill="#fbe9df" />
            <Rect width={3} height={6} fill="#e8a87c" />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
export const Track = ({ children }: { children: ReactNode }) => (
  <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {children}
  </View>
);
export const Tick = ({ at, isDue }: { at: number; isDue?: boolean }) => <View style={[styles.tick, { left: `${at}%` }, isDue && styles.due]} />;
export const Diamond = ({ at, color }: { at: number; color: string }) => <View style={[styles.diamond, { left: `${at}%`, backgroundColor: color }]} />;
export const Segment = ({ left, width, part, color, tint, style }: { left: number; width: number; part: number; color: string; tint: string; style?: StyleProp<ViewStyle> }) => (
  <View style={[styles.segment, { left: `${left}%`, width: `${width}%`, backgroundColor: `${color}${tint}` }, style]}>
    <View style={[styles.done, { width: `${Math.min(1, part) * 100}%`, backgroundColor: color }]} />
  </View>
);

export function ProjectRow({ project, today, onOpen }: { project: Project; today: IsoDate; onOpen: () => void }) {
  const { label, color, part, progress, right, about } = rowOf(project, today);
  return (
    <Press accessibilityLabel={about} onPress={onOpen} style={styles.project}>
      <View style={styles.name}>
        <Txt variant="bodyStrong" style={styles.grow}>
          {project.title}
        </Txt>
        <Txt variant="secondary" color={color} style={styles.strong}>
          {label}
        </Txt>
      </View>
      <Bar part={part} color={colorOf(project)} style={styles.bar} />
      <View style={styles.ends}>
        <Txt variant="secondary" color={colors.secondary}>
          {progress}
        </Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {right}
        </Txt>
      </View>
    </Press>
  );
}

// `isOwn`: on the page of its project
export function TaskRow({ task, project, data, isOwn = false, onCheck, onOpen }: { task: Task; project: Project; data: ProjectsData; isOwn?: boolean; onCheck: () => void; onOpen: () => void }) {
  const { isDone, isDimmed, isHigh, detail, when, isUrgent, color } = taskRow(task, project, data, isOwn);
  return (
    <View style={styles.row}>
      <Press accessibilityRole="checkbox" accessibilityLabel={`${isDone ? "Cofnij odhaczenie" : "Odhacz"}: ${task.title}`} accessibilityState={{ checked: isDone }} onPress={onCheck} style={styles.check}>
        <CheckMark isOn={isDone} size={28} />
      </Press>
      <Press accessibilityLabel={`Zmień zadanie: ${[isHigh && "ważne", task.title, detail, when].filter(Boolean).join(", ")}`} onPress={onOpen} containerStyle={styles.grow} style={styles.task}>
        <View style={styles.grow}>
          <Txt color={isDimmed ? colors.secondary : colors.text}>
            {isHigh && (
              <Txt color={colors.danger} style={styles.high}>
                {"! "}
              </Txt>
            )}
            {task.title}
          </Txt>
          {detail !== "" && (
            <Txt variant="secondary" color={colors.secondary}>
              {detail}
            </Txt>
          )}
        </View>
        <Txt variant="secondary" color={color} style={isUrgent && styles.strong}>
          {when}
        </Txt>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  label: { paddingHorizontal: 4, marginBottom: -8 },
  hatch: { overflow: "hidden" },
  track: { height: 12 },
  tick: { position: "absolute", top: -5, bottom: -5, width: 2, marginLeft: -1, borderRadius: 1, backgroundColor: colors.text, boxShadow: "0 0 0 2px #ffffff" },
  due: { backgroundColor: colors.danger },
  diamond: { position: "absolute", top: 0, width: 12, height: 12, marginLeft: -6, borderRadius: 3, transform: [{ rotate: "45deg" }], boxShadow: "0 0 0 2px #ffffff" },
  segment: { position: "absolute", top: 0, bottom: 0, borderRadius: 6, overflow: "hidden" },
  done: { height: "100%", borderRadius: 6 },
  project: { paddingHorizontal: 16, paddingVertical: 12 },
  name: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  bar: { marginTop: 8, marginBottom: 6 },
  ends: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  row: { flexDirection: "row", alignItems: "center" },
  check: { width: 58, height: 54, alignItems: "center", justifyContent: "center" },
  task: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingRight: 16 },
  high: { fontFamily: fonts.bold },
});
