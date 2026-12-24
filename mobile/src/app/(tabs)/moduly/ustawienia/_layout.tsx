import { Stack } from "expo-router";

import { SettingsProvider } from "~/screens/settings/provider";
import { colors } from "~/theme";

// The provider stands outside of the screens, whose errors the root layout catches
export { ErrorScreen as ErrorBoundary } from "~/screens/help/error";

export default function SettingsLayout() {
  return (
    <SettingsProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </SettingsProvider>
  );
}
