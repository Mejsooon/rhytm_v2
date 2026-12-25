import { Stack } from "expo-router";

import { TravelProvider } from "~/screens/travel/provider";
import { colors } from "~/theme";

export default function TravelLayout() {
  return (
    <TravelProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </TravelProvider>
  );
}
