import { Stack } from "expo-router";

import { SportProvider } from "~/screens/sport/provider";
import { colors } from "~/theme";

export default function SportLayout() {
  return (
    <SportProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </SportProvider>
  );
}
