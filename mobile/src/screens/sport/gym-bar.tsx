import ChevronUp from "lucide-react-native/icons/chevron-up";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { useGym } from "~/data/workouts";
import { setRestAlert } from "~/push/rest-alert";
import { bottomEdge, GUTTER, TAB_BAR_HEIGHT } from "~/theme";

import { type Gym, timer } from "./gym-model";
import { KindIcon } from "./look";

// Now, every second
export function useSeconds(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 1000);
    const app = AppState.addEventListener("change", (state) => state === "active" && tick());
    return () => {
      clearInterval(interval);
      app.remove();
    };
  }, []);
  return now;
}

const nextOf = (gym: Gym) => gym.exercises.find(({ sets }) => sets.some(({ isDone }) => !isDone))?.name;

// The way back to an open workout from the other screens of Sport
export function GymBar() {
  const gym = useGym();
  const pathname = usePathname();
  const endsAt = gym?.rest?.endsAt ?? null;
  const next = gym && nextOf(gym);
  useEffect(() => setRestAlert(endsAt, next ? `Kolej na: ${next}` : ""), [endsAt, next]);
  useEffect(() => () => setRestAlert(null, ""), []);
  return gym && pathname !== "/moduly/sport/trwa" ? <Bar gym={gym} /> : null;
}

function Bar({ gym }: { gym: Gym }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useSeconds();
  const { mode, title, stopwatch, rest, startedAt } = gym;
  const time = stopwatch ? `stoper ${timer((now - stopwatch.startedAt) / 1000)}` : rest && rest.endsAt > now ? `przerwa ${timer((rest.endsAt - now) / 1000)}` : timer((now - startedAt) / 1000);
  return (
    <Press accessibilityLabel={`Wróć do treningu: ${title}`} onPress={() => router.navigate("/moduly/sport/trwa")} containerStyle={[styles.place, { bottom: bottomEdge(insets.bottom) + TAB_BAR_HEIGHT + 10 }]} style={styles.bar}>
      <KindIcon kind="gym" color="#ffffff" />
      <Txt variant="bodyStrong" color="#ffffff" numberOfLines={1} style={styles.title}>
        {mode === "live" ? `${title} trwa` : `${title}, niezapisany`}
      </Txt>
      {mode === "live" && (
        <Txt color="#ffffff" style={styles.time}>
          {time}
        </Txt>
      )}
      <ChevronUp size={20} color="#ffffff" strokeWidth={2.25} />
    </Press>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute", left: GUTTER, right: GUTTER },
  bar: { height: 54, borderRadius: 27, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, backgroundColor: "#18181b" },
  title: { flex: 1 },
  time: { fontVariant: ["tabular-nums"] },
});
