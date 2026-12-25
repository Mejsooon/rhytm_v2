import { Stack } from "expo-router";

import { LearnProvider } from "~/screens/learn/provider";
import { colors } from "~/theme";

export default function LearnLayout() {
  return (
    <LearnProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </LearnProvider>
  );
}
