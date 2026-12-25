import { Stack } from "expo-router";

import { PagesProvider } from "~/screens/pages/provider";
import { colors } from "~/theme";

export default function PagesLayout() {
  return (
    <PagesProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </PagesProvider>
  );
}
