import ChevronDown from "lucide-react-native/icons/chevron-down";
import Delete from "lucide-react-native/icons/delete";
import Trash2 from "lucide-react-native/icons/trash-2";
import { StyleSheet, View } from "react-native";
import Animated, { cubicBezier, Easing, FadeInDown, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { PhoneSport } from "@/features/phone/contract";
import { setLabels } from "@/features/sport/model";

import { Button } from "~/components/button";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { changeGym } from "~/data/workouts";
import { bottomEdge, colors, fonts, GUTTER } from "~/theme";
import { motion } from "~/utils/motion";

import { useSeconds } from "./gym-bar";
import { bestSeconds, bump, type Field, type Gym, hasLoad, isTimed, KEYS, type Key, type Place, press, stepOf, stopStopwatch, timer } from "./gym-model";

export type Cursor = Place & { field: Field; isFresh: boolean };

// How much of the screen they take, for the row that has to stay visible above
export const PAD_SPACE = 404;
export const STOPWATCH_SPACE = 294;
const CURVE = Easing.bezier(0.32, 0.72, 0, 1);

function aboutField(kind: Gym["exercises"][number]["kind"], field: Field): string {
  if (field === "result") return isTimed(kind) ? "czas" : "powtórzenia";
  return kind === "dist" ? "dystans, km" : kind === "wbw" ? "obciążenie, kg" : "ciężar, kg";
}

type PadProps = { gym: Gym; cursor: Cursor; onMove: (cursor: Cursor | null) => void; onDone: () => void; onRemove: () => void };

export function Pad({ gym, cursor, onMove, onDone, onRemove }: PadProps) {
  const insets = useSafeAreaInsets();
  const { name, kind, sets } = gym.exercises[cursor.exercise];
  const { field, isFresh } = cursor;
  const { type } = sets[cursor.set];
  const isTime = field === "result" && isTimed(kind);
  const step = stepOf(kind, field);
  const stepText = `${String(step).replace(".", ",")}${isTime ? " s" : ""}`;
  const set = type === "W" ? "Rozgrzewka" : `Seria ${type === "D" ? "drop" : setLabels(sets.map((one) => ({ set_type: one.type })))[cursor.set]}`;
  const change = (next: (gym: Gym) => Gym, fresh: boolean) => {
    changeGym(next);
    if (fresh !== isFresh) onMove({ ...cursor, isFresh: fresh });
  };
  const faceOf = (key: Key) => (key === "," && field === "result" ? (isTime ? "00" : "") : key);
  const isNext = field === "load" && hasLoad(kind);
  return (
    <Animated.View entering={SlideInDown.duration(340).easing(CURVE)} style={[styles.pad, { paddingBottom: bottomEdge(insets.bottom, 26) }]}>
      <View style={styles.head}>
        <Press accessibilityLabel={`Mniej o ${stepText}`} onPress={() => change((now) => bump(now, cursor, -1), true)} style={styles.step}>
          <Txt variant="bodyStrong">{`−${stepText}`}</Txt>
        </Press>
        <View style={styles.about} accessibilityLiveRegion="polite">
          <Txt numberOfLines={1} style={styles.name}>
            {name}
          </Txt>
          <Txt variant="secondary" color={colors.secondary} numberOfLines={1} style={styles.small}>
            {`${set}, ${aboutField(kind, field)}`}
          </Txt>
        </View>
        <Press accessibilityLabel={`Więcej o ${stepText}`} onPress={() => change((now) => bump(now, cursor, 1), true)} style={styles.step}>
          <Txt variant="bodyStrong">{`+${stepText}`}</Txt>
        </Press>
      </View>
      <View style={styles.keys}>
        {KEYS.map((key) => {
          const face = faceOf(key);
          return (
            <Press key={key} disabled={face === ""} accessibilityElementsHidden={face === ""} accessibilityLabel={key === "<" ? "Usuń cyfrę" : face === "00" ? "Dwa zera" : key === "," ? "Przecinek" : key} onPress={() => change((now) => press(now, cursor, key, isFresh), false)} containerStyle={styles.cell} style={[styles.key, face === "" && styles.noKey]}>
              {key === "<" ? <Delete size={24} color={colors.text} /> : <Txt style={styles.digit}>{face}</Txt>}
            </Press>
          );
        })}
      </View>
      <View style={styles.actions}>
        <Press accessibilityLabel="Usuń serię" onPress={onRemove} style={styles.round}>
          <Trash2 size={19} color={colors.danger} />
        </Press>
        <Button label={isNext ? `Dalej: ${aboutField(kind, "result")}` : "Seria zrobiona"} onPress={() => (isNext ? onMove({ ...cursor, field: "result", isFresh: true }) : onDone())} containerStyle={styles.grow} />
        <Press accessibilityLabel="Schowaj klawiaturę" onPress={() => onMove(null)} style={styles.round}>
          <ChevronDown size={22} color={colors.text} strokeWidth={2.25} />
        </Press>
      </View>
    </Animated.View>
  );
}

export function RestBar({ rest }: { rest: NonNullable<Gym["rest"]> }) {
  const insets = useSafeAreaInsets();
  const now = useSeconds();
  const left = (rest.endsAt - now) / 1000;
  if (left <= 0) return null;
  const more = () => changeGym((gym) => (gym.rest ? { ...gym, rest: { endsAt: gym.rest.endsAt + 30_000, length: Math.max(gym.rest.length, left + 30) } } : gym));
  return (
    <Animated.View entering={FadeInDown.duration(360).easing(CURVE)} style={[styles.rest, { bottom: bottomEdge(insets.bottom) }]}>
      <View style={styles.grow} accessible accessibilityRole="timer" accessibilityLabel={`Przerwa ${timer(left)}`}>
        <Txt variant="secondary" color="#c9c9ce" style={styles.small}>
          Przerwa
        </Txt>
        <Txt color="#ffffff" style={styles.left}>
          {timer(left)}
        </Txt>
      </View>
      <Press accessibilityLabel="Dodaj 30 sekund przerwy" onPress={more} style={styles.more}>
        <Txt variant="bodyStrong" color="#ffffff">
          +30 s
        </Txt>
      </Press>
      <Press accessibilityLabel="Pomiń przerwę" onPress={() => changeGym((gym) => ({ ...gym, rest: null }))} style={styles.skip}>
        <Txt variant="bodyStrong" color="#ffffff">
          Pomiń
        </Txt>
      </Press>
      <Animated.View style={[styles.restLine, grow("1s"), { width: `${Math.min(100, (left / rest.length) * 100)}%` }]} />
    </Animated.View>
  );
}

export function Stopwatch({ gym, data }: { gym: Gym; data: PhoneSport }) {
  const insets = useSafeAreaInsets();
  const now = useSeconds();
  const { stopwatch, exercises } = gym;
  if (!stopwatch) return null;
  const best = bestSeconds(gym, stopwatch.exercise, data);
  const seconds = Math.max(0, Math.round((now - stopwatch.startedAt) / 1000));
  const isRecord = best > 0 && seconds > best;
  return (
    <Animated.View entering={FadeInDown.duration(360).easing(CURVE)} style={[styles.watch, { bottom: bottomEdge(insets.bottom, 20) }]}>
      <Txt color="#c9c9ce" style={styles.watchText}>{`${exercises[stopwatch.exercise].name}, seria ${stopwatch.set + 1}`}</Txt>
      <Txt color="#ffffff" accessibilityRole="timer" style={styles.watchTime}>
        {timer(seconds)}
      </Txt>
      <Txt color="#c9c9ce" style={styles.watchText}>
        {best === 0 ? "pierwszy raz" : isRecord ? "nowy rekord" : `rekord ${timer(best)}`}
      </Txt>
      <View style={styles.watchLine}>
        <Animated.View style={[styles.watchDone, grow("250ms"), { width: `${best ? Math.min(100, (seconds / best) * 100) : 0}%` }, isRecord && styles.gold]} />
      </View>
      <View style={styles.watchActions}>
        <Press onPress={() => changeGym((open) => stopStopwatch(open, Date.now(), false))} style={[styles.watchButton, styles.cancel]}>
          <Txt variant="bodyStrong" color="#ffffff" style={styles.watchLabel}>
            Anuluj
          </Txt>
        </Press>
        <Press onPress={() => changeGym((open) => stopStopwatch(open, Date.now(), true))} containerStyle={styles.grow} style={[styles.watchButton, styles.stop]}>
          <Txt variant="bodyStrong" style={styles.watchLabel}>
            Stop
          </Txt>
        </Press>
      </View>
    </Animated.View>
  );
}

const grow = (duration: string) => motion({ transitionProperty: ["width"], transitionDuration: duration, transitionTimingFunction: cubicBezier(0, 0, 1, 1) });

const styles = StyleSheet.create({
  grow: { flex: 1 },
  small: { fontSize: 13, lineHeight: 17 },
  pad: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 10, paddingHorizontal: 12, backgroundColor: "#e6e6e7", borderTopLeftRadius: 28, borderTopRightRadius: 28, boxShadow: "0 -10px 34px rgba(24,24,27,0.14)" },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  step: { height: 44, minWidth: 64, borderRadius: 22, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  about: { flex: 1, minWidth: 0, alignItems: "center" },
  name: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingVertical: 8 },
  cell: { flexGrow: 1, flexBasis: "30%" },
  key: { height: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, boxShadow: "0 1px 0 rgba(24,24,27,0.14)" },
  noKey: { opacity: 0 },
  digit: { fontSize: 23, lineHeight: 28 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  round: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  rest: { position: "absolute", left: GUTTER, right: GUTTER, height: 64, borderRadius: 32, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 22, paddingRight: 8, overflow: "hidden", backgroundColor: "rgba(24,24,27,0.94)" },
  left: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 26, letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  more: { height: 48, paddingHorizontal: 14, justifyContent: "center" },
  skip: { height: 48, borderRadius: 24, paddingHorizontal: 18, justifyContent: "center", backgroundColor: "#3a3a3f" },
  restLine: { position: "absolute", left: 0, bottom: 0, height: 3, backgroundColor: "#dd9468" },
  watch: { position: "absolute", left: 12, right: 12, borderRadius: 34, paddingTop: 20, paddingHorizontal: 20, paddingBottom: 18, backgroundColor: colors.text, boxShadow: "0 14px 40px rgba(24,24,27,0.3)" },
  watchText: { fontSize: 15, lineHeight: 20, textAlign: "center" },
  watchTime: { fontFamily: fonts.bold, fontSize: 76, lineHeight: 82, letterSpacing: -2.3, textAlign: "center", fontVariant: ["tabular-nums"] },
  watchLine: { height: 5, borderRadius: 3, marginTop: 12, marginBottom: 18, overflow: "hidden", backgroundColor: "#3a3a3f" },
  watchDone: { height: "100%", borderRadius: 3, backgroundColor: "#8dbb9a" },
  gold: { backgroundColor: "#e0b04a" },
  watchActions: { flexDirection: "row", gap: 8 },
  watchButton: { height: 56, borderRadius: 28, paddingHorizontal: 28, alignItems: "center", justifyContent: "center" },
  cancel: { backgroundColor: "#3a3a3f" },
  stop: { backgroundColor: colors.card },
  watchLabel: { fontSize: 17 },
});
