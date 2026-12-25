// The first setup of a new account, in three steps: goals, the day and one habit
import { getCalendars, Weekday } from "expo-localization";
import { LinearGradient } from "expo-linear-gradient";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Keyboard, StyleSheet, View } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { canContinue, EVENING, type OnboardingDraft, type Step, whenOptions } from "@/features/onboarding/model";
import type { PhoneOnboarding } from "@/features/phone/contract";
import { safeTimezone } from "@/lib/time/timezones";

import { refreshAccount, run } from "~/auth/session";
import { Button } from "~/components/button";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { SAVE_ERROR } from "~/data/use-send";
import { canAskForPush } from "~/push/register";
import { useSignOut } from "~/screens/changes/sign-out";
import { colors, fonts, GUTTER, topEdge } from "~/theme";
import { motion } from "~/utils/motion";
import { useNow } from "~/utils/use-now";

import { DayStep } from "./day";
import { GoalsStep } from "./goals";
import { HabitStep } from "./habit";

const isoOf = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}` as IsoDate;

const plannedDay = (now: Date) => (now.getHours() * 60 + now.getMinutes() >= EVENING ? addDays(isoOf(now), 1) : isoOf(now));

// They can be changed in the settings
function phoneSettings() {
  const { timeZone, uses24hourClock, firstWeekday } = getCalendars()[0];
  return { timezone: safeTimezone(timeZone), week_start: firstWeekday === Weekday.SUNDAY ? "sun" : "mon", clock: uses24hourClock === false ? "12" : "24" };
}

export function StartScreen() {
  const { signOut, question } = useSignOut();
  const [start, setStart] = useState<PhoneOnboarding | null>(null);
  const [hasFailed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let isGone = false;
    void run("onboarding").then((answer) => {
      if (isGone) return;
      if (answer.ok && "result" in answer) return setStart(answer.result);
      setFailed(true);
      // It may have been finished on the computer
      void refreshAccount();
    });
    return () => {
      isGone = true;
    };
  }, [attempt]);

  return (
    <View style={styles.screen}>
      {start ? (
        <Setup start={start} onSignOut={signOut} />
      ) : (
        <>
          <Top left={<View />} right={<TopLink label="Wyloguj" onPress={signOut} />} />
          <View style={styles.waiting}>
            <Txt color={colors.secondary}>{hasFailed ? "Nie udało się wczytać konfiguracji. Sprawdź internet i spróbuj ponownie." : "Wczytuję konfigurację."}</Txt>
            {hasFailed && (
              <Button
                label="Spróbuj ponownie"
                onPress={() => {
                  setFailed(false);
                  setAttempt(attempt + 1);
                }}
              />
            )}
          </View>
        </>
      )}
      {question}
    </View>
  );
}

function Setup({ start, onSignOut }: { start: PhoneOnboarding; onSignOut: () => void }) {
  const toast = useToast();
  const now = useNow();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = isoOf(now);
  // Decided once, so that neither 20:00 nor midnight moves a finished plan
  const [day, setDay] = useState(() => (start.savedDay as IsoDate | null) ?? plannedDay(now));
  // But someone who comes back on another day does not plan yesterday
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      const at = new Date();
      if (state === "active") setDay((before) => (before < isoOf(at) ? plannedDay(at) : before));
    });
    return () => subscription.remove();
  }, []);
  const [step, setStep] = useState<Step>(start.reached);
  const [isBack, setBack] = useState(false);
  const [draft, setDraft] = useState(start.draft);
  const [isSaving, setSaving] = useState(false);

  const savedAt = useRef(0);
  const goTo = (next: Step) => {
    setBack(next < step);
    setStep(next);
  };
  const back = step > 1 && !isSaving ? () => goTo((step - 1) as Step) : null;
  useEffect(() => {
    if (step === 1) return;
    // The system's back button goes a step back, not out of the app
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      back?.();
      return true;
    });
    return () => subscription.remove();
  });

  async function save(isSkipped = false) {
    // The second of two quick taps would skip the next step too
    if (isSaving || Date.now() - savedAt.current < 500) return;
    Keyboard.dismiss();
    setSaving(true);
    const answer = await run("saveOnboardingStep", step, payloadOf(step, draft, day, isSkipped));
    // The setup is over, here or on the computer: the app opens
    if (answer.ok && "redirect" in answer) await refreshAccount((await canAskForPush()) ? "notify" : null);
    else if (answer.ok && answer.result.ok) {
      savedAt.current = Date.now();
      goTo((step + 1) as Step);
    }
    // Signed out meanwhile: nothing to try again
    else if (answer.ok || answer.code !== "session") toast(answer.ok && !answer.result.ok ? answer.result.message : answer.ok || answer.code !== "offline" ? SAVE_ERROR : "Nie udało się zapisać. Sprawdź internet i spróbuj ponownie.");
    setSaving(false);
  }

  const props = { draft, onChange: setDraft, isBusy: isSaving, isReady: canContinue(step, draft), onNext: () => void save() };
  return (
    <>
      <Animated.View key={step} pointerEvents={isSaving ? "none" : "auto"} style={[StyleSheet.absoluteFill, isBack ? enterBack : enter]}>
        {step === 1 ? <GoalsStep {...props} hasHealth={start.hasHealth} isFree={start.isFree} /> : step === 2 ? <DayStep {...props} nowMin={nowMin} isTomorrow={day > today} /> : <HabitStep {...props} />}
      </Animated.View>
      <Top
        left={back ? <RoundButtons actions={[{ Icon: ChevronLeft, label: "Wstecz", onPress: back }]} /> : <View />}
        step={step}
        right={step === 1 ? <TopLink label="Wyloguj" onPress={onSignOut} /> : <TopLink label="Pomiń" disabled={isSaving} onPress={() => void save(true)} />}
      />
    </>
  );
}

function payloadOf(step: Step, draft: OnboardingDraft, day: IsoDate, isSkipped: boolean) {
  if (step === 1) return { display_name: draft.name, goals: draft.goals, sports: draft.sports, ...phoneSettings() };
  // Skipped too: what is on the axis stays
  if (step === 2) return { date: day, blocks: draft.blocks.map(({ title, category, start, end }) => ({ title, category, start, end })) };
  const when = whenOptions(draft.blocks).find(({ key }) => key === draft.when);
  return { habit: !isSkipped && when ? { name: draft.habit.trim(), time: when.time, frequency: draft.frequency } : null };
}

function Top({ left, right, step }: { left: React.ReactNode; right: React.ReactNode; step?: Step }) {
  const top = topEdge(useSafeAreaInsets().top);
  return (
    <>
      <LinearGradient pointerEvents="none" colors={[colors.background, colors.background, "rgba(244,244,243,0)"]} locations={[0, 0.6, 1]} style={[styles.shade, { height: top + 52 }]} />
      <View style={[styles.top, { top }]}>
        {left}
        {step && (
          <View pointerEvents="none" style={styles.middle}>
            <View accessible accessibilityRole="image" accessibilityLabel={`Krok ${step} z 3`} style={styles.segments}>
              {[1, 2, 3].map((n) => (
                <View key={n} style={[styles.segment, n <= step && { backgroundColor: n === step ? colors.text : colors.green }]} />
              ))}
            </View>
          </View>
        )}
        {right}
      </View>
    </>
  );
}

const TopLink = ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) => (
  <Press onPress={onPress} disabled={disabled} style={styles.link}>
    <Txt color={colors.greenDark} style={styles.linkText}>
      {label}
    </Txt>
  </Press>
);

const from = (translateX: number) =>
  motion({ animationName: { from: { transform: [{ translateX }], opacity: 0 }, to: { transform: [{ translateX: 0 }], opacity: 1 } }, animationDuration: "360ms", animationTimingFunction: cubicBezier(0.32, 0.72, 0, 1) });
const enter = from(36);
const enterBack = from(-36);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  waiting: { flex: 1, justifyContent: "center", gap: 16, paddingHorizontal: GUTTER + 4 },
  shade: { position: "absolute", top: 0, left: 0, right: 0 },
  top: { position: "absolute", left: GUTTER, right: GUTTER, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  middle: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  segments: { flexDirection: "row", gap: 6, width: 132 },
  segment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "#dcdcdb" },
  link: { height: 44, paddingHorizontal: 4, justifyContent: "center" },
  linkText: { fontFamily: fonts.medium },
});
