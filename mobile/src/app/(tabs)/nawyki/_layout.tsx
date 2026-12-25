import { Stack } from "expo-router";

import { HabitsProvider } from "~/screens/habits/provider";
import { colors } from "~/theme";

export default function HabitsLayout() {
  return (
    <HabitsProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </HabitsProvider>
  );
}
