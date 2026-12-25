import { Stack } from "expo-router";

import { GymBar } from "~/screens/sport/gym-bar";
import { SportProvider } from "~/screens/sport/provider";
import { colors } from "~/theme";

export default function SportLayout() {
  return (
    <SportProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="trwa" options={{ animation: "slide_from_bottom", gestureEnabled: false }} />
      </Stack>
      <GymBar />
    </SportProvider>
  );
}
