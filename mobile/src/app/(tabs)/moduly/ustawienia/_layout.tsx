import { Stack } from "expo-router";

import { SettingsProvider } from "~/screens/settings/provider";
import { colors } from "~/theme";

export default function SettingsLayout() {
  return (
    <SettingsProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </SettingsProvider>
  );
}
