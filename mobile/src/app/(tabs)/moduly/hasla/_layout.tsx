import { Stack } from "expo-router";

import { PasswordsProvider } from "~/screens/passwords/provider";
import { colors } from "~/theme";

export default function PasswordsLayout() {
  return (
    <PasswordsProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </PasswordsProvider>
  );
}
