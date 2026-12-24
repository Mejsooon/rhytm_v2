import { Stack } from "expo-router";

import { MoneyProvider } from "~/screens/money/provider";
import { colors } from "~/theme";

export default function MoneyLayout() {
  return (
    <MoneyProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </MoneyProvider>
  );
}
